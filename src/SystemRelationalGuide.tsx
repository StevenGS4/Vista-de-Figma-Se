import type {SystemSchema} from "./api";
export const tableDescriptions:Record<string,string>={
  "areas": "Unidades organizativas y jerarquía institucional.",
  "usuario_google": "Autorización individual de acceso Google: correo único, identificador Google único cuando se vincula, habilitación y motivo. Su clave primaria usuario_id también referencia usuarios.id.",
  "usuarios": "Identidad y adscripción de las cuentas.",
  "roles": "Catálogo de perfiles de acceso.",
  "permisos": "Catálogo de capacidades autorizables.",
  "rol_permisos": "Asociación independiente entre roles y permisos.",
  "usuario_roles": "Asignación de roles a usuarios.",
  "sesiones": "Registro de sesiones de acceso.",
  "usuario_actividad_sesion": "Seguimiento de actividad de usuarios.",
  "preferencias_usuario": "Preferencias individuales de interfaz.",
  "usuario_columnas_tramite": "Configuración individual de columnas de trámite.",
  "catalogos_cadido_versiones": "Versiones del catálogo de disposición documental.",
  "secciones_cadido": "Clasificación archivística por sección.",
  "series_cadido": "Series documentales pertenecientes a secciones.",
  "series_areas": "Asignación de series a áreas.",
  "configuracion_archivo_tramite": "Configuración operativa de trámite.",
  "configuracion_permisos_interfaz": "Configuración de permisos de interfaz.",
  "configuracion_transferencias": "Parámetros de transferencias y pruebas.",
  "configuracion_ubicaciones_fisicas": "Parámetros de ubicación física.",
  "inventarios": "Encabezados de inventarios por área y clasificación.",
  "expedientes": "Identidad, clasificación y datos archivísticos de expedientes.",
  "expediente_valores": "Valores documentales separados por expediente.",
  "expedientes_acceso_bloqueado": "Asociaciones de restricciones de acceso.",
  "expedientes_datos_concentracion": "Datos específicos de concentración por expediente.",
  "transferencias": "Encabezado y estado de solicitudes de transferencia.",
  "transferencia_expedientes": "Asociación entre transferencias y expedientes.",
  "transferencia_inventarios": "Asociación entre transferencias e inventarios.",
  "transferencia_documentos": "Documentos asociados al proceso de transferencia.",
  "transferencia_historial": "Historial de cambios de transferencias.",
  "recepciones": "Registro de recepciones de transferencias.",
  "prestamos": "Encabezado y estado de préstamos.",
  "prestamo_expedientes": "Expedientes incluidos y devolución por asociación.",
  "prestamo_historial": "Eventos del ciclo de préstamo.",
  "propuestas_baja": "Encabezados y dictámenes de propuestas de baja.",
  "propuesta_baja_expedientes": "Expedientes asociados a propuestas de baja.",
  "auditoria": "Registro de acciones para trazabilidad.",
  "notificaciones": "Registro de avisos del sistema.",
  "usuario_notificaciones": "Avisos asociados a usuarios."
};
type Relation=SystemSchema["relations"][number];
export function relationReason(r:Relation){
 if(r.child==="areas"&&r.parent==="areas"&&r.columnName==="superior_id")return "Representa el área superior de una unidad administrativa. Una misma tabla contiene áreas superiores y subordinadas, sin duplicar entidades. La autorreferencia es compatible con la normalización.";
 if(r.child==="usuario_google"&&r.parent==="usuarios")return "Relación uno a cero o uno: usuario_id es clave primaria y foránea. Cada usuario puede tener una autorización Google; al eliminar físicamente la cuenta se elimina su autorización por cascada.";
 if(r.parent==="usuarios")return "Vincula el registro con una cuenta de usuario existente. El campo "+r.columnName+" identifica el papel de esa cuenta en el registro; permite conservar la identidad de forma centralizada.";
 if(r.child==="areas"&&r.parent==="usuarios")return "Identifica al encargado del área.";
 if(r.child==="series_areas")return "Permite asignar series documentales a áreas mediante una asociación independiente, sin almacenar listas en las entidades principales.";
 if(r.child==="usuario_roles"||r.child==="rol_permisos")return "Separa la asignación de acceso de las entidades principales y permite consultar sus asociaciones mediante claves.";
 if(r.child==="prestamo_expedientes"||r.child==="transferencia_expedientes"||r.child==="propuesta_baja_expedientes"||r.child==="transferencia_inventarios")return "Identifica uno de los extremos de la asociación documental. Permite registrar vínculos individuales y consultar los datos de cada entidad sin copiar su contenido.";
 if(r.child==="expedientes"&&r.parent==="inventarios")return "Identifica el inventario al que pertenece el expediente y permite recuperar su contexto archivístico.";
 if(r.parent==="series_cadido"||r.parent==="secciones_cadido")return "Vincula el registro con su clasificación documental CADIDO y permite consultar la entidad de catálogo correspondiente.";
 return "La clave foránea "+r.child+"."+r.columnName+" referencia "+r.parent+"."+r.parentColumn+". MySQL exige una referencia válida cuando corresponde. La relación permite consultar "+(tableDescriptions[r.parent]||"la entidad referenciada")+" Su finalidad específica adicional debe confirmarse con las reglas de negocio.";
}
export function RelationHelp({relation:r}:{relation:Relation}){return <details className="system-relation-help"><summary><span className="system-relation-path"><code>{r.child}.{r.columnName}</code><span aria-hidden="true">→</span><code>{r.parent}.{r.parentColumn}</code></span><span className="system-relation-question" aria-label="Explicar relación" title="¿Por qué existe esta relación?">?</span></summary><p>{relationReason(r)}</p></details>;}
export function TableNormalization({schema}:{schema:SystemSchema|null}){const names=schema?schema.tables.filter(t=>t.kind==="BASE TABLE").map(t=>t.name):Object.keys(tableDescriptions);return <article><h4>Aplicación por tabla ({names.length})</h4><p>Consulta la finalidad, claves y relaciones de cada entidad. Las claves y relaciones se muestran a partir de los metadatos disponibles; no constituyen por sí solas una prueba de todas las formas normales.</p>{names.map(name=>{const keys=schema?.columns.filter(c=>c.tableName===name&&c.columnKey==="PRI").map(c=>c.name)||[];const links=schema?.relations.filter(r=>r.child===name||r.parent===name)||[];return <details className="system-table-normalization" key={name}><summary>{name}</summary><p>{tableDescriptions[name]||"Entidad registrada en el esquema vigente."}</p><p>Principio de diseño: separación de hechos según la finalidad de esta entidad; las claves permiten identificar registros y consultar asociaciones sin reunir todos los datos en una única tabla.</p><p><strong>Clave primaria:</strong> {schema?keys.join(", ")||"No declarada":"Metadatos no disponibles"}</p><h5>Relaciones declaradas</h5>{links.map((r,i)=><RelationHelp key={i} relation={r}/>)}{!links.length&&<p>{schema?"Sin claves foráneas entrantes o salientes declaradas.":"Consulta MySQL para ver las relaciones."}</p>}</details>})}</article>;}
