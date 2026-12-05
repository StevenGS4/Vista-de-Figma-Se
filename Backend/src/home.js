import { loanOverdueBefore, loanTiming } from './loan-timing.js';
import { concentrationVisibility } from './concentration-policy.js';
import { utcTimestamp, sqlTimeInTepic } from './tepic-time.js';
import express from 'express';
import { pool } from './config/database.js';
import { requireAuth, requireAdmin } from './auth.js';
import { readOverdueLoanReports } from './loans.js';
import { readReturnIncident } from './loan-policy.js';
import { noticeScope, recordSessionActivity, saveNotices, staffNotices } from './profile-activity.js';

// Solo acciones realizadas por la cuenta autenticada. La tabla auditoria ya
// forma parte del modelo existente; no se requiere ninguna migración.
export const homeRouter = express.Router();
homeRouter.use(requireAuth);

const titles = {
  inventarios: { CREAR: 'Inventario registrado', ACTUALIZAR: 'Inventario actualizado', ELIMINAR: 'Inventario eliminado' },
  transferencias: {
    SOLICITAR: 'Transferencia solicitada', REENVIAR: 'Transferencia reenviada',
    VISTO_BUENO: 'Visto bueno registrado', OBSERVAR: 'Observaciones registradas',
    ACEPTAR: 'Transferencia aceptada', RECEPCION: 'Recepción física registrada',
  },
  prestamos: { ENTREGA: 'Préstamo registrado', DEVOLUCION: 'Devolución registrada', REPORTE_TARDANZA: 'Reporte por tardanza emitido' },
  expedientes: { ACTUALIZAR_UBICACION: 'Ubicación actualizada' },
  exportaciones: { DESCARGAR: 'Inventario Excel descargado' },
};
const modules = {
  inventarios: 'tramite', transferencias: 'transferencias',
  prestamos: 'prestamos', expedientes: 'concentracion', exportaciones: 'inventarios',
};
const safeDetail = value => {
  try {
    const obj = typeof value === 'string' ? JSON.parse(value) : value;
    if (!obj || typeof obj !== 'object') return '';
    return String(obj.folio || obj.inventoryId || obj.type || '').slice(0,110);
  } catch { return ''; }
};

homeRouter.get('/actividad', async (req,res,next) => {
  try {
    if (req.auth.user.mustChangePassword) return res.status(403).json({ error: 'Primero cambia tu contraseña' });
    const [rows, fields] = await pool.execute(
      'SELECT * FROM auditoria WHERE actor_id=? ORDER BY id DESC LIMIT 5',
      [req.auth.user.id],
    );
    // Los préstamos registran operaciones desde una sesión SQL en -07:00.
    // TIMESTAMP ya sale en UTC en la conexión de lectura, DATETIME conserva la hora escrita.
    const auditDateTime = [12,18].includes(fields.find(field => field.name === 'fecha')?.columnType);
    res.set('Cache-Control','private, no-store');
    res.json({ activities: rows.map(row => ({
      id: String(row.id),
      title: titles[row.entidad]?.[row.accion] || 'Movimiento registrado',
      detail: safeDetail(row.detalle) || (row.entidad === 'expedientes' ? 'Expediente '+row.entidad_id : 'Registro '+row.entidad_id),
      module: modules[row.entidad] || 'inicio',
      action: String(row.accion || ''),
      date: auditDateTime && row.entidad === 'prestamos' && ['ENTREGA','DEVOLUCION'].includes(row.accion) && row.fecha
        ? utcTimestamp(String(row.fecha).replace(' ','T')+'-07:00')
        : utcTimestamp(row.fecha || row.creado_en || row.created_at),
    })) });
  } catch(error) { next(error); }
});

/* Avisos de préstamos exclusivamente para el solicitante autenticado. No da
   acceso al catálogo completo de préstamos ni a expedientes ajenos. */
