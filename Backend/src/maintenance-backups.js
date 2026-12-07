import {Router} from 'express';
import {pool} from './config/database.js';
import {requireAuth,requireAdmin} from './auth.js';
import {withMaintenanceLock} from './maintenance.js';
import {backupKey,readBackupHeader,encryptBackup,verifyBackup,publishFile} from './backup-format.js';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {access,realpath,statfs,readdir,readFile,writeFile,rename,unlink,mkdtemp,rm,lstat,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,isAbsolute,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

export const backupRouter=Router();
backupRouter.use(requireAuth,requireAdmin);
backupRouter.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const minFree=256*1024**2,maxBytes=1024**3;
const root=fileURLToPath(new URL('../../',import.meta.url));
const tokenPattern=/^\d{8}T\d{6}Z-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tokenFor=(createdAt,id)=>createdAt.slice(0,19).replace(/[-:]/g,'')+'Z-'+id;
const fileName=id=>id+'.smbak';
const today=()=>new Date().toISOString().slice(0,10);
const isUnder=(p,base)=>p===base||p.startsWith(base+sep);
const emptyPolicy={enabled:false,hour:2,lastScheduledDate:null,actor:null};
let running=null,verifying=false,stopped=false;

async function config(){
 const blockers=[];
 let key,dir,free=null;
 const database=process.env.DB_NAME||'';
 const dump=process.env.SEMARNAT_MYSQLDUMP||'';
 const user=process.env.SEMARNAT_BACKUP_DB_USER||'',password=process.env.SEMARNAT_BACKUP_DB_PASSWORD||'';
 const ssl=process.env.SEMARNAT_BACKUP_SSL_MODE||'REQUIRED';
 if(!/^[A-Za-z0-9_]+$/.test(database))blockers.push('Nombre de base de datos no compatible con el respaldo');
 if(!user||!password||/[\r\n\0]/.test(user+password+(process.env.DB_HOST||'')))blockers.push('Configura una cuenta MySQL exclusiva para respaldos');
 if(!['REQUIRED','PREFERRED'].includes(ssl))blockers.push('Modo TLS de respaldo inválido');
 try{key=backupKey(process.env.SEMARNAT_BACKUP_KEY);}catch{blockers.push('Falta la clave de cifrado de 32 bytes');}
 try{if(!isAbsolute(dump))throw Error();await access(dump,constants.X_OK);}catch{blockers.push('Configura un cliente mysqldump ejecutable compatible con MySQL 8');}
 try{
  if(process.env.SEMARNAT_BACKUP_PERSISTENT!=='true'||!isAbsolute(process.env.SEMARNAT_BACKUP_DIR||''))throw Error();
  dir=await realpath(process.env.SEMARNAT_BACKUP_DIR);
  if(dir==='/'||isUnder(dir,resolve(root))||isUnder(dir,resolve(tmpdir()))||isUnder(dir,'/var/tmp')||isUnder(dir,'/var/lib/mysql'))throw Error();
  const metadata=await lstat(dir);if(!metadata.isDirectory()||(metadata.mode&0o077)!==0)throw Error();
  await access(dir,constants.R_OK|constants.W_OK|constants.X_OK);
  const info=await statfs(dir);free=info.bavail*info.bsize;
 }catch{dir=null;blockers.push('Configura y confirma un directorio privado en almacenamiento persistente separado');}
 return {ready:blockers.length===0,blockers,dir,key,dump,user,password,ssl,database,free};
}
async function requireConfig(){const c=await config();if(!c.ready)throw fail('Respaldo no configurado; consulta los requisitos en Mantenimiento',503);return c;}
async function requireSpace(c){const f=await statfs(c.dir);if(f.bavail*f.bsize<minFree+16*1024**2)throw fail('Espacio libre insuficiente en el destino de respaldos',409);}
async function readJson(c,name,fallback){try{return JSON.parse(await readFile(join(c.dir,name),'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
async function writeJson(c,name,data){
 const tmp=join(c.dir,'.'+randomUUID()+'.tmp');
 try{const fd=await open(tmp,'wx',0o600);try{await fd.writeFile(JSON.stringify(data));await fd.sync();}finally{await fd.close();}await rename(tmp,join(c.dir,name));const dir=await open(c.dir,'r');try{await dir.sync();}finally{await dir.close();}}finally{await unlink(tmp).catch(()=>{});}
}
async function policy(c){
 const p=await readJson(c,'backup-policy.json',emptyPolicy);
 if(typeof p.enabled!=='boolean'||!Number.isInteger(p.hour)||p.hour<0||p.hour>23)throw fail('Política de respaldos inválida; requiere revisión técnica',409);
 return p;
}
async function audit(actor,action,detail){
 await pool.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[actor,'mantenimiento',0,action,JSON.stringify(detail)]);
}
const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
async function dumpToFile(c,temp,metadata){
 const work=await mkdtemp(join(tmpdir(),'semarnat-dump-'));
 let child,timer,finished;
 try{
  const options=join(work,'client.cnf');
  await writeFile(options,'[client]\nhost='+quote(process.env.DB_HOST)+'\nport='+Number(process.env.DB_PORT||3306)+'\nuser='+quote(c.user)+'\npassword='+quote(c.password)+'\nprotocol=TCP\nssl-mode='+c.ssl+'\n',{flag:'wx',mode:0o600});
  const args=['--defaults-file='+options,'--single-transaction','--quick','--skip-lock-tables','--skip-add-locks','--skip-add-drop-table','--no-tablespaces','--set-gtid-purged=OFF','--column-statistics=0','--routines','--events','--triggers','--hex-blob','--default-character-set=utf8mb4',c.database];
  child=spawn(c.dump,args,{stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH||'/usr/bin:/bin',HOME:work,LANG:'C',TZ:'UTC'},shell:false});
  child.stderr.resume();
  finished=new Promise(resolve=>{child.once('error',()=>resolve({code:null,error:true}));child.once('close',(code,signal)=>resolve({code,signal}));});
  timer=setTimeout(()=>child.kill('SIGKILL'),15*60*1000);timer.unref?.();
  try{await encryptBackup(child.stdout,temp,metadata,c.key,{maxBytes,checkSpace:()=>requireSpace(c)});}
  catch(e){child.kill('SIGKILL');await finished;throw e;}
  const result=await finished;
  if(result.code!==0||result.signal||result.error)throw Error('mysqldump no finalizó correctamente; revisa el cliente y los permisos de la cuenta de respaldo');
 }finally{
  clearTimeout(timer);
  if(child&&child.exitCode===null&&child.signalCode===null){child.kill('SIGKILL');await finished;}
  await rm(work,{recursive:true,force:true});
 }
}
async function performBackup(c,conn,job){
 let temp;
 try{
  await requireSpace(c);
  // Las tablas no transaccionales no permiten garantizar la coherencia de esta copia.
  const [[bad]]=await conn.query("SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND ENGINE<>'InnoDB'");
  if(Number(bad.n)!==0)throw fail('Existen tablas no InnoDB; se requiere un respaldo especializado',409);
  const metadata={id:job.id,createdAt:job.startedAt,database:c.database,origin:job.origin,coverage:'mysql-schema-and-data',externalFiles:false};
  const token=tokenFor(metadata.createdAt,metadata.id);
  temp=join(c.dir,'.'+token+'.partial');
  await dumpToFile(c,temp,metadata);
  const verification=await verifyBackup(temp,c.key);
  const final=join(c.dir,fileName(token));
  await publishFile(temp,final);temp=null;
  const info=await lstat(final);
  await writeJson(c,'verify-'+token+'.json',{...verification,mtimeMs:info.mtimeMs});
  return {token,...verification};
 }finally{if(temp)await unlink(temp).catch(()=>{});}
}
function beginBackup(c,origin,actor){
 if(stopped||running||verifying)throw fail('Ya existe una operación de respaldo en curso',409);
 const job={id:randomUUID(),origin,startedAt:new Date().toISOString(),state:'EN_CURSO'};
 running=(async()=>{
  try{
   await withMaintenanceLock(async conn=>{
    if(origin==='programado'){
     const p=await policy(c),day=today();
     if(!p.enabled||p.lastScheduledDate===day||new Date().getUTCHours()<p.hour)return;
     // Reclamar la fecha antes del trabajo evita duplicados tras reinicio.
     await writeJson(c,'backup-policy.json',{...p,lastScheduledDate:day});
    }
    await writeJson(c,'backup-last-job.json',job);
    try{
     const result=await performBackup(c,conn,job);
     await writeJson(c,'backup-last-job.json',{...job,state:'COMPLETADA',finishedAt:new Date().toISOString(),...result});
     try{await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[actor,'mantenimiento',0,'RESPALDO_RESULTADO',JSON.stringify({id:job.id,origin,state:'COMPLETADA'})]);}catch(e){console.error('Auditoría de resultado de respaldo:',e.code||e.message);}
    }catch(e){
     console.error('Respaldo MySQL:',e.code||e.message);
     await writeJson(c,'backup-last-job.json',{...job,state:'FALLIDA',finishedAt:new Date().toISOString(),message:'No se completó el respaldo. Revisa espacio, cliente, permisos y registros técnicos.'});
    }
   });
  }catch(e){
   if(e.status!==409)console.error('Coordinación de respaldo:',e.code||e.message);
   if(origin==='manual')try{await writeJson(c,'backup-last-job.json',{...job,state:'FALLIDA',finishedAt:new Date().toISOString(),message:e.status===409?'Otro mantenimiento está en ejecución. Intenta de nuevo.':'No fue posible iniciar o registrar el respaldo.'});}catch(err){console.error('Registro de respaldo:',err.code||err.message);}
  }
 })().finally(()=>{running=null;});
 return job;
}
async function lookup(c,token){
 if(!tokenPattern.test(token))throw fail('Identificador de respaldo inválido');
 const file=join(c.dir,fileName(token));
 try{const info=await lstat(file);if(!info.isFile()||info.isSymbolicLink())throw Error();return {file,info};}catch{throw fail('Respaldo no encontrado',404);}
}
backupRouter.get('/',async(_req,res,next)=>{
 try{
  const c=await config();
  if(!c.ready)return res.json({ready:false,blockers:c.blockers,freeBytes:c.free,policy:emptyPolicy,job:null,backups:[],total:0});
  const p=await policy(c),last=await readJson(c,'backup-last-job.json',null);
  const names=(await readdir(c.dir)).filter(n=>n.endsWith('.smbak')&&tokenPattern.test(n.slice(0,-6))).sort().reverse();
  const backups=[];
  for(const name of names.slice(0,50)){
   const token=name.slice(0,-6);
   try{
    const {file,info}=await lookup(c,token),meta=await readBackupHeader(file);
    if(tokenFor(meta.header.createdAt,meta.header.id)!==token)throw Error('Identidad de respaldo inválida');
    const verified=await readJson(c,'verify-'+token+'.json',null);
    backups.push({token,createdAt:meta.header.createdAt,bytes:info.size,origin:meta.header.origin,verifiedAt:verified?.bytes===info.size&&verified?.mtimeMs===info.mtimeMs?verified.verifiedAt:null,sha256:verified?.bytes===info.size&&verified?.mtimeMs===info.mtimeMs?verified.sha256:null,error:null});
   }catch{backups.push({token,createdAt:null,bytes:0,origin:null,verifiedAt:null,sha256:null,error:'No se pudo leer el respaldo; requiere revisión técnica'});}
  }
  const job=last?.state==='EN_CURSO'&&!running?{...last,state:'INTERRUMPIDA',message:'El servidor se detuvo antes de registrar el resultado. Revisa el listado y los archivos parciales.'}:last;
  res.json({ready:true,blockers:[],freeBytes:c.free,policy:{enabled:p.enabled,hour:p.hour,lastScheduledDate:p.lastScheduledDate},job,backups,total:names.length,busy:Boolean(running||verifying)});
 }catch(e){next(e);}
});
backupRouter.post('/crear',async(req,res,next)=>{
 try{
  if(req.body?.confirmation!=='GENERAR RESPALDO')throw fail('Confirma la creación del respaldo cifrado');
  const c=await requireConfig();
  if(running||verifying)throw fail('Ya hay un respaldo o verificación en curso',409);
  await audit(req.auth.user.id,'RESPALDO_SOLICITADO',{origin:'manual'});
  res.status(202).json(beginBackup(c,'manual',req.auth.user.id));
 }catch(e){next(e);}
});
backupRouter.put('/politica',async(req,res,next)=>{
 try{
  const {enabled,hour,confirmation}=req.body??{};
  if(typeof enabled!=='boolean'||!Number.isInteger(hour)||hour<0||hour>23||confirmation!=='GUARDAR POLITICA')throw fail('Configuración de respaldo inválida');
  const c=await requireConfig();
  await withMaintenanceLock(async()=>{
   const old=await policy(c);
   await audit(req.auth.user.id,'POLITICA_RESPALDO',{enabled,hour});
   await writeJson(c,'backup-policy.json',{...old,enabled,hour,actor:String(req.auth.user.id)});
  });
  res.json({ok:true});
 }catch(e){next(e);}
});
backupRouter.post('/:token/verificar',async(req,res,next)=>{
 try{
  if(running||verifying)throw fail('Ya hay una operación de respaldo en curso',409);
  verifying=true;
  try{
   const c=await requireConfig(),{file,info}=await lookup(c,req.params.token);
   await audit(req.auth.user.id,'VERIFICAR_RESPALDO',{token:req.params.token});
   const verified=await withMaintenanceLock(async()=>{
    // Una comprobación nueva sustituye el certificado anterior, incluso si falla.
    await writeJson(c,'verify-'+req.params.token+'.json',{verifiedAt:null,sha256:null});
    const result=await verifyBackup(file,c.key),after=await lstat(file);
    if(info.size!==after.size||info.mtimeMs!==after.mtimeMs)throw Error('El archivo cambió durante la verificación');
    await writeJson(c,'verify-'+req.params.token+'.json',{...result,mtimeMs:after.mtimeMs});return result;
   });
   res.json(verified);
  }finally{verifying=false;}
 }catch(e){next(e.status?e:fail('El respaldo no superó la comprobación criptográfica o no pudo leerse',409));}
});
backupRouter.get('/:token/descargar',async(req,res,next)=>{
 try{
  const c=await requireConfig(),{file}=await lookup(c,req.params.token);
  await audit(req.auth.user.id,'DESCARGAR_RESPALDO_CIFRADO',{token:req.params.token});
  res.download(file,fileName(req.params.token),{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}},e=>{if(e&&!res.headersSent)next(e);else if(e)res.destroy(e);});
 }catch(e){next(e);}
});
export function startBackupScheduler(){
 stopped=false;
 let checking=false;
 const tick=async()=>{
  if(stopped||running||verifying||checking||process.env.SEMARNAT_BACKUP_PERSISTENT!=='true')return;
  checking=true;
  try{
   const c=await config();if(!c.ready)return;
   const p=await policy(c);
   if(p.enabled&&p.lastScheduledDate!==today()&&new Date().getUTCHours()>=p.hour&&!stopped&&!running&&!verifying)beginBackup(c,'programado',p.actor);
  }catch(e){console.error('Programación de respaldo:',e.code||e.message);}finally{checking=false;}
 };
 const timer=setInterval(()=>void tick(),60000);timer.unref?.();
 return async()=>{stopped=true;clearInterval(timer);await running;};
}
