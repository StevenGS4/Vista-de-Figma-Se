import { useLocalizedLabels } from "./interfaceLabels";
import { FormEvent, ReactNode, useEffect, useId, useMemo, useState } from "react";
import {
  Archive,
  Download,
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileCheck2,
  Files,
  FilterX,
  FolderTree,
  MapPin,
  Pencil,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Warehouse,
} from "lucide-react";
import "./disposedArchive.css";
import ConcentrationDirectory from "./ConcentrationDirectory";
import RowActionsMenu from "./RowActionsMenu";
import { Role, UserRecord, areaName, areas } from "./data";
import { concentrationApi, disposalApi } from "./api";
import PhysicalLocationFields, { hasPhysicalAddress, roomId, usePhysicalRooms } from "./PhysicalLocationFields";
import LocationShelf from "./LocationShelf";
import {
  ArchivalRecord,
  type ConcentrationInventoryData,
  RecordAvailability,
  cadidoSections,
  cadidoSeries,
  locationSummary,
} from "./records";

type PanelView = "list" | "detail" | "location" | "inventory-data";

const disposedTimestamp = (record: ArchivalRecord) => record.recordDeletedAt || record.inventoryDeletedAt || "";
const disposedDate = (record: ArchivalRecord) => disposedTimestamp(record).slice(0, 10);

const formatDate = (value: string) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX") : "Sin registro";
const sectionName = (id: string) =>
  cadidoSections.find((item) => item.id === id)?.name ?? "Sin asignar";
const seriesName = (id: string) =>
  cadidoSeries.find((item) => item.id === id)?.name ?? "Sin asignar";

function Button({
  children,
  className = "",
  onClick,
  type = "button",
  helpTarget,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit";
  helpTarget?: string;
}) {
  return (
    <button className={`button ${className}`} onClick={onClick} type={type} data-concentration-help={helpTarget}>
      {children}
    </button>
  );
}

function AvailabilityBadge({ value }: { value: RecordAvailability | "Baja definitiva" }) {
  const uiLabel = useLocalizedLabels();
  return (
    <span className={`record-badge record-badge--${value === "En archivo" ? "green" : "wine"}`}>
      <span />
      {uiLabel(value)}
    </span>
  );
}

const accessLabels: Record<string, string> = { P: "Pública", C: "Confidencial", R: "Reservada" };
const traditionLabels: Record<string, string> = { ORIGINAL: "Original", COPIA: "Copia", AMBAS: "Original y copia" };
const topographicKeys = ["m", "n", "p"] as const;

