import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { cadidoTemplate, readCadidoFile } from '../src/cadido-workbook.js';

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
