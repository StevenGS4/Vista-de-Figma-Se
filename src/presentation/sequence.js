// Guion exclusivamente visual: datos sintéticos y tiempos en milisegundos.
// No importa API, no realiza escrituras ni usa almacenamiento del navegador.
export const simulatedDate = "09/12/2026";
export const subject = "Informe jurídico de seguimiento institucional";
export const recordCode = "SEMARNAT.2C.7.001.2023";
export const series = "2C.7 · ESTUDIOS, DICTÁMENES E INFORMES";
export const area = "Unidad Jurídica (ejemplo)";
const f = (label, value, at, kind = "type") => ({ label, value, at: at * 1000, kind });
const s = (id, module, view, seconds, title, caption, role = "Administrador / Coordinador", fields = [], focus = "") =>
  ({ id, module, view, duration: seconds * 1000, title, caption, role, fields, focus });
const personal = "Personal de área";
const lead = "Encargado de área";
const loans = "Encargado de préstamos / Control archivístico";
const admin = "Administrador / Coordinador";
const visualScenes = [
  s("welcome","inicio","home",12,"Bienvenidos al sistema de Control Archivístico","SEMARNAT Nayarit · Un entorno para registrar, localizar, transferir y controlar la documentación institucional.",admin,[],"menu"),
  s("home","inicio","home",12,"Toda la actividad, en un solo lugar","Inicio reúne los pendientes operativos y los últimos movimientos. Los módulos visibles dependen del rol autorizado."),
  s("manual","inicio","manual",16,"Ayuda integrada","El manual de usuario explica los procesos según el rol; el sistema también dispone de recorridos guiados.",admin,[],"manual"),
  s("header-search","inicio","header-search",6,"Búsqueda global","",admin),
  s("header-bell","inicio","header-bell",5,"Notificaciones","",admin),
  s("header-profile","inicio","header-profile",5,"Menú de perfil","",admin),
  s("header-notices","inicio","header-notices",5,"Mis notificaciones","",admin),
  s("header-pending","inicio","header-pending",5,"Mis pendientes","",admin),
  s("header-loans","inicio","header-loans",6,"Mis préstamos","",admin),
  s("header-settings","inicio","header-settings",9,"Configuración personal","",admin),
  s("header-password","inicio","header-password",5,"Cambiar contraseña","",admin),
  s("header-logout","inicio","header-logout",3,"Cerrar sesión","",admin),
  s("header-collapse","inicio","header-collapse",5,"Contraer y expandir menú","",admin),
  s("records","tramite","records",10,"Archivo de trámite","El personal registra expedientes de su propia área y consulta los inventarios por sección y serie.",personal),
  s("header","tramite","header",18,"Clasificación documental","Los datos institucionales se recuperan del catálogo. Solo se eligen secciones y series asignadas al área.",personal,[f("Sección documental","2C · ASUNTOS JURÍDICOS",3,"select"),f("Serie documental",series,7,"select")]),
  s("capture","tramite","capture",25,"Captura de expedientes","La clave archivística se calcula a partir de la serie, el consecutivo y el año; el CADIDO determina los valores y los plazos.",personal,[f("Número de caja","12",1),f("Año del código archivístico","2023",2),f("Número de expediente","1",3),f("Asunto o descripción",subject,4),f("Inicio / Apertura","2023-01-10",8,"date"),f("Fecha de cierre","2023-12-15",10,"date"),f("Número de legajos","2",12),f("Número de folios","148",13),f("Soporte documental","Físico",14,"select"),f("Condiciones de acceso","P · Pública",16,"select"),f("Tradición documental","Original",17,"select"),f("Observaciones del expediente","Sin incidencias.",18)]),
  s("validation","tramite","validation",15,"Tolerancia a errores","La apertura debe ser válida y el cierre no puede ser anterior. El sistema también verifica que no exista otro inventario activo para la misma área y serie.",personal),
  s("saved","tramite","saved",12,"Inventario registrado","El ejemplo conserva una clave única, la vigencia documental y los datos de control. Registro simulado, sin persistencia.",personal),
  s("transfer-tray","transferencias","transfer-tray",10,"Bandeja de transferencias","La bandeja organiza solicitudes pendientes, observadas y aceptadas.",personal),
  s("transfer-origin","transferencias","transfer-origin",13,"Transferencia primaria","El personal identifica el inventario de origen. En el ejemplo, los dos años de vigencia en Trámite ya se cumplieron.",personal),
  s("transfer-select","transferencias","transfer-select",13,"Seleccionar expedientes","Se seleccionan los expedientes cerrados y elegibles, sin transferir duplicados o expedientes que no cumplen los requisitos.",personal),
  s("transfer-preview","transferencias","transfer-preview",14,"Vista previa y solicitud","Antes de enviar se revisan las claves y la relación documental. La solicitud pasa al encargado de área.",personal),
  s("area-approve","transferencias","approval",13,"Visto bueno del área","El encargado coteja los expedientes y emite el visto bueno. El personal no puede sustituir la autorización del responsable.",lead),
  s("admin-review","transferencias","approval",18,"Revisión administrativa","Administración emite el dictamen; la etapa documental cambia únicamente al confirmar la recepción física.",admin),
  s("office","transferencias","office",17,"Oficio de transferencia primaria","El encargado adjunta los formatos firmados y sellados del área.",lead,[f("Número de oficio","DEMO-OF-001",2),f("Fecha de oficio *","2026-12-09",5,"date"),f("Datos del oficio","Relación cotejada por el área.",6)]),
  s("signed","transferencias","signed",16,"Entrega firmada","Administración firma, sella y adjunta la evidencia de entrega antes de registrar la recepción.",admin,[f("Folio de entrega","DEMO-ENT-001",2),f("Observaciones de entrega","Evidencia cotejada.",5)]),
  s("reception","transferencias","reception",22,"Recepción física","Se coteja el expediente y se registra la ubicación. El resguardo queda identificado por sala, estante, nivel y sección.",admin,[f("Sala","Sala 1",5,"select"),f("Estante","2",7,"select"),f("Nivel","3",9,"select"),f("Sección física","4",11,"select"),f("Observaciones","Recibido completo y cotejado.",3)]),
  s("transfer-tracking","transferencias","transfer-tracking",16,"Seguimiento y evidencias","La recepción completa el seguimiento. La relación, el dictamen y las evidencias quedan disponibles para consulta.",admin),
  s("concentration","concentracion","concentration",18,"Archivo de concentración","",admin,[f("Buscar expediente","Informe jurídico",2)]),
  s("shelf","concentracion","shelf",18,"Ficha y croquis de ubicación","",admin),
  s("concentration-location","concentracion","concentration-location",16,"Actualizar ubicación","",admin,[f("Sección física","3",5,"select"),f("Posición","C-03",8)]),
  s("concentration-data","concentracion","concentration-data",13,"Datos del inventario de Concentración","",admin,[f("M","E2-N3-S3",5)]),
  s("loan-tray","prestamos","loan-tray",10,"Bandeja de préstamos","",loans),
  s("loan-select","prestamos","loan-select",18,"Disponibilidad antes del préstamo","",loans),
  s("loan-form","prestamos","loan-form",23,"Registro y entrega física","",loans,[f("Área solicitante",area,5,"select"),f("Persona solicitante","Persona solicitante de ejemplo",7,"select"),f("Fecha prevista de devolución","2026-12-11",9,"date"),f("Persona que entrega","Control archivístico (ejemplo)",11,"select"),f("Observaciones","Consulta de antecedentes.",13)]),
  s("loan-active","prestamos","loan-active",15,"Seguimiento del préstamo","",loans),
  s("loan-return","prestamos","loan-return",20,"Devolución física","",loans,[f("Observaciones","Reintegrado en buen estado.",3),f("Condición del expediente","Buen estado",8,"select")]),
  s("loan-history","prestamos","loan-history",12,"Historial de movimientos","",loans),
  s("loan-overdue","prestamos","loan-overdue",18,"Préstamos vencidos y reporte","",loans,[f("Motivo de la incidencia","No se devolvió en el plazo previsto.",6)]),
  s("loan-reports","prestamos","loan-reports",12,"Reportes de préstamos vencidos","",loans),
  s("loan-summary","prestamos","loan-summary",12,"Concentrado de préstamos","",loans),
  s("loan-requester","prestamos","loan-requester",15,"Historial del solicitante","",loans),
  s("disposal-tray","bajas","disposal-tray",11,"Expedientes disponibles para baja","",lead),
  s("disposal-select","bajas","disposal-select",16,"Nueva propuesta de baja","",lead),
  s("disposal-preview","bajas","disposal-preview",14,"Revisar y registrar propuesta","",lead),
  s("disposal-review","bajas","disposal-review",20,"Registrar dictamen recibido","",admin,[f("Resultado","Baja autorizada",3,"select"),f("Folio del dictamen","DICTAMEN-DEMO-001",5),f("Fecha del dictamen","2026-12-09",8,"date"),f("Observaciones","Dictamen recibido de Oficina Central.",10)]),
  s("disposal-history","bajas","disposal-history",14,"Bajas definitivas y no procedieron","",admin),
  s("disposal-archive","bajas","disposal-archive",12,"Historial de expedientes dados de baja","",admin),
  s("export-types","inventarios","export-types",12,"Inventarios documentales","",admin,[]),
  s("exports","inventarios","export-config",18,"Inventario de Concentración","",admin,[]),
  s("export-preview","inventarios","export-preview",15,"Vista previa del inventario","",admin,[]),
  s("export-tramite","inventarios","export-tramite",17,"Inventario de Trámite","",admin,[]),
  s("guide-config","inventarios","guide-config",15,"Guía de archivo documental","",admin,[]),
  s("guide-preview","inventarios","guide-preview",13,"Vista previa de la guía","",admin,[]),
  s("admin-users","administracion","admin-users",14,"Usuarios registrados","",admin,[]),
  s("admin-user-form","administracion","admin-user-form",24,"Registro y acceso de usuarios","",admin,[f("Nombre","Andrea",2),f("Apellido paterno","Ejemplo",4),f("Correo electrónico","andrea@example.invalid",6),f("Área administrativa","Unidad Jurídica (ejemplo)",9,"select")]),
  s("admin-user-detail","administracion","admin-user-detail",14,"Detalle de usuario","",admin,[]),
  s("admin-reset","administracion","admin-reset",15,"Restablecer contraseña","",admin,[]),
  s("admin-areas","administracion","admin-areas",13,"Catálogo de áreas","",admin,[]),
  s("admin-cadido","administracion","admin-assignment",15,"Asignación de CADIDO","",admin,[f("Buscar sección, código o serie","2C.7",3)]),
  s("admin-info","administracion","admin-info",13,"Editar información institucional","",admin,[]),
  s("admin-new-cadido","administracion","admin-new-cadido",18,"Nuevo CADIDO","",admin,[]),
  s("admin-permissions","administracion","admin-permissions",15,"Roles y permisos","",admin,[]),
  s("audit","administracion","audit",19,"Seguimiento por área","",admin,[]),
  s("area-control","control-area","area-control",12,"Control de área","",lead,[]),
  s("admin-access","administracion","admin-access",15,"Acceso de información","",admin,[]),
  s("admin-physical","administracion","admin-physical",17,"Configuración de ubicación física","",admin,[]),
  s("finish","inicio","finish",12,"Gracias por su atención","El ciclo documental integra facilidad de uso, seguridad, validación, trazabilidad y control archivístico. Al concluir desaparecen los datos de ejemplo.")
];
// Se conservan las marcas visuales originales. El reloj de reproducción recorre
// cada etapa a la velocidad necesaria para completar el guion con tiempo suficiente para las acciones.
const fastScript = {
  "header-search": {"duration":6000,"caption":"Busca expedientes autorizados por folio, código CADIDO o asunto."},
  "header-bell": {"duration":5000,"caption":"La campana muestra avisos pendientes y permite abrirlos directamente."},
  "header-profile": {"duration":5000,"caption":"Aquí consultamos el rol activo y las opciones personales de la cuenta."},
  "header-notices": {"duration":5000,"caption":"Consulta los avisos pendientes y revisados, con filtros de fecha y lectura."},
  "header-pending": {"duration":5000,"caption":"Reúne las tareas asignadas y los préstamos que requieren devolución."},
  "header-loans": {"duration":6000,"caption":"Consulta tus préstamos por devolver y devueltos, con sus expedientes y detalles."},
  "header-settings": {"duration":9000,"caption":"Personaliza idioma, fondo claro u oscuro, tamaño de lectura, brillo, luz suave y animaciones."},
  "header-password": {"duration":5000,"caption":"Actualiza tu contraseña con la actual, una nueva y su confirmación."},
  "header-logout": {"duration":3000,"caption":"Esta opción finaliza el acceso de forma segura."},
  "header-collapse": {"duration":5000,"caption":"Contrae el menú lateral para ampliar el espacio de trabajo."},
  "export-types": {"duration":7000,"caption":"El módulo permite consultar inventarios de Trámite, Concentración y guías documentales. Las exportaciones no modifican los expedientes."},
  "exports": {"duration":10000,"caption":"Elegimos sección y serie, filtramos por área y usuario, y como administrador podemos incluir la ubicación física."},
  "export-preview": {"duration":9000,"caption":"La vista previa conserva el encabezado institucional, las columnas archivísticas y los datos de Concentración. Desde aquí se descarga el Excel."},
  "export-tramite": {"duration":10000,"caption":"Los inventarios activos también se consultan por serie, año de la clave y periodo de apertura. Mostramos otro expediente que permanece en Trámite."},
  "guide-config": {"duration":8000,"caption":"La guía agrupa secciones y series por tipo de archivo, edición y filtros. Resume fechas extremas y cantidades."},
  "guide-preview": {"duration":8000,"caption":"La guía reúne totales por serie, ubicación topográfica y espacios de firma. Puede descargarse en Excel."},
  "admin-users": {"duration":8000,"caption":"Administración consulta las cuentas, sus roles, métodos de acceso y estados de conexión, y puede registrar o editar usuarios."},
  "admin-user-form": {"duration":14000,"caption":"Capturamos identificación, área y credenciales temporales. Asignamos los roles autorizados. Google es opcional y requiere autorización individual."},
  "admin-user-detail": {"duration":9000,"caption":"La actividad de sesión muestra periodos observados, no mide productividad. El administrador puede consultar la cuenta y sus permisos."},
  "admin-reset": {"duration":9000,"caption":"En Editar usuario se puede restablecer la contraseña sin conocer la anterior. Al guardar, se revocan las sesiones y se exige cambiar la temporal."},
  "admin-areas": {"duration":8000,"caption":"El catálogo administra áreas activas, responsables y asignación de códigos. El encargado debe ser una persona autorizada."},
  "admin-cadido": {"duration":9000,"caption":"Las series se autorizan por área y edición. Deshabilitar una asignación impide nuevas capturas, sin eliminar registros históricos."},
  "admin-info": {"duration":8000,"caption":"La unidad administrativa, fondo, domicilio y hoja inicial se utilizan en los nuevos inventarios de Trámite."},
  "admin-new-cadido": {"duration":10000,"caption":"Las ediciones conservan sus series e históricos. Una edición se puede preparar manualmente o importar desde una plantilla Excel, sin desactivar la última edición activa."},
  "admin-permissions": {"duration":9000,"caption":"La matriz configura los módulos y acciones visibles por rol. El servidor conserva sus controles de acceso; el permiso administrativo esencial está protegido."},
  "audit": {"duration":11000,"caption":"El seguimiento permite consultar inventarios, expedientes, transferencias y bitácora por usuario. Es una consulta de solo lectura."},
  "area-control": {"duration":7000,"caption":"El encargado consulta únicamente el personal y movimientos de su área, sin modificar sus expedientes."},
  "admin-access": {"duration":9000,"caption":"Administración puede bloquear el acceso de una persona a un expediente concreto o restaurar su acceso habitual, según los permisos que ya posee."},
  "admin-physical": {"duration":10000,"caption":"El croquis configura salas, estantes, niveles y secciones. Antes de retirar una ubicación, se revisan los expedientes que contiene y su destino."},
  "concentration": {"duration":10000,"caption":"En Concentración buscamos por sección, serie y expediente. Desplegamos la clasificación y consultamos la disponibilidad."},
  "shelf": {"duration":11000,"caption":"La ficha conserva identificación, clasificación, vigencias, transferencia y recepción. El croquis señala el estante, nivel y sección."},
  "concentration-location": {"duration":9000,"caption":"Administración puede actualizar la ubicación de un expediente disponible sin modificar su etapa ni disponibilidad."},
  "concentration-data": {"duration":8000,"caption":"También se completan las condiciones de acceso, tradición documental y casillas topográficas del formato."},
  "loan-tray": {"duration":6000,"caption":"La bandeja organiza los préstamos activos, próximos a vencer, vencidos, no entregados y devueltos."},
  "loan-select": {"duration":11000,"caption":"Desplegamos la serie. Los préstamos activos y los expedientes con datos incompletos aparecen en rojo y no pueden elegirse."},
  "loan-form": {"duration":15000,"caption":"Consultamos la ubicación, elegimos área y solicitante. La autorización corresponde a la sesión actual. Revisamos y confirmamos la entrega física dentro del horario permitido."},
  "loan-active": {"duration":9000,"caption":"El expediente pasa a Prestado, pero permanece en Concentración. El seguimiento permite consultar responsables y descargar el recibo."},
  "loan-return": {"duration":12000,"caption":"Registramos la condición física de cada expediente recibido. Si hay incidencias, deben describirse. Una devolución parcial conserva los pendientes como prestados."},
  "loan-history": {"duration":7000,"caption":"Al confirmar la devolución completa, recupera su disponibilidad. El historial conserva los movimientos de entrega y devolución."},
  "loan-overdue": {"duration":11000,"caption":"Otro préstamo vencido sigue activo. Podemos emitir un reporte por tardanza. Después de quince días sin devolución queda como No entregado."},
  "loan-reports": {"duration":7000,"caption":"Los reportes permiten consultar los expedientes pendientes y las incidencias notificadas al solicitante."},
  "loan-summary": {"duration":7000,"caption":"El concentrado reúne los expedientes prestados y permite exportar el resultado filtrado a Excel."},
  "loan-requester": {"duration":9000,"caption":"Por solicitante se consultan devoluciones, incidencias y antecedentes de no entrega, con filtros por periodo y estado."},
  "disposal-tray": {"duration":7000,"caption":"Bajas permite consultar expedientes disponibles y propuestas. Para el ejemplo elegimos un expediente histórico con vigencia concluida."},
  "disposal-select": {"duration":9000,"caption":"Desplegamos la serie documental y seleccionamos expedientes de una sola área que estén disponibles en Concentración."},
  "disposal-preview": {"duration":9000,"caption":"Revisamos el listado destinado a Oficina Central. Al registrar la propuesta, los expedientes quedan reservados y no admiten nuevos préstamos."},
  "disposal-review": {"duration":12000,"caption":"Administración registra el resultado del dictamen recibido, su folio y fecha. Confirma expresamente si autoriza la baja o si no procede."},
  "disposal-history": {"duration":8000,"caption":"La baja definitiva permanece en el historial. Si no procede, se libera la reserva y el expediente puede volver a Concentración."},
  "disposal-archive": {"duration":7000,"caption":"El historial de bajas conserva las fichas por sección y serie, con opción de descargar el listado."},
  "transfer-tracking": {"duration":9000,"caption":"El seguimiento muestra las etapas completadas y conserva la relación documental, el dictamen y las evidencias de la transferencia."},
  "transfer-tray": {"duration":6000,"caption":"La bandeja reúne las solicitudes pendientes, observadas y aceptadas."},
  "office": {"duration":9000,"caption":"Con el dictamen favorable, el encargado adjunta el oficio y los formatos por serie, firmados y sellados."},
  "signed": {"duration":8000,"caption":"Administración coteja, firma y sella la evidencia de entrega. Sin ella no puede registrarse la recepción."},
  "welcome": {
    "duration": 8000,
    "caption": "Bienvenidos al sistema de control archivístico de Semarnat Nayarit. Recorramos el ciclo documental con datos ficticios."
  },
  "home": {
    "duration": 7000,
    "caption": "En Inicio encontramos los pendientes operativos por fecha y los últimos cinco movimientos de la bitácora."
  },
  "manual": {
    "duration": 7000,
    "caption": "El manual y los recorridos guiados explican los procesos de acuerdo con el rol autorizado."
  },
  "records": {
    "duration": 5000,
    "caption": "En Trámite, cada área registra y consulta sus propios inventarios."
  },
  "header": {
    "duration": 10000,
    "caption": "Los datos del área son automáticos. Elegimos una sección y una serie asignadas del catálogo autorizado."
  },
  "capture": {
    "duration": 16000,
    "caption": "Capturamos el año, número, asunto, fechas y soporte. La clave, los valores y vigencias se calculan automáticamente. Indicamos acceso, tradición documental y observaciones."
  },
  "validation": {
    "duration": 9000,
    "caption": "La apertura no puede ser futura ni el cierre anterior a ella. También se impiden inventarios activos duplicados por área y serie."
  },
  "saved": {
    "duration": 6000,
    "caption": "El inventario se agrupa por sección y serie. Podemos desplegar sus expedientes y consultarlos."
  },
  "transfer-origin": {
    "duration": 8000,
    "caption": "Elegimos una serie de nuestros inventarios, con expedientes cerrados y vigencia en Trámite cumplida."
  },
  "transfer-select": {
    "duration": 8000,
    "caption": "Marcamos los expedientes elegibles. Los incluidos en solicitudes activas quedan excluidos de una nueva transferencia."
  },
  "transfer-preview": {
    "duration": 9000,
    "caption": "Revisamos la relación documental, enviamos y confirmamos la solicitud. Los expedientes siguen en Trámite."
  },
  "area-approve": {
    "duration": 7000,
    "caption": "El encargado del área verifica la solicitud. Puede dar su visto bueno o devolverla con observaciones."
  },
  "admin-review": {
    "duration": 10000,
    "caption": "Administración captura el fundamento y emite el dictamen favorable. Se autoriza el traslado, pero aún no cambia la etapa archivística."
  },
  "reception": {
    "duration": 13000,
    "caption": "Se selecciona el grupo, se cotejan los documentos y se registra la recepción y ubicación. La caja de Trámite se conserva. Solo entonces ingresan a Concentración."
  },
  "finish": {
    "duration": 6000,
    "caption": "Así integramos seguridad, facilidad de uso y control documental. Gracias por su atención."
  }
};
export const scenes = visualScenes.map(scene => ({
  ...scene, visualDuration:scene.duration, ...fastScript[scene.id]
}));
export const totalDuration = scenes.reduce((sum,scene) => sum+scene.duration,0);
export const offsets = scenes.map((_,i) => scenes.slice(0,i).reduce((sum,scene)=>sum+scene.duration,0));
export function frameAt(elapsed) {
  const safe = Math.max(0,Math.min(totalDuration,elapsed));
  const found = offsets.findIndex((start,i)=>safe < start + scenes[i].duration);
  const index = found < 0 ? scenes.length-1 : found;
  const scene = scenes[index];
  const actualLocal = safe-offsets[index];
  const local = Math.min(scene.visualDuration,actualLocal*scene.visualDuration/scene.duration);
  return { index, scene, local, actualLocal, finished:safe>=totalDuration };
}
export function fieldValue(field, local) {
  if (local < field.at) return "";
  if (field.kind !== "type") return field.value;
  return Array.from(field.value).slice(0, Math.floor((local-field.at)/45)+1).join("");
}
export function fieldIsTyping(field,local) {
  return field.kind==="type" && local>=field.at && local<field.at+Array.from(field.value).length*45;
}

// Mantener el último fotograma mientras termina la narración; nunca saltar una etapa.
export function advanceElapsed(elapsed,delta,allowAdvance) {
 const frame=frameAt(elapsed);
 const end=offsets[frame.index]+frame.scene.duration;
 return Math.min(allowAdvance?end:Math.max(offsets[frame.index],end-1),elapsed+Math.max(0,delta));
}
