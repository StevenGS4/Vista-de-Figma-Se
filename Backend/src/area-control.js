import { dateInTepic, utcTimestamp } from './tepic-time.js';
import express from 'express';
import { pool } from './config/database.js';
import { requireAuth } from './auth.js';

export const areaControlRouter = express.Router();
areaControlRouter.use(requireAuth);

const err=(message,status=400)=>Object.assign(new Error(message),{status});
export function scope(user) {
  if(user.mustChangePassword)throw err('Debes cambiar tu contraseña',403);
  if(user.roles.includes('Administrador / Coordinador'))return {admin:true};
  if(user.roles.includes('Encargado de área')&&user.areaId)return {admin:false,area:user.areaId,userId:Number(user.id)};
  throw err('Solo encargados de área y administradores pueden consultar este módulo',403);
}
function validateUserId(raw){
  const id=Number(raw);
  if(!Number.isSafeInteger(id)||id<1)throw err('Identificador de usuario inválido');
  return id;
}
function areaCondition(ctx,field='a.codigo'){
  return ctx.admin?{sql:'',args:[]}:{sql:' AND '+field+'=?',args:[ctx.area]};
}
async function userSummary(conn,ctx,area='') {
  const filter=area?String(area).trim():'';
  const c=areaCondition(ctx);
  const args=[...c.args],clauses=['1=1'];
  if(c.sql){
    clauses.push('a.codigo=?','u.id<>?');
    args.push(ctx.userId);
  }
  if(filter){
    if(!ctx.admin&&filter!==ctx.area)throw err('No puedes consultar otra área',403);
    if(ctx.admin){clauses.push('a.codigo=?');args.push(filter);}
  }
  const [users]=await conn.execute(`SELECT u.id,CONCAT_WS(' ',NULLIF(u.tratamiento,''),u.nombres,u.apellido_paterno,NULLIF(u.apellido_materno,'')) AS name,
    u.correo AS email,a.codigo AS areaId,a.nombre AS areaName,u.estado AS status
    FROM usuarios u LEFT JOIN areas a ON a.id=u.area_id
    WHERE ${clauses.join(' AND ')} ORDER BY a.nombre,u.apellido_paterno,u.nombres,u.id`,args);
  if(!users.length)return [];
  // Conteos por inventario, no por expediente: un inventario contiene muchas filas.
  const [tramite]=await conn.execute(`SELECT i.creado_por AS userId,COUNT(*) AS total
    FROM inventarios i JOIN areas a ON a.id=i.area_id
    WHERE i.estado='TRAMITE' AND i.deleted_at IS NULL ${c.sql}
    GROUP BY i.creado_por`,c.args);
  const [concentracion]=await conn.execute(`SELECT t.solicitante_id AS userId,
    COUNT(DISTINCT ti.inventario_id) AS total
    FROM transferencias t
    JOIN transferencia_expedientes_v ti ON ti.transferencia_id=t.id
    JOIN inventarios i ON i.id=ti.inventario_id
    JOIN areas a ON a.id=t.area_id
    JOIN expedientes e ON e.id=ti.expediente_id AND e.etapa='CONCENTRACION' AND e.deleted_at IS NULL
    WHERE t.estado='ACEPTADA' AND i.deleted_at IS NULL ${c.sql}
    GROUP BY t.solicitante_id`,c.args);
  const tram=new Map(tramite.map(r=>[Number(r.userId),Number(r.total)]));
  const conc=new Map(concentracion.map(r=>[Number(r.userId),Number(r.total)]));
  return users.map(r=>({
    id:String(r.id),name:r.name,email:r.email,areaId:r.areaId||"",areaName:r.areaName||"Sin área",
    status:r.status==='ACTIVO'?'Activo':'Inactivo',
    activeInventories:tram.get(Number(r.id))||0,
    transferredInventories:conc.get(Number(r.id))||0,
  }));
}
const entityLabel={inventarios:'Inventarios',expedientes:'Expedientes',transferencias:'Transferencias',
 prestamos:'Préstamos',propuestas_baja:'Bajas',usuarios:'Usuarios',areas:'Áreas',sesiones:'Acceso',configuracion:'Configuración',exportaciones:'Exportaciones'};
