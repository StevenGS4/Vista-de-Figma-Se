import "./inventoryGuide.css";
import { useLocalizedLabels } from "./interfaceLabels";
import { useLiveRevision } from "./liveEvents";
import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Files,
  FolderArchive,
  ShieldCheck,
  Search,
  X,
} from "lucide-react";
import type { Role, UserRecord } from "./data";
import type { ArchivalRecord } from "./records";
import { inventoriesApi, type SeriesInventoryFilters, type SeriesInventoryHeader, type SeriesInventoryOptions, type SeriesInventoryType } from "./api";
import { homeToday } from "./homePending";
import { guideApi, type GuideFilters, type GuideResult } from "./api";

type InventoryType = "tramite" | "concentracion" | "transferencia";

const types = {
  tramite: {
    name: "Inventario de archivo de trámite",
    description: "Inventarios y expedientes activos bajo resguardo de las áreas generadoras.",
    icon: Files,
    accent: "green",
  },
  concentracion: {
    name: "Inventario de archivo de concentración",
    description: "Agrupaciones con expedientes transferidos administrativamente.",
    icon: Archive,
    accent: "wine",
  },
  transferencia: {
    name: "Guía de archivo documental",
    description: "Genera una guía por sección y serie con fechas extremas y cantidades de expedientes.",
    icon: FolderArchive,
    accent: "gold",
  },
} as const;

const formatDate = (value: string) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX") : "Pendiente";

function Button({
  children,
  className = "",
  disabled,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button className={`button ${className}`} disabled={disabled} onClick={onClick} type="button">
      {children}
    </button>
  );
}

function TypeSelection({ onSelect, role }: { onSelect: (type: InventoryType) => void; role: Role }) {
  const uiLabel = useLocalizedLabels();
  const choices = role === "Encargado de préstamos / Control archivístico" ? ["concentracion"] as const
    : Object.keys(types) as InventoryType[];
  return (
    <>
      <div className="records-page-heading inventory-page-heading">
        <div>
          <h2>{uiLabel("Inventarios documentales")}</h2>
          <p>{uiLabel("Consulta y exporta encabezados y expedientes sin modificar los registros.")}</p>
        </div>
        <span className="access-chip">
          <FileSpreadsheet size={15} />{uiLabel("Exportación documental")}</span>
      </div>
      <div className="inventory-type-grid">
        {choices.map((type) => {
          const item = types[type];
          const Icon = item.icon;
          return (
            <article className="surface inventory-type-card" key={type}>
              <span
                className={`inventory-type-card__icon inventory-type-card__icon--${item.accent}`}
              >
                <Icon size={22} />
              </span>
              <div>
                <h3>{item.name}</h3>
                <p>{item.description}</p>
              </div>
              <Button className="button--secondary" onClick={() => onSelect(type)}>{uiLabel("Consultar inventarios")}{" "}<ArrowRight size={16} />
              </Button>
            </article>
          );
        })}
      </div>

    </>
  );
}

type InventoryGroup = {
  header: SeriesInventoryHeader;
  records: ArchivalRecord[];
  filters: SeriesInventoryFilters;
};

const openingPeriods = [
  { value: "1d", label: "Último día", days: 1 },
  { value: "3d", label: "Últimos 3 días", days: 3 },
  { value: "7d", label: "Última semana", days: 7 },
  { value: "15d", label: "Últimos 15 días", days: 15 },
  { value: "1m", label: "Último mes", months: 1 },
  { value: "3m", label: "Últimos tres meses", months: 3 },
  { value: "6m", label: "Últimos seis meses", months: 6 },
  { value: "12m", label: "Último año", months: 12 },
] as const;

const emptyFilters: SeriesInventoryFilters = { section: "", series: "", from: "", to: "", year: "", areas: [], users: [], includePhysicalLocation: false };

const normalizeFilterText = (value: string) =>
  value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");

