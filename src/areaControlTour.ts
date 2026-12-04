type Language = "es" | "en";

const tabs = [
  ["inventories", "Archivos de trámite", "Filing inventories",
    "Ubica el inventario por folio y consulta su fecha de elaboración, cuántos expedientes activos contiene y en qué estado se encuentra.",
    "Identify an inventory by its reference and check its preparation date, active case count, and status."],
  ["records", "Expedientes", "Case files",
    "Usa el número y el asunto para identificar el expediente. En la misma fila puedes consultar su inventario, las fechas de apertura y cierre y la etapa archivística.",
    "Identify the case file by number and subject. The same row shows its inventory, opening and closing dates, and archival stage."],
  ["transfers", "Transferencias", "Transfers",
    "Relaciona el folio de transferencia con el inventario. Consulta la fecha de envío, la de aceptación cuando esté registrada y el estado. Para atender una solicitud, abre el módulo Transferencias.",
    "Match the transfer reference to its inventory. Check the submission date, the acceptance date when recorded, and the status. Open the Transfers module to act on a request."],
  ["activity", "Bitácora", "Activity log",
    "Empieza por los movimientos más recientes. Cada fila muestra fecha y hora, movimiento, detalle, quién lo realizó y origen. Aquí puedes consultar accesos y movimientos relacionados con la persona, como altas de expedientes, vistos buenos y recepciones, cuando estén registrados.",
    "Start with the newest entries. Each row shows the time, action, details, actor, and source. Look here for recorded sign-ins and activity related to the person, such as case creation, approvals, and receipts."],
] as const;

export function areaControlTour(root: HTMLElement, language: Language, visible: (node: HTMLElement) => boolean, mode: "lead" | "admin" = "lead") {
  const panel = root.querySelector<HTMLElement>('[data-area-tour="' + mode + '"]');
  if (!panel) return [];
  const steps: { target: HTMLElement; title: string; description: string }[] = [];
  const add = (selector: string, title: string, englishTitle: string, description: string, englishHelp: string) => {
    const target = [...panel.querySelectorAll<HTMLElement>(selector)].find(visible);
    if (target) steps.push({ target, title: language === "en" ? englishTitle : title,
      description: language === "en" ? englishHelp : description });
  };

  if (panel.querySelector(".area-control__hero")) {
    add(".area-control__hero", "Ficha del personal", "Staff profile",
      "Verifica el nombre, correo, área y estado de la persona antes de consultar sus registros. Esta ficha es de solo lectura.",
      "Confirm the person's name, email, department, and status before reviewing their records. This profile is read-only.");
    add(".area-control__stats", "Resumen de actividad", "Activity summary",
      "Compara los inventarios activos con los enviados a Concentración. También puedes ver cuántos expedientes y movimientos de bitácora están relacionados con esta persona.",
      "Compare active inventories with those sent to the Records Center. The summary also counts related case files and activity entries.");
    for (const [id, title, englishTitle, description, englishHelp] of tabs) {
      add('[data-area-tour-tab="' + id + '"]', title, englishTitle, description, englishHelp);
    }
    add(".area-control__empty", "Categoría sin movimientos", "No activity in this category",
      "La pestaña seleccionada no tiene registros relacionados. Puedes consultar otra categoría de la misma ficha.",
      "The selected tab has no related records. You can check another category in this profile.");
  } else {
    if (mode === "admin") add(".area-control__section-head",
      "Seguimiento institucional", "Institutional oversight",
      "Consulta el personal y su actividad registrada por área. El seguimiento es de solo lectura.",
      "Review staff and recorded activity by department. Oversight is read-only.",
    );
    else add(".area-control__section-head",
      "Personal de mi área", "My department's staff",
      "Como encargado, aquí consultas al personal del área a tu cargo y los movimientos disponibles en su historial. La consulta es de solo lectura.",
      "As department lead, use this list to review staff in your department and their recorded activity. This view is read-only.",
    );
    add(".area-control__filters input", "Buscar a una persona", "Find a staff member",
      "Escribe parte del nombre, correo o área para filtrar el listado. Borra el texto para recuperar todos los resultados.",
      "Enter part of a name, email, or department to filter the list. Clear the search to see all results again.");
    add(".area-control__area-filter select", "Filtrar por área", "Filter by department",
      "Elige un área para consultar su personal o selecciona Todas las áreas para ampliar los resultados.",
      "Choose a department to see its staff, or All departments to broaden the list.");
    add(".area-control__table thead", "Inventarios por persona", "Inventories by staff member",
      "Cada fila muestra cuántos inventarios tiene activos en Trámite y cuántos fueron enviados a Concentración.",
      "Each row shows how many inventories remain active in the Filing Archive and how many were sent to the Records Center.");
    add(".record-actions button", "Abrir el detalle y la bitácora", "Open details and activity log",
      "Pulsa los tres puntos de la persona que quieres consultar y elige Ver detalle y bitácora. Abre de nuevo el botón de ayuda en la ficha para recorrer sus pestañas.",
      "Open the three-dot menu for the staff member and select View details and activity log. Open help again in the profile for a tour of its tabs.");
  }
  add(".area-control__pagination", "Consultar más resultados", "Browse more results",
    "Las flechas permiten cambiar de página. El contador indica qué resultados se muestran de la búsqueda o pestaña actual.",
    "Use the arrows to change pages. The count shows which results you are viewing for the current search or tab.");
  add(".area-control > .text-button", "Volver al personal", "Back to staff",
    "Usa Volver al personal para regresar al listado y consultar a otra persona.",
    "Use Back to staff to return to the list and open another profile.");
  return steps;
}
