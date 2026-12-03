import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { seriesInventoryHeader } from '../src/series-inventory-header.js';
import { makeOfficialTemplateWorkbook } from '../src/template-workbooks.js';
import { makeConcentrationInventoryWorkbook } from '../src/inventory-report-workbooks.js';
import { makeInventoryWorkbook,makeTransferWorkbook } from '../src/export-workbooks.js';

const sample={
 inventoryId:'INV-TEST',recordNumber:'EXP-0001',consecutive:'1',cadidoCode:'DEMO-1C.1',
 title:'=SUM(1,2)',description:'Asunto de prueba',areaId:'AR-002',
 administrativeUnit:'Unidad de demostración',responsible:'Responsable de prueba',
 responsiblePosition:'Jefatura',fund:'SEMARNAT',
 inventoryDate:'2026-11-12',openDate:'2026-11-10',closeDate:'',boxNumber:'CAJA-1',
 filesCount:'1',foliosCount:'32',supportType:'Mixto',
 documentaryValues:['Administrativo','Legal'],currentValidity:'2',
 concentrationValidity:'3',totalValidity:'5',archiveZone:'Bodega A',
 room:'Sala 1',shelf:'2',level:'1',physicalSection:'3',position:'C-01',
 locationBox:'CAJA-1',archiveAddress:'Dirección de prueba',
 locationNotes:'',observations:'',availability:'En archivo',
 transferReference:'',transferAcceptedDate:'',cadidoSectionId:'SEC-DEMO-01'
};
async function reload(book){
 const out=await book.xlsx.writeBuffer();
 const next=new ExcelJS.Workbook();await next.xlsx.load(out);return next;
}
test('copia los encabezados y las dos pestañas del formato aportado',async()=>{
 const wb=await reload(makeInventoryWorkbook([sample],'tramite'));
 assert.deepEqual(wb.worksheets.map(s=>s.name),['INVENTARIO A.T.','INSTRUCTIVO LLENADO A.T.']);
 const sh=wb.worksheets[0];
 assert.equal(sh.getCell('G2').value,'SECRETARÍA DE MEDIO AMBIENTE Y RECURSOS NATURALES');
 assert.equal(sh.getCell('G3').value,'INVENTARIO DOCUMENTAL ARCHIVO DE TRÁMITE');
 assert.equal(sh.getCell('B21').value,'N°. CONSECUTIVO');
 assert.equal(sh.getCell('L22').value,'FÍSICO');
 assert.equal(sh.getCell('M22').value,'ELECTRÓNICO');
 assert.equal(sh.getCell('N22').value,'A');
 assert.equal(sh.getCell('Q22').value,'C');
 assert.equal(sh.getCell('R22').value,'A.T.');
 assert.equal(sh.getCell('S22').value,'A.C.');
 assert.equal(sh.getCell('T22').value,'TOTAL DE AÑOS');
});
test('filas en misma posición que el formato, X de valores y fórmulas neutralizadas',async()=>{
 const wb=await reload(makeInventoryWorkbook([sample],'tramite'));
 const sh=wb.worksheets[0];
 assert.equal(sh.getCell('D23').value,'EXP-0001');
 assert.equal(sh.getCell('G23').value,"'=SUM(1,2) — Asunto de prueba");
 assert.equal(sh.getCell('G23').type,ExcelJS.ValueType.String);
 assert.equal(sh.getCell('L23').value,'X');
 assert.equal(sh.getCell('M23').value,'X');
 assert.equal(sh.getCell('N23').value,'X');
 assert.equal(sh.getCell('O23').value,'X');
 assert.equal(sh.getCell('P23').value,'');
 assert.equal(sh.getCell('R23').value,'2');
 assert.equal(sh.getCell('S23').value,'3');
 assert.equal(sh.getCell('T23').value,'5');
 assert.match(String(sh.getCell('B35').value),/1 EXPEDIENTES/);
 const rows=wb.worksheets[1];
 assert.match(String(rows.getCell('A1').value),/INSTRUCTIVO DE LLENADO/);
});
test('transferencia primaria tiene la misma tabla documental, no una fila-resumen',async()=>{
 const wb=await reload(makeTransferWorkbook([sample,{...sample,id:'REG-2',recordNumber:'EXP-0002',consecutive:'2'}]));
 const sh=wb.worksheets[0];
 assert.equal(sh.getCell('G3').value,'INVENTARIO DOCUMENTAL TRANSFERENCIA PRIMARIA');
 assert.equal(sh.getCell('D23').value,'EXP-0001');
 assert.equal(sh.getCell('D24').value,'EXP-0002');
 assert.match(String(sh.getCell('B35').value),/2 EXPEDIENTES/);
});

test('las hojas se numeran automáticamente al exportar 25 expedientes de trámite',async()=>{
 const records=Array.from({length:25},(_,i)=>({...sample,recordNumber:'SEMARNAT.4S.1.'+String(i+1).padStart(3,'0')+'.2022',consecutive:String(i+1)}));
 const wb=await reload(makeInventoryWorkbook(records,'tramite'));
 assert.equal(wb.worksheets.length,4); // 3 hojas de inventario + instructivo
 assert.equal(wb.worksheets[0].getCell('U5').value,'HOJA 1 DE 3');
 assert.equal(wb.worksheets[1].getCell('U5').value,'HOJA 2 DE 3');
 assert.equal(wb.worksheets[2].getCell('U5').value,'HOJA 3 DE 3');
 assert.equal(wb.worksheets[1].getCell('D23').value,'SEMARNAT.4S.1.012.2022');
 assert.equal(wb.worksheets[2].getCell('D25').value,'SEMARNAT.4S.1.025.2022');
 for(const sh of wb.worksheets.slice(0,3))
  assert.match(String(sh.getCell('B35').value),/25 EXPEDIENTES/);
});
test('cada inventario reinicia sus hojas y mantiene el formato de transferencia',async()=>{
 const group1=Array.from({length:12},(_,i)=>({...sample,inventoryId:'INV-A',recordNumber:'A'+i,consecutive:String(i+1)}));
 const group2=Array.from({length:2},(_,i)=>({...sample,inventoryId:'INV-B',recordNumber:'B'+i,consecutive:String(i+1)}));
 const wb=await reload(makeTransferWorkbook([...group1,...group2]));
 assert.equal(wb.worksheets.length,4);
 assert.equal(wb.worksheets[0].getCell('U5').value,'HOJA 1 DE 2');
 assert.equal(wb.worksheets[1].getCell('U5').value,'HOJA 2 DE 2');
 assert.equal(wb.worksheets[2].getCell('U5').value,'HOJA 1 DE 1');
});

