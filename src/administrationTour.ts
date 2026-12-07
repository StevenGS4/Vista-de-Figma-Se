import { areaControlTour } from "./areaControlTour";

type Language = "es" | "en";
type Copy = readonly [title: string, es: string, englishTitle: string, en: string];
type Rule = readonly [selector: string, ...copy: Copy];

const ordered = (prefix: string, copies: readonly Copy[]): Rule[] =>
  copies.map((copy, index) => [`${prefix}:nth-child(${index + 1})`, ...copy]);

const tabs: Rule[] = [
  ['[data-admin-tour-tab="maintenance"]', "Mantenimiento", "Consulta el estado de MySQL, la antigüedad de registros, la integridad y los índices. Las operaciones de estadísticas requieren respaldo y confirmación.", "Maintenance", "Review MySQL status, record age, integrity and indexes. Statistics updates require a backup and confirmation."],
  ['[data-admin-tour-tab="users"]', "Usuarios", "Registra cuentas, edita su adscripción y consulta la actividad de sesión de cada persona.", "Users", "Create accounts, edit departments and review individual session activity."],
  ['[data-admin-tour-tab="areas"]', "Catálogo de áreas", "Administra las áreas y sus encargados. Desde cada área puedes asignar series CADIDO por edición.", "Department directory", "Manage departments and their leads, and assign CADIDO series by edition."],
  ['[data-admin-tour-tab="tramite-info"]', "Editar información", "Define los datos de encabezado y resguardo que se copiarán a los nuevos inventarios de Trámite.", "Edit information", "Set the header and storage details copied into new Filing inventories."],
  ['[data-admin-tour-tab="new-cadido"]', "Nuevo CADIDO", "Crea y activa una edición con sus series, plazos y valores. La asignación a cada área se hace en Catálogo de áreas.", "New CADIDO", "Create and activate an edition with series, terms and values. Assign it to departments in the directory."],
  ['[data-admin-tour-tab="permissions"]', "Roles y permisos", "Ajusta los módulos y acciones que muestra la interfaz para cada rol.", "Roles and permissions", "Adjust the modules and actions the interface shows for each role."],
  ['[data-admin-tour-tab="activity"]', "Seguimiento por área", "Consulta inventarios, expedientes, transferencias y bitácora de una persona. La consulta es de solo lectura.", "Department oversight", "Review someone's inventories, case files, transfers and activity log in read-only mode."],
  ['[data-admin-tour-tab="information-access"]', "Acceso de información", "Configura un bloqueo individual para un expediente de Concentración.", "Information access", "Set an individual viewing restriction for a Records Center file."],
  ['[data-admin-tour-tab="physical-layout"]', "Ubicación física", "Administra salas, estantes, niveles y secciones. Consulta qué expedientes ocupan una posición antes de retirarla.", "Physical locations", "Manage rooms, shelves, levels and sections. Check which files occupy a location before removing it."],
  ['[data-admin-tour-tab="transfer-tests"]', "Pruebas", "Controla el modo que permite probar transferencias con expedientes abiertos o plazos pendientes.", "Tests", "Control the mode for testing transfers with open files or pending retention periods."],
];

const roleOptions: Copy[] = [
  ["Personal de área", "Asigna este rol a quienes registran y consultan expedientes de su área.", "Department staff", "Assign this role to people who register and view their department's files."],
  ["Encargado de área", "Asigna este rol a quien supervisa inventarios y transferencias de su área.", "Department lead", "Assign this role to the person overseeing department inventories and transfers."],
  ["Encargado de préstamos", "Asigna este rol a quien registra préstamos, devoluciones y resguardo documental.", "Loan officer", "Assign this role to the person managing loans, returns and record storage."],
  ["Administrador / Coordinador", "Asigna este rol para tareas de coordinación y administración. Tu propia cuenta debe conservarlo.", "Administrator / Coordinator", "Assign this role for coordination and administration. Your own account must retain it."],
];

const pagination = (prefix: string): Rule[] => [
  [`${prefix} button:first-child`, "Página anterior", "Regresa a los resultados anteriores con los mismos filtros.", "Previous page", "Go back to the previous results with the same filters."],
  [`${prefix} button:last-child`, "Página siguiente", "Continúa con el siguiente grupo de resultados sin cambiar la búsqueda.", "Next page", "Continue to the next group without changing the search."],
];

const back: Rule = [".text-button", "Volver al listado", "Regresa a la lista desde la que abriste esta ficha o formulario.", "Back to the list", "Return to the list that opened this profile or form."];
const cancel: Rule = [".form-actions .button--secondary, .modal__footer .button--secondary", "Cancelar", "Cierra este formulario y descarta los cambios pendientes de esta pantalla.", "Cancel", "Close this form and discard changes pending on this screen."];
const save = (selector: string, title: string, es: string, englishTitle: string, en: string): Rule =>
  [selector, title, es, englishTitle, en];

