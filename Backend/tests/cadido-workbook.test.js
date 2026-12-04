import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { cadidoTemplate, readCadidoFile, readManualCadido } from '../src/cadido-workbook.js';

test('una nueva edición requiere vigencias y valores documentales reconocidos por serie', async () => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await cadidoTemplate());
  const sheet = workbook.getWorksheet('CADIDO');
  const row = sheet.addRow(['1C.6', 'Decretos', 'Legislación', 0, 5, 'Administrativo, TECNICO']);
  const encode = async () => Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64');

  assert.deepEqual(await readCadidoFile(await encode(), {complete:true}), [
    {code:'1C.6',name:'Decretos',section:'Legislación',at:0,ac:5,documentaryValues:['Administrativo','Técnico']},
  ]);
  row.getCell(6).value = '';
  await assert.rejects(readCadidoFile(await encode(), {complete:true}), /valores documentales/);
  row.getCell(6).value = 'Inventado';
  await assert.rejects(readCadidoFile(await encode(), {complete:true}), /valores documentales/);
});

test('la guía trae ejemplos compatibles y la hoja CADIDO se descarga vacía', async () => {
 const workbook = new ExcelJS.Workbook();
 const template = await cadidoTemplate();
 await workbook.xlsx.load(template);
 const sheet = workbook.getWorksheet('CADIDO');
 const guide = workbook.getWorksheet('Guía');

 assert.equal(sheet.rowCount, 1);
 assert.match(guide.getCell('B16').text, /sepáralos con coma/);
 await assert.rejects(readCadidoFile(Buffer.from(template).toString('base64'), {complete:true}), /Agrega al menos una serie/);

 for (const row of [6,7]) sheet.addRow(guide.getRow(row).values.slice(1));
 const imported = await readCadidoFile(Buffer.from(await workbook.xlsx.writeBuffer()).toString('base64'), {complete:true});
 assert.deepEqual(imported.map(row => [row.code, row.at, row.ac, row.documentaryValues]), [
  ['1C.11', 2, 5, ['Legal']],
  ['1C.12', 0, 4, ['Administrativo','Técnico','Contable']],
 ]);
});

test('la captura manual valida ambos plazos, valores y códigos únicos',()=>{
 const row={code:'1c.11',name:'Convenios',section:'Legislación',at:'0',ac:'4',documentaryValues:['Legal','Técnico']};
 assert.deepEqual(readManualCadido([row]),[
  {code:'1C.11',name:'Convenios',section:'Legislación',at:0,ac:4,documentaryValues:['Legal','Técnico']},
 ]);
 assert.throws(()=>readManualCadido([row,row]),/duplicado/);
 assert.throws(()=>readManualCadido([{...row,ac:''}]),/plazos/);
 assert.throws(()=>readManualCadido([{...row,documentaryValues:[]}]),/valores documentales/);
});
