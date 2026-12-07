import {Router} from 'express';
import {pool} from './config/database.js';
import {requireAuth,requireAdmin} from './auth.js';

export const maintenanceRouter=Router();
maintenanceRouter.use(requireAuth,requireAdmin);
maintenanceRouter.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});

const periods=new Set([30,60,90,180,365]);
const allowedTables=new Set(['expedientes','inventarios','auditoria','sesiones','usuario_actividad_sesion','usuario_notificaciones','transferencias','prestamos','propuestas_baja','usuarios','series_cadido','secciones_cadido']);
const maxAnalyzeBytes=64*1024*1024;
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const number=v=>Number(v)||0;

async function safeQuery(sql,args=[]){
 try{const [rows]=await pool.execute(sql,args);return {rows,error:null};}
 catch(e){console.warn('Diagnóstico mantenimiento:',e.code||e.message);return {rows:[],error:'Consulta no disponible o excedió su límite de tiempo'};}
}
const bounded='SELECT /*+ MAX_EXECUTION_TIME(3000) */ ';
async function count(sql,args=[]){
 const r=await safeQuery(bounded+'COUNT(*) AS n '+sql,args);
 return {count:r.error?null:number(r.rows[0]?.n),error:r.error};
}
const neededIndexes=[
 ['expedientes',['inventario_id'],'Consulta de expedientes por inventario'],
 ['expedientes',['etapa','deleted_at'],'Inventarios y disponibilidad'],
 ['expedientes',['serie_id','apertura'],'Filtros de serie y fecha'],
 ['inventarios',['area_id'],'Alcance por área'],
 ['sesiones',['token_hash'],'Validación de sesión'],
 ['usuario_actividad_sesion',['sesion_id','ultima_actividad_utc'],'Última actividad de sesión'],
 ['auditoria',['actor_id','id'],'Bitácora por usuario'],
 ['usuario_notificaciones',['usuario_id','contexto'],'Notificaciones por usuario'],
 ['prestamo_expedientes',['expediente_id'],'Historial y disponibilidad de préstamos'],
 ['propuesta_baja_expedientes',['expediente_id'],'Reserva por baja']
];

