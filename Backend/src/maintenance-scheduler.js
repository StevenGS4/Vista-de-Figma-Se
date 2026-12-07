import {Router} from 'express';
import {pool} from './config/database.js';
import {requireAuth,requireAdmin} from './auth.js';
import {databaseDiagnostics,withMaintenanceLock} from './maintenance.js';

export const maintenanceScheduleRouter=Router();
maintenanceScheduleRouter.use(requireAuth,requireAdmin);
maintenanceScheduleRouter.use((_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const missing=e=>e.code==='ER_NO_SUCH_TABLE';
const stamp=d=>new Date(d).toISOString().slice(0,19).replace('T',' ');
const intervalDays=new Set([1,7,30]);
const ageDays=new Set([30,60,90,180,365]);

maintenanceScheduleRouter.get('/',async(_req,res,next)=>{
 try{
  const [programs]=await pool.query("SELECT CAST(id AS CHAR) AS id,nombre AS name,intervalo_dias AS intervalDays,antiguedad_dias AS ageDays,DATE_FORMAT(siguiente_utc,'%Y-%m-%dT%H:%i:%sZ') AS nextRun,habilitado AS enabled FROM mantenimiento_programas ORDER BY id DESC");
  const [runs]=await pool.query("SELECT CAST(e.id AS CHAR) AS id,p.nombre AS name,DATE_FORMAT(e.programada_utc,'%Y-%m-%dT%H:%i:%sZ') AS scheduledAt,DATE_FORMAT(e.inicio_utc,'%Y-%m-%dT%H:%i:%sZ') AS startedAt,DATE_FORMAT(e.fin_utc,'%Y-%m-%dT%H:%i:%sZ') AS finishedAt,e.estado AS status,e.resumen AS summary FROM mantenimiento_ejecuciones e JOIN mantenimiento_programas p ON p.id=e.programa_id ORDER BY e.id DESC LIMIT 30");
  res.json({installed:true,programs:programs.map(p=>({...p,enabled:Boolean(p.enabled)})),runs:runs.map(r=>({...r,summary:typeof r.summary==='string'?JSON.parse(r.summary):r.summary}))});
 }catch(e){if(missing(e))return res.json({installed:false,programs:[],runs:[]});next(e);}
});
// Serie histórica derivada de los diagnósticos existentes; no crea tablas adicionales.
maintenanceScheduleRouter.get('/historial',async(req,res,next)=>{
 const days=Number(req.query.days??90);
 if(![30,90,180,365].includes(days))return next(fail('Periodo inválido'));
 try{
  const [rows]=await pool.execute("SELECT DATE_FORMAT(e.fin_utc,'%Y-%m-%dT%H:%i:%sZ') AS at,p.nombre AS program,e.estado AS status,e.resumen AS summary FROM mantenimiento_ejecuciones e JOIN mantenimiento_programas p ON p.id=e.programa_id WHERE e.fin_utc>=DATE_SUB(UTC_TIMESTAMP(),INTERVAL ? DAY) AND e.estado IN ('COMPLETADA','PARCIAL') ORDER BY e.fin_utc DESC,e.id DESC LIMIT 366",[days]);
  const points=rows.slice(0,365).reverse().map(r=>{
   const s=typeof r.summary==='string'?JSON.parse(r.summary):r.summary;
   return {at:r.at,program:r.program,status:r.status,bytes:Number.isFinite(s?.bytes)?s.bytes:null,findings:Number.isFinite(s?.findings)?s.findings:null,unavailable:Number.isFinite(s?.unavailable)?s.unavailable:null,slowQueries:Number.isFinite(s?.slowQueries)?s.slowQueries:null,threadsRunning:Number.isFinite(s?.threadsRunning)?s.threadsRunning:null};
  });
  res.json({installed:true,truncated:rows.length>365,points});
 }catch(e){if(missing(e))return res.json({installed:false,truncated:false,points:[]});next(e);}
});
maintenanceScheduleRouter.post('/',async(req,res,next)=>{
 const {name,interval,days,firstRun,enabled}=req.body??{};
 const at=typeof firstRun==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(firstRun)?Date.parse(firstRun):NaN;
 if(typeof name!=='string'||!name.trim()||name.trim().length>100||!intervalDays.has(interval)||!ageDays.has(days)||!Number.isFinite(at)||at<Date.now()+60000||at>Date.now()+366*86400000||typeof enabled!=='boolean')return next(fail('Revisa el nombre, la frecuencia y la primera ejecución futura (mínimo un minuto)'));
 try{
  await withMaintenanceLock(async conn=>{
   const [[n]]=await conn.query('SELECT COUNT(*) AS n FROM mantenimiento_programas');
   if(Number(n.n)>=20)throw fail('Se alcanzó el límite de 20 programas; solicita revisión técnica',409);
   await conn.beginTransaction();
   try{
    const [r]=await conn.execute('INSERT INTO mantenimiento_programas (nombre,intervalo_dias,antiguedad_dias,siguiente_utc,habilitado,creado_por) VALUES (?,?,?,?,?,?)',[name.trim(),interval,days,stamp(at),Number(enabled),req.auth.user.id]);
    await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[req.auth.user.id,'mantenimiento',r.insertId,'PROGRAMAR_DIAGNOSTICO',JSON.stringify({interval,days,enabled})]);
    await conn.commit();
   }catch(e){await conn.rollback();throw e;}
  });
  res.json({ok:true});
 }catch(e){next(missing(e)?fail('Instala primero la migración de programación',503):e);}
});
maintenanceScheduleRouter.put('/:id/estado',async(req,res,next)=>{
 const {enabled}=req.body??{},id=req.params.id;
 if(!/^[1-9]\d{0,19}$/.test(id)||typeof enabled!=='boolean')return next(fail('Programa inválido'));
 try{
  await withMaintenanceLock(async conn=>{
   await conn.beginTransaction();
   try{
    const [[p]]=await conn.execute('SELECT id FROM mantenimiento_programas WHERE id=? FOR UPDATE',[id]);
    if(!p)throw fail('Programa no encontrado',404);
    await conn.execute('UPDATE mantenimiento_programas SET siguiente_utc=CASE WHEN ?=1 AND siguiente_utc<=UTC_TIMESTAMP() THEN DATE_ADD(UTC_TIMESTAMP(),INTERVAL intervalo_dias DAY) ELSE siguiente_utc END,habilitado=? WHERE id=?',[Number(enabled),Number(enabled),id]);
    await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',[req.auth.user.id,'mantenimiento',id,'ESTADO_PROGRAMA',JSON.stringify({enabled})]);
    await conn.commit();
   }catch(e){await conn.rollback();throw e;}
  });
  res.json({ok:true});
 }catch(e){next(missing(e)?fail('Instala primero la migración de programación',503):e);}
});

export function nextScheduledRun(scheduled,now,days){
 const step=days*86400000;
 return scheduled+(Math.max(0,Math.floor((now-scheduled)/step))+1)*step;
}
export function summarizeDiagnostic(report){
 const failures=report.aging.filter(x=>x.count===null).length+report.integrity.filter(x=>x.count===null).length+Number(Boolean(report.indexError))+Number(Boolean(report.performanceError))+Number(Boolean(report.statusError));
 const metric=name=>{const item=(report.serverStatus??[]).find(x=>x.Variable_name===name);return item&&Number.isFinite(Number(item.Value))?Number(item.Value):null;};
 return {slowQueries:metric('Slow_queries'),threadsRunning:metric('Threads_running'),at:report.at,tables:report.tables.length,bytes:report.tables.reduce((n,t)=>n+t.dataBytes+t.indexBytes,0),indexes:report.indexError?null:report.indexes.length,findings:report.integrity.filter(x=>x.count!==null&&x.count>0).length,unavailable:failures,aging:report.aging.map(x=>({label:x.label,count:x.count})),integrity:report.integrity.map(x=>({label:x.label,count:x.count}))};
}
async function runDueDiagnostic(){
 return withMaintenanceLock(async conn=>{
  let job,runId;
  await conn.beginTransaction();
  try{
   // Con el bloqueo global adquirido no hay otro ejecutor activo de mantenimiento.
   await conn.query("UPDATE mantenimiento_ejecuciones SET estado='INTERRUMPIDA',fin_utc=UTC_TIMESTAMP(),resumen=JSON_OBJECT('message','Ejecución anterior interrumpida; no se repite automáticamente') WHERE estado='EN_CURSO'");
   const [[p]]=await conn.query("SELECT id,intervalo_dias,antiguedad_dias,DATE_FORMAT(siguiente_utc,'%Y-%m-%dT%H:%i:%sZ') AS due,DATE_FORMAT(UTC_TIMESTAMP(),'%Y-%m-%dT%H:%i:%sZ') AS now FROM mantenimiento_programas WHERE habilitado=1 AND siguiente_utc<=UTC_TIMESTAMP() ORDER BY siguiente_utc,id LIMIT 1 FOR UPDATE");
   if(!p){await conn.commit();return;}
   job=p;
   const next=nextScheduledRun(Date.parse(p.due),Date.parse(p.now),Number(p.intervalo_dias));
   const [r]=await conn.execute("INSERT INTO mantenimiento_ejecuciones (programa_id,programada_utc,inicio_utc,estado) VALUES (?,?,UTC_TIMESTAMP(),'EN_CURSO')",[p.id,stamp(p.due)]);
   runId=r.insertId;
   await conn.execute('UPDATE mantenimiento_programas SET siguiente_utc=? WHERE id=?',[stamp(next),p.id]);
   await conn.commit();
  }catch(e){await conn.rollback();throw e;}
  let summary,status;
  try{
   summary=summarizeDiagnostic(await databaseDiagnostics(Number(job.antiguedad_dias)));
   status=summary.unavailable?'PARCIAL':'COMPLETADA';
  }catch(e){console.warn('Diagnóstico programado falló:',e.code||e.message);status='FALLIDA';summary={message:'No se pudo completar el diagnóstico. Consulta los registros técnicos.'};}
  await conn.execute('UPDATE mantenimiento_ejecuciones SET estado=?,fin_utc=UTC_TIMESTAMP(),resumen=? WHERE id=?',[status,JSON.stringify(summary),runId]);
 });
}
export function startMaintenanceScheduler(){
 let running=null,stopped=false,missingLogged=false;
 const tick=()=>{
  if(stopped||running)return;
  running=runDueDiagnostic().then(()=>{missingLogged=false;}).catch(e=>{
   if(missing(e)){if(!missingLogged)console.info('Programación de mantenimiento pendiente de migración SQL');missingLogged=true;}
   else if(e.status!==409)console.error('Programación de mantenimiento:',e.code||e.message);
  }).finally(()=>{running=null;});
 };
 const initial=setTimeout(tick,10000),timer=setInterval(tick,60000);
 initial.unref?.();timer.unref?.();
 return async()=>{stopped=true;clearTimeout(initial);clearInterval(timer);await running;};
}
