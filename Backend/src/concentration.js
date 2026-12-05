import { pendingDisposalExists } from './disposal-availability.js';
import { dateInTepic } from './tepic-time.js';
import express from 'express';
import { pool } from './config/database.js';
import { requireAuth, requireAdmin } from './auth.js';
import { lockPhysicalLayout, requirePhysicalDestination } from './physical-layout.js';
import { readRecords } from './tramite.js';
import { concentrationScope,concentrationVisibility,restrictLoanedConcentrationRecord,canEditConcentrationLocation,parseLocation } from './concentration-policy.js';

export const concentrationRouter=express.Router();
concentrationRouter.use(requireAuth);
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
function condition(user,scope){
 if(scope==='GLOBAL')return {sql:"WHERE e.etapa='CONCENTRACION'",args:[]};
 if(scope==='AREA')return {sql:"WHERE e.etapa='CONCENTRACION' AND a.codigo=?",args:[user.areaId]};
 return {sql:"WHERE e.etapa='CONCENTRACION' AND e.creado_por=?",args:[user.id]};
}
export async function enrichConcentrationRecords(records){
 if(!records.length)return [];
 const extra=new Map();
 // Fragmentar las consultas para evitar listas SQL gigantes y límites de parámetros.
 for(let start=0;start<records.length;start+=400){
  const chunk=records.slice(start,start+400);
  const ids=chunk.map(r=>Number(r.id.replace(/^REG-/,'')));
  const [rows]=await pool.query(`SELECT e.id,e.archivo_zona,
   CONCAT_WS(' ',c.nombres,c.apellido_paterno,c.apellido_materno) AS autor,
   (SELECT MAX(h.fecha) FROM auditoria h WHERE h.entidad='expedientes'
     AND h.entidad_id=e.id AND h.accion IN ('ALTA_EXPEDIENTE','EDITAR_EXPEDIENTE','ACTUALIZAR_UBICACION','ACTUALIZAR_DATOS_CONCENTRACION','RESTAURAR')) AS actualizado,
   DATE_FORMAT(r.fecha,'%Y-%m-%d') AS recepcion_fecha,
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS recepcion_responsable,
   r.observaciones AS recepcion_observaciones,
   r.estado AS recepcion_estado
   FROM expedientes e
   LEFT JOIN usuarios c ON c.id=e.creado_por
   LEFT JOIN transferencias t ON t.id=(
    SELECT MAX(ti.transferencia_id) FROM transferencia_expedientes_v ti
    JOIN transferencias accepted ON accepted.id=ti.transferencia_id AND accepted.estado='ACEPTADA'
    WHERE ti.expediente_id=e.id
   )
   LEFT JOIN recepciones r ON r.id=(SELECT MAX(r2.id) FROM recepciones r2 WHERE r2.transferencia_id=t.id)
   LEFT JOIN usuarios u ON u.id=r.responsable_id
   WHERE e.id IN (${ids.map(()=>'?').join(',')})`,ids);
  for(const row of rows)extra.set(Number(row.id),row);
 }
 return records.map(record=>{
  const row=extra.get(Number(record.id.replace(/^REG-/,'')));
  return {...record,
    createdByName:row?.autor||'',
    recordUpdatedAt:dateInTepic(row?.actualizado)||'',
    archiveZone:row?.archivo_zona||'Ubicación pendiente de asignación',
    receptionConfirmed:row?.recepcion_estado==='RECIBIDA',
    receptionDate:row?.recepcion_fecha||'',
    receptionResponsible:row?.recepcion_responsable||'',
    receptionNotes:row?.recepcion_observaciones||'',
  };
 });
}
async function listFor(user,oneId=null){
 const scope=concentrationScope(user);
 if(!scope)throw fail(user.mustChangePassword?'Debes cambiar tu contraseña':'Sin permiso para consultar concentración',403);
 const {sql,args}=condition(user,scope);
 const suffix=oneId?" AND e.id=?":'';
 const visibility=concentrationVisibility(user);
 const records=await readRecords(pool,sql+' AND NOT '+pendingDisposalExists+' AND '+visibility.sql+suffix,
  [...args,...visibility.args,...(oneId?[oneId]:[])]);
 return (await enrichConcentrationRecords(records)).map(record=>restrictLoanedConcentrationRecord(user,record));
}
concentrationRouter.get('/expedientes',async(req,res,next)=>{
 try {res.set('Cache-Control','private, no-store').json({records:await listFor(req.auth.user)});}
 catch(error){next(error);}
});
const recordId=value=>{
 const id=Number(/^REG-([1-9][0-9]*)$/.exec(value)?.[1]);
 if(!Number.isSafeInteger(id))throw fail('ID de expediente inválido');
 return id;
};
const eligibleRoles=`EXISTS (
 SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id=ur.rol_id
 WHERE ur.usuario_id=u.id AND r.nombre IN ('Personal de área','Encargado de área')
) AND NOT EXISTS (
 SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id=ur.rol_id
 WHERE ur.usuario_id=u.id AND r.nombre='Administrador / Coordinador'
)`;
async function requireActiveRecord(db,id,lock=false){
 const [[record]]=await db.execute(`SELECT e.id FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
  WHERE e.id=? AND e.etapa='CONCENTRACION' AND e.deleted_at IS NULL AND i.deleted_at IS NULL AND NOT ${pendingDisposalExists}${lock?' FOR UPDATE':''}`,[id]);
 if(!record)throw fail('Expediente activo de Concentración no encontrado',404);
}

