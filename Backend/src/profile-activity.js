import { loanGraceDays, loanGracePeriod, loanOverdueBefore, loanTiming } from './loan-timing.js';
import { dateInTepic, todayInTepic } from './tepic-time.js';
import { pool } from './config/database.js';
import { roleNames } from './auth-policy.js';

export function noticeScope(user, role) {
 if (user.mustChangePassword || !Object.values(roleNames).includes(role) || !user.roles.includes(role))
  throw Object.assign(new Error('Rol inválido para consultar notificaciones'), {status:403});
 return role+'|'+user.areaId;
}

export async function staffNotices(user, role) {
 const notices=[];
 if ([roleNames.PERSONAL,roleNames.JEFE_AREA,roleNames.ADMIN].includes(role)) {
  const area=role===roleNames.ADMIN||role===roleNames.PERSONAL?'':' AND (a.codigo=? OR t.solicitante_id=?)';
  const scope=area?[user.areaId,user.id]:[];
  const [events]=await pool.execute(`SELECT t.id AS transferId,t.folio,h.id,h.accion,h.fecha AS date
   FROM transferencia_historial h JOIN transferencias t ON t.id=h.transferencia_id JOIN areas a ON a.id=t.area_id
   WHERE t.solicitante_id=? AND h.usuario_id<>? AND h.accion IN ('VISTO_BUENO','OBSERVAR','ACEPTAR','RECEPCION','DIFERENCIA')${area}`,
   [user.id,user.id,...scope]);
  const labels={VISTO_BUENO:'Visto bueno de área',OBSERVAR:'Observaciones',ACEPTAR:'Aceptación',RECEPCION:'Recepción física',DIFERENCIA:'Recepción física'};
  for (const row of events) notices.push({
   id:'transfer-history-TR-'+row.transferId+'-H-'+row.id,title:labels[row.accion]+' registrada',
   detail:"Transferencia documental",targetFolio:row.folio,module:'transferencias',date:dateInTepic(row.date),color:row.accion==='OBSERVAR'?'wine':'green',
  });
  if (role!==roleNames.PERSONAL) {
   const state=role===roleNames.ADMIN?"('PENDIENTE_ADMIN','ACEPTADA')":"('PENDIENTE_VB')";
   const [tasks]=await pool.execute(`SELECT t.id,t.folio,t.estado,
    COALESCE((SELECT MAX(d.creado_en) FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo IN ('ENTREGA_FIRMADA','FORMATO_FIRMADO')),t.aceptada_en,t.visto_bueno_en,t.enviada_en,t.creada_en) AS date
    FROM transferencias t JOIN areas a ON a.id=t.area_id WHERE t.estado IN ${state}${area}
    AND (t.estado='ACEPTADA' OR t.solicitante_id<>?)
    AND NOT EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo='CANCELACION')
    AND (t.estado<>'ACEPTADA' OR (
     EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo IN ('FORMATO_FIRMADO','ENTREGA_FIRMADA'))
     AND NOT EXISTS (SELECT 1 FROM recepciones r WHERE r.transferencia_id=t.id AND r.estado='RECIBIDA')))`,
    [...scope,user.id]);
   const types={
    PENDIENTE_VB:['vb','Transferencia por autorizar'],
    PENDIENTE_ADMIN:['admin','Transferencia por revisar'],
    ACEPTADA:['reception','Recepción física pendiente'],
   };
   for(const row of tasks){
    const [kind,title]=types[row.estado];
    notices.push({id:'transfer-'+kind+'-TR-'+row.id,title,detail:"Transferencia documental",targetFolio:row.folio,module:'transferencias',date:dateInTepic(row.date),color:'gold'});
   }
  }
 }
 if ([roleNames.ADMIN,roleNames.JEFE_AREA,roleNames.PERSONAL].includes(role)) {
  const [updates]=await pool.execute(`SELECT d.id,d.tipo,d.detalle,d.creado_en,t.folio
   FROM transferencia_documentos d JOIN transferencias t ON t.id=d.transferencia_id
   JOIN areas a ON a.id=t.area_id
   WHERE (d.tipo='PETICION_CANCELACION' AND ?=1 AND d.actor_id<>?)
   OR (d.tipo IN ('RESPUESTA_CANCELACION','CANCELACION')
    AND d.actor_id<>? AND (t.solicitante_id=? OR (?=1 AND a.codigo=?)))
   ORDER BY d.id DESC LIMIT 100`,[
    Number(role===roleNames.ADMIN),user.id,user.id,user.id,Number(role===roleNames.JEFE_AREA),user.areaId,
   ]);
  const labels={PETICION_CANCELACION:'Petición de cancelación por atender',
   RESPUESTA_CANCELACION:'Administración respondió a la petición de cancelación',CANCELACION:'Transferencia cerrada'};
  for(const row of updates)notices.push({
   id:'transfer-cancel-'+row.id,title:labels[row.tipo],detail:row.detalle.slice(0,180),targetFolio:row.folio,
   module:'transferencias',date:dateInTepic(row.creado_en),color:'wine',
  });
 }
 if(role===roleNames.ADMIN){
  const [own]=await pool.execute(`SELECT t.id,t.folio,t.aceptada_en FROM transferencias t JOIN areas origin ON origin.id=t.area_id
   WHERE t.estado='ACEPTADA' AND (origin.activo=0 OR (t.solicitante_id=?
   AND EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo='ROL_SOLICITANTE' AND d.detalle=?)))
   AND NOT EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id
    AND d.tipo IN ('OFICIO_TRANSFERENCIA','FORMATO_FIRMADO','ENTREGA_FIRMADA','CANCELACION'))
   ORDER BY t.id DESC LIMIT 100`,[user.id,roleNames.ADMIN]);
  for(const row of own)notices.push({
   id:'transfer-own-office-TR-'+row.id,title:'Oficio de transferencia pendiente',
   detail:'Adjunta en Vista el oficio de la transferencia.',targetFolio:row.folio,
   module:'transferencias',date:dateInTepic(row.aceptada_en),color:'gold',
  });
  const [ready]=await pool.execute(`SELECT t.id,t.folio,MAX(d.creado_en) AS date
   FROM transferencias t JOIN transferencia_documentos d ON d.transferencia_id=t.id
   WHERE t.estado='ACEPTADA' AND d.tipo='OFICIO_TRANSFERENCIA' AND NOT EXISTS
   (SELECT 1 FROM transferencia_documentos x WHERE x.transferencia_id=t.id
    AND x.tipo IN ('ENTREGA_FIRMADA','FORMATO_FIRMADO','CANCELACION'))
   GROUP BY t.id,t.folio ORDER BY t.id DESC LIMIT 100`);
  for(const row of ready)notices.push({
   id:'transfer-signed-TR-'+row.id,title:'Oficio del área listo para firma',
   detail:'Descarga el oficio en Vista y registra la entrega con el formato firmado y sellado.',targetFolio:row.folio,
   module:'transferencias',date:dateInTepic(row.date),color:'gold',
  });
 }
 if(role===roleNames.JEFE_AREA){
  const [approved]=await pool.execute(`SELECT t.id,t.folio,t.aceptada_en
   FROM transferencias t JOIN areas a ON a.id=t.area_id
   WHERE a.codigo=? AND (a.encargado_usuario_id IS NULL OR a.encargado_usuario_id=?) AND t.estado='ACEPTADA'
    AND NOT EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND
      (d.tipo IN ('CANCELACION','OFICIO_TRANSFERENCIA','ENTREGA_FIRMADA','FORMATO_FIRMADO') OR (d.tipo='ROL_SOLICITANTE' AND d.detalle=?)))
   ORDER BY t.id DESC LIMIT 100`,[user.areaId,user.id,roleNames.ADMIN]);
  for(const row of approved)notices.push({
   id:'transfer-delivery-TR-'+row.id,title:'Dictamen favorable. Traslado y entrega pendientes',
   detail:'Adjunta en Vista el oficio firmado y sellado por el área.',targetFolio:row.folio,
   module:'transferencias',date:dateInTepic(row.aceptada_en),color:'green',
  });
 }
 if ([roleNames.ADMIN,roleNames.PRESTAMOS].includes(role)) {
  const now=new Date();
  notices.push(...await missingLoanNotices(now));
  const today=todayInTepic(now);
  const [due]=await pool.execute(`SELECT id,folio,DATE_FORMAT(fecha_prevista,'%Y-%m-%d') AS date,
   DATE_FORMAT(fecha_prestamo,'%Y-%m-%d') AS loanDate
   FROM prestamos WHERE estado='ACTIVO' AND fecha_prevista<=DATE_ADD(?, INTERVAL 5 DAY)`,[today]);
  for(const row of due){
   if(loanGracePeriod(row.date,now).expired)continue;
   const {days,overdue,upcoming}=loanTiming(row.loanDate,row.date,now);
   if(!overdue && !upcoming)continue;
   notices.push({
    id:'loan-due-LOAN-'+row.id+'-'+row.date,title:overdue?'Préstamo vencido':days===0?'Préstamo vence hoy':'Préstamo próximo a vencer',
    detail:row.folio+' · '+(overdue?(days===0?'El horario de devolución de hoy terminó':Math.abs(days)+' día(s) de retraso'):days===0?'Devolución prevista hoy':days+' día(s) restantes'),
    module:'prestamos',date:row.date,color:overdue?'wine':'gold',
   });
  }
 }
 return notices;
}