function EditInventoryData({record, onCancel, onSave}: {
  record: ArchivalRecord;
  onCancel: () => void;
  onSave: (data: ConcentrationInventoryData) => Promise<void>;
}) {
  const uiLabel = useLocalizedLabels();
  const [data, setData] = useState<ConcentrationInventoryData>(record.concentrationData ?? {
    access: "", tradition: "", m: "", n: "", p: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const update = (key: keyof ConcentrationInventoryData, value: string) =>
    setData(current => ({ ...current, [key]: value }));
  const field = "grid gap-1 text-sm font-medium text-[#244f41]";
  const control = "w-full rounded-md border border-[#a9beb5] bg-[#fbfaf6] px-3 py-2";
  return (
    <section className="surface overflow-hidden rounded-xl" data-concentration-help="inventory-form">
      <div className="records-filter-head"><h3>{uiLabel("Datos del inventario ·")}{" "}{record.title}</h3></div>
      <form className="grid gap-4 p-5" onSubmit={async event => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        setError("");
        try { await onSave(data); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "No se pudieron guardar los datos."); }
        finally { setSaving(false); }
      }}>
        <div className="grid gap-3 sm:grid-cols-2" data-concentration-help="inventory-choices">
          <label className={field}>{uiLabel("Condiciones de acceso")}<select className={control} value={data.access} onChange={event => update("access", event.target.value)}>
              <option value="">{uiLabel("Pendiente")}</option>
              {Object.entries(accessLabels).map(([key, label]) => <option key={key} value={key}>{key} · {uiLabel(label)}</option>)}
            </select>
          </label>
          <label className={field}>{uiLabel("Tradición documental")}<select className={control} value={data.tradition} onChange={event => update("tradition", event.target.value)}>
              <option value="">{uiLabel("Pendiente")}</option>
              {Object.entries(traditionLabels).map(([key, label]) => <option key={key} value={key}>{uiLabel(label)}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="grid gap-3 rounded-lg border border-[#c8d4cc] p-3">
          <legend className="px-1 font-semibold">{uiLabel("Ubicación topográfica del formato")}</legend>
          <p className="text-sm"><strong>{uiLabel("Ubicación física registrada:")}</strong> {[record.archiveZone, record.room, locationSummary(record), record.position && `Posición ${record.position}`].filter(Boolean).join(" · ")}</p>
          <p className="text-sm">{uiLabel("Captura solo las casillas que correspondan según la nomenclatura de tu oficina.")}</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {topographicKeys.map(key => <label className={field} key={key}>{key.toUpperCase()}
              <input className={control} value={data[key]} maxLength={100} onChange={event => update(key, event.target.value)} />
            </label>)}
          </div>
        </fieldset>
        {error && <p role="alert" className="field-error">{uiLabel(error)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="button button--secondary" onClick={onCancel} disabled={saving}>{uiLabel("Cancelar")}</button>
          <button type="submit" className="button button--primary" disabled={saving}>{saving ? "Guardando…" : "Guardar datos"}</button>
        </div>
      </form>
    </section>
  );
}

function DisposedArchive({ initialSearch = "", records }: {
  initialSearch?: string;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const filtersId = useId();
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialSearch));
  const [search, setSearch] = useState(initialSearch);
  const [area, setArea] = useState("");
  const [section, setSection] = useState("");
  const [cadido, setCadido] = useState("");
  const [cadidoYear, setCadidoYear] = useState("");
  const [year,setYear]=useState("");
  const [exportOpen,setExportOpen]=useState(false);
  const [exportScope,setExportScope]=useState<"filtered"|"all">("filtered");
  const [exportBusy,setExportBusy]=useState(false);
  const [exportError,setExportError]=useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [recentOnly, setRecentOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedInventory, setExpandedInventory] = useState<string | null>(null);
  const pageSize = 5;

  const filtered = useMemo(() => {
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const groups = new Map<string, ArchivalRecord[]>();
    const seen = new Set<string>();
    for (const record of [...records].sort((a, b) => disposedTimestamp(b).localeCompare(disposedTimestamp(a)))) {
      const date = disposedDate(record);
      if (seen.has(record.id) || (area && record.areaId !== area) ||
        (section && record.cadidoSectionId !== section) || (cadido && record.cadidoCode !== cadido) ||
        (cadidoYear && record.cadidoYear !== cadidoYear) ||
        (year && date.slice(0,4)!==year) ||
        (from && (!date || date < from)) || (to && (!date || date > to)) ||
        !terms.every(term => [record.recordNumber, record.archiveClassificationCode,
          record.cadidoCode, record.cadidoSeriesName, record.title, record.description, areaName(record.areaId)]
          .some(value => value?.toLowerCase().includes(term)))) continue;
      seen.add(record.id);
      const id = record.cadidoSectionId + ":" + record.cadidoCode;
      const items = groups.get(id) ?? [];
      items.push(record);
      groups.set(id, items);
    }
    const matching = [...groups].map(([id, items]) => ({ id, header: items[0], records: items }));
    return recentOnly ? matching.slice(0,5) : matching;
  }, [records, search, area, section, cadido, cadidoYear, recentOnly, from, to, year]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const sections = new Map(records.map(record => [
    record.cadidoSectionId, record.cadidoSectionName || sectionName(record.cadidoSectionId),
  ]));
  const series = [...new Set(records.filter(record =>
    (!cadidoYear || record.cadidoYear === cadidoYear) && (!section || record.cadidoSectionId === section)
  ).map(record => record.cadidoCode))].sort();
  const editions = [...new Set(records.map(record => record.cadidoYear || "").filter(Boolean))].sort();
  const years=[...new Set(records.map(r=>disposedDate(r).slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse();
  const filteredIds=[...new Set(filtered.flatMap(group=>group.records.map(r=>r.id)))];
  const totalIds=new Set(records.map(r=>r.id)).size;
  const hasFilters = Boolean(search || area || section || cadido || cadidoYear || recentOnly || from || to || year);
  const download=async()=>{setExportBusy(true);setExportError("");try{await disposalApi.downloadArchive(exportScope==="all"?null:filteredIds);setExportOpen(false);}catch(e){setExportError(e instanceof Error?e.message:"No se pudo descargar el listado.");}finally{setExportBusy(false);}};

  const clear = () => {
    setSearch("");
    setArea("");
    setSection("");
    setCadido("");
    setCadidoYear("");
    setYear("");
    setRecentOnly(false);
    setFrom("");
    setTo("");
    setExpandedInventory(null);
    setPage(1);
  };

  return (
    <>
      <div className="records-page-heading">
        <div>
          <h2>{uiLabel("Expedientes dados de baja")}</h2>
          <p>{uiLabel("Consulta el historial por sección y serie documental.")}</p>
        </div>
        <div className="disposed-archive__heading-actions"><span className="access-chip"><Archive size={15} />{uiLabel("Series documentales")}</span><button type="button" className="button button--primary" disabled={!totalIds} onClick={()=>{setExportScope("filtered");setExportError("");setExportOpen(true);}}><Download size={16}/>{uiLabel("Descargar listado de bajas")}</button></div>
      </div>
      {exportOpen && <div className="modal-backdrop"><section className="modal disposed-export-modal" role="dialog" aria-modal="true" aria-labelledby="disposed-export-title"><h3 id="disposed-export-title">{uiLabel("Descargar listado de bajas")}</h3><p>{uiLabel("Elige el alcance del listado Excel. Se incluyen todas las páginas de la selección.")}</p><label><input type="radio" name="disposed-export" checked={exportScope==="filtered"} onChange={()=>setExportScope("filtered")} disabled={exportBusy}/> {uiLabel("Resultados filtrados")} · {filteredIds.length} {uiLabel("expedientes")}</label><label><input type="radio" name="disposed-export" checked={exportScope==="all"} onChange={()=>setExportScope("all")} disabled={exportBusy}/> {uiLabel("Historial completo")} · {totalIds} {uiLabel("expedientes")}</label>{exportError&&<p role="alert">{exportError}</p>}<div className="disposed-archive__heading-actions"><button className="button button--secondary" disabled={exportBusy} onClick={()=>setExportOpen(false)}>{uiLabel("Cancelar")}</button><button className="button button--primary" disabled={exportBusy||!(exportScope==="all"?totalIds:filteredIds.length)} onClick={()=>void download()}><Download size={16}/>{uiLabel("Descargar Excel")}</button></div></section></div>}
      <section className="surface records-table-card disposed-archive">
        <div className="records-filter-head disposed-archive__head">
          <div>
            <h3>{uiLabel("Búsqueda por sección y serie")}</h3>
            <p>{uiLabel("Series ordenadas por la baja más reciente.")}</p>
          </div>
          <button type="button" className="button button--secondary" aria-expanded={filtersOpen}
            aria-controls={filtersId} onClick={() => setFiltersOpen(open => !open)}>
            <SlidersHorizontal size={16} />{uiLabel("Filtros")}
            {hasFilters && <span className="disposed-archive__filter-active" aria-label={uiLabel("Filtros activos")} />}
            <ChevronDown size={16} className={filtersOpen ? "is-expanded" : ""} />
          </button>
        </div>
        <form id={filtersId} className="disposed-archive__filters" hidden={!filtersOpen}
          onSubmit={event => {
            event.preventDefault();
            setPage(1);
            setExpandedInventory(filtered[0]?.id ?? null);
          }}>
          <label className="disposed-archive__select-label">
            <span>{uiLabel("Sección")}</span>
            <span className="filter-select">
              <select value={section} onChange={event => {
                setSection(event.target.value);
                setCadido("");
                setPage(1);
              }}>
                <option value="">{uiLabel("Todas")}</option>
                {[...sections.keys()].sort().map(id => <option key={id} value={id}>{sections.get(id)}</option>)}
              </select>
            </span>
          </label>
          <label className="disposed-archive__select-label">
            <span>{uiLabel("Serie")}</span>
            <span className="filter-select">
              <select value={cadido} onChange={event => { setCadido(event.target.value); setPage(1); }}>
                <option value="">{uiLabel("Todas")}</option>
                {series.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </span>
          </label>
          <label className="disposed-archive__select-label">
            <span>{uiLabel("Área")}</span>
            <span className="filter-select">
              <select value={area} onChange={event => { setArea(event.target.value); setPage(1); }}>
                <option value="">{uiLabel("Todas")}</option>
                {areas.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </span>
          </label>
          <label className="disposed-archive__select-label">
            <span>{uiLabel("Edición CADIDO")}</span>
            <span className="filter-select">
              <select value={cadidoYear} onChange={event => {
                setCadidoYear(event.target.value);
                setCadido("");
                setPage(1);
              }}>
                <option value="">{uiLabel("Todas")}</option>
                {editions.map(year => <option key={year} value={year}>{year}</option>)}
              </select>
            </span>
          </label>
          <label className="disposed-archive__select-label"><span>{uiLabel("Año de baja")}</span><span className="filter-select"><select value={year} onChange={e=>{setYear(e.target.value);setPage(1);}}><option value="">{uiLabel("Todos los años")}</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></span></label>
          <label className="filter-date">{uiLabel("Desde")}
            <input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} />
          </label>
          <label className="filter-date">{uiLabel("Hasta")}
            <input type="date" value={to} onChange={event => { setTo(event.target.value); setPage(1); }} />
          </label>
          <label className="search-box">
            <Search size={17} />
            <input type="search" value={search}
              onChange={event => { setSearch(event.target.value); setPage(1); }}
              aria-label={uiLabel("Buscar por número de expediente, asunto o código CADIDO")}
              placeholder={uiLabel("Expediente, asunto o código CADIDO")} />
          </label>
          <label className="disposed-archive__recent">
            <input type="checkbox" checked={recentOnly}
              onChange={event => { setRecentOnly(event.target.checked); setPage(1); }} />
            {uiLabel("Solo las cinco series más recientes")}
          </label>
          <div className="disposed-archive__actions">
            <button type="button" className="button button--secondary" disabled={!hasFilters} onClick={clear}>
              <FilterX size={16} />{uiLabel("Limpiar")}
            </button>
            <button type="submit" className="button button--primary"><Search size={16} />{uiLabel("Buscar")}</button>
          </div>
          {from && to && from > to && <p role="alert" className="field-error">{uiLabel("La fecha inicial debe ser anterior o igual a la final.")}</p>}
        </form>
        <div className="disposed-archive__series">
          {visible.map(({ id, header, records: items }, index) => {
            const expanded = expandedInventory === id;
            const regionId = `${filtersId}-series-${index}`;
            return (
              <article className="disposed-archive__series-card" key={id}>
                <button type="button" className="disposed-archive__series-toggle" aria-expanded={expanded}
                  aria-controls={regionId} onClick={() => setExpandedInventory(expanded ? null : id)}>
                  <span className="disposed-archive__series-name">
                    <FolderTree size={18} />
                    <span>
                      <strong>{header.cadidoSeriesName || header.cadidoCode}</strong>
                      <small>{header.cadidoSectionName || sectionName(header.cadidoSectionId)}</small>
                    </span>
                  </span>
                  <span className="disposed-archive__series-meta">
                    <span className="cadido-code">{header.cadidoCode}</span>
                    <span>{uiLabel("Fecha más reciente")} · {formatDate(disposedDate(header))}</span>
                    <span>{items.length} {uiLabel(items.length === 1 ? "expediente" : "expedientes")}</span>
                  </span>
                  <AvailabilityBadge value="Baja definitiva" />
                  <ChevronDown size={18} className={expanded ? "is-expanded" : ""} />
                </button>
                <div id={regionId} hidden={!expanded}>
                  {expanded && <DisposedRecords records={items} />}
                </div>
              </article>
            );
          })}
          {!visible.length && (
            <div className="empty-state">
              <Archive size={30} />
              <strong>{uiLabel("No encontramos series con expedientes dados de baja")}</strong>
              {hasFilters && <button type="button" className="text-button" onClick={clear}>{uiLabel("Limpiar filtros")}</button>}
            </div>
          )}
        </div>
        <div className="pagination">
          <span>{uiLabel("Mostrando series")}{" "}{visible.length ? (currentPage - 1) * pageSize + 1 : 0}–
            {Math.min(currentPage * pageSize, filtered.length)}{" "}{uiLabel("de")}{" "}{filtered.length}
          </span>
          <div>
            <button
              aria-label={uiLabel("Página anterior")}
              disabled={currentPage === 1}
              onClick={() => setPage(currentPage - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>{uiLabel("Página")}{" "}{currentPage}{" "}{uiLabel("de")}{" "}{pageCount}
            </span>
            <button
              aria-label={uiLabel("Página siguiente")}
              disabled={currentPage === pageCount}
              onClick={() => setPage(currentPage + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

function DisposedRecords({ records }: { records: ArchivalRecord[] }) {
  const uiLabel = useLocalizedLabels();
  return <table className="data-table disposed-archive__records">
    <thead><tr>
      {["Expediente", "Unidad administrativa", "Generado por", "Fecha de elaboración", "Folios", "Estado"].map(label =>
        <th key={label} scope="col">{uiLabel(label)}</th>
      )}
    </tr></thead>
    <tbody>{records.map(record => {
      const reference = [record.archiveClassificationCode, record.recordNumber]
        .filter((value, index, values) => value && values.indexOf(value) === index).join(" · ");
      return <tr key={record.id}>
        <td><strong>{record.title || uiLabel("Expediente sin título")}</strong><small>{reference}</small></td>
        <td>{record.administrativeUnit || record.areaName || areaName(record.areaId)}</td>
        <td>{record.createdByName || "—"}</td>
        <td>{formatDate(record.inventoryDate)}</td>
        <td>{record.foliosCount || "—"}</td>
        <td><AvailabilityBadge value="Baja definitiva" /></td>
      </tr>;
    })}</tbody>
  </table>;
}

function DetailField({ label, value }: { label: string; value?: string }) {
  return (
    <div className="detail-field">
      <span>{label}</span>
      <strong>{value || "Sin registro"}</strong>
    </div>
  );
}

function DetailSection({
  children,
  icon,
  title,
  helpTarget,
}: {
  children: ReactNode;
  icon: ReactNode;
  title: string;
  helpTarget: string;
}) {
  return (
    <section className="record-detail-group" data-concentration-help={helpTarget}>
      <h3>
        {icon}
        {title}
      </h3>
      <div>{children}</div>
    </section>
  );
}

function ConcentrationDetail({
  disposed,
  canEditLocation,
  canViewSketch,
  onBack,
  onEditLocation,
  onEditInventoryData,
  record,
}: {
  disposed: boolean;
  canEditLocation: boolean;
  canViewSketch: boolean;
  onBack: () => void;
  onEditLocation: () => void;
  onEditInventoryData: () => void;
  record: ArchivalRecord;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="record-detail-page">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel("Volver al listado")}</button>
      <div className="surface record-detail-hero concentration-detail-hero">
        <div className="record-detail-hero__icon">
          <Archive size={24} />
        </div>
        <div>
          <h2 data-tour-context="Detalle de expediente en Concentración">{record.title}</h2>
          <span className="block break-words text-xs font-normal text-[#52605a]">{[record.archiveClassificationCode, record.recordNumber].filter((value, index, values) => value && values.indexOf(value) === index).join(" · ")}</span>
          <p>
            {areaName(record.areaId)}
          </p>
        </div>
        <div className="record-detail-hero__status">
          <span className="record-badge record-badge--green">
            <span />
            {disposed ? "Historial de bajas" : "Archivo de concentración"}
          </span>
          <AvailabilityBadge value={disposed ? "Baja definitiva" : record.availability} />
        </div>
        {canEditLocation && (
          <Button className="button--primary" onClick={onEditLocation} helpTarget="edit-location">
            <MapPin size={16} />{uiLabel("Editar ubicación")}</Button>
        )}
      </div>

      <div className="record-detail-grid concentration-detail-grid">
        <DetailSection icon={<Files size={17} />} title={uiLabel("Identificación documental")} helpTarget="identification">
          <DetailField label={uiLabel("Unidad administrativa")} value={record.administrativeUnit} />
          <DetailField label={uiLabel("Área generadora")} value={areaName(record.areaId)} />
          <DetailField label={uiLabel("Responsable del área")} value={record.responsible} />
          <DetailField label={uiLabel("Fondo documental")} value={record.fund} />
          <DetailField label={uiLabel("Número de expediente")} value={record.recordNumber} />
          <DetailField label={uiLabel("Título o asunto")} value={record.title} />
          <DetailField label={uiLabel("Descripción")} value={record.description} />
          <DetailField label={uiLabel("Observaciones")} value={record.observations} />
        </DetailSection>
        <DetailSection icon={<FolderTree size={17} />} title={uiLabel("Clasificación CADIDO")} helpTarget="classification">
          <DetailField label={uiLabel("Sección documental")} value={sectionName(record.cadidoSectionId)} />
          <DetailField label={uiLabel("Serie documental")} value={seriesName(record.cadidoSeriesId)} />
          <DetailField label={uiLabel("Código de clasificación archivística")} value={record.archiveClassificationCode || record.cadidoCode} />
          <DetailField label={uiLabel("Soporte documental")} value={record.supportType} />
          <DetailField label={uiLabel("Valor documental")} value={record.documentaryValues.join(", ")} />
        </DetailSection>
        <DetailSection icon={<CalendarDays size={17} />} title={uiLabel("Fechas y vigencias")} helpTarget="dates">
          <DetailField label={uiLabel("Fecha de apertura")} value={formatDate(record.openDate)} />
          <DetailField label={uiLabel("Fecha de cierre")} value={formatDate(record.closeDate)} />
          <DetailField label={uiLabel("Vigencia en trámite")} value={`${record.currentValidity} años`} />
          <DetailField
            label={uiLabel("Vigencia en concentración")}
            value={`${record.concentrationValidity} años`}
          />
          <DetailField label={uiLabel("Vigencia total")} value={`${record.totalValidity} años`} />
          <DetailField label={uiLabel("Etapa archivística")} value={uiLabel(record.stage)} />
        </DetailSection>
        <DetailSection icon={<MapPin size={17} />} title={uiLabel("Ubicación física completa")} helpTarget="storage">
          <DetailField label={uiLabel("Archivo o zona")} value={record.archiveZone} />
          <DetailField label={uiLabel("Sala")} value={record.room} />
          <DetailField label={uiLabel("Ubicación exacta")} value={locationSummary(record)} />
          <DetailField label={uiLabel("Posición u orden")} value={record.position} />
          <DetailField label={uiLabel("Caja")} value={record.locationBox} />
          <DetailField label={uiLabel("Observaciones")} value={record.locationNotes} />
        </DetailSection>
        <DetailSection icon={<FileCheck2 size={17} />} title={uiLabel("Transferencia aceptada")} helpTarget="transfer">
          <DetailField label={uiLabel("Fecha de transferencia")} value={formatDate(record.transferDate)} />
          <DetailField
            label={uiLabel("Fecha de aceptación")}
            value={formatDate(record.transferAcceptedDate)}
          />
          <DetailField label={uiLabel("Resultado")} value="Aceptada administrativamente" />
        </DetailSection>
        <DetailSection icon={<FileCheck2 size={17} />} title={uiLabel("Datos del inventario de Concentración")} helpTarget="inventory">
          <DetailField label={uiLabel("Condiciones de acceso")} value={uiLabel(accessLabels[record.concentrationData?.access ?? ""] || "Pendiente")} />
          <DetailField label={uiLabel("Tradición documental")} value={uiLabel(traditionLabels[record.concentrationData?.tradition ?? ""] || "Pendiente")} />
          {topographicKeys.map(key => <DetailField key={key} label={`Ubicación · ${key.toUpperCase()}`} value={record.concentrationData?.[key] || "—"} />)}
          {canEditLocation && record.receptionConfirmed && (
            <Button className="button--secondary" onClick={onEditInventoryData} helpTarget="edit-inventory"><Pencil size={15} />{" "}{uiLabel("Editar datos")}</Button>
          )}
        </DetailSection>
        <DetailSection icon={<Truck size={17} />} title={uiLabel("Seguimiento de recepción física")} helpTarget="receipt">
          <DetailField label={uiLabel("Fecha de recepción")} value={formatDate(record.receptionDate)} />
          <DetailField label={uiLabel("Recibió")} value={record.receptionResponsible} />
          <DetailField label={uiLabel("Seguimiento")} value={record.receptionNotes} />
          <DetailField
            label={uiLabel("Estado de recepción")}
            value={
              record.receptionDate ? "Recepción física registrada" : "Pendiente de registro físico"
            }
          />
        </DetailSection>
        {canViewSketch && (
          <DetailSection icon={<MapPin size={17} />} title={uiLabel("Croquis de ubicación")} helpTarget="sketch">
            <div className="col-span-full grid min-w-0 gap-2">
              {record.shelf && record.level && record.physicalSection ? (
                <>
                  <p className="text-sm">{[record.archiveZone, record.room, locationSummary(record)].filter(Boolean).join(" · ")}</p>
                  <LocationShelf level={record.level} section={record.physicalSection} />
                </>
              ) : <p className="text-sm">{uiLabel("El expediente aún no tiene estante, nivel y sección registrados.")}</p>}
            </div>
          </DetailSection>
        )}
      </div>

      {disposed ? (
        <div className="availability-panel availability-panel--loaned">
          <Archive size={20} />
          <div><span>{uiLabel("Estado archivístico")}</span><strong>{uiLabel("Baja definitiva")}</strong>
            <p>{uiLabel("Registrada el")}{" "}{formatDate(disposedDate(record))}{uiLabel(". Se conserva la ficha y la última ubicación registrada.")}</p></div>
        </div>
      ) : (
        <div
          className={`availability-panel availability-panel--${record.availability === "En archivo" ? "available" : "loaned"}`}
        >
          {record.availability === "En archivo" ? <ShieldCheck size={20} /> : <Clock3 size={20} />}
          <div>
            <span>{uiLabel("Disponibilidad física")}</span>
            <strong>{uiLabel(record.availability)}</strong>
            <p>
              {record.availability === "En archivo"
                ? "El expediente se encuentra disponible en la ubicación registrada."
                : "El expediente tiene un préstamo activo. La etapa archivística permanece en concentración."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function LocationField({
  children,
  error,
  label,
  required,
}: {
  children: ReactNode;
  error?: string;
  label: string;
  required?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <label className={`form-field ${error ? "has-error" : ""}`}>
      <span>
        {label}
        {required && <b>*</b>}
      </span>
      {children}
      {error && <small className="field-error">{uiLabel(error)}</small>}
    </label>
  );
}

function EditLocation({
  onCancel,
  onSave,
  record,
}: {
  onCancel: () => void;
  onSave: (record: ArchivalRecord) => void;
  record: ArchivalRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const [form, setForm] = useState({ ...record });
  const physicalRooms=usePhysicalRooms();
  const currentShelf=physicalRooms.rooms.find(room=>roomId(room)===roomId(form))?.shelves[form.shelf];
  const valid=hasPhysicalAddress(physicalRooms.rooms,form);
  const update = (field: keyof ArchivalRecord, value: string) => {
    setForm(current=>({...current,[field]:value}));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    onSave({ ...form, stage: "Archivo de concentración" });
  };

  return (
    <div className="record-form-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onCancel}>
            <ArrowLeft size={17} />{uiLabel("Volver al detalle")}</button>
          <h2>{uiLabel("Editar ubicación")}</h2>
          <p>{record.recordNumber}{" "}{uiLabel("· La etapa archivística no será modificada.")}</p>
        </div>
        <span className="record-mode">
          <MapPin size={16} />{uiLabel("Ubicación física")}</span>
      </div>
      <form className="surface concentration-location-form" onSubmit={submit}>
        <div className="step-heading">
          <span>
            <Warehouse size={21} />
          </span>
          <div>
            <h3>{uiLabel("Ubicación en archivo de concentración")}</h3>
            <p>{uiLabel("Actualiza únicamente los datos necesarios para localizar físicamente el expediente.")}</p>
          </div>
        </div>
        <div className="concept-warning">
          <ShieldCheck size={17} />
          <span>
            <strong>{uiLabel("Etapa protegida:")}</strong>{" "}{uiLabel("editar la ubicación no cambia la etapa ni la disponibilidad del expediente.")}</span>
        </div>
        <div className="location-layout">
          <div className="record-form-grid">
            <PhysicalLocationFields rooms={physicalRooms.rooms} value={form}
              disabled={physicalRooms.loading||Boolean(physicalRooms.error)}
              onChange={address=>setForm(current=>({...current,...address}))}/>
            {physicalRooms.error&&<p className="field-error" role="alert">{physicalRooms.error}</p>}
            <LocationField label={uiLabel("Posición u orden")}>
              <input
                value={form.position}
                onChange={(event) => update("position", event.target.value.toUpperCase())}
                placeholder={uiLabel("Ej. C-04")}
              />
            </LocationField>
            <LocationField label={uiLabel("Caja")}>
              <input
                value={form.locationBox}
                onChange={(event) => update("locationBox", event.target.value)}
              />
            </LocationField>
            <LocationField label={uiLabel("Observaciones")}>
              <textarea
                rows={3}
                value={form.locationNotes}
                onChange={(event) => update("locationNotes", event.target.value)}
              />
            </LocationField>
          </div>
          {currentShelf&&<LocationShelf level={form.level} section={form.physicalSection} levels={currentShelf}/>}
        </div>
        <div className="location-summary">
          <MapPin size={18} />
          <span>
            <small>{uiLabel("Posición seleccionada")}</small>
            <strong>{locationSummary(form)}</strong>
          </span>
        </div>
        <div className="concentration-location-form__footer">
          <Button className="button--secondary" onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <button className="button button--primary" type="submit" disabled={!valid}>
            <Check size={17} />{uiLabel("Guardar ubicación")}</button>
        </div>
      </form>
    </div>
  );
}

export default function ConcentrationPanel({
  disposed = false,
  initialSearch = "",
  currentUser,
  onRecordsChange,
  permissions,
  records,
  role,
}: {
  disposed?: boolean;
  initialSearch?: string;
  currentUser: UserRecord;
  onRecordsChange: (records: ArchivalRecord[]) => void;
  permissions: string[];
  records: ArchivalRecord[];
  role: Role;
}) {
  const [view, setView] = useState<PanelView>("list");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailLocked = (record: ArchivalRecord) => !disposed && (
    record.detailLocked || (role !== "Administrador / Coordinador" && record.availability === "Prestado")
  );
  const selected = records.find(record => record.id === selectedId && !detailLocked(record));
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!message) return;
    const timer=window.setTimeout(()=>setMessage(""),4000);
    return ()=>window.clearTimeout(timer);
  },[message]);
  const concentrationRecords = records.filter((record) => {
    if (record.stage !== "Archivo de concentración") return false;
    if (
      role === "Administrador / Coordinador" ||
      role === "Encargado de préstamos / Control archivístico"
    )
      return true;
    if (role === "Encargado de área") return record.areaId === currentUser.areaId;
    return record.createdBy === currentUser.id;
  });
  const canEditLocation =
    !disposed && Boolean(currentUser.areaId) && currentUser.areaActive !== false && role === "Administrador / Coordinador" &&
    permissions.includes("update-location");
  const canViewDetail = disposed || permissions.includes("view-records");

  const saveLocation = async (record: ArchivalRecord) => {
    try {
      const saved=await concentrationApi.saveLocation(record);
      onRecordsChange(records.map(item=>item.id===saved.id?saved:item));
      setView("detail");
      setMessage("Ubicación física actualizada correctamente.");
    } catch(error) {
      const message=error instanceof Error?error.message:"No fue posible guardar la ubicación.";
      setMessage(message);
      window.alert(message);
    }
  };

  const openInventoryData = (record: ArchivalRecord) => {
    setSelectedId(record.id);
    setView("inventory-data");
  };

  const canEditSelected = canEditLocation && selected?.availability !== "Prestado";

  if (view === "inventory-data" && selected && canEditSelected)
    return (
      <EditInventoryData key={selected.id} record={selected} onCancel={() => setView("detail")}
        onSave={async data => {
          const concentrationData = await concentrationApi.saveInventoryData(selected.id, data);
          const updated = { ...selected, concentrationData };
          onRecordsChange(records.map(record => record.id === updated.id ? { ...record, concentrationData } : record));
          setMessage("Datos del inventario actualizados.");
          setView("detail");
        }} />
    );

  if (view === "location" && selected && canEditSelected)
    return (
      <EditLocation onCancel={() => setView("detail")} onSave={saveLocation} record={selected} />
    );

  if (selected && (view === "detail" || view === "location" || view === "inventory-data"))
    return (
      <>
        {message && (
          <div className="toast record-toast">
            <Check size={18} />
            {message}
          </div>
        )}
        <ConcentrationDetail
          disposed={disposed}
          canViewSketch={role === "Administrador / Coordinador" || role === "Encargado de préstamos / Control archivístico"}
          canEditLocation={canEditSelected}
          onBack={() => {
            setSelectedId(null);
            setView("list");
          }}
          onEditLocation={() => setView("location")}
          onEditInventoryData={() => openInventoryData(selected)}
          record={selected}
        />
      </>
    );

  if(!disposed){
    const canSupervise=role==="Administrador / Coordinador"||role==="Encargado de préstamos / Control archivístico";
    const openRecord=(record:ArchivalRecord,mode:PanelView)=>{
      if(detailLocked(record))return;
      setSelectedId(record.id);setView(mode);
    };
    return <ConcentrationDirectory records={concentrationRecords} initialSearch={initialSearch}
      canEdit={canEditLocation} canFilterArea={canSupervise} canFilterOwner={canSupervise||role==="Encargado de área"}
      onView={canViewDetail?record=>openRecord(record,"detail"):undefined}
      isLocked={detailLocked}
      actions={record=><RowActionsMenu label={`Acciones para ${record.recordNumber}`} width={178} actions={[
        ...(canViewDetail?[{label:"Ver detalle",icon:<Files size={16}/>,onSelect:()=>openRecord(record,"detail")}]:[]),
        ...(canEditLocation&&record.availability!=="Prestado"&&record.receptionConfirmed?
          [{label:"Completar datos del inventario",icon:<Pencil size={15}/>,onSelect:()=>openInventoryData(record)}]:[]),
        ...(canEditLocation&&record.availability!=="Prestado"?
          [{label:"Editar ubicación",icon:<MapPin size={15}/>,onSelect:()=>openRecord(record,"location")}]:[]),
      ]}/>}/>;
  }

  return <DisposedArchive initialSearch={initialSearch} records={concentrationRecords} />;
}
