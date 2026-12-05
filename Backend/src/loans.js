import { isLoanOfficeOpen, isLoanOverdue, isLoanWorkday, loanOfficeHours, loanOverdueBefore, loanTiming, loanGraceDays, loanGracePeriod } from './loan-timing.js';
import { todayInTepic } from './tepic-time.js';
import express from 'express';
import ExcelJS from 'exceljs';
import { randomUUID } from 'node:crypto';
import { pool } from './config/database.js';
import { requireAuth } from './auth.js';
import { parseLocation } from './concentration-policy.js';
import { lockPhysicalLayout, readPhysicalRooms, requirePhysicalDestination } from './physical-layout.js';
import { canManageLoans, parseLoanSelection, parseReturnItems, parseReturnIncidents, readReturnIncident, returnObservation, validDate } from './loan-policy.js';

export const loansRouter=express.Router();
loansRouter.use(requireAuth);
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const name=(v,max=200)=>typeof v==='string'?v.trim().slice(0,max):'';
const mysqlToday=async(conn)=>{
 const [[row]]=await conn.query("SELECT DATE_FORMAT(CURDATE(),'%Y-%m-%d') AS today");
 return row.today;
};
// Nayarit: la fecha del procedimiento y la del API usan el mismo día civil.
const loanConnection=async()=>{
 const conn=await pool.getConnection();
 try{
  const [[{timeZone}]]=await conn.query('SELECT @@session.time_zone AS timeZone');
  await conn.query("SET SESSION time_zone='-07:00'");
  return {conn,timeZone};
 }catch(error){
  conn.destroy();
  throw error;
 }
};
const releaseLoanConnection=async(conn,timeZone)=>{
 if(!conn)return;
 try{
  await conn.query('SET @@session.time_zone=?, @prestamo_autorizado=NULL',[timeZone]);
  conn.release();
 }catch(error){
  conn.destroy();
  console.error('No se pudo limpiar la sesión de préstamos de MySQL:',error.code||error.message);
 }
};
const shortDate=value=>value?String(value).slice(0,10):'';
const userNumber=value=>/^\d+$/.test(String(value??'')) && Number.isSafeInteger(Number(value)) && Number(value)>0
 ? Number(value) : null;
const personName=row=>[row.nombres,row.apellido_paterno,row.apellido_materno].filter(Boolean).join(' ');
const findActiveUser=async(id,areaCode)=>{
 const [rows]=await pool.execute(`SELECT u.id,u.nombres,u.apellido_paterno,u.apellido_materno,
   a.codigo AS areaCode FROM usuarios u JOIN areas a ON a.id=u.area_id
   WHERE u.id=? AND u.estado='ACTIVO' AND a.activo=1 LIMIT 1`,[id]);
 return rows[0] && (!areaCode || rows[0].areaCode===areaCode) ? rows[0] : null;
};
const isLoanStaff=async(id)=>{
 const [rows]=await pool.execute(`SELECT 1 AS valid FROM usuarios u JOIN areas a ON a.id=u.area_id
 WHERE u.id=? AND u.estado='ACTIVO' AND a.activo=1 AND
 (LOWER(a.nombre) LIKE '%concentraci%' OR EXISTS(
   SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id=ur.rol_id
   WHERE ur.usuario_id=u.id AND r.codigo IN ('PRESTAMOS','ADMIN')))
 LIMIT 1`,[id]);
 return rows.length>0;
};

const returnConditions = new Set(['GOOD', 'ISSUE']);
const conditionLabel = { GOOD: 'Buen estado', ISSUE: 'Con incidencias' };
const conditionFromNotes = (notes, prefix='Estado al recibir') => (
 notes?.startsWith(prefix+': Buen estado.') ? 'GOOD' :
 notes?.startsWith(prefix+': Con incidencias.') ? 'ISSUE' : ''
);

const reportAction='REPORTE_TARDANZA';
const reportReason='El préstamo no se devolvió en tiempo y forma.';

