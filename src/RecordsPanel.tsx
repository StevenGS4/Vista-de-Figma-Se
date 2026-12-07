import { useLocalizedLabels } from "./interfaceLabels";
import { todayInTepic, dateInTepic, formatTepicTimestamp, formatCivilDate } from "./tepicTime";
import "./tramiteSheet.css";
import { Fragment, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  FilePenLine,
  FilePlus2,
  Files,
  FolderTree,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Role, UserRecord, areaName, areas, fullName } from "./data";
import { tramiteApi, type TramiteInfo } from "./api";
import RowActionsMenu from "./RowActionsMenu";
import TramiteTrash from "./TramiteTrash";
import { useConfirmAction } from "./useConfirmAction";
import {
  ArchivalRecord,
  cadidoSections,
  cadidoSeries,
  emptyRecord,
} from "./records";

type View = "list" | "form" | "detail" | "trash";
type Errors = Partial<Record<keyof ArchivalRecord, string>>;
const localDate = todayInTepic;
const minimumTramiteDate = '1000-01-01';

// Match the server's calendar validation, including the MySQL DATE range.
function isTramiteCivilDate(value: unknown) {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<minimumTramiteDate)return false;
 const stamp=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value;
}

function tramiteDateErrors(open: string, close: string, today: string): Errors {
 const errors: Errors={};
 if(open==null||open==='')errors.openDate='Captura la apertura.';
 else if(!isTramiteCivilDate(open))errors.openDate='Captura una fecha de apertura válida.';
 else if(open>today)errors.openDate='La apertura no puede ser posterior a hoy.';
 if(close!=null&&close!==''){
  if(!isTramiteCivilDate(close))errors.closeDate='Captura una fecha de cierre válida.';
  else if(close>today)errors.closeDate='El cierre no puede ser posterior a hoy.';
  else if(isTramiteCivilDate(open)&&close<open)errors.closeDate='El cierre es anterior a la apertura.';
 }
 return errors;
}

const formatInventoryTimestamp = (value: string, includeTime = false) =>
  includeTime ? formatTepicTimestamp(value, "medium") : formatCivilDate(dateInTepic(value));
const steps = [
  { label: "Datos generales del inventario", icon: Files },
  { label: "Expedientes y revisión", icon: FolderTree },
];

const sectionName = (id: string) =>
  cadidoSections.find((item) => item.id === id)?.name ?? "Sin asignar";
const seriesName = (id: string) =>
  cadidoSeries.find((item) => item.id === id)?.name ?? "Sin asignar";
const formatDate = formatCivilDate;

function Button({
  children,
  className = "",
  disabled,
  onClick,
  type = "button",
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button className={`button ${className}`} disabled={disabled} onClick={onClick} type={type}>
      {children}
    </button>
  );
}

function Field({
  children,
  className = "",
  error,
  hint,
  dirty = false,
  label,
  required,
}: {
  children: ReactNode;
  className?: string;
  error?: string;
  hint?: string;
  dirty?: boolean;
  label: string;
  required?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <label title={dirty ? uiLabel("Sin guardar") : undefined} data-tramite-field={label} className={`form-field ${dirty ? "tramite-field-dirty" : ""} ${error ? "has-error" : ""} ${className}`}>
      <span>
        {uiLabel(label)}
        {dirty && <small className="tramite-dirty-sr"> — {uiLabel("Sin guardar")}</small>}
        {required && <b>*</b>}
      </span>
      {children}
      {hint && !error && <small className="field-hint">{hint}</small>}
      {error && <small className="field-error">{uiLabel(error)}</small>}
    </label>
  );
}

function Badge({ children, wine = false }: { children: ReactNode; wine?: boolean }) {
  return (
    <span className={`record-badge record-badge--${wine ? "wine" : "green"}`}>
      <span />
      {children}
    </span>
  );
}

function StepHeading({
  description,
  icon,
  title,
}: {
  description: string;
  icon: ReactNode;
  title: string;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="step-heading">
      <span>{icon}</span>
      <div>
        <h3>{uiLabel(title)}</h3>
        <p>{uiLabel(description)}</p>
      </div>
    </div>
  );
}

function Progress({
  current,
  maxVisited,
  onStep,
}: {
  current: number;
  maxVisited: number;
  onStep: (step: number) => void;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="wizard-progress">
      <div className="wizard-progress__bar">
        <span style={{ width: `${(current / (steps.length - 1)) * 100}%` }} />
      </div>
      {steps.map((step, index) => {
        const Icon = step.icon;
        return (
          <button
            className={`${current === index ? "is-current" : ""} ${current > index ? "is-complete" : ""}`}
            disabled={index > maxVisited}
            key={step.label}
            onClick={() => onStep(index)}
          >
            <span>{current > index ? <Check size={15} /> : <Icon size={16} />}</span>
            <small>{uiLabel("Paso")}{" "}{index + 1}</small>
            <strong>{uiLabel(step.label)}</strong>
          </button>
        );
      })}
    </div>
  );
}

function groupInventories(records: ArchivalRecord[]) {
  const groups = new Map<string, ArchivalRecord[]>();
  records.forEach((record) => {
    const key = record.inventoryId || `LEGACY-${record.id}`;
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  });
  return [...groups.entries()].map(([id, items]) => ({
    id,
    records: items.sort((a, b) => Number(a.consecutive) - Number(b.consecutive)),
    header: items[0],
  }));
}

type RecordFilters = { year: string; from: string; to: string; number: string; byElaboration: boolean };
const emptyFilters: RecordFilters = { year: "", from: "", to: "", number: "", byElaboration: false };
const expeditionYear = (record: ArchivalRecord) =>
  record.recordYear || record.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1] || record.openDate?.slice(0, 4) || "";
const recordDate = (record: ArchivalRecord) => record.openDate || record.inventoryDate;
const updateDate = (record: ArchivalRecord) => record.inventoryUpdatedAt || record.inventoryDate;
const seriesLabel = (record: ArchivalRecord) =>
  record.cadidoSeriesName || (seriesName(record.cadidoSeriesId) === "Sin asignar"
    ? record.cadidoCode || "Serie sin asignar" : seriesName(record.cadidoSeriesId));

function matchesFilters(record: ArchivalRecord, filters: RecordFilters) {
  const date = filters.byElaboration ? record.inventoryDate : recordDate(record);
  return (!filters.year || expeditionYear(record) === filters.year) &&
    (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to) &&
    record.recordNumber.toLowerCase().includes(filters.number.trim().toLowerCase());
}