homeRouter.get('/mis-prestamos',async(req,res,next)=>{
 try{
  if(req.auth.user.mustChangePassword)return res.status(403).json({error:'Primero cambia tu contraseña'});
  const visibility=concentrationVisibility(req.auth.user);
  const [rows]=await pool.execute(`SELECT p.folio,p.estado AS status,i.folio AS inventory,
   DATE_FORMAT(p.fecha_prestamo,'%Y-%m-%d') AS loanDate,
   DATE_FORMAT(p.fecha_prevista,'%Y-%m-%d') AS dueDate,
   DATE_FORMAT(p.cerrado_en,'%Y-%m-%d') AS returnedDate,
   CAST(pe.expediente_id AS CHAR) AS recordId,e.numero_expediente AS recordNumber,e.titulo_asunto AS title,
   e.id IS NOT NULL AS recordVisible,e.codigo_clasificacion AS classificationCode,
   DATE_FORMAT(e.apertura,'%Y') AS openingYear,sc.codigo AS sectionCode,sc.nombre AS sectionName,
   sr.codigo AS seriesCode,sr.nombre AS seriesName,origin.folio AS recordInventory,
   CAST(e.legajos AS CHAR) AS filesCount,d.tradicion AS tradition,
   DATE_FORMAT(pe.devuelto_en,'%Y-%m-%d') AS recordReturnedDate, pe.observaciones_devolucion AS recordReturnNotes
   FROM prestamos p LEFT JOIN inventarios i ON i.id=p.inventario_id
   LEFT JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
   LEFT JOIN expedientes e ON e.id=pe.expediente_id AND ${visibility.sql}
   LEFT JOIN inventarios origin ON origin.id=e.inventario_id
   LEFT JOIN series_cadido sr ON sr.id=e.serie_id
   LEFT JOIN secciones_cadido sc ON sc.id=sr.seccion_id
   LEFT JOIN expedientes_datos_concentracion d ON d.expediente_id=e.id
   WHERE p.solicitante_usuario_id=?
   ORDER BY p.estado='DEVUELTO',p.fecha_prevista IS NULL,p.fecha_prevista,p.id DESC,
    pe.devuelto_en IS NOT NULL,pe.expediente_id`,[...visibility.args,req.auth.user.id]);
  const loansByFolio=new Map();
  for(const {recordId,recordNumber,title,recordReturnedDate,recordVisible,classificationCode,openingYear,
   sectionCode,sectionName,seriesCode,seriesName,recordInventory,filesCount,tradition,recordReturnNotes,...summary} of rows){
   if(!loansByFolio.has(summary.folio)){
    const record=[recordNumber,title].filter(Boolean).join(' · ')||null;
    loansByFolio.set(summary.folio,{...summary,record,records:[]});
   }
   if(recordId)loansByFolio.get(summary.folio).records.push({
    id:recordId,number:recordNumber,title,returnedDate:recordReturnedDate,
    returnIncident:recordVisible?readReturnIncident(recordReturnNotes):null,
    details:recordVisible?{
     year:classificationCode?.match(/\.(\d{4})$/)?.[1]||openingYear,
     classificationCode,sectionCode,sectionName,seriesCode,seriesName,
     inventoryFolio:recordInventory,filesCount,tradition,
    }:null
   });
  }
  const loans=[...loansByFolio.values()];
  res.set('Cache-Control','private, no-store');
  res.json({loans});
 }catch(error){next(error);}
});
async function personalNotices(userId){
  const [rows]=await pool.execute(`SELECT p.id,p.folio,p.estado,
    DATE_FORMAT(p.fecha_prestamo,'%Y-%m-%d') AS loanDate,
    DATE_FORMAT(p.fecha_prevista,'%Y-%m-%d') AS dueDate,
    DATE_FORMAT(p.cerrado_en,'%Y-%m-%d') AS returnedDate
    FROM prestamos p WHERE p.solicitante_usuario_id=?
    ORDER BY p.id DESC`,[userId]);
  const now=new Date();
  const pendingByLoan=new Map();
  if(rows.some(loan=>loan.estado==='ACTIVO' && loan.dueDate<loanOverdueBefore(now))){
   const [items]=await pool.execute(`SELECT p.id AS loanId,e.titulo_asunto AS title,
    CAST(e.numero_expediente AS CHAR) AS number
    FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
    JOIN expedientes e ON e.id=pe.expediente_id
    WHERE p.solicitante_usuario_id=? AND p.estado='ACTIVO' AND p.fecha_prevista<? AND pe.devuelto_en IS NULL
    ORDER BY p.id,pe.expediente_id`,[userId,loanOverdueBefore(now)]);
   for(const {loanId,title,number} of items){
    if(!pendingByLoan.has(loanId))pendingByLoan.set(loanId,[]);
    pendingByLoan.get(loanId).push({title,number});
   }
  }
  const reports=await readOverdueLoanReports(userId);
  const notices=reports.map(report=>({
   id:'loan-report-'+report.id,title:'Reporte por tardanza de devolución',
   detail:report.number+' · '+report.loanFolio,module:'inicio',date:report.date,color:'wine',
   report
  }));
  for(const loan of rows){
   const {days,overdue,upcoming}=loanTiming(loan.loanDate,loan.dueDate,now);
   notices.push({
    id:'requester-loan-'+loan.id,
    title:'Préstamo registrado a tu nombre',detail:loan.folio,
    module:'inicio',date:loan.loanDate,color:'green'
   });
   if(loan.estado==='DEVUELTO'){
    notices.push({
     id:'requester-return-'+loan.id,
     title:'Préstamo devuelto',detail:loan.folio,
     module:'inicio',date:loan.returnedDate||loan.loanDate,color:'green'
    });
   }else if(loan.estado==='ACTIVO' && (overdue || upcoming)){
    notices.push({
     id:'requester-due-'+loan.id+'-'+loan.dueDate,
     title:overdue?'Tu préstamo está vencido':
       days===0?'Tu préstamo vence hoy':'Tu préstamo está próximo a vencer',
     detail:loan.folio+' · '+(overdue?
       days===0?'El horario de devolución de hoy terminó':Math.abs(days)+' día(s) vencido':days===0?'Devuelve el expediente hoy':days+' día(s) restantes'),
     module:'inicio',date:loan.dueDate,color:overdue?'wine':'gold',
     ...(pendingByLoan.has(loan.id)?{returnReminder:{dueDate:loan.dueDate,pendingItems:pendingByLoan.get(loan.id)}}:{})
    });
   }
  }
  return notices;
}

