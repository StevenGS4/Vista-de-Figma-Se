import { concentrationVisibility, restrictLoanedConcentrationRecord } from './concentration-policy.js';
import { readTramiteDefaults } from './tramite-defaults.js';
import { parseDocumentaryValues } from './cadido-workbook.js';
import { dateInTepic, todayInTepic } from './tepic-time.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { pool } from './config/database.js';
import { requireAuth } from './auth.js';
import { inventoryScope,hasInventoryAccess,hasCommonHeader,validSupport } from './inventory-policy.js';
import { roleNames } from './auth-policy.js';
import { activeTransferExists, resequenceRows, resequenceArchive } from './tramite-resequence.js';
import { allocateNumbers, codeFor, parseArchiveNumber } from './archive-numbering.js';

const cadido2023 = JSON.parse(readFileSync(new URL('../data/cadido_valoracion_2023.json', import.meta.url), 'utf8'));

function seriesValuation(year, code, tramiteYears, concentrationYears, storedValues) {
 const values=parseDocumentaryValues(storedValues);
 const official = Number(year) === 2023 && Object.hasOwn(cadido2023, code) ? cadido2023[code] : null;
 return official ?? {tramiteYears, concentrationYears, documentaryValues: values?.length ? values : null};
}

export const tramiteRouter = express.Router();
tramiteRouter.use(requireAuth);
const fail = (message,status=400) => Object.assign(new Error(message),{status});
const num = (value,name,min=0,max=65535) => {
  const n=Number(value);
  if(value===null||value===undefined||value===''||!Number.isSafeInteger(n)||n<min||n>max)
    throw fail('Valor inválido: '+name);
  return n;
};
const nullableNum=(v,name,min=0,max=65535)=>v==null||v===''?null:num(v,name,min,max);
const text=(v,max=350)=>String(v??'').trim().slice(0,max);
const date=(v,required=false)=>{
 const s=text(v,10);
 if(!s && !required)return null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number.isNaN(Date.parse(s+'T00:00:00Z')))
   throw fail('Fecha inválida');
 return s;
};
const access=(user)=>{
 const scope=inventoryScope(user);
 if(!scope)throw fail(user.mustChangePassword?'Debes cambiar tu contraseña':'No tienes permiso para consultar Archivo de Trámite',403);
 return scope;
};
const requireActiveArea=user=>{
 if(!user.areaId||user.areaActive===false)throw fail('Tu cuenta necesita un área activa. Puedes consultar y transferir tus expedientes existentes.',403);
};
const rowId=id=>'REG-'+id;
const seriesId=id=>'SER-'+id;
function checkOwner(user,mode,inventory,editable=false){
 if(editable)requireActiveArea(user);
 if(!hasInventoryAccess(user,mode,inventory))throw fail('Inventario fuera de tu alcance',403);
 if(editable && Number(inventory.creado_por)!==Number(user.id))throw fail('Solo puedes editar tus propios archivos de Trámite',403);
 if(editable && inventory.estado!=='TRAMITE')throw fail('El inventario está protegido por transferencia',409);
}
async function getInventory(conn,folio,locked=false){
 const [rows]=await conn.execute(`SELECT i.id,i.folio,i.area_id,i.creado_por,i.estado,a.codigo AS area_code,
 i.serie_id,i.seccion_id FROM inventarios i JOIN areas a ON a.id=i.area_id
 WHERE i.folio=? AND i.deleted_at IS NULL${locked?' FOR UPDATE':''}`,[folio]);
 return rows[0]||null;
}
let orderColumnsReady=false;
export async function hasTramiteOrder(conn){
 if(orderColumnsReady)return true;
 const [[row]]=await conn.query(`SELECT COUNT(*) AS total FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='expedientes'
  AND COLUMN_NAME IN ('orden_tramite','orden_clave_tramite','clave_papelera_tramite')`);
 orderColumnsReady=Number(row.total)===3;
 return orderColumnsReady;
}

