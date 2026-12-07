import type { Role } from "./data";

export type ManualSection = { id: string; title: string; steps: string[] };

export function manualFor(role: Role, modules: readonly string[], permissions: readonly string[]) {
  const sections: ManualSection[] = [];
  const has = (permission: string) => permissions.includes(permission);
  const admin = role === "Administrador / Coordinador";
  const areaLead = role === "Encargado de área";
  const add = (module: string, id: string, title: string, steps: string[]) => {
    if (modules.includes(module)) sections.push({ id, title, steps });
  };

  add("inicio", "sesion", "Sesión, Inicio y ayuda", [
    "Entra con tu correo registrado y contraseña. Si el sistema solicita cambiarla, completa ese paso para continuar.",
    "Si el administrador autorizó tu cuenta Google y el servicio está configurado, puedes usar Iniciar sesión con Google. En el primer acceso, por cualquiera de los dos métodos, debes cambiar la contraseña temporal de SEMARNAT antes de trabajar. No introduzcas tu contraseña de Google en ese formulario. Selecciona exactamente el correo autorizado; conserva tus roles y permisos.",
    "En Inicio revisa Actividad reciente y Pendientes operativos. Pulsa un movimiento para abrir el módulo asociado cuando esté disponible.",
    "Abre un módulo desde el menú lateral. Puedes contraer el menú en escritorio o abrirlo desde el botón de navegación en una pantalla pequeña.",
    "Usa la lupa de la barra superior para buscar por folio, código o asunto. Selecciona un resultado autorizado para abrir su módulo.",
    "Abre la campana para revisar avisos. En tu perfil puedes cambiar la contraseña, elegir otro rol asignado o cerrar sesión.",
    "Pulsa el signo de interrogación para la ayuda de la pantalla actual. El libro abre este manual. Descargar PDF guarda una copia de la guía correspondiente a tu rol activo.",
  ]);

  add("tramite", "tramite-consulta", "Archivo de Trámite · Consultar inventarios", [
    "En Mis archivos de Trámite, busca por expediente, asunto, caja o CADIDO. Usa la vista rápida, la edición, la sección y la serie. Más filtros abre los criterios adicionales.",
    "Despliega una sección con Ver series. Pulsa la serie para ver los expedientes o abre el menú de tres puntos del inventario que necesites.",
    ...(admin ? ["Usa Ver archivos de todos los usuarios para consultar inventarios de otras cuentas y acotar por área o usuario."] : areaLead ? ["Usa Ver archivos de mi área para consultar inventarios del personal de tu área y acotar por usuario."] : []),
    "Usa la paginación si hay más resultados. Limpia los filtros antes de iniciar una consulta diferente.",
  ]);

  if (has("register-records")) add("tramite", "tramite-captura", "Archivo de Trámite · Registrar un inventario", [
    "Abre la opción de nuevo inventario. En Datos generales revisa la unidad administrativa, el área generadora, el responsable y su cargo, el fondo, la fecha de elaboración y la hoja inicial. Captura los campos habilitados para tu cuenta.",
    "Elige la edición CADIDO, la sección y la serie. En el paso 1, el sistema verifica si ya tienes un inventario activo para esa serie en el área. Si aparece el aviso, abre Editar / agregar en el inventario existente para incorporar más expedientes.",
    "En el paso 2, Expedientes y revisión, agrega un bloque por expediente y completa sus campos de izquierda a derecha, continuando debajo. Indica número de expediente, año del código, caja si aplica y consecutivo cuando sea editable. Comprueba la clave formada por fondo, sección, serie, número y año.",
    "Escribe un título concreto y describe el asunto. Evita nombres como Varios o Generalidades. Captura las fechas de apertura y cierre que constan en el expediente.",
    "Indica la cantidad de legajos y folios. Cuenta cada hoja una vez. Selecciona soporte físico, electrónico o mixto y los valores documentales aplicables según CADIDO.",
    "En la misma fila verifica los años de conservación en Trámite y Concentración, la vigencia total, el domicilio completo de resguardo y las observaciones pertinentes. Repite la revisión para cada fila del inventario.",
    "Abre la vista previa dentro del paso 2 y comprueba los datos generales, los expedientes, sus códigos y fechas. Corrige lo necesario y guarda cuando el inventario coincida con la documentación.",
  ]);

  if (has("edit-records")) add("tramite", "tramite-edicion", "Archivo de Trámite · Corregir un inventario", [
    "Busca el inventario y abre Editar desde sus acciones. La edición está disponible según el estado del registro y tus permisos.",
    "La edición abre en el paso 2. Selecciona el expediente que vas a corregir o agrega una fila. Revisa los cambios en la vista previa y guarda.",
    "Si el registro ya está protegido por una transferencia, consulta su estado en Transferencias antes de intentar hacer cambios.",
  ]);

  if (admin || areaLead || role === "Personal de área") add("tramite", "tramite-papelera", "Archivo de Trámite · Papelera", [
    "Abre el menú de acciones de Archivo de Trámite y entra a Papelera si aparece para tu cuenta.",
    "Revisa los registros disponibles. Usa Restaurar para devolver un inventario o expediente a la consulta de Trámite cuando el estado lo permita.",
    "Las acciones definitivas se confirman desde la pantalla de papelera y dependen del estado y de los vínculos del registro. Revisa el folio antes de confirmarlas.",
  ]);

  add("concentracion", "concentracion-consulta", "Archivo de Concentración · Consulta y ubicación", [
    admin ? "Consulta expedientes de las áreas y usa Más filtros para acotar por área generadora o usuario de registro."
      : areaLead ? "Consulta expedientes de tu área y usa Más filtros para acotar por usuario de registro."
      : role === "Encargado de préstamos / Control archivístico" ? "Consulta los expedientes autorizados de las áreas. Puedes acotar por área y usuario de registro."
      : "Consulta los expedientes que registraste y que tu cuenta tiene autorizados.",
    "Abre una sección y una serie para ver sus expedientes. Usa el buscador de la serie o Filtrar por año. En Ver detalle revisa clasificación, disponibilidad y última ubicación, según tu acceso.",
    "Un expediente prestado permanece en Concentración. La devolución física actualiza su disponibilidad. Los expedientes en propuesta de baja o con baja definitiva quedan fuera del listado activo.",
    ...(!admin ? ["Cuando un expediente prestado aparece bloqueado, espera la devolución para volver a consultar su detalle, según tus permisos."] : []),
    ...(admin && has("update-location") ? ["Para corregir una ubicación, abre Editar ubicación en el detalle, completa las referencias físicas y guarda. La recepción física debe estar registrada cuando corresponda."] : []),
  ]);

  if (has("download-inventories")) {
    if (role !== "Encargado de préstamos / Control archivístico") add("inventarios", "excel-tramite", "Inventarios Excel · Archivo de Trámite", [
      "Abre Inventarios Excel y elige Inventario de archivo de trámite. Selecciona la sección y la serie documental.",
      "Usa Año de la clave archivística para acotar por el año del código. Periodo de apertura filtra por fecha de apertura; Personalizado permite indicar Desde y Hasta.",
      ...(admin ? ["Puedes seleccionar áreas y usuarios dentro de tu alcance."] : areaLead ? ["Puedes seleccionar usuarios de tu área."] : ["La consulta respeta el alcance de tu cuenta."]),
      "Pulsa Ver vista previa y coteja los encabezados, claves, números originales de expediente y total. Descarga el Excel institucional o regresa para ajustar los filtros.",
      "Limpiar filtros restablece la selección. Cambiar tipo de inventario regresa al menú de inventarios.",
    ]);
    if (role !== "Encargado de préstamos / Control archivístico") add("inventarios", "excel-guia", "Inventarios Excel · Guía de archivo documental", [
      "Elige Guía de archivo documental y selecciona Archivo de Trámite o Archivo de Concentración; no se combinan. Selecciona una o varias secciones y años. Se incluyen automáticamente todas sus series; sin selección se incluyen todas las opciones autorizadas.",
      "Selecciona una edición CADIDO registrada (si solo existe una, es automática) y áreas según tu rol. Más filtros permite acotar series, fechas de apertura y usuarios. La fecha de elaboración es automática.",
      "Pulsa Ver vista previa. Revisa las cantidades de expedientes únicos, fechas extremas y domicilios por serie. Usa Anterior y Siguiente para consultar las hojas.",
      "Descargar guía Excel genera un libro con hojas por área, edición y sección, con hasta once series por hoja. Los expedientes abiertos se identifican sin inventar una fecha de cierre.",
      "Verifica que el encabezado corresponda al tipo de archivo seleccionado. Los nombres y cargos disponibles aparecen en los recuadros inferiores de firmas; el espacio superior queda libre para firmar. Completa los responsables no identificados conforme al formato institucional.",
      "Al cambiar el tipo de archivo se limpian las selecciones y se cargan las opciones correspondientes. Limpiar filtros conserva el tipo de archivo; Volver a filtros permite ajustar la consulta.",
    ]);
    add("inventarios", "excel-concentracion", "Inventarios Excel · Archivo de Concentración", [
      "Elige Inventario de archivo de concentración. Selecciona sección, serie y periodo de apertura.",
      ...(admin || role === "Encargado de préstamos / Control archivístico" ? ["Acota por áreas y usuarios cuando sea necesario."] : areaLead ? ["Acota por usuarios de tu área."] : ["La consulta respeta el alcance de tu cuenta."]),
      ...(admin ? ["Marca Incluir ubicación física únicamente si necesitas la plantilla con ubicación interna en la columna AE. Sin marcar se descarga la plantilla normal."] : ["Tu rol descarga la plantilla normal, sin la columna de ubicación interna."]),
      "Revisa la vista previa y descarga Excel. Comprueba números de expediente, claves y marcas topográficas M, N y P, que se representan con S cuando corresponden. Ambas plantillas presentan el detalle centrado horizontal y verticalmente.",
      "Limpiar filtros restablece la selección. Cambiar tipo de inventario regresa al menú.",
    ]);
  }

  add("transferencias", "transferencias-consulta", "Transferencias · Consultar seguimiento", [
    "Abre la bandeja de Transferencias y busca por clave archivística completa o parcial, serie, área o solicitante; combina la búsqueda con los filtros de estado. Al seleccionar expedientes para transferir también puedes buscar por clave archivística.",
    "Abre la solicitud. Revisa los inventarios, los expedientes, las observaciones y el Historial administrativo para ubicar la etapa del trámite.",
    "En Identificación archivística coteja la clave completa, el número de expediente, la sección y la serie. Al descargar el inventario de transferencia primaria verifica que el número de expediente coincida con el registrado.",
  ]);
  if (has("prepare-transfers")) add("transferencias", "transferencias-envio", "Transferencias · Preparar, corregir y enviar", [
    "Abre Nueva transferencia, selecciona archivos de una sola área y marca los expedientes que enviarás. En el flujo habitual, deben estar cerrados y haber cumplido la vigencia en Trámite.",
    admin || areaLead
      ? "Revisa la vista previa y confirma el envío. Las solicitudes que registra tu rol avanzan directamente a dictamen administrativo."
      : "Revisa la vista previa y confirma el envío. En el flujo habitual la solicitud pasa al encargado para visto bueno y después a Administración.",
    "Si recibes observaciones, consulta el motivo, corrige lo señalado y registra una nueva solicitud con los expedientes que correspondan.",
  ]);
  if (areaLead && has("approve-area-transfers")) add("transferencias", "transferencias-area", "Transferencias · Visto bueno del área", [
    "Busca la solicitud de tu área pendiente de visto bueno. Abre el folio y verifica que corresponda a los inventarios entregados para revisión.",
    "Revisa la selección y los expedientes. Si procede, da el visto bueno para que avance a revisión administrativa. Si requiere correcciones, utiliza la opción de devolución disponible y explica el motivo.",
  ]);
  if (admin && (has("review-transfers") || has("accept-transfers"))) add("transferencias", "transferencias-admin", "Transferencias · Revisión administrativa", [
    "Selecciona un folio pendiente de revisión administrativa. Coteja los datos de la solicitud y su inventario.",
    ...(has("review-transfers") ? ["Si detectas diferencias, utiliza Devolver con observaciones y anota qué debe corregir el área."] : []),
    ...(has("accept-transfers") ? ["Si procede, abre Emitir dictamen, captura el fundamento y confirma. El dictamen favorable habilita las evidencias de entrega. La etapa cambia al confirmar la recepción física."] : []),
  ]);
  if (admin && (has("accept-transfers") || has("update-location"))) add("transferencias", "transferencias-recepcion", "Transferencias · Recepción física", [
    "Abre la solicitud aceptada y revisa el oficio y la entrega firmada. Cuando la evidencia esté registrada, abre Registrar recepción.",
    "Coteja los expedientes y marca solo los que compartirán la misma ubicación. Si hay faltantes o daños, registra Diferencias pendientes y describe lo ocurrido.",
    "Para una recepción correcta, captura fecha, zona, sala, estante, nivel y sección física. Verifica el croquis y guarda. Repite por cada lote pendiente.",
    "Una vez completa la recepción, consulta la ubicación en Seguimiento y las fechas, responsables y lotes en Historial.",
  ]);

  add("prestamos", "prestamos-seguimiento", "Préstamos · Seguimiento y vencimientos", [
    "En la bandeja consulta Activos, Próximos a vencer, Vencidos, Ocultos no entregados y Devueltos. Usa el buscador o aplica los filtros.",
    "En el menú de tres puntos del folio abre Ver seguimiento, Ver detalle o Ver historial. Si el préstamo reúne varios expedientes, verifica el estado de cada uno.",
    "El aviso de devolución muestra una cuenta regresiva de días, horas, minutos y segundos hasta el límite de devolución (hora de Tepic). Si un expediente sigue pendiente 15 días después del vencimiento, el sistema lo marca como No entregado. Consulta su folio en Ocultos no entregados y registra la devolución cuando se reciba físicamente, si tu cuenta tiene permiso.",
    "En el menú general abre Reportes de préstamos vencidos. En Ver reporte consulta la incidencia, los expedientes y sus estados de devolución. Emitir reporte solo se habilita en préstamos vencidos y se permite una vez por folio.",
    "En Historial del solicitante, elige área, persona y período. Pulsa los indicadores para ver solicitados, devueltos, antecedentes de no entrega o devoluciones con incidencias. Los mismos indicadores funcionan en la ventana del historial reciente.",
    "En Concentrado de préstamos, abre Filtros para acotar el listado. Cada fila representa un expediente y la descarga incluye todas las páginas del resultado filtrado.",
  ]);
  if (has("register-loans")) add("prestamos", "prestamos-entrega", "Préstamos · Registrar entrega física", [
    "Abre Registrar préstamo. Despliega la serie y marca los expedientes que entregarás. Puedes incluir varios en un mismo folio.",
    "Verifica que cada expediente esté disponible, tenga recepción física confirmada, ubicación y datos de acceso y tradición documental. Los expedientes en propuesta de baja quedan fuera de la selección.",
    "Selecciona el área y la persona solicitantes, la persona que entrega y la fecha prevista de devolución. Captura quién recibe físicamente y cualquier observación.",
    "Abre la confirmación de entrega física y confirma cuando hayas entregado la documentación. Verifica el folio y consulta el recibo.",
  ]);
  if (has("register-returns")) add("prestamos", "prestamos-devolucion", "Préstamos · Registrar devolución física", [
    "Localiza el préstamo activo y abre Registrar devolución. Revisa la fecha real y quién recibe.",
    "Marca cada expediente recibido e indica Buen estado o Con incidencias. Usa Observaciones para precisar lo ocurrido. Si se extrajo de otra ubicación, revisa la anterior y asigna el destino cuando corresponda.",
    "Deja sin marcar los expedientes faltantes. La devolución parcial mantiene el préstamo activo hasta recibir el resto.",
    "Revisa la selección y confirma la devolución. El folio se cierra al recibir el último expediente pendiente.",
  ]);

  if (admin || areaLead) add("bajas", "bajas-propuesta", "Bajas · Preparar y consultar propuestas", [
    admin
      ? "Abre Bajas. En Expedientes disponibles consulta los expedientes de Concentración que se pueden proponer. Usa Más filtros para buscar por nombre o número, área, año o fecha de cierre."
      : "Abre Bajas. En Expedientes disponibles consulta los expedientes de tu área. Usa Más filtros para buscar por nombre o número y acotar por año o fecha de cierre.",
    "Pulsa Nueva propuesta. Elige el área cuando aparezca ese selector, despliega las series y marca solo los expedientes que correspondan a una misma área.",
    "Pulsa Revisar selección, verifica los expedientes y usa Registrar propuesta. El sistema genera el folio y reserva los expedientes. Desde ese momento quedan fuera del listado activo de Concentración y de la selección de préstamos.",
    "En propuesta muestra los folios pendientes de dictamen. En las pestañas de propuestas, Más filtros permite buscar por folio, solicitante, sección o serie y acotar por año o fecha de propuesta. Usa los tres puntos para abrir Ver detalle cuando tu cuenta lo permita. El Excel de bajas definitivas incluye espacios de firma con los nombres registrados del solicitante y del administrador responsable de la resolución.",
    "No procedieron muestra las resoluciones que liberan los expedientes para su uso habitual. Bajas definitivas identifica las bajas autorizadas.",
    ...(admin ? ["Mis bajas reúne las propuestas que registraste con tu cuenta. Desde Ver detalle puedes descargar el listado del folio."] : ["Consulta el resultado de las propuestas de tu área. Administración registra el dictamen y tiene acceso al archivo histórico de las bajas definitivas."]),
  ]);

  if (admin) add("bajas", "bajas-dictamen", "Bajas · Registrar dictamen y consultar el archivo histórico", [
    "Abre Ver detalle de un folio En propuesta. Coteja la sección, la serie, la clave archivística y los expedientes con la relación enviada a Oficina Central.",
    "Cuando recibas el dictamen, elige Baja autorizada o No procede. Captura folio, fecha y observaciones, confirma el resultado y pulsa Registrar resolución.",
    "Las bajas definitivas quedan fuera del listado activo y los préstamos. En Bajas definitivas, abre Ver detalle para consultar el dictamen y descargar el listado con la ubicación topográfica registrada cuando exista.",
    "Abre Expedientes dados de baja para consultar el archivo histórico por sección y serie. Usa Filtros para acotar por área, edición, año y fecha de baja, o mostrar las cinco series más recientes. Descarga el listado Excel de todos los resultados filtrados o del historial completo.",
  ]);

  add("control-area", "control-area", "Seguimiento por área · Consultar actividad del personal", [
    "Abre Seguimiento por área y busca a una persona por nombre o correo. Abre sus acciones y entra a su seguimiento.",
    "Explora las pestañas de inventarios, expedientes, transferencias y bitácora. Usa la paginación cuando corresponda.",
    "Identifica el folio y la fecha del movimiento antes de buscar el registro en el módulo correspondiente.",
  ]);

  if (admin && has("manage-users")) {
    add("administracion", "admin-usuarios", "Administración · Usuarios", [
      "La columna Conexión distingue En línea, Ausente y Offline del estado administrativo de la cuenta. Filtra por conexión y pulsa el indicador para consultar el último inicio y actividad registrados en horario de Tepic. Es una estimación, no una prueba de trabajo efectivo.",
      "Abre Usuarios. Busca por nombre o correo y revisa área, estado y roles desde el detalle.",
      "Para una cuenta nueva, captura el nombre, apellidos, correo y área. Asigna sus roles y completa los requisitos que muestra el formulario.",
      "Antes de registrar, abre Configurar cuenta Google en Método de acceso. Marca Permitir acceso con Google; revisa el correo autocompletado, corrígelo si corresponde y escribe el motivo obligatorio. Guarda el usuario.",
      "Filtra por Normal o Normal y Google. Para una cuenta existente, usa Configurar acceso Google en sus acciones. Solo las cuentas expresamente autorizadas y activas pueden acceder mediante Google.",
      "Para una cuenta existente, abre Editar o Permisos según la acción necesaria. Revisa los datos y guarda.",
    ]);
    add("administracion", "admin-areas", "Administración · Áreas, permisos y seguimiento", [
      "Abre Áreas para consultar las unidades y su relación. Usa las acciones disponibles si corresponde registrar o actualizar un área.",
      "En Roles y permisos, revisa qué acciones se asignan a cada rol. Guarda los cambios desde la interfaz.",
      "En Seguimiento por área, busca al personal y abre su detalle. Consulta inventarios, expedientes, transferencias o bitácora según la información que necesites.",
    ]);
    add("administracion", "admin-maintenance", "Administración · Mantenimiento de base de datos", [
      "Usa el drawer para navegar por los apartados. Ampliar pantalla ocupa toda la ventana del navegador; Escape o Restaurar pantalla devuelve la vista normal. Comprobar conexión ejecuta una consulta real de MySQL y muestra versión, fecha y latencia observada.",
      "En Programación, instala primero la migración de las dos tablas. Registra un diagnóstico cada 1, 7 o 30 días, selecciona su primera ejecución y antigüedad, y activa el programa. Puedes pausarlo y consultar las últimas 30 ejecuciones sin eliminar su historial. Los diagnósticos se ejecutan en el servidor mientras esté disponible y no realizan purgas ni ANALYZE.",
      "En Respaldos y recuperación, comprueba los requisitos de infraestructura. Solo cuando esté configurado el destino persistente privado, genera una copia cifrada, verifica su integridad y descárgala para conservar una copia externa. Puedes programar un intento diario en UTC; no se activa por defecto ni borra copias.",
      "La comprobación criptográfica no sustituye una restauración de prueba. Sigue el procedimiento técnico para extraer el SQL e importarlo únicamente en una instancia aislada. No existe un botón que restaure la base de producción.",
      "En Historial y tendencias consulta datos e índices, hallazgos, controles no disponibles, consultas lentas acumuladas y procesos activos. Los puntos corresponden a diagnósticos programados; requieren la migración previa y ejecuciones registradas.",
      "Abre Mantenimiento, selecciona la antigüedad que quieres revisar (30, 60, 90, 180 o 365 días) y pulsa Ejecutar diagnóstico. Puedes exportar los resultados en JSON para compararlos con futuras revisiones.",
      "Revisa la capacidad estimada de cada tabla, los registros antiguos, los controles de integridad, los índices y las consultas con mayor tiempo acumulado. Una consulta no disponible no equivale a cero hallazgos. Las recomendaciones de índices requieren evaluación técnica antes de aplicarse.",
      "La papelera se revisa con su política existente de 60 días. Las bajas definitivas, expedientes, bitácoras, sesiones y notificaciones no se eliminan desde Mantenimiento. La antigüedad no constituye una autorización de depuración.",
      "Para actualizar estadísticas del optimizador, elige una tabla InnoDB elegible de hasta 64 MiB estimados. Confirma que existe un respaldo recuperable y una ventana de mantenimiento, y escribe ACTUALIZAR seguido del nombre de la tabla. MySQL puede bloquear accesos brevemente. No ejecutes durante la operación normal.",
      "Comprueba el resultado de MySQL y la bitácora, y vuelve a ejecutar el diagnóstico. La creación o eliminación de índices, reconstrucción de tablas, purgas, cambios de configuración y restauración se reservan a mantenimiento especializado.",
    ]);
    add("administracion", "admin-catalogos", "Administración · CADIDO, ubicaciones y acceso", [
      "En Nuevo CADIDO, Ediciones registradas permite reactivar o desactivar una edición sin eliminar sus series, asignaciones ni expedientes. Reactiva primero la edición anterior y verifica sus autorizaciones por área antes de desactivar la nueva. No se permite desactivar la última edición activa. Las nuevas capturas no pueden usar una edición desactivada.",
      "En Catálogo de áreas puedes cambiar el encargado y asignar series CADIDO por edición. Usa Nuevo CADIDO para gestionar ediciones y revisa las autorizaciones antes de usarlas en Trámite.",
      "En Editar información revisa los datos predeterminados que usa el asistente de inventarios.",
      "En Ubicación física verifica la zona, la sala, el estante, el nivel y la sección antes de hacer cambios. Consulta la ocupación y reubica los expedientes cuando corresponda.",
      "Usa Acceso de información para gestionar restricciones individuales sobre expedientes de Concentración. Consulta Seguimiento por área para verificar movimientos. En Pruebas puedes gestionar el modo de pruebas de transferencias.",
    ]);
  }
  return sections;
}