homeRouter.get('/avisos-prestamos',async(req,res,next)=>{
 try{
  if(req.auth.user.mustChangePassword)return res.status(403).json({error:'Primero cambia tu contraseña'});
  res.set('Cache-Control','private, no-store').json({notices:await personalNotices(req.auth.user.id)});
 }catch(error){next(error);}
});

homeRouter.get('/notificaciones',async(req,res,next)=>{
 try{
  const user=req.auth.user;
  const role=req.query.role;
  const scope=noticeScope(user,role);
  const [personal,staff]=await Promise.all([personalNotices(user.id),staffNotices(user,role)]);
  const reminders=new Map(personal.filter(notice=>notice.returnReminder).map(notice=>[notice.id,notice.returnReminder]));
  const activeMissing=new Set(staff.filter(notice=>notice.missingLoan).map(notice=>notice.id));
  await saveNotices(user.id,[['',personal.map(({returnReminder,...notice})=>notice)],[scope,staff]]);
  const [rows]=await pool.execute(`SELECT n.contenido,EXISTS (
     SELECT 1 FROM usuario_notificaciones read_notice
     WHERE read_notice.usuario_id=n.usuario_id AND read_notice.clave=n.clave AND read_notice.revisada_en IS NOT NULL
   ) AS seen FROM usuario_notificaciones n WHERE n.usuario_id=? AND n.contexto IN ('',?)`,[user.id,scope]);
  res.set('Cache-Control','private, no-store').json({notices:rows.map(row=>{
   const notice=typeof row.contenido==='string'?JSON.parse(row.contenido):row.contenido;
   return {...notice,returnReminder:reminders.get(notice.id),read:Number(row.seen)===1,
    ...(notice.missingLoan?{missingLoan:{...notice.missingLoan,active:activeMissing.has(notice.id)}}:{})};
  })});
 }catch(error){next(error);}
});

homeRouter.post('/notificaciones/revisadas',async(req,res,next)=>{
 try{
  const user=req.auth.user;
  const scope=noticeScope(user,req.body?.role);
  const ids=req.body?.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>250||
   ids.some(id=>typeof id!=='string'||!/^[-A-Za-z0-9]{1,120}$/.test(id)))
    return res.status(400).json({error:'Identificadores de notificación inválidos'});
  await pool.execute(`UPDATE usuario_notificaciones SET revisada_en=COALESCE(revisada_en,UTC_TIMESTAMP())
   WHERE usuario_id=? AND contexto IN ('',?) AND clave IN (${ids.map(()=>'?').join(',')})`,[user.id,scope,...ids]);
  res.json({ok:true});
 }catch(error){next(error);}
});

homeRouter.post('/actividad-sesion',async(req,res,next)=>{
 try{
  if(!await recordSessionActivity(req.auth))return res.status(401).json({error:'La sesión ha expirado'});
  res.status(204).end();
 }catch(error){next(error);}
});

homeRouter.get('/actividad-sesion/:id',requireAdmin,async(req,res,next)=>{
 try{
  if(!/^[1-9]\d{0,19}$/.test(req.params.id))return res.status(400).json({error:'Usuario inválido'});
  const [periods]=await pool.execute(`SELECT CAST(p.id AS CHAR) AS id,
    p.inicio_utc AS startedAt, p.ultima_actividad_utc AS lastActiveAt,
    GREATEST(0,TIMESTAMPDIFF(SECOND,p.inicio_utc,p.ultima_actividad_utc)) AS observedSeconds,
    NOT EXISTS (SELECT 1 FROM usuario_actividad_sesion previous
      WHERE previous.sesion_id=p.sesion_id AND previous.usuario_id=p.usuario_id AND previous.id<p.id) AS firstInSession
   FROM usuario_actividad_sesion p WHERE p.usuario_id=? ORDER BY p.inicio_utc DESC,p.id DESC LIMIT 100`,[req.params.id]);
  res.set('Cache-Control','private, no-store').json({periods:periods.map(period=>({
   ...period, startedAt:sqlTimeInTepic(period.startedAt), lastActiveAt:sqlTimeInTepic(period.lastActiveAt),
   observedSeconds:Number(period.observedSeconds), firstInSession:Boolean(Number(period.firstInSession)),
  }))});
 }catch(error){next(error);}
});