function ExpeditionFilters({ records, filters, onChange, withNumber = false }: {
  records: ArchivalRecord[];
  filters: RecordFilters;
  onChange: (filters: RecordFilters) => void;
  withNumber?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  const years = [...new Set(records.map(expeditionYear).filter(Boolean))].sort().reverse();
  return (
    <div className="tramite-date-filters">
      <Field label={uiLabel("Año del expediente")}>
        <select value={filters.year} onChange={event => onChange({ ...filters, year: event.target.value })}>
          <option value="">{uiLabel("Todos los años")}</option>
          {years.map(year => <option key={year}>{year}</option>)}
        </select>
      </Field>
      <Field label={uiLabel("Fecha para el período")}>
        <select value={filters.byElaboration ? "elaboracion" : "apertura"}
          onChange={event => onChange({ ...filters, byElaboration: event.target.value === "elaboracion" })}>
          <option value="apertura">{uiLabel("Apertura del expediente")}</option>
          <option value="elaboracion">{uiLabel("Elaboración del inventario")}</option>
        </select>
      </Field>
      <Field label={uiLabel("Desde")}>
        <input type="date" value={filters.from} max={filters.to || undefined}
          onChange={event => onChange({ ...filters, from: event.target.value })} />
      </Field>
      <Field label={uiLabel("Hasta")}>
        <input type="date" value={filters.to} min={filters.from || undefined}
          onChange={event => onChange({ ...filters, to: event.target.value })} />
      </Field>
      {withNumber && <Field label={uiLabel("Número de expediente")}>
        <input value={filters.number} onChange={event => onChange({ ...filters, number: event.target.value })} />
      </Field>}
      <Button className="button--secondary" onClick={() => onChange(emptyFilters)}>{uiLabel("Limpiar filtros")}</Button>
    </div>
  );
}

function InventoryList({
  initialSearch = "",
  supervisionTitle,
  onToggleSupervision,
  supervisorLabel,
  canCreate,
  canDelete,
  canEdit,
  onCreate,
  onEdit,
  onDelete,
  onOpen,
  onTrash,
  protectedRecordIds,
  records,
}: {
  initialSearch?: string;
  supervisionTitle?: string;
  supervisorLabel?: string;
  onToggleSupervision: () => void;
  canCreate: boolean;
  canDelete: boolean;
  canEdit: boolean;
  onCreate: () => void;
  onEdit: (inventoryId: string) => void;
  onDelete: (inventoryId: string) => void;
  onOpen: (inventoryId: string, filters: RecordFilters, search: string) => void;
  onTrash: () => void;
  protectedRecordIds: Set<string>;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [areaFilter, setAreaFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const ownerOf = (record: ArchivalRecord) => record.inventoryCreatedBy ?? record.createdBy;
  const owners = new Map(records.map(record => [
    ownerOf(record), record.inventoryCreatorName || ownerOf(record),
  ]));
  const [search, setSearch] = useState(initialSearch);
  const [cadidoYear, setCadidoYear] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [seriesFilter, setSeriesFilter] = useState("");
  const catalogRecords = records.filter(record => !cadidoYear || record.cadidoYear === cadidoYear);
  const sectionOptions = [...new Set(catalogRecords.map(record => record.cadidoSectionId).filter(Boolean))]
    .sort((a, b) => sectionName(a).localeCompare(sectionName(b), "es"));
  const seriesOf = (record: ArchivalRecord) => record.cadidoSeriesId || record.cadidoCode;
  const seriesOptions = new Map(
    catalogRecords.filter(record => (!sectionFilter || record.cadidoSectionId === sectionFilter) && seriesOf(record))
      .map(record => [seriesOf(record), [record.cadidoCode, record.cadidoSeriesName || seriesName(record.cadidoSeriesId)].filter(Boolean).join(" · ")]),
  );
  const [quickView, setQuickView] = useState<
    "Recientes activos" | "Todos los activos"
  >(supervisionTitle || initialSearch ? "Todos los activos" : "Recientes activos");
  const [filters, setFilters] = useState<RecordFilters>(emptyFilters);
  const [moreFiltersOpen, setMoreFiltersOpen] = useState(false);
  const dateFiltersActive = Boolean(filters.year || filters.from || filters.to);
  const [expanded, setExpanded] = useState<string[]>([]);
  const query = search.trim().toLowerCase();
  const filtering = Boolean(query || areaFilter || ownerFilter || cadidoYear || sectionFilter ||
    seriesFilter || Boolean(filters.year || filters.from || filters.to || filters.number));
  const inventories = useMemo(() => groupInventories(records), [records]);
  type Inventory = (typeof inventories)[number];
  type Section = { header: ArchivalRecord; series: Map<string, Inventory[]>; updatedAt: string };
  const groups = new Map<string, Section>();
  for (const inventory of inventories) {
    const { header, records: rows } = inventory;
    if ((areaFilter && header.areaId !== areaFilter) || (ownerFilter && ownerOf(header) !== ownerFilter) ||
        (cadidoYear && header.cadidoYear !== cadidoYear) ||
        (sectionFilter && header.cadidoSectionId !== sectionFilter) ||
        (seriesFilter && seriesOf(header) !== seriesFilter)) continue;
    const headerMatches = [header.inventoryId, (header.areaName || areaName(header.areaId)), seriesLabel(header), header.cadidoCode,
      header.cadidoSectionName || sectionName(header.cadidoSectionId)]
      .some(value => value.toLowerCase().includes(query));
    const matches = rows.filter(record => matchesFilters(record, filters) &&
      (headerMatches || [record.recordNumber, record.title, record.boxNumber, record.archiveClassificationCode || ""]
        .some(value => value.toLowerCase().includes(query))));
    if (!matches.length) continue;
    const key = JSON.stringify([header.cadidoSectionId, header.areaId]);
    const section = groups.get(key) ?? { header, series: new Map(), updatedAt: "" };
    const series = section.series.get(seriesOf(header)) ?? [];
    series.push({ ...inventory, records: matches });
    section.series.set(seriesOf(header), series);
    if (updateDate(header) > section.updatedAt) section.updatedAt = updateDate(header);
    groups.set(key, section);
  }
  const sections = [...groups].sort((a, b) => b[1].updatedAt.localeCompare(a[1].updatedAt));
  const listed = quickView === "Recientes activos" && !filtering ? sections.slice(0, 5) : sections;
  const groupedById = new Map(inventories.map(inventory => [inventory.id, inventory.records]));
  const openInventory = ({ id, header }: Inventory) => {
    const headerMatches = [header.inventoryId, header.areaName || areaName(header.areaId), seriesLabel(header), header.cadidoCode,
      header.cadidoSectionName || sectionName(header.cadidoSectionId)]
      .some(value => value.toLowerCase().includes(query));
    onOpen(id, filters, headerMatches ? "" : search);
  };
  const inventoryActions = (inventory: Inventory) => {
    const editable = groupedById.get(inventory.id)?.every(record =>
      record.stage === "Archivo de trámite" && record.areaActive !== false && !record.transferReference && !protectedRecordIds.has(record.id));
    return [
      { label: "Abrir", icon: <Eye size={16}/>, onSelect: () => openInventory(inventory) },
      ...(canEdit && editable ? [{ label: "Editar / agregar", icon: <Pencil size={16}/>, onSelect: () => onEdit(inventory.id) }] : []),
      ...(canDelete && editable ? [{ label: "Eliminar", icon: <Trash2 size={16}/>, danger: true, onSelect: () => onDelete(inventory.id) }] : []),
    ];
  };
  return (
    <>
      <div className="records-page-heading">
        <div>
          <h2>{supervisionTitle || "Mis archivos de Trámite"}</h2>
          <p>{supervisionTitle ? "Consulta los archivos activos registrados por otros usuarios." : "Consulta y registra tus inventarios documentales."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        {supervisorLabel && <Button className="button--secondary tramite-supervision-toggle" onClick={onToggleSupervision}><Eye size={16} /> {supervisionTitle ? "Volver a mis archivos" : supervisorLabel}</Button>}
        {canCreate && (
          <Button className="button--primary" onClick={onCreate}>
            <Plus size={17} />{uiLabel("Registrar inventario")}</Button>
        )}
        </div>
      </div>
      <section className="surface records-table-card tramite-list-card">
        <div className="records-filter-head">
          <div>
            <h3>{uiLabel("Listado de inventarios")}</h3>
            <p>{groups.size}{" "}{uiLabel("secciones con expedientes")}</p>
          </div>
          <div className="tramite-list-tools">
            {canDelete && <RowActionsMenu label={uiLabel("Acciones de archivo de trámite")} actions={[
              {label:"Papelera de reciclaje",icon:<Trash2 size={16}/>,onSelect:onTrash},
            ]}/>}
            <span className="demo-label">{uiLabel("Archivos activos")}</span>
          </div>
        </div>
        <div className="records-filters inventory-list-filters">
          <label className="search-box records-search">
            <Search size={17} />
            <input
              onChange={(event) => {
                setSearch(event.target.value);
              }}
              placeholder={uiLabel("Buscar expediente, asunto, caja o CADIDO...")}
              value={search}
            />
          </label>
          {supervisionTitle && <>
            <label className="filter-select"><select aria-label={uiLabel("Filtrar por área")} value={areaFilter} onChange={event => { setAreaFilter(event.target.value); setOwnerFilter(""); }}>
              <option value="">{uiLabel("Todas las áreas")}</option>
              {[...new Set(records.map(record => record.areaId))].map(id => <option key={id} value={id}>{areaName(id)}</option>)}
            </select></label>
            <label className="filter-select"><select aria-label={uiLabel("Filtrar por usuario")} value={ownerFilter} onChange={event => setOwnerFilter(event.target.value)}>
              <option value="">{uiLabel("Todos los usuarios")}</option>
              {[...owners].filter(([id]) => !areaFilter || records.some(record => record.areaId === areaFilter && ownerOf(record) === id))
                .sort((a, b) => a[1].localeCompare(b[1], "es")).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select></label>
          </>}
          {!supervisionTitle && (
          <label className="filter-select">
            <select
              aria-label={uiLabel("Vista rápida")}
              value={quickView}
              onChange={(event) => {
                setQuickView(event.target.value as typeof quickView);
              }}
            >
              <option value="Recientes activos">{uiLabel("Recientes activos")}</option>
              <option value="Todos los activos">{uiLabel("Todos los activos")}</option>
            </select>
          </label>
          )}
          <label className="filter-select"><select aria-label={uiLabel("Filtrar edición CADIDO")} value={cadidoYear} onChange={event => { setCadidoYear(event.target.value); setSectionFilter(""); setSeriesFilter(""); }}>
            <option value="">{uiLabel("Todas las ediciones")}</option>
            {[...new Set(records.map(r=>r.cadidoYear||"Sin versión"))].sort().map(v=><option key={v} value={v==="Sin versión"?"":v}>{v}</option>)}
          </select></label>
          <label className="filter-select"><select aria-label={uiLabel("Filtrar por sección CADIDO")} value={sectionFilter}
            onChange={event => { setSectionFilter(event.target.value); setSeriesFilter(""); }}>
            <option value="">{uiLabel("Todas las secciones")}</option>
            {sectionOptions.map(id => <option key={id} value={id}>{sectionName(id)}</option>)}
          </select></label>
          <label className="filter-select"><select aria-label={uiLabel("Filtrar por serie CADIDO")} value={seriesFilter}
            onChange={event => setSeriesFilter(event.target.value)}>
            <option value="">{uiLabel("Todas las series")}</option>
            {[...seriesOptions].sort(([, a], [, b]) => a.localeCompare(b, "es", { numeric: true }))
              .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <div className="tramite-filter-actions">
            <Button className="button--primary" onClick={() => { if (search.trim() && quickView === "Recientes activos") setQuickView("Todos los activos"); }}>
              <Search size={14} />{" "}{uiLabel("Buscar")}</Button>
            <button type="button" className="button button--secondary" aria-expanded={moreFiltersOpen}
              aria-controls="tramite-additional-filters" onClick={() => setMoreFiltersOpen(open => !open)}>
              <SlidersHorizontal size={14} />
              {uiLabel(moreFiltersOpen ? "Ocultar filtros" : "Más filtros")}
              {dateFiltersActive && <span className="tramite-filter-dot" aria-label={uiLabel("Hay filtros aplicados")} />}
            </button>
          </div>
        </div>
        <div id="tramite-additional-filters" hidden={!moreFiltersOpen}>
          {moreFiltersOpen && <ExpeditionFilters records={records} filters={filters} onChange={setFilters} />}
        </div>
        <div className="table-scroll">
          <table className="data-table records-table tramite-inventory-list">
            <thead><tr>
              <th className="tramite-section-column">{uiLabel("Sección")}</th><th>{uiLabel("Área generadora")}</th><th>{uiLabel("Última actualización")}</th><th>{uiLabel("Estado")}</th><th>{uiLabel("Acciones")}</th>
            </tr></thead>
            <tbody>
              {listed.map(([key, { header, series, updatedAt }]) => {
                const open = expanded.includes(key);
                const toggle = () => setExpanded(current => open ? current.filter(item => item !== key) : [...current, key]);
                const label = header.cadidoSectionName || sectionName(header.cadidoSectionId);
                return (
                  <Fragment key={key}>
                    <tr>
                      <td><button type="button" className="record-number-link tramite-section-link" title={label} onClick={toggle} aria-expanded={open}><ChevronDown size={15} aria-hidden="true" />{label}</button></td>
                      <td>{(header.areaName || areaName(header.areaId))}</td>
                      <td>{formatInventoryTimestamp(updatedAt)}</td>
                      <td><Badge>{uiLabel("En trámite")}</Badge></td>
                      <td><Button className="button--secondary" onClick={toggle}>{open ? "Ocultar series" : "Ver series"}</Button></td>
                    </tr>
                    {open && <tr><td colSpan={5} className="tramite-series-panel">
                      <table className="data-table tramite-series-table">
                        <thead><tr>
                          <th>{uiLabel("Serie")}</th><th>{uiLabel("Último expediente agregado")}</th><th>{uiLabel("Última actualización")}</th>
                          <th title={uiLabel("Fecha de apertura del expediente más antiguo que sigue en Trámite")}>{uiLabel("Fecha de elaboración")}</th>
                          <th>{uiLabel("Expedientes")}</th><th>{uiLabel("Acciones")}</th>
                        </tr></thead>
                        <tbody>{[...series].map(([key, files]) => {
                          const rows = files.flatMap(file => file.records);
                          const latest = rows.reduce((a, b) => Number(b.id.slice(4)) > Number(a.id.slice(4)) ? b : a);
                          const oldest = rows.map(recordDate).filter(Boolean).sort()[0];
                          const updated = files.map(file => updateDate(file.header)).sort().at(-1) || "";
                          const first = files[0];
                          const openSeries = () => openInventory(files.find(file => file.id === latest.inventoryId) ?? first);
                          return <tr key={key} className="tramite-series-row" onClick={event => {
                            if (event.target instanceof Element && event.currentTarget.contains(event.target) &&
                                !event.target.closest("button, a, summary, [role='menu']")) openSeries();
                          }}>
                            <td><button type="button" className="record-number-link tramite-series-link"
                              onClick={openSeries}>{seriesLabel(first.header)}</button></td>
                            <td>{latest.title}</td>
                            <td>{formatInventoryTimestamp(updated)}</td>
                            <td>{oldest ? formatDate(oldest) : "—"}</td>
                            <td>{rows.length}</td>
                            <td>{files.length === 1
                              ? <RowActionsMenu label={uiLabel("Acciones de la serie")} actions={inventoryActions(first)} />
                              : <details><summary>{files.length}{" "}{uiLabel("inventarios")}</summary>
                                {files.map(file => <div className="tramite-series-file" key={file.id}>
                                  <span>{file.header.inventoryCreatorName || file.header.responsible} · {formatDate(file.header.inventoryDate)}</span>
                                  <RowActionsMenu label={uiLabel("Acciones del inventario")} actions={inventoryActions(file)} />
                                </div>)}</details>}</td>
                          </tr>;
                        })}</tbody>
                      </table>
                    </td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!listed.length && (
            <div className="empty-state">
              <Files size={30} />
              <strong>{uiLabel("No encontramos inventarios")}</strong>
              <p>{uiLabel("Prueba con otro término de búsqueda.")}</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

function HeaderStep({
  errors,
  form,
  locked,
  update,
}: {
  errors: Errors;
  form: ArchivalRecord;
  locked: boolean;
  update: <K extends keyof ArchivalRecord>(field: K, value: ArchivalRecord[K]) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const areaSeries = cadidoSeries.filter(series => series.enabledAreaIds.includes(form.areaId));
  const years = [...new Set(areaSeries.map(series=>series.year).filter((year):year is string=>Boolean(year)))].sort((a,b)=>Number(b)-Number(a));
  const selectedYear = years[0] || "";
  const enabledSeries = areaSeries.filter(series=>!selectedYear||series.year===selectedYear);
  const sectionIds = new Set(enabledSeries.map((series) => series.sectionId));
  return (
    <>
      <StepHeading
        description={uiLabel("Este encabezado se registra una sola vez y se aplica a todas las filas.")}
        icon={<Files size={21} />}
        title={uiLabel("Datos generales del inventario")}
      />
      {locked && (
        <div className="concept-warning">
          <ShieldCheck size={17} />
          <span>
            <strong>{uiLabel("Encabezado protegido.")}</strong>{" "}{uiLabel("Existen expedientes asociados a una transferencia; puedes consultar la información, pero no alterar sus datos históricos.")}</span>
        </div>
      )}
        <div className="surface" style={{padding:16,marginBottom:18}}>
          <div className="section-heading"><div>
            <span className="section-kicker">{uiLabel("Datos automáticos del área")}</span>
            <h3>{areaName(form.areaId)}</h3>
            <p>{uiLabel("Los siguientes datos se obtienen del catálogo institucional y no requieren captura.")}</p>
          </div></div>
          <div className="transfer-summary-grid" style={{marginTop:12}}>
            <div><span>{uiLabel("Fecha de elaboración")}</span><strong>{formatDate(form.inventoryDate)}</strong></div>
            <div><span>{uiLabel("Unidad administrativa")}</span><strong>{form.administrativeUnit}</strong></div>
            <div><span>{uiLabel("Responsable")}</span><strong>{form.responsible && form.responsible!=="Sin asignar" ? form.responsible : "Pendiente: asignar encargado en Administración"}</strong></div>
            <div><span>{uiLabel("Cargo")}</span><strong>{form.responsiblePosition}</strong></div>
            <div><span>{uiLabel("Fondo")}</span><strong>{form.fund}</strong></div>
            <div><span>{uiLabel("Domicilio de resguardo")}</span><strong>{form.archiveAddress || "Sin registro"}</strong></div>
            <div><span>{uiLabel("Hoja inicial del inventario")}</span><strong>{form.initialSheetNumber}</strong></div>
            <div><span>{uiLabel("Edición vigente del CADIDO (Catálogo de Disposición Documental)")}</span><strong>{selectedYear || "Sin CADIDO autorizado"}</strong></div>
          </div>
          {!years.length && <p role="alert" className="field-error">{uiLabel("El administrador debe asignar códigos de una edición CADIDO a esta área.")}</p>}
          {(!form.responsible || form.responsible==="Sin asignar") && <p role="alert" className="field-error">{uiLabel("El administrador debe asignar un encargado de área antes de continuar.")}</p>}
        </div>
      <fieldset className="record-form-grid" disabled={locked}>
        <Field error={errors.cadidoSectionId} label={uiLabel("Sección documental")} required>
          <select
            onChange={(event) => {
              update("cadidoSectionId", event.target.value);
              update("cadidoSeriesId", "");
              update("cadidoCode", "");
            }}
            value={form.cadidoSectionId}
          >
            <option value="">{uiLabel("Selecciona una sección")}</option>
            {cadidoSections
              .filter((section) => sectionIds.has(section.id))
              .map((section) => (
                <option key={section.id} value={section.id}>
                  {section.name}
                </option>
              ))}
          </select>
        </Field>
        <Field error={errors.cadidoSeriesId} label={uiLabel("Serie documental")} required>
          <select
            disabled={!form.cadidoSectionId || locked}
            onChange={(event) => {
              const series = cadidoSeries.find((item) => item.id === event.target.value);
              update("cadidoSeriesId", event.target.value);
              update("cadidoCode", series?.code ?? "");
              update("cadidoYear",series?.year ?? selectedYear);
            }}
            value={form.cadidoSeriesId}
          >
            <option value="">{uiLabel("Selecciona una serie compatible")}</option>
            {enabledSeries
              .filter((series) => series.sectionId === form.cadidoSectionId)
              .map((series) => (
                <option key={series.id} value={series.id}>
                  {series.name}
                </option>
              ))}
          </select>
        </Field>
      </fieldset>
    </>
  );
}

function orderByArchiveYear(records: ArchivalRecord[]) {
  const yearOf = (record: ArchivalRecord) => {
    const year = record.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1] || record.recordYear;
    return year && /^\d{4}$/.test(year) ? Number(year) : Infinity;
  };
  return [...records].sort((a, b) => {
    const aYear = yearOf(a), bYear = yearOf(b);
    return aYear === bYear ? Number(a.consecutive) - Number(b.consecutive) : aYear - bYear;
  });
}

const sheetColumns = [
  ["Acciones", 36], ["Consec.", 56, "Consecutivo del renglón"], ["Caja", 49, "Número de caja"],
  ["Año de la clave *", 60], ["Núm. exp. *", 81, "Número de expediente"], ["Clave archivística", 245],
  ["Asunto o descripción *", 200], ["Apertura *", 105], ["Cierre", 105], ["Legajos *", 60], ["Folios *", 60],
  ["Soporte documental *", 105], ["Valor documental *", 126], ["Vigencia en Trámite *", 70],
  ["Vigencia en Concentración *", 88], ["Vigencia total", 105], ["Condiciones de acceso", 145],
  ["Tradición documental", 145], ["Observaciones", 140],
] as const;

type ResizeColumn = (index: number, width: number, persist?: boolean) => void;

function ColumnResize({ label, index, width, resize }: {
  label: string; index: number; width: number; resize: ResizeColumn;
}) {
  return (
    <button type="button" className="tramite-column-resize" aria-label={`Ajustar ancho de ${label}`}
      onPointerDown={event => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        event.currentTarget.dataset.start = String(event.clientX);
        event.currentTarget.dataset.width = String(width);
      }}
      onPointerMove={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(index, Number(event.currentTarget.dataset.width) + event.clientX - Number(event.currentTarget.dataset.start));
        }
      }}
      onPointerUp={event => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(index, Number(event.currentTarget.dataset.width) + event.clientX - Number(event.currentTarget.dataset.start), true);
        }
      }}
      onKeyDown={event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        resize(index, width + (event.key === "ArrowLeft" ? -10 : 10), true);
      }} />
  );
}

function SpreadsheetHeader({ widths, resize }: { widths: number[]; resize: ResizeColumn }) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="tramite-sheet__header">
      {sheetColumns.map(([label, , fullLabel], index) => <span key={label} title={uiLabel(fullLabel || label)}>
        {index === 0 ? <span className="sr-only">{uiLabel(label)}</span>
          : label === "Condiciones de acceso" || label === "Tradición documental" ? `${uiLabel(label)} *` : uiLabel(label)}
        {index > 0 && <ColumnResize label={fullLabel || label} index={index} width={widths[index]} resize={resize} />}
      </span>)}
    </div>
  );
}

function valuationFor(record: ArchivalRecord) {
  return cadidoSeries.find(item => item.id === record.cadidoSeriesId) ?? record.catalogValuation;
}

function withCatalogValidity(record: ArchivalRecord): ArchivalRecord {
  const series = valuationFor(record);
  const currentValidity = series?.tramiteYears == null ? record.currentValidity : String(series.tramiteYears);
  const concentrationValidity = series?.concentrationYears == null ? record.concentrationValidity : String(series.concentrationYears);
  return {
    ...record,
    documentaryValues: series?.documentaryValues ?? record.documentaryValues,
    currentValidity,
    concentrationValidity,
    totalValidity: currentValidity !== "" && concentrationValidity !== ""
      ? String(Number(currentValidity) + Number(concentrationValidity)) : "",
  };
}

const fullReference = (record: ArchivalRecord) => record.recordNumber.trim();

function documentSubject(record: ArchivalRecord) {
  if (!record.description || record.description === record.title) return record.title;
  return record.title + (record.title.length === 350 ? "" : "\n") + record.description;
}

function changedSpreadsheetFields(record: ArchivalRecord, saved?: ArchivalRecord): Set<string> {
  const changed = new Set<string>();
  if (!saved || record.stage === "Archivo de concentración" || record.transferReference) return changed;
  const current = withCatalogValidity(record), previous = withCatalogValidity(saved);
  for (const key of ["boxNumber","recordYear","recordNumber","openDate","closeDate","filesCount","foliosCount","supportType","currentValidity","concentrationValidity","observations"] as const) {
    if (String(current[key] ?? "") !== String(previous[key] ?? "")) changed.add(key);
  }
  if (documentSubject(record) !== documentSubject(saved)) changed.add("subject");
  if (JSON.stringify([...current.documentaryValues].sort()) !== JSON.stringify([...previous.documentaryValues].sort())) changed.add("documentaryValues");
  for (const key of ["access","tradition"] as const) if ((record.concentrationData?.[key] || "") !== (saved.concentrationData?.[key] || "")) changed.add(key);
  return changed;
}

function SpreadsheetRow({ active, errors, update, remove, predictedCode, previewError, dirty }: {
  dirty: Set<string>;
  predictedCode?: string;
  previewError: boolean;
  active: ArchivalRecord;
  errors: Errors;
  update: <K extends keyof ArchivalRecord>(field: K, value: ArchivalRecord[K]) => void;
  remove?: () => void;
}) {
  const uiLabel = useLocalizedLabels();
  const concentrationData = active.concentrationData ?? { access: "", tradition: "", m: "", n: "", p: "" };
  const selectedSeries = valuationFor(active);
  const fixedValues = selectedSeries?.documentaryValues;
  const values = fixedValues
    ? [["Administrativo", "A"], ["Legal", "L"], ["Fiscal/Contable", "F/C"]].filter(([value]) => fixedValues.includes(value))
    : [["Administrativo", "A"], ["Legal", "L"], ["Fiscal", "F"], ["Contable", "C"]];
  const protectedRow = active.stage === "Archivo de concentración" || Boolean(active.transferReference);
  const locked = protectedRow;
  const previousYear = active.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1];
  const displayedCode = active.archiveClassificationCode && active.recordYear === previousYear
    ? active.archiveClassificationCode
    : !/^\d{4}$/.test(active.recordYear || "") || Number(active.recordYear) < 1900 || Number(active.recordYear) > 2100
      ? "Selecciona un año válido"
      : predictedCode ?? (previewError ? "No se pudo calcular la clave" : "Calculando clave…");
  const catalogValidity = withCatalogValidity(active);
  const total = catalogValidity.currentValidity !== "" && catalogValidity.concentrationValidity !== ""
    ? String(Number(catalogValidity.currentValidity) + Number(catalogValidity.concentrationValidity)) : "";
  return (
    <div className="tramite-sheet__row" id={active.id} role="group" aria-label={`Expediente ${active.consecutive}`}>
      <div className="tramite-row-action">
        {remove && !locked && <button type="button" className="tramite-delete-row"
          title={uiLabel("Eliminar fila")} aria-label={uiLabel("Eliminar fila")} onClick={remove}><Trash2 size={16} /></button>}
      </div>
      <fieldset disabled={protectedRow}>
        <div className="form-field tramite-cell--short"><span>{uiLabel("Consecutivo del renglón")}</span><strong>{active.consecutive}</strong></div>
        <Field className="tramite-cell--short" dirty={dirty.has("boxNumber")} label={uiLabel("Número de caja")}>
          <input inputMode="numeric" maxLength={6} placeholder={uiLabel("Ej. 12")}
            onChange={(event) => {
              update("boxNumber", event.target.value);
              if (!active.locationBox) update("locationBox", event.target.value);
            }}
            value={active.boxNumber}
          />
        </Field>
        <Field className="tramite-cell--short" error={errors.recordYear} dirty={dirty.has("recordYear")} label={uiLabel("Año del código archivístico")} required>
          <input type="number" min="1900" max="2100"
            value={active.recordYear ?? ""}
            onBlur={() => { if (!active.recordYear) update("recordYear", localDate().slice(0, 4)); }}
            onChange={event=>{
              const year=event.target.value;
              update("recordYear",year);
            }} />
        </Field>
        <Field error={errors.recordNumber} dirty={dirty.has("recordNumber")} label={uiLabel("Número de expediente")} required>
          <input maxLength={110} value={active.recordNumber}
            onChange={(event) => update("recordNumber", event.target.value)} />
        </Field>
        <Field className="record-field--wide" label={uiLabel("Código de clasificación archivística")}>
          <div className="read-only-code"><ShieldCheck size={12}/><strong title={displayedCode}>
            {displayedCode}
          </strong></div>
        </Field>

        <Field className="record-field--wide" error={errors.title} dirty={dirty.has("subject")} label={uiLabel("Asunto o descripción")} required>
          <textarea rows={1} maxLength={Math.max(350, documentSubject(active).length)}
            value={documentSubject(active)}
            onChange={(event) => {
              const value = event.target.value;
              update("title", value.slice(0, 350));
              update("description", value.slice(350));
            }} />
        </Field>
      </fieldset>
      <fieldset disabled={locked}>
        
        <Field error={errors.openDate} dirty={dirty.has("openDate")} label={uiLabel("Inicio / Apertura")} required>
          <input
            min={minimumTramiteDate}
            max={localDate()}
            required
            onChange={(event) => update("openDate", event.target.value)}
            type="date"
            value={active.openDate}
          />
        </Field>
        <Field
          error={errors.closeDate}
          dirty={dirty.has("closeDate")} label={uiLabel("Fecha de cierre")}
          
        >
          <input
            min={isTramiteCivilDate(active.openDate) ? active.openDate : minimumTramiteDate}
            max={localDate()}
            onChange={(event) => update("closeDate", event.target.value)}
            type="date"
            value={active.closeDate}
          />
        </Field>
        <Field className="tramite-cell--short" error={errors.filesCount} dirty={dirty.has("filesCount")} label={uiLabel("Número de legajos")} required>
          <input
            min="1"
            onChange={(event) => update("filesCount", event.target.value)}
            type="number"
            value={active.filesCount}
          />
        </Field>
        <Field className="tramite-cell--short" error={errors.foliosCount} dirty={dirty.has("foliosCount")} label={uiLabel("Número de folios")} required>
          <input
            min="1"
            onChange={(event) => update("foliosCount", event.target.value)}
            type="number"
            value={active.foliosCount}
          />
        </Field>
        <Field dirty={dirty.has("supportType")} label={uiLabel("Soporte documental")} required>
          <select
            onChange={(event) => update("supportType", event.target.value)}
            value={active.supportType}
          >
            <option value="Físico">{uiLabel("Físico")}</option>
            <option value="Electrónico">{uiLabel("Electrónico")}</option>
            <option value="Mixto">{uiLabel("Mixto")}</option>
          </select>
        </Field>
        <div className={`form-field tramite-cell--values ${dirty.has("documentaryValues") ? "tramite-field-dirty" : ""}`} title={dirty.has("documentaryValues") ? uiLabel("Sin guardar") : undefined}>
          <span>{uiLabel("Valor documental")}{dirty.has("documentaryValues") && <small className="tramite-dirty-sr"> — {uiLabel("Sin guardar")}</small>}<b>*</b>
          </span>
          <div className="document-values">
            {values.map(([value, code]) => (
              <button
                className={catalogValidity.documentaryValues.includes(value) ? "is-selected" : ""}
                key={value}
                disabled={Boolean(fixedValues)}
                title={value} aria-label={value} aria-pressed={catalogValidity.documentaryValues.includes(value)}
                onClick={() =>
                  update(
                    "documentaryValues",
                    catalogValidity.documentaryValues.includes(value)
                      ? active.documentaryValues.filter((item) => item !== value)
                      : [...active.documentaryValues, value],
                  )
                }
                type="button"
              >
                {catalogValidity.documentaryValues.includes(value) && <Check size={13} />}
                {code}
              </button>
            ))}
          </div>
          {errors.documentaryValues && (
            <small className="field-error">{errors.documentaryValues}</small>
          )}
        </div>
        <Field className="tramite-cell--short" error={errors.currentValidity} dirty={dirty.has("currentValidity")} label={uiLabel("Años en archivo de trámite")} required>
          {selectedSeries?.tramiteYears != null ? (
            <strong className="tramite-sheet__validity">{catalogValidity.currentValidity} {catalogValidity.currentValidity === "1" ? "año" : uiLabel("años")}</strong>
          ) : (
            <input
              min="0"
              onChange={(event) => {
                update("currentValidity", event.target.value);
                const concentration = Number(active.concentrationValidity || 0);
                update(
                  "totalValidity",
                  event.target.value === "" ? "" : String(Number(event.target.value) + concentration),
                );
              }}
              type="number"
              value={catalogValidity.currentValidity}
            />
          )}
        </Field>
        <Field
          className="tramite-cell--short"
          error={errors.concentrationValidity}
          dirty={dirty.has("concentrationValidity")} label={uiLabel("Años en archivo de concentración")}
          required
        >
          {selectedSeries?.concentrationYears != null ? (
            <strong className="tramite-sheet__validity">{catalogValidity.concentrationValidity} {catalogValidity.concentrationValidity === "1" ? "año" : uiLabel("años")}</strong>
          ) : (
            <input
              min="0"
              onChange={(event) => {
                update("concentrationValidity", event.target.value);
                const current = Number(active.currentValidity || 0);
                update(
                  "totalValidity",
                  event.target.value === "" ? "" : String(current + Number(event.target.value)),
                );
              }}
              type="number"
              value={catalogValidity.concentrationValidity}
            />
          )}
        </Field>
        <div className="form-field"><span>{uiLabel("Vigencia documental total (calculada)")}</span><strong className="tramite-sheet__validity">{total || active.totalValidity || uiLabel("Pendiente")}{" "}{uiLabel("años")}</strong></div>
        <Field dirty={dirty.has("access")} label={uiLabel("Condiciones de acceso")} required error={errors.concentrationData && !concentrationData.access ? "Selecciona una condición de acceso." : undefined}>
          <select value={concentrationData.access}
            onChange={(event) => update("concentrationData", { ...concentrationData, access: event.target.value })}>
            <option value="">{uiLabel("Pendiente")}</option>
            <option value="P">{uiLabel("P · Pública")}</option>
            <option value="C">{uiLabel("C · Confidencial")}</option>
            <option value="R">{uiLabel("R · Reservada")}</option>
          </select>
        </Field>
        <Field dirty={dirty.has("tradition")} label={uiLabel("Tradición documental")} required error={errors.concentrationData && !concentrationData.tradition ? "Selecciona una tradición documental." : undefined}>
          <select value={concentrationData.tradition}
            onChange={(event) => update("concentrationData", { ...concentrationData, tradition: event.target.value })}>
            <option value="">{uiLabel("Pendiente")}</option>
            <option value="ORIGINAL">{uiLabel("Original")}</option>
            <option value="COPIA">{uiLabel("Copia")}</option>
            <option value="AMBAS">{uiLabel("Original y copia")}</option>
          </select>
        </Field>
        <Field className="record-field--wide" dirty={dirty.has("observations")} label={uiLabel("Observaciones del expediente")}>
          <textarea
            onChange={(event) => update("observations", event.target.value)}
            rows={1}
            value={active.observations}
          />
        </Field>
      </fieldset>
    </div>
  );
}

const editorSelectFilters = [
  ["closure", "Estado de cierre", [["open", "Abiertos"], ["closed", "Cerrados"]]],
  ["support", "Soporte documental", [["Físico", "Físico"], ["Electrónico", "Electrónico"], ["Mixto", "Mixto"]]],
  ["value", "Valor documental", ["Administrativo", "Legal", "Fiscal", "Contable", "Fiscal/Contable"].map(value => [value, value])],
  ["access", "Condiciones de acceso", [["P", "Pública"], ["C", "Confidencial"], ["R", "Reservada"], ["pending", "Pendiente"]]],
  ["tradition", "Tradición documental", [["ORIGINAL", "Original"], ["COPIA", "Copia"], ["AMBAS", "Original y copia"], ["pending", "Pendiente"]]],
] as const;
const editorTextFilters = [
  ["search", "Buscar expediente", "search"], ["year", "Año de la clave", "number"],
  ["consecutive", "Consecutivo", "number"], ["box", "Caja", "text"], ["number", "Número de expediente", "text"],
  ["code", "Clave archivística", "text"], ["subject", "Asunto o descripción", "text"],
  ["openFrom", "Apertura desde", "date"], ["openTo", "Apertura hasta", "date"],
  ["closeFrom", "Cierre desde", "date"], ["closeTo", "Cierre hasta", "date"],
  ["files", "Legajos", "number"], ["folios", "Folios", "number"], ["current", "Vigencia en Trámite", "number"],
  ["concentration", "Vigencia en Concentración", "number"], ["total", "Vigencia total", "number"],
  ["observations", "Observaciones", "text"],
] as const;
type EditorFilterKey = typeof editorTextFilters[number][0] | typeof editorSelectFilters[number][0];
type EditorFilters = Partial<Record<EditorFilterKey, string>>;

function matchesEditorFilters(record: ArchivalRecord, filters: EditorFilters, code: string) {
  const { currentValidity, concentrationValidity, totalValidity, documentaryValues } = withCatalogValidity(record);
  const { openDate, closeDate } = record;
  const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const contains = (value: string, filter = "") => normalize(value).includes(normalize(filter));
  const search = [record.recordNumber, record.title, record.description, code, record.foliosCount, record.filesCount, expeditionYear(record)];
  return search.some(value => contains(value, filters.search)) &&
    (!filters.year || expeditionYear(record) === filters.year) &&
    (!filters.consecutive || record.consecutive === filters.consecutive) &&
    contains(record.boxNumber, filters.box) && contains(record.recordNumber, filters.number) &&
    contains(code, filters.code) && contains(documentSubject(record), filters.subject) &&
    (!filters.closure || Boolean(closeDate) === (filters.closure === "closed")) &&
    (!filters.openFrom || Boolean(openDate && openDate >= filters.openFrom)) &&
    (!filters.openTo || Boolean(openDate && openDate <= filters.openTo)) &&
    (!filters.closeFrom || Boolean(closeDate && closeDate >= filters.closeFrom)) &&
    (!filters.closeTo || Boolean(closeDate && closeDate <= filters.closeTo)) &&
    (!filters.files || record.filesCount === filters.files) && (!filters.folios || record.foliosCount === filters.folios) &&
    (!filters.support || record.supportType === filters.support) &&
    (!filters.value || documentaryValues.includes(filters.value)) &&
    (!filters.access || (record.concentrationData?.access || "pending") === filters.access) &&
    (!filters.tradition || (record.concentrationData?.tradition || "pending") === filters.tradition) &&
    (!filters.current || currentValidity === filters.current) &&
    (!filters.concentration || concentrationValidity === filters.concentration) &&
    (!filters.total || totalValidity === filters.total) && contains(record.observations, filters.observations);
}

function useColumnWidths(userId: UserRecord["id"], columns: readonly (readonly [string, number, ...unknown[]])[], prefix = "") {
  const [columnWidths, setColumnWidths] = useState<number[]>(() => columns.map(([, width]) => width));
  const resizedColumns = useRef(new Set<number>());
  const preferenceWrites = useRef(Promise.resolve());
  const [columnError, setColumnError] = useState("");
  useEffect(() => {
    let active = true;
    tramiteApi.columnWidths().then(widths => {
      if (active) setColumnWidths(current => current.map((width, index) => {
        const saved = widths[prefix + columns[index][0]];
        return !resizedColumns.current.has(index) && Number.isInteger(saved) && saved >= 40 && saved <= 1500 ? saved : width;
      }));
    }).catch(() => { if (active) setColumnError("No se pudieron cargar los anchos guardados."); });
    return () => { active = false; };
  }, [userId, columns, prefix]);
  const resizeColumn = (index: number, value: number, persist = false) => {
    const width = Math.min(1500, Math.max(40, Math.round(value)));
    resizedColumns.current.add(index);
    setColumnWidths(current => current.map((previous, i) => i === index ? width : previous));
    if (persist) {
      preferenceWrites.current = preferenceWrites.current.then(async () => {
        try {
          await tramiteApi.saveColumnWidth(prefix + columns[index][0], width);
          setColumnError("");
        } catch {
          setColumnError("No se pudo guardar el ancho de la columna.");
        }
      });
    }
  };
  return { columnWidths, columnError, resizeColumn };
}

function InventoryForm({
  existing,
  information,
  onCancel,
  onDeleteRecords,
  onSave,
  records,
  role,
  user,
}: {
  existing: ArchivalRecord[];
  information?: TramiteInfo;
  onCancel: () => void;
  onDeleteRecords: (folio: string, ids: string[]) => Promise<ArchivalRecord[] | null>;
  onSave: (records: ArchivalRecord[]) => Promise<ArchivalRecord[]>;
  records: ArchivalRecord[];
  role: Role;
  user: UserRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const isAdmin = role === "Administrador / Coordinador";
  const canDeleteExisting = isAdmin || role === "Encargado de área" ||
    (existing.length > 0 && existing.every(record => (record.inventoryCreatedBy ?? record.createdBy) === user.id));
  const editing = existing.length > 0;
  const makeInitial = () => {
    if (editing) return existing.map(item => ({
      ...item,
      recordYear:item.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1] || item.openDate?.slice(0,4) || localDate().slice(0, 4)
    }));
    const base = emptyRecord();
    const inventoryId = `INV-TR-${String(groupInventories(records).length + 1).padStart(3, "0")}`;
    const area = areas.find((item) => item.id === user.areaId);
    const assignedYear=[...new Set(cadidoSeries.filter(x=>x.enabledAreaIds.includes(user.areaId)).map(x=>x.year).filter(Boolean))]
      .sort((a,b)=>Number(b)-Number(a))[0] || localDate().slice(0, 4);
    return [
      {
        ...base,
        id: `DRAFT-${Date.now().toString(36) + Math.random().toString(36).slice(2)}`,
        inventoryId,
        areaId: user.areaId,
        responsible: area?.manager && area.manager !== "Sin asignar" ? area.manager : "",
        responsiblePosition: `Encargado del área de ${area?.name || areaName(user.areaId)}`,
        inventoryDate: localDate(),
        initialSheetNumber:String(information?.initialSheetNumber ?? 1),
        fund:information?.fund ?? "",
        administrativeUnit:information?.administrativeUnit ?? "",
        cadidoYear:assignedYear,
        recordYear:localDate().slice(0, 4),
        recordNumber: "",
        archiveAddress:information?.archiveAddress ?? "",
        room:"",
        archiveZone: `Archivo de trámite — ${areaName(user.areaId)}`,
        supportType: "Físico",
        createdBy: user.id,
        consecutive: "1",
      },
    ];
  };
  const [drafts, setDrafts] = useState<ArchivalRecord[]>(makeInitial);
  const [savedSnapshot, setSavedSnapshot] = useState(() => new Map(drafts.filter(record => /^REG-\d+$/.test(record.id)).map(record => [record.id, record])));
  const dirtyFields = useMemo(() => new Map(drafts.map(record => [record.id, changedSpreadsheetFields(record, savedSnapshot.get(record.id))])), [drafts, savedSnapshot]);
  const dirtyCount = [...dirtyFields.values()].reduce((sum, fields) => sum + fields.size, 0);
  const editorPageSize = 30;
  const [editorPage, setEditorPage] = useState(() => Math.max(1, Math.ceil(existing.length / editorPageSize)));
  const [editorFiltersOpen, setEditorFiltersOpen] = useState(false);
  const [editorFilterDraft, setEditorFilterDraft] = useState<EditorFilters>({});
  const [editorFilters, setEditorFilters] = useState<EditorFilters>({});
  const draftNumberCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const draft of drafts) {
      const key = `${expeditionYear(draft)}|${fullReference(draft).toUpperCase()}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [drafts]);
  const [activeId, setActiveId] = useState(drafts[0].id);
  const [currentStep, setCurrentStep] = useState(editing ? 1 : 0);
  const [maxVisited, setMaxVisited] = useState(editing ? 1 : 0);
  const [errors, setErrors] = useState<Errors>({});
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const { columnWidths, resizeColumn, columnError } = useColumnWidths(user.id, sheetColumns);
  const addRowArea = useRef<HTMLDivElement>(null);
  const startAtEnd = useRef(editing);
  useEffect(() => {
    if (startAtEnd.current) addRowArea.current?.scrollIntoView({ block: "end" });
  }, []);
  const [lastSaved, setLastSaved] = useState("");
  const { confirm, dialog } = useConfirmAction();
  useEffect(() => {
    if (!actionMessage) return;
    const timer=window.setTimeout(()=>setActionMessage(""),4000);
    return ()=>window.clearTimeout(timer);
  }, [actionMessage]);
  const active = drafts.find((item) => item.id === activeId) ?? drafts[0];
  const header = drafts[0];
  const headerLocked = existing.some(
    (item) => item.stage === "Archivo de concentración" || Boolean(item.transferReference),
  );

  const seriesValidationBody = !editing && header.areaId && header.cadidoSectionId && header.cadidoSeriesId
    ? JSON.stringify({ areaId: header.areaId, cadidoSectionId: header.cadidoSectionId, cadidoSeriesId: header.cadidoSeriesId })
    : "";
  const [seriesValidation, setSeriesValidation] = useState<{ body: string; retry: number; allowed: boolean; message: string; failed?: boolean }>();
  const [seriesValidationRetry, setSeriesValidationRetry] = useState(0);
  useEffect(() => {
    if (!seriesValidationBody) return;
    const controller = new AbortController();
    tramiteApi.validateSeries(seriesValidationBody, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setSeriesValidation({ body: seriesValidationBody, retry: seriesValidationRetry, allowed: !result.duplicate, message: result.message });
      }
    }).catch(error => {
      if (!controller.signal.aborted) {
        const message = error instanceof Error ? error.message : "No fue posible validar la serie documental.";
        setSeriesValidation({ body: seriesValidationBody, retry: seriesValidationRetry, allowed: false, message, failed: true });
      }
    });
    return () => controller.abort();
  }, [seriesValidationBody, seriesValidationRetry]);
  const currentSeriesValidation = seriesValidation?.body === seriesValidationBody && seriesValidation.retry === seriesValidationRetry
    ? seriesValidation : undefined;
  const seriesBlocked = Boolean(seriesValidationBody && !currentSeriesValidation?.allowed);

  const previewRows = (editing ? drafts : orderByArchiveYear(drafts))
    .filter(record => /^\d{4}$/.test(record.recordYear || "") &&
      Number(record.recordYear) >= 1900 && Number(record.recordYear) <= 2100)
    .map(({ id, recordYear }) => ({ id, recordYear }));
  const previewBody = currentStep === 1 && header.cadidoSeriesId && previewRows.length
    ? JSON.stringify({
      header: { inventoryId: header.inventoryId, areaId: header.areaId,
        cadidoSectionId: header.cadidoSectionId, cadidoSeriesId: header.cadidoSeriesId, editing },
      rows: previewRows,
    }) : "";
  const [preview, setPreview] = useState<{ body: string; codes: Map<string, string>; error: boolean }>();
  useEffect(() => {
    if (!previewBody) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const codes = await tramiteApi.previewCodes(previewBody, controller.signal);
        const { rows } = JSON.parse(previewBody) as { rows: { id: string }[] };
        if (!controller.signal.aborted)
          setPreview({ body: previewBody, codes: new Map(rows.map(({ id }, index) => [id, codes[index] || "Clasificación histórica pendiente de revisión"])), error: false });
      } catch {
        if (!controller.signal.aborted) setPreview({ body: previewBody, codes: new Map(), error: true });
      }
    }, 100);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [previewBody]);
  const currentPreview = preview?.body === previewBody ? preview : undefined;

  const hasEditorFilters = Object.values(editorFilters).some(value => value.trim());
  const matchingDrafts = useMemo(() => hasEditorFilters ? drafts.filter(record =>
    matchesEditorFilters(record, editorFilters,
      currentPreview?.codes.get(record.id) || record.archiveClassificationCode || "")) : drafts,
  [drafts, hasEditorFilters, editorFilters, currentPreview]);
  const editorPageCount = Math.max(1, Math.ceil(matchingDrafts.length / editorPageSize));
  const visibleEditorPage = Math.min(editorPage, editorPageCount);
  const savedBoundary = drafts.findIndex(record => !/^REG-\d+$/.test(record.id));
  const boundaryId = savedBoundary > 0 && drafts.slice(savedBoundary).every(record => !/^REG-\d+$/.test(record.id)) ? drafts[savedBoundary].id : undefined;
  const clearEditorFilters = () => {
    setEditorFilterDraft({});
    setEditorFilters({});
    setEditorPage(1);
  };

  const updateAll = <K extends keyof ArchivalRecord>(field: K, value: ArchivalRecord[K], id = active.id) => {
    const commonFields: (keyof ArchivalRecord)[] = [
      "administrativeUnit",
      "areaId",
      "inventoryDate",
      "responsible",
      "responsiblePosition",
      "fund",
      "cadidoSectionId",
      "cadidoSeriesId",
      "cadidoCode",
      "cadidoYear",
      "initialSheetNumber",
    ];
    setDrafts((current) =>
      current.map((record) =>
        commonFields.includes(field)
          ? {
              ...record,
              [field]: value,
              ...(field === "areaId"
                ? { archiveZone: `Archivo de trámite — ${areaName(String(value))}` }
                : {}),
            }
          : record.id === id
            ? { ...record, [field]: value }
            : record,
      ),
    );
    if (id === active.id || currentStep === 0) setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const validateHeader = () => {
    const next: Errors = {};
    if (!header.administrativeUnit.trim())
      next.administrativeUnit = "Ingresa la unidad administrativa.";
    if (!header.areaId) next.areaId = "Selecciona el área autorizada.";
    if (!header.inventoryDate) next.inventoryDate = "Captura la fecha de elaboración.";
    if (!header.responsible.trim()) next.responsible = "Captura el responsable.";
    if (!header.responsiblePosition.trim()) next.responsiblePosition = "Captura el cargo.";
    if (!header.fund.trim()) next.fund = "Captura el fondo.";
    if (!header.cadidoSectionId) next.cadidoSectionId = "Selecciona una sección.";
    if (!header.cadidoSeriesId) next.cadidoSeriesId = "Selecciona una serie.";
    setErrors(next);
    return !Object.keys(next).length;
  };
  const rowErrors = (draft: ArchivalRecord, step: number) => {
    const record = withCatalogValidity(draft);
    const next: Errors = {};
    if (record.stage === "Archivo de concentración" || record.transferReference) return next;
    if (step === 1) {
      if (record.boxNumber && !/^\d{1,6}$/.test(record.boxNumber) &&
          existing.find(item => item.id === record.id)?.boxNumber !== record.boxNumber)
        next.boxNumber = "Captura un número de caja de máximo seis dígitos.";
      if (!/^\d{4}$/.test(record.recordYear ?? "") || Number(record.recordYear)<1900 || Number(record.recordYear)>2100)
        next.recordYear="Selecciona un año válido (1900–2100).";
      if (!record.recordNumber.trim()) next.recordNumber = "Captura el número de expediente.";
      else if ((draftNumberCounts.get(`${expeditionYear(record)}|${fullReference(record).toUpperCase()}`) ?? 0) > 1)
        next.recordNumber = "El número de expediente ya existe en este archivo para ese año.";
      if (!record.title.trim()) next.title = "Captura el asunto.";
      else if (/^(?:generalidades|varios|diversos|documentaci[oó]n)[.!?]*$/i.test(record.title.trim()))
        next.title = "Captura un asunto específico.";
    }
    if (step === 2) {
      if (!record.concentrationData?.access || !record.concentrationData?.tradition)
        next.concentrationData = "Completa las condiciones de acceso y la tradición documental.";
      Object.assign(next, tramiteDateErrors(record.openDate, record.closeDate, localDate()));
      if (!record.filesCount || Number(record.filesCount) < 1)
        next.filesCount = "Captura los legajos.";
      if (!record.foliosCount || Number(record.foliosCount) < 1)
        next.foliosCount = "Captura los folios.";
      if (!record.documentaryValues.length)
        next.documentaryValues = "Selecciona al menos un valor.";
      if (record.currentValidity === "") next.currentValidity = "Captura la vigencia.";
      if (record.concentrationValidity === "") next.concentrationValidity = "Captura la vigencia.";
    }
    return next;
  };
  const validateStep = (step: number) => {
    if (step === 0) return validateHeader();
    const invalid = drafts.find((record) => Object.keys(rowErrors(record, step)).length);
    if (!invalid) {
      setErrors({});
      return true;
    }
    if (hasEditorFilters) clearEditorFilters();
    setActiveId(invalid.id);
    setEditorPage(Math.floor(drafts.indexOf(invalid) / editorPageSize) + 1);
    const issues = rowErrors(invalid, step);
    setErrors(issues);
    requestAnimationFrame(() => {
      const row = document.getElementById(invalid.id);
      row?.querySelector<HTMLElement>(".has-error input, .has-error select, .has-error textarea, .document-values button")?.focus();
    });
    return false;
  };
  const next = () => {
    if (currentStep === 0 && seriesBlocked) return;
    if (!validateStep(currentStep)) return;
    const value = Math.min(1, currentStep + 1);
    setCurrentStep(value);
    setMaxVisited((current) => Math.max(current, value));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const addRow = () => {
    if (hasEditorFilters) clearEditorFilters();
    const nextConsecutive = drafts.reduce((max, item) => Math.max(max, Number(item.consecutive) || 0), 0) + 1;
    const row: ArchivalRecord = {
      ...emptyRecord(),
      ...Object.fromEntries(
        [
          "inventoryId",
          "administrativeUnit",
          "areaId",
          "inventoryDate",
          "responsible",
          "responsiblePosition",
          "fund",
          "cadidoSectionId",
          "cadidoSeriesId",
          "cadidoCode",
          "cadidoYear",
          "catalogValuation",
          "initialSheetNumber",
        ].map((key) => [key, header[key as keyof ArchivalRecord]]),
      ),
      id: `DRAFT-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      consecutive: String(nextConsecutive),
      recordYear:localDate().slice(0, 4),
      recordNumber: "",
      room:"Sótano",
      archiveAddress:header.archiveAddress,
      createdBy: user.id,
      supportType: "Físico",
      archiveZone: `Archivo de trámite — ${(header.areaName || areaName(header.areaId))}`,
    } as ArchivalRecord;
    setDrafts((current) => [...current, row]);
    setActiveId(row.id);
    setEditorPage(Math.ceil((drafts.length + 1) / editorPageSize));
    setErrors({});
    requestAnimationFrame(() => document.getElementById(row.id)?.scrollIntoView({ block: "nearest", inline: "start", behavior: "smooth" }));
  };
  const removeRows = async (ids: string[]) => {
    const selected = drafts.filter(item => ids.includes(item.id));
    if (!selected.length) return;
    const all = selected.length === drafts.length;
    const persisted = selected.filter(item => /^REG-\d+$/.test(item.id)).map(item => item.id);
    const confirmed = await confirm({
      title: all ? "Eliminar archivo de trámite completo" : "Eliminar expediente",
      message: !persisted.length
        ? "¿Descartar este expediente del borrador?"
        : all ? "Has seleccionado el último expediente del archivo. Se moverá también el inventario completo a la papelera por 60 días. ¿Deseas continuar?"
        : "¿Eliminar " + selected.length + " expediente(s)? Los registros guardados pasarán a la papelera durante 60 días.",
      confirmText: all && persisted.length ? "Mover inventario a papelera" : "Eliminar expediente",
      danger: true,
    });
    if (!confirmed) return;
    setActionError("");
    try {
      if (!persisted.length && all) {
        onCancel();
        return;
      }
      const saved = persisted.length && editing ? await onDeleteRecords(header.inventoryId, persisted) : [];
      if (!saved) return;
      const savedById = new Map(saved.map(record => [record.id, record]));
      if (saved[0]?.inventoryUpdatedAt) setLastSaved(saved[0].inventoryUpdatedAt);
      const removeIds = new Set(ids);
      const next = drafts.filter(item => !removeIds.has(item.id));
      if (!next.length) { onCancel(); return; }
      setDrafts(next.map((item, index) => {
        const updated = savedById.get(item.id);
        return {
          ...item,
          consecutive: updated?.consecutive ?? String(index + 1),
          archiveClassificationCode: updated?.archiveClassificationCode ?? item.archiveClassificationCode,
        };
      }));
      if (removeIds.has(activeId))setActiveId(next[0].id);
      setActionMessage("Expediente(s) eliminado(s) correctamente.");
    } catch(error) {
      setActionError(error instanceof Error?error.message:"No fue posible eliminar el expediente.");
    }
  };
  const removeRow = (id: string) => { void removeRows([id]); };
  const save = async () => {
    if (currentStep !== 1 || saving) return;
    const invalidStep = [0, 1, 2].find((step) => !validateStep(step));
    if (invalidStep !== undefined) {
      setCurrentStep(invalidStep === 0 ? 0 : 1);
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      const rows = editing ? drafts : orderByArchiveYear(drafts);
      const saved = await onSave(rows.map((draft, index) => {
        const record = withCatalogValidity(draft);
        return {
          ...record,
          consecutive: editing ? record.consecutive : String(index + 1),
          recordNumber: fullReference(record),
          archiveClassificationCode: /^REG-\d+$/.test(record.id) ? record.archiveClassificationCode || "" : "",
          room: "", shelf: "", level: "", physicalSection: "", position: "", locationBox: "", locationNotes: "",
          totalValidity: String(Number(record.currentValidity) + Number(record.concentrationValidity)),
        };
      }));
      const confirmed = saved.map(record => ({ ...record, recordYear: expeditionYear(record) }));
      setSavedSnapshot(new Map(confirmed.map(record => [record.id, record])));
      setDrafts(confirmed);
      setActiveId(saved[Math.min((visibleEditorPage - 1) * editorPageSize, saved.length - 1)].id);
      setLastSaved(saved[0].inventoryUpdatedAt || new Date().toISOString());
      setActionMessage("Inventario guardado correctamente.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "No fue posible guardar el inventario.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="record-form-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onCancel} disabled={saving}>
            <ArrowLeft size={17} />{uiLabel("Volver al listado")}</button>
          <h2>
            {editing
              ? "Editar inventario de trámite"
              : "Registrar inventario documental"}
          </h2>
        </div>
        <span className="record-mode">
          {editing ? <FilePenLine size={16} /> : <FilePlus2 size={16} />}
          {editing ? "Edición · inicia en paso 2" : "Nuevo inventario"}
        </span>
      </div>
      <div inert={saving}><Progress current={currentStep} maxVisited={currentStep === 0 && seriesBlocked ? 0 : maxVisited} onStep={step => {
        if (currentStep === 0 && step === 1) next();
        else setCurrentStep(step);
      }} /></div>
      <div className="surface record-wizard">
        <div className="record-wizard__content" inert={saving}>
          {currentStep === 0 && (
            <>
            <HeaderStep
              errors={errors}
              form={header}
              locked={headerLocked}
              update={updateAll}
            />
            {seriesValidationBody && !currentSeriesValidation &&
              <p className="field-hint" role="status">{uiLabel("Validando serie documental…")}</p>}
            {currentSeriesValidation?.message && <div className="validation-summary" role="alert">
              <AlertCircle size={17} />{uiLabel(currentSeriesValidation.message)}
              {currentSeriesValidation.failed && <Button className="button--secondary"
                onClick={() => setSeriesValidationRetry(value => value + 1)}>{uiLabel("Reintentar")}</Button>}
            </div>}
            </>
          )}
          {currentStep === 1 && (
            <>
              <StepHeading title={uiLabel("Expedientes y revisión")} icon={<FolderTree size={21} />}
                description={uiLabel("Completa un expediente por fila. Desplázate hacia la derecha para ver los campos de control documental.")} />
              <div className="tramite-editor-filter-toolbar">
                <button type="button" className="button button--secondary" aria-expanded={editorFiltersOpen}
                  aria-controls="tramite-editor-filters" onClick={() => setEditorFiltersOpen(open => !open)}>
                  <SlidersHorizontal size={16} /> {editorFiltersOpen ? "Ocultar filtros" : uiLabel("Filtros")}
                </button>
                {hasEditorFilters && <span role="status">{matchingDrafts.length}{" "}{uiLabel("de")}{" "}{drafts.length}{" "}{uiLabel("expedientes")}</span>}
              </div>
              <div id="tramite-editor-filters" hidden={!editorFiltersOpen}>
                {editorFiltersOpen && <form className="tramite-editor-filters" onSubmit={event => {
                  event.preventDefault();
                  setEditorFilters(editorFilterDraft);
                  setEditorPage(1);
                }}>
                  <div className="tramite-editor-filter-grid">
                    {editorTextFilters.map(([key, label, type]) => <Field key={key} label={label}>
                      <input type={type} value={editorFilterDraft[key] || ""}
                        onChange={event => setEditorFilterDraft(current => ({ ...current, [key]: event.target.value }))} />
                    </Field>)}
                    {editorSelectFilters.map(([key, label, options]) => <Field key={key} label={label}>
                      <select value={editorFilterDraft[key] || ""}
                        onChange={event => setEditorFilterDraft(current => ({ ...current, [key]: event.target.value }))}>
                        <option value="">{uiLabel("Todos")}</option>
                        {options.map(([value, name]) => <option key={value} value={value}>{uiLabel(name)}</option>)}
                      </select>
                    </Field>)}
                  </div>
                  <div className="tramite-editor-filter-toolbar">
                    <Button className="button--primary" type="submit"><Search size={16} />{" "}{uiLabel("Filtrar")}</Button>
                    <Button className="button--secondary" onClick={clearEditorFilters}>{uiLabel("Limpiar filtros")}</Button>
                  </div>
                </form>}
              </div>
              {!matchingDrafts.length && <p className="empty-state" role="status">{uiLabel("No hay expedientes que coincidan con los filtros.")}</p>}
              {columnError && <p role="status">{columnError}</p>}
              <div className="tramite-sheet-scroll" role="region" aria-label={uiLabel("Captura de expedientes")} tabIndex={0}>
                <div className="tramite-sheet" style={{ gridTemplateColumns: columnWidths.map(width => `${width}px`).join(" ") }}>
                  <SpreadsheetHeader widths={columnWidths} resize={resizeColumn} />
                  {matchingDrafts.slice((visibleEditorPage - 1) * editorPageSize, visibleEditorPage * editorPageSize).map(record => (
                    <Fragment key={record.id}>
                    {!hasEditorFilters && record.id === boundaryId && <div className="tramite-saved-boundary" title="Separa expedientes registrados de nuevas filas; las modificaciones a registros existentes también requieren guardar."><span>{uiLabel("Guardado hasta aquí")}</span></div>}
                    <SpreadsheetRow active={record} dirty={dirtyFields.get(record.id) ?? new Set<string>()}
                      predictedCode={currentPreview?.codes.get(record.id)} previewError={Boolean(currentPreview?.error)}
                      errors={record.id === activeId ? errors : {}}
                      update={(field, value) => updateAll(field, value, record.id)}
                      remove={!editing || canDeleteExisting ? () => removeRow(record.id) : undefined} />
                    </Fragment>
                  ))}
                </div>
              </div>
              {editorPageCount > 1 && <div className="pagination">
                <span>{matchingDrafts.length}{" "}{uiLabel("expedientes")}</span>
                <div>
                  <button type="button" aria-label={uiLabel("Página anterior")} disabled={visibleEditorPage === 1}
                    onClick={() => setEditorPage(visibleEditorPage - 1)}><ChevronLeft size={16} /></button>
                  <span>{uiLabel("Página")}{" "}{visibleEditorPage}{" "}{uiLabel("de")}{" "}{editorPageCount}</span>
                  <button type="button" aria-label={uiLabel("Página siguiente")} disabled={visibleEditorPage === editorPageCount}
                    onClick={() => setEditorPage(visibleEditorPage + 1)}><ChevronRight size={16} /></button>
                </div>
              </div>}
              <div className="tramite-sheet__actions" ref={addRowArea}>
                <Button className="button--secondary" onClick={addRow}><Plus size={17} />{uiLabel("Agregar otro expediente")}</Button>
              </div>
            </>
          )}

          {actionError && <div className="validation-summary" role="alert"><AlertCircle size={17}/>{actionError}</div>}
          {actionMessage && <div className="toast record-toast tramite-save-notice" role="status"><Check size={17}/>{actionMessage}</div>}
          {Object.keys(errors).length > 0 && (
            <div className="validation-summary" role="alert">
              <AlertCircle size={17} />{uiLabel("Revisa los campos señalados antes de continuar.")}</div>
          )}
        </div>
        {currentStep > 0 && Boolean(lastSaved || header.inventoryUpdatedAt || dirtyCount) && <div className="tramite-save-status" style={{display:"flex",justifyContent:"flex-end",alignItems:"center",flexWrap:"wrap",gap:8,padding:"0 24px 8px"}}>
      {(lastSaved || header.inventoryUpdatedAt) && <p className="tramite-last-saved"><Check size={14} aria-hidden="true"/><span>{uiLabel("Último guardado:")}</span><strong>{formatInventoryTimestamp(lastSaved || header.inventoryUpdatedAt || "", true)}</strong>
      </p>}
      {dirtyCount > 0 && <span className="tramite-dirty-count" role="status">{dirtyCount} {uiLabel(dirtyCount === 1 ? "campo sin guardar" : "campos sin guardar")}</span>}
        </div>}
        <div className="record-wizard__footer">
          <Button className="button--ghost" onClick={onCancel} disabled={saving}>{uiLabel("Salir sin guardar")}</Button>
          <div>
            {currentStep > 0 && (
              <Button
                className="button--secondary"
                disabled={saving}
                onClick={() => setCurrentStep((value) => value - 1)}
              >
                <ChevronLeft size={17} />{uiLabel("Anterior")}</Button>
            )}
            {currentStep === 0 ? (
              <Button className="button--primary" onClick={next} disabled={seriesBlocked}>{uiLabel("Continuar")}<ArrowRight size={17} />
              </Button>
            ) : (
              <Button className="button--primary" onClick={() => void save()} disabled={saving}>
                <Check size={17} />
                {saving ? "Guardando…" : "Guardar inventario"}
              </Button>
            )}
          </div>
        </div>
      </div>
      {dialog}
    </div>
  );
}

type PreviewColumn = readonly [label: string, width: number, value: (record: ArchivalRecord) => string];
const previewColumns: readonly PreviewColumn[] = [
  ["Consecutivo del renglón", 100, r => r.consecutive],
  ["Número de caja", 100, r => r.boxNumber],
  ["Año", 70, expeditionYear],
  ["Número de expediente", 140, r => r.recordNumber],
  ["Clave archivística", 225, r => r.archiveClassificationCode || ""],
  ["Asunto o descripción", 220, documentSubject],
  ["Apertura", 100, r => r.openDate],
  ["Cierre", 100, r => r.closeDate],
  ["Legajos", 75, r => r.filesCount],
  ["Folios", 75, r => r.foliosCount],
  ["Soporte", 105, r => r.supportType],
  ["Valor documental", 150, r => r.documentaryValues?.join(", ") || ""],
  ["Vigencia en Trámite", 135, r => r.currentValidity],
  ["Vigencia en Concentración", 150, r => r.concentrationValidity],
  ["Vigencia total", 105, r => r.totalValidity],
  ["Observaciones", 180, r => r.observations],
  ["Etapa", 165, r => r.stage],
];
const previewCollator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
const previewCell = (column: PreviewColumn, record: ArchivalRecord): ReactNode => {
  const [label, , value] = column;
  const text = value(record);
  switch (label) {
    case "Apertura": return formatDate(text);
    case "Cierre": return text ? formatDate(text) : "Abierto";
    case "Vigencia en Trámite":
      return <>{text}{record.tramiteDueDate && <div>Cumple AT: {formatDate(record.tramiteDueDate)}</div>}</>;
    case "Observaciones": return text || "Sin observaciones";
    case "Etapa": return <Badge wine={record.stage === "Archivo de concentración"}>{text}</Badge>;
    default: return text;
  }
};

function InventoryDetail({
  canEdit,
  inventory,
  onBack,
  onEdit,
  initialFilters,
  initialSearch,
  userId,
}: {
  canEdit: boolean;
  inventory: ArchivalRecord[];
  onBack: () => void;
  onEdit: () => void;
  initialFilters: RecordFilters;
  initialSearch: string;
  userId: UserRecord["id"];
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState(initialSearch);
  const [filters, setFilters] = useState(initialFilters);
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialFilters.year || initialFilters.from || initialFilters.to || initialFilters.number));
  const [sort, setSort] = useState<{ index: number; direction: number }>();
  const [columnFilters, setColumnFilters] = useState<Record<number, string>>({});
  const { columnWidths, resizeColumn, columnError } = useColumnWidths(userId, previewColumns, "Vista previa: ");
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const header = inventory[0];
  const query = search.trim().toLowerCase();
  const filteredRows = useMemo(() => {
    const activeColumns = Object.entries(columnFilters).filter(([, term]) => term.trim());
    const matching = inventory.filter(record => matchesFilters(record, filters) &&
      activeColumns.every(([index, term]) => {
        const [label, , value] = previewColumns[Number(index)];
        const raw = String(value(record) ?? "");
        const displayed = label === "Apertura" ? formatDate(raw)
          : label === "Cierre" ? (raw ? formatDate(raw) : "Abierto") : raw;
        return displayed.toLowerCase().includes(term.trim().toLowerCase()) ||
          raw.toLowerCase().includes(term.trim().toLowerCase());
      }) &&
      [record.recordNumber, record.title, record.boxNumber, record.archiveClassificationCode || ""]
        .some(value => value.toLowerCase().includes(query)));
    if (sort) {
      const value = previewColumns[sort.index][2];
      matching.sort((a, b) => sort.direction * previewCollator.compare(String(value(a)), String(value(b))));
    }
    return matching;
  }, [inventory, filters, query, sort, columnFilters]);
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const visiblePage = Math.min(page, pageCount);
  const rows = filteredRows.slice((visiblePage - 1) * pageSize, visiblePage * pageSize);
  return (
    <div className="record-detail-page">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel("Volver al listado")}</button>
      <div className="surface inventory-detail-header">
        <div className="section-heading">
          <div>
            <span className="section-kicker">{uiLabel("Encabezado del inventario")}</span>
            <h2>{uiLabel("Inventario de trámite")}{seriesName(header.cadidoSeriesId) !== "Sin asignar" && ` · ${seriesName(header.cadidoSeriesId)}`}</h2>
            <p>
              {(header.areaName || areaName(header.areaId))} · {formatDate(header.inventoryDate)}
            </p>
          </div>
          {canEdit && (
            <Button className="button--primary" onClick={onEdit}>
              <Pencil size={16} />{uiLabel("Editar / agregar expedientes")}</Button>
          )}
        </div>
        <div className="transfer-summary-grid">
          <div>
            <span>{uiLabel("Unidad administrativa")}</span>
            <strong>{header.administrativeUnit}</strong>
          </div>
          <div>
            <span>{uiLabel("Área generadora")}</span>
            <strong>{(header.areaName || areaName(header.areaId))}</strong>
          </div>
          <div>
            <span>{uiLabel("Responsable")}</span>
            <strong>{header.responsible}</strong>
          </div>
          <div>
            <span>{uiLabel("Cargo")}</span>
            <strong>{header.responsiblePosition}</strong>
          </div>
          <div>
            <span>{uiLabel("Fondo")}</span>
            <strong>{header.fund}</strong>
          </div>
          <div>
            <span>{uiLabel("Sección documental")}</span>
            <strong>{sectionName(header.cadidoSectionId)}</strong>
          </div>
          <div>
            <span>{uiLabel("Serie documental")}</span>
            <strong>{seriesName(header.cadidoSeriesId)}</strong>
          </div>
          <div>
            <span>{uiLabel("Hoja inicial del inventario")}</span>
            <strong>{header.initialSheetNumber}</strong>
          </div>
          <div>
            <span>{uiLabel("Domicilio de resguardo")}</span>
            <strong>{header.archiveAddress || "Sin registro"}</strong>
          </div>
        </div>
      </div>
      <section className="surface records-table-card">
        <div className="records-filter-head">
          <div>
            <h3>{uiLabel("Expedientes del inventario")}</h3>
          </div>
          <div className="tramite-preview-tools">
            <button type="button" className="button button--secondary" aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(open => !open)}>{uiLabel("Filtros")}{Object.values(columnFilters).some(value => value.trim()) && " · activos"}</button>
            <label className="search-box">
              <Search size={16} />
              <input onChange={event => { setSearch(event.target.value); setPage(1); }}
                placeholder={uiLabel("Buscar dentro del inventario...")} value={search} />
            </label>
          </div>
        </div>
        {filtersOpen && <ExpeditionFilters records={inventory} filters={filters} withNumber
          onChange={value => { setFilters(value); setPage(1); }} />}
        {filtersOpen && <details className="tramite-preview-column-filters">
          <summary>{uiLabel("Filtros por columna")}</summary>
          <div className="tramite-editor-filter-grid">
            {previewColumns.map(([label], index) => <Field key={label} label={label}>
              <input value={columnFilters[index] || ""} onChange={event => {
                setColumnFilters(current => ({ ...current, [index]: event.target.value }));
                setPage(1);
              }} />
            </Field>)}
          </div>
          <Button className="button--secondary" onClick={() => { setColumnFilters({}); setPage(1); }}>{uiLabel("Limpiar filtros por columna")}</Button>
        </details>}
        {columnError && <p role="status">{columnError}</p>}
        <div className="table-scroll" role="region" aria-label={uiLabel("Expedientes del inventario")} tabIndex={0}>
          <table className="data-table tramite-preview-table" style={{ width: columnWidths.reduce((sum, width) => sum + width, 0) }}>
            <colgroup>
              {previewColumns.map(([label], index) => <col key={label} style={{ width: columnWidths[index] }} />)}
            </colgroup>
            <thead>
              <tr>
                {previewColumns.map(([label], index) => (
                  <th key={label} aria-sort={sort?.index === index ? (sort.direction === 1 ? "ascending" : "descending") : undefined}>
                    <button type="button" className="tramite-sort" onClick={() => {
                      setSort(current => ({ index, direction: current?.index === index ? -current.direction : 1 }));
                      setPage(1);
                    }}>{uiLabel(label)} <span aria-hidden="true">{sort?.index === index ? (sort.direction === 1 ? "↑" : "↓") : "↕"}</span></button>
                    <ColumnResize label={label} index={index} width={columnWidths[index]} resize={resizeColumn} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(record => (
                <tr key={record.id}>
                  {previewColumns.map(column => <td key={column[0]}>{previewCell(column, record)}</td>)}
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={previewColumns.length}>{uiLabel("No hay expedientes que coincidan con los filtros.")}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <span>{uiLabel("Mostrando")}{" "}{rows.length ? (visiblePage - 1) * pageSize + 1 : 0}–
            {Math.min(visiblePage * pageSize, filteredRows.length)}{" "}{uiLabel("de")}{" "}{filteredRows.length}
          </span>
          <div>
            <button type="button" aria-label={uiLabel("Página anterior")} disabled={visiblePage === 1} onClick={() => setPage(visiblePage - 1)}>
              <ChevronLeft size={16} />
            </button>
            <span>{uiLabel("Página")}{" "}{visiblePage}{" "}{uiLabel("de")}{" "}{pageCount}</span>
            <button type="button" aria-label={uiLabel("Página siguiente")} disabled={visiblePage === pageCount} onClick={() => setPage(visiblePage + 1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function RecordsPanel({
  initialSearch = "",
  loadError,
  onRecordsChange,
  permissions,
  protectedRecordIds,
  records,
  role,
  user,
}: {
  initialSearch?: string;
  loadError?: string;
  onRecordsChange: (records: ArchivalRecord[]) => void;
  permissions: string[];
  protectedRecordIds: Set<string>;
  records: ArchivalRecord[];
  role: Role;
  user: UserRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const [supervision, setSupervision] = useState(false);
  const [view, setView] = useState<View>("list");
  const [newInformation,setNewInformation]=useState<TramiteInfo>();
  const [loadingInformation,setLoadingInformation]=useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [detailQuery, setDetailQuery] = useState({ filters: emptyFilters, search: "" });
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const { confirm, dialog } = useConfirmAction();
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);
  const isAdmin = role === "Administrador / Coordinador";
  const isAreaManager = role === "Encargado de área";
  const authorized = isAdmin
    ? records
    : records.filter(
        (record) =>
          (isAreaManager && record.areaId === user.areaId) || (record.inventoryCreatedBy ?? record.createdBy) === user.id,
      );
  const canWrite = Boolean(user.areaId) && user.areaActive !== false;
  const own = (record: ArchivalRecord) => (record.inventoryCreatedBy ?? record.createdBy) === user.id;
  const canSupervise = isAdmin || isAreaManager;
  const supervising = canSupervise && supervision;
  const visibleRecords = authorized.filter(record => record.stage === "Archivo de trámite" && !record.transferReference && !protectedRecordIds.has(record.id)).filter(record => supervising
    ? !own(record) && record.stage === "Archivo de trámite"
    : own(record));
  const selected = visibleRecords.filter(record => record.inventoryId === selectedId);
  const deleteInventory = async (id: string) => {
    await tramiteApi.remove(id);
    onRecordsChange(records.filter(record => record.inventoryId !== id));
    setSelectedId("");
    setView("list");
    setMessage("Archivo de trámite movido a la papelera por 60 días.");
  };
  const deleteRecords = async (folio: string, ids: string[]) => {
    const response = await tramiteApi.removeRecords(folio,ids);
    if(response.inventoryDeleted){
      setSelectedId("");
      setView("list");
      setMessage("Último expediente eliminado. Archivo de trámite enviado a la papelera por 60 días.");
    }
    const fresh = await refreshTrash();
    return response.inventoryDeleted ? null : fresh.filter(record => record.inventoryId === folio);
  };
  const refreshTrash = async () => {
    const fresh=await tramiteApi.list();
    onRecordsChange([
      ...records.filter(record => record.stage === "Archivo de concentración"),
      ...fresh,
    ]);
    return fresh;
  };
  const save = async (rows: ArchivalRecord[]) => {
    const saved = await tramiteApi.save(rows, Boolean(selectedId));
    if (!saved.length) throw new Error("No se recibieron los expedientes guardados.");
    const folio = saved[0].inventoryId;
    const available = saved.filter(record => record.stage === "Archivo de trámite" && !record.transferReference && !protectedRecordIds.has(record.id));
    if (!available.length) throw new Error("No hay expedientes disponibles en Trámite. Actualiza el listado.");
    const savedIds = new Set(available.map(record => record.id));
    onRecordsChange([...available, ...records.filter(record => !savedIds.has(record.id) && (record.inventoryId !== folio || record.stage !== "Archivo de trámite" || Boolean(record.transferReference) || protectedRecordIds.has(record.id)))]);
    setSelectedId(folio);
    return available;
  };
  if (view === "trash") {
    return <TramiteTrash onBack={() => setView("list")} onChange={async () => { await refreshTrash(); }}/>;
  }
  if (view === "form" && canWrite)
    return (
      <>
      {actionError && <div className="validation-summary" role="alert">{actionError}</div>}
      <InventoryForm
        existing={selected}
        information={newInformation}
        onCancel={() => {
          setSelectedId("");
          setActionError("");
          setView("list");
        }}
        onDeleteRecords={deleteRecords}
        onSave={save}
        records={records}
        role={role}
        user={user}
      />
      </>
    );
  if (view === "detail" && selected.length)
    return (
      <InventoryDetail
        key={selectedId}
        canEdit={canWrite &&
          !supervising && !loadError && selected.every(
            (record) =>
              record.stage === "Archivo de trámite" &&
              record.areaActive !== false && !Boolean(record.transferReference) &&
              !protectedRecordIds.has(record.id),
          )
        }
        inventory={selected}
        userId={user.id}
        initialFilters={detailQuery.filters}
        initialSearch={detailQuery.search}
        onBack={() => {
          setSelectedId("");
          setView("list");
        }}
        onEdit={() => setView("form")}
      />
    );
  return (
    <>
      {actionError && <div className="validation-summary" role="alert">{actionError}</div>}
      {loadError && <div className="validation-summary" role="alert">{uiLabel("No fue posible cargar los inventarios:")}{" "}{loadError}
      </div>}
      {message && (
        <div className="toast record-toast" role="status">
          <Check size={18} />
          {message}
        </div>
      )}
      {!supervising && visibleRecords.some(record=>record.areaActive===false || !canWrite || record.areaId!==user.areaId) &&
        <div className="inline-notice">{uiLabel("Puedes consultar tus expedientes históricos. Solicita su traslado desde Transferencias cuando estén listos para Concentración.")}</div>}
      <InventoryList
        key={supervising ? "supervision" : "own"}
        initialSearch={supervising ? "" : initialSearch}
        supervisorLabel={canSupervise ? (isAdmin ? "Ver archivos de todos los usuarios" : "Ver archivos de mi área") : undefined}
        supervisionTitle={supervising ? (isAdmin ? "Archivos de Trámite de los usuarios" : "Archivos de Trámite de mi área") : undefined}
        onToggleSupervision={() => { setActionError(""); setSupervision(value => !value); }}
        canCreate={canWrite && !loadingInformation && !supervising && !loadError && permissions.includes("register-records")}
        canDelete={canWrite && !supervising && !loadError && (role === "Personal de área" || role === "Encargado de área" || isAdmin)}
        canEdit={canWrite && !supervising && !loadError}
        onCreate={() => {
          setActionError("");
          setLoadingInformation(true);
          void tramiteApi.information().then(info=>{
            setNewInformation(info);
            setSelectedId("");
            setView("form");
          }).catch(error=>setActionError(error instanceof Error?error.message:"No se pudo cargar la información de Trámite."))
            .finally(()=>setLoadingInformation(false));
        }}
        onEdit={(id) => {
          setSelectedId(id);
          setView("form");
        }}
        onDelete={(id) => {
          void (async()=>{
            const ok=await confirm({
              title:"Mover archivo de trámite a papelera",
              message:"¿Eliminar el inventario y todos sus expedientes? Podrás restaurarlo durante 60 días.",
              danger:true,confirmText:"Mover a papelera",
            });
            if(!ok)return;
            try{await deleteInventory(id);setActionError("");}
            catch(error){setActionError(error instanceof Error?error.message:"No se pudo eliminar el inventario.");}
          })();
        }}
        onTrash={() => setView("trash")}
        onOpen={(id, filters, search) => {
          setDetailQuery({ filters, search });
          setSelectedId(id);
          setView("detail");
        }}
        protectedRecordIds={protectedRecordIds}
        records={visibleRecords}
      />
      {dialog}
    </>
  );
}
