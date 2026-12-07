import { dateInTepic, sqlTimeInTepic, todayInTepic, utcTimestamp } from './tepic-time.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { makeTransferDocument } from './transfer-documents.js';
import { hasTramiteOrder, readRecords } from './tramite.js';
import { activeTransferExists, resequenceArchive, resequenceRows } from './tramite-resequence.js';
import { makeOfficialTemplateWorkbook } from './template-workbooks.js';
import { pool } from './config/database.js';
import { requireAuth } from './auth.js';
import { lockPhysicalLayout, requirePhysicalDestination } from './physical-layout.js';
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
const signedKinds=['OFICIO_TRANSFERENCIA','ENTREGA_FIRMADA'];
const visibleEvidence=kind=>signedKinds.includes(kind)||['NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA','FORMATO_FIRMADO'].includes(kind);
const canDownloadEvidence=(user,kind)=>signedKinds.includes(kind)||canViewTransferDocument(user,kind);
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
 const [rows]=await conn.execute(`SELECT t.*,a.codigo AS areaCode,a.activo AS areaActive FROM transferencias t
 JOIN areas a ON a.id=t.area_id WHERE t.id=?${lock?' FOR UPDATE':''}`,[id]);
 const transfer=rows[0];
 if(transfer && transfer.estado!=='OBSERVACIONES' && await hasDocument(conn,id,'CANCELACION'))transfer.estado='CANCELADA';
 return transfer||null;
}
async function history(conn,id){
 const [rows]=await conn.execute(`SELECT h.id,h.usuario_id,h.accion,h.detalle,h.fecha AS date,
 CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS actorName
 FROM transferencia_historial h LEFT JOIN usuarios u ON u.id=h.usuario_id WHERE h.transferencia_id=? ORDER BY h.id`,[id]);
 const types={PREPARAR:'Preparación',ENVIAR:'Envío',VISTO_BUENO:'Visto bueno de área',
 OBSERVAR:'Observaciones',REENVIAR:'Reenvío',ACEPTAR:'Aceptación',
 RECEPCION:'Recepción física',DIFERENCIA:'Recepción física'};
 return rows.map(r=>({id:'H-'+r.id,type:types[r.accion]||'Revisión',
 date:sqlTimeInTepic(r.date),actorName:r.actorName,actor:String(r.usuario_id),detail:r.detalle||''}));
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
  FROM transferencia_documentos WHERE transferencia_id=? AND tipo<>'EVIDENCIA_FRAGMENTO' ORDER BY id`,[t.id]);
 // Nombres verificables desde MySQL. El usuario no administrador no necesita
 // permiso de Administración para conocer al solicitante de una solicitud visible.
 const [actors]=await conn.execute(`SELECT
  CONCAT_WS(' ',NULLIF(us.tratamiento,''),us.nombres,us.apellido_paterno,NULLIF(us.apellido_materno,'')) AS requesterName,
  CONCAT_WS(' ',NULLIF(ua.tratamiento,''),ua.nombres,ua.apellido_paterno,NULLIF(ua.apellido_materno,'')) AS areaApproverName,
  CONCAT_WS(' ',NULLIF(ur.tratamiento,''),ur.nombres,ur.apellido_paterno,NULLIF(ur.apellido_materno,'')) AS reviewerName,
  CONCAT_WS(' ',NULLIF(um.tratamiento,''),um.nombres,um.apellido_paterno,NULLIF(um.apellido_materno,'')) AS assignedAreaManagerName,
  CAST(ar.encargado_usuario_id AS CHAR) AS assignedAreaManagerId
  FROM transferencias tr
  LEFT JOIN usuarios us ON us.id=tr.solicitante_id
  LEFT JOIN usuarios ua ON ua.id=tr.visto_bueno_por
  LEFT JOIN usuarios ur ON ur.id=tr.aceptada_por
  LEFT JOIN areas ar ON ar.id=tr.area_id
  LEFT JOIN usuarios um ON um.id=ar.encargado_usuario_id
  WHERE tr.id=?`,[t.id]);
 const actorNames=actors[0]||{};
 const [records]=await conn.execute(`SELECT DISTINCT e.id,ti.inventario_id AS inventoryId,e.consecutivo,e.codigo_clasificacion AS archiveCode,sr.nombre AS seriesName,sr.codigo AS seriesCode,sc.codigo AS sectionCode,sc.nombre AS sectionName FROM transferencia_expedientes_v ti
 JOIN expedientes e ON e.id=ti.expediente_id
 LEFT JOIN series_cadido sr ON sr.id=e.serie_id
 LEFT JOIN secciones_cadido sc ON sc.id=sr.seccion_id
 WHERE ti.transferencia_id=? ORDER BY inventoryId,e.consecutivo,e.id`,[t.id]);
 const [receptions]=await conn.execute(`SELECT r.estado,DATE_FORMAT(r.fecha,'%Y-%m-%d') AS date,
 r.responsable_id,r.observaciones,
 CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,NULLIF(u.apellido_materno,'')) AS responsibleName
 FROM recepciones r
 LEFT JOIN usuarios u ON u.id=r.responsable_id
 WHERE r.transferencia_id=? ORDER BY r.id DESC LIMIT 1`,[t.id]);
 const rec=receptions[0];
 const canViewInternal=canViewInternalTransferDocuments(user);
 const cancellationRequest=documents.findLast(doc=>doc.kind==='PETICION_CANCELACION');
 const cancellationResponse=documents.findLast(doc=>doc.kind==='RESPUESTA_CANCELACION'||doc.kind==='CANCELACION');
 const pendingCancellation=Boolean(cancellationRequest&&(!cancellationResponse||BigInt(cancellationResponse.id)<BigInt(cancellationRequest.id)));

 const events=await history(conn,t.id);
 const pendingUpdatedAt=[sqlTimeInTepic(t.creada_en),sqlTimeInTepic(t.enviada_en),sqlTimeInTepic(t.visto_bueno_en),sqlTimeInTepic(t.aceptada_en),
  ...events.map(event=>event.date),...documents.map(doc=>sqlTimeInTepic(doc.date))].filter(Boolean).sort().pop()||'';
 return {
 id:'TR-'+t.id,folio:t.folio,areaId:t.areaCode,areaInactive:!Number(t.areaActive),requestedBy:String(t.solicitante_id),
 requesterName:actorNames.requesterName||'',
 areaApproverName:actorNames.areaApproverName||'',
 reviewerName:actorNames.reviewerName||'',
 assignedAreaManagerName:actorNames.assignedAreaManagerName||'',
 assignedAreaManagerId:actorNames.assignedAreaManagerId||'',
 createdAt:isoDate(t.creada_en),submittedAt:isoDate(t.enviada_en),pendingUpdatedAt,
 status:t.estado==='OBSERVACIONES'?'Con observaciones':documents.some(doc=>doc.kind==='CANCELACION')?'Cancelada':transferStates[t.estado],recordIds:records.map(r=>'REG-'+r.id),
 inventoryCount:new Set(records.map(record=>String(record.inventoryId))).size,
 classification:[...new Map(records.map(record=>[record.seriesCode,{section:record.sectionCode,sectionName:record.sectionName,series:record.seriesCode,seriesName:record.seriesName}])).values()].filter(item=>item.series),
 deliveryStarted:documents.some(doc=>visibleEvidence(doc.kind)),
 deliveryComplete:documents.some(doc=>['ENTREGA_FIRMADA','FORMATO_FIRMADO'].includes(doc.kind)),
 officeAttached:documents.some(doc=>doc.kind==='OFICIO_TRANSFERENCIA'),
 receivedRecordIds:[...new Set(documents.filter(doc=>doc.kind==='UBICACION_LOTE').flatMap(doc=>JSON.parse(doc.detail).map(rowId=> 'REG-'+rowId)))],

 pendingCancellation,cancellationReason:cancellationRequest?.detail||'',
 cancellationResponse:cancellationResponse?.detail||'',
 deadlineExtension:documents.findLast(doc=>doc.kind==='SOLICITUD_AMPLIACION')?.detail||'',
 verdict:documents.findLast(doc=>doc.kind==='DICTAMEN_FAVORABLE')?.detail||'',
 submitterRole:documents.find(doc=>doc.kind==='ROL_SOLICITANTE')?.detail||'',
 bypassedAreaReview:Boolean(documents.find(doc=>doc.kind==='VISTO_BUENO_OMITIDO')),
 areaReviewOverdue:t.estado==='PENDIENTE_VB'&&reviewOverdue(t),
 archiveCodes:[...new Set(records.map(record=>record.archiveCode?.trim()).filter(Boolean))],
 archiveCodesByRecord:Object.fromEntries(records.map(record=>['REG-'+record.id,record.archiveCode?.trim()||''])),
 seriesNames:[...new Set(records.map(record=>record.seriesName?.trim()).filter(Boolean))],
 reviewerId:t.aceptada_por?String(t.aceptada_por):'',
 areaApproverId:t.visto_bueno_por?String(t.visto_bueno_por):'',
 areaApprovedAt:isoDate(t.visto_bueno_en),reviewedAt:isoDate(t.aceptada_en),
 acceptedAt:isoDate(t.aceptada_en),observation:t.observaciones||'',
 receptionStatus:!rec?'Pendiente':rec.estado==='RECIBIDA'?'Recibida':
  rec.estado==='DIFERENCIAS'?'Diferencias pendientes':'Pendiente',
 receptionDate:rec?.date||'',receptionResponsible:rec?String(rec.responsable_id):'',
 receptionResponsibleName:rec?.responsibleName||'',
 documents:documents.filter(doc=>visibleEvidence(doc.kind)&&canDownloadEvidence(user,doc.kind)).map(doc=>({
  ...doc,date:dateInTepic(doc.date),
  ...(signedKinds.includes(doc.kind)?{...JSON.parse(doc.detail),hasFile:true}:{}),
 })),
 receptionNotes:canViewInternal?(rec?.observaciones||''):'',
 history:events,
 };
}
async function visibleTransfers(user){
 let rows;
 if(user.roles.includes('Administrador / Coordinador')){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode,a.activo AS areaActive FROM transferencias t
   JOIN areas a ON a.id=t.area_id ORDER BY t.id DESC LIMIT 2000`);
 }else if(user.roles.includes('Encargado de área')){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode,a.activo AS areaActive FROM transferencias t
   JOIN areas a ON a.id=t.area_id WHERE a.codigo=? OR t.solicitante_id=? ORDER BY t.id DESC LIMIT 2000`,[user.areaId,user.id]);
 }else if(canSubmitTransfer(user)){
  [rows]=await pool.execute(`SELECT t.*,a.codigo AS areaCode,a.activo AS areaActive FROM transferencias t
   JOIN areas a ON a.id=t.area_id WHERE t.solicitante_id=?
   ORDER BY t.id DESC LIMIT 2000`,[user.id]);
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
 const [inventories]=await conn.query(`SELECT DISTINCT inventario_id,serie_id FROM expedientes WHERE id IN (${marks}) ORDER BY inventario_id`,ids);
 for(const inventory of inventories)
  await conn.execute('SELECT id FROM inventarios WHERE id=? FOR UPDATE',[inventory.inventario_id]);
 const seriesById=new Map();
 for(const seriesId of [...new Set(inventories.map(row=>row.serie_id))].sort((a,b)=>Number(a)-Number(b))){
  const [[series]]=await conn.execute('SELECT codigo FROM series_cadido WHERE id=? FOR UPDATE',[seriesId]);
  seriesById.set(seriesId,series.codigo);
 }
 const today=todayInTepic();
 const [rows]=await conn.query(`SELECT e.id,e.etapa,e.disponibilidad,i.estado,
  i.creado_por,a.codigo AS areaCode,a.id AS areaId,a.activo AS areaActive,e.cierre IS NOT NULL AS closed,
  DATE_ADD(e.cierre, INTERVAL e.anios_tramite YEAR) <= ? AS due
  FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id JOIN areas a ON a.id=i.area_id
  WHERE e.id IN (${marks}) AND e.deleted_at IS NULL AND i.deleted_at IS NULL ORDER BY e.id FOR UPDATE`,[today,...ids]);
 if(rows.length!==ids.length)throw problem('No se encontraron todos los expedientes seleccionados',409);
 if(rows.some(row=>Number(row.creado_por)!==Number(user.id)))
  throw problem('Solo puedes transferir expedientes de tus propios archivos',403);
 if(rows.some(row=>row.estado!=='TRAMITE'||row.etapa!=='TRAMITE'||row.disponibilidad==='PRESTADO'))
  throw problem('La selección contiene expedientes que ya no están disponibles en Trámite',409);
 if(!testMode && rows.some(row=>!row.closed||!row.due))
  throw problem('Los expedientes deben estar cerrados y haber cumplido su plazo de Trámite contado desde el cierre',409);
 const [reserved]=await conn.query(`SELECT e.id FROM expedientes e WHERE e.id IN (${marks})
   AND ${activeTransferExists} LIMIT 1 FOR UPDATE`,ids);
 if(reserved.length)throw problem('Un expediente ya está incluido en otra transferencia',409);
 if(rows.some(row=>row.areaId!==rows[0].areaId))throw problem('Selecciona expedientes de una sola área de origen',409);
 return {inventories,seriesById,area:rows[0]};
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
  conn=await pool.getConnection();await conn.beginTransaction();
  const testMode=await transferTestMode(conn,true);
  const {inventories,seriesById,area}=await reserveEligibleRecords(conn,ids,user,testMode);
  const bypass=role!=='Personal de área'||!Number(area.areaActive)||area.areaCode!==user.areaId;
  const folio='TP-'+todayInTepic().slice(0,4)+'-'+randomUUID().slice(0,14).toUpperCase();
  const [created]=await conn.execute(`INSERT INTO transferencias
  (folio,area_id,solicitante_id,estado,enviada_en,visto_bueno_por,visto_bueno_en) VALUES (?,?,?,?,NOW(),?,IF(?,NOW(),NULL))`,
  [folio,area.areaId,user.id,bypass?'PENDIENTE_ADMIN':'PENDIENTE_VB',bypass?user.id:null,bypass]);
  await conn.query('INSERT INTO transferencia_expedientes(transferencia_id,expediente_id) VALUES ?',
   [ids.map(id=>[created.insertId,id])]);
  if(await hasTramiteOrder(conn)){
   for(const [seriesId,code] of seriesById)await resequenceArchive(conn,seriesId,code,ids);
   for(const inventoryId of new Set(inventories.map(row=>row.inventario_id)))await resequenceRows(conn,inventoryId);
  }
  await saveDocument(conn,created.insertId,user,'ROL_SOLICITANTE',role);
  if(bypass)await saveDocument(conn,created.insertId,user,'VISTO_BUENO_OMITIDO',
   !Number(area.areaActive)?'Pasa directamente a Administración por tratarse de un área inactiva.':'Pasa directamente al dictamen por el rol o la adscripción del solicitante.');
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
  await saveDocument(conn,id,user,'CANCELACION',note);
  await releaseTransfer(conn,id);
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

transfersRouter.get('/:id/expedientes',async(req,res,next)=>{
 try{
  const user=req.auth.user;
  ensureAuth(user);
  if(!user.roles.includes('Administrador / Coordinador'))
   throw problem('Solo Administración puede consultar estas fichas de transferencia',403);
  const t=await getVisible(user,req.params.id);
  const records=await readRecords(pool,`WHERE EXISTS (SELECT 1 FROM transferencia_expedientes_v ti
   WHERE ti.transferencia_id=? AND ti.expediente_id=e.id)`,[t.id],true);
  res.set('Cache-Control','private, no-store').json({records});
 }catch(e){next(e);}
});

transfersRouter.get('/:id/historial-expedientes',async(req,res,next)=>{
 try{
  const t=await getVisible(req.auth.user,req.params.id);
  const [columns]=await pool.execute(`SELECT TABLE_NAME AS tableName,COLUMN_NAME AS name FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('expedientes','secciones_cadido','series_cadido')`);
  const creation=(table,alias)=>{
   const name=['creado_en','created_at','fecha_creacion','registrado_en'].find(name=>
    columns.some(column=>column.tableName===table&&column.name===name));
   return name?alias+'.'+name:'NULL';
  };
  const [records]=await pool.execute(`SELECT DISTINCT CONCAT('REG-',e.id) AS id,e.numero_expediente AS recordNumber,
   e.titulo_asunto AS title,e.codigo_clasificacion AS archiveCode,e.descripcion AS description,e.observaciones AS observations,
   e.numero_caja AS box,e.folios,e.legajos,e.soporte AS support,e.anios_tramite AS retention,
   DATE_FORMAT(e.apertura,'%Y-%m-%d') AS openDate,DATE_FORMAT(e.cierre,'%Y-%m-%d') AS closeDate,
   i.folio AS inventory,DATE_FORMAT(i.fecha_elaboracion,'%Y-%m-%d') AS inventoryDate,
   i.responsable_nombre AS inventoryResponsible,i.responsable_cargo AS inventoryPosition,
   CONCAT_WS(' ',author.nombres,author.apellido_paterno,author.apellido_materno) AS inventoryAuthor,
   sr.codigo AS seriesCode,sr.nombre AS seriesName,sc.codigo AS sectionCode,sc.nombre AS sectionName,
   ${creation('series_cadido','sr')} AS seriesCreated,${creation('secciones_cadido','sc')} AS sectionCreated,
   cv.anio AS catalogYear,cv.nombre AS catalogName,
   COALESCE((SELECT MIN(h.fecha) FROM auditoria h WHERE h.entidad='expedientes' AND h.entidad_id=e.id
     AND h.accion='ALTA_EXPEDIENTE'),${creation('expedientes','e')}) AS registeredDate,
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS registeredBy,
   e.lugar_resguardo AS room,e.estante AS shelf,e.nivel AS level,e.seccion_fisica AS physicalSection
   FROM transferencia_expedientes_v ti JOIN expedientes e ON e.id=ti.expediente_id
   JOIN inventarios i ON i.id=e.inventario_id LEFT JOIN usuarios u ON u.id=e.creado_por
   LEFT JOIN usuarios author ON author.id=i.creado_por
   LEFT JOIN series_cadido sr ON sr.id=e.serie_id LEFT JOIN secciones_cadido sc ON sc.id=sr.seccion_id
   LEFT JOIN catalogos_cadido_versiones cv ON cv.id=sr.catalogo_version_id
   WHERE ti.transferencia_id=?`,[t.id]);
  const [documents]=await pool.execute(`SELECT CAST(d.id AS CHAR) AS id,d.tipo AS kind,d.detalle AS detail,d.creado_en AS date,
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS actor
   FROM transferencia_documentos d LEFT JOIN usuarios u ON u.id=d.actor_id
   WHERE d.transferencia_id=? AND d.tipo IN ('VISTO_BUENO_OMITIDO','SOLICITUD_AMPLIACION','DICTAMEN_FAVORABLE',
    'DICTAMEN_DESFAVORABLE','PETICION_CANCELACION','RESPUESTA_CANCELACION','CANCELACION',
    'OFICIO_TRANSFERENCIA','ENTREGA_FIRMADA','NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA','FORMATO_FIRMADO','RECEPCION','DIFERENCIAS')
   ORDER BY d.id`,[t.id]);
  const [changes]=await pool.execute(`SELECT DISTINCT CAST(h.id AS CHAR) AS id,h.accion AS kind,h.fecha AS date,
    CASE WHEN h.entidad='inventarios' THEN i.folio ELSE e.numero_expediente END AS reference,
    CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS actor
   FROM transferencia_expedientes_v ti JOIN expedientes e ON e.id=ti.expediente_id
   JOIN inventarios i ON i.id=ti.inventario_id
   JOIN auditoria h ON (h.entidad='inventarios' AND h.entidad_id=ti.inventario_id AND h.accion IN ('CREAR','ACTUALIZAR'))
     OR (h.entidad='expedientes' AND h.entidad_id=ti.expediente_id AND h.accion<>'ALTA_EXPEDIENTE')
   LEFT JOIN usuarios u ON u.id=h.actor_id
   WHERE ti.transferencia_id=? AND h.fecha<=COALESCE(?,?)
   ORDER BY date,id`,[t.id,t.enviada_en,t.creada_en]);
  const [batches]=await pool.execute(`SELECT CAST(h.id AS CHAR) AS id,h.fecha AS date,h.detalle AS detail,
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS actor
   FROM auditoria h LEFT JOIN usuarios u ON u.id=h.actor_id
   WHERE h.entidad='transferencias' AND h.entidad_id=? AND h.accion='RECEPCION' ORDER BY h.id`,[t.id]);
  const documentEvents=documents.map(doc=>{
   const signed=signedKinds.includes(doc.kind)?JSON.parse(doc.detail):null;
   return {...doc,date:sqlTimeInTepic(doc.date),detail:signed
    ? [signed.number,signed.officeDate,signed.fileName,signed.detail].filter(Boolean).join(' · ') : doc.detail,
    fileId:signed?doc.id:undefined};
  });
  const daysBetween=(from,to)=>{
   const elapsed=Date.parse(utcTimestamp(to))-Date.parse(utcTimestamp(from));
   return elapsed>=0?Math.floor(elapsed/86400000):null;
  };
  res.json({
   createdAt:sqlTimeInTepic(t.creada_en),submittedAt:sqlTimeInTepic(t.enviada_en),
   approvedAt:sqlTimeInTepic(t.visto_bueno_en),dictatedAt:sqlTimeInTepic(t.aceptada_en),
   records:records.sort((left,right)=>
    (left.registeredDate||left.openDate||left.inventoryDate||'9999').localeCompare(right.registeredDate||right.openDate||right.inventoryDate||'9999')
    ||left.id.localeCompare(right.id,'es',{numeric:true})).map(row=>({...row,registeredDate:sqlTimeInTepic(row.registeredDate),
    seriesCreated:sqlTimeInTepic(row.seriesCreated),sectionCreated:sqlTimeInTepic(row.sectionCreated),
    daysBeforeSubmission:daysBetween(row.registeredDate,t.enviada_en)})),
   documents:documentEvents,
   changes:changes.map(row=>({...row,date:sqlTimeInTepic(row.date)})),
   batches:batches.map(row=>{
    const data=typeof row.detail==='string'?JSON.parse(row.detail):row.detail;
    return {id:row.id,date:sqlTimeInTepic(row.date),actor:row.actor,state:data?.estado||'',recordIds:(data?.expedientes||[]).map(id=>'REG-'+id)};
   }),
  });
 }catch(e){next(e);}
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
   reviewer:transfer.reviewerName,areaApprover:transfer.areaApproverName,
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
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS actor,
   (SELECT COUNT(*) FROM transferencia_expedientes_v ti JOIN expedientes e ON e.id=ti.expediente_id
    WHERE ti.transferencia_id=d.transferencia_id AND e.deleted_at IS NULL) AS recordCount
   FROM transferencia_documentos d LEFT JOIN usuarios u ON u.id=d.actor_id
   WHERE d.transferencia_id=? AND d.id=?`,[t.id,req.params.documentId]);
  if(!doc||!visibleEvidence(doc.tipo)||!canDownloadEvidence(req.auth.user,doc.tipo))throw problem('Documento no encontrado',404);
  res.set('Cache-Control','private, no-store');
  if(signedKinds.includes(doc.tipo)){
   const file=JSON.parse(doc.detalle);
   const [parts]=await pool.execute(`SELECT id FROM transferencia_documentos WHERE transferencia_id=?
    AND tipo='EVIDENCIA_FRAGMENTO' AND detalle=? ORDER BY id`,[t.id,req.params.documentId]);
   if(parts.length!==file.parts)throw problem('La evidencia está incompleta',409);
   res.attachment(file.fileName).set('Content-Length',String(file.size));
   for(const part of parts){
    if(res.destroyed)return;
    const [[chunk]]=await pool.execute('SELECT pdf FROM transferencia_documentos WHERE id=? AND transferencia_id=?',[part.id,t.id]);
    if(!chunk?.pdf){res.destroy();return;}
    if(!res.write(chunk.pdf))await new Promise(resolve=>{
     const done=()=>{res.off('drain',done);res.off('close',done);resolve();};
     res.once('drain',done);res.once('close',done);
    });
   }
   return res.end();
  }
  if(doc.pdf)return res.attachment('transferencia-'+doc.tipo+'.pdf').type('pdf').send(doc.pdf);
  const copy=req.query.copia==='1';
  const word=await makeTransferDocument({area:t.areaCode,kind:doc.tipo,
   detail:doc.detalle,date:dateInTepic(doc.date),actor:doc.actor,copy,recordCount:doc.recordCount});
  res.attachment('transferencia-'+doc.tipo+(copy?'-copia':'')+'.docx').send(word);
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
 if(await hasTramiteOrder(conn)){
  const [inventories]=await conn.execute(`SELECT DISTINCT inventario_id FROM transferencia_expedientes_v
   WHERE transferencia_id=? ORDER BY inventario_id`,[id]);
  for(const {inventario_id} of inventories){
   await conn.execute('SELECT id FROM inventarios WHERE id=? FOR UPDATE',[inventario_id]);
   await resequenceRows(conn,inventario_id);
  }
 }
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
  if(response){
   if(!user.roles.includes('Administrador / Coordinador'))throw problem('Solo Administración puede responder',403);
   const [[latest]]=await conn.execute(`SELECT tipo FROM transferencia_documentos WHERE transferencia_id=?
    AND tipo IN ('PETICION_CANCELACION','RESPUESTA_CANCELACION','CANCELACION') ORDER BY id DESC LIMIT 1`,[id]);
   if(latest?.tipo!=='PETICION_CANCELACION')throw problem('No hay una petición de cancelación pendiente',409);
  }else{
   const mine=Number(user.id)===Number(t.solicitante_id);
   if(!mine&&!canManageAreaTransfer(user,t))throw problem('No puedes solicitar la cancelación de este trámite',403);
   if(!['PENDIENTE_ADMIN','ACEPTADA'].includes(t.estado))throw problem('La petición está disponible después del visto bueno y antes del traslado',409);
   if(await hasDocument(conn,id,'PETICION_CANCELACION'))throw problem('Esta transferencia ya tiene una solicitud de cancelación registrada',409);
   const [[started]]=await conn.execute(`SELECT id FROM transferencia_documentos WHERE transferencia_id=?
    AND tipo IN ('NOTA_TRASLADO','ACUSE_TRASLADO','ENTREGA','FORMATO_FIRMADO','OFICIO_TRANSFERENCIA','ENTREGA_FIRMADA') LIMIT 1`,[id]);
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
  await saveDocument(conn,id,user,'CANCELACION',
   (detail+'\nExpedientes liberados: '+selection.total).slice(0,2000));
  await releaseTransfer(conn,id);
  await audit(conn,user,id,'CANCELAR',{motivo:detail});
  await conn.commit();
  res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
transfersRouter.post('/:id/evidencia-firmada',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;
  const visible=await getVisible(user,req.params.id);
  const {kind,files,number,date}=req.body??{};
  const detail=text(req.body?.detail,1000);
  const reference=text(number,120);
  if(!signedKinds.includes(kind)||!reference||
    kind==='OFICIO_TRANSFERENCIA'&&(!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||new Date(date+'T00:00:00Z').toJSON()?.slice(0,10)!==date||date>todayInTepic()||!detail))
   throw problem('Captura los datos obligatorios del oficio o del registro de entrega');
  if(!Array.isArray(files)||!files.length||files.length>20)throw problem('Adjunta entre 1 y 20 archivos');
  const decoded=files.map(file=>{
   const fileName=text(file?.name,150).replace(/[/\\\x00-\x1f]/g,'_');
   if(typeof file?.data!=='string'||!file.data.length||file.data.length%4!==0||/[^a-zA-Z0-9+/=]/.test(file.data))
    throw problem('Archivo inválido');
   const bytes=Buffer.from(file.data,'base64');
   if(!(/\.pdf$/i.test(fileName)&&bytes.subarray(0,5).toString()==='%PDF-')&&
     !(/\.xlsx$/i.test(fileName)&&bytes.subarray(0,4).equals(Buffer.from([80,75,3,4]))))
    throw problem('Adjunta un archivo PDF o XLSX válido');
   return {fileName,bytes};
  });
  if(decoded.reduce((sum,file)=>sum+file.bytes.length,0)>100*1024*1024)throw problem('Las evidencias superan 100 MB en total',413);
  conn=await pool.getConnection();await conn.beginTransaction();
  const t=await rawTransfer(conn,visible.id,true);
  if(!t||!canViewTransfer(user,t)||t.estado!=='ACEPTADA')throw problem('El dictamen favorable debe estar registrado',409);
  const admin=user.roles.includes('Administrador / Coordinador');
  const [[origin]]=await conn.execute("SELECT detalle FROM transferencia_documentos WHERE transferencia_id=? AND tipo='ROL_SOLICITANTE' LIMIT 1",[t.id]);
  const [[area]]=await conn.execute('SELECT encargado_usuario_id FROM areas WHERE id=?',[t.area_id]);
  const canAttachOffice=origin?.detalle==='Administrador / Coordinador'
    ? admin&&Number(user.id)===Number(t.solicitante_id)
    : (admin&&(!Number(t.areaActive)||Number(user.id)===Number(area?.encargado_usuario_id))) || (user.roles.includes('Encargado de área')&&user.areaId===t.areaCode
      &&(!area?.encargado_usuario_id||Number(user.id)===Number(area.encargado_usuario_id)))
      || (!origin && admin&&Number(user.id)===Number(t.solicitante_id));
  if(kind==='OFICIO_TRANSFERENCIA'?!canAttachOffice:!canReceiveTransfer(user,t))throw problem('No tienes autorización para registrar esta evidencia',403);
  if(await hasDocument(conn,t.id,kind))throw problem('Esta evidencia ya fue registrada',409);
  if(kind==='ENTREGA_FIRMADA'&&!await hasDocument(conn,t.id,'OFICIO_TRANSFERENCIA'))
   throw problem('Debes contar con el oficio del área antes de registrar la entrega',409);
  if((kind==='OFICIO_TRANSFERENCIA'&&await hasDocument(conn,t.id,'ENTREGA_FIRMADA'))||await hasDocument(conn,t.id,'FORMATO_FIRMADO'))throw problem('La entrega ya cuenta con un formato firmado',409);
  const chunkSize=512*1024;
  for(const {fileName,bytes} of decoded){
   const metadata={fileName,number:reference,officeDate:kind==='OFICIO_TRANSFERENCIA'?date:'',detail,size:bytes.length,parts:Math.ceil(bytes.length/chunkSize)};
   const manifest=JSON.stringify(metadata);
   if(manifest.length>2000)throw problem('Acorta los datos del oficio o el nombre del archivo');
   const [created]=await conn.execute(`INSERT INTO transferencia_documentos(transferencia_id,tipo,actor_id,detalle)
    VALUES (?,?,?,?)`,[t.id,kind,user.id,manifest]);
   for(let offset=0;offset<bytes.length;offset+=chunkSize)
    await saveDocument(conn,t.id,user,'EVIDENCIA_FRAGMENTO',String(created.insertId),bytes.subarray(offset,offset+chunkSize));
  }
  const label=kind==='OFICIO_TRANSFERENCIA'?'Oficio de transferencia adjuntado':'Entrega firmada y sellada por Administración';
  await addHistory(conn,t.id,user,'PREPARAR',label+' · '+reference);
  await audit(conn,user,t.id,kind,{referencia:reference,archivos:files.length});
  await conn.commit();res.json({transfer:await readTransfer(pool,await rawTransfer(pool,t.id),user)});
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
  const configured=state==='Recibida'?await lockPhysicalLayout(conn):null;
  const t=await rawTransfer(conn,id,true);
  if(!t)throw problem('Transferencia no encontrada',404);
  if(!canReceiveTransfer(user,t))throw problem('Solo el administrador puede recibir una transferencia aceptada',403);
  if(date<(isoDate(t.aceptada_en)))throw problem('La recepción no puede ser anterior a la aceptación');
  const [latest]=await conn.execute('SELECT estado FROM recepciones WHERE transferencia_id=? ORDER BY id DESC LIMIT 1',[id]);
  if(latest[0]?.estado==='RECIBIDA')throw problem('La recepción física ya está registrada',409);
  const [allLinked]=await conn.execute(`SELECT DISTINCT e.id FROM expedientes e
   JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
   WHERE ti.transferencia_id=? AND e.etapa IN ('TRAMITE','CONCENTRACION') AND e.deleted_at IS NULL
   ORDER BY e.id FOR UPDATE`,[id]);
  const [savedBatches]=await conn.execute("SELECT detalle FROM transferencia_documentos WHERE transferencia_id=? AND tipo='UBICACION_LOTE'",[id]);
  const already=new Set(savedBatches.flatMap(row=>JSON.parse(row.detalle)).map(String));
  const pending=allLinked.filter(row=>!already.has(String(row.id)));
  if(!pending.length)throw problem('No hay expedientes pendientes de recepción',409);
  const chosen=req.body?.recordIds===undefined ? pending.map(row=>Number(row.id)) : onlyIds(req.body.recordIds);
  const selected=new Set(chosen.map(String));
  const linked=pending.filter(row=>selected.has(String(row.id)));
  if(linked.length!==chosen.length)throw problem('La selección incluye expedientes ya registrados o ajenos a la transferencia',409);
  const complete=state==='Recibida'&&linked.length===pending.length;
  let receivedCount=0;
  if(state==='Recibida'){
   const managed=await hasDocument(conn,id,'DICTAMEN_FAVORABLE');
   if(!await hasDocument(conn,id,'ENTREGA_FIRMADA')&&!await hasDocument(conn,id,'FORMATO_FIRMADO'))
    throw problem('Registra primero la entrega con la evidencia firmada y sellada por Administración.',409);
   let location;
   try{location=validateSharedReceptionLocation(req.body?.location,linked.map(row=>row.id));}
   catch(error){throw problem(error.message);}
   await requirePhysicalDestination(conn,configured,location);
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
     WHERE ti.transferencia_id=? AND e.id IN (${linked.map(()=>'?').join(',')}) AND e.etapa='CONCENTRACION'
       AND e.archivo_zona=? AND e.lugar_resguardo=? AND e.estante=? AND e.nivel=? AND e.seccion_fisica=?
       AND (e.posicion <=> ?)
       AND (e.caja_ubicacion <=> COALESCE(NULLIF(TRIM(e.numero_caja),''),?))
       AND (e.notas_ubicacion <=> ?)`,
     [id,...linked.map(row=>row.id),location.archiveZone,location.room,location.shelf,location.level,location.physicalSection,
      location.position,location.locationBox,location.locationNotes]);
   if(new Set(verified.map(row=>String(row.id))).size!==receivedCount)throw problem('No se pudo asignar la ubicación a todos los expedientes',409);
   // La marca por defecto se guarda con la recepción, sin reemplazar una clasificación previa.
   await conn.execute(`INSERT INTO expedientes_datos_concentracion (expediente_id,topografia_p)
     VALUES ${linked.map(()=>"(?, 'X')").join(',')}
     ON DUPLICATE KEY UPDATE topografia_p=CASE
       WHEN NULLIF(TRIM(topografia_m),'') IS NULL AND NULLIF(TRIM(topografia_n),'') IS NULL
         AND NULLIF(TRIM(topografia_p),'') IS NULL THEN 'X'
       ELSE topografia_p END`,linked.map(row=>row.id));
   for(let start=0;start<linked.length;start+=70)
    await saveDocument(conn,id,user,'UBICACION_LOTE',JSON.stringify(linked.slice(start,start+70).map(row=>String(row.id))));
  }
  if(complete||state==='Diferencias pendientes')await conn.execute('INSERT INTO recepciones(transferencia_id,fecha,responsable_id,estado,observaciones) VALUES (?,?,?,?,?)',
   [id,date+' 12:00:00',user.id,state==='Recibida'?'RECIBIDA':'DIFERENCIAS',note||null]);
  await saveDocument(conn,id,user,state==='Recibida'?'RECEPCION':'DIFERENCIAS',
   state==='Recibida'
    ? ['Fecha de recepción: '+date,'Expedientes cotejados: '+receivedCount,
       'Ubicación: '+[req.body.location.archiveZone,req.body.location.room,
        'Estante '+req.body.location.shelf,'Nivel '+req.body.location.level,'Sección '+req.body.location.physicalSection].join(' · '),
       'Evidencia: consultar formato firmado adjunto al folio cuando corresponda.',note].filter(Boolean).join('\n').slice(0,2000)
    : 'Fecha de cotejo: '+date+'\n'+note.slice(0,1900));
  await addHistory(conn,id,user,state==='Recibida'?'RECEPCION':'DIFERENCIA',state==='Recibida' ? `Ubicación registrada para ${receivedCount} expedientes. ${complete?'Recepción completa.':'Quedan '+(pending.length-receivedCount)+' pendientes.'} ${note}`.trim() : note);
  await audit(conn,user,id,'RECEPCION',{estado:state,expedientesUbicados:receivedCount,expedientes:linked.map(row=>String(row.id)),ubicacionesCapturadas:state==='Recibida'?1:0});
  await conn.commit();res.json({transfer:await readTransfer(pool,await rawTransfer(pool,id),user)});
 }catch(e){
  if(conn)await conn.rollback();
  if(e.code==='ER_SIGNAL_EXCEPTION'||e.sqlState==='45000')
   return res.status(409).json({error:'MySQL rechazó la recepción: '+(e.sqlMessage||e.message||'validación de la base de datos')});
  next(e);
 }finally{conn?.release();}
});