const permissions: Copy[] = [
  ["Registrar expedientes", "Muestra el acceso a crear expedientes nuevos.", "Register files", "Shows the action to create case files."],
  ["Editar expedientes", "Muestra la edición de expedientes que el rol puede modificar.", "Edit files", "Shows editing for files the role can modify."],
  ["Consultar expedientes", "Muestra las consultas de expedientes dentro del alcance del rol.", "View files", "Shows file browsing within the role's scope."],
  ["Preparar transferencias", "Muestra el acceso a preparar una solicitud de transferencia.", "Prepare transfers", "Shows the action to prepare a transfer request."],
  ["Dar visto bueno de área", "Muestra la acción de visto bueno de las solicitudes que corresponden al área.", "Approve department transfers", "Shows approval for requests within the department's scope."],
  ["Revisar transferencias", "Muestra el acceso a revisar solicitudes de transferencia.", "Review transfers", "Shows the action to review transfer requests."],
  ["Aceptar transferencias", "Muestra la acción de aceptar las transferencias que corresponden al rol.", "Accept transfers", "Shows acceptance actions for transfers within the role's scope."],
  ["Registrar préstamos", "Muestra el acceso al registro de salidas en préstamo.", "Register loans", "Shows access to loan registration."],
  ["Registrar devoluciones", "Muestra el registro de la recepción de expedientes prestados.", "Register returns", "Shows the action to receive loaned files."],
  ["Actualizar ubicación", "Muestra el acceso a modificar la ubicación de expedientes.", "Update location", "Shows the action to change file locations."],
  ["Descargar inventarios", "Muestra las opciones de descarga de inventarios.", "Download inventories", "Shows inventory download options."],
  ["Administrar usuarios", "Controla las opciones de administración de cuentas. La casilla del Administrador es obligatoria.", "Manage users", "Controls account administration options. The Administrator checkbox is mandatory."],
];

