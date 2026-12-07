import { publishLiveChange } from './live-events.js';
import express from 'express';
import bcrypt from 'bcrypt';
import { randomUUID, randomBytes, createHash, createPublicKey } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from './config/database.js';
import { passwordValid, roleNames, hasRole } from './auth-policy.js';
import { recordSessionActivity } from './profile-activity.js';

export const authRouter = express.Router();
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) throw new Error('JWT_SECRET debe tener al menos 32 caracteres; configúralo en Backend/.env');
const cookieName = 'semarnat_session';
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };
const credentialsError = 'Credenciales incorrectas o cuenta inactiva';
export const authCookieName = cookieName;

export async function readUser(id) {
  const [rows] = await pool.execute(
    'SELECT u.id,u.codigo,u.tratamiento,u.nombres,u.apellido_paterno,u.apellido_materno,u.correo,u.area_id,a.codigo AS area_code,a.activo AS area_active,u.estado,u.cambiar_password FROM usuarios u LEFT JOIN areas a ON a.id=u.area_id WHERE u.id=? LIMIT 1', [id]);
  if (!rows.length) return null;
  const [roles] = await pool.execute(
    'SELECT r.codigo,r.nombre FROM usuario_roles ur JOIN roles r ON r.id=ur.rol_id WHERE ur.usuario_id=? ORDER BY r.id', [id]);
  return { id: rows[0].id, code: rows[0].codigo, title: rows[0].tratamiento || '', firstName: rows[0].nombres, paternalName: rows[0].apellido_paterno,
    maternalName: rows[0].apellido_materno || '', email: rows[0].correo, areaId: rows[0].area_code || '', areaActive: Boolean(rows[0].area_active),
    roles: roles.map(r => roleNames[r.codigo] || r.nombre), status: rows[0].estado === 'ACTIVO' ? 'Activo' : 'Inactivo',
    mustChangePassword: Boolean(rows[0].cambiar_password) };
}

export async function requireAuth(req,res,next) {
  try {
    const raw = req.cookies?.[cookieName];
    if (!raw) return res.status(401).json({ error: 'Inicia sesión para continuar' });
    const decoded = jwt.verify(raw,jwtSecret,{ algorithms:['HS256'], issuer:'semarnat-backend', audience:'semarnat-web' });
    const [session] = await pool.execute(
      `SELECT s.id,s.usuario_id FROM sesiones s WHERE s.token_hash=SHA2(?,256) AND s.revocado_en IS NULL AND s.expira_en>NOW() AND COALESCE((SELECT MAX(a.ultima_actividad_utc) FROM usuario_actividad_sesion a WHERE a.sesion_id=s.id), DATE_SUB(UTC_TIMESTAMP(), INTERVAL 41 MINUTE)) > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 40 MINUTE) LIMIT 1`,
      [raw]);
    if (!session.length || Number(session[0].usuario_id) !== Number(decoded.sub))
      return res.status(401).json({ error:'La sesión ha expirado' });
    const user = await readUser(decoded.sub);
    if (!user || user.status !== 'Activo') return res.status(401).json({ error:'Cuenta inactiva' });
    req.auth = { user, authMethod: decoded.authMethod === 'google' ? 'google' : 'password', sessionId: session[0].id, expiresAt: decoded.exp * 1000 };
    next();
  } catch (e) {
    if (e.name === 'TokenExpiredError' || e.name === 'JsonWebTokenError') return res.status(401).json({error:'Sesión inválida o expirada'});
    next(e);
  }
}
export function requireAdmin(req,res,next) {
  if (req.auth.user.mustChangePassword) return res.status(403).json({error:'Debes cambiar tu contraseña'});
  if (!hasRole(req.auth.user,roleNames.ADMIN)) return res.status(403).json({error:'Permiso de administrador requerido'});
  next();
}
const sessionSeconds = 3*60*60;
const createToken = (id, method = 'password') => jwt.sign({ authMethod: method }, jwtSecret, { algorithm:'HS256', subject:String(id), jwtid:randomUUID(), issuer:'semarnat-backend', audience:'semarnat-web', expiresIn:sessionSeconds });

