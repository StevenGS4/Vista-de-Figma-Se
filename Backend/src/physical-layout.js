import express from 'express';
import { pool } from './config/database.js';
import { requireAuth, requireAdmin } from './auth.js';
import { parseLocation, canEditConcentrationLocation } from './concentration-policy.js';

export const physicalLayoutRouter=express.Router();
physicalLayoutRouter.use(requireAuth,requireAdmin);

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const defaultRoom={archiveZone:'Archivo de concentración',room:'Sótano'};
const folded=value=>String(value??'').trim().normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const roomKey=location=>JSON.stringify([folded(location.archiveZone),folded(location.room)]);
const numbers=count=>Array.from({length:count},(_,index)=>index+1);
const sections=()=>numbers(4);
const levels=()=>Object.fromEntries(numbers(4).map(level=>[level,sections()]));
const shelves=()=>Object.fromEntries(numbers(25).map(shelf=>[shelf,levels()]));

async function configuration(db,lock=false){
 const [[row]]=await db.query('SELECT salas FROM configuracion_ubicaciones_fisicas WHERE id=1'+(lock?' FOR UPDATE':''));
 if(!row)throw fail('Falta inicializar el catálogo de ubicaciones físicas',503);
 return typeof row.salas==='string'?JSON.parse(row.salas):row.salas;
}

export async function lockPhysicalLayout(conn){
 return configuration(conn,true);
}

const occupied=`FROM expedientes e JOIN inventarios i ON i.id=e.inventario_id
 WHERE e.etapa='CONCENTRACION' AND e.deleted_at IS NULL AND i.deleted_at IS NULL`;
const roomColumns=`e.archivo_zona AS archiveZone,e.lugar_resguardo AS room`;

async function layout(db,configured){
 const [venues]=await db.query(`SELECT DISTINCT ${roomColumns} ${occupied}
  AND NULLIF(TRIM(e.archivo_zona),'') IS NOT NULL AND NULLIF(TRIM(e.lugar_resguardo),'') IS NOT NULL`);
 const rooms=new Map(configured.map(room=>[roomKey(room),room]));
 for(const room of [defaultRoom,...venues]){
  if(!rooms.has(roomKey(room)))rooms.set(roomKey(room),{...room,shelves:shelves()});
 }
 return [...rooms.values()];
}

export async function requirePhysicalDestination(db,configured,location){
 const rooms=await layout(db,configured);
 const room=rooms.find(item=>roomKey(item)===roomKey(location));
 if(!room?.shelves[location.shelf]?.[location.level]?.includes(location.physicalSection))
  throw fail('La ubicación no está disponible. Selecciona un estante, nivel y sección habilitados.',409);
 location.archiveZone=room.archiveZone;
 location.room=room.room;
}

function address(input){
 const archiveZone=typeof input?.archiveZone==='string'?input.archiveZone.trim():'';
 const room=typeof input?.room==='string'?input.room.trim():'';
 if(!archiveZone||archiveZone.length>160||!room||room.length>150)throw fail('Indica el archivo y la sala');
 return {archiveZone,room};
}
function index(value){
 const n=Number(value);
 if(!Number.isInteger(n)||n<1||n>255)throw fail('El número debe estar entre 1 y 255');
 return n;
}
function selection(input){
 const target={...address(input),shelf:index(input?.shelf)};
 if(input.level!==undefined)target.level=index(input.level);
 if(input.section!==undefined){
  if(target.level===undefined)throw fail('Selecciona un nivel');
  target.section=index(input.section);
 }
 return target;
}

async function recordsAt(db,target){
 const [rows]=await db.execute(`SELECT CAST(e.id AS CHAR) AS id,e.numero_expediente AS number,
  e.titulo_asunto AS title,e.codigo_clasificacion AS code,i.folio,e.disponibilidad AS availability,
  ${roomColumns},e.estante AS shelf,e.nivel AS level,e.seccion_fisica AS section
  ${occupied} AND e.estante=?${target.level?' AND e.nivel=?':''}${target.section?' AND e.seccion_fisica=?':''}
  ORDER BY e.nivel,e.seccion_fisica,e.id`,
  [target.shelf,...(target.level?[target.level]:[]),...(target.section?[target.section]:[])]);
 return rows.filter(row=>roomKey(row)===roomKey(target));
}

function endpoint(handler){
 return async(req,res,next)=>{
  try{res.set('Cache-Control','private, no-store');await handler(req,res);}
  catch(error){next(error);}
 };
}
async function transaction(handler){
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const configured=await lockPhysicalLayout(conn);
  const result=await handler(conn,configured);
  await conn.commit();
  return result;
 }catch(error){await conn.rollback();throw error;}
 finally{conn.release();}
}

export async function readPhysicalRooms(db=pool){
 return layout(db,await configuration(db));
}