export async function readLoans(db, id) {
 const [rows]=await db.execute(`SELECT p.id,p.folio,p.modalidad,i.folio AS inventoryFolio,a.codigo AS areaCode,
  COALESCE(NULLIF(TRIM(p.solicitante_nombre),''),
    NULLIF(TRIM(CONCAT_WS(' ',us.nombres,us.apellido_paterno,us.apellido_materno)),'')) AS solicitante_nombre,
  p.solicitante_usuario_id,p.fecha_prestamo,p.fecha_prevista,p.cerrado_en,p.estado,p.observaciones,
  p.recibido_por_nombre,
  (SELECT COALESCE(JSON_UNQUOTE(JSON_EXTRACT(r.detalle,'$.reason')),'')
   FROM auditoria r WHERE r.entidad='prestamos' AND r.entidad_id=p.id AND r.accion='${reportAction}'
   ORDER BY r.id DESC LIMIT 1) AS overdueReportComment,
  (SELECT au.detalle FROM auditoria au WHERE au.entidad='prestamos' AND au.entidad_id=p.id AND au.accion='ENTREGA'
    ORDER BY au.id DESC LIMIT 1) AS deliveryAudit,
  CONCAT_WS(' ',ua.nombres,ua.apellido_paterno,ua.apellido_materno) AS autorizado_nombre,
  CONCAT_WS(' ',ue.nombres,ue.apellido_paterno,ue.apellido_materno) AS entregado_nombre
  FROM prestamos p JOIN areas a ON a.id=p.area_solicitante_id
  LEFT JOIN inventarios i ON i.id=p.inventario_id
  LEFT JOIN usuarios us ON us.id=p.solicitante_usuario_id
  JOIN usuarios ua ON ua.id=p.autorizado_por JOIN usuarios ue ON ue.id=p.entregado_por
  ${id===undefined?`WHERE p.estado='ACTIVO' OR p.id >= COALESCE(
   (SELECT recent.id FROM (SELECT id FROM prestamos ORDER BY id DESC LIMIT 2000) recent ORDER BY recent.id LIMIT 1),0)
  ORDER BY p.id DESC`:'WHERE p.id=?'}`,id===undefined?[]:[id]);
 if(!rows.length)return [];
 const ids=rows.map(row=>row.id);
 const placeholders=ids.map(()=>'?').join(',');
 const [items]=await db.execute(`SELECT pe.prestamo_id,pe.expediente_id,e.numero_expediente,e.titulo_asunto,e.codigo_clasificacion,
  sc.nombre AS sectionName,sr.nombre AS seriesName,
  i.folio AS sourceFolio,YEAR(e.apertura) AS recordYear,CAST(e.legajos AS CHAR) AS filesCount,CAST(e.folios AS CHAR) AS foliosCount,
  DATE_FORMAT(i.fecha_elaboracion,'%Y-%m-%d') AS preparedDate,d.tradicion AS tradition,
  NULLIF(CONCAT_WS(' ',NULLIF(creator.tratamiento,''),creator.nombres,creator.apellido_paterno,creator.apellido_materno),'') AS preparedBy,
  CONCAT_WS(' · ',NULLIF(e.archivo_zona,''),NULLIF(e.lugar_resguardo,''),CONCAT('Estante ',e.estante),
    CONCAT('Nivel ',e.nivel),CONCAT('Sección ',e.seccion_fisica)) AS physicalLocation,
  DATE_FORMAT(pe.devuelto_en,'%Y-%m-%d') AS returnedDate,
  pe.observaciones_devolucion,
  CONCAT_WS(' ',ud.nombres,ud.apellido_paterno,ud.apellido_materno) AS returnedBy
  FROM prestamo_expedientes pe
  JOIN expedientes e ON e.id=pe.expediente_id
  JOIN inventarios i ON i.id=e.inventario_id
  LEFT JOIN series_cadido sr ON sr.id=e.serie_id
  LEFT JOIN secciones_cadido sc ON sc.id=sr.seccion_id
  LEFT JOIN expedientes_datos_concentracion d ON d.expediente_id=e.id
  LEFT JOIN usuarios creator ON creator.id=e.creado_por
  LEFT JOIN usuarios ud ON ud.id=pe.recibido_devolucion_por
  WHERE pe.prestamo_id IN (${placeholders}) ORDER BY pe.prestamo_id,pe.expediente_id`,ids);
 const [movements]=await db.execute(`SELECT ph.prestamo_id,ph.id,ph.expediente_id,ph.accion,ph.detalle,
  DATE_FORMAT(ph.fecha,'%Y-%m-%d') AS moveDate,
  CONCAT_WS(' ',u.nombres,u.apellido_paterno,u.apellido_materno) AS actor
  FROM prestamo_historial ph JOIN usuarios u ON u.id=ph.actor_id
  WHERE ph.prestamo_id IN (${placeholders}) ORDER BY ph.prestamo_id,ph.id`,ids);
 const byLoan=entries=>{
  const groups=new Map();
  for(const entry of entries){
   const key=String(entry.prestamo_id);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(entry);
  }
  return groups;
 };
 const itemGroups=byLoan(items),movementGroups=byLoan(movements);
 return rows.map(row=>{
  let detail=row.deliveryAudit;
  if(typeof detail==='string'){
   try{detail=JSON.parse(detail);}catch{detail=null;}
  }
  return formatLoan(row,itemGroups.get(String(row.id))??[],movementGroups.get(String(row.id))??[],detail?.sourceLocations??{});
 });
}

async function oneLoan(id,db=pool){
 const [loan]=await readLoans(db,id);
 return loan??null;
}

const loanStatus=state=>state==='DEVUELTO'?'Devuelto':'Activo';

