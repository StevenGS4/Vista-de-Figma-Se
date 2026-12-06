import type { Role } from "./data";

type Rule = readonly [selector: string, title: string, text: string, titleEn: string, textEn: string];

const list: Rule[] = [
  ['[data-disposal-tab="available"]', "Expedientes disponibles", "Consulta los expedientes en Concentración disponibles para proponer. Busca por nombre o número y acota por fecha de cierre.", "Available records", "Browse Records Center files eligible for proposal. Search by title or number, or narrow by closure date."],
  ['[data-disposal-tab="PROPUESTA"]', "En propuesta", "Consulta las solicitudes pendientes de dictamen. Desde que registras una propuesta, sus expedientes quedan reservados y salen del listado activo de Concentración y de la selección de préstamos.", "Pending proposals", "Review proposals awaiting a decision. Submitting a proposal reserves its records and removes them from the active Records Center list and loan selection."],
  ['[data-disposal-tab="BAJA"]', "Bajas definitivas", "Consulta las propuestas autorizadas. Las fichas conservan su trazabilidad en el historial de bajas.", "Final disposals", "Review authorized proposals. The records remain traceable in disposal history."],
  ['[data-disposal-tab="NO_PROCEDE"]', "No procedieron", "Consulta el dictamen y sus observaciones. Al resolver como No procede, los expedientes vuelven a estar disponibles si cumplen las condiciones habituales.", "Not approved", "Read the decision and notes. Records become available again if they meet the usual conditions."],
  ['[data-disposal-tab="mine"]', "Mis bajas", "Consulta las propuestas registradas con tu cuenta, independientemente de su estado actual.", "My proposals", "Review proposals submitted with your account, regardless of their current status."],
  ['[data-disposal-tour="toggle-filters"]', "Más filtros", "Abre los filtros de la pestaña actual. Para propuestas puedes buscar folio, solicitante, sección o serie, y elegir un año o un rango por fecha de propuesta. En Expedientes disponibles, el año corresponde al cierre del expediente. Cuando el selector Área esté visible también puedes usarlo.", "More filters", "Open filters for the current tab. For proposals, search by reference, requester, section or series and narrow by proposal year or date range. For available records, the year refers to the closing date. Use Department when shown."],
  ['[data-disposal-tour="available-filters"]:not([hidden]), [data-disposal-tour="proposal-filters"]:not([hidden])', "Aplicar o limpiar criterios", "La tabla se actualiza al cambiar los valores. Usa Limpiar filtros para volver a ver todos los registros de esta pestaña.", "Apply or clear criteria", "The table updates as values change. Select Clear filters to see every record in this tab again."],
  ['.disposal-proposal-list .record-actions > button', "Consultar una propuesta", "En los tres puntos elige Ver detalle para cotejar expedientes, datos de la solicitud y resolución cuando corresponda.", "Review a proposal", "From the three-dot menu, select View details to verify records, proposal information and the decision when available."],
  ['[data-disposal-tour="create"]', "Nueva propuesta", "Abre la selección y reúne expedientes de una sola área. La propuesta se registra después de revisar la selección.", "New proposal", "Open selection and choose records from one department. Submit the proposal after reviewing the selection."],
  ['[data-disposal-tour="archive"]', "Expedientes dados de baja", "Administración consulta el historial por sección y serie, filtra por año de baja y descarga el Excel de los resultados filtrados o del historial completo.", "Disposed records", "Administration can browse disposed records by section and series, including their status and details."],
];