const screens: Record<string, Rule[]> = {
  maintenance: [
    [".maintenance-backups", "Respaldos y recuperación", "Revisa los requisitos de almacenamiento persistente y cliente MySQL. Genera y verifica copias cifradas, descarga una copia externa y consulta el procedimiento de recuperación aislada. No se restaura producción desde el panel.", "Backups and recovery", "Review persistent storage and MySQL client requirements. Create and verify encrypted copies, download an external copy and follow isolated recovery instructions. This panel never restores production."],
    [".maintenance-history", "Historial y tendencias", "Consulta gráficas de capacidad, integridad, consultas lentas acumuladas y procesos activos a partir de diagnósticos guardados. Los valores faltantes no se inventan.", "History and trends", "View capacity, integrity, cumulative slow queries and running threads from saved diagnostics. Missing values are not fabricated."],
    [".maintenance-expand[aria-expanded]", "Drawer", "Muestra u oculta el menú de apartados sin perder el diagnóstico.", "Drawer", "Show or hide the navigation without losing the diagnostic report."],
    [".maintenance-expand:not([aria-expanded])", "Ampliar pantalla", "Abre el espacio de mantenimiento en toda la ventana del navegador. Usa Escape o Restaurar pantalla para volver.", "Expand workspace", "Fill the browser window. Use Escape or Restore to return."],
    [".maintenance-drawer", "Apartados", "Navega entre resumen, capacidad, retención, integridad, índices, estadísticas, programación, respaldos, historial y plan preventivo.", "Sections", "Navigate between overview, capacity, retention, integrity, indexes, statistics, schedules, backups, history and preventive plan."],
    [".maintenance-connection", "Conexión MySQL", "Comprueba una consulta real y revisa versión, hora y latencia observada. No verificada no significa necesariamente que MySQL esté caído.", "MySQL connection", "Run a real query and inspect version, time and observed latency. An unverified connection does not necessarily mean MySQL is down."],
    [".maintenance-schedule", "Programación persistente", "Programa diagnósticos de solo lectura y consulta las últimas ejecuciones. Requiere instalar las tablas SQL. Las tareas de escritura siguen siendo manuales.", "Persistent scheduling", "Schedule read-only diagnostics and review recent runs. SQL tables must be installed first. Write operations remain manual."],
    [".maintenance-notice", "Conservación", "La antigüedad no autoriza borrar información institucional. Las bajas, bitácoras, sesiones y expedientes se conservan; la papelera sigue su política anterior.", "Preservation", "Age alone does not authorize deletion. Institutional records are preserved; the existing recycle-bin policy remains unchanged."],
    [".maintenance-controls", "Diagnóstico por antigüedad", "Selecciona 30, 60, 90, 180 o 365 días y ejecuta la consulta. Puedes exportar el informe JSON. El panel no analiza automáticamente al abrirse.", "Age-based diagnostics", "Choose 30, 60, 90, 180 or 365 days and run diagnostics. Export the JSON report if needed. No diagnostics run automatically."],
    [".maintenance-metrics", "Indicadores", "Revisa el tamaño estimado de datos e índices, las tablas y los controles con hallazgos.", "Metrics", "Review estimated data and index sizes, tables and checks with findings."],
    [".maintenance-section:nth-of-type(2)", "Secciones de diagnóstico", "Selecciona los apartados de capacidad, retención, integridad e índices desde el drawer. Los errores de consulta se presentan como no disponibles, no como cero registros.", "Diagnostic sections", "Expand capacity, retention, integrity and index panels. Unavailable queries do not count as zero records."],
    [".maintenance-operation", "Estadísticas del optimizador", "Selecciona una tabla elegible, confirma respaldo y horario de mantenimiento y escribe la frase exacta. Puede causar bloqueos breves y no elimina registros. Repite el diagnóstico al terminar.", "Optimizer statistics", "Select an eligible table, confirm a backup and maintenance window, and type the exact phrase. It may briefly lock access and does not delete records. Run diagnostics afterward."],
  ],
  users: [
    [".table-titlebar .button--primary", "Registrar usuario", "Abre el formulario para dar de alta una cuenta. Al entrar al formulario, abre la ayuda de nuevo para recorrer sus campos.", "Register user", "Open the account creation form. Reopen Help there to walk through its fields."],
    [".table-filters input", "Buscar por nombre o correo", "Escribe parte del nombre o del correo institucional. La búsqueda se combina con los filtros de área y rol.", "Search by name or email", "Enter part of a name or institutional email. Search combines with the department and role filters."],
    [".table-filters label:nth-child(2) select", "Filtrar por área", "Limita el listado al área seleccionada.", "Filter by department", "Narrow the list to the selected department."],
    [".table-filters label:nth-child(3) select", "Filtrar por rol", "Muestra las cuentas que tienen asignado el rol elegido, incluso si tienen otros roles.", "Filter by role", "Show accounts assigned to this role, including accounts with other roles."],
    ['select[aria-label="Método de acceso"]', "Filtrar método de acceso", "Normal muestra cuentas con contraseña; Normal y Google muestra cuentas autorizadas para ambos métodos. El cambio inicial de contraseña de SEMARNAT se exige en el primer acceso por cualquiera de los dos métodos.", "Filter access method", "Normal shows password accounts; Normal and Google shows accounts authorized for both methods. The initial SEMARNAT password change is required on first access with either method."],
    ['tbody button[title="Configurar acceso Google"]', "Configurar acceso Google", "Autoriza o modifica el correo Google de una cuenta existente y su motivo.", "Configure Google access", "Authorize or edit the Google email and reason for an existing account."],
    ['tbody button[aria-label^="Ver "]', "Ver detalles", "Abre la ficha y muestra la actividad de sesión de esa cuenta.", "View details", "Open the profile and session activity for this account."],
    ['tbody button[aria-label^="Editar "]', "Editar", "Abre los datos de la cuenta seleccionada para corregirlos.", "Edit", "Open the selected account for editing."],
    ['tbody button[aria-label^="Modificar permisos"]', "Modificar permisos", "Abre el diálogo donde se asignan y se quitan roles de esta cuenta.", "Modify permissions", "Open the dialog to assign or remove roles for this account."],
    [".empty-state button", "Limpiar filtros", "Borra la búsqueda, el área y el rol para recuperar la lista completa.", "Clear filters", "Reset the search, department and role to show the full list."],
    ...pagination(".pagination"),
  ],
  "user-form": [
    back,
    ...ordered('[data-admin-tour-section="identity"] .form-grid > .form-field', [
      ["Título o cargo", "Escribe un tratamiento o cargo opcional que aparecerá junto al nombre.", "Title or position", "Enter an optional title shown with the name."],
      ["Nombre", "Registra el nombre o los nombres de pila de la persona.", "First name", "Enter the person's given name or names."],
      ["Apellido paterno", "Escribe el primer apellido de la persona.", "First surname", "Enter the person's first surname."],
      ["Apellido materno", "Escribe el segundo apellido si corresponde. El campo es opcional.", "Second surname", "Enter the second surname if applicable. This field is optional."],
      ["Correo electrónico", "Captura un correo institucional único. Se usa para identificar la cuenta al iniciar sesión.", "Email", "Enter a unique institutional email. It identifies the account at sign-in."],
    ]),
    ...ordered('[data-admin-tour-section="access"] .form-grid > .form-field', [
      ["Área administrativa", "Elige un área activa o Sin área. Para crear o editar expedientes de Trámite se requiere un área activa.", "Department", "Choose an active department or No department. Creating or editing Filing records requires an active department."],
      ["Estado de la cuenta", "Selecciona Inactivo para impedir el inicio de sesión. Tu propia cuenta debe mantenerse activa.", "Account status", "Choose Inactive to prevent sign-in. Your own account must remain active."],
      ["Contraseña inicial", "Usa entre 8 y 128 caracteres, con mayúscula, minúscula y número. La cuenta deberá cambiarla al iniciar sesión.", "Initial password", "Use 8–128 characters with uppercase, lowercase and a number. The account must change it at sign-in."],
      ["Confirmar contraseña", "Repite exactamente la contraseña inicial para evitar errores de escritura.", "Confirm password", "Repeat the initial password exactly to catch typing errors."],
    ]),
    [".form-section .inline-notice", "Contraseña actual", "Editar esta ficha conserva la contraseña existente. Guardar cambios de la cuenta cierra sus sesiones activas.", "Current password", "Editing keeps the current password. Saving account changes closes active sessions."],
    ...ordered(".role-options > label", roleOptions),
    ['[data-google-tour="configure"]', "Configurar cuenta Google", "Abre la configuración opcional antes de registrar al usuario. El acceso normal se conserva.", "Configure Google account", "Open optional settings before registering the user. Normal access remains available."],
    ['[data-google-tour="enable"]', "Permitir acceso con Google", "Marca esta casilla para autorizar el acceso. El correo se completa con el capturado en Información personal.", "Allow Google access", "Enable access and prefill the email from Personal information."],
    ['[data-google-tour="email"]', "Correo Google autorizado", "Puedes corregir el correo autocompletado o indicar otra cuenta autorizada.", "Authorized Google email", "Edit the prefilled email or enter another authorized account."],
    ['[data-google-tour="reason"]', "Motivo de autorización", "Escribe la justificación obligatoria. No se completa automáticamente.", "Authorization reason", "Enter the required reason manually."],
    cancel,
    save('.form-actions button[type="submit"]', "Guardar cuenta", "Comprueba que quede al menos un rol. Revisa la confirmación para aplicar los cambios.", "Save account", "Keep at least one role. Review the confirmation to apply the changes."),
  ],
  "user-detail": [
    back,
    [".detail-header__actions .button--secondary", "Permisos", "Consulta y cambia los roles de esta persona.", "Permissions", "Review and change this person's roles."],
    [".detail-header__actions .button--primary", "Editar", "Abre el formulario de datos de la cuenta.", "Edit", "Open the account details form."],
    ...ordered(".detail-grid > div", [
      ["Área administrativa", "Identifica el área a la que está adscrita la persona.", "Department", "Identify the person's assigned department."],
      ["Estado de cuenta", "Comprueba si la cuenta puede iniciar sesión.", "Account status", "Check whether the account can sign in."],
      ["Correo institucional", "Confirma el correo que identifica a esta cuenta.", "Institutional email", "Verify the email identifying this account."],
      ["Roles asignados", "Consulta los roles que la persona puede usar.", "Assigned roles", "Review the roles available to this person."],
    ]),
    [".admin-session-activity .records-filter-head", "Actividad de sesión", "Consulta hasta 100 periodos registrados en hora de Nayarit.", "Session activity", "Review up to 100 recorded periods in Nayarit time."],
    ...ordered(".admin-session-activity thead th", [
      ["Tipo de registro", "Distingue el primer periodo de una sesión de la actividad retomada tras más de cinco minutos sin registros.", "Record type", "Distinguish the first session period from activity resumed after more than five minutes without entries."],
      ["Inicio del periodo", "Fecha y hora de la primera actividad registrada de ese periodo.", "Period start", "Date and time of the first recorded activity in the period."],
      ["Última actividad", "Fecha y hora del último registro del periodo.", "Last activity", "Date and time of the last entry in the period."],
      ["Tiempo observado", "Diferencia entre inicio y última actividad. Una sola marca indica que ambas horas coinciden.", "Observed time", "Difference between start and last activity. A single timestamp means both times match."],
    ]),
  ],
  areas: [
    [".table-titlebar .button--primary", "Registrar área", "Abre un formulario para incorporar un área al catálogo.", "Register department", "Open the form to add a department to the directory."],
    ["tbody .admin-catalog-actions button:has(.lucide-pencil)", "Editar / Encargado", "Cambia el código, nombre o encargado del área seleccionada.", "Edit / Lead", "Change the selected department's code, name or lead."],
    ["tbody .admin-catalog-actions .button--primary", "Asignar CADIDO", "Abre la edición y series autorizadas de esta área.", "Assign CADIDO", "Open the editions and authorized series for this department."],
    ['tbody .admin-catalog-actions .button--danger-outline:not([aria-label])', "Deshabilitar", "Retira el área de las asignaciones nuevas y conserva sus vínculos históricos.", "Disable", "Remove the department from new assignments while preserving historical links."],
    ["tbody .admin-catalog-actions button:has(.lucide-rotate-ccw)", "Reactivar", "Vuelve a habilitar el área para nuevas asignaciones.", "Reactivate", "Make the department available for new assignments again."],
    ['tbody .admin-catalog-actions button[aria-label^="Eliminar "]', "Eliminar definitivamente", "La acción está disponible para áreas elegibles. El servidor comprueba sus vínculos antes de eliminar.", "Delete permanently", "Available for eligible departments. The server checks linked records before deletion."],
  ],
  "area-form": [
    back,
    ...ordered(".form-grid > .form-field", [
      ["Código de área", "Usa un código único de hasta 32 caracteres.", "Department code", "Enter a unique code of up to 32 characters."],
      ["Nombre del área", "Captura el nombre con el que aparecerá el área en listados y asignaciones.", "Department name", "Enter the name shown in lists and assignments."],
      ["Área superior", "La Oficina de Representación es el área superior fija.", "Parent department", "The Representation Office is the fixed parent department."],
      ["Encargado de área", "Elige un administrador activo o un encargado activo de esa área. También puedes dejarlo sin asignar.", "Department lead", "Choose an active administrator or lead from this department, or leave it unassigned."],
    ]),
    cancel,
    save(".form-actions .button--primary", "Guardar área", "Revisa el código, nombre y encargado antes de confirmar.", "Save department", "Check the code, name and lead before confirming."),
  ],
  "area-cadido": [
    back,
    ...ordered(".form-grid > .form-field", [
      ["Edición del catálogo", "Selecciona el año cuyas series quieres autorizar. Guarda los cambios antes de cambiar de edición.", "Catalog edition", "Choose the year whose series you want to authorize. Save changes before switching editions."],
      ["Buscar sección, código o serie", "Reduce el listado de series de la edición abierta. Tus marcas se conservan al buscar.", "Search section, code or series", "Narrow the current edition's series. Searching preserves your selections."],
    ]),
    [".admin-catalog-actions button", "Solo seleccionados", "Muestra solo las series marcadas. Pulsa de nuevo para ver toda la edición.", "Selected only", "Show selected series. Press again to see the entire edition."],
    ['.admin-cadido-assignment-table input[type="checkbox"]', "Autorizar serie", "Marca la serie para permitir altas nuevas. Desmarcarla conserva los expedientes históricos.", "Authorize series", "Select this series for new records. Clearing it preserves historical files."],
    [".admin-cadido-assignment-table th:nth-child(5)", "Plazos AT y AC", "Consulta los años de vigencia de la serie en Trámite y Concentración.", "Filing and Records Center retention", "Check the series retention periods in years for both archives."],
    [".admin-cadido-assignment-table th:nth-child(6)", "Expedientes históricos", "Consulta el total histórico relacionado con cada serie.", "Historical records", "Check the historical record count for each series."],
    cancel,
    save(".form-actions .button--primary", "Guardar asignación", "Confirma las series seleccionadas para el área y la edición abiertas.", "Save assignments", "Confirm the selected series for the current department and edition."),
  ],
  "tramite-info": [
    ...ordered("fieldset > .form-field", [
      ["Unidad administrativa", "Escribe la denominación que llevará el encabezado de los inventarios nuevos.", "Administrative unit", "Enter the unit name for new inventory headers."],
      ["Fondo documental", "Captura el fondo que quedará registrado en los inventarios nuevos.", "Record group", "Enter the record group for new inventories."],
      ["Domicilio de resguardo", "Escribe el domicilio completo donde se conservan los expedientes.", "Storage address", "Enter the full address where records are stored."],
      ["Número de hoja inicial", "Indica el número con el que empezará la numeración de hojas.", "Starting sheet number", "Enter the number that starts sheet numbering."],
    ]),
    save(".form-actions .button--primary", "Guardar información", "Confirma para usar estos valores en los inventarios que se creen a partir del cambio. Los existentes conservan sus datos.", "Save information", "Confirm to use the new defaults for future inventories. Existing inventories retain their data."),
  ],
  "new-cadido": [
    ...ordered("form > .form-grid > .form-field", [
      ["Año de la edición", "Indica un año de edición que aún no esté registrado.", "Edition year", "Enter an edition year that has not been registered."],
      ["Nombre de la edición", "Escribe el nombre que permitirá reconocer la edición al asignar CADIDO a un área.", "Edition name", "Enter the name used to identify the edition during department assignments."],
      ["Referencia documental", "Si aplica, captura la referencia del documento del que procede el catálogo.", "Documentary reference", "Enter the source document reference when applicable."],
    ]),
    [".admin-cadido-manual-actions .button--secondary", "Agregar manualmente", "Abre la ficha de una serie para agregarla al borrador. La ficha tiene su propio recorrido.", "Add manually", "Open a series form to add it to the draft. The form has its own walkthrough."],
    ['.admin-cadido-draft button[aria-label^="Editar"]', "Editar serie del borrador", "Reabre esta ficha y conserva el resto de las series capturadas.", "Edit draft series", "Reopen this series while preserving other draft entries."],
    ['.admin-cadido-draft button[aria-label^="Quitar"]', "Quitar serie del borrador", "Confirma el retiro de la fila del borrador.", "Remove draft series", "Confirm removal of this row from the draft."],
    ['button[value="manual"]', "Crear y activar edición", "Guarda la edición con todas las series del borrador. Después puedes autorizar sus series por área.", "Create and activate edition", "Save the edition with all draft series. You can then authorize the series by department."],
    [".admin-cadido-method:has(.admin-cadido-file) .button--secondary", "Descargar plantilla", "Descarga el formato Excel. Completa la hoja CADIDO y conserva sus encabezados.", "Download template", "Download the Excel form. Fill out the CADIDO sheet and keep its headers."],
    [".admin-cadido-file", "Archivo de edición", "Selecciona un archivo .xlsx de hasta 2 MB con las series, los plazos en años y los valores separados por comas.", "Edition file", "Choose an .xlsx file up to 2 MB with series, retention terms in years and comma-separated values."],
    ['button[value="excel"]', "Crear edición e importar", "Valida el archivo y activa la edición. Si hay un error, corrige la fila indicada y vuelve a cargar el Excel.", "Create edition and import", "Validate the file and activate the edition. If an error is reported, correct the indicated row and upload again."],
  ],
  "cadido-modal": [
    ["#cadido-manual-heading", "Capturar serie", "Completa la ficha para agregar o actualizar una serie en el borrador.", "Enter a series", "Complete the form to add or update a draft series."],
    ...ordered(".form-grid > .form-field", [
      ["Código CADIDO", "Usa el código oficial que identifica la serie, como 1C.11.", "CADIDO code", "Use the official series code, such as 1C.11."],
      ["Nombre de la sección", "Captura el nombre completo de la sección que agrupa esta serie.", "Section name", "Enter the full name of the section containing this series."],
      ["Nombre de la serie documental", "Captura el nombre oficial de la serie.", "Record series name", "Enter the official name of the series."],
      ["Vigencia en Trámite", "Indica los años enteros que marca el catálogo para Archivo de Trámite.", "Filing retention", "Enter the whole years specified for the Filing Archive."],
      ["Vigencia en Concentración", "Indica los años enteros para Archivo de Concentración.", "Records Center retention", "Enter whole years for the Records Center."],
    ]),
    ...ordered(".admin-cadido-values > label", [
      ["Administrativo", "Marca este valor si el catálogo lo reconoce para la serie.", "Administrative", "Select this value if the catalog identifies it for the series."],
      ["Legal", "Marca este valor si la serie tiene valor legal según el catálogo.", "Legal", "Select this value if the catalog identifies legal value."],
      ["Fiscal", "Marca este valor cuando el catálogo indique valor fiscal.", "Fiscal", "Select this value when the catalog identifies fiscal value."],
      ["Contable", "Marca este valor cuando el catálogo indique valor contable.", "Accounting", "Select this value when the catalog identifies accounting value."],
      ["Técnico", "Marca este valor cuando el catálogo indique valor técnico. Debe quedar seleccionado al menos un valor aplicable.", "Technical", "Select this value when the catalog identifies technical value. At least one applicable value must be selected."],
    ]),
    cancel,
    save('.form-actions button[type="submit"]', "Guardar serie en el borrador", "Incorpora la ficha al borrador. La edición se crea desde la pantalla anterior.", "Save series to draft", "Add the entry to the draft. Create the edition from the previous screen."),
  ],
  permissions: [
    [".permission-table thead th:first-child", "Permiso de interfaz", "Cada fila corresponde a una acción. Marca la casilla del rol correspondiente para mostrarle esa acción. El servidor sigue aplicando las reglas de acceso.", "Interface permission", "Each row is an action. Select the checkbox for the role that should see it. Server access rules still apply."],
    ...roleOptions.map((copy, index): Rule => [`.permission-table thead th:nth-child(${index + 2})`, copy[0], "Las casillas de esta columna configuran la interfaz de este rol.", copy[2], "Checkboxes in this column configure the interface for this role."]),
    ...permissions.flatMap(([title, es, englishTitle, en], rowIndex) =>
      roleOptions.map(([role, , englishRole], roleIndex): Rule => [
        `.permission-table tbody tr:nth-child(${rowIndex + 1}) td:nth-child(${roleIndex + 2}) .matrix-check`,
        `${title} · ${role}`, es, `${englishTitle} · ${englishRole}`, en,
      ])),

    save(".table-titlebar .button--primary", "Guardar configuración", "Confirma los cambios de la matriz para aplicar la configuración de la interfaz.", "Save configuration", "Confirm matrix changes to apply the interface configuration."),
  ],
  "roles-modal": [
    ["#permissions-title", "Cuenta seleccionada", "Comprueba de quién es la cuenta antes de asignar o quitar roles.", "Selected account", "Confirm which account you are editing before assigning or removing roles."],
    ...ordered(".modal-role-list > label", roleOptions),
    [".effective-permissions strong", "Permisos resultantes", "Este total combina los permisos de interfaz de los roles marcados.", "Resulting permissions", "This count combines interface permissions for selected roles."],
    ['.modal__header button', "Cerrar", "Cierra la ventana sin guardar la selección de roles.", "Close", "Close the dialog without saving role selections."],
    cancel,
    save(".modal__footer .button--primary", "Guardar roles", "Deja al menos un rol y confirma para aplicar la nueva asignación.", "Save roles", "Keep at least one role and confirm to apply the new assignment."),
  ],
  "information-access": [
    ['.admin-information-access__body > .form-grid input', "Buscar expediente", "Busca por título, clave archivística, folio o área para acotar el selector.", "Find a file", "Search by title, archival code, reference or department to narrow the selector."],
    ['.admin-information-access__body > .form-grid select', "Expediente de Concentración", "Elige el expediente cuyo acceso vas a revisar. Carga la lista de personas vinculadas a la consulta.", "Records Center file", "Choose the file whose access you want to review. This loads the people available for the restriction."],
    [".admin-information-access__record", "Expediente seleccionado", "Comprueba su título, clave, folio y área antes de cambiar el acceso.", "Selected file", "Verify title, code, reference and department before changing access."],
    [".admin-information-access__users input", "Buscar empleado o encargado", "Acota la lista por nombre, correo o área.", "Find staff or a department lead", "Narrow the list by name, email or department."],
    [".admin-information-access__users th:nth-child(3)", "Restricción", "Bloqueado indica una restricción individual. Sin bloqueo adicional indica que se aplican los permisos habituales.", "Restriction", "Blocked means an individual restriction applies. No additional block means normal permissions determine access."],
    [".admin-information-access__users button:has(.lucide-lock-keyhole)", "Bloquear acceso", "Confirma para impedir que esa persona consulte el expediente seleccionado.", "Block access", "Confirm to prevent this person from viewing the selected file."],
    [".admin-information-access__users button:has(.lucide-unlock-keyhole)", "Restaurar acceso", "Quita el bloqueo individual. Los permisos habituales determinan si la persona puede consultar el expediente.", "Restore access", "Remove the individual block. Normal permissions determine whether the person can view the file."],
  ],
  "physical-layout": [
    [".physical-layout-grid > div > label select", "Archivo y sala", "Cambia la zona y sala que se muestran en el croquis. Al cambiar de sala se limpia la selección de estante, nivel y sección.", "Archive and room", "Change the zone and room shown in the diagram. Changing rooms clears the shelf, level and section selection."],
    [".physical-shelf-buttons button", "Estante del croquis", "Pulsa el número del estante para cargar sus niveles y elegir qué posición revisar.", "Shelf in the diagram", "Choose the shelf number to load its levels and select a position to inspect."],
    ...ordered(".physical-layout-grid > div > .form-grid > label", [
      ["Nivel", "Selecciona un nivel para acotar la revisión o Todo el estante para incluir todos sus niveles.", "Level", "Select a level to narrow the review, or Entire shelf to include every level."],
      ["Sección", "Elige una sección del nivel o Todo el nivel para incluir todas sus secciones.", "Section", "Choose a section in the level, or Entire level to include all its sections."],
    ]),
    [".physical-layout-grid > div > button", "Revisar para retirar", "Consulta qué expedientes ocupan la posición seleccionada. Si está ocupada, primero reubica sus expedientes.", "Review before removal", "Check which files occupy the selected location. Move its files before removing an occupied location."],
    ['.physical-layout-grid > form label:has(input[type="checkbox"])', "Agregar a una sala nueva", "Activa esta casilla para capturar la zona y la sala junto con su primer estante.", "Add to a new room", "Select this to enter a zone and room with its first shelf."],
    ...ordered(".physical-layout-grid > form > div > label", [
      ["Archivo o zona", "Identifica la zona del archivo donde se ubicará la sala nueva.", "Archive or zone", "Identify the archive zone containing the new room."],
      ["Sala", "Escribe el nombre de la sala para que pueda elegirse en el croquis.", "Room", "Enter the room name so it can be selected in the diagram."],
    ]),
    [".physical-layout-grid > form select", "Tipo de ubicación", "Elige Estante, Nivel o Sección. Para agregar un nivel o una sección, selecciona antes su ubicación padre en el croquis.", "Location type", "Choose Shelf, Level or Section. Select the parent location in the diagram before adding a level or section."],
    ['.physical-layout-grid > form input[type="number"]', "Número", "Escribe un número entero del 1 al 255 para la posición que vas a agregar.", "Number", "Enter a whole number from 1 to 255 for the location you are adding."],
    save('.physical-layout-grid > form button[type="submit"]', "Agregar ubicación", "Comprueba la posición, el tipo y el número. Confirma para incorporarla al catálogo.", "Add location", "Check the position, type and number. Confirm to add it to the directory."),
    ['.physical-layout-grid ~ div form tbody input[type="checkbox"]', "Marcar expediente para mover", "Marca solo los expedientes que compartirán el destino. Los expedientes prestados se deben devolver antes de moverlos.", "Select a file to move", "Select only files that share a destination. Files on loan must be returned before they can be moved."],
    ['.physical-layout-grid ~ div form button[type="button"]', "Seleccionar disponibles", "Marca hasta 1,000 expedientes disponibles de la ubicación revisada.", "Select available", "Select up to 1,000 available files in the inspected location."],
    ...ordered(".physical-layout-grid ~ div form .form-grid > label", [
      ["Archivo y sala de destino", "Elige la zona y sala a las que moverás los expedientes marcados.", "Destination archive and room", "Choose the zone and room for the selected files."],
      ["Estante de destino", "Selecciona el estante donde se guardará el grupo.", "Destination shelf", "Select the shelf where the group will be stored."],
      ["Nivel de destino", "Selecciona el nivel dentro del estante elegido.", "Destination level", "Select a level in the chosen shelf."],
      ["Sección física de destino", "Selecciona la sección exacta donde quedarán los expedientes.", "Destination section", "Select the exact section where the files will be stored."],
    ]),
    save('.physical-layout-grid ~ div form button[type="submit"]', "Reubicar seleccionados", "Confirma el destino completo para actualizar la ubicación de los expedientes marcados.", "Move selected", "Confirm the complete destination to update the selected files' location."),
    [".physical-layout-grid ~ div > div > div > button", "Retirar ubicación", "Retira del catálogo la posición revisada cuando esté vacía. Verifica su alcance y confirma.", "Remove location", "Remove the inspected location once it is empty. Verify the scope and confirm."],
  ],
  "transfer-tests": [
    [".transfer-test-settings__switch", "Modo de pruebas", "Cambia el interruptor y confirma. Al activarlo se pueden enviar expedientes abiertos o con plazo pendiente; se guardan en la misma base de datos. Al desactivarlo se restauran las validaciones habituales.", "Test mode", "Toggle the switch and confirm. Test mode permits open files or pending terms and uses the same database. Turning it off restores normal checks."],
  ],
  activity: [
    ['[data-area-tour="admin"]:not(:has(.area-control__hero)) .area-control__filters input', "Buscar usuario", "Escribe parte del nombre, correo o área para localizar a la persona.", "Find a user", "Enter part of a name, email or department to find the person."],
    [".area-control__area-filter select", "Filtrar personal por área", "Selecciona el área cuyo personal quieres consultar.", "Filter staff by department", "Choose the department whose staff you want to review."],
    [".area-control__table .record-actions button", "Acciones de la persona", "Abre el menú de tres puntos y selecciona Ver detalle y bitácora para consultar la ficha.", "Staff actions", "Open the three-dot menu and choose View details and activity log."],
    [".area-control > .text-button", "Volver al personal", "Regresa al listado para consultar a otra persona.", "Back to staff", "Return to the list to review another person."],
    ...pagination(".area-control__pagination"),
    ...ordered(".area-control__stats > div", [
      ["Archivos de trámite activos", "Cuenta los inventarios de la persona que todavía están activos en Trámite.", "Active Filing inventories", "Counts the person's inventories still active in Filing."],
      ["Inventarios enviados a Concentración", "Cuenta los inventarios enviados a Concentración que aparecen en esta ficha.", "Inventories sent to the Records Center", "Counts inventories sent to the Records Center in this profile."],
      ["Expedientes relacionados", "Indica la cantidad de expedientes que puedes consultar en esta ficha.", "Related case files", "Shows the number of case files available in this profile."],
      ["Movimientos de bitácora consultados", "Indica cuántos registros de actividad se cargaron para esta persona.", "Activity entries loaded", "Shows how many activity entries were loaded for this person."],
    ]),
    ...ordered(".area-control__activity thead th", [
      ["Fecha y hora", "Identifica cuándo ocurrió el movimiento registrado.", "Date and time", "Identify when the recorded event occurred."],
      ["Movimiento", "Distingue el tipo de evento, como un acceso, un alta o una recepción.", "Action", "Identify the event type, such as sign-in, creation or receipt."],
      ["Detalle", "Lee los datos que permiten identificar qué expediente, inventario o solicitud intervino.", "Details", "Read information identifying the associated case file, inventory or request."],
      ["Quién lo realizó", "Identifica a la cuenta que ejecutó la operación cuando está registrada.", "Performed by", "Identify the account that performed the action when recorded."],
      ["Origen", "Consulta el origen registrado para el movimiento.", "Source", "Check the recorded source of the event."],
    ]),
  ],
  confirmation: [
    ["#archive-confirm-heading", "Operación pendiente", "Comprueba el título de la acción y, debajo, los datos de lo que se aplicará.", "Pending operation", "Check the action title and the details of what will be applied."],
    [".archive-confirm-dialog__close", "Cerrar confirmación", "Vuelve a la pantalla anterior sin aplicar la operación.", "Close confirmation", "Return to the previous screen without applying the operation."],
    [".archive-confirm-dialog__buttons .button--secondary", "Cancelar", "Descarta esta confirmación y permite corregir la selección.", "Cancel", "Dismiss this confirmation so you can correct the selection."],
    [".archive-confirm-dialog__buttons button:last-child", "Confirmar", "Aplica la operación indicada en el encabezado. Comprueba los detalles antes de pulsarlo.", "Confirm", "Apply the action named in the heading. Verify the details before pressing it."],
  ],
};