export async function readRecords(conn,where='',params=[],includeDeleted=false){
 const withOrder=await hasTramiteOrder(conn);
 const consecutive=withOrder
  ? 'CASE WHEN e.deleted_at IS NOT NULL OR t.id IS NOT NULL THEN COALESCE(e.orden_tramite,e.consecutivo) ELSE e.consecutivo END'
  : 'e.consecutivo';
 const code=withOrder ? 'COALESCE(e.clave_papelera_tramite,e.codigo_clasificacion)' : 'e.codigo_clasificacion';
 const [rows]=await conn.execute(`SELECT
 i.id AS dbInventoryId,i.folio AS inventoryId,DATE_FORMAT(i.fecha_elaboracion,'%Y-%m-%d') AS inventoryDate,
 i.responsable_cargo AS responsiblePosition,i.hoja_inicial AS initialSheetNumber,
 i.unidad_administrativa AS administrativeUnit,a.codigo AS areaId,a.nombre AS areaName,a.activo AS areaActive,i.responsable_nombre AS responsible,
 i.fondo AS fund,CAST(${consecutive} AS CHAR) AS consecutive,e.id AS dbId,
 e.numero_expediente AS recordNumber,${code} AS archiveClassificationCode,e.numero_caja AS boxNumber,e.titulo_asunto AS title,
 e.descripcion AS description,e.domicilio_resguardo AS archiveAddress,e.observaciones AS observations,
 sc.codigo AS cadidoSectionId,sc.nombre AS cadidoSectionName,sr.id AS dbSeriesId,sr.codigo AS cadidoCode,sr.nombre AS cadidoSeriesName,
 cv.anio AS cadidoYear,sr.anios_tramite AS seriesAT,sr.anios_concentracion AS seriesAC,sr.valor_documental_oficial AS seriesValues,
 DATE_FORMAT(DATE_ADD(e.cierre, INTERVAL e.anios_tramite YEAR),'%Y-%m-%d') AS tramiteDueDate,
 DATE_FORMAT(DATE_ADD(e.cierre, INTERVAL e.anios_total YEAR),'%Y-%m-%d') AS concentrationDueDate,
 DATE_FORMAT(e.apertura,'%Y-%m-%d') AS openDate,DATE_FORMAT(e.cierre,'%Y-%m-%d') AS closeDate,
 CAST(e.legajos AS CHAR) AS filesCount,CAST(e.folios AS CHAR) AS foliosCount,
 e.soporte AS supportType,CAST(e.anios_tramite AS CHAR) AS currentValidity,
 CAST(e.anios_concentracion AS CHAR) AS concentrationValidity,
 CAST(e.anios_total AS CHAR) AS totalValidity,e.lugar_resguardo AS room,
 e.archivo_zona AS storedArchiveZone,e.estante AS shelf,e.nivel AS level,e.seccion_fisica AS physicalSection,
 d.acceso,d.tradicion,d.topografia_m,d.topografia_n,d.topografia_p,
 e.posicion AS position,e.caja_ubicacion AS locationBox,e.notas_ubicacion AS locationNotes,
 e.etapa AS stage,e.disponibilidad AS availability,CAST(e.creado_por AS CHAR) AS createdBy,CAST(i.creado_por AS CHAR) AS inventoryCreatedBy,
 CONCAT_WS(' ',creator.nombres,creator.apellido_paterno,creator.apellido_materno) AS inventoryCreatorName,
 NULLIF(CONCAT_WS(' ',record_creator.nombres,record_creator.apellido_paterno,record_creator.apellido_materno),'') AS createdByName,
 t.folio AS transferReference,t.enviada_en AS transferDate,
 t.aceptada_en AS transferAcceptedDate,
 DATE_FORMAT(i.deleted_at,'%Y-%m-%d %H:%i:%s') AS inventoryDeletedAt,
 DATE_FORMAT(e.deleted_at,'%Y-%m-%d %H:%i:%s') AS recordDeletedAt,
 i.deleted_by AS inventoryDeletedBy,e.deleted_by AS recordDeletedBy
 FROM inventarios i
 JOIN areas a ON a.id=i.area_id
 LEFT JOIN usuarios creator ON creator.id=i.creado_por
 JOIN expedientes e ON e.inventario_id=i.id
 LEFT JOIN usuarios record_creator ON record_creator.id=e.creado_por
 LEFT JOIN expedientes_datos_concentracion d ON d.expediente_id=e.id
 JOIN secciones_cadido sc ON sc.id=i.seccion_id
 JOIN series_cadido sr ON sr.id=e.serie_id
 LEFT JOIN catalogos_cadido_versiones cv ON cv.id=sr.catalogo_version_id
 -- Elegir una sola transferencia por inventario. Un JOIN directo con
 -- transferencia_inventarios multiplica los expedientes si hay historial.
 LEFT JOIN transferencias t ON t.id=(
   SELECT ti_hist.transferencia_id
   FROM transferencia_expedientes_v ti_hist
   JOIN transferencias t_hist ON t_hist.id=ti_hist.transferencia_id
   WHERE ti_hist.expediente_id=e.id AND t_hist.estado<>'OBSERVACIONES' AND NOT EXISTS (
     SELECT 1 FROM transferencia_documentos td WHERE td.transferencia_id=t_hist.id AND td.tipo='CANCELACION'
   )
   ORDER BY
     CASE WHEN e.etapa='CONCENTRACION' AND t_hist.estado='ACEPTADA' THEN 0 ELSE 1 END,
     ti_hist.transferencia_id DESC
   LIMIT 1
 )
 ${where ? where+' AND ' : 'WHERE '}${includeDeleted ? '1=1' : 'i.deleted_at IS NULL AND e.deleted_at IS NULL'} ORDER BY i.fecha_elaboracion DESC,i.id DESC,e.consecutivo ASC`,params);
 const ids=rows.map(r=>r.dbId);
 let values=[];
 if(ids.length){
   const placeholders=ids.map(()=>'?').join(',');
   const [v]=await conn.query('SELECT expediente_id,valor FROM expediente_valores WHERE expediente_id IN ('+placeholders+')',ids);
   values=v;
 }
 const updatedAt=new Map();
 const inventoryIds=[...new Set(rows.map(row=>row.dbInventoryId))];
 if(inventoryIds.length){
   const marks=inventoryIds.map(()=>'?').join(',');
   const [changes]=await conn.query(`SELECT inventory_id, DATE_FORMAT(MAX(fecha),'%Y-%m-%d %H:%i:%s') AS updated_at
    FROM (
      SELECT h.entidad_id AS inventory_id,h.fecha FROM auditoria h
      WHERE h.entidad='inventarios' AND h.entidad_id IN (${marks})
        AND h.accion IN ('CREAR','ACTUALIZAR','MOVER_PAPELERA','RESTAURAR')
      UNION ALL
      SELECT e.inventario_id,h.fecha FROM auditoria h
      JOIN expedientes e ON e.id=h.entidad_id
      WHERE h.entidad='expedientes' AND e.inventario_id IN (${marks})
        AND h.accion IN ('MOVER_PAPELERA','RESTAURAR')
      UNION ALL
      SELECT e.inventario_id,t.aceptada_en FROM expedientes e
      JOIN transferencia_expedientes_v te ON te.expediente_id=e.id
      JOIN transferencias t ON t.id=te.transferencia_id
      WHERE e.inventario_id IN (${marks}) AND t.aceptada_en IS NOT NULL
    ) changes GROUP BY inventory_id`,[...inventoryIds,...inventoryIds,...inventoryIds]);
   for(const change of changes)updatedAt.set(change.inventory_id,change.updated_at);
 }
 const valMap=new Map();
 for(const v of values)valMap.set(v.expediente_id,[...(valMap.get(v.expediente_id)||[]),v.valor]);
 const vNames={ADMINISTRATIVO:'Administrativo',LEGAL:'Legal',FISCAL:'Fiscal',CONTABLE:'Contable',FISCAL_CONTABLE:'Fiscal/Contable',TECNICO:'Técnico'};
 return rows.map(r=>({
 id:rowId(r.dbId),inventoryId:r.inventoryId,inventoryDate:r.inventoryDate,inventoryUpdatedAt:updatedAt.get(r.dbInventoryId)||r.inventoryDate,
 responsiblePosition:r.responsiblePosition,initialSheetNumber:String(r.initialSheetNumber),
 administrativeUnit:r.administrativeUnit,areaId:r.areaId,areaName:r.areaName,areaActive:Boolean(r.areaActive),responsible:r.responsible,fund:r.fund,
 catalogValuation:seriesValuation(r.cadidoYear,r.cadidoCode,r.seriesAT,r.seriesAC,r.seriesValues),
 consecutive:r.consecutive,cadidoYear:r.cadidoYear?String(r.cadidoYear):'',recordNumber:r.recordNumber,
 recordYear:r.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1]||r.openDate?.slice(0,4)||r.inventoryDate?.slice(0,4)||'',
 archiveClassificationCode:r.archiveClassificationCode||'',boxNumber:r.boxNumber||'',title:r.title,
 description:r.description||'',archiveAddress:r.archiveAddress||'',observations:r.observations||'',
 cadidoSectionId:r.cadidoSectionId,cadidoSectionName:r.cadidoSectionName,cadidoSeriesId:seriesId(r.dbSeriesId),cadidoCode:r.cadidoCode,cadidoSeriesName:r.cadidoSeriesName,
 openDate:r.openDate,closeDate:r.closeDate||'',tramiteDueDate:r.tramiteDueDate,concentrationDueDate:r.concentrationDueDate,filesCount:r.filesCount,foliosCount:r.foliosCount,
 supportType:{FISICO:'Físico',ELECTRONICO:'Electrónico',MIXTO:'Mixto'}[r.supportType],
 documentaryValues:(valMap.get(r.dbId)||[]).map(v=>vNames[v]),currentValidity:r.currentValidity,
 concentrationValidity:r.concentrationValidity,totalValidity:r.totalValidity,
 archiveZone:r.stage==='CONCENTRACION'?(r.storedArchiveZone||''):'Archivo de trámite — '+r.areaId,room:r.room||'',shelf:r.shelf==null?'':String(r.shelf),
 level:r.level==null?'':String(r.level),physicalSection:r.physicalSection==null?'':String(r.physicalSection),
 concentrationData:{access:r.acceso||'',tradition:r.tradicion||'',m:r.topografia_m||'',n:r.topografia_n||'',p:r.topografia_p||''},
 position:r.position||'',locationBox:r.locationBox||'',locationNotes:r.locationNotes||'',
 stage:r.stage==='CONCENTRACION'?'Archivo de concentración':'Archivo de trámite',
 availability:r.availability==='PRESTADO'?'Prestado':'En archivo',createdBy:r.createdBy,createdByName:r.createdByName,inventoryCreatedBy:r.inventoryCreatedBy,inventoryCreatorName:r.inventoryCreatorName,
 transferReference:r.transferReference||'',transferDate:dateInTepic(r.transferDate)||'',
 transferAcceptedDate:dateInTepic(r.transferAcceptedDate)||'',receptionDate:'',receptionResponsible:'',receptionNotes:'',
 inventoryDeletedAt:r.inventoryDeletedAt||'',recordDeletedAt:r.recordDeletedAt||'',
 inventoryDeletedBy:r.inventoryDeletedBy?String(r.inventoryDeletedBy):'',recordDeletedBy:r.recordDeletedBy?String(r.recordDeletedBy):'',
 }));
}
async function audit(conn,userId,entity,id,action,detail){
 await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
  [userId,entity,id,action,detail]);
}
async function ensureNoHistory(conn,ids){
 if(!ids.length)return;
 for(let n=0;n<ids.length;n+=400){
  const slice=ids.slice(n,n+400),marks=slice.map(()=>'?').join(',');
  const [loans]=await conn.query('SELECT 1 FROM prestamo_expedientes WHERE expediente_id IN ('+marks+') LIMIT 1',slice);
  if(loans.length)throw fail('No se puede eliminar: existen préstamos históricos vinculados',409);
 }
}
async function safeInventory(conn,folio,user,mode,includeDeleted=false){
 const [rows]=await conn.execute(`SELECT i.id,i.folio,i.area_id,i.creado_por,i.estado,i.deleted_at,i.serie_id,
  a.codigo AS area_code,a.activo AS area_active FROM inventarios i JOIN areas a ON a.id=i.area_id
  WHERE i.folio=? ${includeDeleted?'':'AND i.deleted_at IS NULL'} FOR UPDATE`,[folio]);
 const inv=rows[0];if(!inv)throw fail('Inventario no encontrado',404);
 if(!hasInventoryAccess(user,mode,inv))throw fail('Inventario fuera de tu alcance',403);
 if(Number(inv.creado_por)!==Number(user.id))throw fail('Solo puedes gestionar tus propios archivos de Trámite',403);
 requireActiveArea(user);
 if(!Number(inv.area_active))throw fail('El inventario pertenece a un área inactiva',403);
 if(inv.estado!=='TRAMITE')throw fail('No se puede eliminar un inventario transferido a concentración',409);
 const [linked]=await conn.execute('SELECT 1 FROM transferencia_inventarios WHERE inventario_id=? LIMIT 1',[inv.id]);
 if(linked.length)throw fail('El inventario tiene historial de transferencia',409);
 const [[partial]]=await conn.execute(`SELECT te.expediente_id FROM transferencia_expedientes te
  JOIN expedientes e ON e.id=te.expediente_id WHERE e.inventario_id=? LIMIT 1`,[inv.id]);
 if(partial)throw fail('El archivo tiene expedientes vinculados al historial de transferencias',409);
 return inv;
}
const allowTrash=(user)=>access(user);
async function latestCadidoYear(conn,areaCode){
 const [[row]]=await conn.execute(`SELECT MAX(cv.anio) AS year FROM catalogos_cadido_versiones cv
 JOIN series_cadido sr ON sr.catalogo_version_id=cv.id
 WHERE cv.activo=1 AND sr.activo=1 AND sr.es_demostracion=0
 AND (? IS NULL OR EXISTS (SELECT 1 FROM series_areas sa JOIN areas a ON a.id=sa.area_id
  WHERE sa.serie_id=sr.id AND sa.habilitado=1 AND a.activo=1 AND a.codigo=?))`,[areaCode??null,areaCode??null]);
 return Number(row.year)||null;
}
async function catalog(conn,user,mode){
 const latest=await latestCadidoYear(conn,mode==="GLOBAL"?null:user.areaId);
 const [sections]=await conn.execute('SELECT codigo AS id,nombre AS name FROM secciones_cadido ORDER BY codigo');
 const [series]=await conn.execute(`SELECT sr.id,sr.nombre,sr.codigo,cv.anio AS editionYear,sc.codigo AS sectionCode,sr.anios_tramite,sr.anios_concentracion,sr.valor_documental_oficial,
 JSON_ARRAYAGG(a.codigo) AS enabled
 FROM series_cadido sr JOIN secciones_cadido sc ON sc.id=sr.seccion_id
 JOIN catalogos_cadido_versiones cv ON cv.id=sr.catalogo_version_id
 JOIN series_areas sa ON sa.serie_id=sr.id JOIN areas a ON a.id=sa.area_id
 WHERE sr.activo=1 AND sr.es_demostracion=0 AND sr.catalogo_version_id IS NOT NULL AND sa.habilitado=1 AND cv.activo=1 AND a.activo=1 GROUP BY sr.id,sr.nombre,sr.codigo,cv.anio,sc.codigo,sr.anios_tramite,sr.anios_concentracion,sr.valor_documental_oficial ORDER BY cv.anio DESC,sr.codigo`);
 return {sections:sections.map(s=>({...s,description:'Sección de catálogo'})),currentYear:latest,
  series:series.map(s=>({...s,enabledAreaIds:[...new Set(typeof s.enabled==='string'?JSON.parse(s.enabled):s.enabled)]}))
    .filter(s=>mode==='GLOBAL'||(Number(s.editionYear)===latest && s.enabledAreaIds.includes(user.areaId)))
    .map(s=>({id:seriesId(s.id),sectionId:s.sectionCode,name:s.nombre,code:s.codigo,
      detail:'Clasificación de catálogo '+s.editionYear,year:String(s.editionYear),enabledAreaIds:s.enabledAreaIds,...seriesValuation(s.editionYear,s.codigo,s.anios_tramite,s.anios_concentracion,s.valor_documental_oficial)}))};
}
function normalize(rows){
 if(!Array.isArray(rows)||!rows.length)throw fail('Agrega al menos un expediente');
 if(!hasCommonHeader(rows))throw fail('Todas las filas deben compartir el encabezado y clasificación CADIDO');
 if(rows.length>50000)throw fail('Inventario demasiado grande para una sola operación; usa importación por lotes',413);
 const header=rows[0],unique=new Set();
 for(const r of rows){
   if(r.areaId!==header.areaId||r.cadidoSectionId!==header.cadidoSectionId||
      r.cadidoSeriesId!==header.cadidoSeriesId||r.inventoryId!==header.inventoryId)
     throw fail('Todas las filas deben compartir el encabezado y clasificación CADIDO');
   const consecutivo=num(r.consecutive,'consecutivo',1,2147483647);
   if(r.recordYear!==undefined || !/^REG-\d+$/.test(String(r.id))){
     const year=String(r.recordYear??'');
     if(!/^\d{4}$/.test(year)||Number(year)<1900||Number(year)>2100)
       throw fail('Selecciona un año válido para el código archivístico (1900–2100)');
   }
   if(typeof r.recordNumber!=='string'||r.recordNumber.trim().length>110)
     throw fail('El número de expediente debe tener hasta 110 caracteres');
   const number=r.recordNumber.trim().toUpperCase();
   const title=text(r.title);
   if(!number||!title)throw fail('El número de expediente y el asunto o descripción son obligatorios');
   {
     const data=r.concentrationData;
     if(!data||!['P','C','R'].includes(data.access)||!['ORIGINAL','COPIA','AMBAS'].includes(data.tradition))
       throw fail('Selecciona las condiciones de acceso y la tradición documental');
     for(const value of [data.m,data.n,data.p]){
       if(value!==undefined && (typeof value!=='string'||value.length>100))
         throw fail('Ubicación topográfica inválida');
     }
   }
   if(/^(?:generalidades|varios|diversos|documentaci[oó]n)[.!?]*$/i.test(title))
     throw fail('Captura un asunto específico para el expediente');
   if(unique.has(consecutivo))throw fail('Consecutivo duplicado');
   unique.add(consecutivo);
   const open=date(r.openDate,true),close=date(r.closeDate);
   if(close && close<open)throw fail('Cierre anterior a apertura');
   if(!validSupport(r.supportType))throw fail('Soporte documental inválido');
   num(r.filesCount,'legajos',0,2147483647);num(r.foliosCount,'folios',0,2147483647);
   nullableNum(r.shelf,'estante',1,25);nullableNum(r.level,'nivel',1,4);
   nullableNum(r.physicalSection,'sección física',1,4);
 }
 if(!text(header.administrativeUnit)||!text(header.responsible)||!text(header.responsiblePosition)||
    !text(header.fund)||!text(header.areaId)||!text(header.cadidoSectionId)||!text(header.cadidoSeriesId))
   throw fail('Encabezado documental incompleto');
 date(header.inventoryDate,true);
 return header;
}
async function resolveCatalog(conn,header,user,mode,allowDisabled=false){
 const [areas]=await conn.execute('SELECT id,codigo FROM areas WHERE codigo=? AND activo=1 FOR SHARE',[header.areaId]);
 if(!areas.length)throw fail('Área no registrada en MySQL; carga primero el catálogo');
 if(mode!=='GLOBAL'&&header.areaId!==user.areaId)throw fail('No puedes registrar inventarios de otra área',403);
 const id=Number(String(header.cadidoSeriesId).replace(/^SER-/,'')); 
 if(!Number.isSafeInteger(id))throw fail('Serie CADIDO inexistente');
 const [series]=await conn.execute(`SELECT sr.id,sr.codigo,sr.seccion_id,sc.codigo AS seccion_code,cv.anio AS edition_year,cv.activo AS edition_active,sr.anios_tramite,sr.anios_concentracion,sr.valor_documental_oficial FROM series_cadido sr
 JOIN secciones_cadido sc ON sc.id=sr.seccion_id
 JOIN catalogos_cadido_versiones cv ON cv.id=sr.catalogo_version_id
 JOIN series_areas sa ON sa.serie_id=sr.id
 WHERE sr.id=? AND sc.codigo=? AND sa.area_id=? AND (sa.habilitado=1 OR ?=1)
 AND sr.es_demostracion=0 AND sr.activo=1 AND (cv.activo=1 OR ?=1) FOR SHARE`,
 [id,header.cadidoSectionId,areas[0].id,allowDisabled?1:0,allowDisabled?1:0]);
 if(!series.length)throw fail('Serie CADIDO no autorizada para esta área');
 return {areaId:areas[0].id,serieId:series[0].id,codigo:series[0].codigo,seccionId:series[0].seccion_id,editionYear:series[0].edition_year,editionActive:Boolean(series[0].edition_active),...seriesValuation(series[0].edition_year,series[0].codigo,series[0].anios_tramite,series[0].anios_concentracion,series[0].valor_documental_oficial)};
}
function rowFields(r,inventoryId,serieId,userId){
 return {
  inventario_id:inventoryId,consecutivo:num(r.consecutive,'consecutivo',1,2147483647),
  numero_caja:text(r.boxNumber,60)||null,numero_expediente:text(r.recordNumber,110),
  codigo_clasificacion:text(r.archiveClassificationCode,110)||null,
  serie_id:serieId,titulo_asunto:text(r.title,350),descripcion:text(r.description,50000)||null,
  apertura:date(r.openDate,true),cierre:date(r.closeDate),legajos:num(r.filesCount,'legajos',0,2147483647),
  folios:num(r.foliosCount,'folios',0,2147483647),
  soporte:{'Físico':'FISICO','Electrónico':'ELECTRONICO','Mixto':'MIXTO'}[r.supportType],
  anios_tramite:num(r.currentValidity,'vigencia trámite'),
  anios_concentracion:num(r.concentrationValidity,'vigencia concentración'),
  domicilio_resguardo:text(r.archiveAddress,350)||null,
  observaciones:text(r.observations,50000)||null,
  creado_por:userId,
 };
}
const valueCodes={Administrativo:'ADMINISTRATIVO',Legal:'LEGAL',Fiscal:'FISCAL',Contable:'CONTABLE','Fiscal/Contable':'FISCAL_CONTABLE','Técnico':'TECNICO'};
async function replaceValues(conn,expId,values){
 await conn.execute('DELETE FROM expediente_valores WHERE expediente_id=?',[expId]);
 for(const label of [...new Set(values)]){
   const value=valueCodes[label];if(!value)throw fail('Valor documental inválido');
   await conn.execute('INSERT INTO expediente_valores(expediente_id,valor) VALUES (?,?)',[expId,value]);
 }
}
function insertSql(table,record){const keys=Object.keys(record);return {
 sql:`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,
 vals:Object.values(record)
};}
async function nextNumbers(conn,serieId,serieCode,rows,lock=true){
 // El bloqueo de la serie se mantiene hasta COMMIT para serializar altas concurrentes.
 if(lock)await conn.execute('SELECT id FROM series_cadido WHERE id=? FOR UPDATE',[serieId]);
 const withOrder=await hasTramiteOrder(conn);
 const [existing]=await conn.execute(`SELECT id,codigo_clasificacion,
   ${withOrder ? "clave_papelera_tramite,orden_clave_tramite," : ""}
   COALESCE(codigo_clasificacion,CASE WHEN numero_expediente LIKE 'SEMARNAT.%' THEN numero_expediente END) AS archival_code,
   YEAR(apertura) AS open_year FROM expedientes WHERE serie_id=? OR codigo_clasificacion LIKE ?${lock?" FOR UPDATE":""}`,[serieId,"SEMARNAT."+serieCode+".%"]);
 const stored=new Map(existing.map(record=>[rowId(record.id),record]));
 const years=new Map(existing.map(record=>[rowId(record.id),
   parseArchiveNumber(record.archival_code,serieCode)?.year ?? Number(record.open_year)]));
 let assigned;
 try{assigned=allocateNumbers(existing.map(r=>r.archival_code).filter(Boolean),rows,serieCode,years);}
 catch(e){throw fail(e.message);}
 const ranks=new Map();
 for(const record of existing){
  const parsed=parseArchiveNumber(record.clave_papelera_tramite || record.archival_code,serieCode);
  if(parsed)ranks.set(parsed.year,Math.max(ranks.get(parsed.year)||0,Number(record.orden_clave_tramite ?? parsed.index)));
 }
 rows.forEach((r,i)=>{
  const previous=stored.get(r.id);
  r.archiveClassificationCode=assigned[i] ?? previous?.codigo_clasificacion ?? '';
  const parsed=parseArchiveNumber(r.archiveClassificationCode,serieCode);
  r.archiveOrder=null;
  if(!parsed)return;
  if(assigned[i]){
   const rank=(ranks.get(parsed.year)||0)+1;
   ranks.set(parsed.year,rank);
   r.archiveOrder=rank;
  }else r.archiveOrder=previous?.orden_clave_tramite ?? parsed.index;
 });
}
const activeSeriesInventoryMessage='Ya tienes un archivo activo de esta serie en el área. Usa Editar / agregar en Mis archivos de Trámite.';
async function hasActiveSeriesInventory(conn,cat,userId,lock=false){
 const [[active]]=await conn.execute(`SELECT i.id FROM inventarios i
  WHERE i.area_id=? AND i.serie_id=? AND i.creado_por=? AND i.deleted_at IS NULL AND i.estado='TRAMITE'
   AND EXISTS (SELECT 1 FROM expedientes e WHERE e.inventario_id=i.id AND e.deleted_at IS NULL
    AND e.etapa='TRAMITE' AND NOT ${activeTransferExists})
  ORDER BY i.id LIMIT 1${lock?' FOR UPDATE':''}`,[cat.areaId,cat.serieId,userId]);
 return Boolean(active);
}
async function save(req,res,next,editing=false){
 let conn;
 try{
  const user=req.auth.user,mode=access(user);
  requireActiveArea(user);
  const isAdmin=user.roles.includes(roleNames.ADMIN);
  const rows=Array.isArray(req.body?.rows)?req.body.rows.map(r=>({...r})):[];
  if(!rows.length)throw fail('Agrega al menos un expediente');
  if(!isAdmin && rows.some(row=>row.boxNumber && !/^\d{1,6}$/.test(String(row.boxNumber))))throw fail('El número de caja debe tener de 1 a 6 dígitos');
  if(!editing){
   const defaults=await readTramiteDefaults(pool);
   for(const row of rows)Object.assign(row,defaults);
   const requestedArea=isAdmin?rows[0].areaId:user.areaId;
   const [areaRows]=await pool.execute(`SELECT a.nombre,a.codigo,
     CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS encargado
     FROM areas a LEFT JOIN usuarios u ON u.id=a.encargado_usuario_id AND u.estado='ACTIVO'
     WHERE a.codigo=? AND a.activo=1`,[requestedArea]);
   if(!areaRows.length)throw fail('El área asignada no está habilitada',403);
   if(!isAdmin&&!areaRows[0].encargado)throw fail('El administrador debe asignar un encargado al área antes de crear inventarios',409);
   const today=todayInTepic();
   for(const r of rows){
    r.areaId=requestedArea;
    r.responsible=areaRows[0].encargado || r.responsible;
    r.responsiblePosition='Encargado del área de '+areaRows[0].nombre;
    r.room=String(r.room||'').trim()||'Sótano';
    if(!isAdmin)r.inventoryDate=today;
   }
  }
  const header=normalize(rows);
  if(!['GLOBAL','AREA','PROPIO'].includes(mode))throw fail('No autorizado',403);
  conn=await pool.getConnection();
  await conn.beginTransaction();
  let inventoryId,folio;
  if(editing){
   const inv=await getInventory(conn,req.params.folio,true);
   if(!inv)throw fail('Inventario no encontrado',404);
   checkOwner(user,mode,inv,true);
   await conn.execute('SELECT id FROM series_cadido WHERE id=? FOR UPDATE',[inv.serie_id]);
   const [linked]=await conn.execute('SELECT 1 FROM transferencia_inventarios WHERE inventario_id=? LIMIT 1',[inv.id]);
   if(linked.length)throw fail('Inventario vinculado a transferencia: edición bloqueada',409);
   const [[reserved]]=await conn.execute(`SELECT te.expediente_id FROM transferencia_expedientes te
    JOIN expedientes e ON e.id=te.expediente_id WHERE e.inventario_id=? AND e.etapa='TRAMITE'
    AND NOT EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=te.transferencia_id AND d.tipo='CANCELACION')
    LIMIT 1 FOR UPDATE`,[inv.id]);
   if(reserved)throw fail('Espera a que concluya la transferencia pendiente antes de editar el archivo',409);
   if(header.inventoryId!==inv.folio)throw fail('No puedes cambiar el identificador de inventario');
   const cat=await resolveCatalog(conn,header,user,mode,true);
   if(inv.serie_id!==cat.serieId||inv.seccion_id!==cat.seccionId||inv.area_id!==cat.areaId)
     throw fail('No se puede cambiar la clasificación común de un inventario existente; crea otro inventario',409);
   inventoryId=inv.id;folio=inv.folio;
   const [[oldHeader]]=await conn.execute(`SELECT DATE_FORMAT(fecha_elaboracion,'%Y-%m-%d') AS originalDate
    FROM inventarios WHERE id=?`,[inv.id]);
   if(!isAdmin)for(const row of rows)row.inventoryDate=oldHeader.originalDate;
   else await conn.execute('UPDATE inventarios SET fecha_elaboracion=? WHERE id=?',[date(header.inventoryDate,true),inventoryId]);
   const [oldRows]=await conn.execute("SELECT id,consecutivo,domicilio_resguardo FROM expedientes WHERE inventario_id=? AND deleted_at IS NULL AND etapa='TRAMITE' ORDER BY consecutivo,id FOR UPDATE",[inventoryId]);
   const addresses=new Map(oldRows.map(row=>[rowId(row.id),row.domicilio_resguardo]));
   for(const row of rows)row.archiveAddress=addresses.has(row.id)?addresses.get(row.id):oldRows[0]?.domicilio_resguardo;
   const oldIds=new Set(oldRows.map(r=>r.id));
   const supplied=new Set();
   for(const r of rows){
     if(/^REG-\d+$/.test(r.id)){
       const id=Number(r.id.slice(4));
       if(!oldIds.has(id)||supplied.has(id))throw fail('Expediente inválido o duplicado',400);
       supplied.add(id);
     }
   }
   for(const id of oldIds){
     if(supplied.has(id))continue;
     await ensureNoHistory(conn,[id]);
     await conn.execute('UPDATE expedientes SET deleted_at=NOW(),deleted_by=? WHERE id=? AND inventario_id=? AND deleted_at IS NULL',[user.id,id,inventoryId]);
     await audit(conn,user.id,'expedientes',id,'MOVER_PAPELERA',JSON.stringify({folio,via:'EDICION'}));
   }
  }else{
   const cat=await resolveCatalog(conn,header,user,mode);
   if(!isAdmin && cat.editionYear!==await latestCadidoYear(conn,user.areaId))
    throw fail('Solo puedes registrar con la edición CADIDO vigente. Solicita al administrador habilitar códigos actuales.',409);
   await conn.execute('SELECT id FROM series_cadido WHERE id=? FOR UPDATE',[cat.serieId]);
   if(await hasActiveSeriesInventory(conn,cat,user.id,true))throw fail(activeSeriesInventoryMessage,409);
   const folioGenerated='INV-TR-'+todayInTepic().replace(/-/g,'')+'-'+randomUUID().slice(0,10).toUpperCase();
   const entry={folio:folioGenerated,unidad_administrativa:text(header.administrativeUnit,220),
     area_id:cat.areaId,responsable_nombre:text(header.responsible,200),responsable_cargo:text(header.responsiblePosition,200),
     fondo:text(header.fund,160),seccion_id:cat.seccionId,serie_id:cat.serieId,
     fecha_elaboracion:date(header.inventoryDate,true),hoja_inicial:num(header.initialSheetNumber||1,'hoja',1,65535),
     creado_por:user.id};
   const insert=insertSql('inventarios',entry),[result]=await conn.execute(insert.sql,insert.vals);
   inventoryId=result.insertId;folio=folioGenerated;
  }
  const cat=await resolveCatalog(conn,header,user,mode,editing);
  if(!cat.editionActive && rows.some(r=>!/^REG-\d+$/.test(r.id)))throw fail('La edición CADIDO está desactivada; no admite expedientes nuevos.',409);
  if(!isAdmin && rows.some(r=>!/^REG-\d+$/.test(r.id)) &&
     cat.editionYear!==await latestCadidoYear(conn,user.areaId))
    throw fail('No puedes agregar expedientes nuevos con una edición CADIDO histórica. Crea un inventario con la edición vigente.',409);
  for(const row of rows){
   if(cat.tramiteYears!=null)row.currentValidity=String(cat.tramiteYears);
   if(cat.concentrationYears!=null)row.concentrationValidity=String(cat.concentrationYears);
   if(cat.documentaryValues)row.documentaryValues=cat.documentaryValues;
   if(!Array.isArray(row.documentaryValues)||!row.documentaryValues.length)throw fail('Selecciona valores documentales');
  }
  const withOrder=await hasTramiteOrder(conn);
  const [assignedRows]=await conn.execute(`SELECT id,consecutivo${withOrder ? ',orden_tramite' : ''} FROM expedientes WHERE inventario_id=?`,[inventoryId]);
  const assignedRowsById=new Map(assignedRows.map(row=>[rowId(row.id),row]));
  let lastNumber=assignedRows.reduce((max,row)=>Math.max(max,Number(row.consecutivo)),0);
  let lastOrder=assignedRows.reduce((max,row)=>Math.max(max,Number(row.orden_tramite ?? row.consecutivo)),0);
  for(const r of rows){
   const previous=assignedRowsById.get(r.id);
   r.consecutive=String(previous?.consecutivo ?? ++lastNumber);
   r.rowOrder=previous ? Number(previous.orden_tramite ?? previous.consecutivo) : ++lastOrder;
  }
  // El número de expediente lo captura el usuario. La clave CADIDO se
  // asigna aparte por serie/año y es independiente de ese número.
  await nextNumbers(conn,cat.serieId,cat.codigo,rows);
  const recordNumbersByYear=new Set();
  for(const r of rows){
   const year=String(r.archiveClassificationCode||'').match(/\.(\d{4})$/)?.[1] || String(r.openDate).slice(0,4);
   const key=year+'|'+r.recordNumber.trim().toUpperCase();
   if(recordNumbersByYear.has(key))throw fail('El número de expediente ya existe en este archivo para ese año');
   recordNumbersByYear.add(key);
  }
  for(const r of rows){
   const fields=rowFields(r,inventoryId,cat.serieId,editing && /^REG-\d+$/.test(r.id)
     ? (await conn.execute('SELECT creado_por FROM expedientes WHERE id=?',[Number(r.id.slice(4))]))[0][0]?.creado_por || user.id
     : user.id);
   if(withOrder){
    fields.orden_tramite=r.rowOrder;
    fields.orden_clave_tramite=r.archiveOrder ?? null;
   }
   let expId;
   if(editing&&/^REG-\d+$/.test(r.id)){
     expId=Number(r.id.slice(4));
     delete fields.inventario_id;delete fields.creado_por;
     const keys=Object.keys(fields),vals=Object.values(fields);
     const [updated]=await conn.execute('UPDATE expedientes SET '+keys.map(k=>k+'=?').join(',')+
       ' WHERE id=? AND inventario_id=? AND NOT ('+keys.map(k=>k+' <=> ?').join(' AND ')+')',
       [...vals,expId,inventoryId,...vals]);
     const [previousValues]=await conn.execute('SELECT valor FROM expediente_valores WHERE expediente_id=? ORDER BY valor',[expId]);
     const [[previousData]]=await conn.execute('SELECT acceso,tradicion,topografia_m,topografia_n,topografia_p FROM expedientes_datos_concentracion WHERE expediente_id=?',[expId]);
     const valuesChanged=previousValues.map(value=>value.valor).sort().join('|') !==
       [...new Set(r.documentaryValues.map(value=>valueCodes[value]))].sort().join('|');
     const data=r.concentrationData;
     const dataChanged=data&&[['access','acceso'],['tradition','tradicion'],['m','topografia_m'],['n','topografia_n'],['p','topografia_p']]
       .some(([key,column])=>data[key]!==undefined && (data[key]||null)!==(previousData?.[column]||null));
     if(updated.affectedRows||valuesChanged||dataChanged)
      await audit(conn,user.id,'expedientes',expId,'EDITAR_EXPEDIENTE',
       JSON.stringify({folio,recordNumber:r.recordNumber,areaId:header.areaId}));
   }else{
     const insertion=insertSql('expedientes',fields);
     const [result]=await conn.execute(insertion.sql,insertion.vals);
     expId=result.insertId;
     await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
       [user.id,'expedientes',expId,'ALTA_EXPEDIENTE',JSON.stringify({inventarioId:inventoryId,folio,recordNumber:r.recordNumber,areaId:header.areaId})]);
   }
   await replaceValues(conn,expId,r.documentaryValues);
   if(r.concentrationData!==undefined){
     const {access,tradition,m,n,p}=r.concentrationData;
     await conn.execute(`INSERT INTO expedientes_datos_concentracion (expediente_id,acceso,tradicion,topografia_m,topografia_n,topografia_p)
       VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE acceso=?,tradicion=?,
       topografia_m=IF(?, ?, topografia_m),topografia_n=IF(?, ?, topografia_n),topografia_p=IF(?, ?, topografia_p)`,
       [expId,access||null,tradition||null,m||null,n||null,p||null,access||null,tradition||null,
        m!==undefined,m||null,n!==undefined,n||null,p!==undefined,p||null]);
   }
  }
  if(withOrder){
   await resequenceRows(conn,inventoryId);
   const [deleted]=await conn.execute(`SELECT id FROM expedientes WHERE inventario_id=?
    AND deleted_at IS NOT NULL AND clave_papelera_tramite IS NULL AND codigo_clasificacion IS NOT NULL`,[inventoryId]);
   if(deleted.length)await resequenceArchive(conn,cat.serieId,cat.codigo,deleted.map(row=>row.id));
  }
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
    [user.id,'inventarios',inventoryId,editing?'ACTUALIZAR':'CREAR',JSON.stringify({folio,expedientes:rows.length})]);
  const saved=await readRecords(conn,'WHERE i.id=?',[inventoryId]);
  await conn.commit();
  res.status(editing?200:201).json({folio,records:saved});
 }catch(error){
  if(conn)await conn.rollback();
  if(error.code==='ER_DUP_ENTRY'){
   if(/\buq_expediente_numero_anual\b/.test(error.sqlMessage??''))
    return res.status(409).json({error:'El número de expediente ya existe en este archivo para ese año'});
   console.warn('Índice duplicado al guardar Trámite:', /for key ['`"]([\w.]+)['`"]/.exec(error.sqlMessage??'')?.[1] ?? 'desconocido');
   return res.status(409).json({error:'La base de datos rechazó un valor duplicado en el expediente'});
  }
  next(error);
 }finally{conn?.release();}
}
tramiteRouter.get('/preferencias-columnas',async(req,res,next)=>{
 try {
  const user=req.auth.user;
  access(user);
  const [[setting]]=await pool.execute('SELECT anchos FROM usuario_columnas_tramite WHERE usuario_id=?',[user.id]);
  res.set('Cache-Control','private, no-store').json({widths:setting?.anchos ?? {}});
 }catch(error){next(error);}
});
tramiteRouter.put('/preferencias-columnas',async(req,res,next)=>{
 try {
  const user=req.auth.user;
  access(user);
  const {column,width}=req.body??{};
  if(typeof column!=='string'||column.length>100||!column ||
     !Number.isInteger(width)||width<40||width>1500)throw fail('Ancho de columna inválido');
  const path='$.'+JSON.stringify(column);
  await pool.execute(`INSERT INTO usuario_columnas_tramite (usuario_id, anchos)
   VALUES (?, JSON_OBJECT(?, ?)) ON DUPLICATE KEY UPDATE anchos=JSON_SET(anchos, ?, ?)`,
   [user.id,column,width,path,width]);
  res.json({ok:true});
 }catch(error){next(error);}
});
tramiteRouter.get('/informacion',async(req,res,next)=>{
 try{
  access(req.auth.user);
  res.json({info:await readTramiteDefaults(pool)});
 }catch(error){next(error);}
});
tramiteRouter.get('/catalogo',async(req,res,next)=>{
 try {
  const user=req.auth.user;
  const mode=user.roles.includes(roleNames.PRESTAMOS) && !user.mustChangePassword?'GLOBAL':access(user);
  res.json(await catalog(pool,user,mode));
 }catch(e){next(e);}
});
tramiteRouter.get('/inventarios',async(req,res,next)=>{
 try{
  const user=req.auth.user,mode=access(user);
  const scope=mode==='GLOBAL'?'1=1':mode==='AREA'?'(a.codigo=? OR i.creado_por=?)':'i.creado_por=?';
  const params=mode==='GLOBAL'?[]:mode==='AREA'?[user.areaId,user.id]:[user.id];
  const visibility=concentrationVisibility(user);
  const records=await readRecords(pool,'WHERE '+scope+' AND '+visibility.sql,[...params,...visibility.args]);
  res.set('Cache-Control','private, no-store').json({records:records.map(record=>restrictLoanedConcentrationRecord(user,record))});
 }catch(e){next(e);}
});
tramiteRouter.post('/validar-serie',async(req,res,next)=>{
 try{
  const user=req.auth.user,mode=access(user);
  requireActiveArea(user);
  const {areaId,cadidoSectionId,cadidoSeriesId}=req.body??{};
  if(![areaId,cadidoSectionId,cadidoSeriesId].every(value=>typeof value==='string'&&value.trim()))
   throw fail('Selecciona el área, la sección y la serie documental');
  const cat=await resolveCatalog(pool,{areaId,cadidoSectionId,cadidoSeriesId},user,mode);
  const duplicate=await hasActiveSeriesInventory(pool,cat,user.id);
  res.set('Cache-Control','private, no-store').json({duplicate,message:duplicate?activeSeriesInventoryMessage:''});
 }catch(error){next(error);}
});
tramiteRouter.post('/previsualizar-claves',async(req,res,next)=>{
 try{
  const user=req.auth.user,mode=access(user);
  requireActiveArea(user);
  const {header,rows}=req.body??{};
  if(!header || !Array.isArray(rows) || !rows.length || rows.length>50000 ||
    rows.some(row=>!row || typeof row.id!=='string' || !/^\d{4}$/.test(row.recordYear) ||
      Number(row.recordYear)<1900 || Number(row.recordYear)>2100))throw fail('Datos inválidos para calcular las claves');
  const editing=rows.some(row=>/^REG-\d+$/.test(row.id)) || Boolean(header.editing);
  const cat=await resolveCatalog(pool,header,user,mode,editing);
  if(editing){
   const inv=await getInventory(pool,header.inventoryId);
   if(!inv)throw fail('Inventario no encontrado',404);
   checkOwner(user,mode,inv,true);
   if(inv.serie_id!==cat.serieId || inv.area_id!==cat.areaId)throw fail('Clasificación del inventario inválida');
   const [existing]=await pool.execute("SELECT id FROM expedientes WHERE inventario_id=? AND deleted_at IS NULL AND etapa='TRAMITE'",[inv.id]);
   const ids=new Set(existing.map(record=>rowId(record.id)));
   if(rows.some(row=>/^REG-\d+$/.test(row.id) && !ids.has(row.id)))throw fail('Expediente fuera del inventario');
  }
  await nextNumbers(pool,cat.serieId,cat.codigo,rows,false);
  res.json({codes:rows.map(row=>row.archiveClassificationCode)});
 }catch(error){next(error);}
});
tramiteRouter.post('/inventarios',(req,res,next)=>save(req,res,next));
tramiteRouter.put('/inventarios/:folio',(req,res,next)=>save(req,res,next,true));

