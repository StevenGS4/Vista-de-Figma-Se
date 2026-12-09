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
  s("records","tramite","records",10,"Archivo de trámite","El personal registra expedientes de su propia área y consulta los inventarios por sección y serie.",personal),
  s("header","tramite","header",18,"Clasificación documental","Los datos institucionales se recuperan del catálogo. Solo se eligen secciones y series asignadas al área.",personal,[f("Sección documental","2C · ASUNTOS JURÍDICOS",3,"select"),f("Serie documental",series,7,"select")]),
  s("capture","tramite","capture",22,"Captura de expedientes","La clave archivística se calcula a partir de la serie, el consecutivo y el año; el CADIDO determina los valores y los plazos.",personal,[f("Número de caja","12",1),f("Año del código archivístico","2023",2),f("Número de expediente","1",3),f("Asunto o descripción",subject,4),f("Inicio / Apertura","2023-01-10",8,"date"),f("Fecha de cierre","2023-12-15",10,"date"),f("Número de legajos","2",12),f("Número de folios","148",13),f("Soporte documental","Físico",14,"select")]),
  s("validation","tramite","validation",15,"Tolerancia a errores","La apertura debe ser válida y el cierre no puede ser anterior. El sistema también verifica que no exista otro inventario activo para la misma área y serie.",personal),
  s("saved","tramite","saved",12,"Inventario registrado","El ejemplo conserva una clave única, la vigencia documental y los datos de control. Registro simulado, sin persistencia.",personal),
  s("transfer-origin","transferencias","transfer-origin",13,"Transferencia primaria","El personal identifica el inventario de origen. En el ejemplo, los dos años de vigencia en Trámite ya se cumplieron.",personal),
  s("transfer-select","transferencias","transfer-select",13,"Seleccionar expedientes","Se seleccionan los expedientes cerrados y elegibles, sin transferir duplicados o expedientes que no cumplen los requisitos.",personal),
  s("transfer-preview","transferencias","transfer-preview",14,"Vista previa y solicitud","Antes de enviar se revisan las claves y la relación documental. La solicitud pasa al encargado de área.",personal),
  s("area-approve","transferencias","approval",13,"Visto bueno del área","El encargado coteja los expedientes y emite el visto bueno. El personal no puede sustituir la autorización del responsable.",lead),
  s("admin-review","transferencias","approval",14,"Revisión administrativa","Administración revisa la solicitud y su documentación; una aceptación cambia la etapa documental, pero no acredita aún la recepción física.",admin),
  s("reception","transferencias","reception",18,"Recepción física","Se coteja el expediente y se registra la ubicación. El resguardo queda identificado por sala, estante, nivel y sección.",admin,[f("Sala","Sala 1",2,"select"),f("Estante","2",5,"select"),f("Nivel","3",7,"select"),f("Sección física","4",9,"select"),f("Caja","12",11),f("Observaciones","Recibido completo y cotejado.",12)]),
  s("concentration","concentracion","concentration",15,"Archivo de concentración","La consulta reúne clasificación, vigencia, recepción y disponibilidad. El expediente ya no se edita como un inventario de Trámite.",admin,[f("Buscar expediente","Informe jurídico",2)]),
  s("shelf","concentracion","shelf",13,"Localización física","El croquis identifica el nivel y la sección exacta del estante. La ubicación permite localizar el expediente físico sin recorrer todo el archivo."),
  s("loan-select","prestamos","loan-select",17,"Disponibilidad antes del préstamo","Un expediente prestado o incompleto no puede seleccionarse. El panel rojo señala No disponible y conserva la fecha prevista.",loans),
  s("loan-form","prestamos","loan-form",20,"Entrega física del préstamo","Se registra el solicitante, la fecha prevista y las personas que autorizan, entregan y reciben.",loans,[f("Área solicitante",area,2,"select"),f("Persona solicitante","Persona solicitante de ejemplo",4,"select"),f("Fecha prevista de devolución","2026-12-11",6,"date"),f("Persona que entrega","Control archivístico (ejemplo)",8,"select"),f("Persona que recibe","Persona solicitante de ejemplo",10),f("Observaciones","Consulta de antecedentes.",13)]),
  s("loan-active","prestamos","loan-active",12,"Control de préstamos","La disponibilidad del expediente cambia a Prestado en la simulación. El préstamo permanece activo hasta registrar la devolución.",loans),
  s("loan-return","prestamos","loan-return",16,"Devolución y trazabilidad","La devolución física registra la condición y conserva el historial. Al devolver el expediente queda nuevamente disponible.",loans,[f("Condición del expediente","Completo y sin incidencias",3,"select"),f("Observaciones","Reintegrado a su ubicación física.",6)]),
  s("disposal-select","bajas","disposal-select",15,"Bajas documentales","Para este ejemplo se consulta otro expediente histórico cuyo plazo documental ya concluyó. Se revisa antes de proponer su baja.",lead),
  s("disposal-review","bajas","disposal-review",14,"Propuesta y resolución","La propuesta no equivale a una baja definitiva. Administración registra el dictamen recibido; un expediente propuesto no debe entrar a un nuevo préstamo.",admin,[f("Folio de dictamen","DICTAMEN-DEMO-001",3),f("Fecha del dictamen","2026-12-09",6,"date"),f("Resolución","Baja definitiva",8,"select")]),
  s("exports","inventarios","exports",13,"Inventarios y reportes","Los inventarios Excel se generan a partir de la información clasificada, con filtros por área, sección, serie y periodo.",admin,[f("Tipo de inventario","Inventario de archivo de concentración",2,"select"),f("Sección documental","2C · ASUNTOS JURÍDICOS",5,"select"),f("Serie documental",series,7,"select")]),
  s("admin-users","administracion","admin-users",14,"Seguridad y usuarios","La administración controla las cuentas y los roles. Los permisos delimitan qué módulos y operaciones corresponden a cada perfil."),
  s("admin-cadido","administracion","admin-cadido",13,"Configuración institucional y CADIDO","Las áreas reciben códigos del catálogo autorizado. Los plazos, los valores documentales y la ubicación física se configuran de forma centralizada."),
  s("admin-permissions","administracion","admin-permissions",14,"Roles y permisos","Personal, encargado de área, encargado de préstamos y administrador tienen responsabilidades distintas. Los permisos se verifican también en el servidor."),
  s("audit","administracion","audit",13,"Seguimiento y consistencia","La bitácora permite consultar los movimientos documentales; la actividad de sesión es un historial independiente de tiempo observado."),
  s("schema","administracion","schema",20,"Arquitectura y almacenamiento","React y TypeScript en la interfaz; Node.js y Express en la API; MySQL organiza datos mediante claves, relaciones, vistas y procedimientos. Los triggers protegen la integridad. La demostración no ejecuta SQL."),
  s("finish","inicio","finish",12,"Gracias por su atención","El ciclo documental integra facilidad de uso, seguridad, validación, trazabilidad y control archivístico. Al concluir desaparecen los datos de ejemplo.")
];
// Se conservan las marcas visuales originales. El reloj de reproducción recorre
// cada etapa a la velocidad necesaria para completar el guion en 3:30.
const fastScript = {
  "welcome": {
    "duration": 7000,
    "caption": "Bienvenidos al sistema de control archivístico de Semarnat Nayarit. Conozcamos el ciclo documental."
  },
  "home": {
    "duration": 6000,
    "caption": "En Inicio consultamos los pendientes y movimientos recientes de cada usuario."
  },
  "manual": {
    "duration": 6000,
    "caption": "El manual y los recorridos guiados facilitan el uso según el rol."
  },
  "records": {
    "duration": 5000,
    "caption": "En Trámite, cada área registra y consulta sus propios inventarios."
  },
  "header": {
    "duration": 9000,
    "caption": "Seleccionamos la sección y la serie autorizadas. El catálogo proporciona los datos institucionales y las vigencias."
  },
  "capture": {
    "duration": 13000,
    "caption": "Capturamos el número, el asunto y las fechas del expediente. La clave, los valores documentales y los plazos se determinan según el CADIDO."
  },
  "validation": {
    "duration": 8000,
    "caption": "Las validaciones evitan fechas inválidas, cierres anteriores a la apertura e inventarios duplicados por área y serie."
  },
  "saved": {
    "duration": 5000,
    "caption": "El inventario queda registrado con su clasificación y vigencia documental."
  },
  "transfer-origin": {
    "duration": 6000,
    "caption": "Para transferir, elegimos el inventario cuya vigencia en Trámite ya concluyó."
  },
  "transfer-select": {
    "duration": 6000,
    "caption": "Seleccionamos únicamente los expedientes cerrados que cumplen los requisitos de transferencia."
  },
  "transfer-preview": {
    "duration": 7000,
    "caption": "Revisamos la relación documental y enviamos la solicitud al encargado del área."
  },
  "area-approve": {
    "duration": 6000,
    "caption": "El encargado coteja la documentación y registra su visto bueno."
  },
  "admin-review": {
    "duration": 7000,
    "caption": "Administración revisa y acepta la transferencia. Todavía falta confirmar la recepción física."
  },
  "reception": {
    "duration": 10000,
    "caption": "Al recibir los expedientes, registramos su ubicación exacta: sala, estante, nivel, sección y caja."
  },
  "concentration": {
    "duration": 7000,
    "caption": "En Concentración buscamos expedientes por su clasificación y consultamos su disponibilidad y ubicación."
  },
  "shelf": {
    "duration": 6000,
    "caption": "El croquis señala el lugar exacto para localizar el expediente físico."
  },
  "loan-select": {
    "duration": 8000,
    "caption": "Los expedientes disponibles pueden prestarse. Los que ya están prestados aparecen bloqueados en rojo."
  },
  "loan-form": {
    "duration": 11000,
    "caption": "Registramos al solicitante, las personas responsables y la fecha prevista de devolución. Después confirmamos la entrega física."
  },
  "loan-active": {
    "duration": 6000,
    "caption": "El préstamo activo impide que se vuelva a prestar el mismo expediente."
  },
  "loan-return": {
    "duration": 8000,
    "caption": "Al devolverlo, registramos su condición y observaciones. El historial se conserva y recupera su disponibilidad."
  },
  "disposal-select": {
    "duration": 7000,
    "caption": "Para la baja, seleccionamos otro expediente histórico cuya vigencia documental ya concluyó."
  },
  "disposal-review": {
    "duration": 8000,
    "caption": "La propuesta bloquea nuevos préstamos. Solo con el dictamen correspondiente se registra la resolución definitiva."
  },
  "exports": {
    "duration": 7000,
    "caption": "Generamos inventarios y reportes Excel filtrados por área, sección, serie y periodo."
  },
  "admin-users": {
    "duration": 6000,
    "caption": "Administración gestiona usuarios, estados de cuenta y accesos institucionales."
  },
  "admin-cadido": {
    "duration": 6000,
    "caption": "El catálogo autorizado establece las series, valores documentales y plazos de conservación."
  },
  "admin-permissions": {
    "duration": 7000,
    "caption": "Los cuatro roles tienen permisos diferenciados, con controles de autorización también en el servidor."
  },
  "audit": {
    "duration": 6000,
    "caption": "La bitácora conserva los movimientos y permite dar seguimiento a las operaciones."
  },
  "schema": {
    "duration": 10000,
    "caption": "React y TypeScript forman la interfaz; Node y Express, el servidor. MySQL protege la integridad mediante relaciones, triggers y procedimientos."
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
