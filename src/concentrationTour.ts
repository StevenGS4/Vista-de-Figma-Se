import type { Role } from "./data";

type Rule = readonly [selector: string, title: string, description: string, englishTitle: string, englishDescription: string];

const list: Rule[] = [
  [".concentration-directory__filters .records-search", "Buscar y acotar resultados",
    "Escribe el título o número de expediente, o el nombre o código de la sección o serie. Año usa el de la clave archivística y, si falta, el de apertura. Sección acota las series disponibles. Los filtros se combinan al cambiar cada campo.",
    "Search and narrow results",
    "Enter the record title or number, or a section or series name or code. Year uses the classification code year or, if unavailable, the opening year. Selecting a section narrows the available series. Filters combine as you change them."],
  ['[aria-controls="concentration-extra"]', "Más filtros",
    "Abre Más filtros para elegir edición CADIDO, disponibilidad y un periodo de ingreso a Concentración. El año archivístico, la edición CADIDO y el periodo de ingreso son criterios distintos. Puedes ocultar estos filtros sin borrarlos o pulsar Limpiar filtros para comenzar de nuevo.",
    "More filters",
    "Open More filters to choose a CADIDO edition, availability and a receipt period. The record year, CADIDO edition and receipt period are separate criteria. Hide the controls to keep the filters, or select Clear filters to start over."],
  ['#concentration-extra:not([hidden])', "Disponibilidad y periodo",
    "En archivo muestra expedientes disponibles; En préstamo muestra expedientes que aún no se han devuelto. Desde y Hasta acotan el ingreso a Concentración, no la fecha de apertura. Si aparecen Área generadora o Registrado por, solo puedes elegir entre los resultados de tu alcance.",
    "Availability and receipt period",
    "In storage shows available records. On loan shows records that have not been returned. From and through filter records center receipt, not opening dates. Originating department and Registered by, when shown, only offer options in your authorized scope."],
  [".concentration-directory__section-row", "Desplegar una sección",
    "Pulsa el nombre o la flecha para ver sus series. La fila indica el área generadora, el ingreso más reciente y cuántas series y expedientes coinciden. Puedes abrir dos secciones; al abrir una tercera se cierra la primera que abriste. Cierra esta ayuda, despliega una sección y vuelve a pulsar ? para recorrer las series.",
    "Expand a section",
    "Select the section name or arrow to see its series. The row shows the originating department, most recent receipt, and matching series and record counts. Opening a third section closes the first one you opened. Close this tour, expand a section and reopen help to explore the series."],
  [".concentration-directory__series > .concentration-directory__mini", "Filtrar las series de esta sección",
    "Filtrar por serie acota solo esta sección. Vuelve a Todas las series de la sección para quitar ese filtro. Las demás secciones conservan sus resultados.",
    "Filter series in this section",
    "Filter by series narrows only this section. Select All series in this section to clear this filter. Other sections keep their results."],
  [".concentration-directory__series-row", "Desplegar una serie",
    "La fila muestra la fecha del expediente más antiguo, el ingreso más reciente, el título del último expediente y el número de resultados. Pulsa el nombre o la flecha para abrir la serie. En cada sección puedes abrir dos series; una tercera cierra la primera que abriste.",
    "Expand a series",
    "The row shows the oldest record date, the most recent receipt, the latest record's title and the result count. Select the name or arrow to expand it. Opening a third series in the same section closes the first one you opened."],
  [".concentration-directory__expedients .concentration-directory__mini", "Buscar dentro de una serie",
    "Escribe el título o número, o abre Filtrar por año para acotar solo los expedientes de esta serie. Las filas entre el encabezado crema y Fin de la serie pertenecen a ese mismo grupo.",
    "Search within a series",
    "Enter a title or number, or open Filter by year to narrow only this series. Rows between the cream heading and End of series belong to that group."],
  [".concentration-directory__expedients .concentration-expedient-table thead", "Leer la fila de un expediente",
    "Usa el número y el folio del inventario para distinguir títulos parecidos. La fila también muestra legajos, fechas de elaboración, actualización y transferencia, y disponibilidad. Si no se registró un dato, puede aparecer un guion.",
    "Read a record row",
    "Use the record number and inventory reference to distinguish similar titles. The row also shows folder count, preparation, update and transfer dates, and availability. A dash can indicate that a value was not recorded."],
  [".concentration-directory .pagination", "Páginas de secciones",
    "Consulta el rango y el total de secciones encontradas. Las flechas cambian de página, con hasta cinco secciones por página. Si no aparece la sección esperada, revisa los filtros y el alcance de tu cuenta.",
    "Sections by page",
    "Check the displayed range and total matching sections. The arrows move between pages of up to five sections. If a section is missing, check the filters and your account scope."],
];