async function missingLoanNotices(now) {
 const [rows]=await pool.execute(`SELECT p.id AS loanId,p.folio,
  DATE_FORMAT(p.fecha_prevista,'%Y-%m-%d') AS dueDate,
  CAST(e.id AS CHAR) AS recordId,e.titulo_asunto AS title,e.numero_expediente AS number,
  e.codigo_clasificacion AS classification,
  CASE WHEN NULLIF(TRIM(e.estante),'') IS NOT NULL THEN
   CONCAT_WS(' · ',NULLIF(TRIM(e.archivo_zona),''),NULLIF(TRIM(e.lugar_resguardo),''),
    CONCAT('Estante ',TRIM(e.estante)),CONCAT('Nivel ',NULLIF(TRIM(e.nivel),'')),
    CONCAT('Sección ',NULLIF(TRIM(e.seccion_fisica),'')),CONCAT('Posición ',NULLIF(TRIM(e.posicion),'')))
   ELSE NULL END AS location
  FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
  JOIN expedientes e ON e.id=pe.expediente_id
  WHERE p.estado='ACTIVO' AND p.fecha_prevista<DATE_SUB(?,INTERVAL ${loanGraceDays} DAY)
    AND pe.devuelto_en IS NULL
  ORDER BY p.id DESC,e.id`,[loanOverdueBefore(now)]);
 const notices=new Map();
 for(const {loanId,folio,dueDate,...item} of rows){
  if(!notices.has(loanId))notices.set(loanId,{
   id:'loan-missing-'+loanId+'-'+dueDate,title:'Expedientes no entregados',
   detail:'Consulta los expedientes y su ubicación de resguardo.',module:'prestamos',
   date:loanGracePeriod(dueDate,now).deadline,color:'wine',
   missingLoan:{folio,dueDate,active:true,items:[]},
  });
  notices.get(loanId).missingLoan.items.push(item);
 }
 return [...notices.values()];
}

