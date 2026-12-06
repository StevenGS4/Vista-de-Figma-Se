import { buildArchivalReport, displayReportDate, reportDate } from './archival-report-workbook.js';

export function buildDisposalWorkbook(proposal) {
 const status = { BAJA: 'Baja definitiva', NO_PROCEDE: 'No procede', PROPUESTA: 'Propuesta de baja' }[proposal.status];
 return buildArchivalReport({
  sheetName: 'Baja documental',
  institutional: proposal.status === 'BAJA',
  signatures: proposal.status === 'BAJA' ? [['Solicitante',proposal.requester],['Autorizado · Administrador responsable del registro',proposal.resolvedBy]] : [],
  title: proposal.status === 'BAJA' ? 'Listado de expedientes dados de baja' : 'Listado de baja documental',
  columns: [
   ['Núm.', 6, 'number'], ['Expediente', 12], ['Clave archivística', 20], ['Sección documental', 19],
   ['Serie documental', 23], ['Título o asunto', 36, 'title'],
   ['Apertura', 12, 'date'], ['Cierre', 12, 'date'], ['Vigencia total', 10, 'number'],
   ['Inventario de origen', 16], ['Ubicación topográfica', 23],
  ],
  groups: [['Identificación archivística', 1, 6], ['Fechas y vigencia', 7, 9], ['Localización', 10, 11]],
  metadata: [
   ['Resolución y folio', `${status} · ${proposal.folio} · ${proposal.records.length} expedientes`],
   ['Área, solicitante y fecha de propuesta', [proposal.area, proposal.requester, displayReportDate(proposal.createdDate)].filter(Boolean).join(' · ')],
   [proposal.decisionReference ? 'Dictamen y fecha' : 'Destino del listado',
    proposal.decisionReference ? `${proposal.decisionReference} · ${displayReportDate(proposal.decisionDate)}` : 'Oficina Central'],
  ],
  rows: proposal.records.map((record, index) => [
   index + 1, record.number, record.classification, record.section,
   [record.code, record.series].filter(Boolean).join(' · '), record.title, reportDate(record.opened),
   reportDate(record.closed), record.retention, record.inventory, record.physicalLocation || 'Sin ubicación registrada',
  ]),
 });
}

export function buildDisposalArchiveWorkbook(records, today, scope) {
 return buildArchivalReport({
  sheetName:'Historial de bajas', institutional:true, title:'Listado histórico de expedientes dados de baja',
  columns:[['Núm.',6,'number'],['Expediente',12],['Clave archivística',20],['Sección documental',19],['Serie documental',23],['Título o asunto',36,'title'],['Apertura',12,'date'],['Cierre',12,'date'],['Fecha de baja',12,'date'],['Área',22],['Inventario de origen',16],['Ubicación topográfica',23]],
  groups:[['Identificación archivística',1,6],['Fechas de control',7,9],['Área y localización',10,12]],
  metadata:[['Fecha de corte',displayReportDate(today)],['Alcance',scope],['Expedientes',records.length]],
  rows:records.map((r,i)=>[i+1,r.recordNumber,r.archiveClassificationCode,r.cadidoSectionName||r.cadidoSectionId,[r.cadidoCode,r.cadidoSeriesName].filter(Boolean).join(' · '),r.title,reportDate(r.openDate),reportDate(r.closeDate),reportDate((r.recordDeletedAt||r.inventoryDeletedAt||'').slice(0,10)),r.areaName||r.areaId,r.inventoryId,[r.archiveZone,r.room,r.shelf&&'Estante '+r.shelf,r.level&&'Nivel '+r.level,r.physicalSection,r.position,r.locationBox&&'Caja '+r.locationBox].filter(Boolean).join(' · ')])
 });
}
