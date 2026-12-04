import { useLocalizedLabels } from "./interfaceLabels";
import { FormEvent, Fragment, ReactNode, useEffect, useMemo, useState } from "react";
import {
  Archive,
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
  Truck,
  Warehouse,
} from "lucide-react";
import ConcentrationDirectory from "./ConcentrationDirectory";
import RowActionsMenu from "./RowActionsMenu";
import { Role, UserRecord, areaName, areas } from "./data";
import { concentrationApi } from "./api";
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

const disposedDate = (record: ArchivalRecord) => record.recordDeletedAt?.slice(0, 10) || "";
const concentrationDate = (record: ArchivalRecord) => record.receptionDate || record.transferDate || record.inventoryDate || "";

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

function ConcentrationList({
  disposed,
  initialSearch = "",
  canEditLocation,
  canViewDetail,
  onEditInventoryData,
  onEditLocation,
  onView,
  records,
}: {
  disposed: boolean;
  initialSearch?: string;
  canEditLocation: boolean;
  canViewDetail: boolean;
  onEditInventoryData: (record: ArchivalRecord) => void;
  onEditLocation: (record: ArchivalRecord) => void;
  onView: (record: ArchivalRecord) => void;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState(initialSearch);
  const [area, setArea] = useState("");
  const [section, setSection] = useState("");
  const [cadido, setCadido] = useState("");
  const [cadidoYear, setCadidoYear] = useState("");
  const [availability, setAvailability] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [recentOnly, setRecentOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [expandedInventory, setExpandedInventory] = useState<string | null>(null);
  const pageSize = 5;

  const recordDate = disposed ? disposedDate : concentrationDate;
  const filtered = useMemo(() => {
    const terms = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const groups = new Map<string, ArchivalRecord[]>();
    const seen = new Set<string>();
    for (const record of [...records].sort((a, b) => recordDate(b).localeCompare(recordDate(a)))) {
      const date = recordDate(record);
      if (seen.has(record.id) || (area && record.areaId !== area) ||
        (section && record.cadidoSectionId !== section) || (cadido && record.cadidoCode !== cadido) ||
        (cadidoYear && record.cadidoYear !== cadidoYear) ||
        (availability && record.availability !== availability) ||
        (from && (!date || date < from)) || (to && (!date || date > to)) ||
        !terms.every(term => [record.inventoryId, record.recordNumber, record.archiveClassificationCode,
          record.cadidoCode, record.cadidoSeriesName, record.title, record.description, areaName(record.areaId)]
          .some(value => value?.toLowerCase().includes(term)))) continue;
      seen.add(record.id);
      const id = record.cadidoSectionId + ":" + record.cadidoCode;
      const items = groups.get(id) ?? [];
      items.push(record);
      groups.set(id, items);
    }
    const matching = [...groups].map(([id, items]) => {
      const inventories = new Map<string, ArchivalRecord[]>();
      for (const record of items) {
        const key = record.inventoryId || record.id;
        const inventory = inventories.get(key) ?? [];
        inventory.push(record);
        inventories.set(key, inventory);
      }
      return { id, header: items[0], records: items, inventories: [...inventories] };
    });
    return recentOnly ? matching.slice(0,5) : matching;
  }, [recordDate, records, search, area, section, cadido, cadidoYear, availability, recentOnly, from, to]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const hasFilters = Boolean(search || area || section || cadido || cadidoYear || availability || recentOnly || from || to);

  const clear = () => {
    setSearch("");
    setArea("");
    setSection("");
    setCadido("");
    setCadidoYear("");
    setAvailability("");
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
          <h2>{disposed ? uiLabel("Expedientes dados de baja") : "Archivo de concentración"}</h2>
          <p>{disposed ? "Consulta el historial por sección y serie documental." : "Consulta los expedientes transferidos agrupados por sección y serie documental."}</p>
        </div>
        <span className="access-chip">
          <Archive size={15} />{uiLabel("Series documentales")}</span>
      </div>
      <section className="surface records-table-card concentration-table-card">
        <div className="records-filter-head">
          <div>
            <h3>{uiLabel("Búsqueda por sección y serie")}</h3>
            <p>{disposed ? "Series ordenadas por la baja más reciente." : "Series ordenadas por la recepción más reciente."}</p>
          </div>
          {!disposed && <div className="availability-key">
            <span>{uiLabel("Disponibilidad:")}</span>
            <AvailabilityBadge value="En archivo" />
            <AvailabilityBadge value="Prestado" />
          </div>}
        </div>
        <div className="concentration-filters">
          <label className="filter-select"><select aria-label={uiLabel("Filtrar por sección")} value={section}
            onChange={event => { setSection(event.target.value); setCadido(""); setPage(1); }}>
            <option value="">{uiLabel("Todas las secciones")}</option>
            {[...new Set(records.map(record => record.cadidoSectionId))].sort().map(id =>
              <option key={id} value={id}>{id} · {sectionName(id)}</option>)}
          </select></label>
          <label className="filter-select">
            <select
              aria-label={uiLabel("Filtrar por serie")}
              onChange={(event) => {
                setCadido(event.target.value);
                setPage(1);
              }}
              value={cadido}
            >
              <option value="">{uiLabel("Todas las series")}</option>
              {[...new Set(records.filter(r=>(!cadidoYear||r.cadidoYear===cadidoYear)&&(!section||r.cadidoSectionId===section)).map(r=>r.cadidoCode))].sort().map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <select
              aria-label={uiLabel("Filtrar por área")}
              onChange={(event) => {
                setArea(event.target.value);
                setPage(1);
              }}
              value={area}
            >
              <option value="">{uiLabel("Todas las áreas")}</option>
              {areas.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select"><select aria-label={uiLabel("Filtrar por edición CADIDO")} value={cadidoYear} onChange={e=>{setCadidoYear(e.target.value);setCadido("");setPage(1);}}>
            <option value="">{uiLabel("Todas las ediciones CADIDO")}</option>
            {[...new Set(records.map(r=>r.cadidoYear).filter(Boolean))].sort().map(v=><option key={v} value={v}>{v}</option>)}
          </select></label>
          {!disposed && <label className="filter-select">
            <select
              aria-label={uiLabel("Filtrar por disponibilidad")}
              onChange={(event) => {
                setAvailability(event.target.value);
                setPage(1);
              }}
              value={availability}
            >
              <option value="">{uiLabel("Toda disponibilidad")}</option>
              <option value="En archivo">{uiLabel("En archivo")}</option>
              <option value="Prestado">{uiLabel("Prestado")}</option>
            </select>
          </label>}
          <div className="concentration-filters__secondary">
            <div className="concentration-filters__dates">
              <label className="filter-date">{uiLabel("Desde")}<input type="date" value={from} onChange={e => { setFrom(e.target.value); setPage(1); }} />
              </label>
              <label className="filter-date">{uiLabel("Hasta")}<input type="date" value={to} onChange={e => { setTo(e.target.value); setPage(1); }} />
              </label>
            </div>
            <div className="concentration-filters__actions">
              <label className="search-box">
                <Search size={17} />
                <input
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  aria-label={uiLabel("Buscar por número de expediente, asunto o código CADIDO")}
                  placeholder={uiLabel("Expediente, asunto o código CADIDO")}
                  value={search}
                />
              </label>
              <button className="clear-filters" disabled={!hasFilters} onClick={clear}>
                <FilterX size={16} />{uiLabel("Limpiar")}</button>
              <button className="button button--primary" onClick={() => { setPage(1); setExpandedInventory(filtered[0]?.id ?? null); }}>
                <Search size={16} />{uiLabel("Buscar")}</button>
            </div>
          </div>
        </div>
        <div className="concentration-quick-access">
          <button
            className={`button button--secondary ${recentOnly ? "is-active" : ""}`}
            aria-pressed={recentOnly}
            onClick={() => {
              setRecentOnly(value => !value);
              setPage(1);
            }}
          >
            <Clock3 size={16} />{uiLabel("Solo las cinco series más recientes")}</button>
        </div>
        {from && to && from > to && <p role="alert" className="field-error">{uiLabel("La fecha inicial debe ser anterior o igual a la final.")}</p>}
        <div className="table-scroll">
          <table className="data-table concentration-table concentration-inventory-table">
            <thead>
              <tr>
                <th>{uiLabel("Serie documental")}</th>
                <th>{uiLabel("Sección")}</th>
                <th>{uiLabel("Código CADIDO")}</th>
                <th>{uiLabel("Fecha más reciente")}</th>
                <th>{uiLabel("Expedientes")}</th>
                <th>{disposed ? uiLabel("Estado") : "Disponibilidad"}</th>
                <th className="align-right">{uiLabel("Ver archivos")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ id, header, records: items, inventories }) => {
                const expanded = expandedInventory === id;
                const onLoan = items.filter((record) => record.availability === "Prestado").length;
                const availabilityLabel = disposed ? "Baja definitiva" : onLoan === 0
                  ? "Todos en archivo"
                  : onLoan === items.length ? "Todos prestados" : `${onLoan} prestados de ${items.length}`;
                return (
                  <Fragment key={id}>
                    <tr className={expanded ? "concentration-inventory-row is-expanded" : "concentration-inventory-row"}>
                      <td>
                        <button
                          type="button"
                          className="record-number-link concentration-inventory-toggle"
                          aria-expanded={expanded}
                          aria-controls={`concentration-inventory-${id}`}
                          onClick={() => {
                            setExpandedInventory(expanded ? null : id);
                            }}
                        >
                          <FolderTree size={17} />
                          <span><strong>{header.cadidoSeriesName || header.cadidoCode}</strong><span className="block break-words text-xs font-normal text-[#52605a]">{header.cadidoCode}</span></span>
                          <ChevronDown size={16} className={expanded ? "is-expanded" : ""} />
                        </button>
                      </td>
                      <td>{sectionName(header.cadidoSectionId)}</td>
                      <td><span className="cadido-code">{header.cadidoCode}</span></td>
                      <td>{formatDate(recordDate(header))}</td>
                      <td>{items.length}</td>
                      <td>{availabilityLabel}</td>
                      <td className="align-right">
                        <button type="button" className="button button--secondary concentration-expand-button"
                          aria-expanded={expanded}
                          onClick={() => {
                            setExpandedInventory(expanded ? null : id);
                            }}>
                          {expanded ? "Ocultar archivos" : "Mostrar archivos"}
                          <ChevronDown size={16} className={expanded ? "is-expanded" : ""}/>
                        </button>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="concentration-inventory-detail-row">
                        <td colSpan={7} id={`concentration-inventory-${id}`}>
                          <div className="concentration-inventory-contents">
                            {inventories.map(([inventoryId, inventoryRecords]) => {
                              const titles = inventoryRecords.map(record => record.title || "Expediente sin título").join(" · ");
                              return (
                                <details key={inventoryId} className="mb-3 rounded-lg border border-[#c8d4cc] p-3" open={inventories.length === 1 || Boolean(search.trim())}>
                                  <summary className="cursor-pointer">
                                    <span className="inline-block max-w-[calc(100%_-_1.25rem)] align-middle">
                                      <strong className="block truncate text-sm font-semibold text-[#173c34]"
                                        title={titles}>
                                        {titles}
                                      </strong>
                                      <small className="mt-0.5 block text-[10px] font-normal text-[#687570]">
                                        {inventoryRecords[0].inventoryId || "Archivo sin identificador"} · {inventoryRecords.length} {inventoryRecords.length === 1 ? uiLabel("expediente") : uiLabel("expedientes")}
                                      </small>
                                    </span>
                                  </summary>
                                    <div className="table-scroll">
                                      <table className="data-table concentration-table concentration-expedient-table">
                                        <thead><tr>
                                          <th>{uiLabel("Asunto e identificación")}</th>
                                          <th>{disposed ? uiLabel("Estado") : "Disponibilidad"}</th>
                                          <th className="align-right">{uiLabel("Acciones")}</th>
                                        </tr></thead>
                                        <tbody>{inventoryRecords.map((record) => (
                                          <tr key={record.id}>
                                            <td>
                                              {canViewDetail ? (
                                                <button type="button" className="record-number-link" onClick={() => onView(record)}>
                                                  {record.title}
                                                </button>
                                              ) : <strong>{record.title}</strong>}
                                              <span className="block break-words text-xs font-normal text-[#52605a]">{[record.archiveClassificationCode, record.recordNumber].filter((value, index, values) => value && values.indexOf(value) === index).join(" · ")}</span>
                                            </td>
                                            <td><AvailabilityBadge value={disposed ? "Baja definitiva" : record.availability}/></td>
                                            <td>
                                              <RowActionsMenu
                                                label={`Acciones para ${record.recordNumber}`}
                                                width={178}
                                                actions={[
                                                  ...(canViewDetail ? [{
                                                    label: "Ver detalle",
                                                    icon: <Files size={16}/>,
                                                    onSelect: () => onView(record),
                                                  }] : []),
                                                  ...(canEditLocation && record.availability !== "Prestado" && record.receptionConfirmed ? [{
                                                    label: "Completar datos del inventario",
                                                    icon: <Pencil size={15}/>,
                                                    onSelect: () => onEditInventoryData(record),
                                                  }] : []),
                                                  ...(canEditLocation && record.availability !== "Prestado" ? [{
                                                    label: "Editar ubicación",
                                                    icon: <MapPin size={15}/>,
                                                    onSelect: () => onEditLocation(record),
                                                  }] : []),
                                                ]}
                                              />
                                            </td>
                                          </tr>
                                        ))}</tbody>
                                      </table>
                                    </div>
                                </details>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          {!visible.length && (
            <div className="empty-state">
              <Archive size={30}/>
              <strong>{uiLabel("No encontramos series de concentración")}</strong>
              <p>{uiLabel("Ajusta la búsqueda o limpia los filtros seleccionados.")}</p>
              {hasFilters && <button className="text-button" onClick={clear}>{uiLabel("Limpiar filtros")}</button>}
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

  return (
    <ConcentrationList
      disposed={disposed}
      initialSearch={initialSearch}
      onEditInventoryData={openInventoryData}
      canEditLocation={canEditLocation}
      canViewDetail={canViewDetail}
      onEditLocation={(record) => {
        setSelectedId(record.id);
        setView("location");
      }}
      onView={(record) => {
        if (!canViewDetail) return;
        setSelectedId(record.id);
        setView("detail");
      }}
      records={concentrationRecords}
    />
  );
}
