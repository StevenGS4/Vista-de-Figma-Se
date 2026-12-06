import { validateTramiteDefaults } from './tramite-defaults.js';
import { cadidoTemplate, readCadidoFile, readManualCadido } from './cadido-workbook.js';
import express from 'express';
import { pool } from './config/database.js';
import { requireAuth, requireAdmin } from './auth.js';

export const adminCatalogRouter=express.Router();
adminCatalogRouter.use(requireAuth,requireAdmin);
const fail=(msg,status=400)=>Object.assign(new Error(msg),{status});
const code=v=>String(v??'').trim().toUpperCase();
const areaCodeText=value=>typeof value==='string'?value.trim():'';
const areaCodeForSave=value=>{
 const result=areaCodeText(value);
 if(!result||[...result].length>32)throw fail('El código de área debe tener entre 1 y 32 caracteres');
 return result;
};
const requestedAreaCode=req=>areaCodeText(req.query.areaCode??req.params.code);
const str=(v,n=200)=>String(v??'').trim().slice(0,n);
const year=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1900||n>2200)throw fail('Año de catálogo inválido');return n;};
const positive=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1)throw fail('ID inválido');return n;};
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){next(e);}};
const auditCatalog=(conn,user,entity,id,action,reference)=>conn.execute(
 'INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
 [user.id,entity,id,action,JSON.stringify({folio:reference})]
);
const validArea=async(conn,areaCode)=>{
 const [[a]]=await conn.execute('SELECT id,codigo,nombre FROM areas WHERE codigo=? AND activo=1',[areaCode]);
 if(!a)throw fail('El área no existe o está inactiva',404);
 return a;
};
const managerId=async(conn,manager,areaCode)=>{
 if(manager===null||manager===''||manager===undefined)return null;
 const id=positive(manager);
 const [rows]=await conn.execute(`SELECT u.id FROM usuarios u
 LEFT JOIN areas a ON a.id=u.area_id
 JOIN usuario_roles ur ON ur.usuario_id=u.id
 JOIN roles r ON r.id=ur.rol_id
 WHERE u.id=? AND u.estado='ACTIVO' AND (r.codigo='ADMIN' OR (r.codigo='JEFE_AREA' AND a.codigo=?)) LIMIT 1`,[id,areaCode]);
 if(!rows.length)throw fail('Selecciona un administrador activo o un encargado activo de esta área');
 return id;
};
const identifier=value=>'`'+value.replaceAll('`','``')+'`';
async function areaCanBeDeleted(conn){
 // Revisar también relaciones con CASCADE o SET NULL antes de borrar.
 const [references]=await conn.query(`SELECT TABLE_NAME AS tableName,COLUMN_NAME AS columnName,
  REFERENCED_COLUMN_NAME AS referencedColumn FROM information_schema.KEY_COLUMN_USAGE
  WHERE TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_SCHEMA=DATABASE() AND REFERENCED_TABLE_NAME='areas'
    AND NOT (TABLE_NAME='usuarios' AND COLUMN_NAME='area_id')`);
 const checks=references.map(({tableName,columnName,referencedColumn})=>
  `NOT EXISTS (SELECT 1 FROM ${identifier(tableName)} linked
   WHERE linked.${identifier(columnName)}=a.${identifier(referencedColumn)})`);
 checks.push(
  'NOT EXISTS (SELECT 1 FROM areas child WHERE child.superior_id=a.id)',
  'NOT EXISTS (SELECT 1 FROM inventarios i WHERE i.area_id=a.id)',
  'NOT EXISTS (SELECT 1 FROM transferencias t WHERE t.area_id=a.id)',
  'NOT EXISTS (SELECT 1 FROM prestamos p WHERE p.area_solicitante_id=a.id)',
  'NOT EXISTS (SELECT 1 FROM series_areas sa WHERE sa.area_id=a.id)',
  'NOT EXISTS (SELECT 1 FROM propuestas_baja b WHERE b.area_codigo=a.codigo)',
  `NOT EXISTS (SELECT 1 FROM auditoria h WHERE h.entidad IN ('expedientes','inventarios','transferencias','prestamos')
    AND JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(h.detalle) THEN h.detalle END,'$.areaId'))=a.codigo)`
 );
 return checks.join(' AND ');
}
const hasAssignedUsers = "EXISTS (SELECT 1 FROM usuarios assigned WHERE assigned.area_id=a.id)";
const legacyAreaError = 'La base de datos aún exige un área para cada usuario. Reasigna a los usuarios de esta área o aplica la migración 026_usuarios_sin_area.sql.';

