import ExcelJS from 'exceljs';
import { safeCell } from './export-policy.js';

const green = 'FF205B4D';
const ink = 'FF20332D';
const white = 'FFFFFFFF';
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

export function buildDisposalWorkbook(proposal) {
 const book = new ExcelJS.Workbook();
 book.creator = 'SEMARNAT';
 const sheet = book.addWorksheet('Baja documental', {
  views: [{ state: 'frozen', xSplit: 2, ySplit: 6, showGridLines: false }],
  pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
 });
 sheet.pageSetup.printTitlesRow = '1:6';

 const columns = [
  ['Núm.', 8, (_, index) => index + 1],
  ['Expediente', 17, record => record.number],
  ['Clave archivística', 29, record => record.classification],
  ['Sección documental', 31, record => record.section],
  ['Serie documental', 32, record => [record.code, record.series].filter(Boolean).join(' · ')],
  ['Título o asunto', 39, record => record.title],
  ['Apertura', 14, record => record.opened],
  ['Cierre', 14, record => record.closed],
  ['Vigencia total', 14, record => record.retention],
  ['Inventario de origen', 25, record => record.inventory],
  ['Ubicación topográfica', 48, record => record.physicalLocation || 'Sin ubicación registrada'],
 ];
 columns.forEach(([, width], index) => { sheet.getColumn(index + 1).width = width; });
 const add = values => sheet.addRow(values.map(safeCell));

 const status = { BAJA: 'Baja definitiva', NO_PROCEDE: 'No procede', PROPUESTA: 'Propuesta de baja' }[proposal.status];
 sheet.mergeCells('A1:K1');
 const title = sheet.getCell('A1');
 title.value = 'SEMARNAT  |  Baja documental';
 title.fill = fill(green);
 title.font = { name: 'Calibri', size: 20, bold: true, color: { argb: white } };
 title.alignment = { vertical: 'middle', indent: 1 };
 sheet.getRow(1).height = 38;

 for (const [row, left, right] of [
  [2, `${status} · ${proposal.folio}`, `${proposal.recordCount} expedientes`],
  [3, `Área: ${proposal.area}`, `Solicitó: ${proposal.requester}`],
  [4, `Fecha de propuesta: ${proposal.createdDate}`,
   proposal.decisionReference ? `Dictamen: ${proposal.decisionReference} · ${proposal.decisionDate || 'Sin fecha'}` : 'Relación para Oficina Central'],
 ]) {
  for (const [from, to, value] of [['A', 'F', left], ['G', 'K', right]]) {
   sheet.mergeCells(`${from}${row}:${to}${row}`);
   const cell = sheet.getCell(`${from}${row}`);
   cell.value = safeCell(value);
   cell.fill = fill(row === 2 ? 'FFDCECE5' : 'FFF0F5F2');
   cell.font = { name: 'Calibri', size: 11, bold: row === 2, color: { argb: ink } };
   cell.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  }
  sheet.getRow(row).height = 25;
 }

 sheet.getRow(5).height = 8;
 const header = sheet.getRow(6);
 header.values = columns.map(([label]) => label);
 header.height = 28;
 header.eachCell(cell => {
  cell.fill = fill(green);
  cell.font = { name: 'Calibri', bold: true, color: { argb: white } };
  cell.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
 });
 proposal.records.forEach((record, index) => {
  const row = add(columns.map(([, , value]) => value(record, index)));
  const wrappedLines = columns.map(([, width], columnIndex) => {
   const value = String(row.getCell(columnIndex + 1).value ?? '');
   return value.split(/\r?\n/).reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / (width - 4))), 0);
  });
  row.height = Math.min(400, Math.max(30, Math.max(...wrappedLines) * 15 + 10));
  row.eachCell({ includeEmpty: true }, (cell, column) => {
   cell.fill = fill(index % 2 === 0 ? white : 'FFF0F5F2');
   cell.font = { name: 'Calibri', size: 11, color: { argb: ink } };
   cell.alignment = { vertical: 'middle', horizontal: [1, 7, 8, 9].includes(column) ? 'center' : 'left', wrapText: true };
   cell.border = { bottom: { style: 'hair', color: { argb: 'FFD0DED6' } } };
  });
 });
 sheet.autoFilter = `A6:K${sheet.rowCount}`;
 return book;
}
