import { planArchiveNumbers, planRowNumbers, resequenceRows } from '../src/tramite-resequence.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {codeFor,parseArchiveNumber,allocateNumbers} from '../src/archive-numbering.js';

test('clave de clasificación SEMARNAT serie consecutivo anual',()=>{
 assert.equal(codeFor('4S.1',1,2022),'SEMARNAT.4S.1.001.2022');
 assert.equal(codeFor('11C.20',12,2024),'SEMARNAT.11C.20.012.2024');
 assert.equal(codeFor('4S.1',1000,2022),'SEMARNAT.4S.1.1000.2022');
 assert.deepEqual(parseArchiveNumber('SEMARNAT.4S.1.001.2022','4S.1'),{index:1,year:2022});
 assert.equal(parseArchiveNumber('SEMARNAT.4S.2.001.2022','4S.1'),null);
 assert.equal(parseArchiveNumber('SEMARNAT.4S.1.01.2022','4S.1'),null);
});
test('mismo código: 001 002 003 por año y reinicio anual',()=>{
 const allocated=allocateNumbers([],[
  {id:'DRAFT-1',recordYear:'2022'},
  {id:'DRAFT-2',recordYear:'2022'},
  {id:'DRAFT-3',recordYear:'2023'}
 ],'4S.1');
 assert.deepEqual(allocated,['SEMARNAT.4S.1.001.2022','SEMARNAT.4S.1.002.2022','SEMARNAT.4S.1.001.2023']);
});
test('siguiente disponible desde MySQL; expedientes existentes no se renumeran',()=>{
 const allocated=allocateNumbers([
  'SEMARNAT.4S.1.001.2022','SEMARNAT.4S.1.003.2022',
  'SEMARNAT.4S.1.001.2023','SEMARNAT.4S.2.999.2022'
 ],[
  {id:'REG-25',recordYear:'2022'},
  {id:'DRAFT-5',recordYear:'2022'},
  {id:'DRAFT-6',recordYear:'2023'}
 ],'4S.1');
 assert.deepEqual(allocated,[null,'SEMARNAT.4S.1.004.2022','SEMARNAT.4S.1.002.2023']);
});
test('no permite años o series inválidas',()=>{
 assert.throws(()=>codeFor('4S.1',0,2022));
 assert.throws(()=>allocateNumbers([],[{id:'DRAFT-1',recordYear:'1800'}],'4S.1'),/año válido/);
});

test('el número de expediente del usuario queda independiente de la clave CADIDO calculada',()=>{
 const rows=[{id:'DRAFT-1',recordNumber:'EXP-2026-ABC',recordYear:'2026'}];
 const codes=allocateNumbers([],rows,'1C.15');
 assert.deepEqual(codes,['SEMARNAT.1C.15.001.2026']);
 assert.equal(rows[0].recordNumber,'EXP-2026-ABC');
});

test('reclasifica expedientes existentes según el máximo del año de destino',()=>{
 const codes=['SEMARNAT.4S.1.001.2023','SEMARNAT.4S.1.002.2023','SEMARNAT.4S.1.003.2023'];
 const originals=new Map([['REG-1',2023],['REG-2',2023],['REG-3',2023],['REG-4',2025]]);
 assert.deepEqual(allocateNumbers(codes,[
  {id:'REG-1',recordYear:'2024'},
  {id:'REG-2',recordYear:'2024'},
  {id:'REG-3',recordYear:'2023'},
  {id:'REG-4',recordYear:'2023'},
  {id:'DRAFT-1',recordYear:'2025'},
 ],'4S.1',originals),[
  'SEMARNAT.4S.1.001.2024','SEMARNAT.4S.1.002.2024',null,
  'SEMARNAT.4S.1.004.2023','SEMARNAT.4S.1.001.2025',
 ]);
});


test('la reserva compacta el inventario y la devolución repone el orden original',async()=>{
 const rows=[
  {id:1,consecutivo:1,orden_tramite:null,inactive:1},
  {id:2,consecutivo:2,orden_tramite:null,inactive:0},
  {id:3,consecutivo:3,orden_tramite:null,inactive:0},
 ];
 const conn={async execute(sql,params){
  if(sql.trimStart().startsWith('SELECT'))return [structuredClone(rows)];
  const row=rows.find(row=>row.id===params.at(-1));
  if(sql.includes('COALESCE')){
   row.orden_tramite??=row.consecutivo;
   if(params.length===2)row.consecutivo=params[0];
  }else{[row.orden_tramite,row.consecutivo]=params;}
  assert.equal(new Set(rows.map(row=>row.consecutivo)).size,rows.length);
 }};
 await resequenceRows(conn,9);
 assert.deepEqual(planRowNumbers(rows).map(({row})=>[row.id,row.consecutivo]),[[2,1],[3,2]]);
 assert.equal(rows[0].orden_tramite,1);
 rows[0].inactive=0;
 await resequenceRows(conn,9);
 assert.deepEqual(rows.map(row=>row.consecutivo),[1,2,3]);
});

test('compactar una serie no reasigna una clave reservada ni cambia el año',()=>{
 const rows=[
  {id:1,codigo_clasificacion:'SEMARNAT.1C.6.001.2026',fixed:1},
  {id:2,codigo_clasificacion:'SEMARNAT.1C.6.003.2026'},
  {id:3,codigo_clasificacion:'SEMARNAT.1C.6.004.2025'},
 ];
 assert.deepEqual(planArchiveNumbers(rows,'1C.6',new Set([2026])).map(change=>[change.row.id,change.code]),[
  [2,'SEMARNAT.1C.6.002.2026'],
 ]);
});