export async function saveNotices(userId, batches) {
 const rows=batches.flatMap(([scope,notices])=>notices.map(notice=>[userId,scope,notice.id,JSON.stringify(notice)]));
 for(let start=0;start<rows.length;start+=250){
  const chunk=rows.slice(start,start+250);
  await pool.execute(`INSERT INTO usuario_notificaciones (usuario_id,contexto,clave,contenido,registrada_en)
   VALUES ${chunk.map(()=>'(?,?,?,?,UTC_TIMESTAMP())').join(',')}
   ON DUPLICATE KEY UPDATE contenido=VALUES(contenido)`,chunk.flat());
 }
}

export async function recordSessionActivity({user,sessionId}) {
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const [[session]]=await conn.execute(`SELECT id FROM sesiones WHERE id=? AND usuario_id=?
   AND revocado_en IS NULL AND expira_en>NOW() FOR UPDATE`,[sessionId,user.id]);
  if(!session){await conn.rollback();return false;}
  const [[last]]=await conn.execute(`SELECT id,TIMESTAMPDIFF(SECOND,ultima_actividad_utc,UTC_TIMESTAMP()) AS gap
   FROM usuario_actividad_sesion WHERE sesion_id=? AND usuario_id=? ORDER BY id DESC LIMIT 1`,[sessionId,user.id]);
  if(!last||Number(last.gap)>300){
   await conn.execute(`INSERT INTO usuario_actividad_sesion (usuario_id,sesion_id,inicio_utc,ultima_actividad_utc)
    VALUES (?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,[user.id,sessionId]);
  }else if(Number(last.gap)>=1){
   await conn.execute('UPDATE usuario_actividad_sesion SET ultima_actividad_utc=UTC_TIMESTAMP() WHERE id=?',[last.id]);
  }
  await conn.commit();
  return true;
 }catch(error){await conn.rollback();throw error;}finally{conn.release();}
}