function formatLoan(p,items,movements,sourceLocations){
 const deliveryConditions=new Map(movements.filter(m=>m.accion==='ENTREGA').map(m=>[
  String(m.expediente_id),conditionFromNotes(m.detalle,'Estado al entregar')
 ]));
 const remaining=items.filter(x=>!x.returnedDate);
 const latestReturn=[...items].filter(x=>x.returnedDate).sort((a,b)=>b.returnedDate.localeCompare(a.returnedDate))[0];
 return {
  id:'LOAN-'+p.id,folio:p.folio,recordId:'REG-'+items[0]?.expediente_id,
  recordIds:remaining.map(x=>'REG-'+x.expediente_id),
  inventoryFolio:p.inventoryFolio||'',
  items:items.map(x=>({
   id:'REG-'+x.expediente_id,number:x.numero_expediente,title:x.titulo_asunto,
   classification:x.codigo_clasificacion||'',inventoryFolio:x.sourceFolio,
   sectionName:x.sectionName,seriesName:x.seriesName,
   recordYear:x.codigo_clasificacion?.match(/\.(\d{4})$/)?.[1]||(x.recordYear?String(x.recordYear):''),filesCount:x.filesCount,foliosCount:x.foliosCount,location:x.physicalLocation,sourceLocation:sourceLocations['REG-'+x.expediente_id]??null,
   preparedDate:x.preparedDate,preparedBy:x.preparedBy,tradition:x.tradition,
   returnedDate:x.returnedDate||'',
   deliveryCondition:deliveryConditions.get(String(x.expediente_id))||'',
   returnIncident:x.returnedDate?readReturnIncident(x.observaciones_devolucion):null,
   condition:x.returnedDate?conditionFromNotes(x.observaciones_devolucion):''
  })),
  deliveredRecordIds:items.map(x=>'REG-'+x.expediente_id),
  mode:p.modalidad==='INVENTARIO_COMPLETO'?'Inventario completo':'Expediente individual',
  requestingAreaId:p.areaCode,requesterName:p.solicitante_nombre,
  requesterUserId:p.solicitante_usuario_id?String(p.solicitante_usuario_id):'',
  loanDate:shortDate(p.fecha_prestamo),expectedReturnDate:shortDate(p.fecha_prevista),
  authorizedBy:p.autorizado_nombre,deliveredBy:p.entregado_nombre,
  receivedBy:p.recibido_por_nombre,observations:p.observaciones||'',
  status:loanStatus(p.estado),
  overdueReportComment:p.overdueReportComment==null?null:(p.overdueReportComment||reportReason),
  actualReturnDate:shortDate(p.cerrado_en),
  returnReceivedBy:latestReturn?.returnedBy||'',
  returnObservations:latestReturn?.observaciones_devolucion||'',
  history:movements.map(m=>({
   id:'MOV-'+m.id,type:m.accion==='DEVOLUCION'?'Devolución':'Entrega',
   date:m.moveDate,responsible:m.actor,
   recordId:m.expediente_id==null?null:'REG-'+m.expediente_id,
   detail:m.detalle||(m.accion==='DEVOLUCION'?'Expediente devuelto':'Préstamo entregado')
  })),
 };
}
const guard=user=>{if(!canManageLoans(user))throw fail(
 user.mustChangePassword?'Debes cambiar tu contraseña':'Permiso de préstamos requerido',403);};

export async function readOverdueLoanReports(requesterId=null,db=pool){
 const [rows]=await db.execute(`SELECT CAST(r.id AS CHAR) AS id,CAST(p.id AS CHAR) AS loanId,p.folio AS loanFolio,
  CAST(p.solicitante_usuario_id AS CHAR) AS requesterId,p.solicitante_nombre AS requesterName,
  a.codigo AS areaId,p.estado AS loanStatus,DATE_FORMAT(p.fecha_prevista,'%Y-%m-%d') AS dueDate,
  DATE_FORMAT(p.fecha_prestamo,'%Y-%m-%d') AS loanDate,
  r.detalle AS reportData
  FROM auditoria r JOIN prestamos p ON p.id=r.entidad_id
  JOIN areas a ON a.id=p.area_solicitante_id
  WHERE r.entidad='prestamos' AND r.accion=?${requesterId===null?'':' AND p.solicitante_usuario_id=?'}
  ORDER BY r.id DESC`,requesterId===null?[reportAction]:[reportAction,requesterId]);
 const pendingByLoan=new Map();
 if(requesterId!==null && rows.some(row=>row.loanStatus==='ACTIVO')){
  const [pending]=await db.execute(`SELECT CAST(p.id AS CHAR) AS loanId,e.titulo_asunto AS title,
   CAST(e.numero_expediente AS CHAR) AS number
   FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
   JOIN expedientes e ON e.id=pe.expediente_id
   WHERE p.solicitante_usuario_id=? AND p.estado='ACTIVO' AND pe.devuelto_en IS NULL
    AND EXISTS (SELECT 1 FROM auditoria r WHERE r.entidad='prestamos' AND r.accion=? AND r.entidad_id=p.id)
   ORDER BY p.id,pe.expediente_id`,[requesterId,reportAction]);
  for(const {loanId,title,number} of pending){
   if(!pendingByLoan.has(loanId))pendingByLoan.set(loanId,[]);
   pendingByLoan.get(loanId).push({title,number});
  }
 }
 return rows.map(({reportData,loanId,...row})=>{
  const data=typeof reportData==='string'?JSON.parse(reportData):reportData;
  return {...row,number:'RPT-'+row.id,date:data.date,reason:data.reason||reportReason,
   ...(requesterId===null?{items:data.items??[]}:{pendingItems:pendingByLoan.get(loanId)??[]}),
  };
 });
}
loansRouter.get('/reportes',async(req,res,next)=>{
 try{
  guard(req.auth.user);
  res.set('Cache-Control','private, no-store');
  res.json({reports:await readOverdueLoanReports()});
 }catch(e){next(e);}
});
loansRouter.post('/:id/reportes',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;guard(user);
  if(!/^LOAN-[1-9]\d*$/.test(req.params.id))throw fail('Préstamo inválido');
  const id=req.params.id.slice(5);
  const reason=typeof req.body?.reason==='string'?req.body.reason.trim():'';
  if(!reason||reason.length>2000)throw fail('Redacta la incidencia en un máximo de 2,000 caracteres');
  conn=await pool.getConnection();
  await conn.beginTransaction();
  const today=todayInTepic();
  const [[loan]]=await conn.execute(`SELECT folio,estado,solicitante_usuario_id,
   fecha_prevista < ? AS overdue FROM prestamos WHERE id=? FOR UPDATE`,[loanOverdueBefore(),id]);
  if(!loan)throw fail('Préstamo no encontrado',404);
  if(loan.estado!=='ACTIVO'||!loan.overdue)throw fail('Solo se pueden reportar préstamos vencidos que siguen activos',409);
  if(!loan.solicitante_usuario_id)throw fail('Este préstamo no tiene una cuenta solicitante vinculada para recibir la notificación',409);
  const [[existing]]=await conn.execute(`SELECT id FROM auditoria WHERE entidad='prestamos'
   AND entidad_id=? AND accion=? LIMIT 1`,[id,reportAction]);
  if(existing)throw fail('Ya se emitió el reporte RPT-'+existing.id+' para este préstamo.',409);
  const snapshot=await oneLoan(id,conn);
  const items=snapshot.items.filter(item=>!item.returnedDate);
  const [{insertId}]=await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
   [user.id,'prestamos',id,reportAction,JSON.stringify({folio:loan.folio,date:today,reason,items})]);
  await conn.commit();
  res.status(201).json({number:'RPT-'+insertId});
 }catch(e){
  if(conn)await conn.rollback();
  next(e);
 }finally{conn?.release();}
});

