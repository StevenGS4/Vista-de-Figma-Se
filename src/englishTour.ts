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

export function englishTourRules(module: string): Rule[] {
  const first = overview[module];
  return [...(first ? [first] : []), ...(module === "inicio" ? navigation : screenRules)];
}
