import ExcelJS from 'exceljs';
import { safeCell } from './export-policy.js';

const reportColors = {
 brand: 'FF143F36', green: 'FF205B4D', gold: 'FFC6A15B', ink: 'FF20332D',
 muted: 'FF496358', pale: 'FFE7F0EA', stripe: 'FFF2F6F3', line: 'FFD1DED5', white: 'FFFFFFFF',
};
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const statusPalette = {
 Vencido: ['FFF8E4E9', 'FF812240'],
 'No entregado': ['FFF8E4E9', 'FF812240'],
 'Próximo a vencer': ['FFFFF0CD', 'FF6A4C12'],
 Activo: ['FFE0EEE6', 'FF184E3B'],
 Devuelto: ['FFE6EDF3', 'FF304D64'],
};

export function reportDate(value) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return null;
 const date = new Date(value + 'T00:00:00Z');
 return Number.isFinite(date.getTime()) ? date : null;
}

export function displayReportDate(value) {
 return reportDate(value) ? value.split('-').reverse().join('/') : '—';
}

export function buildArchivalReport({ sheetName, title, columns, groups, metadata, rows, institutional = false, signatures = [], loanStyle = false }) {
 const colors = institutional ? {brand:'FF611232',green:'FF611232',gold:'FFA57F2C',ink:'FF242424',muted:'FF56514B',pale:'FFECE5D8',stripe:'FFF8F6F2',line:'FFD7D0C5',white:'FFFFFFFF'} : loanStyle ? {brand:'FF173F43',green:'FF28636A',gold:'FFC5A46D',ink:'FF23383C',muted:'FF52676B',pale:'FFE4ECEC',stripe:'FFF4F7F7',line:'FFD2DDDF',white:'FFFFFFFF'} : reportColors;
 const workbook = new ExcelJS.Workbook();
 workbook.creator = 'SEMARNAT Nayarit';
 workbook.title = title;
 const sheet = workbook.addWorksheet(sheetName, {
  views: [{ state: 'frozen', xSplit: 2, ySplit: 7, showGridLines: false, zoomScale: 90 }],
  pageSetup: {
   orientation: 'landscape', paperSize: 5, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
   printTitlesRow: '6:7', margins: { left: .25, right: .25, top: .35, bottom: .35, header: .15, footer: .15 },
  },
  headerFooter: { oddFooter: '&LSEMARNAT Nayarit &R&P / &N' },
 });
 sheet.columns = columns.map(([, width]) => ({ width }));

 function band(row, first, last, value, { background, foreground, size, bold = true, center = false }) {
  if (first !== last) sheet.mergeCells(row, first, row, last);
  const cell = sheet.getCell(row, first);
  cell.value = safeCell(value);
  cell.fill = fill(background);
  cell.font = { name: 'Calibri', size, bold, color: { argb: foreground } };
  cell.alignment = { vertical: 'middle', horizontal: center ? 'center' : 'left', indent: center ? 0 : 1, wrapText: true };
 }

 band(1, 1, columns.length, 'SEMARNAT  /  OFICINA DE REPRESENTACIÓN EN NAYARIT',
  { background: colors.brand, foreground: colors.white, size: 10 });
 band(2, 1, columns.length, title, { background: institutional || loanStyle ? colors.white : colors.green, foreground: institutional || loanStyle ? colors.brand : colors.white, size: 19 });
 band(3, 1, columns.length, '', { background: colors.gold, foreground: colors.ink, size: 8 });

 const blocks = [[1, 3], [4, 7], [8, columns.length]];
 metadata.forEach(([label, value], index) => {
  const [first, last] = blocks[index];
  band(4, first, last, label.toUpperCase(), { background: colors.pale, foreground: colors.muted, size: 9 });
  band(5, first, last, value, { background: colors.stripe, foreground: colors.ink, size: 11 });
 });
 groups.forEach(([label, first, last]) => {
  band(6, first, last, label.toUpperCase(),
   { background: loanStyle ? ({1:'FF173F43',4:'FF28636A',8:'FF80683F',11:'FF465C68'}[first] || colors.green) : institutional && first === 7 ? 'FF806023' : institutional && first === 10 ? 'FF235B4E' : colors.green, foreground: colors.white, size: 9, center: true });
 });
 (loanStyle ? [24,38,4,20,32,25,34] : institutional ? [23, 34, 4, 20, 48, 23, 34] : [19, 32, 3, 16, 28, 21, 27]).forEach((height, index) => { sheet.getRow(index + 1).height = height; });

 const header = sheet.getRow(7);
 header.values = columns.map(([label]) => label);
 header.eachCell(cell => {
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: colors.ink } };
  cell.fill = fill(colors.pale);
  cell.alignment = { vertical: 'middle', horizontal: institutional || loanStyle ? 'center' : 'left', wrapText: true };
  cell.border = { bottom: { style: 'thin', color: { argb: colors.green } } };
 });

 rows.forEach((values, index) => {
  const row = sheet.addRow(values.map(value => value instanceof Date ? value : safeCell(value)));
  const lines = values.map((value, column) => value instanceof Date ? 1 : String(value ?? '')
   .split(/\r?\n/).reduce((sum, text) => sum + Math.max(1, Math.ceil(text.length / (columns[column][1] - 2))), 0));
  row.height = Math.min(400, Math.max(23, Math.max(...lines) * 12 + 8));
  row.eachCell({ includeEmpty: true }, (cell, column) => {
   const [, , type] = columns[column - 1];
   const status = type === 'status' && statusPalette[cell.value];
   cell.font = { name: 'Calibri', size: 10, bold: type === 'title' || Boolean(status),
    color: { argb: status ? status[1] : colors.ink } };
   cell.fill = fill(status ? status[0] : index % 2 ? colors.stripe : colors.white);
   cell.alignment = { vertical: 'middle', horizontal: ['date', 'number', 'status'].includes(type) ? 'center' : 'left', wrapText: true };
   cell.border = { bottom: { style: institutional || loanStyle ? 'thin' : 'hair', color: { argb: colors.line } }, ...(institutional || loanStyle ? {right:{style:'hair',color:{argb:colors.line}}} : {}) };
   if (type === 'date') cell.numFmt = 'dd/mm/yyyy';
  });
 });

 sheet.autoFilter = { from: { row: 7, column: 1 }, to: { row: sheet.rowCount, column: columns.length } };
 if (institutional) {
  const total = sheet.rowCount + 1;
  band(total, 1, columns.length, 'TOTAL DE EXPEDIENTES: ' + rows.length, {background:colors.brand,foreground:colors.white,size:11});
  sheet.getRow(total).height = 24;
  sheet.pageSetup.printTitlesRow = '1:7';
  sheet.pageSetup.paperSize = 9;
 }
 if (loanStyle) {
  const total=sheet.rowCount+1;
  band(total,1,columns.length,'TOTAL DE EXPEDIENTES DEL LISTADO: '+rows.length,{background:colors.brand,foreground:colors.white,size:11});
  sheet.getRow(total).height=26;
  sheet.pageSetup.printTitlesRow='1:7';
  sheet.properties.tabColor={argb:colors.green};
 }
 if (signatures.length === 2 && columns.length === 11) {
  const start = sheet.rowCount + 2;
  const blocks = [[2,5],[7,10]];
  signatures.forEach(([role,person], index) => {
   const [first,last] = blocks[index];
   band(start,first,last,role.toUpperCase(),{background:colors.pale,foreground:colors.brand,size:10,center:true});
   sheet.mergeCells(start+1,first,start+2,last);
   const space=sheet.getCell(start+1,first);
   space.fill=fill(colors.white);
   space.border={bottom:{style:'thin',color:{argb:colors.brand}}};
   band(start+3,first,last,person || 'Nombre no registrado',{background:colors.white,foreground:colors.ink,size:11,center:true});
   band(start+4,first,last,'Nombre y firma',{background:colors.white,foreground:colors.muted,size:9,bold:false,center:true});
  });
  [22,26,26,32,18].forEach((height,index)=>{sheet.getRow(start+index).height=height;});
 }
 sheet.pageSetup.printArea = `A1:${sheet.getColumn(columns.length).letter}${sheet.rowCount}`;
 return workbook;
}

export function buildLoanSummaryWorkbook({ today, requestedState, rows }) {
 return buildArchivalReport({
  sheetName: 'Concentrado',
  loanStyle: true,
  title: 'Concentrado de préstamos y devoluciones',
  columns: [
   ['Folio de préstamo', 18], ['Solicitante', 26], ['Área solicitante', 23], ['Inventario de origen', 17],
   ['Núm. expediente', 12], ['Nombre del expediente', 38, 'title'], ['Ubicación al prestar', 25],
   ['Préstamo', 12, 'date'], ['Vencimiento', 13, 'date'], ['Devolución', 12, 'date'],
   ['Estado', 19, 'status'], ['Condición al entregar', 19], ['Condición al recibir', 19],
  ],
  groups: [['Préstamo y solicitante', 1, 3], ['Expediente y resguardo', 4, 7],
   ['Fechas de control', 8, 10], ['Estado y condición física', 11, 13]],
  metadata: [['Fecha de corte', displayReportDate(today)], ['Estado consultado', requestedState], ['Expedientes del listado', rows.length]],
  rows,
 });
}