async function allowsUsersWithoutArea(conn){
 const [[column]]=await conn.query(`SELECT IS_NULLABLE AS nullable FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='usuarios' AND COLUMN_NAME='area_id'`);
 return column?.nullable==='YES';
}

const readAreas=async(conn)=>{
 const canDelete=await areaCanBeDeleted(conn);
 const nullable=await allowsUsersWithoutArea(conn);
 const [rows]=await conn.query(`SELECT a.codigo AS id,a.nombre AS name,a.activo AS active,
 COALESCE(p.codigo,'') AS parentId,COALESCE(p.nombre,'Oficina de Representación') AS parent,
 a.encargado_usuario_id AS managerId,(${canDelete} ${nullable?"":"AND NOT "+hasAssignedUsers}) AS canDelete,
 COALESCE(CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno),'Sin asignar') AS manager
 FROM areas a LEFT JOIN areas p ON p.id=a.superior_id
 LEFT JOIN usuarios u ON u.id=a.encargado_usuario_id
 ORDER BY a.activo DESC,a.nombre`);
 return rows;
};
adminCatalogRouter.put('/informacion-tramite',wrap(async(req,res)=>{
 const info=validateTramiteDefaults(req.body);
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  await conn.execute(`INSERT INTO configuracion_archivo_tramite (id,contenido) VALUES (1,?)
   ON DUPLICATE KEY UPDATE contenido=VALUES(contenido)`,[JSON.stringify(info)]);
  await auditCatalog(conn,req.auth.user,'configuracion',1,'EDITAR_INFORMACION_TRAMITE','Información de Archivo de Trámite');
  await conn.commit();
  res.json({info});
 }catch(error){await conn.rollback();throw error;}finally{conn.release();}
}));
adminCatalogRouter.get('/areas',wrap(async(req,res)=>res.json({areas:await readAreas(pool)})));
adminCatalogRouter.patch('/areas/:code/estado',wrap(async(req,res)=>{
 const active=req.body?.active;
 if(typeof active!=='boolean')throw fail('Estado de área inválido');
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const [[area]]=await conn.execute('SELECT id,nombre,activo FROM areas WHERE codigo=? FOR UPDATE',[requestedAreaCode(req)]);
  if(!area)throw fail('Área no encontrada',404);
  if(Boolean(area.activo)!==active){
   await conn.execute('UPDATE areas SET activo=? WHERE id=?',[Number(active),area.id]);
   await auditCatalog(conn,req.auth.user,'areas',area.id,active?'REACTIVAR_AREA':'DESHABILITAR_AREA',area.nombre);
  }
  await conn.commit();
 }catch(error){await conn.rollback();throw error;}finally{conn.release();}
 res.json({areas:await readAreas(pool)});
}));
adminCatalogRouter.delete('/areas/:code',wrap(async(req,res)=>{
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const [[area]]=await conn.execute('SELECT id,codigo,nombre FROM areas WHERE codigo=? FOR UPDATE',[requestedAreaCode(req)]);
  if(!area)throw fail('Área no encontrada',404);
  const canDelete=await areaCanBeDeleted(conn);
  const [[eligible]]=await conn.execute(`SELECT ${hasAssignedUsers} AS assignedUsers
   FROM areas a WHERE a.id=? AND ${canDelete}`,[area.id]);
  if(!eligible)throw fail('El área tiene vínculos o historial. Puedes deshabilitarla desde el catálogo.',409);
  let detachedUsers=0;
  if(Number(eligible.assignedUsers)){
   if(!await allowsUsersWithoutArea(conn))throw fail(legacyAreaError,409);
   const [users]=await conn.execute('UPDATE usuarios SET area_id=NULL WHERE area_id=?',[area.id]);
   detachedUsers=users.affectedRows;
  }
  await conn.execute('DELETE FROM areas WHERE id=?',[area.id]);
  await auditCatalog(conn,req.auth.user,'areas',area.id,'ELIMINAR_AREA',
   `${area.codigo} · ${area.nombre} · ${detachedUsers} usuarios desvinculados`);
  await conn.commit();
 }catch(error){
  await conn.rollback();
  if(error.code==='ER_BAD_NULL_ERROR')throw fail(legacyAreaError,409);
  if(error.code==='ER_ROW_IS_REFERENCED_2'||error.code==='ER_ROW_IS_REFERENCED'||error.code==='ER_LOCK_DEADLOCK'||error.code==='ER_LOCK_WAIT_TIMEOUT')
   throw fail('El área tiene vínculos o se está modificando. Actualiza el catálogo antes de volver a intentarlo.',409);
  throw error;
 }finally{conn.release();}
 res.json({areas:await readAreas(pool)});
}));
adminCatalogRouter.get('/encargados',wrap(async(req,res)=>{
 const [rows]=await pool.query(`SELECT u.id, CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,u.apellido_materno) AS name,
 COALESCE(a.codigo,'') AS areaId,u.correo AS email,MAX(r.codigo='ADMIN') AS isAdmin FROM usuarios u
 LEFT JOIN areas a ON a.id=u.area_id
 JOIN usuario_roles ur ON ur.usuario_id=u.id
 JOIN roles r ON r.id=ur.rol_id
 WHERE u.estado='ACTIVO' AND r.codigo IN ('JEFE_AREA','ADMIN')
 GROUP BY u.id,u.tratamiento,u.nombres,u.apellido_paterno,u.apellido_materno,u.correo,a.codigo,a.nombre
 ORDER BY a.nombre,u.nombres`);
 res.json({users:rows});
}));
adminCatalogRouter.post('/areas',wrap(async(req,res)=>{
 const areaCode=areaCodeForSave(req.body?.id),name=str(req.body?.name);
 if(!name)throw fail('Ingresa el nombre del área');
 let conn;try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const [created]=await conn.execute('INSERT INTO areas(codigo,nombre,superior_id,activo) VALUES(?,?,NULL,1)',[areaCode,name]);
  const manager=await managerId(conn,req.body?.managerId,areaCode);
  if(manager)await conn.execute('UPDATE areas SET encargado_usuario_id=? WHERE codigo=?',[manager,areaCode]);
  await auditCatalog(conn,req.auth.user,'areas',created.insertId,'CREAR_AREA',name);
  await conn.commit();res.status(201).json({areas:await readAreas(pool)});
 }catch(e){if(conn)await conn.rollback();if(e.code==='ER_DUP_ENTRY')throw fail('Ya existe un área con ese código',409);throw e;}finally{conn?.release();}
}));
adminCatalogRouter.put('/areas/:code',wrap(async(req,res)=>{
 const old=requestedAreaCode(req),nextCode=areaCodeForSave(req.body?.id??old),name=str(req.body?.name);
 if(!name)throw fail('Ingresa el nombre del área');
 let conn;try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const [[a]]=await conn.execute('SELECT id,codigo FROM areas WHERE codigo=? AND activo=1 FOR UPDATE',[old]);
  if(!a)throw fail('El área no existe o está inactiva',404);
  const manager=await managerId(conn,req.body?.managerId,a.codigo);
  await conn.execute('UPDATE areas SET codigo=?,nombre=?,superior_id=NULL,encargado_usuario_id=? WHERE id=?',
   [nextCode,name,manager,a.id]);
  if(a.codigo!==nextCode){
   await conn.execute('UPDATE propuestas_baja SET area_codigo=? WHERE area_codigo=?',[nextCode,a.codigo]);
   await conn.execute(`UPDATE auditoria SET detalle=JSON_SET(detalle,'$.areaId',?)
    WHERE entidad IN ('expedientes','inventarios','transferencias','prestamos')
      AND JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(detalle) THEN detalle END,'$.areaId'))=?`,[nextCode,a.codigo]);
  }
  const reference=a.codigo===nextCode?name:`${name} · ${a.codigo} → ${nextCode}`;
  await auditCatalog(conn,req.auth.user,'areas',a.id,'EDITAR_AREA',reference);
  await conn.commit();res.json({areas:await readAreas(pool)});
 }catch(e){if(conn)await conn.rollback();if(e.code==='ER_DUP_ENTRY')throw fail('Ya existe un área con ese código',409);throw e;}finally{conn?.release();}
}));
adminCatalogRouter.get('/versions',wrap(async(req,res)=>{
 const [rows]=await pool.query('SELECT id,anio AS year,nombre AS name,referencia AS reference,activo AS active FROM catalogos_cadido_versiones ORDER BY anio DESC');
 res.json({versions:rows});
}));
adminCatalogRouter.patch('/versions/:year/estado',wrap(async(req,res)=>{
 const y=year(req.params.year),active=req.body?.active;
 if(typeof active!=='boolean')throw fail('Estado de edición inválido');
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const [versions]=await conn.query('SELECT id,anio,activo FROM catalogos_cadido_versiones ORDER BY id FOR UPDATE');
  const version=versions.find(v=>Number(v.anio)===y);
  if(!version)throw fail('Edición no encontrada',404);
  if(!active && Boolean(version.activo) && !versions.some(v=>v.id!==version.id&&Boolean(v.activo)))throw fail('Activa otra edición antes de desactivar la última disponible',409);
  if(Boolean(version.activo)!==active){
   await conn.execute('UPDATE catalogos_cadido_versiones SET activo=? WHERE id=?',[Number(active),version.id]);
   await auditCatalog(conn,req.auth.user,'configuracion',version.id,active?'REACTIVAR_CADIDO':'DESACTIVAR_CADIDO','Edición '+y);
  }
  await conn.commit();
  res.json({ok:true});
 }catch(e){await conn.rollback();throw e;}finally{conn.release();}
}));
adminCatalogRouter.post('/versions',wrap(async(req,res)=>{
 const y=year(req.body?.year),name=str(req.body?.name,220),reference=str(req.body?.reference,350);
 if(!name)throw fail('El nombre de la versión es obligatorio');
 try{await pool.execute('INSERT INTO catalogos_cadido_versiones(anio,nombre,referencia) VALUES(?,?,?)',[y,name,reference||null]);}
 catch(e){if(e.code==='ER_DUP_ENTRY')throw fail('Ya existe un catálogo para ese año',409);throw e;}
 res.status(201).json({ok:true});
}));
adminCatalogRouter.get('/series',wrap(async(req,res)=>{
 const y=year(req.query.year??2023);
 const areaCode=areaCodeText(req.query.area)||null;
 const [versions]=await pool.execute('SELECT id FROM catalogos_cadido_versiones WHERE anio=?',[y]);
 if(!versions.length)throw fail('Versión no encontrada',404);
 let areaId=null;
 if(areaCode)areaId=(await validArea(pool,areaCode)).id;
 const [rows]=await pool.execute(`SELECT sr.id,sr.codigo AS code,sr.nombre AS name,
 sc.codigo AS section,sc.nombre AS sectionName,sr.activo AS active,
 sr.anios_tramite AS tramiteYears,sr.anios_concentracion AS concentrationYears,
 COALESCE(sa.habilitado,0) AS enabled,
 (SELECT COUNT(*) FROM expedientes e WHERE e.serie_id=sr.id) AS records
 FROM series_cadido sr JOIN secciones_cadido sc ON sc.id=sr.seccion_id
 LEFT JOIN series_areas sa ON sa.serie_id=sr.id AND sa.area_id=?
 WHERE sr.catalogo_version_id=? ORDER BY sc.codigo,sr.codigo`,[areaId||0,versions[0].id]);
 res.json({series:rows});
}));
adminCatalogRouter.get('/series/plantilla.xlsx',wrap(async(_req,res)=>{
 res.attachment('Plantilla_importacion_CADIDO.xlsx').send(Buffer.from(await cadidoTemplate()));
}));
adminCatalogRouter.post('/series/importar',wrap(async(req,res)=>{
 const y=year(req.body?.year);
 const edition=req.body?.edition;
 const name=edition?str(edition.name,220):'';
 if(edition&&(!name||y===2023))throw fail('Indica el nombre y un año distinto a la edición validada 2023');
 const manual=req.body?.rows!==undefined;
 if(manual&&(!edition||req.body?.file))throw fail('Indica los datos de la nueva edición y elige una sola forma de captura');
 const data=manual?readManualCadido(req.body.rows):await readCadidoFile(req.body?.file,{complete:Boolean(edition)});
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  if(edition){
   try{await conn.execute('INSERT INTO catalogos_cadido_versiones(anio,nombre,referencia,activo) VALUES(?,?,?,1)',
    [y,name,str(edition.reference,350)||null]);}
   catch(error){if(error.code==='ER_DUP_ENTRY')throw fail('Ya existe una edición para ese año',409);throw error;}
  }
  const [[version]]=await conn.execute('SELECT id FROM catalogos_cadido_versiones WHERE anio=? AND activo=1 FOR UPDATE',[y]);
  if(!version)throw fail('Selecciona una edición activa antes de importar',404);
  const [existing]=await conn.execute('SELECT id,codigo,anios_tramite,anios_concentracion FROM series_cadido WHERE catalogo_version_id=?',[version.id]);
  const byCode=new Map(existing.map(row=>[row.codigo,row]));
  const [sections]=await conn.execute('SELECT id,codigo,nombre FROM secciones_cadido');
  const bySection=new Map(sections.map(row=>[row.codigo,row]));
  let created=0, completed=0, unchanged=0;
  for(const item of data){
   const row=byCode.get(item.code);
   if(row){
    if(item.at===null){unchanged++;continue;}
    if((row.anios_tramite!==null && Number(row.anios_tramite)!==item.at)
      || (row.anios_concentracion!==null && Number(row.anios_concentracion)!==item.ac))
      throw fail('Los plazos de '+item.code+' ya están definidos con otros valores',409);
    if(row.anios_tramite===null||row.anios_concentracion===null){
     await conn.execute('UPDATE series_cadido SET anios_tramite=?,anios_concentracion=? WHERE id=?',[item.at,item.ac,row.id]);
     completed++;
    }else unchanged++;
    continue;
   }
   if(y===2023)throw fail('La edición validada 2023 no admite códigos nuevos: '+item.code,409);
   const sectionCode=item.code.split('.')[0];
   const registeredSection=bySection.get(sectionCode);
   if(manual&&registeredSection&&registeredSection.nombre.toLocaleLowerCase('es')!==item.section.toLocaleLowerCase('es'))
    throw fail('La sección '+sectionCode+' está registrada como «'+registeredSection.nombre+'». Usa ese nombre.',409);
   if(!registeredSection){
    const [section]=await conn.execute('INSERT INTO secciones_cadido(codigo,nombre,es_demostracion) VALUES(?,?,0) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)',[sectionCode,item.section]);
    bySection.set(sectionCode,{id:section.insertId,nombre:item.section});
   }
   await conn.execute(`INSERT INTO series_cadido
    (seccion_id,codigo,nombre,activo,es_demostracion,catalogo_version_id,anios_tramite,anios_concentracion,valor_documental_oficial)
    VALUES(?,?,?,1,0,?,?,?,?)`,[bySection.get(sectionCode).id,item.code,item.name,version.id,item.at,item.ac,item.documentaryValues.join(", ")||null]);
   created++;
  }
  await auditCatalog(conn,req.auth.user,'configuracion',version.id,manual?'CREAR_CADIDO_MANUAL':'IMPORTAR_CADIDO','Edición '+y);
  await conn.commit();res.json({created,completed,unchanged});
 }catch(error){await conn.rollback();throw error;}finally{conn.release();}
}));
adminCatalogRouter.post('/series',wrap(async(req,res)=>{
 const y=year(req.body?.year),seriesCode=code(req.body?.code),name=str(req.body?.name,300);
 if(!/^[0-9]{1,2}[CS]\.\d{1,3}$/.test(seriesCode)||!name)throw fail('Código CADIDO o descripción inválidos');
 if(y===2023)throw fail('La edición validada 2023 no puede alterarse; crea una nueva versión para incorporar códigos',409);
 let conn;
 try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const [[v]]=await conn.execute('SELECT id FROM catalogos_cadido_versiones WHERE anio=? AND activo=1',[y]);
  if(!v)throw fail('La versión no existe o está inactiva',404);
  const sectionCode=seriesCode.split('.')[0];
  let [rows]=await conn.execute('SELECT id FROM secciones_cadido WHERE codigo=?',[sectionCode]);
  if(!rows.length){
   const sectionName=str(req.body?.sectionName,220);
   if(!sectionName)throw fail('Indica el nombre de la sección nueva');
   await conn.execute('INSERT INTO secciones_cadido(codigo,nombre,es_demostracion) VALUES(?,?,0)',[sectionCode,sectionName]);
   [rows]=await conn.execute('SELECT id FROM secciones_cadido WHERE codigo=?',[sectionCode]);
  }
  await conn.execute('INSERT INTO series_cadido(seccion_id,codigo,nombre,activo,es_demostracion,catalogo_version_id) VALUES(?,?,?,1,0,?)',
   [rows[0].id,seriesCode,name,v.id]);
  await conn.commit();res.status(201).json({ok:true});
 }catch(e){if(conn)await conn.rollback();if(e.code==='ER_DUP_ENTRY')throw fail('Ese código ya existe en esta versión',409);throw e;}finally{conn?.release();}
}));
adminCatalogRouter.put('/areas/:code/series',wrap(async(req,res)=>{
 const areaCode=requestedAreaCode(req),y=year(req.body?.year),ids=req.body?.seriesIds;
 if(!Array.isArray(ids)||ids.length>10000||ids.some(v=>!Number.isSafeInteger(Number(v))||Number(v)<1))throw fail('Lista de series inválida');
 const selected=[...new Set(ids.map(Number))];
 let conn;try{
  conn=await pool.getConnection();await conn.beginTransaction();
  const a=await validArea(conn,areaCode);
  const [[v]]=await conn.execute('SELECT id FROM catalogos_cadido_versiones WHERE anio=? AND activo=1',[y]);
  if(!v)throw fail('Versión inexistente o inactiva');
  const [rows]=await conn.execute('SELECT id FROM series_cadido WHERE catalogo_version_id=? AND activo=1',[v.id]);
  const allowed=new Set(rows.map(r=>Number(r.id)));
  if(selected.some(id=>!allowed.has(id)))throw fail('Alguna serie no pertenece al catálogo activo seleccionado');
  // Nunca se borran asignaciones ni series. Solo se habilitan o deshabilitan para altas futuras.
  await conn.execute(`UPDATE series_areas sa JOIN series_cadido sr ON sr.id=sa.serie_id
   SET sa.habilitado=0 WHERE sa.area_id=? AND sr.catalogo_version_id=?`,[a.id,v.id]);
  for(const id of selected)await conn.execute(`INSERT INTO series_areas(serie_id,area_id,habilitado)
   VALUES(?,?,1) ON DUPLICATE KEY UPDATE habilitado=1`,[id,a.id]);
  await auditCatalog(conn,req.auth.user,'areas',a.id,'ASIGNAR_CADIDO',a.nombre+' · '+y+' · '+selected.length+' series');
  await conn.commit();res.json({ok:true,enabled:selected.length});
 }catch(e){if(conn)await conn.rollback();throw e;}finally{conn?.release();}
}));