const proposal: Rule[] = [
  [".disposal-proposal__filters", "Localizar expedientes", "Busca por nombre, número, sección o serie. Cuando se muestre Área, elígela antes de seleccionar expedientes.", "Find records", "Search by title, number, section or series. When Department is shown, select it before choosing records."],
  [".proposal-series summary", "Abrir una serie", "Despliega la serie y marca solo los expedientes que correspondan a la propuesta. Puedes quitarlos de la selección antes de continuar.", "Open a series", "Expand the series and select only the records included in the proposal. You can remove selections before continuing."],
  [".proposal-selection, .proposal-review", "Cotejar la selección", "Verifica los expedientes de la misma área. En la revisión comprueba la relación que se enviará a Oficina Central.", "Verify the selection", "Verify the records belong to the same department. In review, check the list for the Central Office."],
  [".disposal-proposal__footer", "Revisar y registrar", "Revisar selección abre el resumen. Registrar propuesta genera el folio y reserva los expedientes mientras se resuelve el dictamen.", "Review and submit", "Review selection opens the summary. Register proposal creates its reference and reserves the records while the decision is pending."],
];

const detail: Rule[] = [
  ['[data-tour-context="Detalle de propuesta de baja"]', "Detalle de la propuesta", "Coteja el folio, el área, la persona solicitante y el estado. La tabla separa la clave archivística, la sección y la serie.", "Proposal details", "Check the reference, department, requester and status. The table shows the classification code, section and series separately."],
  ['[data-disposal-tour="download"]', "Descargar listado", "Descarga la relación de expedientes del folio. En una baja definitiva, consulta también la ubicación topográfica cuando esté registrada.", "Download list", "Download the list of records for the proposal. In final disposals, check the topographic location where recorded."],
  [".disposal-resolution", "Registrar dictamen recibido", "Administración registra Baja autorizada o No procede, con el folio y la fecha del dictamen y las observaciones pertinentes. Confirma el resultado antes de guardar.", "Record a decision", "Administration records Disposal approved or Not approved, with the decision reference, date and relevant notes. Confirm the result before saving."],
  [".disposal-detail__decision", "Dictamen registrado", "Consulta el folio, la fecha y las observaciones del dictamen, junto con quién registró el resultado.", "Recorded decision", "Review the decision reference, date, notes and who recorded the result."],
];

const archive: Rule[] = [
  [".disposed-archive__head", "Historial de bajas", "Abre Filtros para acotar por sección, serie, área, edición y fecha de baja. También puedes mostrar solo las cinco series más recientes.", "Disposal history", "Open Filters to narrow by section, series, department, edition and disposal date, or show only the five latest series."],
  [".disposed-archive__series-toggle", "Consultar los expedientes de una serie", "Pulsa la serie para ver los expedientes y sus datos clave. Estas fichas son históricas.", "Review records in a series", "Select the series to view its records and key details. These are historical entries."],
  ['[data-disposal-tour="archive-back"]', "Volver a propuestas", "Regresa a las pestañas de propuestas y resoluciones.", "Back to proposals", "Return to the proposals and decisions tabs."],
];

export function disposalTour(root: HTMLElement, role: Role, language: "es" | "en", visible: (node: HTMLElement) => boolean) {
  const english = language === "en";
  const find = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)].find(visible);
  const onArchive = find(".disposed-archive");
  const onProposal = find(".disposal-proposal");
  const onDetail = find('[data-tour-context="Detalle de propuesta de baja"]');
  const rules = onArchive ? archive : onProposal ? proposal : onDetail ? detail : list;
  const steps = rules.flatMap(([selector, title, text, titleEn, textEn]) => {
    const target = find(selector);
    return target ? [{ target, title: english ? titleEn : title, description: english ? textEn : text }] : [];
  });
  const heading = !onArchive && !onDetail && !onProposal && find(".records-page-heading h2");
  if (heading) {
    const admin = role === "Administrador / Coordinador";
    steps.unshift({
      target: heading,
      title: english ? "Records disposal" : "Bajas documentales",
      description: admin
        ? english ? "Propose records by department, register decisions and consult the historical archive." : "Puedes proponer expedientes de distintas áreas en solicitudes separadas, registrar dictámenes y consultar el archivo histórico."
        : english ? "Prepare proposals for your department and follow their outcomes. Administration records the decision." : "Puedes preparar propuestas con expedientes de tu área y consultar sus resultados. Administración registra el dictamen.",
    });
  }
  return steps;
}