function parsePayload(value){
 if(value&&typeof value==='object')return value;
 try{return JSON.parse(value)||{};}catch{return {};}
}
areaControlRouter.get('/usuarios',async(req,res,next)=>{
 try{
  const ctx=scope(req.auth.user);
  const area=typeof req.query.area==='string'?req.query.area:'';
  res.set('Cache-Control','private, no-store');
  res.json({users:await userSummary(pool,ctx,area)});
 }catch(e){next(e);}
});
areaControlRouter.get('/usuarios/:id',async(req,res,next)=>{
 try{
  const ctx=scope(req.auth.user),id=validateUserId(req.params.id);
  const [target]=await pool.execute(`SELECT u.id, a.codigo AS areaCode
    FROM usuarios u LEFT JOIN areas a ON a.id=u.area_id WHERE u.id=?`,[id]);
  if(!target.length)throw err('Usuario no encontrado',404);
  if(!ctx.admin&&(target[0].areaCode!==ctx.area||id===ctx.userId))throw err('Usuario fuera de tu área o cuenta propia del encargado',403);
  const users=await userSummary(pool,ctx,ctx.admin?target[0].areaCode:'');
  const summary=users.find(x=>Number(x.id)===id);
  if(!summary)throw err('Usuario no encontrado',404);
  const c=areaCondition(ctx);
  const [inventories]=await pool.execute(`SELECT i.id,i.folio,
    DATE_FORMAT(i.fecha_elaboracion,'%Y-%m-%d') AS openedAt,
    i.deleted_at AS deletedAt,
    i.estado,COUNT(DISTINCT CASE WHEN e.deleted_at IS NULL THEN e.id END) AS recordCount,
    a.nombre AS areaName
    FROM inventarios i JOIN areas a ON a.id=i.area_id
    LEFT JOIN expedientes e ON e.inventario_id=i.id
    WHERE i.creado_por=? ${c.sql}
    GROUP BY i.id,i.folio,i.fecha_elaboracion,i.deleted_at,i.estado,a.nombre
    ORDER BY i.fecha_elaboracion DESC,i.id DESC`,[id,...c.args]);
  const [sent]=await pool.execute(`SELECT DISTINCT t.id AS transferId,t.folio AS transferFolio,
    i.id AS inventoryDbId,i.folio AS inventoryFolio,
    t.enviada_en AS sentAt,
    t.aceptada_en AS acceptedAt,
    CASE WHEN EXISTS (SELECT 1 FROM transferencia_documentos d WHERE d.transferencia_id=t.id AND d.tipo='CANCELACION')
      AND t.estado<>'OBSERVACIONES' THEN 'CANCELADA' ELSE t.estado END AS estado
    FROM transferencias t
    JOIN transferencia_expedientes_v ti ON ti.transferencia_id=t.id
    JOIN inventarios i ON i.id=ti.inventario_id
    JOIN areas a ON a.id=t.area_id
    WHERE t.solicitante_id=? ${c.sql}
    ORDER BY sentAt DESC,t.id DESC`,[id,...c.args]);
  const [records]=await pool.execute(`SELECT e.id,e.numero_expediente AS recordNumber,
    e.titulo_asunto AS title,i.folio AS inventoryFolio,
    DATE_FORMAT(e.apertura,'%Y-%m-%d') AS openedAt,
    DATE_FORMAT(e.cierre,'%Y-%m-%d') AS closedAt,e.etapa,
    e.deleted_at AS deletedAt
    FROM expedientes e
    JOIN inventarios i ON i.id=e.inventario_id
    JOIN areas a ON a.id=i.area_id
    WHERE (e.creado_por=? OR i.creado_por=?) ${c.sql}
    ORDER BY e.apertura DESC,e.id DESC`,[id,id,...c.args]);
  const [activity]=await pool.execute(`SELECT h.id,h.accion AS action,h.entidad AS entity,
    h.entidad_id AS entityId,h.fecha AS occurredAt,h.detalle AS payload,
    CONCAT_WS(' ',NULLIF(actor.tratamiento,''),actor.nombres,actor.apellido_paterno,NULLIF(actor.apellido_materno,'')) AS actor,
    COALESCE(e.numero_expediente,inv.folio,t.folio,p.folio) AS reference,e.titulo_asunto AS title
    FROM auditoria h
    LEFT JOIN usuarios actor ON actor.id=h.actor_id
    LEFT JOIN expedientes e ON h.entidad='expedientes' AND e.id=h.entidad_id
    LEFT JOIN inventarios inv ON (h.entidad='inventarios' AND inv.id=h.entidad_id) OR inv.id=e.inventario_id
    LEFT JOIN transferencias t ON h.entidad='transferencias' AND t.id=h.entidad_id AND h.accion<>'CONFIGURAR_MODO_PRUEBAS'
    LEFT JOIN prestamos p ON h.entidad='prestamos' AND p.id=h.entidad_id
    LEFT JOIN propuestas_baja b ON h.entidad='propuestas_baja' AND b.id=h.entidad_id
    LEFT JOIN areas ar ON ar.id=COALESCE(inv.area_id,t.area_id,p.area_solicitante_id)
    WHERE (
      h.actor_id=? OR inv.creado_por=? OR e.creado_por=? OR t.solicitante_id=?
       OR p.solicitante_usuario_id=? OR b.solicitado_por=?
    )
    ${ctx.admin?'':`AND (ar.codigo=? OR b.area_codigo=?
      OR (h.actor_id=? AND (
       h.entidad='sesiones' OR (h.entidad IN ('inventarios','expedientes') AND inv.id IS NULL
        AND JSON_UNQUOTE(JSON_EXTRACT(CASE WHEN JSON_VALID(h.detalle) THEN h.detalle ELSE '{}' END, '$.areaId'))=?)
      )))`}
    AND (t.id IS NULL OR h.accion NOT IN ('SOLICITAR','OBSERVAR','VISTO_BUENO','DICTAMEN_FAVORABLE'))
    ORDER BY h.id DESC`,[id,id,id,id,id,id,...(ctx.admin?[]:[ctx.area,ctx.area,id,ctx.area])]);
  const [transferHistory]=await pool.execute(`SELECT th.id,th.accion AS action,th.detalle AS detail,
    t.folio AS transferFolio,th.fecha AS occurredAt,
    CONCAT_WS(' ',NULLIF(actor.tratamiento,''),actor.nombres,actor.apellido_paterno,NULLIF(actor.apellido_materno,'')) AS actor
    FROM transferencia_historial th JOIN transferencias t ON t.id=th.transferencia_id
    JOIN areas a ON a.id=t.area_id LEFT JOIN usuarios actor ON actor.id=th.usuario_id
    WHERE (th.usuario_id=? OR t.solicitante_id=?) ${c.sql}
    ORDER BY th.id DESC`,[id,id,...c.args]);
  // Una sesión puede tener varios periodos de actividad. Solo el primero corresponde al inicio.
  const [transferDocuments]=await pool.execute(`SELECT d.id,d.tipo AS action,d.detalle AS detail,t.folio AS transferFolio,
    d.creado_en AS occurredAt,CONCAT_WS(' ',NULLIF(actor.tratamiento,''),actor.nombres,actor.apellido_paterno,NULLIF(actor.apellido_materno,'')) AS actor
    FROM transferencia_documentos d JOIN transferencias t ON t.id=d.transferencia_id
    JOIN areas a ON a.id=t.area_id LEFT JOIN usuarios actor ON actor.id=d.actor_id
    WHERE (d.actor_id=? OR t.solicitante_id=?) ${c.sql}
    AND d.tipo IN ('SOLICITUD_AMPLIACION','DICTAMEN_FAVORABLE','DICTAMEN_DESFAVORABLE')`,[id,id,...c.args]);
  const [sessions]=await pool.execute(`SELECT sa.sesion_id AS id, MIN(sa.inicio_utc) AS occurredAt
    FROM usuario_actividad_sesion sa WHERE sa.usuario_id=? GROUP BY sa.sesion_id`,[id]);
  const feed=[
    ...activity.map(e=>{
      const payload=parsePayload(e.payload);
      const reference=e.reference||payload.recordNumber||payload.folio;
      const notes=[e.title, payload.motivo, typeof payload.count==='number'?payload.count+' expedientes':'',
       typeof payload.expedientes==='number'?payload.expedientes+' expedientes':'',
       payload.automatico===true?'Proceso automático':''].filter(value=>typeof value==='string'&&value);
      return {key:'A-'+e.id,date:utcTimestamp(e.occurredAt),action:e.action,
       detail:[reference||entityLabel[e.entity]||e.entity,...notes].join(' · '),
       actor:payload.automatico===true?'Sistema':e.actor,source:entityLabel[e.entity]||'Auditoría'};
    }),
    ...transferHistory.map(e=>({key:'T-'+e.id,date:utcTimestamp(e.occurredAt),action:e.action,
      detail:[e.transferFolio,e.detail].filter(Boolean).join(' · '),actor:e.actor,source:'Transferencias'})),
    ...transferDocuments.map(e=>({key:'D-'+e.id,date:utcTimestamp(e.occurredAt),action:e.action,
      detail:[e.transferFolio,e.detail].filter(Boolean).join(' · '),actor:e.actor,source:'Transferencias'})),
    ...sessions.map(e=>({key:'S-'+e.id,date:utcTimestamp(e.occurredAt),action:'INICIO_SESION',
      detail:'Acceso a la aplicación',actor:summary.name,source:'Acceso'})),
  ].sort((a,b)=>String(b.date || "").localeCompare(String(a.date || "")));
  res.set('Cache-Control','private, no-store');
  res.json({
    user:summary,
    inventories:inventories.map(x=>({id:String(x.id),folio:x.folio,
      openedAt:x.openedAt,deletedAt:dateInTepic(x.deletedAt),status:x.deletedAt?'Papelera':x.estado==='CONCENTRACION'?'Concentración':'Trámite',
      recordCount:Number(x.recordCount)})),
    transfers:sent.map(x=>({id:String(x.transferId),folio:x.transferFolio,
      inventoryFolio:x.inventoryFolio,sentAt:dateInTepic(x.sentAt),acceptedAt:dateInTepic(x.acceptedAt),
      status:x.estado})),
    records:records.map(x=>({id:String(x.id),recordNumber:x.recordNumber,
      title:x.title,inventoryFolio:x.inventoryFolio,openedAt:x.openedAt,
      closedAt:x.closedAt,status:x.deletedAt?'Papelera':x.etapa})),
    activity:feed,
  });
 }catch(e){next(e);}
});
