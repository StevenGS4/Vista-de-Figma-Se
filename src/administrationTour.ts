import { areaControlTour } from "./areaControlTour";

type Language = "es" | "en";
type Rule = readonly [selector: string, title: string, description: string, englishTitle: string, englishDescription: string];

const userForm: Rule[] = [
  [".surface-heading", "Datos de la cuenta", "Los cambios se aplican al guardar y confirmar. Si falta un dato obligatorio, revisa el mensaje junto al campo correspondiente.", "Account details", "Changes apply after saving and confirming. If a required value is missing, check the message by that field."],
  ['[data-admin-tour-section="identity"] .form-section__title', "Información personal", "El título o cargo y el apellido materno son opcionales. Captura el nombre, el apellido paterno y el correo institucional. El correo identifica la cuenta al iniciar sesión y debe ser único.", "Personal information", "The title and second surname are optional. Enter the name, first surname and institutional email. The email identifies the login and must be unique."],
  ['[data-admin-tour-section="access"] .form-section__title', "Adscripción y estado", "Elige un área activa o Sin área. Sin área activa, la persona puede consultar sus expedientes, pero necesita un área activa para crear o editar en Trámite. El estado Inactivo impide iniciar sesión.", "Department and status", "Choose an active department or No department. An active department is required to create or edit Filing records. An inactive account cannot sign in."],
  ['input[autocomplete="new-password"], input[type="password"]', "Contraseña inicial", "Usa de 8 a 128 caracteres e incluye una mayúscula, una minúscula y un número. Repite la contraseña en el segundo campo. La persona deberá cambiarla al iniciar sesión.", "Initial password", "Use 8–128 characters including uppercase, lowercase and a number. Repeat the password in the second field. The user must change it when signing in."],
  [".form-section .inline-notice", "Credenciales existentes", "Este formulario de edición conserva la contraseña actual. Al guardar cambios de la cuenta se cierran sus sesiones activas.", "Existing credentials", "This edit form keeps the current password. Saving account changes closes the account's active sessions."],
  [".role-options", "Roles de la cuenta", "Marca al menos un rol. Puedes combinar varios según las funciones de la persona. Conserva el rol de Administrador y el estado Activo en tu propia cuenta.", "Account roles", "Select at least one role. You can combine roles according to the person's duties. Keep the Administrator role and Active status on your own account."],
  ['.form-actions button[type="submit"]', "Guardar o volver", "Pulsa el botón principal y revisa los datos en la confirmación. Usa Cancelar si quieres volver al listado sin guardar.", "Save or go back", "Press the primary button and review the confirmation. Use Cancel to return to the list without saving."],
];