function MultiFilter({ label, options, selected, onChange }: {
  label: "Áreas" | "Usuarios"; options: { id: string; name: string }[]; selected: string[]; onChange: (ids: string[]) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const noun = label === "Áreas" ? "áreas" : "usuarios";
  const allLabel = label === "Áreas" ? "Todas las áreas" : "Todos los usuarios";
  const byId = useMemo(() => new Map(options.map(option => [option.id, option])), [options]);
  const matches = useMemo(() => {
    const terms = normalizeFilterText(search).trim().split(/\s+/).filter(Boolean);
    return terms.length ? options.filter(option => {
      const text = normalizeFilterText(option.name + " " + option.id);
      return terms.every(term => text.includes(term));
    }) : options;
  }, [options, search]);
  const checked = new Set(selected);
  const pageSize = 25;
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const remove = (id: string) => onChange(selected.filter(value => value !== id));

  return (
    <fieldset className="min-w-0 rounded-lg border border-[#b4c4bb] bg-[#f8f8f3] p-3">
      <legend className="px-1 text-sm font-semibold">{uiLabel(label)}</legend>
      <details className="rounded-md border border-[#b4c4bb] bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium [&::-webkit-details-marker]:hidden">{uiLabel("Elegir")}{" "}{uiLabel(noun)}<ChevronDown size={16} aria-hidden="true" />
        </summary>
        <div className="grid gap-2 border-t border-[#dbe5df] p-2">
          <label className="search-box min-w-0">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label={uiLabel(`Buscar ${noun}`)} placeholder={uiLabel(`Buscar ${noun} por nombre…`)}
              value={search} onChange={event => { setSearch(event.target.value); setPage(0); }}
              onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} />
          </label>
          <div className="grid max-h-40 gap-1 overflow-auto">
            {matches.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(option => (
              <label key={option.id} className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-sm hover:bg-[#edf3ee]">
                <input type="checkbox" className="mt-0.5 shrink-0 accent-[#205b4d]" checked={checked.has(option.id)}
                  onChange={event => event.target.checked ? onChange([...selected, option.id]) : remove(option.id)} />
                <span className="break-words">{option.name}</span>
              </label>
            ))}
            {!matches.length && <p className="px-2 text-sm text-[#526760]">{uiLabel("No se encontraron")}{" "}{noun}.</p>}
          </div>
          {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
            <button type="button" className="text-button" disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}>{uiLabel("Anterior")}</button>
            <span>{uiLabel("Página")}{" "}{currentPage + 1}{" "}{uiLabel("de")}{" "}{pages}</span>
            <button type="button" className="text-button" disabled={currentPage + 1 === pages}
              onClick={() => setPage(currentPage + 1)}>{uiLabel("Siguiente")}</button>
          </div>}
        </div>
      </details>
      {selected.length ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={`Selección de ${noun}`}>
          {selected.map(id => {
            const name = byId.get(id)?.name ?? id;
            return <li key={id} className="flex max-w-full items-center gap-1 rounded-md bg-[#e5efe8] px-2 py-1 text-xs text-[#21433a]">
              <span className="min-w-0 break-words">{name}</span>
              <button type="button" className="shrink-0 rounded p-1 hover:bg-[#ccdfd5]" aria-label={`Quitar ${name}`} onClick={() => remove(id)}>
                <X size={14} aria-hidden="true" />
              </button>
            </li>;
          })}
        </ul>
      ) : <p className="mt-2 text-xs text-[#526760]">{allLabel}</p>}
    </fieldset>
  );
}