const detail: Rule[] = [
  [".concentration-detail-hero", "Identificar el expediente", "Coteja el título, la clave archivística, el número y el área. Revisa la disponibilidad antes de solicitar su consulta física. Volver al listado regresa al directorio de secciones.", "Identify the record", "Check the title, classification code, number and department. Review availability before requesting the physical record. Back to the list returns to the sections directory."],
  ['[data-concentration-help="identification"]', "Identificación documental", "Verifica el fondo, la unidad administrativa y el responsable del área. Usa la descripción y las observaciones para confirmar que el expediente corresponde al asunto que buscas.", "Records identification", "Check the fonds, administrative unit and department lead. Use the description and notes to confirm the record covers the subject you need."],
  ['[data-concentration-help="classification"]', "Clasificación CADIDO", "Coteja sección, serie y código archivístico. El soporte indica si el expediente es físico, electrónico o mixto. Los valores documentales corresponden a su clasificación.", "CADIDO classification", "Check the section, series and classification code. The medium indicates whether the record is physical, electronic or mixed. Records values correspond to its classification."],
  ['[data-concentration-help="dates"]', "Fechas y conservación", "Distingue apertura y cierre del expediente de los años de conservación en Trámite y Concentración. La vigencia total reúne ambos plazos. La etapa indica dónde se encuentra archivísticamente.", "Dates and retention", "Distinguish the record opening and closing dates from retention years in the active archive and records center. Total retention combines both periods. The stage shows where the record sits in its lifecycle."],
  ['[data-concentration-help="storage"]', "Localizar físicamente", "Lee archivo o zona, sala, estante, nivel y sección. La posición, la caja y las observaciones complementan la referencia cuando están registradas.", "Find the physical record", "Check the archive or zone, room, shelf, level and section. Position, box and notes add detail when they have been recorded."],
  ['[data-concentration-help="transfer"]', "Transferencia aceptada", "Consulta la fecha de transferencia y la de aceptación administrativa. Para saber si los documentos se recibieron físicamente, revisa el panel de recepción.", "Accepted transfer", "Check the transfer and administrative acceptance dates. To verify whether the files were received physically, check the receipt panel."],
  ['[data-concentration-help="inventory"]', "Datos del inventario de Concentración", "Consulta la condición de acceso P (pública), C (confidencial) o R (reservada), y si se conserva original, copia o ambos. Las casillas M, N y P pertenecen al formato de ubicación topográfica; esa P es un campo distinto de la P de acceso público.", "Records center inventory details", "Check access condition P (public), C (confidential) or R (restricted), and whether the record is an original, a copy or both. M, N and P are fields on the location form. This P is separate from P for public access."],
  ['[data-concentration-help="receipt"]', "Recepción física", "Revisa el estado de recepción, la fecha, quién recibió y las notas. La recepción se registra en Transferencias.", "Physical receipt", "Check receipt status, date, recipient and notes. Physical receipt is recorded in Transfers."],
  ['[data-concentration-help="sketch"]', "Croquis", "Si el expediente ya tiene estante, nivel y sección, el esquema señala el punto de resguardo. Coteja el croquis con la sala y la caja registradas.", "Shelf diagram", "If a shelf, level and section are assigned, the diagram highlights the storage point. Cross-check it with the room and box shown."],
  [".availability-panel", "Disponibilidad física", "En archivo indica que está disponible en su ubicación registrada. En préstamo indica una salida pendiente de devolución. El préstamo conserva la etapa Archivo de concentración. Los expedientes en propuesta de baja salen del listado activo.", "Physical availability", "In storage means the record is available at its registered location. On loan means it is awaiting return. Borrowing preserves the Records Center stage. Records in disposal proposals are removed from the active list."],
];

