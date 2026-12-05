import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_HOST ||= 'localhost';
process.env.DB_USER ||= 'test';
process.env.DB_NAME ||= 'test';
process.env.JWT_SECRET ||= 'test-placeholder-with-at-least-32-characters';

const {readLoans,readOverdueLoanReports}=await import('../src/loans.js');

test('carga 1,000 préstamos en tres consultas y conserva expedientes, devoluciones e historial',async()=>{
 const headers=Array.from({length:1000},(_,index)=>({
  id:1000-index,folio:'PRE-'+(1000-index),estado:'ACTIVO',
  ...(index===0?{overdueReportComment:"Comentario del encargado",deliveryAudit:JSON.stringify({sourceLocations:{'REG-1000':'Sótano · Estante 2'}})}:{})
 }));
 const ids=headers.map(row=>row.id);
 let calls=0;
 const db={execute:async(sql,args)=>{
  calls++;
  if(calls===1){
   assert.match(sql,/WHERE p.estado='ACTIVO' OR p.id >=/);
   assert.match(sql,/SELECT id FROM prestamos ORDER BY id DESC LIMIT 2000/);
   assert.ok(sql.includes("JSON_EXTRACT(r.detalle,'$.reason')"));
   return [headers];
  }
  assert.deepEqual(args,ids);
  if(calls===2)return [[
   ...ids.map(id=>({prestamo_id:String(id),expediente_id:id,numero_expediente:'EXP-'+id})),
   {prestamo_id:1000,expediente_id:1001,returnedDate:'2026-11-26',returnedBy:'Encargado',observaciones_devolucion:'Estado al recibir: Buen estado. Recibido físicamente por: Encargado'},
  ]];
  if(calls===3)return [[{prestamo_id:1000,id:42,expediente_id:1001,accion:'DEVOLUCION',moveDate:'2026-11-26'}]];
  assert.fail('Consulta inesperada');
 }};
 const loans=await readLoans(db);
 assert.equal(calls,3);
 assert.deepEqual(loans.map(loan=>loan.id),ids.map(id=>'LOAN-'+id));
 assert.deepEqual(loans[0].recordIds,['REG-1000']);
 assert.equal(loans[0].overdueReportComment,"Comentario del encargado");
 assert.equal(loans[1].overdueReportComment,null);
 assert.equal(loans[0].items[0].sourceLocation,'Sótano · Estante 2');
 assert.equal(loans[1].items[0].sourceLocation,null);
 assert.deepEqual(loans[0].deliveredRecordIds,['REG-1000','REG-1001']);
 assert.equal(loans[0].returnReceivedBy,'Encargado');
 assert.equal(loans[0].history[0].type,'Devolución');
 assert.equal(loans[0].history[0].recordId,'REG-1001');
 assert.equal(loans[0].items.find(item=>item.id==='REG-1001').condition,'GOOD');
 assert.deepEqual(loans[1].history,[]);
 assert.equal(loans[999].items[0].number,'EXP-1');
});

test('una bandeja vacía no consulta expedientes ni movimientos',async()=>{
 let calls=0;
 assert.deepEqual(await readLoans({execute:async()=>{calls++;return [[]];}}),[]);
 assert.equal(calls,1);
});

test('el aviso del solicitante muestra los pendientes actuales en lugar de la lista original',async()=>{
 const original={date:'2026-12-04',reason:'No se entregaron a tiempo',items:[{title:'Ya devuelto'},{title:'Pendiente'}]};
 const db={execute:async(sql,args)=>{
  if(sql.includes('AS reportData')){
   assert.deepEqual(args,['REPORTE_TARDANZA',42]);
   return [[{id:'313',loanId:'11',loanStatus:'ACTIVO',reportData:original}]];
  }
  assert.match(sql,/p\.solicitante_usuario_id=\?/);
  assert.match(sql,/pe\.devuelto_en IS NULL/);
  assert.deepEqual(args,[42,'REPORTE_TARDANZA']);
  return [[{loanId:'11',title:'Pendiente',number:'24'}]];
 }};
 const [report]=await readOverdueLoanReports(42,db);
 assert.deepEqual(report.pendingItems,[{title:'Pendiente',number:'24'}]);
 assert.equal(report.reason,original.reason);
 assert.equal(report.items,undefined);
});