concentrationRouter.get('/expedientes/:id/acceso',requireAdmin,async(req,res,next)=>{
 try{
  const id=recordId(req.params.id);
  await requireActiveRecord(pool,id);
  const [users]=await pool.execute(`SELECT CAST(u.id AS CHAR) AS id,
   CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS name,
   u.correo AS email,COALESCE(a.nombre,'Sin área') AS area,(b.usuario_id IS NOT NULL) AS blocked
   FROM usuarios u LEFT JOIN areas a ON a.id=u.area_id
   LEFT JOIN expedientes_acceso_bloqueado b ON b.expediente_id=? AND b.usuario_id=u.id
   WHERE (u.estado='ACTIVO' AND ${eligibleRoles}) OR b.usuario_id IS NOT NULL
   ORDER BY blocked DESC,a.nombre,name,u.id`,[id]);
  res.set('Cache-Control','private, no-store').json({users:users.map(u=>({...u,blocked:Boolean(u.blocked)}))});
 }catch(error){next(error);}
});

concentrationRouter.put('/expedientes/:id/acceso/:userId',requireAdmin,async(req,res,next)=>{
 let conn;
 try{
  const id=recordId(req.params.id),userId=req.params.userId,blocked=req.body?.blocked;
  if(!/^[1-9][0-9]{0,19}$/.test(userId)||typeof blocked!=='boolean')
   throw fail('Indica el usuario y el estado de acceso');
  conn=await pool.getConnection();
  await conn.beginTransaction();
  await requireActiveRecord(conn,id,true);
  if(blocked){
   const [[target]]=await conn.execute(`SELECT u.id FROM usuarios u
    WHERE u.id=? AND u.estado='ACTIVO' AND ${eligibleRoles}`,[userId]);
   if(!target)throw fail('Selecciona a un empleado o encargado activo');
  }
  const [[current]]=await conn.execute('SELECT 1 FROM expedientes_acceso_bloqueado WHERE expediente_id=? AND usuario_id=?',[id,userId]);
  if(Boolean(current)!==blocked){
   await conn.execute(blocked?'INSERT INTO expedientes_acceso_bloqueado(expediente_id,usuario_id) VALUES (?,?)':
    'DELETE FROM expedientes_acceso_bloqueado WHERE expediente_id=? AND usuario_id=?',[id,userId]);
   await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
    [req.auth.user.id,'expedientes',id,blocked?'RESTRINGIR_ACCESO_CONCENTRACION':'RESTABLECER_ACCESO_CONCENTRACION',JSON.stringify({usuarioId:userId})]);
  }
  await conn.commit();
  res.json({blocked});
 }catch(error){if(conn)await conn.rollback();next(error);}
 finally{conn?.release();}
});