const editInventory: Rule[] = [
  ['[data-concentration-help="inventory-form"] .records-filter-head', "Editar datos del inventario", "Confirma el expediente del encabezado. Este formulario modifica condiciones de acceso, tradición documental y casillas M, N y P. Es independiente de la ubicación física.", "Edit inventory details", "Check the record named in the heading. This form changes access conditions, original or copy status, and the M, N and P fields. Physical storage is edited separately."],
  ['[data-concentration-help="inventory-choices"]', "Acceso y tradición", "Selecciona la condición de acceso que corresponde al expediente y si es original, copia o ambos. Usa Pendiente si todavía no se ha definido el dato.", "Access and original or copy status", "Choose the record's access condition and whether it is an original, a copy or both. Use Pending if the information has not been established."],
  ['[data-concentration-help="inventory-form"] fieldset', "Ubicación topográfica del formato", "Usa la ubicación física que aparece como referencia y completa solo las casillas M, N o P que correspondan a la nomenclatura de tu oficina.", "Inventory location fields", "Use the physical location shown for reference and complete only the M, N or P fields that apply under your office's scheme."],
  ['[data-concentration-help="inventory-form"] button[type="submit"]', "Guardar datos", "Pulsa Guardar datos para actualizar este expediente y regresar a su detalle. Usa Cancelar para descartar la edición.", "Save inventory details", "Select Save details to update this record and return to its details. Use Cancel to discard the edit."],
];

const editLocation: Rule[] = [
  [".concentration-location-form .step-heading", "Editar ubicación física", "Verifica el número del expediente. El cambio se aplica a este expediente y conserva su etapa y disponibilidad.", "Edit physical location", "Verify the record number. The change applies to this record and preserves its stage and availability."],
  [".concentration-location-form .record-form-grid", "Elegir la ubicación", "Selecciona archivo y sala, después estante, nivel y sección. Las opciones dependen de lo elegido en el campo anterior y del catálogo de ubicaciones habilitadas. Completa posición u orden, caja y observaciones si necesitas una referencia adicional.", "Choose the location", "Select archive and room, then shelf, level and section. Options depend on the preceding selection and the enabled locations. Enter position, box and notes if you need additional directions."],
  [".concentration-location-form .shelf-diagram", "Confirmar el punto en el estante", "Comprueba en el esquema el nivel y la sección seleccionados. Coteja la ubicación con el lugar real donde se resguarda el expediente.", "Confirm the shelf position", "Check the highlighted level and section in the diagram. Cross-check the location with the actual storage point."],
  [".concentration-location-form .concentration-location-form__footer", "Guardar ubicación", "Verifica la posición seleccionada y pulsa Guardar ubicación cuando la dirección esté completa. Si prefieres conservar la ubicación actual, pulsa Cancelar.", "Save location", "Verify the selected position and select Save location once the address is complete. To keep the current location, select Cancel."],
];