loansRouter.get('/ubicaciones-devolucion',async(req,res,next)=>{
 try{
  guard(req.auth.user);
  res.set('Cache-Control','private, no-store').json({rooms:await readPhysicalRooms()});
 }catch(error){next(error);}
});
loansRouter.post('/concentrado.xlsx',async(req,res,next)=>{
 try{
  guard(req.auth.user);
  const rows=req.body?.rows;
  if(!Array.isArray(rows)||!rows.length||rows.length>2000||rows.some(row=>
    typeof row?.loanId!=='string'||!/^LOAN-[1-9]\d*$/.test(row.loanId)||
    !Array.isArray(row.recordIds)||!row.recordIds.length||row.recordIds.length>1000||
    row.recordIds.some(id=>typeof id!=='string'||!/^REG-[1-9]\d*$/.test(id))))
   throw fail('Selecciona préstamos para el concentrado');
  const selected=new Map(rows.map(row=>[row.loanId,new Set(row.recordIds)]));
  const requestedState=req.body?.status??'Todos';
  if(!['Todos','Activos','Próximos a vencer','Vencidos','Ocultos no entregados','Devueltos'].includes(requestedState))
   throw fail('Estado inválido');
  const today=todayInTepic();
  const loans=(await readLoans(pool)).filter(loan=>selected.has(loan.id));
  const [areas]=await pool.query('SELECT codigo,nombre FROM areas');
  const names=new Map(areas.map(area=>[area.codigo,area.nombre]));
  const workbook=new ExcelJS.Workbook();
  workbook.creator='SEMARNAT Nayarit';
  const sheet=workbook.addWorksheet('Concentrado',{
   views:[{state:'frozen',xSplit:2,ySplit:5,showGridLines:false}],
   pageSetup:{orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:5'},
  });
  sheet.columns=[23,32,28,25,17,43,36,17,17,17,22,22,22].map(width=>({width}));
  const fill=(argb)=>({type:'pattern',pattern:'solid',fgColor:{argb}});
  function heading(range,value,background,foreground,size){
   sheet.mergeCells(range);
   const cell=sheet.getCell(range.split(':')[0]);
   cell.value=value;
   cell.fill=fill(background);
   cell.font={bold:true,size,color:{argb:foreground}};
   cell.alignment={vertical:'middle',indent:1};
  }
  heading('A1:M1','SEMARNAT NAYARIT  /  ARCHIVO DE CONCENTRACIÓN','FF173F35','FFFFFFFF',12);
  heading('A2:M2','Concentrado de préstamos y devoluciones','FF24594B','FFFFFFFF',18);
  heading('A3:M3','Corte: '+today.split('-').reverse().join('/')+'  ·  Estado: '+requestedState,'FFE9F1EB','FF25473D',11);
  heading('A4:C4','PRÉSTAMO Y SOLICITANTE','FF315B50','FFFFFFFF',10);
  heading('D4:G4','EXPEDIENTE Y RESGUARDO','FF315B50','FFFFFFFF',10);
  heading('H4:J4','FECHAS DE CONTROL','FF315B50','FFFFFFFF',10);
  heading('K4:M4','ESTADO Y CONDICIÓN FÍSICA','FF315B50','FFFFFFFF',10);
  [21,34,24,21,28].forEach((height,index)=>{sheet.getRow(index+1).height=height;});
  sheet.getRow(5).values=['Folio de préstamo','Nombre del solicitante','Área solicitante','Inventario de origen','Núm. de expediente','Nombre del expediente','Ubicación al prestar','Fecha de préstamo','Vencimiento','Devolución','Estado del expediente','Estado al entregar','Estado al recibir'];
  sheet.getRow(5).eachCell(cell=>{
   cell.fill=fill('FFE0ECE5');
   cell.font={bold:true,color:{argb:'FF194F44'}};
   cell.alignment={vertical:'middle',wrapText:true};
  });
  const statusPalette={
   Vencido:['FFF8E4E9','FF812240'],
   'No entregado':['FFF8E4E9','FF812240'],
   'Próximo a vencer':['FFFFF0CD','FF6A4C12'],
   Activo:['FFE0EEE6','FF184E3B'],
   Devuelto:['FFE6EDF3','FF304D64'],
  };
  const asDate=value=>value ? new Date(value+'T00:00:00Z') : null;
  const now=new Date();
  for(const loan of loans){
   const {overdue,upcoming}=loanTiming(loan.loanDate,loan.expectedReturnDate,now);
   const {expired}=loanGracePeriod(loan.expectedReturnDate,now);
   for(const item of loan.items){
    if(!selected.get(loan.id).has(item.id))continue;
    const returned=Boolean(item.returnedDate);
    if(requestedState==='Devueltos'?!returned:requestedState!=='Todos'&&returned)continue;
    if(requestedState==='Vencidos'&&(!overdue||expired)||requestedState==='Ocultos no entregados'&&!expired||
       requestedState==='Activos'&&overdue||
       requestedState==='Próximos a vencer'&&!upcoming)continue;
    const state=returned?'Devuelto':expired?'No entregado':overdue?'Vencido':upcoming?'Próximo a vencer':'Activo';
    const requester=loan.requesterName?.trim()||'Sin solicitante registrado';
    const row=sheet.addRow([loan.folio,requester,names.get(loan.requestingAreaId)??loan.requestingAreaId,
     item.inventoryFolio,item.number,item.title,item.sourceLocation||item.location,
     asDate(loan.loanDate),asDate(loan.expectedReturnDate),asDate(item.returnedDate),state,
     conditionLabel[item.deliveryCondition]??'Sin registro',conditionLabel[item.condition]??'Sin registro']);
    row.alignment={vertical:'middle',wrapText:true};
    row.height=Math.max(24,14*Math.max(
     Math.ceil(requester.length/29),Math.ceil((item.title??'').length/39),
     Math.ceil((item.sourceLocation||item.location||'').length/33),
    )+8);
    row.eachCell({includeEmpty:true},cell=>{
     cell.fill=fill(row.number%2===0?'FFF1F6F2':'FFFFFFFF');
     cell.border={bottom:{style:'hair',color:{argb:'FFD4E2D9'}}};
    });
    row.getCell(2).font={bold:true,color:{argb:'FF173F35'}};
    for(const column of [8,9,10]){
     row.getCell(column).numFmt='dd/mm/yyyy';
     row.getCell(column).alignment={horizontal:'center',vertical:'middle'};
    }
    const [background,foreground]=statusPalette[state];
    const badge=row.getCell(11);
    badge.fill=fill(background);
    badge.font={bold:true,color:{argb:foreground}};
   }
  }
  sheet.autoFilter=`A5:M${sheet.rowCount}`;

  const output=await workbook.xlsx.writeBuffer();
  res.set('Cache-Control','private, no-store');
  res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.attachment('Concentrado-prestamos-'+today+'.xlsx').send(Buffer.from(output));
 }catch(error){next(error);}
});
loansRouter.get('/',async(req,res,next)=>{
 try{
  guard(req.auth.user);
  res.json({loans:await readLoans(pool)});
 }catch(e){next(e);}
});
loansRouter.get('/resumen',async(req,res,next)=>{
 try{
  guard(req.auth.user);
  const [rows]=await pool.execute(`SELECT id,folio,estado,DATE_FORMAT(fecha_prevista,'%Y-%m-%d') AS expectedReturnDate
   FROM prestamos ORDER BY id DESC LIMIT 2000`);
  res.set('Cache-Control','private, no-store');
  res.json({loans:rows.map(row=>({
   id:'LOAN-'+row.id,folio:row.folio,status:loanStatus(row.estado),expectedReturnDate:row.expectedReturnDate||''
  }))});
 }catch(e){next(e);}
});
// Se evalúa en la sesión de Tepic, igual que el registro de las devoluciones.
// Una devolución posterior queda registrada por separado y conserva el antecedente.
const nonReturnDeadline = `TIMESTAMP(DATE_ADD(p.fecha_prevista,INTERVAL ${loanGraceDays} DAY),'${loanOfficeHours.closes}:00')`;
const nonReturnIncident = `COALESCE(pe.devuelto_en,NOW())>=${nonReturnDeadline}`;

// Hoy y los 364 días civiles previos, según la fecha local de devolución.
function requesterHistoryWindow() {
 const today=todayInTepic();
 const start=new Date(today+'T00:00:00Z');
 start.setUTCDate(start.getUTCDate()-364);
 return {today, start:start.toISOString().slice(0,10)};
}

loansRouter.get('/historial-solicitantes',async(req,res,next)=>{
 try {
  guard(req.auth.user);
  const [rows]=await pool.execute(`SELECT DISTINCT CAST(u.id AS CHAR) AS id,
   CONCAT_WS(' ',u.nombres,u.apellido_paterno,u.apellido_materno) AS name,
   a.codigo AS areaId,a.nombre AS areaName
   FROM prestamos p JOIN usuarios u ON u.id=p.solicitante_usuario_id
   JOIN areas a ON a.id=COALESCE(u.area_id,p.area_solicitante_id)
   ORDER BY areaName,name,id`);
  res.set('Cache-Control','private, no-store').json({requesters:rows});
 }catch(error){next(error);}
});

loansRouter.get('/historial-solicitantes/:id',async(req,res,next)=>{
 let session;
 try {
  guard(req.auth.user);
  const id=userNumber(req.params.id);
  if(!id)throw fail('Solicitante inválido');
  const {today,start}=requesterHistoryWindow();
  const recent=req.query.period==='recent';
  session=await loanConnection();
  const [rows]=await session.conn.execute(`SELECT p.folio,
   CAST(pe.expediente_id AS CHAR) AS recordId,e.numero_expediente AS recordNumber,e.titulo_asunto AS title,
   DATE_FORMAT(p.fecha_prestamo,'%Y-%m-%d') AS loanDate,
   DATE_FORMAT(pe.devuelto_en,'%Y-%m-%d') AS returnedDate,pe.observaciones_devolucion AS notes,
   IF(${nonReturnIncident},DATE_FORMAT(${nonReturnDeadline},'%Y-%m-%d'),NULL) AS nonReturnDate
   FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
   JOIN expedientes e ON e.id=pe.expediente_id
   WHERE p.solicitante_usuario_id=?
   ${recent?`AND ((${nonReturnIncident} AND (pe.devuelto_en IS NULL OR DATE(${nonReturnDeadline}) BETWEEN ? AND ?))
          OR COALESCE(DATE(pe.devuelto_en),p.fecha_prestamo) BETWEEN ? AND ?)`:''}
   ORDER BY COALESCE(DATE(pe.devuelto_en),nonReturnDate,p.fecha_prestamo) DESC,p.id DESC,pe.expediente_id`,
   recent?[id,start,today,start,today]:[id]);
  res.set('Cache-Control','private, no-store').json({start,today,entries:rows.map(({notes,...row})=>({
   ...row,condition:row.returnedDate?conditionFromNotes(notes):'',
   incident:row.returnedDate?readReturnIncident(notes):null,
  }))});
 }catch(error){next(error);}
 finally{if(session)await releaseLoanConnection(session.conn,session.timeZone);}
});

loansRouter.get('/usuarios-elegibles',async(req,res,next)=>{
 let session;
 try{
  guard(req.auth.user);
  const {today,start}=requesterHistoryWindow();
  session=await loanConnection();
  const [rows]=await session.conn.execute(`SELECT u.id, CONCAT_WS(' ',u.nombres,u.apellido_paterno,u.apellido_materno) AS name,
  a.codigo AS areaId,
  (SELECT COUNT(*) FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
    WHERE p.solicitante_usuario_id=u.id AND pe.devuelto_en>=? AND pe.devuelto_en<DATE_ADD(?,INTERVAL 1 DAY)
      AND pe.observaciones_devolucion LIKE 'Estado al recibir: Con incidencias.%') AS returnIncidentCount,
  (SELECT COUNT(*) FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
    WHERE p.solicitante_usuario_id=u.id AND ${nonReturnIncident}
      AND (pe.devuelto_en IS NULL OR DATE(${nonReturnDeadline}) BETWEEN ? AND ?)) AS nonReturnCount,
  (SELECT COUNT(*) FROM prestamos p
    WHERE p.solicitante_usuario_id=u.id AND p.estado='ACTIVO' AND p.fecha_prevista<?) AS overdueCount,
  (SELECT COUNT(DISTINCT p.id) FROM prestamos p JOIN prestamo_expedientes pe ON pe.prestamo_id=p.id
    WHERE p.solicitante_usuario_id=u.id AND DATE(pe.devuelto_en)>p.fecha_prevista) AS lateReturnCount,
  (SELECT COUNT(*) FROM prestamos p JOIN auditoria au ON au.entidad_id=p.id
    WHERE p.solicitante_usuario_id=u.id AND au.entidad='prestamos' AND au.accion=?) AS overdueReportCount,
  (LOWER(a.nombre) LIKE '%concentraci%' OR EXISTS(
   SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id=ur.rol_id
   WHERE ur.usuario_id=u.id AND r.codigo IN ('PRESTAMOS','ADMIN'))) AS canDeliver
  FROM usuarios u JOIN areas a ON a.id=u.area_id
  WHERE u.estado='ACTIVO' AND a.activo=1 ORDER BY a.nombre,u.nombres,u.apellido_paterno`,[start,today,start,today,loanOverdueBefore(),reportAction]);
  res.set('Cache-Control','private, no-store');
  res.json({users:rows.map(row=>({
   id:String(row.id),name:row.name,areaId:row.areaId,canDeliver:Boolean(row.canDeliver),returnIncidentCount:Number(row.returnIncidentCount),
   nonReturnCount:Number(row.nonReturnCount),overdueCount:Number(row.overdueCount),lateReturnCount:Number(row.lateReturnCount),overdueReportCount:Number(row.overdueReportCount)
  }))});
 }catch(e){next(e);}
 finally{if(session)await releaseLoanConnection(session.conn,session.timeZone);}
});
loansRouter.post('/',async(req,res,next)=>{
 let conn;
 let timeZone;
 let committedFolio;
 try{
  const user=req.auth.user;guard(user);
  // Verificar que la base pueda guardar la cuenta solicitante.
  const [migration]=await pool.execute(`SELECT 1 AS ready FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='prestamos'
      AND COLUMN_NAME='solicitante_usuario_id'`);
  if(!migration.length)throw fail('Ejecuta Backend/sql/010_prestamos_usuarios.sql antes de registrar préstamos',409);
  let selected;
  try{selected=parseLoanSelection(req.body);}catch(e){throw fail(e.message);}
  const {mode,ids}=selected;
  const data=req.body||{};
  const recipient=name(data.receivedBy),notes=name(data.observations,2000);
  if(!recipient)throw fail('Nombre de la persona que recibe obligatorio');
  if(typeof data.requestingAreaId!=='string'||!data.requestingAreaId.trim())throw fail('Área solicitante obligatoria');
  const [areas]=await pool.execute('SELECT id FROM areas WHERE codigo=? AND activo=1',[data.requestingAreaId]);
  if(!areas.length)throw fail('Área solicitante no encontrada');
  const requesterId=userNumber(data.requesterUserId);
  const delivererId=userNumber(data.delivererUserId);
  if(!requesterId||!delivererId)throw fail('Selecciona usuarios válidos para solicitante y entrega');
  const requester=await findActiveUser(requesterId,data.requestingAreaId);
  if(!requester)throw fail('El solicitante no está activo o no pertenece al área seleccionada',400);
  const deliverer=await findActiveUser(delivererId);
  if(!deliverer || !await isLoanStaff(delivererId))
   throw fail('La persona que entrega debe ser personal autorizado del archivo de concentración',400);
  const placeholders=ids.map(()=>'?').join(',');
  ({conn,timeZone}=await loanConnection());
  const currentDate=await mysqlToday(conn);
  if(!validDate(data.expectedReturnDate)||data.expectedReturnDate<currentDate)
   throw fail('La devolución prevista debe ser el '+currentDate+' o posterior');
  if(!isLoanWorkday(data.expectedReturnDate))
   throw fail('Selecciona una fecha de devolución de lunes a viernes');
  if(isLoanOverdue(data.expectedReturnDate))
   throw fail('El horario de devolución de hoy ya terminó. Selecciona una fecha posterior');
  await conn.beginTransaction();
  const [found]=await conn.query(`SELECT e.id,e.inventario_id,e.etapa,e.disponibilidad,
   e.archivo_zona,e.lugar_resguardo,e.estante,e.nivel,e.seccion_fisica
   FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
   WHERE e.id IN (${placeholders}) AND e.deleted_at IS NULL AND i.deleted_at IS NULL
   ORDER BY e.id FOR UPDATE`,ids);
  if(found.length!==ids.length)throw fail('Uno o más expedientes no existen',404);
  if(found.some(e=>e.etapa!=='CONCENTRACION'||e.disponibilidad!=='EN_ARCHIVO'))
   throw fail('Todos los expedientes deben estar disponibles en Concentración',409);
  const [placed]=await conn.query(`SELECT e.id,e.numero_expediente,d.acceso,d.tradicion,
   (SELECT r.estado FROM recepciones r
     JOIN transferencia_expedientes_v ti ON ti.transferencia_id=r.transferencia_id
     WHERE ti.expediente_id=e.id ORDER BY r.id DESC LIMIT 1) AS recepcion_estado
   FROM expedientes e LEFT JOIN expedientes_datos_concentracion d ON d.expediente_id=e.id
   WHERE e.id IN (${placeholders})`,ids);
  const concentrationById=new Map(placed.map(row=>[String(row.id),row]));
  for(const row of found){
   const data=concentrationById.get(String(row.id));
   if(data.recepcion_estado!=='RECIBIDA')
    throw fail('Confirma la recepción física del expediente '+data.numero_expediente,409);
   try{
    parseLocation({archiveZone:row.archivo_zona,room:row.lugar_resguardo,
     shelf:row.estante,level:row.nivel,physicalSection:row.seccion_fisica});
   }catch{
    throw fail('Completa la ubicación física del expediente '+data.numero_expediente,409);
   }
   if(!['P','C','R'].includes(data.acceso)||!['ORIGINAL','COPIA','AMBAS'].includes(data.tradicion))
    throw fail('Completa las condiciones de acceso y la tradición documental del expediente '+data.numero_expediente,409);
  }
  const folio='PRE-'+currentDate.slice(0,4)+'-'+randomUUID().slice(0,14).toUpperCase();
  const [{insertId:id}]=await conn.execute(`INSERT INTO prestamos
    (folio,modalidad,inventario_id,area_solicitante_id,solicitante_nombre,solicitante_usuario_id,
     fecha_prestamo,fecha_prevista,autorizado_por,entregado_por,recibido_por_nombre,observaciones,estado)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'ACTIVO')`,
    [folio,mode,found[0].inventario_id,areas[0].id,personName(requester),requesterId,
     currentDate,data.expectedReturnDate,user.id,delivererId,recipient,notes||null]);
  await conn.query('INSERT INTO prestamo_expedientes (prestamo_id,expediente_id) VALUES ?',
   [ids.map(expId=>[id,expId])]);
  // bu_expedientes permite el cambio solo en la sesión que registra el préstamo.
  await conn.query('SET @prestamo_autorizado=1');
  try{
   const [{affectedRows}]=await conn.query(`UPDATE expedientes SET disponibilidad='PRESTADO'
    WHERE disponibilidad='EN_ARCHIVO' AND id IN (${placeholders})`,ids);
   if(affectedRows!==ids.length)throw fail('Cambió la disponibilidad de uno o más expedientes',409);
  }finally{
   await conn.query('SET @prestamo_autorizado=NULL');
  }
  await conn.query('INSERT INTO prestamo_historial (prestamo_id,expediente_id,actor_id,accion,detalle) VALUES ?',
   [ids.map(expId=>[id,expId,user.id,'ENTREGA','Estado al entregar: '+conditionLabel.GOOD+'.'])]);
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
    [user.id,'prestamos',id,'ENTREGA',JSON.stringify({folio,mode,count:ids.length,requesterUserId:String(requesterId),
     delivererUserId:String(delivererId),conditions:Object.fromEntries(ids.map(expId=>['REG-'+expId,'GOOD'])),
     sourceLocations:Object.fromEntries(found.map(row=>['REG-'+row.id,
      [row.archivo_zona,row.lugar_resguardo,'Estante '+row.estante,'Nivel '+row.nivel,'Sección '+row.seccion_fisica].join(' · ')]))})]);
  await conn.commit();
  committedFolio=folio;
  res.status(201).json({loan:await oneLoan(id,conn)});
 }catch(e){
  if(conn)await conn.rollback();
  if(committedFolio){
   console.error('Préstamo guardado con error posterior:',e.code||e.message);
   return res.status(500).json({error:'El préstamo '+committedFolio+' se guardó. Recarga la bandeja para verificarlo antes de volver a intentar.'});
  }
  if(e.sqlState==='45000'||e.code==='ER_DUP_ENTRY'||e.code==='ER_SIGNAL_EXCEPTION')
   return res.status(409).json({error:'MySQL rechazó el registro del préstamo. Motivo: '+e.message});
  next(e);
 }finally{await releaseLoanConnection(conn,timeZone);}
});

