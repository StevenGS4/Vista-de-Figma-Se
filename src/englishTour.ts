import type { Role } from "./data";

type Rule = readonly [selector: string, title: string, instructions: string];

const overview: Record<string, Rule> = {
  inicio: [".home-greeting", "Home", "Review recent activity and tasks that need your attention."],
  tramite: [".records-page-heading, .record-form-top", "Active Records", "Browse the files available to your role. Select a records section and series to find an individual record."],
  concentracion: [".records-page-heading", "Records Center", "Browse transferred files by section and series. Check the availability of a record before opening it."],
  transferencias: [".records-page-heading, .record-form-top", "Records Transfers", "Review the next action for the request and confirm the reference and originating department before continuing."],
  prestamos: [".records-page-heading, .record-form-top", "Loans and Returns", "Check the requester, records and due date before registering a loan or return."],
  inventarios: [".records-page-heading, .inventory-preview-heading", "Excel Inventories", "Select an inventory type. Review the resulting records and headings in the preview before downloading."],
  bajas: [".records-page-heading, .primary-builder__heading", "Records Disposal", "Review the list of records in each proposal and confirm the corresponding decision before recording it."],
  "control-area": [".page-intro", "Department Oversight", "Review the staff, records, transfers and activity available to your account."],
  administracion: [".page-intro", "Administration", "Choose the tab for the users, departments, roles or other settings you need to manage."],
  manual: [".user-manual", "User Manual", "Choose a section to consult the procedures available to your role. Institutional procedures are maintained in Spanish."],
};

const navigation: Rule[] = [
  [".sidebar__nav", "Main navigation", "Open the area of work you need. The available modules depend on your active role."],
  [".collapse-button", "Collapse or expand the menu", "Collapse the menu to make more space for a table or preview. Expand it to see the full module names."],
  [".app-header__page", "Current module", "Check the module name before creating or editing a record."],
  ['[aria-label="Global search"]', "Global search", "Search authorized records using a reference, subject or CADIDO code."],
  ['[aria-label^="Notifications"]', "Notifications", "Review the reference and reason for a notification before opening the related item."],
  [".profile-trigger", "Profile and settings", "Check your active role or open Settings to change your language and appearance preferences."],
  [".pending-panel", "Tasks", "Open a task to review its current status and the action it requires."],
  [".activity-panel", "Recent activity", "Review your latest logged actions and use the reference to identify a record."],
];

const screenRules: Rule[] = [
  ['[type="search"], .records-search', "Search", "Enter part of a reference or subject to narrow the list. Use the text recorded in the file, including Spanish terms."],
  ['.records-filters,.table-filters,[class*="filterbar"],[class*="__filters"]', "Filters", "Use the available filters to narrow this list. Clear the filters to see all records available to your role."],
  [".transfer-tabs,.primary-builder__tabs,.admin-tabs", "Tabs", "Select a tab to switch between views. Check the current view before making changes."],
  [".inventory-type-card", "Inventory type", "Choose the inventory that matches the work you need. Downloaded documents use the institutional Spanish format."],
  [".record-selector-strip,.inventory-expedients__toolbar", "Record selector", "Confirm which record you are working on before you enter information or switch to another record."],
  [".step-heading", "Current step", "Review the request reference and the data shown here before continuing."],
  ["form", "Form", "Check the required fields and confirm their values before saving. Enter institutional procedure and record data in Spanish."],
  ["table thead", "List columns", "Use the columns to confirm the record, reference and status. Open the corresponding row to continue."],
  [".record-actions", "Row actions", "Open the menu for the selected row. Only actions available to your role and the record status are shown."],
  [".pagination", "Pages", "Use the page controls to move through the results while keeping your current filters."],
];

const transferScreens: Rule[] = [
  [".transfer-tray-search", "Search and filters", "Search by series, department or requester. Open More filters to narrow dates, section and series, then apply the filters."],
  [".transfer-tray .record-actions", "Transfer actions", "Open the row to check its status and next action. The list counts inventories and records linked to the request."],
  [".transfer-step", "Prepare a transfer", "Choose records from a single originating department, review the selection and confirm submission. Only eligible records are available."],
  [".transfer-request-facts", "Request details", "Check the requester, review decision and receipt status. Use Tracking for progress and Documents for evidence."],
  [".reception-panel--records", "Physical receipt batch", "Check the physical records and select those sharing a location. Report differences when necessary. Save each batch separately."],
  [".reception-location-fields", "Locate the batch", "Choose the storage room, shelf, level and section. Compare the highlighted location with the physical storage before saving."],
  [".transfer-history__timeline", "Transfer timeline", "Review dates, responsible staff, source records and evidence, including the receipt batches."],
];

const inventoryScreens: Rule[] = [
  [".inventory-config-page:not(.guide-documental) form", "Inventory filters", "Choose a section and series, opening period and authorized department or user filters. Active Records also supports the year in the archival code."],
  [".inventory-config-page:not(.guide-documental) label:has(input[type=checkbox])", "Inventory options", "Only Administration can request the Records Center template with internal physical location. Other roles use the standard template."],
  [".inventory-preview-toolbar", "Inventory preview and download", "Check the original record numbers, archival codes, headings and totals before downloading the institutional Excel file."],
  [".guide-documental .guide-main-grid", "Documentary guide filters", "Choose Active Records or Records Center, never both. Select sections and years; their series are included automatically. Choose a registered CADIDO edition; a single edition is selected automatically."],
  [".guide-documental .guide-filter-panel", "Additional filters", "More filters allows optional series, opening dates and authorized users. The preparation date is automatic. Changing archive type clears previous selections."],
  [".guide-documental .guide-metrics", "Guide totals", "Review the counts of sections by department and edition, series, unique records and pages."],
  [".guide-documental table", "Guide preview", "Check date ranges, record counts and storage addresses by series. Open records have no invented closing date. Navigate between pages before downloading."],
  [".guide-documental .record-form-top", "Guide download", "Download all pages, up to eleven series per page. Available names and positions belong in the lower signature boxes, leaving the upper space for signatures."],
];

const activeRecordScreens: Rule[] = [
  [".inventory-list-filters", "Find an active inventory", "Search by subject, record number, box or CADIDO. Use edition, section and series to narrow the list."],
  [".record-wizard__content", "Inventory capture", "Choose the department, section and series. Step one checks for your existing active inventory. If it exists, open Edit / add in that inventory."],
  [".tramite-trash", "Recycle bin", "Review archived deletions within your role’s scope. Use Restore when the selected record meets the recovery conditions."],
];

export function englishTourRules(module: string, role: Role): Rule[] {
  const first = overview[module];
  const scope: Rule[] = module === "transferencias" ? [
    [".transfer-tray .records-filter-head", "Transfers for your role",
      role === "Administrador / Coordinador" ? "Review proposals, issue decisions and record physical receipt as permitted."
        : role === "Encargado de área" ? "Review your department’s requests and grant department approval when required."
        : "Review your own requests. The department lead normally grants approval before Administration records its decision."],
    ...transferScreens,
  ] : module === "inventarios" ? inventoryScreens : module === "tramite" ? activeRecordScreens : module === "manual" ? [
    [".user-manual__index", "Manual index", "Select a procedure to find its steps. Download PDF saves the manual for your active role."],
  ] : [];
  return [...(first ? [first] : []), ...scope, ...(module === "inicio" ? navigation : screenRules)];
}