export function concentrationTour(root: HTMLElement, role: Role, language: "es" | "en", isVisible: (node: HTMLElement) => boolean) {
  const english = language === "en";
  const find = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].find(isVisible);
  const steps: { target: HTMLElement | null; title: string; description: string }[] = [];
  function append(rules: Rule[]) {
    for (const [selector, title, description, englishTitle, englishDescription] of rules) {
      const target = find(selector);
      if (target) steps.push({target, title:english ? englishTitle : title, description:english ? englishDescription : description});
    }
  }

  if (root.matches("dialog, [role='dialog'], [role='alertdialog'], .modal")) {
    return [{
      target: null,
      title: english ? "Records Center help" : "Ayuda de Concentración",
      description: english ? "Close this window and open help from the Records Center list or record screen." : "Cierra esta ventana y abre la ayuda desde el listado o la ficha de Concentración.",
    }];
  }
  if (find('[data-concentration-help="inventory-form"]')) append(editInventory);
  else if (find(".concentration-location-form")) append(editLocation);
  else if (find(".concentration-detail-hero")) {
    append(detail);
    append([
      ['[data-concentration-help="edit-location"]', "Cuándo usar Editar ubicación", "Usa esta acción para corregir la dirección física de un expediente disponible. Si falta la recepción física, regístrala primero en Transferencias.", "When to use Edit location", "Use this action to correct the physical address of an available record. If physical receipt is missing, record it in Transfers first."],
      ['[data-concentration-help="edit-inventory"]', "Cuándo usar Editar datos", "Esta acción está disponible para administración cuando ya se confirmó la recepción física y el expediente está en archivo.", "When to use Edit details", "Administration can use this action after physical receipt is confirmed and the record is in storage."],
    ]);
  } else {
    const directory = find(".concentration-directory");
    if (!directory) return steps;
    const scope: Record<Role, [string, string]> = {
      "Personal de área": ["Consulta los expedientes de Concentración que registraste y que tu cuenta tiene autorizados.", "Browse the records center files you registered and are authorized to see."],
      "Encargado de área": ["Consulta los expedientes de tu área. En Más filtros puedes acotar por el usuario que registró el expediente.", "Browse records from your department. In More filters, narrow results by the user who registered the record."],
      "Encargado de préstamos / Control archivístico": ["Consulta los expedientes autorizados de las áreas. Puedes filtrar por área y usuario. Los préstamos y devoluciones se gestionan en Préstamos.", "Browse authorized records across departments. Filter by department and user. Manage loans and returns in Loans."],
      "Administrador / Coordinador": ["Consulta expedientes de todas las áreas. En Más filtros puedes acotar por área generadora y usuario que registró el expediente.", "Browse records across all departments. In More filters, narrow results by originating department and the user who registered the record."],
    };
    steps.push({target:directory.querySelector<HTMLElement>(".concentration-directory__heading"),
      title:english ? "Which records you can see" : "Qué expedientes puedes consultar",
      description:scope[role][english ? 1 : 0]});
    append(list);
    const canView = directory.dataset.concentrationDetail === "true";
    const admin = role === "Administrador / Coordinador";
    const canEdit = directory.dataset.concentrationEdit === "true";
    const title = english ? "Details and loan status" : "Detalle y estado de préstamo";
    const guidance = !canView
      ? (english ? "Your current permissions allow you to see the list. Opening the individual record requires permission to view records." : "Tu cuenta puede consultar el listado. Para abrir una ficha individual hace falta el permiso para ver expedientes.")
      : (english ? "Select the record title or use Actions → View details. Reopen help from the record screen for its fields." : "Pulsa el título del expediente o usa Acciones → Ver detalle. Vuelve a abrir la ayuda en la ficha para recorrer sus campos.");
    const access = admin
      ? (english ? "You can view borrowed records. Editing is unavailable until return." : "Puedes abrir expedientes prestados. La edición se habilita después de registrar su devolución.")
      : (english ? "Borrowed records appear as Locked. Their details and actions are available again after return, subject to your permissions." : "Los expedientes prestados aparecen como Bloqueado. El detalle y las acciones vuelven a estar disponibles tras la devolución, según tus permisos.");
    const editing = canEdit
      ? (english ? "For eligible records in storage, Actions also offers Edit location and, after physical receipt, Complete inventory details." : "En los expedientes disponibles que cumplen los requisitos, Acciones permite Editar ubicación y, después de la recepción física, Completar datos del inventario.")
      : "";
    steps.push({target:find(".concentration-directory__expedients .record-actions") ?? find(".concentration-directory__expedients") ?? null,
      title,description:[guidance,access,editing].filter(Boolean).join(" ")});
  }

  if (english && steps.length) steps.unshift({
    target:null,title:"Institutional record language",
    description:"This tour is in English. Enter institutional records and procedure information in Spanish. Official downloads keep their original language.",
  });
  return steps;
}
