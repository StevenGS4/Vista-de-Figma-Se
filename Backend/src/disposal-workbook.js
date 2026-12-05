import { buildArchivalReport, displayReportDate, reportDate } from './archival-report-workbook.js';

export function buildDisposalWorkbook(proposal) {
 const status = { BAJA: 'Baja definitiva', NO_PROCEDE: 'No procede', PROPUESTA: 'Propuesta de baja' }[proposal.status];
 return buildArchivalReport({
  sheetName: 'Baja documental',
  title: proposal.status === 'BAJA' ? 'Listado de expedientes dados de baja' : 'Listado de baja documental',
  columns: [
   ['Núm.', 6, 'number'], ['Expediente', 14], ['Clave archivística', 25], ['Sección documental', 23],
   ['Serie documental', 25], ['Título o asunto', 31, 'title'],
   ['Apertura', 12, 'date'], ['Cierre', 12, 'date'], ['Vigencia total', 11, 'number'],
   ['Inventario de origen', 21], ['Ubicación topográfica', 31],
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