authRouter.post('/login',async(req,res,next)=>{
  let stage = 'consulta de usuario';
  const slowLogin = setTimeout(() => console.warn('Inicio de sesión lento:', stage), 8000);
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = req.body?.password;
    if (!email || typeof password !== 'string') return res.status(400).json({error:'Correo y contraseña requeridos'});
    const [rows] = await pool.execute('SELECT id,password_hash,estado FROM usuarios WHERE correo=? LIMIT 1',[email]);
    // Evitar respuesta distinta para cuentas inexistentes.
    const dummy = '$2b$12$9gQhQGmOwTuGd5Y9QTXxMu08oMRoBXLPotK1to59nHqOrF5CqC4Hu';
    stage = 'validación de contraseña';
    const ok = await bcrypt.compare(password,rows[0]?.password_hash || dummy);
    if (!rows.length || rows[0].estado !== 'ACTIVO' || !ok) return res.status(401).json({error:credentialsError});
    const token = createToken(rows[0].id);
    stage = 'creación de sesión';
    const [{insertId:sessionId}] = await pool.execute('INSERT INTO sesiones(usuario_id,token_hash,expira_en) VALUES (?,SHA2(?,256),DATE_ADD(NOW(), INTERVAL 3 HOUR))',[rows[0].id,token]);
    stage = 'registro de actividad';
    try { await recordSessionActivity({user:{id:rows[0].id},sessionId}); }
    catch(error) { console.error('No se pudo registrar el inicio de actividad:',error.code||error.message); }
    stage = 'lectura de perfil';
    const user = await readUser(rows[0].id);
    publishLiveChange(['activity']);
    res.cookie(cookieName,token,cookieOptions);
    res.json({user});
  } catch(e){next(e);} finally { clearTimeout(slowLogin); }
});
authRouter.post('/idle-activity',requireAuth,async(req,res,next)=>{try{await recordSessionActivity(req.auth);res.json({ok:true});}catch(e){next(e);}});
// Presencia efímera, independiente del vencimiento por inactividad.
const presence = new Map();
export function sessionPresence(sessionId,now=Date.now()){
 for(const [id,p] of presence)if(now-p.seen>120000)presence.delete(id);
 return presence.get(String(sessionId));
}
authRouter.post('/presence',requireAuth,(req,res)=>{
 const now=Date.now();
 const id=String(req.auth.sessionId),previous=sessionPresence(id,now);
 const active=req.body?.active===true;
 presence.set(id,{seen:now,active:active?now:(previous?.active??0)});
 res.json({ok:true});
});
authRouter.get('/me',requireAuth,(req,res)=>res.json({user:req.auth.user}));
const preferenceBackgrounds=new Set(['institutional','white','gray','slate','black','blue']);
async function readWorkspacePreferences(userId){
 const [[row]]=await pool.execute('SELECT preferencias FROM preferencias_usuario WHERE usuario_id=?',[userId]);
 return typeof row?.preferencias==='string' ? JSON.parse(row.preferencias) : row?.preferencias ?? null;
}
authRouter.get('/preferences',requireAuth,async(req,res,next)=>{
 try{
  if(req.auth.user.mustChangePassword)return res.status(403).json({error:'Debes cambiar tu contraseña'});
  res.set('Cache-Control','private, no-store').json({preferences:await readWorkspacePreferences(req.auth.user.id)});
 }catch(error){next(error);}
});
authRouter.put('/preferences',requireAuth,async(req,res,next)=>{
 try{
  if(req.auth.user.mustChangePassword)return res.status(403).json({error:'Debes cambiar tu contraseña'});
  const {language,background,textSize,softLight,reduceMotion,brightness=100}=req.body||{};
  if(!['es','en'].includes(language)||!preferenceBackgrounds.has(background)||![100,112,125].includes(textSize)
   ||typeof softLight!=='boolean'||typeof reduceMotion!=='boolean'||!Number.isInteger(brightness)||brightness<30||brightness>100)
   return res.status(400).json({error:'Preferencias inválidas'});
  const preferences={language,background,textSize,softLight,reduceMotion,brightness};
  const serialized=JSON.stringify(preferences);
  if(req.query.initialize==='1'){
   // Importar una configuración anterior del navegador solo si la cuenta aún no tiene una.
   await pool.execute('INSERT IGNORE INTO preferencias_usuario (usuario_id,preferencias) VALUES (?,?)',
    [req.auth.user.id,serialized]);
  }else{
   await pool.execute(`INSERT INTO preferencias_usuario (usuario_id,preferencias) VALUES (?,?)
    ON DUPLICATE KEY UPDATE preferencias=?`,[req.auth.user.id,serialized,serialized]);
  }
  res.set('Cache-Control','private, no-store').json({preferences:await readWorkspacePreferences(req.auth.user.id)});
 }catch(error){next(error);}
});
authRouter.post('/logout',requireAuth,async(req,res,next)=>{
  let conn;
  try {
    conn=await pool.getConnection();await conn.beginTransaction();
    const [closed]=await conn.execute('UPDATE sesiones SET revocado_en=NOW() WHERE id=? AND revocado_en IS NULL',[req.auth.sessionId]);
    if(closed.affectedRows)await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
      [req.auth.user.id,'sesiones',req.auth.sessionId,'CIERRE_SESION','{}']);
    await conn.commit();
    res.clearCookie(cookieName,cookieOptions);res.json({ok:true}); }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
authRouter.post('/change-password',requireAuth,async(req,res,next)=>{
  try {
    const {currentPassword,newPassword} = req.body || {};
    if(typeof currentPassword !== 'string' || !passwordValid(newPassword))
      return res.status(400).json({error:'Usa 8-128 caracteres, mayúscula, minúscula y número'});
    if(currentPassword===newPassword) return res.status(400).json({error:'La nueva contraseña debe ser diferente'});
    const [rows]=await pool.execute('SELECT password_hash FROM usuarios WHERE id=?',[req.auth.user.id]);
    if(!rows.length || !await bcrypt.compare(currentPassword,rows[0].password_hash))
      return res.status(400).json({error:'La contraseña actual es incorrecta'});
    const hash=await bcrypt.hash(newPassword,12);
    await pool.execute('UPDATE usuarios SET password_hash=?,cambiar_password=0 WHERE id=?',[hash,req.auth.user.id]);
    // Invalida otras sesiones al cambiar la clave.
    await pool.execute('UPDATE sesiones SET revocado_en=NOW() WHERE usuario_id=? AND id<>? AND revocado_en IS NULL',
      [req.auth.user.id,req.auth.sessionId]);
    res.json({user:await readUser(req.auth.user.id)});
  } catch(e){next(e);}
});
export { passwordValid, roleNames };

const googleConfig=()=>({id:process.env.GOOGLE_CLIENT_ID,secret:process.env.GOOGLE_CLIENT_SECRET,redirect:process.env.GOOGLE_REDIRECT_URI});
const googleReady=()=>Object.values(googleConfig()).every(Boolean);
const googleCookie='semarnat_google_state';
const googleOptions={...cookieOptions,maxAge:600000};
authRouter.get('/google/status',(_req,res)=>res.json({enabled:googleReady()}));
authRouter.get('/google/start',(req,res)=>{
 if(!googleReady())return res.status(503).json({error:'Google aún no está configurado'});
 const c=googleConfig(),state=randomBytes(32).toString('base64url'),nonce=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
 res.cookie(googleCookie,jwt.sign({state,nonce,verifier},jwtSecret,{expiresIn:600,audience:'semarnat-google-flow'}),googleOptions);
 const params=new URLSearchParams({client_id:c.id,redirect_uri:c.redirect,response_type:'code',scope:'openid email',state,nonce,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'});
 res.redirect('https://accounts.google.com/o/oauth2/v2/auth?'+params);
});
authRouter.get('/google/callback',async(req,res)=>{
 const raw=req.cookies?.[googleCookie];res.clearCookie(googleCookie,cookieOptions);
 let conn; let stage='flow';
 const reject=code=>{const error=new Error(code);error.googleReason=code;throw error;};
 try{
  if(!googleReady()||!raw||typeof req.query.code!=='string')reject('FLOW_MISSING');
  const flow=jwt.verify(raw,jwtSecret,{algorithms:['HS256'],audience:'semarnat-google-flow'});
  if(flow.state!==req.query.state)reject('STATE_MISMATCH');
  const c=googleConfig();
  stage='token_exchange';
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code:req.query.code,client_id:c.id,client_secret:c.secret,redirect_uri:c.redirect,grant_type:'authorization_code',code_verifier:flow.verifier}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)reject('TOKEN_EXCHANGE_FAILED');
  stage='identity';
  const {id_token}=await response.json();const decoded=jwt.decode(id_token,{complete:true});
  if(!decoded||decoded.header.alg!=='RS256')reject('INVALID_TOKEN');
  const keysResponse=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000)});
  if(!keysResponse.ok)reject('KEYS_UNAVAILABLE');
  const {keys}=await keysResponse.json();const key=keys.find(k=>k.kid===decoded.header.kid&&k.kty==='RSA');
  if(!key)reject('UNKNOWN_KEY');
  const claims=jwt.verify(id_token,createPublicKey({key,format:'jwk'}),{algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],audience:c.id});
  if(claims.nonce!==flow.nonce||claims.email_verified!==true||typeof claims.email!=='string'||typeof claims.sub!=='string'||!claims.sub||!claims.exp||(claims.azp&&claims.azp!==c.id))reject('INVALID_IDENTITY');
  if(!claims.email.toLowerCase().endsWith('@gmail.com')&&(!claims.hd||claims.email.toLowerCase().split('@').pop()!==String(claims.hd).toLowerCase()))reject('EMAIL_NOT_AUTHORITATIVE');
  stage='authorization';
  conn=await pool.getConnection();await conn.beginTransaction();
  const [rows]=await conn.execute('SELECT g.usuario_id,g.google_sub,u.estado,u.cambiar_password FROM usuario_google g JOIN usuarios u ON u.id=g.usuario_id WHERE g.correo_google=? AND g.habilitado=1 FOR UPDATE',[claims.email.toLowerCase()]);
  const row=rows[0];if(!row)reject('EMAIL_NOT_ENABLED');if(row.estado!=='ACTIVO')reject('USER_INACTIVE');if(row.google_sub&&row.google_sub!==claims.sub)reject('IDENTITY_MISMATCH');
  stage='session_creation';
  await conn.execute('UPDATE usuario_google SET google_sub=? WHERE usuario_id=?',[claims.sub,row.usuario_id]);
  const token=createToken(row.usuario_id,'google');
  const [{insertId:sessionId}]=await conn.execute('INSERT INTO sesiones(usuario_id,token_hash,expira_en) VALUES (?,SHA2(?,256),DATE_ADD(NOW(), INTERVAL 3 HOUR))',[row.usuario_id,token]);
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[row.usuario_id,'sesiones',sessionId,'INICIO_GOOGLE','{}']);
  await conn.commit();try{await recordSessionActivity({user:{id:row.usuario_id},sessionId});}catch{}
  publishLiveChange(['activity']);res.cookie(cookieName,token,cookieOptions);res.redirect('/');
 }catch(e){if(conn)await conn.rollback();console.warn('Acceso Google rechazado:',stage,e.googleReason||e.code||e.name);res.redirect('/?google_error=1');}finally{conn?.release();}
});
authRouter.get('/google/accounts',requireAuth,requireAdmin,async(req,res,next)=>{
 try{const [rows]=await pool.execute('SELECT CAST(usuario_id AS CHAR) AS userId,correo_google AS email,habilitado AS enabled,motivo AS reason FROM usuario_google');res.json({accounts:rows});}catch(e){if(e.code==='ER_NO_SUCH_TABLE')return res.json({accounts:[],migrationRequired:true});next(e);}
});
authRouter.put('/google/accounts/:id',requireAuth,requireAdmin,async(req,res,next)=>{
 let conn;
 try{
 const {email,enabled,reason}=req.body||{};const address=typeof email==='string'?email.trim().toLowerCase():'';
 if(!/^\S+@\S+\.\S+$/.test(address)||address.length>254||typeof enabled!=='boolean'||typeof reason!=='string'||reason.length>500||!reason.trim())return res.status(400).json({error:'Correo y motivo de autorización requeridos'});
 conn=await pool.getConnection();await conn.beginTransaction();
 const [users]=await conn.execute('SELECT id FROM usuarios WHERE id=? FOR UPDATE',[req.params.id]);if(!users.length){await conn.rollback();return res.status(404).json({error:'Usuario inexistente'});}
 const [existing]=await conn.execute('SELECT correo_google FROM usuario_google WHERE usuario_id=? FOR UPDATE',[req.params.id]);
 if(existing.length)await conn.execute('UPDATE usuario_google SET google_sub=IF(correo_google=?,google_sub,NULL),correo_google=?,habilitado=?,motivo=? WHERE usuario_id=?',[address,address,enabled,reason,req.params.id]);
 else await conn.execute('INSERT INTO usuario_google(usuario_id,correo_google,habilitado,motivo) VALUES (?,?,?,?)',[req.params.id,address,enabled,reason]);
 await conn.execute('UPDATE sesiones SET revocado_en=NOW() WHERE usuario_id=? AND id<>? AND revocado_en IS NULL',[req.params.id,req.auth.sessionId]);
 await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[req.auth.user.id,'usuarios',req.params.id,'CONFIGURAR_GOOGLE',JSON.stringify({enabled})]);
 await conn.commit();res.json({ok:true});
 }catch(e){if(conn)await conn.rollback();if(e.code==='ER_NO_SUCH_TABLE')return res.status(503).json({error:'Falta instalar la tabla usuario_google'});if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Cuenta Google ya vinculada'});next(e);}finally{conn?.release();}
});