export function administrationTour(root: HTMLElement, modal: HTMLElement | null, language: Language, visible: (node: HTMLElement) => boolean) {
  const key = modal?.matches(".archive-confirm-dialog") ? "confirmation"
    : modal?.matches(".admin-cadido-dialog") ? "cadido-modal"
    : modal?.querySelector("#permissions-title") ? "roles-modal"
    : modal ? null
    : root.querySelector<HTMLElement>("[data-admin-tour-screen]")?.dataset.adminTourScreen
      ?? root.querySelector<HTMLElement>('[data-admin-tour-tab][aria-selected="true"]')?.dataset.adminTourTab;
  if (!key) return [];

  const scope = modal ?? root;
  const steps: { target: HTMLElement; title: string; description: string }[] = [];
  const used = new Set<HTMLElement>();
  const add = (step: typeof steps[number]) => {
    if (used.has(step.target)) return;
    used.add(step.target);
    steps.push(step);
  };
  const addRules = (rules: readonly Rule[]) => {
    for (const [selector, title, description, englishTitle, englishDescription] of rules) {
      const target = [...scope.querySelectorAll<HTMLElement>(selector)].find(node => visible(node) && !used.has(node));
      if (target) add({ target, title: language === "en" ? englishTitle : title,
        description: language === "en" ? englishDescription : description });
    }
  };
  if (key === "activity") {
    for (const step of areaControlTour(root, language, visible, "admin")) {
      if (step.target.matches("[data-area-tour-tab], .area-control__hero")) add(step);
    }
  }
  addRules(screens[key] ?? []);
  if (!modal) addRules(tabs);
  return steps;
}