function SeriesInventory({ type, role, onBack }: { type: SeriesInventoryType; role: Role; onBack: () => void }) {
  const uiLabel = useLocalizedLabels();
  const inventoryRevision = useLiveRevision("records", "catalog");
  const [options, setOptions] = useState<SeriesInventoryOptions>();
  const [filters, setFilters] = useState(emptyFilters);
  const [filterReset, setFilterReset] = useState(0);
  const [period, setPeriod] = useState("");
  const [group, setGroup] = useState<InventoryGroup>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    inventoriesApi.seriesOptions(type).then(data => { if (active) setOptions(data); })
      .catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [type, inventoryRevision]);

  const sections = new Map(options?.series.map(item => [item.section, item.sectionName]));
  const series = options?.series.filter(item => item.section === filters.section) ?? [];
  const userOptions = (areaIds: string[]) => [...new Map(options?.users
    .filter(user => !areaIds.length || areaIds.includes(user.areaId))
    .map(user => [user.id, user])).values()];
  const updateAreas = (areaIds: string[]) => {
    const allowed = new Set(userOptions(areaIds).map(user => user.id));
    setFilters(current => ({ ...current, areas: areaIds, users: current.users.filter(id => allowed.has(id)) }));
  };

  const changePeriod = (value: string) => {
    setPeriod(value);
    if (value === "custom") return;
    const preset = openingPeriods.find(item => item.value === value);
    if (!preset) {
      setFilters(current => ({ ...current, from: "", to: "" }));
      return;
    }
    const to = homeToday();
    const start = new Date(`${to}T00:00:00Z`);
    if ("days" in preset) start.setUTCDate(start.getUTCDate() - (preset.days - 1));
    else {
      const day = start.getUTCDate();
      start.setUTCDate(1);
      start.setUTCMonth(start.getUTCMonth() - preset.months);
      const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
      start.setUTCDate(Math.min(day, last));
    }
    setFilters(current => ({ ...current, from: start.toISOString().slice(0, 10), to }));
  };

  const previewFilters = group?.filters;
  useEffect(() => {
    if (!previewFilters || !inventoryRevision) return;
    let active = true;
    inventoriesApi.seriesPreview(type, previewFilters).then(result => {
      if (active) setGroup(result.header ? { ...result, header: result.header, filters: previewFilters } : undefined);
    }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [type, previewFilters, inventoryRevision]);

  if (group) return <Preview group={group} onBack={() => setGroup(undefined)} type={type} />;

  return (
    <div className="inventory-config-page">
      <div className="record-form-top">
        <div>
          <button type="button" className="text-button" onClick={onBack}><ArrowLeft size={17} />{" "}{uiLabel("Cambiar tipo de inventario")}</button>
          <h2>{types[type].name}</h2>
          <p>{uiLabel("Selecciona la serie documental que quieres exportar.")}</p>
        </div>
      </div>
      <form className={(type === "tramite" || type === "concentracion") ? "surface grid gap-2 p-3 sm:p-3 [&_.form-field>span]:mb-1 [&_.form-field>select]:h-8 [&_.form-field>input]:h-8 [&_.form-field>span]:font-semibold [&_.form-field>span]:text-[var(--work-link,#235b4e)]! [&_.form-field>select]:border-[color-mix(in_srgb,var(--work-link,#235b4e)_35%,var(--work-line,#b5c3b9))]! [&_.form-field>select]:bg-[var(--work-field,var(--work-control,#fffdf8))]!" : "surface grid gap-4 p-4 sm:p-6"} style={(type === "tramite" || type === "concentracion") ? { backgroundImage: "linear-gradient(115deg, color-mix(in srgb, var(--work-active,#e2eee6) 48%, var(--work-surface,var(--work-panel,#faf9f5))), var(--work-surface,var(--work-panel,#faf9f5)) 65%, color-mix(in srgb, var(--work-warm,#eee6d5) 35%, var(--work-surface,var(--work-panel,#faf9f5))))", boxShadow: "inset 0 3px 0 #235b4e, 0 3px 12px rgb(35 91 78 / 7%)" } : undefined} onSubmit={async event => {
        event.preventDefault();
        if (busy || !filters.series) return;
        setBusy(true);
        setError("");
        try {
          const result = await inventoriesApi.seriesPreview(type, filters);
          if (result.header) setGroup({ ...result, header: result.header, filters });
          else setError("No hay expedientes que coincidan con los filtros.");
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "No se pudo cargar la vista previa.");
        } finally { setBusy(false); }
      }}>
        <fieldset disabled={busy || !options} className={(type === "tramite" || type === "concentracion") ? "grid min-w-0 gap-2" : "grid gap-4"}>
          <div className={(type === "tramite" || type === "concentracion") ? "grid min-w-0 gap-2 sm:grid-cols-2 "+(type === "tramite" ? "lg:grid-cols-4" : "lg:grid-cols-3")+" [&>label]:min-w-0 [&_select]:w-full [&_select]:min-w-0" : "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>
            <label className="form-field"><span>{uiLabel("Sección")}</span>
              <select required value={filters.section} onChange={event => setFilters({ ...filters, section: event.target.value, series: "" })}>
                <option value="">{uiLabel("Selecciona una sección")}</option>
                {[...sections].map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}
              </select>
            </label>
            <label className="form-field"><span>{uiLabel("Serie documental")}</span>
              <select required disabled={!filters.section} value={filters.series} onChange={event => setFilters({ ...filters, series: event.target.value })}>
                <option value="">{uiLabel("Selecciona una serie")}</option>
                {series.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
              </select>
            </label>
            {type === "tramite" && <label className="form-field"><span>{uiLabel("Año de la clave archivística")}</span>
              <select value={filters.year || ""} onChange={event => setFilters({ ...filters, year: event.target.value })}>
                <option value="">{uiLabel("Todos los años")}</option>
                {(options?.years ?? []).map(year => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>}
            <label className="form-field"><span>{uiLabel("Periodo de apertura")}</span>
              <select value={period} onChange={event => changePeriod(event.target.value)}>
                <option value="">{uiLabel("Todas las fechas")}</option>
                {openingPeriods.map(item => <option key={item.value} value={item.value}>{uiLabel(item.label)}</option>)}
                <option value="custom">{uiLabel("Personalizado")}</option>
              </select>
            </label>
            {period === "custom" && <>
              <label className="form-field"><span>{uiLabel("Desde")}</span>
                <input type="date" max={filters.to || undefined} value={filters.from} onChange={event => setFilters({ ...filters, from: event.target.value })} />
              </label>
              <label className="form-field"><span>{uiLabel("Hasta")}</span>
                <input type="date" min={filters.from || undefined} value={filters.to} onChange={event => setFilters({ ...filters, to: event.target.value })} />
              </label>
            </>}
          </div>
          <div className={(type === "tramite" || type === "concentracion") ? "grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-4 [&>fieldset]:min-w-0 [&>fieldset]:border-0 [&>fieldset]:bg-transparent [&>fieldset]:p-0 [&>fieldset>legend]:mb-1 [&>fieldset>legend]:px-0 [&>fieldset>legend]:text-[10px] [&>fieldset>legend]:text-[var(--work-link,#235b4e)]! [&_details]:border-[var(--work-control-line,#a6b9ad)] [&_details]:bg-[var(--work-field,var(--work-control,#fffdf8))] [&_summary]:min-h-8 [&_summary]:px-2 [&_summary]:py-1 [&_summary]:text-[11px] [&_summary>svg]:size-3 [&_details>div]:border-[var(--work-line,#dbe5df)] [&_details_label]:text-[11px] [&_details_label:hover]:bg-[var(--work-active,#edf3ee)] [&_fieldset>p]:mt-1 [&_fieldset>p]:text-[10px] [&_fieldset>p]:text-[var(--work-muted,#526760)] [&_fieldset_li]:bg-[var(--work-active,#e5efe8)] [&_fieldset_li]:text-[var(--work-fg,#21433a)]" : "grid gap-3 sm:grid-cols-2"}>
            {options && (role === "Administrador / Coordinador" || role === "Encargado de préstamos / Control archivístico") &&
              <MultiFilter key={`areas-${filterReset}`} label="Áreas" options={options.areas} selected={filters.areas} onChange={updateAreas} />}
            {options && role !== "Personal de área" && <MultiFilter key={`usuarios-${filterReset}`} label="Usuarios" options={userOptions(filters.areas)}
              selected={filters.users} onChange={users => setFilters({ ...filters, users })} />}
          </div>
          {type === "concentracion" && role === "Administrador / Coordinador" && (
            <label className="flex items-center gap-2 rounded-md bg-[var(--work-active,#e2eee6)] px-3 py-2 text-xs font-medium text-[var(--work-link,#235b4e)]">
              <input type="checkbox" className="size-4 accent-[#205b4d]" checked={filters.includePhysicalLocation}
                onChange={event => setFilters({ ...filters, includePhysicalLocation: event.target.checked })} />{uiLabel("Incluir ubicación física")}</label>
          )}
          <div className={(type === "tramite" || type === "concentracion") ? "flex flex-wrap justify-end gap-2 border-t border-[color-mix(in_srgb,#a57f2c_55%,var(--work-line,#dbe5df))] pt-2 [&>button]:min-h-8 [&>button]:h-8 [&>button]:px-3 [&>button]:py-1 [&>.button--secondary]:border-[var(--work-link,#235b4e)]! [&>.button--secondary]:text-[var(--work-link,#235b4e)]! [&>.button--primary:not(:disabled)]:bg-[var(--work-primary,#235b4e)]! [&>.button--primary:not(:disabled)]:text-[var(--work-primary-fg,#fff)]!" : "flex flex-wrap justify-end gap-2"}>
            <Button className="button--secondary" onClick={() => { setFilters(emptyFilters); setFilterReset(count => count + 1); setPeriod(""); setError(""); }}>{uiLabel("Limpiar filtros")}</Button>
            <button type="submit" className="button button--primary" disabled={!filters.series}>{uiLabel("Ver vista previa")}</button>
          </div>
        </fieldset>
        {(!options && !error || busy) && <p role="status">{uiLabel("Cargando…")}</p>}
        {options && !options.series.length && <p>{uiLabel("No hay series con expedientes disponibles para este inventario.")}</p>}
        {error && <p className="validation-summary" role="alert">{uiLabel(error)}</p>}
      </form>
    </div>
  );
}

const columns = [
  "Consecutivo",
  "Caja",
  "Número de expediente",
  "Código CADIDO",
  "Título o descripción",
  "Fecha de apertura",
  "Fecha de cierre",
  "Legajos",
  "Folios",
  "Soporte documental",
  "Valor documental",
  "Vigencia en trámite",
  "Vigencia en concentración",
  "Vigencia total",
  "Ubicación topográfica",
  "Observaciones",
] as const;

function cells(record: ArchivalRecord) {
  return [
    record.consecutive,
    record.boxNumber,
    record.recordNumber,
    record.archiveClassificationCode || record.cadidoCode,
    record.title,
    formatDate(record.openDate),
    record.closeDate ? formatDate(record.closeDate) : "Expediente abierto",
    record.filesCount,
    record.foliosCount,
    record.supportType,
    record.documentaryValues.join(", "),
    `${record.currentValidity} años`,
    `${record.concentrationValidity} años`,
    `${record.totalValidity} años`,
    record.archiveAddress?.trim() || "",
    record.observations,
  ];
}

function Preview({
  group,
  onBack,
  type,
}: {
  group: InventoryGroup;
  onBack: () => void;
  type: SeriesInventoryType;
}) {
  const uiLabel = useLocalizedLabels();
  const [downloaded, setDownloaded] = useState(false);
  useEffect(() => {
    if (!downloaded) return;
    const timer=window.setTimeout(()=>setDownloaded(false),4000);
    return ()=>window.clearTimeout(timer);
  },[downloaded]);
  const h = group.header;
  const concentration = type === "concentracion";
  const includePhysicalLocation = concentration && group.filters.includePhysicalLocation;
  const previewColumns: string[] = [...columns];
  if (concentration) previewColumns.push("Condiciones de acceso", "Tradición documental", "Ubicación M", "Ubicación N", "Ubicación P");
  if (includePhysicalLocation) previewColumns.push("Archivo o zona", "Sala", "Estante", "Nivel", "Sección física", "Posición alfanumérica", "Observaciones de ubicación");
  const displayCells = (record: ArchivalRecord, index: number) => {
    const row = cells(record);
    row[0] = String(index + 1);
    if (concentration) {
      const data = record.concentrationData;
      row[1] = record.locationBox || record.boxNumber;
      row.push(data?.access || "", data?.tradition || "", data?.m || "", data?.n || "", data?.p || "");
    }
    if (includePhysicalLocation) row.push(record.archiveZone, record.room, record.shelf, record.level,
      record.physicalSection, record.position, record.locationNotes);
    return row;
  };
  const [error,setError]=useState("");
  const [isDownloading,setIsDownloading]=useState(false);
  const download=async()=>{
    if(isDownloading)return;
    setIsDownloading(true);setError("");
    try{
      await inventoriesApi.downloadSeries(type,group.filters);
      setDownloaded(true);
    }catch(error){
      setDownloaded(false);
      setError(error instanceof Error?error.message:"Error al exportar el XLSX.");
    }finally{setIsDownloading(false);}
  };
  return (
    <div className="inventory-preview-page">
      <div className="record-form-top inventory-preview-heading">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={17} />{uiLabel("Volver a filtros")}</button>
          <h2>{uiLabel("Vista previa completa")}</h2>
          <p>
            {types[type].name} · {[h.cadidoCode, h.cadidoSeriesName].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button className="button--primary" disabled={isDownloading} onClick={download}>
          <Download size={16} />{uiLabel("Descargar Excel")}</Button>
      </div>
      {error && <div className="validation-summary" role="alert">{uiLabel(error)}</div>}
      {downloaded && (
        <div className="success-banner" role="status">
          <Check size={17} />{uiLabel("Descarga completada correctamente.")}</div>
      )}
      <section className="surface institutional-inventory-preview">
        <div className="institutional-preview-title">
          <div>
            <strong>SEMARNAT</strong>
            <span>{uiLabel("Oficina de Representación en Nayarit")}</span>
          </div>
          <div>
            <span>{types[type].name}</span>
            <strong>{[h.cadidoCode, h.cadidoSeriesName].filter(Boolean).join(" · ")}</strong>
          </div>
        </div>
        <div className="inventory-header-sheet">
          <div>
            <span>{uiLabel("Unidad administrativa")}</span>
            <strong>{h.administrativeUnit}</strong>
          </div>
          <div>
            <span>{uiLabel("Área generadora")}</span>
            <strong>{h.areaName}</strong>
          </div>
          <div>
            <span>{uiLabel("Responsable")}</span>
            <strong>{h.responsible}</strong>
          </div>
          <div>
            <span>{uiLabel("Cargo")}</span>
            <strong>{h.responsiblePosition}</strong>
          </div>
          <div>
            <span>{uiLabel("Fondo")}</span>
            <strong>{h.fund}</strong>
          </div>
          <div>
            <span>{uiLabel("Sección")}</span>
            <strong>{h.cadidoSectionName || h.cadidoSectionId}</strong>
          </div>
          <div>
            <span>{uiLabel("Serie")}</span>
            <strong>{h.cadidoSeriesName}</strong>
          </div>
          <div>
            <span>{uiLabel("Número de hoja")}</span>
            <strong>{type === "tramite" ? uiLabel("Numeración por área y serie en Excel") : uiLabel("Hoja 1 de 1")}</strong>
          </div>
          <div>
            <span>{uiLabel("Fecha de elaboración")}</span>
            <strong>{formatDate(h.inventoryDate)}</strong>
          </div>
        </div>
        <div className="inventory-preview-toolbar">
          <div>
            <FileSpreadsheet size={20} />
            <span>
              <strong>{group.records.length}{" "}{uiLabel("expedientes")}</strong>
              <small>{uiLabel("Expedientes de la serie seleccionada")}</small>
            </span>
          </div>
        </div>
        <div className="inventory-wide-scroll">
          <table className="inventory-wide-table">
            <thead>
              <tr>
                {previewColumns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {group.records.map((record, rowIndex) => (
                <tr key={record.id}>
                  {displayCells(record, rowIndex).map((cell, index) => (
                    <td key={`${record.id}-${previewColumns[index]}`}>{cell || <span>{uiLabel("Sin dato")}</span>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}


function DocumentaryGuide({role,onBack}:{role:Role;onBack:()=>void}){
 const initial=(type:SeriesInventoryType='tramite'):GuideFilters=>({type,sections:[],series:[],years:[],editions:[],areas:[],users:[],from:"",to:"",inventoryDate:homeToday()});
 const [filters,setFilters]=useState<GuideFilters>(()=>initial());
 const [options,setOptions]=useState<SeriesInventoryOptions>();
 const [result,setResult]=useState<GuideResult>();
 const [page,setPage]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [reset,setReset]=useState(0);
 const [advanced,setAdvanced]=useState(false);
 const [editions,setEditions]=useState<string[]>([]);
 useEffect(()=>{let active=true;Promise.all([inventoriesApi.seriesOptions(filters.type),guideApi.editions(filters.type)]).then(([v,e])=>{if(active){setOptions(v);setEditions(e.editions);if(e.editions.length===1)setFilters(f=>({...f,editions:e.editions}));}}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[filters.type]);
 const sections=[...new Map(options?.series.map(s=>[s.section,s.sectionName]))].map(([id,name])=>({id,name:id+" · "+name}));
 const series=[...new Map(options?.series.filter(s=>!filters.sections.length||filters.sections.includes(s.section)).map(s=>[s.code,{id:s.code,name:s.code+" · "+s.name}])).values()];
 const multi=(label:string,values:{id:string;name:string}[],key:"sections"|"series"|"years"|"editions")=><fieldset className="min-w-0 rounded-md border border-[var(--work-line,#b4c4bb)] p-2"><legend className="text-xs font-semibold text-[var(--work-link,#235b4e)]">{label}</legend><details><summary className="cursor-pointer text-sm">{filters[key].length?filters[key].length+" seleccionados":"Todos"}</summary><div className="grid max-h-48 gap-1 overflow-auto p-1">{values.map(v=><label key={v.id} className="flex gap-2 text-xs"><input type="checkbox" checked={filters[key].includes(v.id)} onChange={e=>setFilters(f=>({...f,[key]:e.target.checked?[...f[key],v.id]:f[key].filter(x=>x!==v.id),...(key==="sections"?{series:[]}:{})}))}/>{v.name}</label>)}</div></details></fieldset>;
 const run=async(download=false)=>{setBusy(true);setError("");try{if(download)await guideApi.download(filters);else{const data=await guideApi.preview(filters);if(!data.total)throw new Error("No hay expedientes para los filtros seleccionados");setResult(data);setPage(0)}}catch(e){setError(e instanceof Error?e.message:"Error al generar la guía")}finally{setBusy(false)}};
 const p=result?.pages[page];
 return <div className={p?"inventory-preview-page guide-documental":"inventory-config-page guide-documental"}>
 <div className="record-form-top"><div><button type="button" className="text-button" disabled={busy} onClick={()=>p?setResult(undefined):onBack()}><ArrowLeft size={16}/>{p?"Volver a filtros":"Cambiar tipo de inventario"}</button><h2>Guía de archivo documental</h2><p>{filters.type==='tramite'?'Archivo de Trámite':'Archivo de Concentración'} · Resumen por sección y serie documental</p></div>{p&&<Button className="button--primary" disabled={busy} onClick={()=>void run(true)}><Download size={16}/>Descargar guía Excel</Button>}</div>
 {error&&<p role="alert" className="validation-summary">{error}</p>}
 {!p?<form className="surface guide-filter-panel grid gap-3 p-3" onSubmit={e=>{e.preventDefault();void run()}}>
 <fieldset disabled={busy||!options} className="grid gap-2"><div className="guide-main-grid grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
 <label className="form-field"><span>Tipo de archivo</span><select value={filters.type} onChange={e=>{setOptions(undefined);setEditions([]);setResult(undefined);setError("");setReset(x=>x+1);setFilters(initial(e.target.value as SeriesInventoryType));}}><option value="tramite">Archivo de Trámite</option><option value="concentracion">Archivo de Concentración</option></select></label>
 {multi("Sección documental",sections,"sections")}{multi("Año",(options?.years??[]).map(id=>({id,name:id})),"years")}
 <label className="form-field"><span>Edición CADIDO</span>{editions.length===1?<span className="block rounded border p-2 text-sm">CADIDO {editions[0]}</span>:<select value={filters.editions[0]||""} onChange={e=>setFilters(f=>({...f,editions:e.target.value?[e.target.value]:[]}))}><option value="">Todas las ediciones</option>{editions.map(y=><option key={y} value={y}>CADIDO {y}</option>)}</select>}</label>
 {role==="Administrador / Coordinador"&&options&&<MultiFilter key={"a"+reset} label="Áreas" options={options.areas} selected={filters.areas} onChange={areas=>setFilters(f=>({...f,areas,users:[]}))}/>}
 <p className="text-xs text-[var(--work-muted,#526760)]">Fecha de elaboración automática: {formatDate(homeToday())}</p>
 <p className="text-xs text-[var(--work-link,#235b4e)] sm:col-span-2">Se incluyen automáticamente todas las series de las secciones seleccionadas, salvo que limites la selección en Más filtros.</p>
 </div>
 {advanced&&<div className="grid gap-2 rounded border border-[var(--work-line,#b4c4bb)] p-2 sm:grid-cols-2 lg:grid-cols-3">
 {multi("Serie documental (opcional)",series,"series")}
 <label className="form-field"><span>Apertura desde</span><input type="date" value={filters.from} max={filters.to||undefined} onChange={e=>setFilters(f=>({...f,from:e.target.value}))}/></label>
 <label className="form-field"><span>Apertura hasta</span><input type="date" value={filters.to} min={filters.from||undefined} onChange={e=>setFilters(f=>({...f,to:e.target.value}))}/></label>
 {role!=="Personal de área"&&options&&<MultiFilter key={"u"+reset} label="Usuarios" options={options.users.filter(u=>!filters.areas.length||filters.areas.includes(u.areaId))} selected={filters.users} onChange={users=>setFilters(f=>({...f,users}))}/>}
 </div>}
 <div className="flex flex-wrap justify-end gap-2 border-t border-[#a57f2c] pt-2"><Button className="button--secondary" onClick={()=>setAdvanced(v=>!v)}>{advanced?"Menos filtros":"Más filtros"}</Button><span className="flex-1"/><Button className="button--secondary" onClick={()=>{setFilters({...initial(filters.type),editions:editions.length===1?editions:[]});setAdvanced(false);setReset(x=>x+1);setError("")}}>Limpiar filtros</Button><button className="button button--primary" type="submit">Ver vista previa</button></div></fieldset></form>:<section className="surface guide-preview-panel grid gap-3 p-3">
 <div className="guide-metrics grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Secciones por área y edición",result?.sections],["Series",result?.series],["Expedientes",result?.total],["Páginas",result?.pages.length]].map(([label,value])=><div key={label} className="rounded border p-2"><small>{label}</small><strong className="block text-xl">{value}</strong></div>)}</div>
 <div className="flex items-center justify-between"><Button disabled={page===0} onClick={()=>setPage(x=>x-1)}>Anterior</Button><strong>Hoja {page+1} de {result?.pages.length}</strong><Button disabled={page+1===(result?.pages.length??0)} onClick={()=>setPage(x=>x+1)}>Siguiente</Button></div>
 <div className="institutional-preview-title"><strong>SEMARNAT</strong><strong>GUÍA DE ARCHIVO DOCUMENTAL</strong><small>{filters.type==="tramite"?"ARCHIVO DE TRÁMITE":"ARCHIVO DE CONCENTRACIÓN"}</small></div>
 <div className="inventory-header-sheet">{[["Unidad administrativa",p.header.unit],["Área generadora",p.header.area],["Responsable",p.header.responsible],["Cargo",p.header.position],["Domicilio",p.header.address],["Fondo",p.header.fund],["Sección",p.header.section],["Edición CADIDO",p.header.edition],["Fecha",p.header.inventoryDate]].map(([k,v])=><div key={k}><span>{k}</span><strong>{v||"Sin dato"}</strong></div>)}</div>
 <div className="inventory-wide-scroll"><table className="data-table w-full"><thead><tr>{["Serie","Inicio","Cierre","Expedientes","Ubicación topográfica"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{p.rows.map(r=><tr key={r.code}>{[r.code+" · "+r.name,r.start,r.end+(r.open?" · Expedientes abiertos":""),r.count,r.address].map((v,i)=><td key={i} className="text-center">{v}</td>)}</tr>)}</tbody></table></div>
 <div className="rounded border p-2">Fechas extremas de la sección: {p.extremes.start} — {p.extremes.end}{p.extremes.open?" · Expedientes abiertos":""} · Total de expedientes de la sección: <strong>{p.total}</strong></div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Elaboró",p.header.author],["Revisó",""],["Validó",p.header.responsible],["Autorizó",""]].map(([k,v])=><div key={k} className="border-t pt-2 text-center text-xs"><strong>{k}</strong><p>{v||"Nombre, cargo y firma"}</p></div>)}</div></section>}
 {busy&&<p role="status">Generando guía…</p>}
 </div>;
}

export default function InventoriesPanel({ currentUser, role }: { currentUser: UserRecord; role: Role }) {
  const [type, setType] = useState<InventoryType>();
  const back = () => setType(undefined);
  if (!type) return <TypeSelection onSelect={setType} role={role} />;
  if (type === "transferencia")
    return <DocumentaryGuide role={role} onBack={back} />;
  return <SeriesInventory key={`${type}-${currentUser.id}-${role}`} type={type} role={role} onBack={back} />;
}