test('exporta por separado el número de expediente y su clave de clasificación',async()=>{
 const record={...sample,recordNumber:'EXP-2026-018',cadidoCode:'1C.15',
  archiveClassificationCode:'SEMARNAT.1C.15.001.2026'};
 const wb=await reload(makeInventoryWorkbook([record],'tramite'));
 const sheet=wb.worksheets[0];
 assert.equal(sheet.getCell('D23').value,'EXP-2026-018');
 assert.equal(sheet.getCell('E23').value,'SEMARNAT.1C.15.001.2026');
});

test('una serie reúne expedientes de distintos inventarios en una sola hoja por etapa',async()=>{
 const records=Array.from({length:20},(_,index)=>({
  ...sample,
  inventoryId:index<10?'INV-A':'INV-B',
  areaName:index<10?'Área A':'Área B',
  cadidoCode:'1C.6',
  cadidoSeriesName:'Decretos',
  archiveClassificationCode:'SEMARNAT.1C.6.'+String(index+1).padStart(3,'0')+'.2026',
  recordNumber:'DECRETO-'+(index+1),
  title:'Decreto '+(index+1),
  concentrationData:{access:'P',tradition:'AMBAS',m:'M-1',n:'N-1',p:'P-1'},
 }));
 const header=seriesInventoryHeader(records);
 assert.equal(header.areaName,'Área A · Área B');
 const tramite=await reload(await makeOfficialTemplateWorkbook(records,'tramite',undefined,header));
 assert.equal(tramite.worksheets.length,1);
 const values=tramite.worksheets[0].getColumn('E').values;
 assert.ok(values.includes(records[0].archiveClassificationCode));
 assert.ok(values.includes(records[19].archiveClassificationCode));
 const concentration=await reload(makeConcentrationInventoryWorkbook(records,header));
 assert.equal(concentration.worksheets.length,1);
 const sheet=concentration.worksheets[0];
 assert.equal(sheet.getCell('C10').value,'DECRETO-1');
 assert.equal(sheet.getCell('C29').value,'DECRETO-20');
 assert.deepEqual(sheet.getRow(29).values.slice(16,24),['X','','','X','X','M-1','N-1','P-1']);
});

test('concentración incluye la ubicación física solo cuando se solicita',async()=>{
 const located={...sample,locationNotes:'Colocada al frente'};
 const unlocated={...sample,recordNumber:'EXP-0002',archiveZone:'',room:'',shelf:'',level:'',physicalSection:'',position:'',locationNotes:''};
 const records=[located,unlocated];
 const header=seriesInventoryHeader(records);
 const normal=(await reload(makeConcentrationInventoryWorkbook(records,header))).worksheets[0];
 assert.equal(normal.columnCount,24);
 const book=await reload(makeConcentrationInventoryWorkbook(records,header,{includePhysicalLocation:true}));
 assert.equal(book.worksheets.length,1);
 const sheet=book.worksheets[0];
 assert.equal(sheet.getCell('AE8').value,'Observaciones de ubicación');
 assert.equal(sheet.getCell('B10').value,'CAJA-1');
 assert.deepEqual(sheet.getRow(10).values.slice(25,32),['Bodega A','Sala 1','2','1','3','C-01','Colocada al frente']);
 assert.equal(sheet.getCell('AE11').value,'');
});

test('la relación por serie identifica a los firmantes en los recuadros de abajo',async()=>{
 const records=[
  ...Array.from({length:15},(_,i)=>({...sample,recordNumber:'A'+i,cadidoCode:'1C.6',inventoryCreatorName:'Elena Ruiz'})),
  {...sample,cadidoCode:'1C.7',inventoryCreatorName:'Daniel López'},
 ];
 const book=await reload(await makeOfficialTemplateWorkbook(records,'transferencia',{
  perSeries:true,manager:'María Díaz',reviewer:'Ana Pérez',
 }));
 assert.equal(book.worksheets.length,2);
 const expected=[['Elena Ruiz',3],['Daniel López',0]];
 for(const [index,sheet] of book.worksheets.entries()){
  const [author,extra]=expected[index];
  for(const [column,header,caption] of [
   ['B','ELABORÓ',author+'\nÁrea generadora'],
   ['G','REVISÓ','María Díaz\nJefatura'],
   ['J','VALIDÓ','María Díaz\nJefatura'],
   ['U','AUTORIZÓ','Ana Pérez\nAdministrador / Coordinador'],
  ]){
   assert.equal(sheet.getCell(column+(40+extra)).value,header);
   assert.equal(sheet.getCell(column+(41+extra)).value,null);
   assert.equal(sheet.getCell(column+(47+extra)).value,caption);
   assert.equal(sheet.getCell(column+(49+extra)).master.address,column+(47+extra));
  }
 }
});