concentrationRouter.put('/expedientes/:id/ubicacion',async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;
  if(!canEditConcentrationLocation(user))
   throw fail('Solo el responsable de control archivístico o administrador puede cambiar ubicaciones',403);
  const idText=String(req.params.id);
  if(!/^REG-[1-9]\d*$/.test(idText))throw fail('ID de expediente inválido');
  let location;
  try{location=parseLocation(req.body);}catch(error){throw fail(error.message);}
  const id=Number(idText.slice(4));
  if(!Number.isSafeInteger(id))throw fail('ID inválido');
  conn=await pool.getConnection();
  await conn.beginTransaction();
  await requirePhysicalDestination(conn,await lockPhysicalLayout(conn),location);
  const [found]=await conn.execute(`SELECT e.id,e.etapa,e.disponibilidad,i.estado AS inventory_state,t.estado AS transfer_state
    FROM expedientes e
    JOIN inventarios i ON i.id=e.inventario_id
    JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
    JOIN transferencias t ON t.id=ti.transferencia_id
    WHERE e.id=? AND e.deleted_at IS NULL AND i.deleted_at IS NULL
      AND NOT ${pendingDisposalExists} FOR UPDATE`,[id]);
  if(!found.length)throw fail('Expediente transferido no encontrado',404);
  if(found[0].disponibilidad==='PRESTADO')throw fail('La ubicación se puede editar después de registrar la devolución',409);
  if(found[0].etapa!=='CONCENTRACION'||
    found[0].transfer_state!=='ACEPTADA')
    throw fail('No se puede asignar ubicación antes de aceptar la transferencia',409);
  const [[physical]]=await conn.execute(`SELECT r.estado FROM recepciones r
    JOIN transferencia_expedientes_v ti ON ti.transferencia_id=r.transferencia_id
    JOIN expedientes e ON e.id=ti.expediente_id
    WHERE e.id=? ORDER BY r.id DESC LIMIT 1`,[id]);
  if(physical?.estado!=='RECIBIDA')
    throw fail('Primero confirma la recepción física y asigna la ubicación desde Transferencias',409);
  // La etapa y la disponibilidad jamás se actualizan desde esta ruta.
  await conn.execute(`UPDATE expedientes SET archivo_zona=?,lugar_resguardo=?,estante=?,nivel=?,
    seccion_fisica=?,posicion=?,caja_ubicacion=?,notas_ubicacion=? WHERE id=?`,
    [location.archiveZone,location.room,location.shelf,location.level,
     location.physicalSection,location.position,location.locationBox,location.locationNotes,id]);
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
    [user.id,'expedientes',id,'ACTUALIZAR_UBICACION',JSON.stringify({
      archiveZone:location.archiveZone,room:location.room,shelf:location.shelf,
      level:location.level,physicalSection:location.physicalSection,
      position:location.position,locationBox:location.locationBox
    })]);
  await conn.commit();
  const [record]=await listFor(user,id);
  res.json({record});
 }catch(error){if(conn)await conn.rollback();next(error);}
 finally{conn?.release();}
});

function parseInventoryData(body){
 if(!body || ['access','tradition','m','n','p'].some(key=>typeof body[key]!=='string'))
  throw fail('Completa los campos del inventario con valores válidos.');
 const {access,tradition}=body;
 const [m,n,p]=['m','n','p'].map(key=>body[key].trim());
 if(!['','P','C','R'].includes(access)||!['','ORIGINAL','COPIA','AMBAS'].includes(tradition)||
   [m,n,p].some(value=>value.length>100))
  throw fail('Los datos del inventario no son válidos.');
 return {access,tradition,m,n,p};
}

concentrationRouter.put('/expedientes/:id/datos-inventario',requireAdmin,async(req,res,next)=>{
 let conn;
 try{
  const user=req.auth.user;
  if(!canEditConcentrationLocation(user))throw fail('Solo el administrador puede actualizar los datos del inventario',403);
  const id=Number(/^REG-([1-9][0-9]*)$/.exec(req.params.id)?.[1]);
  if(!Number.isSafeInteger(id))throw fail('ID de expediente inválido');
  const data=parseInventoryData(req.body);
  conn=await pool.getConnection();
  await conn.beginTransaction();
  const [[record]]=await conn.execute(`SELECT e.id,e.disponibilidad FROM expedientes e
   JOIN inventarios i ON i.id=e.inventario_id
   WHERE e.id=? AND e.etapa='CONCENTRACION'
     AND e.deleted_at IS NULL AND i.deleted_at IS NULL AND NOT ${pendingDisposalExists} FOR UPDATE`,[id]);
  if(!record)throw fail('Expediente activo de Concentración no encontrado',404);
  if(record.disponibilidad==='PRESTADO')throw fail('Los datos se pueden editar después de registrar la devolución',409);
  const [[receipt]]=await conn.execute(`SELECT r.estado FROM expedientes e
   JOIN transferencia_expedientes_v ti ON ti.expediente_id=e.id
   JOIN transferencias t ON t.id=ti.transferencia_id AND t.estado='ACEPTADA'
   JOIN recepciones r ON r.transferencia_id=t.id
   WHERE e.id=? ORDER BY r.id DESC LIMIT 1`,[id]);
  if(receipt?.estado!=='RECIBIDA')throw fail('Primero confirma la recepción física',409);
  const values=[data.access,data.tradition,data.m,data.n,data.p].map(value=>value||null);
  await conn.execute(`INSERT INTO expedientes_datos_concentracion
   (expediente_id,acceso,tradicion,topografia_m,topografia_n,topografia_p) VALUES (?,?,?,?,?,?)
   ON DUPLICATE KEY UPDATE acceso=?,tradicion=?,topografia_m=?,topografia_n=?,topografia_p=?`,
   [id,...values,...values]);
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
   [user.id,'expedientes',id,'ACTUALIZAR_DATOS_CONCENTRACION',JSON.stringify(data)]);
  await conn.commit();
  res.json({data});
 }catch(error){if(conn)await conn.rollback();next(error);}
 finally{conn?.release();}
});