export async function databaseDiagnostics(days){
 const t=await safeQuery("SELECT TABLE_NAME AS name,ENGINE AS engine,TABLE_ROWS AS estimatedRows,DATA_LENGTH AS dataBytes,INDEX_LENGTH AS indexBytes,DATA_FREE AS freeBytes FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY DATA_LENGTH+INDEX_LENGTH DESC");
 if(t.error)throw fail('No fue posible consultar las tablas',503);
 const tables=t.rows.map(r=>({name:r.name,engine:r.engine,estimatedRows:number(r.estimatedRows),dataBytes:number(r.dataBytes),indexBytes:number(r.indexBytes),freeBytes:number(r.freeBytes),canAnalyze:r.engine==='InnoDB'&&allowedTables.has(r.name)&&number(r.dataBytes)+number(r.indexBytes)<=maxAnalyzeBytes}));
 const idx=await safeQuery("SELECT TABLE_NAME AS tableName,INDEX_NAME AS name,NON_UNIQUE AS nonUnique,SEQ_IN_INDEX AS position,COLUMN_NAME AS columnName,SUB_PART AS subPart,COLLATION AS direction,INDEX_TYPE AS kind,IS_VISIBLE AS visible FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX");
 const grouped=new Map();
 for(const r of idx.rows){const k=JSON.stringify([r.tableName,r.name]);if(!grouped.has(k))grouped.set(k,{tableName:r.tableName,name:r.name,unique:!number(r.nonUnique),kind:r.kind,visible:r.visible,columns:[]});grouped.get(k).columns.push({name:r.columnName,prefix:r.subPart,direction:r.direction});}
 const indexes=[...grouped.values()];
 const candidates=idx.error?[]:neededIndexes.filter(([table])=>tables.some(t=>t.name===table)).map(([table,columns,reason])=>({table,columns,reason,covered:indexes.some(i=>i.tableName===table&&i.visible==='YES'&&i.kind==='BTREE'&&columns.every((c,j)=>i.columns[j]?.name===c&&i.columns[j].prefix==null))}));
 const dup=[];
 for(let i=0;i<indexes.length;i++)for(let j=i+1;j<indexes.length;j++){
  const a=indexes[i],b=indexes[j];
  if(a.tableName===b.tableName&&a.unique===b.unique&&a.kind===b.kind&&a.visible===b.visible&&JSON.stringify(a.columns)===JSON.stringify(b.columns)&&a.columns.every(c=>c.name))dup.push({table:a.tableName,first:a.name,second:b.name});
 }
 const cols=await safeQuery("SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='auditoria'");
 const auditDate=['fecha','creado_en','created_at'].find(c=>cols.rows.some(r=>r.columnName===c));
 const aging=[];
 async function age(id,label,sql,args=[],policy='Conservar; requiere autorización de retención'){
  aging.push({id,label,...await count(sql,args),policy});
 }
 await age('sessions','Sesiones vencidas o revocadas','FROM sesiones WHERE expira_en<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY) OR (revocado_en IS NOT NULL AND revocado_en<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY))',[days,days],'Revisar referencias e historial antes de depurar');
 await age('activity','Periodos de actividad antiguos','FROM usuario_actividad_sesion WHERE ultima_actividad_utc<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY)',[days],'Protegido: historial de conexión');
 await age('notices','Notificaciones revisadas antiguas','FROM usuario_notificaciones WHERE revisada_en IS NOT NULL AND revisada_en<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY)',[days],'Protegido: evita perder el estado de lectura');
 if(auditDate)await age('audit','Bitácora anterior al periodo','FROM auditoria WHERE '+auditDate+'<DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY)',[days],'Protegido: trazabilidad institucional');
 else aging.push({id:'audit',label:'Bitácora anterior al periodo',count:null,error:'Columna de fecha no identificada',policy:'Protegido'});
 await age('trashInventories','Inventarios de Trámite en papelera','FROM inventarios WHERE estado=? AND deleted_at IS NOT NULL AND deleted_at<=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 60 DAY)',['TRAMITE'],'Candidatos a revisión de la política existente de 60 días; no todos son eliminables');
 await age('trashRecords','Expedientes de Trámite en papelera','FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id WHERE e.etapa=? AND e.deleted_at IS NOT NULL AND e.deleted_at<=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 60 DAY) AND i.deleted_at IS NULL',['TRAMITE'],'Candidatos a revisión de la política existente de 60 días; no todos son eliminables');
 await age('disposals','Expedientes con baja definitiva','FROM expedientes e WHERE e.etapa=? AND e.deleted_at IS NOT NULL AND EXISTS (SELECT 1 FROM propuesta_baja_expedientes be JOIN propuestas_baja b ON b.id=be.propuesta_id WHERE be.expediente_id=e.id AND b.estado=?)',['CONCENTRACION','BAJA'],'Protegido: conservar historial y dictámenes');
 const integrity=[];
 for(const [label,sql] of [
 ['Expedientes sin inventario','FROM expedientes e LEFT JOIN inventarios i ON i.id=e.inventario_id WHERE i.id IS NULL'],
 ['Inventarios sin área','FROM inventarios i LEFT JOIN areas a ON a.id=i.area_id WHERE a.id IS NULL'],
 ['Expedientes sin serie','FROM expedientes e LEFT JOIN series_cadido s ON s.id=e.serie_id WHERE s.id IS NULL'],
 ['Vínculos de préstamos sin expediente','FROM prestamo_expedientes p LEFT JOIN expedientes e ON e.id=p.expediente_id WHERE e.id IS NULL'],
 ['Vínculos de baja sin expediente','FROM propuesta_baja_expedientes b LEFT JOIN expedientes e ON e.id=b.expediente_id WHERE e.id IS NULL'],
 ['Expedientes prestados en propuesta de baja','FROM expedientes e WHERE e.disponibilidad=\'PRESTADO\' AND EXISTS (SELECT 1 FROM propuesta_baja_expedientes be JOIN propuestas_baja b ON b.id=be.propuesta_id WHERE be.expediente_id=e.id AND b.estado=\'PROPUESTA\')']
 ])integrity.push({label,...await count(sql)});
 const perf=await safeQuery("SELECT DIGEST AS digest,COUNT_STAR AS executions,ROUND(SUM_TIMER_WAIT/1000000000000,3) AS totalSeconds,ROUND(AVG_TIMER_WAIT/1000000000,3) AS avgMs,SUM_ROWS_EXAMINED AS examined,SUM_ROWS_SENT AS returned FROM performance_schema.events_statements_summary_by_digest WHERE SCHEMA_NAME=DATABASE() AND DIGEST IS NOT NULL ORDER BY SUM_TIMER_WAIT DESC LIMIT 15");
 const status=await safeQuery("SHOW GLOBAL STATUS WHERE Variable_name IN ('Uptime','Threads_connected','Threads_running','Slow_queries','Innodb_buffer_pool_read_requests','Innodb_buffer_pool_reads')");
 return {at:new Date().toISOString(),days,tables,indexes,indexError:idx.error,candidates,duplicates:dup,aging,integrity,performance:perf.rows,performanceError:perf.error,serverStatus:status.rows,statusError:status.error};
}
// Coordina diagnóstico manual, programado y ANALYZE incluso entre instancias.
export async function withMaintenanceLock(work){
 let conn,locked=false,discard=false;
 try{
  conn=await pool.getConnection();
  const [[row]]=await conn.query("SELECT GET_LOCK(CONCAT('semarnat-maint-',LEFT(SHA2(DATABASE(),256),40)),0) AS acquired");
  if(Number(row.acquired)!==1)throw fail('Ya existe un mantenimiento en ejecución',409);
  locked=true;
  return await work(conn);
 }finally{
  if(conn){
   try{if(locked)await conn.query("SELECT RELEASE_LOCK(CONCAT('semarnat-maint-',LEFT(SHA2(DATABASE(),256),40)))");}catch{discard=true;}
   if(discard)conn.destroy();else conn.release();
  }
 }
}
maintenanceRouter.get('/conexion',async(_req,res,next)=>{
 const start=Date.now();
 try{
  const [[row]]=await pool.query("SELECT 1 AS ok,VERSION() AS version,DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%sZ') AS at");
  if(Number(row.ok)!==1)throw fail('No se pudo verificar MySQL',503);
  res.json({ok:true,version:row.version,at:row.at,latencyMs:Date.now()-start});
 }catch(e){console.warn('Comprobación MySQL:',e.code||e.message);next(fail('No se pudo verificar la conexión a MySQL',503));}
});
let diagnosticRunning=false;
maintenanceRouter.get('/diagnostico',async(req,res,next)=>{
 const days=Number(req.query.days??30);
 if(!periods.has(days))return next(fail('Periodo inválido'));
 if(diagnosticRunning)return next(fail('Ya hay un diagnóstico en curso. Intenta nuevamente.',409));
 diagnosticRunning=true;
 try{res.json(await withMaintenanceLock(()=>databaseDiagnostics(days)));}catch(e){next(e);}finally{diagnosticRunning=false;}
});
maintenanceRouter.post('/estadisticas',async(req,res,next)=>{
 const {table,confirmation,backupVerified}=req.body??{};
 if(!allowedTables.has(table)||confirmation!=='ACTUALIZAR '+table||backupVerified!==true)return next(fail('Selecciona una tabla y confirma el respaldo y la operación'));
 let conn,locked=false,oldTimeout,discard=false;
 try{
  conn=await pool.getConnection();
  const [[lock]]=await conn.query("SELECT GET_LOCK(CONCAT('semarnat-maint-',LEFT(SHA2(DATABASE(),256),40)),0) AS acquired");
  if(number(lock.acquired)!==1)throw fail('Ya existe un mantenimiento en ejecución',409);
  locked=true;
  const [[meta]]=await conn.execute("SELECT ENGINE AS engine,DATA_LENGTH+INDEX_LENGTH AS bytes FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND TABLE_TYPE='BASE TABLE'",[table]);
  if(!meta||meta.engine!=='InnoDB'||number(meta.bytes)>maxAnalyzeBytes)throw fail('Tabla no elegible; requiere mantenimiento especializado',409);
  const [[settings]]=await conn.query('SELECT @@SESSION.lock_wait_timeout AS timeout');
  oldTimeout=number(settings.timeout);
  await conn.query('SET SESSION lock_wait_timeout=3');
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[req.auth.user.id,'mantenimiento',0,'ANALYZE_TABLE_SOLICITADO',JSON.stringify({table})]);
  // Identificador de lista cerrada, nunca SQL arbitrario enviado por el cliente.
  const [result]=await conn.query('ANALYZE TABLE '+table);
  const ok=result.some(r=>String(r.Msg_type).toLowerCase()==='status'&&String(r.Msg_text).toUpperCase()==='OK')&&!result.some(r=>String(r.Msg_type).toLowerCase()==='error');
  let audited=true;
  try{await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[req.auth.user.id,'mantenimiento',0,'ANALYZE_TABLE_RESULTADO',JSON.stringify({table,ok})]);}catch(e){audited=false;console.error('No se pudo auditar resultado de mantenimiento:',e.code||e.message);}
  res.json({table,ok,audited,at:new Date().toISOString(),result:result.map(r=>({type:r.Msg_type,message:r.Msg_text}))});
 }catch(e){next(e);}finally{
  if(conn){
   try{if(oldTimeout!==undefined)await conn.query('SET SESSION lock_wait_timeout='+oldTimeout);if(locked)await conn.query("SELECT RELEASE_LOCK(CONCAT('semarnat-maint-',LEFT(SHA2(DATABASE(),256),40)))");}
   catch{discard=true;}
   if(discard)conn.destroy();else conn.release();
  }
 }
});