loansRouter.post('/:id/returns',async(req,res,next)=>{
 let conn;
 let timeZone;
 const completed=[];
 try{
  const user=req.auth.user;guard(user);
  const idText=String(req.params.id);
  if(!/^LOAN-[1-9]\d*$/.test(idText))throw fail('Préstamo inválido');
  const id=Number(idText.slice(5));
  if(!Number.isSafeInteger(id))throw fail('ID de préstamo inválido');
  let ids;
  try{ids=parseReturnItems(req.body?.recordIds);}catch(e){throw fail(e.message);}
  const receiver=name(req.body?.receivedBy),notes=name(req.body?.notes,2000);
  if(!receiver)throw fail('Indica quién recibe físicamente la devolución');
  const conditions=req.body?.conditions;
  if(ids.some(expId=>!returnConditions.has(conditions?.['REG-'+expId])))
   throw fail('Indica el estado de cada expediente recibido');

  let incidents;
  try{incidents=parseReturnIncidents(ids,conditions,req.body?.incidents);}catch(error){throw fail(error.message);}

  const provided=req.body?.locations??{};
  if(typeof provided!=='object'||Array.isArray(provided))throw fail('Ubicaciones inválidas');
  const targets=new Map();
  for(const [recordId,address] of Object.entries(provided)){
   const expId=ids.find(value=>'REG-'+value===recordId);
   if(!expId)throw fail('Solo se puede reubicar un expediente recibido en esta devolución');
   try{targets.set(expId,parseLocation(address));}catch(error){throw fail(error.message);}
  }

  ({conn,timeZone}=await loanConnection());
  if(!isLoanOfficeOpen())
   throw fail('Las devoluciones se reciben de lunes a viernes, de '+loanOfficeHours.opens+' a '+loanOfficeHours.closes+' (hora de Nayarit)',409);
  const date=await mysqlToday(conn);
  const [[loan]]=await conn.execute(`SELECT estado,DATE_FORMAT(fecha_prestamo,'%Y-%m-%d') AS loanDate
   FROM prestamos WHERE id=?`,[id]);
  if(!loan)throw fail('Préstamo no encontrado',404);
  if(loan.estado!=='ACTIVO')throw fail('El préstamo ya está cerrado',409);
  if(date<loan.loanDate)throw fail('La devolución no puede anteceder al préstamo');
  const [pending]=await conn.execute('SELECT expediente_id FROM prestamo_expedientes WHERE prestamo_id=? AND devuelto_en IS NULL',[id]);
  const wanted=new Set(pending.map(row=>Number(row.expediente_id)));
  if(ids.some(expId=>!wanted.has(expId)))throw fail('Uno o más expedientes ya fueron devueltos o no pertenecen al préstamo',409);

  if(targets.size){
   await conn.beginTransaction();
   const configured=await lockPhysicalLayout(conn);
   for(const target of targets.values())await requirePhysicalDestination(conn,configured,target);
   await conn.commit();
  }
  for(const expId of ids){
   const recordId='REG-'+expId;
   const condition=conditions[recordId];
   const prefix='Estado al recibir: '+conditionLabel[condition]+'. Recibido físicamente por: '+receiver;
   const incident=incidents.get(recordId);
   const observation=returnObservation(prefix,notes,incident);
   // El procedimiento valida el pendiente y cambia la disponibilidad con el permiso del trigger.
   await conn.query('CALL sp_devolver_expediente(?,?,?)',[id,expId,user.id]);
   completed.push(recordId);
   await conn.beginTransaction();
   await conn.execute('UPDATE prestamo_expedientes SET observaciones_devolucion=? WHERE prestamo_id=? AND expediente_id=?',
    [observation,id,expId]);
   await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
    [user.id,'prestamos',id,'DEVOLUCION',JSON.stringify({recordIds:[recordId],receivedBy:receiver,conditions:{[recordId]:condition},...(incident?{incidents:{[recordId]:incident}}:{})})]);
   await conn.commit();
   const destination=targets.get(expId);
   if(destination){
    await conn.beginTransaction();
    await requirePhysicalDestination(conn,await lockPhysicalLayout(conn),destination);
    const [{affectedRows}]=await conn.execute(`UPDATE expedientes SET archivo_zona=?,lugar_resguardo=?,estante=?,nivel=?,seccion_fisica=?
      WHERE id=? AND etapa='CONCENTRACION' AND disponibilidad='EN_ARCHIVO'`,
      [destination.archiveZone,destination.room,destination.shelf,destination.level,destination.physicalSection,expId]);
    if(!affectedRows){
     const [[current]]=await conn.execute("SELECT disponibilidad FROM expedientes WHERE id=? FOR UPDATE",[expId]);
     if(current?.disponibilidad!=='EN_ARCHIVO')throw fail('La disponibilidad del expediente cambió durante la reubicación',409);
    }
    await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
     [user.id,'expedientes',expId,'ACTUALIZAR_UBICACION',JSON.stringify({prestamoId:id,...destination})]);
    await conn.commit();
   }
  }
  res.json({loan:await oneLoan(id,conn)});
 }catch(e){
  if(conn)await conn.rollback();
  if(completed.length){
   console.error('Devolución aplicada con error posterior:',e.code||e.message);
   const reason=e.sqlState==='45000'||e.code==='ER_SIGNAL_EXCEPTION'?' Motivo: '+e.message:'';
   return res.status(409).json({error:'Se registró la devolución de '+completed.length+
    ' de '+(req.body?.recordIds?.length??completed.length)+' expedientes. Revisa el préstamo actualizado antes de continuar.'+reason});
  }
  if(e.sqlState==='45000'||e.code==='ER_SIGNAL_EXCEPTION')
   return res.status(409).json({error:'MySQL no pudo registrar la devolución. Motivo: '+e.message});
  next(e);
 }finally{await releaseLoanConnection(conn,timeZone);}
});
