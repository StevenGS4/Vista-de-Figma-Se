import express from 'express';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { pool } from './config/database.js';
import { requireAuth,requireAdmin,readUser,passwordValid,roleNames,sessionPresence } from './auth.js';

export const usersRouter=express.Router();
usersRouter.use(requireAuth);
const allowedRoles=new Set(Object.values(roleNames));
const interfacePermissions=new Set([
 'register-records','edit-records','view-records','prepare-transfers','approve-area-transfers',
 'review-transfers','accept-transfers','register-loans','register-returns','update-location',
 'download-inventories','manage-users',
]);
const isValidEmail=e=>typeof e==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)&&e.length<=254;
const validate=data=>{
 if(typeof data.firstName!=='string'||!data.firstName.trim()||typeof data.paternalName!=='string'||!data.paternalName.trim()) return 'Nombre y apellido paterno son obligatorios';
 if(data.title!==undefined&&(typeof data.title!=='string'||data.title.trim().length>120)) return 'Título o cargo inválido';
 if(!isValidEmail(data.email)) return 'Correo inválido';
 if(typeof data.areaId!=='string') return 'Área inválida';
 if(!Array.isArray(data.roles)||!data.roles.length||data.roles.some(r=>!allowedRoles.has(r))) return 'Roles inválidos';
 if(!['Activo','Inactivo'].includes(data.status)) return 'Estado inválido';
 return null;
};
usersRouter.get('/interface-permissions',async(_req,res,next)=>{
 try {
   const [rows]=await pool.query('SELECT permisos FROM configuracion_permisos_interfaz WHERE id=1');
   const value=rows[0]?.permisos??null;
   res.json({permissions:typeof value==='string'?JSON.parse(value):value});
 } catch(error) {
   if(error.code==='ER_NO_SUCH_TABLE') return res.json({permissions:null});
   next(error);
 }
});
usersRouter.use(requireAdmin);
usersRouter.put('/interface-permissions',async(req,res,next)=>{
 const matrix=req.body?.permissions;
 if(!matrix || Object.keys(matrix).length!==allowedRoles.size ||
   [...allowedRoles].some(role=>!Array.isArray(matrix[role]) ||
     matrix[role].some(permission=>!interfacePermissions.has(permission))) ||
   !matrix[roleNames.ADMIN].includes('manage-users')){
   return res.status(400).json({error:'La configuración de permisos es inválida. Conserva Administrar usuarios en el rol administrador.'});
 }
 const permissions=Object.fromEntries([...allowedRoles].map(role=>[role,[...new Set(matrix[role])]]));
 try {
   await pool.execute(
     'INSERT INTO configuracion_permisos_interfaz(id,permisos) VALUES (1,?) ON DUPLICATE KEY UPDATE permisos=?',
     [JSON.stringify(permissions),JSON.stringify(permissions)],
   );
   res.json({permissions});
 } catch(error){
   if(error.code==='ER_NO_SUCH_TABLE') return res.status(503).json({error:'Falta aplicar la migración 031 para guardar los permisos de interfaz.'});
   next(error);
 }
});
usersRouter.put('/:id/roles',async(req,res,next)=>{
 const id=Number(req.params.id);
 const roles=req.body?.roles;
 if(!Number.isSafeInteger(id)||id<1||!Array.isArray(roles)||!roles.length||
    roles.some(role=>!allowedRoles.has(role))){
   return res.status(400).json({error:'Selecciona al menos un rol válido.'});
 }
 if(String(id)===String(req.auth.user.id)&&!roles.includes(roleNames.ADMIN)){
   return res.status(400).json({error:'Conserva el rol de administrador en tu propia cuenta.'});
 }
 const conn=await pool.getConnection();
 try {
   await conn.beginTransaction();
   const [users]=await conn.execute('SELECT id FROM usuarios WHERE id=? FOR UPDATE',[id]);
   if(!users.length) throw Object.assign(new Error('Usuario no encontrado'),{status:404});
   const [known]=await conn.query('SELECT id,nombre FROM roles');
   const selected=[...new Set(roles)].map(role=>known.find(item=>item.nombre===role));
   if(selected.some(role=>!role)) throw Object.assign(new Error('Rol inválido'),{status:400});
   await conn.execute('DELETE FROM usuario_roles WHERE usuario_id=?',[id]);
   for(const role of selected){
     await conn.execute('INSERT INTO usuario_roles(usuario_id,rol_id) VALUES (?,?)',[id,role.id]);
   }
   await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
     [req.auth.user.id,'usuarios',id,'EDITAR_USUARIO',JSON.stringify({title:'Actualización de roles',roles})]);
   await conn.commit();
   res.json({user:await readUser(id)});
 }catch(error){await conn.rollback();next(error);}
 finally{conn.release();}
});
usersRouter.get('/areas',async(_req,res,next)=>{
 try {const [rows]=await pool.query('SELECT id,codigo,nombre,superior_id,activo FROM areas ORDER BY nombre');res.json({areas:rows});}catch(e){next(e);}
});
usersRouter.get('/role-permissions',async(_req,res,next)=>{
 try {const [rows]=await pool.query('SELECT r.nombre AS role,p.permiso_codigo AS permission FROM rol_permisos p JOIN roles r ON r.id=p.rol_id ORDER BY r.id');res.json({permissions:rows});}catch(e){next(e);}
});
usersRouter.get('/presence',requireAdmin,async(_req,res,next)=>{
 try{
  const [rows]=await pool.query(`SELECT s.id,s.usuario_id,u.estado,
   (s.revocado_en IS NULL AND s.expira_en>NOW()) AS valid,
   DATE_FORMAT(MIN(a.inicio_utc),'%Y-%m-%dT%H:%i:%sZ') AS login,
   DATE_FORMAT(MAX(a.ultima_actividad_utc),'%Y-%m-%dT%H:%i:%sZ') AS activity
   FROM sesiones s JOIN usuarios u ON u.id=s.usuario_id
   LEFT JOIN usuario_actividad_sesion a ON a.sesion_id=s.id
   GROUP BY s.id,s.usuario_id,u.estado,s.revocado_en,s.expira_en`);
  const result={};const now=Date.now();
  for(const row of rows){
   const id=String(row.usuario_id),p=result[id]??={status:'offline',lastLogin:null,lastActivity:null};
   if(row.login&&(!p.lastLogin||row.login>p.lastLogin))p.lastLogin=row.login;
   if(row.activity&&(!p.lastActivity||row.activity>p.lastActivity))p.lastActivity=row.activity;
   const live=row.valid&&row.estado==='ACTIVO'?sessionPresence(row.id,now):null;
   const recentActivity=row.activity?now-Date.parse(row.activity):Infinity;
   const status=row.valid&&row.estado==='ACTIVO'?(live?(now-live.active<300000?'online':'away'):(recentActivity>=0&&recentActivity<120000?'online':'offline')):'offline';
   if(status==='online'||(status==='away'&&p.status==='offline'))p.status=status;
  }
  res.set('Cache-Control','private, no-store').json({presence:result});
 }catch(e){next(e);}
});
usersRouter.get('/',async(_req,res,next)=>{
 try {const [rows]=await pool.query('SELECT id FROM usuarios ORDER BY id');const users=await Promise.all(rows.map(r=>readUser(r.id)));res.json({users});}catch(e){next(e);}
});
usersRouter.post('/',async(req,res,next)=>{
 const data=req.body||{};const issue=validate(data);
 const google=data.googleAccess;
 if(google!==undefined&&(!google||google.enabled!==true||!isValidEmail(google.email)||typeof google.reason!=='string'||!google.reason.trim()||google.reason.length>500))return res.status(400).json({error:'Configuración Google inválida'});
 if(issue||!passwordValid(data.password)) return res.status(400).json({error:issue||'La contraseña debe tener entre 8 y 128 caracteres, al menos una mayúscula, una minúscula y un número.'});
 const conn=await pool.getConnection();
 try {
   await conn.beginTransaction();
   const [area]=await conn.execute('SELECT id FROM areas WHERE codigo=? AND activo=1',[data.areaId]);
   if(data.areaId&&!area.length) throw Object.assign(new Error('Área inexistente o inactiva'),{status:400});
   const code='USR-'+randomUUID().slice(0,20);
   const hash=await bcrypt.hash(data.password,12);
   const [result]=await conn.execute(`INSERT INTO usuarios(codigo,tratamiento,nombres,apellido_paterno,apellido_materno,correo,password_hash,area_id,estado,cambiar_password)
      VALUES(?,?,?,?,?,?,?,?,?,1)`,[code,data.title?.trim()||null,data.firstName.trim(),data.paternalName.trim(),String(data.maternalName||'').trim(),
      data.email.trim().toLowerCase(),hash,area[0]?.id??null,data.status==='Activo'?'ACTIVO':'INACTIVO']);
   if(google)await conn.execute('INSERT INTO usuario_google(usuario_id,correo_google,habilitado,motivo) VALUES (?,?,1,?)',[result.insertId,google.email.trim().toLowerCase(),google.reason.trim()]);
   const [known]=await conn.query('SELECT id,nombre FROM roles');
   for(const role of [...new Set(data.roles)]) {
     const item=known.find(r=>r.nombre===role);if(!item) throw Object.assign(new Error('Rol inválido'),{status:400});
     await conn.execute('INSERT INTO usuario_roles(usuario_id,rol_id) VALUES (?,?)',[result.insertId,item.id]);
   }
   await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
     [req.auth.user.id,'usuarios',result.insertId,'CREAR_USUARIO',JSON.stringify({folio:[data.title,data.firstName,data.paternalName,data.maternalName].filter(Boolean).join(' ')})]);
   await conn.commit();res.status(201).json({user:await readUser(result.insertId)});
 }catch(e){await conn.rollback();if(e.code==='ER_NO_SUCH_TABLE'&&google)return res.status(503).json({error:'Falta instalar la tabla usuario_google'});if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'El correo de usuario o Google ya está registrado'});next(e);}
 finally{conn.release();}
});
usersRouter.put('/:id',async(req,res,next)=>{
 const id=Number(req.params.id),data=req.body||{},issue=validate(data);
 if(!Number.isSafeInteger(id)||id<1||issue) return res.status(400).json({error:issue||'Usuario inválido'});
 if(String(id)===String(req.auth.user.id)&&(!data.roles.includes(roleNames.ADMIN)||data.status!=='Activo'))
   return res.status(400).json({error:'Conserva activa tu propia cuenta con el rol de administrador.'});
 if(data.password && !passwordValid(data.password))return res.status(400).json({error:'Contraseña inválida'});
 const conn=await pool.getConnection();
 try {
   await conn.beginTransaction();
   const [existing]=await conn.execute('SELECT id,area_id FROM usuarios WHERE id=? FOR UPDATE',[id]);
   if(!existing.length)throw Object.assign(new Error('Usuario no encontrado'),{status:404});
   const [area]=await conn.execute('SELECT id FROM areas WHERE codigo=? AND activo=1',[data.areaId]);
   if(data.areaId&&!area.length)throw Object.assign(new Error('Área inválida'),{status:400});
   const [known]=await conn.query('SELECT id,nombre FROM roles');
   for(const r of data.roles)if(!known.some(x=>x.nombre===r))throw Object.assign(new Error('Rol inválido'),{status:400});
   await conn.execute(`UPDATE usuarios SET tratamiento=IF(?, ?, tratamiento),nombres=?,apellido_paterno=?,apellido_materno=?,correo=?,area_id=?,estado=?
      WHERE id=?`,[data.title!==undefined,data.title?.trim()||null,data.firstName.trim(),data.paternalName.trim(),String(data.maternalName||'').trim(),
      data.email.trim().toLowerCase(),data.areaId?(area[0]?.id??existing[0].area_id):null,data.status==='Activo'?'ACTIVO':'INACTIVO',id]);
   if(data.password){
     await conn.execute('UPDATE usuarios SET password_hash=?,cambiar_password=1 WHERE id=?',[await bcrypt.hash(data.password,12),id]);
   }
   await conn.execute('DELETE FROM usuario_roles WHERE usuario_id=?',[id]);
   for(const r of [...new Set(data.roles)]){
     const role=known.find(x=>x.nombre===r);
     await conn.execute('INSERT INTO usuario_roles(usuario_id,rol_id) VALUES (?,?)',[id,role.id]);
   }
   await conn.execute('UPDATE sesiones SET revocado_en=NOW() WHERE usuario_id=? AND revocado_en IS NULL',[id]);
   await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
     [req.auth.user.id,'usuarios',id,'EDITAR_USUARIO',JSON.stringify({folio:[data.title,data.firstName,data.paternalName,data.maternalName].filter(Boolean).join(' ')})]);
   await conn.commit();res.json({user:await readUser(id)});
 }catch(e){await conn.rollback();if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Correo duplicado'});next(e);}
 finally{conn.release();}
});