physicalLayoutRouter.get('/',endpoint(async(_req,res)=>{
 res.json({rooms:await readPhysicalRooms()});
}));
physicalLayoutRouter.post('/ocupacion',endpoint(async(req,res)=>{
 res.json({records:await recordsAt(pool,selection(req.body))});
}));
physicalLayoutRouter.patch('/',endpoint(async(req,res)=>{
 const target=selection(req.body);
 const remove=req.body?.action==='remove';
 if(!remove&&req.body?.action!=='add')throw fail('Acción inválida');
 const result=await transaction(async(conn,configured)=>{
  const rooms=await layout(conn,configured);
  const room=rooms.find(item=>roomKey(item)===roomKey(target))||{...address(target),shelves:{}};
  const currentLevels=room.shelves[target.shelf];
  const currentSections=currentLevels?.[target.level];
  const exists=target.section?currentSections?.includes(target.section):target.level?Boolean(currentSections):Boolean(currentLevels);
  if(remove&&!exists)throw fail('La ubicación ya fue retirada',409);
  if(!remove&&exists)throw fail('La ubicación ya existe',409);
  if(target.level&&!currentLevels||target.section&&!currentSections)throw fail('Primero agrega la ubicación superior',409);
  if(remove){
   const records=await recordsAt(conn,target);
   if(records.length)return {records};
   if(target.section)currentLevels[target.level]=currentSections.filter(n=>n!==target.section);
   else if(target.level)delete currentLevels[target.level];
   else delete room.shelves[target.shelf];
  }else if(target.section){
   currentSections.push(target.section);
   currentSections.sort((a,b)=>a-b);
  }else if(target.level)currentLevels[target.level]=sections();
  else room.shelves[target.shelf]=levels();
  const updated=[...configured.filter(item=>roomKey(item)!==roomKey(room)),room];
  await conn.execute('UPDATE configuracion_ubicaciones_fisicas SET salas=? WHERE id=1',[JSON.stringify(updated)]);
  await conn.execute('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES (?,?,?,?,?)',
   [req.auth.user.id,'ubicaciones',0,remove?'RETIRAR_UBICACION':'AGREGAR_UBICACION',JSON.stringify(target)]);
  return {rooms:await layout(conn,updated)};
 });
 res.status(result.records?409:200).json(result.records?{error:'Reubica los expedientes antes de retirar esta ubicación',...result}:result);
}));

physicalLayoutRouter.post('/reubicar',endpoint(async(req,res)=>{
 const user=req.auth.user;
 if(!canEditConcentrationLocation(user))throw fail('Sin permiso para reubicar expedientes',403);
 const source=selection(req.body?.source);
 let destination;
 try{destination=parseLocation(req.body?.destination);}
 catch(error){throw fail(error.message);}
 const ids=req.body?.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>1000||ids.some(id=>typeof id!=='string'||!/^[1-9]\d{0,19}$/.test(id))||new Set(ids).size!==ids.length)
  throw fail('Selecciona entre 1 y 1000 expedientes distintos');
 const inside=roomKey(source)===roomKey(destination)&&source.shelf===destination.shelf&&
  (!source.level||source.level===destination.level)&&(!source.section||source.section===destination.physicalSection);
 if(inside)throw fail('Elige un destino fuera de la ubicación que vas a desocupar');
 const result=await transaction(async(conn,configured)=>{
  await requirePhysicalDestination(conn,configured,destination);
  const selected=new Set(ids);
  const records=(await recordsAt(conn,source)).filter(row=>selected.has(row.id));
  if(records.length!==ids.length)throw fail('Algunos expedientes ya cambiaron de ubicación',409);
  const [locked]=await conn.execute(`SELECT id,disponibilidad,etapa,deleted_at FROM expedientes
    WHERE id IN (${ids.map(()=>'?').join(',')}) ORDER BY id FOR UPDATE`,ids);
  if(locked.length!==ids.length||locked.some(row=>row.disponibilidad==='PRESTADO'||row.etapa!=='CONCENTRACION'||row.deleted_at))
   throw fail('Solo se pueden mover expedientes activos que ya se encuentren en el archivo',409);
  await conn.execute(`UPDATE expedientes SET archivo_zona=?,lugar_resguardo=?,estante=?,nivel=?,seccion_fisica=?,posicion=NULL
    WHERE id IN (${ids.map(()=>'?').join(',')})`,[destination.archiveZone,destination.room,destination.shelf,destination.level,destination.physicalSection,...ids]);
  const details=records.map(row=>[user.id,'expedientes',row.id,'ACTUALIZAR_UBICACION',JSON.stringify({
   anterior:{archiveZone:row.archiveZone,room:row.room,shelf:row.shelf,level:row.level,section:row.section},
   destino:{archiveZone:destination.archiveZone,room:destination.room,shelf:destination.shelf,level:destination.level,section:destination.physicalSection},
  })]);
  await conn.query('INSERT INTO auditoria(actor_id,entidad,entidad_id,accion,detalle) VALUES ?',[details]);
  return {records:await recordsAt(conn,source)};
 });
 res.json(result);
}));
