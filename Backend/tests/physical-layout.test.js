import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_HOST ||= '127.0.0.1';
process.env.DB_USER ||= 'tests';
process.env.DB_NAME ||= 'tests';
process.env.JWT_SECRET ||= 'secret-used-for-local-unit-tests-only';

const {pool}=await import('../src/config/database.js');
test.after(()=>pool.end());

const {requirePhysicalDestination,lockPhysicalLayout}=await import('../src/physical-layout.js');
const mock={query:async sql=>{
 if(sql.includes('SELECT DISTINCT'))return [[{archiveZone:'Archivo',room:'Sala anterior'}]];
 assert.match(sql,/FOR UPDATE$/);
 return [[{salas:'[]'}]];
}};
const address={archiveZone:'Archivo de concentración',room:'Sótano',shelf:2,level:1,physicalSection:3};

test('el catálogo inicial conserva ubicaciones de Sótano y salas registradas',async()=>{
 assert.deepEqual(await lockPhysicalLayout(mock),[]);
 await requirePhysicalDestination(mock,[],{...address});
 await requirePhysicalDestination(mock,[],{...address,archiveZone:'Archivo',room:'Sala anterior'});
 await assert.rejects(requirePhysicalDestination(mock,[],{...address,room:'Sala inexistente'}),{status:409});
});

test('una sala configurada admite un quinto nivel y rechaza estantes, niveles y secciones retirados',async()=>{
 const configured=[{archiveZone:address.archiveZone,room:address.room,shelves:{2:{5:[1,3]}}}];
 const next={...address,level:5,room:'sotano'};
 await requirePhysicalDestination(mock,configured,next);
 assert.equal(next.room,'Sótano');
 for(const invalid of [{shelf:1},{level:1},{physicalSection:2}]){
  await assert.rejects(requirePhysicalDestination(mock,configured,{...next,...invalid}),{status:409});
 }
});
