import test from 'node:test';
import assert from 'node:assert/strict';
import { roleNames } from '../src/auth-policy.js';

process.env.DB_HOST ||= 'localhost';
process.env.DB_USER ||= 'test';
process.env.DB_NAME ||= 'test';
const { pool } = await import('../src/config/database.js');
const { noticeScope, recordSessionActivity, saveNotices, staffNotices } = await import('../src/profile-activity.js');

test('el historial se limita al rol asignado y a su área',()=>{
 const user={areaId:'AREA-1',roles:[roleNames.JEFE_AREA]};
 assert.equal(noticeScope(user,roleNames.JEFE_AREA),roleNames.JEFE_AREA+'|AREA-1');
 assert.throws(()=>noticeScope(user,roleNames.ADMIN),{status:403});
 assert.throws(()=>noticeScope({...user,mustChangePassword:true},roleNames.JEFE_AREA),{status:403});
});

test('actualizar el contenido del aviso conserva la marca de lectura',async t=>{
 const calls=[];
 t.mock.method(pool,'execute',async(sql,args)=>{calls.push({sql,args});return [];});
 await saveNotices(7,[['',[{id:'requester-loan-1',title:'Préstamo'}]]]);
 assert.equal(calls.length,1);
 assert.match(calls[0].sql,/ON DUPLICATE KEY UPDATE contenido=VALUES\(contenido\)/);
 assert.doesNotMatch(calls[0].sql,/revisada_en/);
 assert.deepEqual(calls[0].args.slice(0,3),[7,'','requester-loan-1']);
});

test('una actividad reanuda o inicia otro periodo en la misma sesión según la pausa',async t=>{
 let comparison;
 let calls=[];
 let closed=false;
 t.mock.method(pool,'getConnection',async()=>({
  async beginTransaction(){},async rollback(){},async commit(){},release(){},
  async execute(sql,args){
   calls.push({sql,args});
   if(sql.includes('FROM sesiones'))return [closed?[]:[{id:5}]];
   if(sql.includes('TIMESTAMPDIFF'))return [comparison==null?[]:[{id:20,gap:comparison}]];
   return [{affectedRows:1}];
  },
 }));
 const auth={user:{id:8},sessionId:5};
 assert.equal(await recordSessionActivity(auth),true);
 assert.match(calls.at(-1).sql,/INSERT INTO usuario_actividad_sesion/);
 assert.deepEqual(calls.at(-1).args,[8,5]);
 comparison=60;
 assert.equal(await recordSessionActivity(auth),true);
 assert.match(calls.at(-1).sql,/UPDATE usuario_actividad_sesion/);
 comparison=301;
 assert.equal(await recordSessionActivity(auth),true);
 assert.match(calls.at(-1).sql,/INSERT INTO usuario_actividad_sesion/);
 calls=[];
 closed=true;
 assert.equal(await recordSessionActivity(auth),false);
 assert.equal(calls.length,1);
});

test('control archivístico y administración reciben un aviso por préstamo con los expedientes faltantes',async t=>{
 const dueDate='2026-11-10';
 const items=[
  {recordId:'18',title:'Expediente A',location:'Sala 1 · Estante 2'},
  {recordId:'19',title:'Expediente B',location:null},
 ];
 t.mock.method(pool,'execute',async sql=>{
  if(!sql.includes('pe.devuelto_en IS NULL'))return [[]];
  assert.match(sql,/p.fecha_prevista<DATE_SUB\(\?,INTERVAL 15 DAY\)/);
  return [items.map(item=>({loanId:3,folio:'PRE-3',dueDate,...item}))];
 });
 for(const role of [roleNames.PRESTAMOS,roleNames.ADMIN,roleNames.PERSONAL]){
  const notices=await staffNotices({id:7,areaId:'AREA-1'},role);
  const missing=notices.filter(notice=>notice.missingLoan);
  if(role===roleNames.PERSONAL){
   assert.deepEqual(missing,[]);
   continue;
  }
  assert.equal(missing.length,1);
  assert.equal(missing[0].date,'2026-11-25');
  assert.deepEqual(missing[0].missingLoan,{folio:'PRE-3',dueDate,active:true,items});
 }
});
