import { dateInTepic, todayInTepic } from './tepic-time.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { makeTransferDocument } from './transfer-documents.js';
import { readRecords } from './tramite.js';
import { makeOfficialTemplateWorkbook } from './template-workbooks.js';
import { pool } from './config/database.js';
import { requireAuth } from './auth.js';
import { validateSharedReceptionLocation } from './reception-locations.js';
import {
 transferStates,canSubmitTransfer,canApproveArea,canReviewAdmin,
 canReceiveTransfer,canViewTransfer,canManageAreaTransfer,
 canViewInternalTransferDocuments,canViewTransferDocument
} from './transfer-policy.js';

export const transfersRouter = express.Router();
transfersRouter.use(requireAuth);
const problem=(message,status=400)=>Object.assign(new Error(message),{status});
const isoDate=dateInTepic;
const visibleEvidence=kind=>['NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA','FORMATO_FIRMADO'].includes(kind);
const reviewOverdue=t=>{
 const sent=isoDate(t.enviada_en||t.creada_en);
 return Boolean(sent && (Date.parse(todayInTepic())-Date.parse(sent))/86400000>=7);
};
const text=(value,max=1500)=>String(value??'').trim().slice(0,max);
const maxTransferRecords=1000;
const onlyIds=(recordIds,limit=maxTransferRecords)=>{
 if(!Array.isArray(recordIds)||!recordIds.length||recordIds.length>limit)
  throw problem('Selecciona inventarios completos. Máximo '+limit+' expedientes por solicitud.');
 const ids=recordIds.map(v=>/^REG-[1-9]\d*$/.test(v)?Number(v.slice(4)):NaN);
 if(ids.some(n=>!Number.isSafeInteger(n))||new Set(ids).size!==ids.length)
  throw problem('Identificadores de expedientes inválidos o duplicados');
 return ids;
};
async function rawTransfer(conn,id,lock=false){
 const [rows]=await conn.execute(`SELECT t.*,a.codigo AS areaCode FROM transferencias t
 JOIN areas a ON a.id=t.area_id WHERE t.id=?${lock?' FOR UPDATE':''}`,[id]);
 const transfer=rows[0];
 if(transfer && transfer.estado!=='OBSERVACIONES' && await hasDocument(conn,id,'CANCELACION'))transfer.estado='CANCELADA';
 return transfer||null;
}
async function history(conn,id){
 const [rows]=await conn.execute(`SELECT id,usuario_id,accion,detalle,fecha AS date
 FROM transferencia_historial WHERE transferencia_id=? ORDER BY id`,[id]);
 const types={PREPARAR:'Preparación',ENVIAR:'Envío',VISTO_BUENO:'Visto bueno de área',
 OBSERVAR:'Observaciones',REENVIAR:'Reenvío',ACEPTAR:'Aceptación',
 RECEPCION:'Recepción física',DIFERENCIA:'Recepción física'};
 return rows.map(r=>({id:'H-'+r.id,type:types[r.accion]||'Revisión',
 date:dateInTepic(r.date),actor:String(r.usuario_id),detail:r.detalle||''}));
}
function decodePdf(encoded){
 if(!encoded)return null;
 if(typeof encoded!=='string'||encoded.length>5600000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
  throw problem('El PDF debe pesar hasta 4 MB');
 const pdf=Buffer.from(encoded,'base64');
 if(pdf.length>4194304||pdf.subarray(0,5).toString()!=='%PDF-')
  throw problem('Adjunta un PDF válido de hasta 4 MB');
 return pdf;
}
async function saveDocument(conn,id,user,kind,detail,pdf=null){
 await conn.execute(`INSERT INTO transferencia_documentos
  (transferencia_id,tipo,actor_id,detalle,pdf) VALUES (?,?,?,?,?)`,[id,kind,user.id,detail,pdf]);
}
async function hasDocument(conn,id,kind){
 const [[row]]=await conn.execute('SELECT id FROM transferencia_documentos WHERE transferencia_id=? AND tipo=? LIMIT 1',[id,kind]);
 return Boolean(row);
}
async function readTransfer(conn,t,user){
 const [documents]=await conn.execute(`SELECT CAST(id AS CHAR) AS id,tipo AS kind,detalle AS detail,
  creado_en AS date,pdf IS NOT NULL AS hasFile
  FROM transferencia_documentos WHERE transferencia_id=? ORDER BY id`,[t.id]);
 // Nombres verificables desde MySQL. El usuario no administrador no necesita
 // permiso de Administración para conocer al solicitante de una solicitud visible.
 const [actors]=await conn.execute(`SELECT
  CONCAT_WS(' ',us.nombres,us.apellido_paterno,NULLIF(us.apellido_materno,'')) AS requesterName,
  CONCAT_WS(' ',ua.nombres,ua.apellido_paterno,NULLIF(ua.apellido_materno,'')) AS areaApproverName,
  CONCAT_WS(' ',ur.nombres,ur.apellido_paterno,NULLIF(ur.apellido_materno,'')) AS reviewerName,
  CONCAT_WS(' ',um.nombres,um.apellido_paterno,NULLIF(um.apellido_materno,'')) AS assignedAreaManagerName
  FROM transferencias tr
  LEFT JOIN usuarios us ON us.id=tr.solicitante_id
  LEFT JOIN usuarios ua ON ua.id=tr.visto_bueno_por
  LEFT JOIN usuarios ur ON ur.id=tr.aceptada_por
  LEFT JOIN areas ar ON ar.id=tr.area_id
  LEFT JOIN usuarios um ON um.id=ar.encargado_usuario_id
  WHERE tr.id=?`,[t.id]);
 const actorNames=actors[0]||{};
 const [records]=await conn.execute(`SELECT e.id,sr.nombre AS seriesName,sr.codigo AS seriesCode,sc.codigo AS sectionCode,sc.nombre AS sectionName FROM transferencia_expedientes_v ti
 JOIN expedientes e ON e.id=ti.expediente_id
 LEFT JOIN series_cadido sr ON sr.id=e.serie_id
 LEFT JOIN secciones_cadido sc ON sc.id=sr.seccion_id
 WHERE ti.transferencia_id=? AND e.deleted_at IS NULL ORDER BY ti.inventario_id,e.consecutivo`,[t.id]);
 const [receptions]=await conn.execute(`SELECT r.estado,DATE_FORMAT(r.fecha,'%Y-%m-%d') AS date,
 r.responsable_id,r.observaciones,
 CONCAT_WS(' ',u.nombres,u.apellido_paterno,NULLIF(u.apellido_materno,'')) AS responsibleName
 FROM recepciones r
 LEFT JOIN usuarios u ON u.id=r.responsable_id
 WHERE r.transferencia_id=? ORDER BY r.id DESC LIMIT 1`,[t.id]);
 const rec=receptions[0];
 const canViewInternal=canViewInternalTransferDocuments(user);
 const cancellationRequest=documents.findLast(doc=>doc.kind==='PETICION_CANCELACION');
 const cancellationResponse=documents.findLast(doc=>doc.kind==='RESPUESTA_CANCELACION'||doc.kind==='CANCELACION');
 const pendingCancellation=Boolean(cancellationRequest&&(!cancellationResponse||BigInt(cancellationResponse.id)<BigInt(cancellationRequest.id)));

 return {
 id:'TR-'+t.id,folio:t.folio,areaId:t.areaCode,requestedBy:String(t.solicitante_id),
 requesterName:actorNames.requesterName||'',
 areaApproverName:actorNames.areaApproverName||'',
 reviewerName:actorNames.reviewerName||'',
 assignedAreaManagerName:actorNames.assignedAreaManagerName||'',
 createdAt:isoDate(t.creada_en),submittedAt:isoDate(t.enviada_en),
 status:t.estado==='OBSERVACIONES'?'Con observaciones':documents.some(doc=>doc.kind==='CANCELACION')?'Cancelada':transferStates[t.estado],recordIds:records.map(r=>'REG-'+r.id),
 classification:[...new Map(records.map(record=>[record.seriesCode,{section:record.sectionCode,sectionName:record.sectionName,series:record.seriesCode,seriesName:record.seriesName}])).values()].filter(item=>item.series),
 deliveryStarted:documents.some(doc=>visibleEvidence(doc.kind)),
 deliveryComplete:documents.some(doc=>doc.kind==='FORMATO_FIRMADO'),
 pendingCancellation,cancellationReason:cancellationRequest?.detail||'',
 cancellationResponse:cancellationResponse?.detail||'',
 deadlineExtension:documents.findLast(doc=>doc.kind==='SOLICITUD_AMPLIACION')?.detail||'',
 verdict:documents.findLast(doc=>doc.kind==='DICTAMEN_FAVORABLE')?.detail||'',
 submitterRole:documents.find(doc=>doc.kind==='ROL_SOLICITANTE')?.detail||'',
 bypassedAreaReview:Boolean(documents.find(doc=>doc.kind==='VISTO_BUENO_OMITIDO')),
 areaReviewOverdue:t.estado==='PENDIENTE_VB'&&reviewOverdue(t),
 seriesNames:[...new Set(records.map(record=>record.seriesName?.trim()).filter(Boolean))],
 reviewerId:t.aceptada_por?String(t.aceptada_por):'',
 areaApproverId:t.visto_bueno_por?String(t.visto_bueno_por):'',
 areaApprovedAt:isoDate(t.visto_bueno_en),reviewedAt:isoDate(t.aceptada_en),
 acceptedAt:isoDate(t.aceptada_en),observation:t.observaciones||'',
 receptionStatus:!rec?'Pendiente':rec.estado==='RECIBIDA'?'Recibida':
  rec.estado==='DIFERENCIAS'?'Diferencias pendientes':'Pendiente',
 receptionDate:rec?.date||'',receptionResponsible:rec?String(rec.responsable_id):'',
 receptionResponsibleName:rec?.responsibleName||'',
 documents:documents.filter(doc=>visibleEvidence(doc.kind)&&canViewTransferDocument(user,doc.kind)).map(doc=>({...doc,date:dateInTepic(doc.date)})),
 receptionNotes:canViewInternal?(rec?.observaciones||''):'',
 history:(await history(conn,t.id)).map(event=>canViewInternal?event:{...event,detail:''}),
 };
}
async function visibleTransfers(user){
 let rows;
 if(user.roles.includes('Administrador / Coordinador')){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode FROM transferencias t
   JOIN areas a ON a.id=t.area_id ORDER BY t.id DESC LIMIT 2000`);
 }else if(user.roles.includes('Encargado de área')){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode FROM transferencias t
   JOIN areas a ON a.id=t.area_id WHERE a.codigo=? ORDER BY t.id DESC LIMIT 2000`,[user.areaId]);
 }else if(canSubmitTransfer(user)){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode FROM transferencias t
   JOIN areas a ON a.id=t.area_id WHERE a.codigo=? AND t.solicitante_id=?
   ORDER BY t.id DESC LIMIT 2000`,[user.areaId,user.id]);
 }else throw problem('No tienes permiso para ver transferencias',403);
 const out=[];
 for(const t of rows)out.push(await readTransfer(pool,t,user));
 return out;
}
async function getVisible(user,id){
 if(!/^TR-[1-9]\d*$/.test(id))throw problem('Identificador inválido');
 const t=await rawTransfer(pool,Number(id.slice(3)));
 if(!t)throw problem('Transferencia no encontrada',404);
 if(!canViewTransfer(user,t))throw problem('Transferencia fuera de tu alcance',403);
 return t;
}
async function addHistory(conn,transferId,user,action,detail){
 await conn.execute('INSERT INTO transferencia_historial(transferencia_id,usuario_id,accion,detalle) VALUES (?,?,?,?)',
 [transferId,user.id,action,detail]);
}
async function audit(conn,user,id,action,detail){
 await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
 [user.id,'transferencias',id,action,JSON.stringify(detail)]);
}
function ensureAuth(user){
 if(user.mustChangePassword)throw problem('Debes cambiar tu contraseña',403);
}
async function reserveEligibleRecords(conn,ids,user,testMode){
 const marks=ids.map(()=>'?').join(',');
 const [inventories]=await conn.query(`SELECT DISTINCT inventario_id FROM expedientes WHERE id IN (${marks}) ORDER BY inventario_id`,ids);
 for(const inventory of inventories)
  await conn.execute('SELECT id FROM inventarios WHERE id=? FOR UPDATE',[inventory.inventario_id]);
 const today=todayInTepic();
 const [rows]=await conn.query(`SELECT e.id,e.etapa,e.disponibilidad,i.estado,
  i.creado_por,a.codigo AS areaCode,e.cierre IS NOT NULL AS closed,
  DATE_ADD(e.cierre, INTERVAL e.anios_tramite YEAR) <= ? AS due
  FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id JOIN areas a ON a.id=i.area_id
  WHERE e.id IN (${marks}) AND e.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY e.id FOR UPDATE`,[today,...ids]);
 if(rows.length!==ids.length)throw problem('No se encontraron todos los expedientes seleccionados',409);
 if(rows.some(row=>Number(row.creado_por)!==Number(user.id)||row.areaCode!==user.areaId))
  throw problem('Solo puedes transferir expedientes de tus propios archivos del área',403);
 if(rows.some(row=>row.estado!=='TRAMITE'||row.etapa!=='TRAMITE'||row.disponibilidad==='PRESTADO'))
  throw problem('La selección contiene expedientes que ya no están disponibles en Trámite',409);
 if(!testMode && rows.some(row=>!row.closed||!row.due))
  throw problem('Los expedientes deben estar cerrados y haber cumplido su plazo de Trámite contado desde el cierre',409);
 const [reserved]=await conn.query(`SELECT te.expediente_id
  FROM transferencia_expedientes te JOIN transferencias tr ON tr.id=te.transferencia_id
  WHERE te.expediente_id IN (${marks}) AND tr.estado<>'OBSERVACIONES' AND NOT EXISTS (
   SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=te.transferencia_id AND d.tipo='CANCELACION'
  ) LIMIT 1 FOR UPDATE`,ids);
 if(reserved.length)throw problem('Un expediente ya está incluido en otra transferencia',409);
}
async function transferTestMode(conn,lock=false){
 const [[setting]]=await conn.execute('SELECT modo_pruebas FROM configuracion_transferencias WHERE id=1'+(lock?' FOR SHARE':''));
 return Number(setting?.modo_pruebas)===1;
}
transfersRouter.get('/configuracion',async(req,res,next)=>{
 try{
  ensureAuth(req.auth.user);
  res.set('Cache-Control','private, no-store');
  res.json({testMode:await transferTestMode(pool)});
 }catch(e){next(e);}
});
transfersRouter.put('/configuracion',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  if(!user.roles.includes('Administrador / Coordinador'))throw problem('Solo Administración puede cambiar el modo de pruebas',403);
  const {testMode}=req.body??{};
  if(typeof testMode!=='boolean')throw problem('Modo de pruebas inválido');
  conn=await pool.getConnection();await conn.beginTransaction();
  const mode = Number(testMode);
  await conn.execute(`INSERT INTO configuracion_transferencias (id, modo_pruebas) VALUES (1, ?)
   ON DUPLICATE KEY UPDATE modo_pruebas = ?`,[mode, mode]);
  await audit(conn,user,1,'CONFIGURAR_MODO_PRUEBAS',{testMode});
  await conn.commit();
  res.json({testMode});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
transfersRouter.get('/',async(req,res,next)=>{
 try{ensureAuth(req.auth.user);res.json({transfers:await visibleTransfers(req.auth.user)});}
 catch(e){next(e);}
});
transfersRouter.post('/',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  if(!canSubmitTransfer(user))throw problem('El rol actual no puede solicitar transferencias',403);
  const ids=onlyIds(req.body?.recordIds);
  const requestedRole=req.body?.role;
  if(requestedRole && (!user.roles.includes(requestedRole)||!canSubmitTransfer({...user,roles:[requestedRole]})))
   throw problem('Rol de origen no autorizado',403);
  const role=requestedRole||user.roles.find(role=>['Administrador / Coordinador','Encargado de área','Personal de área'].includes(role));
  const bypass=role!=='Personal de área';
  conn=await pool.getConnection();await conn.beginTransaction();
  const testMode=await transferTestMode(conn,true);
  await reserveEligibleRecords(conn,ids,user,testMode);
  const [area]=await conn.execute('SELECT id FROM areas WHERE codigo=?',[user.areaId]);
  if(!area.length)throw problem('Área no encontrada');
  const folio='TP-'+todayInTepic().slice(0,4)+'-'+randomUUID().slice(0,14).toUpperCase();
  const [created]=await conn.execute(`INSERT INTO transferencias
  (folio,area_id,solicitante_id,estado,enviada_en,visto_bueno_por,visto_bueno_en) VALUES (?,?,?,?,NOW(),?,IF(?,NOW(),NULL))`,
  [folio,area[0].id,user.id,bypass?'PENDIENTE_ADMIN':'PENDIENTE_VB',bypass?user.id:null,bypass]);
  await conn.query('INSERT INTO transferencia_expedientes(transferencia_id,expediente_id) VALUES ?',
   [ids.map(id=>[created.insertId,id])]);
  await saveDocument(conn,created.insertId,user,'ROL_SOLICITANTE',role);
  if(bypass)await saveDocument(conn,created.insertId,user,'VISTO_BUENO_OMITIDO','Pasa directamente al dictamen por el rol de origen.');
  await addHistory(conn,created.insertId,user,'PREPARAR','Expedientes seleccionados: '+ids.length);
  await addHistory(conn,created.insertId,user,'ENVIAR',bypass?'Solicitud enviada a dictamen administrativo':'Solicitud enviada a visto bueno del encargado de área');
  if(testMode)await addHistory(conn,created.insertId,user,'PREPARAR','Solicitud creada en modo de pruebas: se omitió la validación de cierre y plazo AT.');
  await audit(conn,user,created.insertId,'SOLICITAR',{expedientes:ids,testMode});
  await conn.commit();
  const t=await rawTransfer(pool,created.insertId);
  res.status(201).json({transfer:await readTransfer(pool,t,user)});
 }catch(e){if(conn)await conn.rollback();
  if(e.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Expediente ya vinculado a una transferencia'});
  next(e);
 }finally{conn?.release();}
});
transfersRouter.post('/:id/resend',(_req,res)=>{
 res.status(409).json({error:'Registra una solicitud nueva después de atender las observaciones.'});
});
transfersRouter.post('/:id/approve-area',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  if(!Number.isSafeInteger(id))throw problem('Identificador inválido');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canApproveArea(user,t))throw problem('Visto bueno no autorizado o estado incorrecto',403);
  if(reviewOverdue(t)){
   const reason=text(req.body?.reason,1500), days=Number(req.body?.days);
   if(reason.length<5||!Number.isInteger(days)||days<1||days>365)
    throw problem('Registra el fundamento de la demora y los días de ampliación antes del visto bueno.',409);
   const until=new Date(Date.parse(todayInTepic())+days*86400000).toISOString().slice(0,10);
   await saveDocument(conn,id,user,'SOLICITUD_AMPLIACION',`Ampliación de ${days} días naturales, hasta ${until}. Fundamento: ${reason}`);
  }
  await conn.execute(`UPDATE transferencias SET estado='PENDIENTE_ADMIN',visto_bueno_por=?,
  visto_bueno_en=NOW(),observaciones=NULL WHERE id=?`,[user.id,id]);
  await addHistory(conn,id,user,'VISTO_BUENO','Encargado del área otorga visto bueno sin modificar etapa');
  await audit(conn,user,id,'VISTO_BUENO',{});
  await conn.commit();res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
transfersRouter.post('/:id/observe',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  const note=text(req.body?.observation,2000);
  if(note.length<5)throw problem('La observación requiere al menos 5 caracteres');
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  if(!Number.isSafeInteger(id))throw problem('Identificador inválido');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canApproveArea(user,t)&&!canReviewAdmin(user,t))
   throw problem('No tienes autorización para devolver esta solicitud',403);
  await conn.execute("UPDATE transferencias SET estado='OBSERVACIONES',observaciones=? WHERE id=?",[note,id]);
  await releaseTransfer(conn,id);
  await saveDocument(conn,id,user,'CANCELACION',note);
  await addHistory(conn,id,user,'OBSERVAR',note);
  await audit(conn,user,id,'OBSERVAR',{});
  await conn.commit();res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
transfersRouter.post('/:id/accept',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  const detail=text(req.body?.detail,2000);
  if(!Number.isSafeInteger(id)||id<1||detail.length<5)throw problem('Captura el fundamento del dictamen favorable');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canReviewAdmin(user,t))throw problem('La solicitud requiere autorización del área y revisión de Concentración',403);
  await conn.execute("UPDATE transferencias SET estado='ACEPTADA',aceptada_por=?,aceptada_en=NOW() WHERE id=?",[user.id,id]);
  await saveDocument(conn,id,user,'DICTAMEN_FAVORABLE',detail);
  await addHistory(conn,id,user,'ACEPTAR','Dictamen favorable. Pendiente de traslado y recepción física.');
  await audit(conn,user,id,'DICTAMEN_FAVORABLE',{});
  await conn.commit();
  res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});

transfersRouter.get('/:id/relacion.xlsx',async(req,res,next)=>{
 try{
  const t=await getVisible(req.auth.user,req.params.id);
  if(t.estado==='CANCELADA')throw problem('La solicitud fue cancelada y sus inventarios quedaron liberados',409);
  const records=await readRecords(pool,`WHERE EXISTS (SELECT 1 FROM transferencia_expedientes_v ti
    WHERE ti.expediente_id=e.id AND ti.transferencia_id=?)`,[t.id]);
  if(!records.length)throw problem('La solicitud no contiene expedientes activos',404);
  const transfer=await readTransfer(pool,t,req.auth.user);
  const book=await makeOfficialTemplateWorkbook(records,'transferencia',{
   perSeries:true,requester:transfer.requesterName,manager:transfer.assignedAreaManagerName,
   reviewer:transfer.reviewerName,
  });
  res.attachment('transferencia-documental-primaria.xlsx');
  res.set('Cache-Control','private, no-store');
  await book.xlsx.write(res);res.end();
 }catch(e){next(e);}
});

transfersRouter.get('/:id/documentos/:documentId',async(req,res,next)=>{
 try{
  const t=await getVisible(req.auth.user,req.params.id);
  if(!/^[1-9][0-9]*$/.test(req.params.documentId))throw problem('Documento inválido');
  const [[doc]]=await pool.execute(`SELECT d.tipo,d.detalle,d.pdf,d.creado_en AS date,
   CONCAT_WS(' ',u.nombres,u.apellido_paterno,u.apellido_materno) AS actor,
   (SELECT COUNT(*) FROM transferencia_expedientes_v ti JOIN expedientes e ON e.id=ti.expediente_id
    WHERE ti.transferencia_id=d.transferencia_id AND e.deleted_at IS NULL) AS recordCount
   FROM transferencia_documentos d LEFT JOIN usuarios u ON u.id=d.actor_id
   WHERE d.transferencia_id=? AND d.id=?`,[t.id,req.params.documentId]);
  if(!doc||!visibleEvidence(doc.tipo)||!canViewTransferDocument(req.auth.user,doc.tipo))throw problem('Documento no encontrado',404);
  res.set('Cache-Control','private, no-store');
  if(doc.pdf)return res.attachment(t.folio+'-'+doc.tipo+'.pdf').type('pdf').send(doc.pdf);
  const copy=req.query.copia==='1';
  const word=await makeTransferDocument({folio:t.folio,area:t.areaCode,kind:doc.tipo,
   detail:doc.detalle,date:dateInTepic(doc.date),actor:doc.actor,copy,recordCount:doc.recordCount});
  res.attachment(t.folio+'-'+doc.tipo+(copy?'-copia':'')+'.docx').send(word);
 }catch(e){next(e);}
});

async function releaseTransfer(conn,id){
 // Conserva la relación histórica, incluso en solicitudes anteriores a la selección individual.
 await conn.execute(`INSERT IGNORE INTO transferencia_expedientes(transferencia_id,expediente_id)
  SELECT ti.transferencia_id,e.id FROM transferencia_inventarios ti JOIN expedientes e ON e.inventario_id=ti.inventario_id
  WHERE ti.transferencia_id=?`,[id]);
 await conn.execute(`UPDATE inventarios i JOIN transferencia_inventarios ti ON ti.inventario_id=i.id
  SET i.estado='TRAMITE' WHERE ti.transferencia_id=? AND i.estado='EN_TRANSFERENCIA'`,[id]);
 await conn.execute('DELETE FROM transferencia_inventarios WHERE transferencia_id=?',[id]);
}

transfersRouter.post('/:id/solicitud-cancelacion',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;
  const visible=await getVisible(user,req.params.id);
  const detail=text(req.body?.detail,2000), response=req.body?.response===true;
  if(detail.length<5)throw problem('Escribe el motivo o comentario con al menos 5 caracteres');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,visible.id,true);
  const id=visible.id;
  if(!t||!canViewTransfer(user,t))throw problem('Transferencia fuera de tu alcance',403);
  const [[latest]]=await conn.execute(`SELECT tipo FROM transferencia_documentos WHERE transferencia_id=?
    AND tipo IN ('PETICION_CANCELACION','RESPUESTA_CANCELACION','CANCELACION') ORDER BY id DESC LIMIT 1`,[id]);
  if(response){
   if(!user.roles.includes('Administrador / Coordinador'))throw problem('Solo Administración puede responder',403);
   if(latest?.tipo!=='PETICION_CANCELACION')throw problem('No hay una petición de cancelación pendiente',409);
  }else{
   const mine=Number(user.id)===Number(t.solicitante_id)&&user.areaId===t.areaCode;
   if(!mine&&!canManageAreaTransfer(user,t))throw problem('No puedes solicitar la cancelación de este trámite',403);
   if(!['PENDIENTE_ADMIN','ACEPTADA'].includes(t.estado))throw problem('La petición está disponible después del visto bueno y antes del traslado',409);
   if(latest?.tipo==='PETICION_CANCELACION')throw problem('Ya hay una petición pendiente',409);
   const [[started]]=await conn.execute(`SELECT id FROM transferencia_documentos WHERE transferencia_id=?
    AND tipo IN ('NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA','FORMATO_FIRMADO') LIMIT 1`,[id]);
   const [[reception]]=await conn.execute('SELECT id FROM recepciones WHERE transferencia_id=? LIMIT 1',[id]);
   if(started||reception)throw problem('El traslado o la recepción ya comenzó',409);
  }
  await saveDocument(conn,id,user,response?'RESPUESTA_CANCELACION':'PETICION_CANCELACION',detail);
  await audit(conn,user,id,response?'RESPONDER_CANCELACION':'SOLICITAR_CANCELACION',{motivo:detail});
  await conn.commit();
  res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});

transfersRouter.post('/:id/cancelar',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  if(!user.roles.includes('Administrador / Coordinador'))throw problem('Solo Administración puede cancelar',403);
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  const detail=text(req.body?.detail,2000);
  if(!Number.isSafeInteger(id)||id<1||detail.length<5)throw problem('Indica el motivo de cancelación');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Solicitud no encontrada',404);
  if(['CANCELADA','OBSERVACIONES'].includes(t.estado))throw problem('La solicitud ya está cerrada',409);
  const [[received]]=await conn.execute("SELECT id FROM recepciones WHERE transferencia_id=? AND estado='RECIBIDA' LIMIT 1",[id]);
  const [[moved]]=await conn.execute(`SELECT e.id FROM expedientes e JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
   WHERE ti.transferencia_id=? AND e.etapa<>'TRAMITE' AND e.deleted_at IS NULL LIMIT 1`,[id]);
  if(received||moved)throw problem('La solicitud ya incorporó expedientes a Concentración',409);
  const [[selection]]=await conn.execute('SELECT COUNT(*) AS total FROM transferencia_expedientes_v WHERE transferencia_id=?',[id]);
  await releaseTransfer(conn,id);
  await saveDocument(conn,id,user,'CANCELACION',
   (detail+'\nExpedientes liberados: '+selection.total).slice(0,2000));
  await audit(conn,user,id,'CANCELAR',{motivo:detail});
  await conn.commit();
  res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
transfersRouter.post('/:id/documentos',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;
  const visible=await getVisible(user,req.params.id);
  const kind=req.body?.kind,detail=text(req.body?.detail,2000);
  const documentId=req.body?.documentId;
  const remove=req.body?.remove===true;
  if(documentId!=null&&!/^[1-9][0-9]*$/.test(String(documentId)))throw problem('Documento inválido');
  if(remove&&!documentId)throw problem('Documento inválido');
  if(!remove&&detail.length<5)throw problem('Captura el folio o los datos del documento');
  const pdf=decodePdf(req.body?.pdf);
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,visible.id,true);
  if(!t||!canViewTransfer(user,t))throw problem('Transferencia fuera de tu alcance',403);
  if(!visibleEvidence(kind))throw problem('Este documento ya no se registra en el sistema',403);
  const [[origin]]=await conn.execute("SELECT detalle FROM transferencia_documentos WHERE transferencia_id=? AND tipo='ROL_SOLICITANTE' LIMIT 1",[t.id]);
  const areaOperator=origin?.detalle==='Administrador / Coordinador'
   ? user.roles.includes('Administrador / Coordinador')&&Number(user.id)===Number(t.solicitante_id)
   : origin ? user.roles.includes('Encargado de área')&&user.areaId===t.areaCode
    : canManageAreaTransfer(user,t);
  const allowed=(t.estado==='ACEPTADA'&&((areaOperator&&['NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA'].includes(kind))
   ||(canReceiveTransfer(user,t)&&kind==='FORMATO_FIRMADO')));
  if(!allowed)throw problem('El documento no corresponde a tu etapa o función',403);
  if(t.estado==='ACEPTADA'){
   const [[received]]=await conn.execute("SELECT id FROM recepciones WHERE transferencia_id=? AND estado='RECIBIDA' LIMIT 1",[t.id]);
   if(received)throw problem('La entrega ya fue recibida y su documentación quedó cerrada',409);
  }
  const [[current]]=await conn.execute(`SELECT CAST(d.id AS CHAR) AS id,d.pdf IS NOT NULL AS hasFile
   FROM transferencia_documentos d WHERE d.transferencia_id=? AND d.tipo=?
    AND (d.tipo<>'ACUSE_SOLICITUD' OR d.id>COALESCE((SELECT MAX(n.id) FROM transferencia_documentos n
     WHERE n.transferencia_id=d.transferencia_id AND n.tipo='SOLICITUD'),0))
   ORDER BY d.id DESC LIMIT 1`,[t.id,kind]);
  if(documentId && current?.id!==String(documentId))throw problem('Selecciona la evidencia vigente del folio',409);
  if(!documentId && current)throw problem('Ya existe una evidencia vigente de este tipo. Usa Editar.',409);
  if(remove){
   const dependent={NOTA_TRASLADO:'ACUSE_TRASLADO',ACUSE_TRASLADO:'ENTREGA',ENTREGA:'FORMATO_FIRMADO'}[kind];
   if(dependent&&await hasDocument(conn,t.id,dependent))throw problem('Ya hay evidencia posterior que depende de este documento',409);
   await conn.execute('DELETE FROM transferencia_documentos WHERE transferencia_id=? AND id=?',[t.id,documentId]);
  }else{
   if(['ACUSE_SOLICITUD','ACUSE_TRASLADO','FORMATO_FIRMADO'].includes(kind)&&!pdf&&!current?.hasFile)
    throw problem('Adjunta la evidencia en PDF');
   if(kind==='ACUSE_TRASLADO'&&!await hasDocument(conn,t.id,'NOTA_TRASLADO'))throw problem('Registra primero la Atenta Nota de traslado');
   if(kind==='ENTREGA'&&!await hasDocument(conn,t.id,'ACUSE_TRASLADO'))throw problem('Registra primero el acuse de traslado');
   if(kind==='FORMATO_FIRMADO'&&await hasDocument(conn,t.id,'DICTAMEN_FAVORABLE')&&!await hasDocument(conn,t.id,'ENTREGA'))
    throw problem('Registra primero la entrega con el representante del área',409);
   if(documentId)await conn.execute('UPDATE transferencia_documentos SET detalle=?,pdf=COALESCE(?,pdf) WHERE transferencia_id=? AND id=?',
    [detail,pdf,t.id,documentId]);
   else await saveDocument(conn,t.id,user,kind,detail,pdf);
  }
  await audit(conn,user,t.id,remove?'ELIMINAR_EVIDENCIA':documentId?'EDITAR_EVIDENCIA':'GUARDAR_EVIDENCIA',{tipo:kind,documentId});
  await conn.commit();
  res.json({transfer:await readTransfer(pool,await rawTransfer(pool,t.id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
// Cajas originales: el número capturado en Trámite prevalece en Recepción.
transfersRouter.get('/:id/reception-boxes',async(req,res,next)=>{
 try{
  const user=req.auth.user;ensureAuth(user);
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  if(!Number.isSafeInteger(id)||id<1)throw problem('Identificador inválido');
  const t=await rawTransfer(pool,id);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canReceiveTransfer(user,t))throw problem('Solo el administrador puede consultar la recepción',403);
  const [rows]=await pool.execute(`SELECT DISTINCT e.id,
    CAST(e.numero_caja AS CHAR) AS boxNumber
    FROM expedientes e
    JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
    WHERE ti.transferencia_id=? AND e.etapa IN ('TRAMITE','CONCENTRACION') AND e.deleted_at IS NULL
    ORDER BY e.id`,[id]);
  if(!rows.length)throw problem('La transferencia no contiene expedientes disponibles',409);
  res.set('Cache-Control','private, no-store');
  res.json({boxes:rows.map(r=>({recordId:'REG-'+r.id,boxNumber:String(r.boxNumber||'').trim()}))});
 }catch(e){next(e);}
});
transfersRouter.post('/:id/reception',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;ensureAuth(user);
  const id=Number(String(req.params.id).replace(/^TR-/,''));
  if(!Number.isSafeInteger(id))throw problem('Identificador inválido');
  const state=req.body?.status;
  if(state!=='Recibida'&&state!=='Diferencias pendientes')throw problem('Estado de recepción inválido');
  const note=text(req.body?.notes,2000);
  if(state==='Diferencias pendientes'&&note.length<5)throw problem('Describe las diferencias encontradas');
  const date=req.body?.date;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00Z')))
   throw problem('Fecha de recepción inválida');
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canReceiveTransfer(user,t))throw problem('Solo el administrador puede recibir una transferencia aceptada',403);
  if(date<(isoDate(t.aceptada_en)))throw problem('La recepción no puede ser anterior a la aceptación');
  const [latest]=await conn.execute('SELECT estado FROM recepciones WHERE transferencia_id=? ORDER BY id DESC LIMIT 1',[id]);
  if(latest[0]?.estado==='RECIBIDA')throw problem('La recepción física ya está registrada',409);
  let receivedCount=0;
  if(state==='Recibida'){
   const managed=await hasDocument(conn,id,'DICTAMEN_FAVORABLE');
   if(managed&&!await hasDocument(conn,id,'ENTREGA'))
    throw problem('Falta el registro de entrega con representante del área. Lo registra el responsable del traslado.',409);
   if(managed&&!await hasDocument(conn,id,'FORMATO_FIRMADO'))
    throw problem('Falta adjuntar el PDF del formato con firmas autógrafas en Documentos de la transferencia.',409);
   const [linked]=await conn.execute(`SELECT e.id FROM expedientes e
     JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
     WHERE ti.transferencia_id=? AND e.etapa IN ('TRAMITE','CONCENTRACION') AND e.deleted_at IS NULL
     ORDER BY e.id FOR UPDATE`,[id]);
   if(!linked.length)throw problem('No hay expedientes para recibir',409);
   let location;
   try{location=validateSharedReceptionLocation(req.body?.location,linked.map(row=>row.id));}
   catch(error){throw problem(error.message);}
   // Una ubicación capturada por el ADMIN; se aplica a todos los expedientes.
   // Cualquier error revierte la ubicación y la recepción completas.
   let updated;
   try{
    if(managed)await conn.query('SET @aceptacion_autorizada=1');
    [updated]=await conn.execute(`UPDATE expedientes e
      SET ${managed ? "e.etapa='CONCENTRACION'," : ''}e.archivo_zona=?,e.lugar_resguardo=?,e.estante=?,e.nivel=?,
        e.seccion_fisica=?,e.posicion=?,
        e.caja_ubicacion=COALESCE(NULLIF(TRIM(e.numero_caja),''),?),
        e.notas_ubicacion=?
      WHERE e.id IN (${linked.map(()=>'?').join(',')}) AND e.deleted_at IS NULL
        AND ${managed ? "e.etapa='TRAMITE' AND e.disponibilidad<>'PRESTADO'" : "e.etapa='CONCENTRACION'"}`,
      [location.archiveZone,location.room,location.shelf,location.level,
       location.physicalSection,location.position,location.locationBox,location.locationNotes,...linked.map(row=>row.id)]);
   }finally{
    if(managed){
     try{await conn.query('SET @aceptacion_autorizada=NULL');}
     catch(error){
      // Descartar una sesión que no se pudo limpiar también revierte su transacción.
      conn.destroy();
      conn=null;
      throw error;
     }
    }
   }
   if(managed&&updated.affectedRows!==linked.length)
    throw problem('Los expedientes ya no están disponibles para la entrega',409);
   if(managed){
    await conn.execute(`UPDATE inventarios i SET i.estado='CONCENTRACION'
     WHERE i.id IN (SELECT inventario_id FROM transferencia_expedientes_v WHERE transferencia_id=?)
       AND NOT EXISTS (SELECT 1 FROM expedientes e WHERE e.inventario_id=i.id AND e.deleted_at IS NULL AND e.etapa='TRAMITE')`,[id]);
   }
   receivedCount=linked.length;
   // affectedRows puede ser menor que el conteo cuando una ubicación idéntica ya estaba guardada.
   const [verified]=await conn.execute(`SELECT e.id FROM expedientes e
     JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
     WHERE ti.transferencia_id=? AND e.etapa='CONCENTRACION'
       AND e.archivo_zona=? AND e.lugar_resguardo=? AND e.estante=? AND e.nivel=? AND e.seccion_fisica=?
       AND (e.posicion <=> ?)
       AND (e.caja_ubicacion <=> COALESCE(NULLIF(TRIM(e.numero_caja),''),?))
       AND (e.notas_ubicacion <=> ?)`,
     [id,location.archiveZone,location.room,location.shelf,location.level,location.physicalSection,
      location.position,location.locationBox,location.locationNotes]);
   if(verified.length!==receivedCount)throw problem('No se pudo asignar la ubicación a todos los expedientes',409);
  }
  await conn.execute('INSERT INTO recepciones(transferencia_id,fecha,responsable_id,estado,observaciones) VALUES (?,?,?,?,?)',
   [id,date+' 12:00:00',user.id,state==='Recibida'?'RECIBIDA':'DIFERENCIAS',note||null]);
  await saveDocument(conn,id,user,state==='Recibida'?'RECEPCION':'DIFERENCIAS',
   state==='Recibida'
    ? ['Fecha de recepción: '+date,'Expedientes cotejados: '+receivedCount,
       'Ubicación: '+[req.body.location.archiveZone,req.body.location.room,
        'Estante '+req.body.location.shelf,'Nivel '+req.body.location.level,'Sección '+req.body.location.physicalSection].join(' · '),
       'Evidencia: consultar formato firmado adjunto al folio cuando corresponda.',note].filter(Boolean).join('\n').slice(0,2000)
    : 'Fecha de cotejo: '+date+'\n'+note.slice(0,1900));
  await addHistory(conn,id,user,state==='Recibida'?'RECEPCION':'DIFERENCIA',note||(state==='Recibida'?'Recepción física cotejada y ubicaciones asignadas por el administrador':'Diferencias pendientes'));
  await audit(conn,user,id,'RECEPCION',{estado:state,expedientesUbicados:receivedCount,ubicacionesCapturadas:state==='Recibida'?1:0});
  await conn.commit();res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){
  if(conn)await conn.rollback();
  if(e.code==='ER_SIGNAL_EXCEPTION'||e.sqlState==='45000')
   return res.status(409).json({error:'MySQL rechazó la recepción: '+(e.sqlMessage||e.message||'validación de la base de datos')});
  next(e);
 }finally{conn?.release();}
});