const screens: Record<string, Rule[]> = {
  users: [
    [".table-titlebar", "Cuentas registradas", "Desde aquí puedes registrar un usuario o consultar, editar y cambiar los roles de una cuenta existente. Abre Ayuda de nuevo en el formulario o la ficha para ver el recorrido de esa pantalla.", "Registered accounts", "Create a user or view, edit and change roles for an existing account. Reopen Help in the form or profile for its own tour."],
    [".table-filters", "Buscar y filtrar", "Busca a la persona y usa los filtros de área y rol para acotar los resultados. Si no encuentras la cuenta, revisa los filtros activos y prueba con el correo.", "Search and filter", "Find a person using the department and role filters. If the account is missing, check the filters and try searching by email."],
    [".data-table tbody tr:first-child td:last-child", "Acciones del usuario", "Ver detalle abre la ficha y la actividad de sesión. Editar abre los datos de la cuenta. Modificar permisos permite asignar o quitar roles a esa persona.", "Account actions", "View details opens the profile and session activity. Edit opens account details. Modify permissions assigns or removes roles for that person."],
  ],
  "user-form": userForm,
  "user-detail": [
    [".detail-header", "Ficha del usuario", "Comprueba el nombre y el estado de la cuenta. Usa Editar para actualizar sus datos o Permisos para cambiar sus roles. Volver al listado te lleva a Usuarios.", "User profile", "Check the account name and status. Use Edit to update details or Permissions to change roles. Back to list returns to Users."],
    [".detail-grid", "Adscripción y roles", "Consulta el área, el correo institucional y los roles que tiene asignados la cuenta.", "Department and roles", "Review the department, institutional email and roles assigned to the account."],
    [".admin-session-activity .records-filter-head", "Actividad de sesión", "Se muestran hasta 100 periodos en hora de Nayarit. El primer registro de una sesión inicia el primer periodo. Actividad retomada comienza tras más de cinco minutos sin registros.", "Session activity", "Up to 100 periods appear in Nayarit time. A session's first record starts the first period. Resumed activity begins after more than five minutes without records."],
    [".admin-session-activity .data-table thead", "Tiempo observado", "Es la diferencia entre el inicio y la última actividad registrada. Una sola marca significa que ambos horarios coinciden, por lo que no hay un intervalo que medir. Para acciones específicas consulta Seguimiento por área → Bitácora.", "Observed time", "This is the difference between the start and last recorded activity. A single timestamp provides no interval to measure. For specific actions, see Department Oversight → Activity Log."],
  ],
  areas: [
    [".table-titlebar", "Catálogo de áreas", "Revisa las áreas, sus encargados y su estado. Usa Registrar área para agregar una y vuelve a abrir Ayuda en el formulario.", "Department directory", "Review departments, managers and status. Use Register department to add one, then reopen Help in the form."],
    [".data-table tbody .admin-catalog-actions", "Operaciones por área", "Editar / Encargado cambia sus datos. Asignar CADIDO define las series autorizadas. Deshabilitar conserva los vínculos y retira el área de las asignaciones nuevas. Reactivar vuelve a habilitarla.", "Department operations", "Edit / Manager changes details. Assign CADIDO sets authorized series. Disabling preserves links and removes the department from new assignments. Reactivating makes it available again."],
    [".data-table tbody button[title]", "Eliminar definitivamente", "El botón aparece en las áreas elegibles. La confirmación identifica el área y el servidor comprueba que sus vínculos e historial permitan eliminarla. Si tiene registros relacionados, deshabilítala.", "Delete permanently", "This button appears for eligible departments. The confirmation identifies the department, and the server checks its links and history. Disable the department if it has related records."],
  ],
  "area-form": [
    [".surface-heading", "Registrar o editar un área", "El área superior es Oficina de Representación. En edición puedes cambiar el código, nombre y encargado sin perder los vínculos del área.", "Register or edit a department", "The parent department is the Representation Office. When editing, you can change the code, name and manager while preserving links."],
    [".form-grid", "Código, nombre y encargado", "Captura un código único de hasta 32 caracteres y el nombre del área. Puedes dejar el encargado sin asignar o elegir a un administrador activo o un encargado activo de esa área.", "Code, name and manager", "Enter a unique code of up to 32 characters and the department name. Leave the manager unassigned or choose an active administrator or lead from that department."],
    [".form-actions", "Guardar el área", "Revisa los datos y confirma el guardado. Si el código está ocupado, el sistema te indicará que elijas otro.", "Save the department", "Review the details and confirm. If the code is already in use, the system asks you to choose another."],
  ],
  "area-cadido": [
    [".surface-heading", "Asignar CADIDO por edición", "Comprueba el área elegida. Cada edición tiene su propia selección de series autorizadas.", "Assign CADIDO by edition", "Check the selected department. Each edition has its own authorized series."],
    [".form-grid", "Edición y búsqueda", "Selecciona el año y localiza series por sección, código o nombre. Guarda antes de cambiar de edición si modificaste la selección.", "Edition and search", "Select the year and find series by section, code or name. Save your selection before switching editions."],
    [".admin-catalog-actions", "Solo seleccionados", "Alterna entre mostrar todos los códigos y revisar solo los marcados. Cambiar el filtro o la búsqueda conserva las marcas de la edición abierta.", "Selected only", "Switch between all codes and selected codes. Changing the filter or search preserves selections in the current edition."],
    [".admin-cadido-assignment-table", "Autorizar series", "Marca las series que podrán usarse en nuevas altas. Desmarcar impide usarlas en nuevas altas y conserva los expedientes históricos. Consulta los plazos en Trámite y Concentración y el total histórico en cada fila.", "Authorize series", "Mark series available for new records. Clearing a series prevents new use and preserves historical files. Each row shows retention periods and the historical count."],
    [".form-actions", "Guardar la asignación", "Revisa el total de series marcadas y confirma para aplicar la selección al área y edición abiertas.", "Save assignments", "Review the selected count and confirm to apply the selection to the current department and edition."],
  ],
  "tramite-info": [
    [".surface-heading", "Datos predeterminados de Trámite", "Esta configuración se copia a los inventarios nuevos. Los inventarios existentes conservan los datos que tenían al registrarse.", "Filing defaults", "These settings are copied into new inventories. Existing inventories keep the information recorded when they were created."],
    ["fieldset", "Encabezado y resguardo", "Escribe la unidad administrativa, el fondo documental y el domicilio completo donde se resguardan los expedientes. Indica también el número de la hoja inicial.", "Header and storage address", "Enter the administrative unit, record group and full storage address. Also specify the starting sheet number."],
    [".form-actions", "Guardar información", "Pulsa Guardar información y confirma para aplicar los nuevos valores predeterminados.", "Save information", "Press Save information and confirm to apply the new defaults."],
  ],
  "new-cadido": [
    [".surface-heading", "Registrar una edición CADIDO", "Puedes capturar las series a mano o importar el Excel. Después de activar la edición, autoriza las series desde Catálogo de áreas → Asignar CADIDO.", "Register a CADIDO edition", "Enter series by hand or import an Excel file. After activating the edition, authorize its series in Department Directory → Assign CADIDO."],
    ["form > .form-grid", "Identificar la edición", "Selecciona un año que aún no esté registrado y captura el nombre. La referencia documental es opcional.", "Identify the edition", "Choose a year that has not been registered and enter the name. The documentary reference is optional."],
    [".admin-cadido-manual-actions", "Captura manual", "Pulsa Agregar manualmente para preparar cada serie. Cuando la lista esté completa, pulsa Crear y activar edición y confirma el guardado.", "Manual entry", "Press Add manually for each series. When the list is complete, press Create and activate edition and confirm."],
    [".admin-cadido-draft", "Revisar el borrador", "Verifica código, sección, serie, vigencias y valores. Usa el lápiz para corregir una fila o la papelera para quitarla del borrador.", "Review the draft", "Check the code, section, series, retention periods and values. Use the pencil to edit a row or the trash icon to remove it from the draft."],
    [".admin-cadido-file", "Importar desde Excel", "Descarga la plantilla, conserva la hoja CADIDO y sus encabezados y llena cada fila. Indica los dos plazos en años y separa los valores documentales con comas. Selecciona un archivo .xlsx de hasta 2 MB.", "Import from Excel", "Download the template and keep the CADIDO sheet and its headers. Enter both retention periods in years and separate documentary values with commas. Select an .xlsx file up to 2 MB."],
    ['button[value="excel"]', "Validar y activar", "Pulsa Crear edición e importar y confirma. Si se señala un error en un código, plazo o valor, corrige la fila en Excel y vuelve a cargarlo.", "Validate and activate", "Press Create edition and import and confirm. If the system reports a code, retention or value error, correct the Excel row and upload again."],
  ],
  permissions: [
    [".table-titlebar", "Configurar la interfaz por rol", "Esta matriz controla los módulos y acciones que muestra la interfaz. El servidor aplica las reglas de acceso de cada rol. Para cambiar los roles de una persona, abre su ficha desde Usuarios.", "Configure the interface by role", "This matrix controls which modules and actions the interface shows. The server applies each role's access rules. To change a person's roles, open their profile from Users."],
    [".permission-table thead", "Leer la matriz", "Cada fila es un permiso de interfaz y cada columna un rol. Marca o desmarca la intersección correspondiente. Administrar usuarios permanece activo para el rol Administrador.", "Read the matrix", "Each row is an interface permission and each column a role. Toggle the matching cell. Manage users remains enabled for the Administrator role."],
    [".table-titlebar button", "Guardar la configuración", "Confirma los cambios para conservarlos. Revisa el mensaje de éxito o corrige el error que aparezca antes de salir.", "Save configuration", "Confirm the changes to keep them. Check for the success message or resolve any error before leaving."],
  ],
  "information-access": [
    [".surface-heading", "Restricciones de consulta", "Administra bloqueos individuales para expedientes de Concentración. Cada cambio se aplica a una persona y a un expediente determinados.", "Viewing restrictions", "Manage individual restrictions for Records Center case files. Each change applies to one person and one case file."],
    [".admin-information-access__body > .form-grid", "Buscar y seleccionar expediente", "Busca por título, clave archivística, folio o área. Después elige el expediente en la lista para cargar sus usuarios.", "Find and select a case file", "Search by title, archival code, reference or department. Then select a case file to load its users."],
    [".admin-information-access__record", "Comprobar el expediente", "Verifica el título, la clave, el folio y el área antes de cambiar el acceso de una persona.", "Check the case file", "Verify the title, code, reference and department before changing someone's access."],
    [".admin-information-access__users input", "Buscar a la persona", "Filtra empleados y encargados por nombre, correo o área.", "Find the person", "Filter staff and leads by name, email or department."],
    [".admin-information-access__users table", "Bloquear o restaurar", "Revisa la columna Restricción. Pulsa Bloquear acceso o Restaurar acceso y confirma la persona y el expediente. Restaurar retira el bloqueo individual. La consulta vuelve a depender de los permisos habituales.", "Block or restore access", "Check the Restriction column. Press Block access or Restore access and confirm the person and case file. Restoring removes the individual block, so normal permissions apply again."],
  ],
  "physical-layout": [
    [".surface-heading", "Ubicación física de Concentración", "Administra las salas, estantes, niveles y secciones disponibles para recibir y reubicar expedientes.", "Physical locations", "Manage rooms, shelves, levels and sections available for receiving and moving case files."],
    [".physical-layout-grid > div > label", "Archivo y sala", "Selecciona la zona y sala. Pulsa un estante en el croquis para ver sus niveles y secciones.", "Archive and room", "Choose the location and room. Select a shelf in the diagram to see its levels and sections."],
    [".physical-shelf-buttons", "Seleccionar el alcance", "Elige estante, nivel y sección según lo que necesites revisar. Todo el estante y Todo el nivel amplían la revisión a sus posiciones interiores.", "Choose the scope", "Select a shelf, level and section as needed. Entire shelf and Entire level include their inner locations."],
    [".physical-layout-grid > form h3", "Agregar ubicación", "Para una sala nueva, marca la opción y escribe la zona y la sala. En una sala existente, selecciona el estante o nivel padre si corresponde, elige el tipo e indica un número del 1 al 255. Confirma para guardarlo.", "Add a location", "For a new room, enter the zone and room. In an existing room, select the parent shelf or level as needed, choose the type and enter a number from 1 to 255. Confirm to save."],
    [".physical-layout-grid > div > button", "Revisar para retirar", "El sistema consulta los expedientes de la ubicación marcada. Si está vacía, puedes retirarla con confirmación. Si está ocupada, primero reubica sus expedientes.", "Review before removal", "The system checks the selected location for case files. Confirm to remove an empty location. If occupied, move its case files first."],
    [".physical-layout-grid ~ div form .table-scroll", "Elegir expedientes para mover", "Marca los expedientes disponibles o usa Seleccionar disponibles. Los expedientes en préstamo deben devolverse antes de poder moverlos.", "Choose files to move", "Select available case files individually or use Select available. Files on loan must be returned before you can move them."],
    [".physical-layout-grid ~ div form .form-grid", "Elegir destino y confirmar", "Selecciona un destino completo, pulsa Reubicar seleccionados y confirma. Cuando la ubicación original quede vacía, podrás retirarla.", "Choose the destination and confirm", "Select a complete destination, press Move selected and confirm. Once the original location is empty, you can remove it."],
    [".physical-layout-grid ~ div > div > div > button", "Retirar ubicación vacía", "Comprueba el nombre y alcance de la ubicación antes de confirmar el retiro del catálogo.", "Remove an empty location", "Check the name and scope of the location before confirming its removal from the directory."],
  ],
  "transfer-tests": [
    [".surface-heading", "Modo de pruebas de transferencias", "Usa esta opción para probar el flujo con inventarios recién registrados, expedientes abiertos o plazos pendientes. Las solicitudes de prueba se guardan en la misma base de datos.", "Transfer test mode", "Use this option to test the workflow with new inventories, open case files or pending retention periods. Test requests are stored in the same database."],
    [".transfer-test-settings__switch", "Activar o desactivar", "Revisa el estado actual y confirma el cambio. Apaga el modo al terminar para que las transferencias vuelvan a validar el cierre y los plazos habituales.", "Turn test mode on or off", "Check the current state and confirm the change. Turn it off when finished to restore normal closure and retention checks."],
  ],
  "cadido-modal": [
    ["#cadido-manual-heading", "Capturar una serie", "Agrega una serie al borrador o corrige la que abriste. La serie queda en la lista de captura hasta crear y activar la edición.", "Enter a series", "Add a series to the draft or correct the selected one. It stays in the draft until you create and activate the edition."],
    [".form-grid", "Código, nombres y vigencias", "Usa el código oficial, por ejemplo 1C.11. Captura los nombres completos de sección y serie. Completa ambos plazos en años enteros de acuerdo con el catálogo.", "Code, names and retention", "Use the official code, for example 1C.11. Enter the full names of the section and series, and both retention periods in whole years."],
    [".admin-cadido-values", "Valores documentales", "Marca al menos un valor aplicable. Pulsa Agregar serie o Guardar serie para volver al borrador con la ficha actualizada.", "Documentary values", "Select at least one applicable value. Press Add series or Save series to return to the updated draft."],
  ],
  "roles-modal": [
    ["#permissions-title", "Cambiar roles del usuario", "Verifica la cuenta seleccionada antes de hacer cambios. Debe conservar al menos un rol.", "Change user roles", "Confirm the selected account before making changes. It must retain at least one role."],
    [".modal-role-list", "Roles asignados", "Marca los roles que necesita la persona y desmarca los demás. Tu propia cuenta debe conservar el rol Administrador.", "Assigned roles", "Select the roles the person needs and clear the others. Your own account must retain the Administrator role."],
    [".effective-permissions", "Vista previa de permisos", "El resumen reúne los permisos de interfaz de los roles seleccionados. Revisa la combinación antes de guardar.", "Permissions preview", "This summary combines interface permissions from the selected roles. Review the combination before saving."],
    [".modal__footer", "Guardar roles", "Pulsa Guardar roles y confirma. Usa Cancelar para cerrar el diálogo sin aplicar la selección.", "Save roles", "Press Save roles and confirm. Use Cancel to close the dialog without applying the selection."],
  ],
  confirmation: [
    ["h3", "Revisar la operación", "Lee la acción y los datos que indica la ventana. Verifica que sean los que seleccionaste antes de continuar.", "Review the operation", "Read the action and details shown in this dialog. Verify they match your selection before proceeding."],
    [".archive-confirm-dialog__buttons", "Confirmar o cancelar", "El botón de la derecha aplica la operación mostrada. Si necesitas corregir algo, pulsa Cancelar y vuelve a la pantalla anterior.", "Confirm or cancel", "The right-hand button applies the operation shown. If something needs correcting, press Cancel to return."],
  ],
};

export function administrationTour(root: HTMLElement, modal: HTMLElement | null, language: Language, visible: (node: HTMLElement) => boolean) {
  const key = modal?.matches(".archive-confirm-dialog") ? "confirmation"
    : modal?.matches(".admin-cadido-dialog") ? "cadido-modal"
    : modal?.querySelector("#permissions-title") ? "roles-modal"
    : modal ? null
    : root.querySelector<HTMLElement>("[data-admin-tour-screen]")?.dataset.adminTourScreen
      ?? root.querySelector<HTMLElement>('[data-admin-tour-tab][aria-selected="true"]')?.dataset.adminTourTab;
  if (key === "activity") return areaControlTour(root, language, visible, "admin");
  if (!key) return [];
  const scope = modal ?? root;
  return (screens[key] ?? []).flatMap(([selector, title, description, englishTitle, englishDescription]) => {
    const target = [...scope.querySelectorAll<HTMLElement>(selector)].find(visible);
    return target ? [{ target, title: language === "en" ? englishTitle : title,
      description: language === "en" ? englishDescription : description }] : [];
  });
}