tramiteRouter.get('/papelera',async(req,res,next)=>{
 try{
  const user=req.auth.user,mode=allowTrash(user);
  const clause=mode==='GLOBAL'?'AND i.creado_por=?':'AND a.codigo=? AND i.creado_por=?';
  const params=mode==='GLOBAL'?[user.id]:[user.areaId,user.id];
  const where="WHERE i.estado='TRAMITE' AND e.etapa='TRAMITE' AND (i.deleted_at IS NOT NULL OR e.deleted_at IS NOT NULL) "+clause;
  const records=await readRecords(pool,where,params,true);
  res.set('Cache-Control','private, no-store');
  res.json({records:records.filter(r=>Boolean(r.inventoryDeletedAt||r.recordDeletedAt))});
 }catch(e){next(e);}
});
tramiteRouter.delete('/inventarios/:folio',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user,mode=allowTrash(user);
  conn=await pool.getConnection();await conn.beginTransaction();
  const inv=await safeInventory(conn,req.params.folio,user,mode);
  const [ids]=await conn.execute('SELECT id FROM expedientes WHERE inventario_id=? FOR UPDATE',[inv.id]);
  await ensureNoHistory(conn,ids.map(x=>x.id));
  await conn.execute('UPDATE inventarios SET deleted_at=NOW(),deleted_by=? WHERE id=? AND deleted_at IS NULL',[user.id,inv.id]);
  await audit(conn,user.id,'inventarios',inv.id,'MOVER_PAPELERA',JSON.stringify({folio:inv.folio,expedientes:ids.length}));
  await conn.commit();res.json({ok:true});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
async function recycleSelectedRecords(req,res,next,onlyOne=false){
 let conn;
 try{
  const user=req.auth.user,mode=allowTrash(user);
  const requested=onlyOne?[req.params.id]:req.body?.recordIds;
  if(!Array.isArray(requested)||!requested.length||requested.length>5000)
    throw fail('Selecciona al menos un expediente válido',400);
  if(requested.some(id=>typeof id!=='string'||!/^REG-[1-9]\d*$/.test(id)))
    throw fail('Identificador de expediente inválido',400);
  const ids=[...new Set(requested.map(id=>Number(id.slice(4))))];
  if(ids.length!==requested.length)throw fail('Hay expedientes repetidos en la selección',400);
  conn=await pool.getConnection();await conn.beginTransaction();
  const inv=await safeInventory(conn,req.params.folio,user,mode);
  const [[series]]=await conn.execute('SELECT codigo FROM series_cadido WHERE id=? FOR UPDATE',[inv.serie_id]);
  const [existing]=await conn.execute('SELECT id FROM expedientes WHERE inventario_id=? AND deleted_at IS NULL FOR UPDATE',[inv.id]);
  const allIds=new Set(existing.map(r=>Number(r.id)));
  if(ids.some(id=>!allIds.has(id)))throw fail('Uno o varios expedientes no pertenecen al archivo activo',409);
  await ensureNoHistory(conn,ids);
  const movingWhole=ids.length===allIds.size;
  if(movingWhole) {
    // El inventario completo queda en papelera sin dejar una cabecera vacía.
    await conn.execute('UPDATE inventarios SET deleted_at=NOW(),deleted_by=? WHERE id=? AND deleted_at IS NULL',[user.id,inv.id]);
    await audit(conn,user.id,'inventarios',inv.id,'MOVER_PAPELERA',JSON.stringify({folio:inv.folio,razon:'ULTIMOS_EXPEDIENTES',expedientes:ids.length}));
  }else{
    for(const id of ids){
      await conn.execute('UPDATE expedientes SET deleted_at=NOW(),deleted_by=? WHERE id=? AND inventario_id=? AND deleted_at IS NULL',[user.id,id,inv.id]);
      await audit(conn,user.id,'expedientes',id,'MOVER_PAPELERA',JSON.stringify({folio:inv.folio}));
    }
    if(await hasTramiteOrder(conn)){
     await resequenceRows(conn,inv.id);
     await resequenceArchive(conn,inv.serie_id,series.codigo,ids);
    }
  }
  await conn.commit();
  res.json({ok:true,inventoryDeleted:movingWhole,removed:ids.length});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
}
tramiteRouter.delete('/inventarios/:folio/expedientes', (req,res,next)=>
 recycleSelectedRecords(req,res,next));
tramiteRouter.delete('/inventarios/:folio/expedientes/:id',(req,res,next)=>
 recycleSelectedRecords(req,res,next,true));
async function restoreTrashRecord(conn, recordId, user, mode){
 if(!/^REG-[1-9]\d*$/.test(recordId))throw fail('Expediente inválido');
 const id=Number(recordId.slice(4));
 const [[target]]=await conn.execute(`SELECT i.folio FROM expedientes e
   JOIN inventarios i ON i.id=e.inventario_id WHERE e.id=?`,[id]);
 if(!target)throw fail('El expediente no está en la papelera',404);
 const inv=await safeInventory(conn,target.folio,user,mode,true);
 if(inv.deleted_at)throw fail('Restaura primero el inventario completo',409);
 const [[series]]=await conn.execute('SELECT codigo FROM series_cadido WHERE id=? FOR UPDATE',[inv.serie_id]);
 const withOrder=await hasTramiteOrder(conn);
 const [[row]]=await conn.execute(`SELECT etapa,deleted_at,${withOrder ? "clave_papelera_tramite," : ""}
   deleted_at > DATE_SUB(NOW(), INTERVAL 60 DAY) AS restorable
   FROM expedientes WHERE id=? AND inventario_id=? FOR UPDATE`,[id,inv.id]);
 if(!row||row.etapa!=='TRAMITE'||!row.deleted_at)throw fail('El expediente no está en la papelera',404);
 if(!Number(row.restorable))throw fail('Este expediente cumplió sus 60 días de recuperación y no puede restaurarse',409);
 const original=parseArchiveNumber(row.clave_papelera_tramite,series.codigo);
 if(original)await conn.execute('UPDATE expedientes SET codigo_clasificacion=? WHERE id=?',
   ['~tramite-'+id+'.'+original.year,id]);
 await conn.execute('UPDATE expedientes SET deleted_at=NULL,deleted_by=NULL WHERE id=?',[id]);
 if(withOrder){
  await resequenceRows(conn,inv.id);
  await resequenceArchive(conn,inv.serie_id,series.codigo,[id]);
 }
 return { inv, destination:inv, ids:[id], entity:'expedientes', entityId:id };
}

async function mergeRestoredInventory(conn, inv, destination, seriesCode){
 const withOrder=await hasTramiteOrder(conn);
 const [incoming]=await conn.execute(`SELECT id,consecutivo,deleted_at,codigo_clasificacion,
   YEAR(apertura) AS openYear${withOrder?',orden_tramite':''}
  FROM expedientes WHERE inventario_id=?
  ORDER BY ${withOrder?'COALESCE(orden_tramite,consecutivo)':'consecutivo'},id FOR UPDATE`,[inv.id]);
 await ensureNoHistory(conn,incoming.map(row=>row.id));
 const [destinationRows]=await conn.execute(`SELECT consecutivo,deleted_at${withOrder?',orden_tramite':''}
  FROM expedientes WHERE inventario_id=? FOR UPDATE`,[destination.id]);
 const [seriesRows]=await conn.execute(`SELECT e.inventario_id,e.codigo_clasificacion,
   e.deleted_at,i.deleted_at AS inventory_deleted${withOrder?',e.orden_clave_tramite,e.clave_papelera_tramite':''}
  FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
  WHERE e.inventario_id<>? AND (e.serie_id=? OR e.codigo_clasificacion LIKE ?) FOR UPDATE`,
  [inv.id,inv.serie_id,'SEMARNAT.'+seriesCode+'.%']);
 const annual=new Map();
 const ranks=new Map();
 const reserved=new Set(incoming.filter(row=>row.deleted_at).map(row=>row.codigo_clasificacion));
 for(const row of seriesRows){
  if(row.codigo_clasificacion)reserved.add(row.codigo_clasificacion);
  const parsed=parseArchiveNumber(row.codigo_clasificacion,seriesCode);
  if(parsed&&!row.deleted_at&&!row.inventory_deleted)
   annual.set(parsed.year,Math.max(annual.get(parsed.year)||0,parsed.index));
  const ranked=parseArchiveNumber(row.clave_papelera_tramite||row.codigo_clasificacion,seriesCode);
  if(ranked)ranks.set(ranked.year,Math.max(ranks.get(ranked.year)||0,Number(row.orden_clave_tramite??ranked.index)));
 }
 let order=destinationRows.reduce((max,row)=>Math.max(max,Number(row.orden_tramite??row.consecutivo)),0);
 let position=destinationRows.reduce((max,row)=>Math.max(max,Number(row.consecutivo)),0);
 const active=incoming.filter(row=>!row.deleted_at);
 const restored=active.map(row=>{
  const year=parseArchiveNumber(row.codigo_clasificacion,seriesCode)?.year ?? Number(row.openYear);
  let index=annual.get(year)||0, code;
  do { code=codeFor(seriesCode,++index,year); } while(reserved.has(code));
  annual.set(year,index);
  const rank=(ranks.get(year)||0)+1;
  ranks.set(year,rank);
  return {row,year,code,rank};
 });
 // Libera las claves del origen antes de asignar la nueva secuencia anual.
 for(const {row,year} of restored)
  await conn.execute('UPDATE expedientes SET codigo_clasificacion=? WHERE id=?',['~tramite-'+row.id+'.'+year,row.id]);
 for(const {row,code,rank} of restored){
  const columns=withOrder ? ',orden_tramite=?,orden_clave_tramite=?,clave_papelera_tramite=NULL' : '';
  const values=withOrder ? [++order,rank] : [];
  await conn.execute(`UPDATE expedientes SET inventario_id=?,consecutivo=?,codigo_clasificacion=?${columns} WHERE id=?`,
   [destination.id,++position,code,...values,row.id]);
 }
 // Las filas que ya estaban en papelera individual mantienen su estado y su clave histórica.
 for(const row of incoming.filter(record=>record.deleted_at)){
  const columns=withOrder ? ',orden_tramite=?' : '';
  await conn.execute(`UPDATE expedientes SET inventario_id=?,consecutivo=?${columns} WHERE id=?`,
   [destination.id,++position,...(withOrder?[++order]:[]),row.id]);
 }
 if(withOrder)await resequenceRows(conn,destination.id);
 return active.map(row=>row.id);
}

async function restoreTrashInventory(conn, folio, user, mode){
 const inv=await safeInventory(conn,folio,user,mode,true);
 if(!inv.deleted_at)throw fail('El inventario no está en la papelera',409);
 const [[expiry]]=await conn.execute('SELECT deleted_at > DATE_SUB(NOW(), INTERVAL 60 DAY) AS restorable FROM inventarios WHERE id=?',[inv.id]);
 if(!Number(expiry.restorable))throw fail('Este inventario cumplió sus 60 días de recuperación y no puede restaurarse',409);
 const [[series]]=await conn.execute('SELECT codigo FROM series_cadido WHERE id=? FOR UPDATE',[inv.serie_id]);
 const [existing]=await conn.execute(`SELECT id,folio,estado FROM inventarios
  WHERE area_id=? AND serie_id=? AND creado_por=? AND deleted_at IS NULL AND estado IN ('TRAMITE','EN_TRANSFERENCIA')
  ORDER BY id LIMIT 2 FOR UPDATE`,[inv.area_id,inv.serie_id,inv.creado_por]);
 if(existing.length>1)throw fail('Hay más de un inventario activo de esta serie. Resuelve el duplicado antes de restaurar.',409);
 let destination=inv, ids;
 if(existing.length){
  if(existing[0].estado!=='TRAMITE')throw fail('El inventario vigente de esta serie está en transferencia. Espera a que concluya antes de restaurar.',409);
  destination=await safeInventory(conn,existing[0].folio,user,mode);
  ids=await mergeRestoredInventory(conn,inv,destination,series.codigo);
 }else{
  const [rows]=await conn.execute('SELECT id FROM expedientes WHERE inventario_id=? AND deleted_at IS NULL FOR UPDATE',[inv.id]);
  ids=rows.map(row=>row.id);
  if(ids.length)await conn.execute('UPDATE inventarios SET deleted_at=NULL,deleted_by=NULL WHERE id=?',[inv.id]);
 }
 if(!ids.length)throw fail('El inventario ya no contiene expedientes para restaurar',409);
 return {inv,destination,ids,entity:'inventarios',entityId:inv.id};
}

function restoreTrash(kind, preview=false){
 return async(req,res,next)=>{
  let conn;
  try{
   const user=req.auth.user,mode=allowTrash(user);
   conn=await pool.getConnection();await conn.beginTransaction();
   const result=kind==='inventory'
    ? await restoreTrashInventory(conn,req.params.folio,user,mode)
    : await restoreTrashRecord(conn,req.params.id,user,mode);
   const {inv,destination,ids,entity,entityId}=result;
   const restoredIds=new Set(ids.map(rowId));
   const rows=(await readRecords(conn,'WHERE i.id=?',[destination.id])).filter(row=>restoredIds.has(row.id));
   const plan={
    folio:destination.folio, merged:inv.id!==destination.id,
    rows:rows.map(row=>({id:row.id,number:row.recordNumber,position:row.consecutive,code:row.archiveClassificationCode})),
   };
   if(preview){
    await conn.rollback();
   }else{
    if(req.body?.plan && JSON.stringify(req.body.plan)!==JSON.stringify(plan))
     throw fail('El destino cambió. Vuelve a abrir la confirmación para revisar los nuevos renglones y claves.',409);
    await audit(conn,user.id,entity,entityId,'RESTAURAR',JSON.stringify({
     folio:inv.folio,destino:destination.folio,expedientes:ids.length,
    }));
    if(plan.merged)await audit(conn,user.id,'inventarios',destination.id,'ACTUALIZAR',JSON.stringify({
     folio:destination.folio,origen:inv.folio,expedientes_restaurados:ids.length,
    }));
    await conn.commit();
   }
   res.set('Cache-Control','private, no-store').json({ok:true,...plan});
  }catch(e){
   if(conn)await conn.rollback();
   if(e.code==='ER_DUP_ENTRY' && /\buq_expediente_numero_anual\b/.test(e.sqlMessage??''))
    return next(fail('No se puede restaurar: ya hay un expediente activo con el mismo número y año en el inventario de destino.',409));
   next(e);
  }finally{conn?.release();}
 };
}

tramiteRouter.post('/papelera/inventarios/:folio/vista-restauracion',restoreTrash('inventory',true));
tramiteRouter.post('/papelera/expedientes/:id/vista-restauracion',restoreTrash('record',true));
tramiteRouter.post('/papelera/inventarios/:folio/restaurar',restoreTrash('inventory'));
tramiteRouter.post('/papelera/expedientes/:id/restaurar',restoreTrash('record'));
tramiteRouter.delete('/papelera/inventarios/:folio',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user,mode=allowTrash(user);
  conn=await pool.getConnection();await conn.beginTransaction();
  const inv=await safeInventory(conn,req.params.folio,user,mode,true);
  if(!inv.deleted_at)throw fail('El inventario debe estar en papelera',409);
  const [rows]=await conn.execute('SELECT id FROM expedientes WHERE inventario_id=? FOR UPDATE',[inv.id]);
  await ensureNoHistory(conn,rows.map(x=>x.id));
  for(const row of rows)await conn.execute('DELETE FROM expediente_valores WHERE expediente_id=?',[row.id]);
  await conn.execute('DELETE FROM expedientes WHERE inventario_id=?',[inv.id]);
  await conn.execute('DELETE FROM inventarios WHERE id=?',[inv.id]);
  await audit(conn,user.id,'inventarios',inv.id,'ELIMINACION_DEFINITIVA',JSON.stringify({folio:inv.folio,areaId:inv.area_code,expedientes:rows.length}));
  await conn.commit();res.json({ok:true});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
tramiteRouter.delete('/papelera/expedientes/:id',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user,mode=allowTrash(user);
  if(!/^REG-[1-9]\d*$/.test(req.params.id))throw fail('Expediente inválido');
  const id=Number(req.params.id.slice(4));
  conn=await pool.getConnection();await conn.beginTransaction();
  const [rows]=await conn.execute(`SELECT e.etapa,e.deleted_at,e.numero_expediente,i.folio FROM expedientes e
    JOIN inventarios i ON i.id=e.inventario_id WHERE e.id=? FOR UPDATE`,[id]);
  if(!rows.length||rows[0].etapa!=='TRAMITE'||!rows[0].deleted_at)throw fail('El expediente no está en papelera',404);
  const inv=await safeInventory(conn,rows[0].folio,user,mode,true);
  if(inv.deleted_at)throw fail('Elimina el inventario completo desde la papelera',409);
  await ensureNoHistory(conn,[id]);
  await conn.execute('DELETE FROM expediente_valores WHERE expediente_id=?',[id]);
  await conn.execute('DELETE FROM expedientes WHERE id=?',[id]);
  await audit(conn,user.id,'expedientes',id,'ELIMINACION_DEFINITIVA',JSON.stringify({folio:inv.folio,recordNumber:rows[0].numero_expediente,areaId:inv.area_code}));
  await conn.commit();res.json({ok:true});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
tramiteRouter.delete('/papelera',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user,mode=allowTrash(user);
  conn=await pool.getConnection();await conn.beginTransaction();
  const area=mode==='GLOBAL'?'AND i.creado_por=?':'AND a.codigo=? AND i.creado_por=?';
  const args=mode==='GLOBAL'?[user.id]:[user.areaId,user.id];
  const [inventories]=await conn.execute(`SELECT i.folio FROM inventarios i JOIN areas a ON a.id=i.area_id WHERE i.estado='TRAMITE' AND i.deleted_at IS NOT NULL ${area} FOR UPDATE`,args);
  const [records]=await conn.execute(`SELECT e.id FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
    JOIN areas a ON a.id=i.area_id WHERE i.estado='TRAMITE' AND e.deleted_at IS NOT NULL AND i.deleted_at IS NULL ${area} FOR UPDATE`,args);
  // Se hace todo en una sola transacción: si hay historial, NO hay eliminación parcial.
  const [allInventoryRows]=inventories.length?await conn.query(`SELECT e.id FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
    WHERE i.folio IN (${inventories.map(()=>'?').join(',')})`,inventories.map(x=>x.folio)):[[]];
  const ids=[...allInventoryRows.map(x=>x.id),...records.map(x=>x.id)];
  await ensureNoHistory(conn,ids);
  for(const item of inventories){
    const [[linked]]=await conn.execute('SELECT COUNT(*) AS n FROM transferencia_inventarios ti JOIN inventarios i ON i.id=ti.inventario_id WHERE i.folio=?',[item.folio]);
    if(Number(linked.n))throw fail('La papelera contiene inventarios con transferencias: no se puede vaciar',409);
  }
  for(const id of ids){await conn.execute('DELETE FROM expediente_valores WHERE expediente_id=?',[id]);await conn.execute('DELETE FROM expedientes WHERE id=?',[id]);}
  for(const item of inventories)await conn.execute('DELETE FROM inventarios WHERE folio=?',[item.folio]);
  await audit(conn,user.id,'inventarios',0,'VACIAR_PAPELERA',JSON.stringify({inventarios:inventories.length,expedientes:ids.length,areaId:user.areaId}));
  await conn.commit();res.json({ok:true,inventarios:inventories.length,expedientes:ids.length});
 }catch(e){if(conn)await conn.rollback();next(e);}finally{conn?.release();}
});
