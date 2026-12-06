import { useLocalizedLabels } from "./interfaceLabels";
import { useLiveRevision } from "./liveEvents";
import { useEffect, useId, useState, type ReactNode } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Download, FileCheck2, FileText, FolderPlus, FolderTree, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { disposalApi, type DisposalDetail, type DisposalProposal, type DisposalRecord } from "./api";
import { fullName, type Role, type UserRecord } from "./data";
import type { ArchivalRecord } from "./records";
import RowActionsMenu from "./RowActionsMenu";
import ConcentrationPanel from "./ConcentrationPanel";
import { homeToday } from "./homePending";
import "./disposalProposal.css";

const statuses = {
  PROPUESTA: "Propuesta de baja",
  BAJA: "Baja definitiva",
  NO_PROCEDE: "No procede",
} as const;
const dateLabel = (value?: string | null) => value ? value.split("-").reverse().join("/") : "—";
const message = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

type DisposalTab = DisposalProposal["status"] | "available" | "mine";
const proposalTabs: {id: DisposalTab; label: string}[] = [
  { id: "available", label: "Expedientes disponibles" },
  { id: "PROPUESTA", label: "En propuesta" },
  { id: "BAJA", label: "Bajas definitivas" },
  { id: "NO_PROCEDE", label: "No procedieron" },
];

function AreaFilter({ records, area, onChange, placeholder }: {
  records: Pick<DisposalRecord, "areaId" | "areaName">[]; area: string; onChange: (area: string) => void; placeholder: string;
}) {
  const uiLabel = useLocalizedLabels();
  const choices = [...new Map(records.map(record => [record.areaId, record.areaName])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  return <label className="form-field max-w-xs"><span>{uiLabel("Área")}</span>
    <select value={area} onChange={event => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {choices.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select>
  </label>;
}

function RecordsTable({ records, selection, toggle, separateDocumentaryColumns = false }: {
  records: DisposalRecord[];
  selection?: Set<string>;
  separateDocumentaryColumns?: boolean;
  toggle?: (id: string) => void;
}) {
  const uiLabel = useLocalizedLabels();
  return <div className="table-scroll">
    <table className={`data-table proposal-records${separateDocumentaryColumns ? " proposal-records--documentary" : ""}`}>
      <thead><tr>
        {toggle && <th>{uiLabel("Elegir")}</th>}
        {["Expediente", "Clasificación",
          ...(separateDocumentaryColumns ? ["Sección documental", "Serie documental"] : []), "Área generadora", "Generado por", "Elaboración del inventario", "Cierre", "Vigencia total", "Fin de vigencia en Concentración"]
          .map(label => <th key={label} scope="col">{uiLabel(label)}</th>)}
      </tr></thead>
      <tbody>{records.map(record => {
        const checked = selection?.has(record.id) ?? false;
        return <tr key={record.id} className={toggle ? "expedient-pick-row" : undefined}
          data-selected={toggle && checked ? true : undefined}
          onClick={toggle ? event => {
            if (!(event.target instanceof Element) || event.target.closest("input")) return;
            toggle(record.id);
          } : undefined}>
          {toggle && <td><input type="checkbox" className="accent-[#205b4d]" checked={checked}
            aria-label={uiLabel("Seleccionar") + ` ${record.number} ${record.title}`}
            onChange={() => toggle(record.id)} /></td>}
          <td><strong>{record.title || record.number}</strong><small className="block">{record.number}</small></td>
          <td>{record.classification || record.code || "—"}</td>
          {separateDocumentaryColumns && <>
            <td>{record.section || "—"}</td>
            <td>{record.series || record.code || "—"}</td>
          </>}
          <td>{record.areaName || "—"}</td><td>{record.createdByName || "—"}</td>
          <td>{dateLabel(record.inventoryDate)}</td><td>{dateLabel(record.closed)}</td>
          <td>{record.retention || "—"}</td><td>{dateLabel(record.concentrationDueDate)}</td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

const disposalPageSize = 5;
const disposalPageCount = (total: number) => Math.max(1, Math.ceil(total / disposalPageSize));
const disposalPageOffset = (page: number) => (page - 1) * disposalPageSize;

function DisposalPagination({ page, total, onChange, proposals = false }: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  proposals?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  const pages = disposalPageCount(total);
  const start = total ? disposalPageOffset(page) + 1 : 0;
  const end = Math.min(disposalPageOffset(page) + disposalPageSize, total);
  return <footer className={`disposal-pagination${proposals ? " disposal-pagination--compact" : ""}`}>
    <span aria-live="polite">
      {uiLabel(proposals ? "Mostrando propuestas" : "Mostrando expedientes")} {start}–{end} {uiLabel("de")} {total}
    </span>
    <nav className="primary-builder__pagination" aria-label={uiLabel(proposals ? "Páginas de propuestas" : "Páginas de expedientes")}>
      <button type="button" aria-label={uiLabel("Página anterior")} disabled={page <= 1}
        onClick={() => onChange(page - 1)}><ChevronLeft size={16} /></button>
      <span aria-live="polite">{uiLabel("Página")} {page} {uiLabel("de")} {pages}</span>
      <button type="button" aria-label={uiLabel("Página siguiente")} disabled={page >= pages}
        onClick={() => onChange(page + 1)}><ChevronRight size={16} /></button>
    </nav>
  </footer>;
}

function DisposalDetailRecords({ records, children }: { records: DisposalRecord[]; children?: ReactNode }) {
  const [page, setPage] = useState(1);
  const currentPage = Math.min(page, disposalPageCount(records.length));
  const offset = disposalPageOffset(currentPage);
  return <>
    <RecordsTable records={records.slice(offset, offset + disposalPageSize)} separateDocumentaryColumns />
    {children}
    <DisposalPagination page={currentPage} total={records.length} onChange={setPage} />
  </>;
}

const emptyDisposalFilters = { search: "", area: "", year: "", from: "", to: "" };
type DisposalFilters = typeof emptyDisposalFilters;

const normalizeDisposalSearch = (value: string) =>
  value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");

function matchesDisposalFilters(filters: DisposalFilters, areaId: string, date: string, searchable: string) {
  if ((filters.area && areaId !== filters.area) ||
      (filters.year && date?.slice(0,4) !== filters.year) ||
      (filters.from && (!date || date < filters.from)) ||
      (filters.to && (!date || date > filters.to))) return false;
  const normalized = normalizeDisposalSearch(searchable);
  return normalizeDisposalSearch(filters.search).trim().split(/\s+/).every(term => normalized.includes(term));
}

function DisposalListFilters({ filters, onChange, areas, dates, id, open, proposal = false }: {
  filters: DisposalFilters;
  onChange: (value: DisposalFilters) => void;
  areas?: Pick<DisposalRecord, "areaId" | "areaName">[];
  dates: string[];
  id: string;
  open: boolean;
  proposal?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  const { search, area, year, from, to } = filters;
  const years = [...new Set(dates.filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date || '')).map(date => date.slice(0,4)))].sort((a,b)=>b.localeCompare(a));
  return <div id={id} data-disposal-tour={proposal ? "proposal-filters" : "available-filters"} hidden={!open}>
    <div className={`grid items-end gap-3 px-4 pb-4 sm:grid-cols-2 ${areas
      ? "xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
      : "xl:grid-cols-[repeat(4,minmax(0,1fr))_auto]"}`}>
      <label className="form-field"><span>{uiLabel(proposal ? "Buscar propuesta" : "Buscar expediente")}</span>
        <input type="search" placeholder={uiLabel(proposal ? "Folio, solicitante, sección o serie" : "Nombre o número de expediente")}
          value={search} onChange={event => onChange({ ...filters, search: event.target.value })} />
      </label>
      {areas && <AreaFilter records={areas} area={area} placeholder={uiLabel("Todas las áreas")}
        onChange={value => onChange({ ...filters, area: value })} />}
      <label className="form-field"><span>{uiLabel("Año")}</span>
        <select value={year} onChange={event => onChange({...filters,year:event.target.value})}>
          <option value="">{uiLabel("Todos los años")}</option>
          {years.map(value=><option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="form-field"><span>{uiLabel(proposal ? "Fecha de propuesta desde" : "Fecha de cierre desde")}</span>
        <input type="date" value={from} max={to || undefined}
          onChange={event => onChange({ ...filters, from: event.target.value })} />
      </label>
      <label className="form-field"><span>{uiLabel(proposal ? "Fecha de propuesta hasta" : "Fecha de cierre hasta")}</span>
        <input type="date" value={to} min={from || undefined}
          onChange={event => onChange({ ...filters, to: event.target.value })} />
      </label>
      <button type="button" className="button button--secondary justify-self-start" disabled={!Object.values(filters).some(Boolean)}
        onClick={() => onChange(emptyDisposalFilters)}>{uiLabel("Limpiar filtros")}</button>
    </div>
  </div>;
}

function AvailableRecords({ records, canFilterArea, filtersId, showFilters }: {
  records: DisposalRecord[]; canFilterArea: boolean; filtersId: string; showFilters: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  const [filters, setFilters] = useState(emptyDisposalFilters);
  const [page, setPage] = useState(1);
  const filtered = records.filter(record =>
    matchesDisposalFilters(filters, record.areaId, record.closed, [record.title, record.number].filter(Boolean).join(" ")));
  const currentPage = Math.min(page, disposalPageCount(filtered.length));
  const offset = disposalPageOffset(currentPage);

  return <>
    <DisposalListFilters filters={filters} onChange={value => { setFilters(value); setPage(1); }}
      dates={records.map(record=>record.closed)} areas={canFilterArea ? records : undefined} id={filtersId} open={showFilters} />
    {filtered.length
      ? <RecordsTable records={filtered.slice(offset, offset + disposalPageSize)} separateDocumentaryColumns />
      : <p className="p-4">{uiLabel("No hay expedientes disponibles que coincidan con los filtros.")}</p>}
    <DisposalPagination page={currentPage} total={filtered.length} onChange={setPage} />
  </>;
}

function NewProposal({ records, requester, chooseArea, busy, onSubmit, onBack }: {
  records: DisposalRecord[]; requester: string; chooseArea: boolean; busy: boolean; onSubmit: (ids: string[]) => void; onBack: () => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [area, setArea] = useState("");
  const [search, setSearch] = useState("");
  const [review, setReview] = useState(false);
  const query = search.trim().toLocaleLowerCase("es");
  const groups = new Map<string, DisposalRecord[]>();
  const chosen = records.filter(record => selected.has(record.id));
  for (const record of records) {
    if (chooseArea && record.areaId !== area) continue;
    if (query && ![record.number, record.title, record.classification, record.series, record.section]
      .some(value => value?.toLocaleLowerCase("es").includes(query))) continue;
    const key = JSON.stringify([record.sectionCode, record.code]);
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  const toggle = (id: string) => setSelected(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return <>
    <button type="button" className="text-button justify-self-start" disabled={busy}
      onClick={review ? () => setReview(false) : onBack}>
      <ArrowLeft size={16} /> {review ? uiLabel("Cambiar selección") : uiLabel("Volver a Bajas")}
    </button>
    <section className="surface primary-builder__panel disposal-proposal">
      <div className="primary-builder__heading">
        <span className="disposal-proposal__heading-icon"><FolderPlus size={21} aria-hidden="true" /></span>
        <div>
          <h3>{uiLabel(review ? "Revisar propuesta" : "Nueva propuesta de baja")}</h3>
          <p>{uiLabel(review ? "Verifica los expedientes del listado para Oficina Central." : chooseArea ? "Elige el área y los expedientes que propondrás para baja." : "Selecciona los expedientes de tu área que propondrás para baja.")}</p>
        </div>
      </div>
      <fieldset disabled={busy} className="disposal-proposal__body">
        {review ? <>
          <dl className="proposal-review">
            <div><dt>{uiLabel("Área de los expedientes")}</dt><dd>{chosen[0]?.areaName || "—"}</dd></div>
            <div><dt>{uiLabel("Solicitante de la propuesta")}</dt><dd>{requester}</dd></div>
            <div><dt>{uiLabel("Expedientes seleccionados")}</dt><dd>{chosen.length}</dd></div>
          </dl>
          <RecordsTable records={chosen} />
        </> : <>
          <div className="disposal-proposal__filters" data-has-area={chooseArea}>
            {chooseArea && <AreaFilter records={records} area={area} placeholder={uiLabel("Selecciona un área")} onChange={value => {
              setArea(value);
              setSelected(new Set());
            }} />}
            <label className="form-field">
              <span>{uiLabel("Buscar expedientes")}</span>
              <span className="search-box">
                <Search size={16} aria-hidden="true" />
                <input type="search" placeholder={uiLabel("Nombre, número, sección o serie")}
                  value={search} onChange={event => setSearch(event.target.value)} />
              </span>
            </label>
          </div>
          {!groups.size && <div className="disposal-proposal__empty" role="status">
            <FolderTree size={20} aria-hidden="true" />
            <p>{uiLabel(chooseArea && !area ? "Selecciona un área para ver sus expedientes."
              : "No hay expedientes disponibles que coincidan con la búsqueda.")}</p>
          </div>}
          {[...groups].map(([key, group]) => <details key={key} className="primary-builder__inventory proposal-series" open={query ? true : undefined}>
            <summary>
              <FolderTree size={17} aria-hidden="true" />
              <span><strong>{group[0].code} · {group[0].series}</strong><small>{group[0].section}</small></span>
              <span className="proposal-series-count">{group.length} {uiLabel("expedientes")}</span>
              <ChevronDown className="proposal-series-chevron" size={16} aria-hidden="true" />
            </summary>
            <RecordsTable records={group} selection={selected} toggle={toggle} />
          </details>)}
          {chosen.length > 0 && (
            <section className="proposal-selection" aria-labelledby="disposal-selection-heading">
              <h4 id="disposal-selection-heading" className="px-4 py-3 text-sm font-semibold">{uiLabel("Expedientes seleccionados")}</h4>
              <ul className="divide-y divide-[#d6dfd9]">
                {chosen.map(record => (
                  <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0 break-words">
                      <strong className="block text-sm proposal-selected-title">{record.title || record.number}</strong>
                      <small className="proposal-selected-meta">{[record.number, record.code, record.series].filter(Boolean).join(" · ")}</small>
                    </div>
                    <button type="button" className="text-button" aria-label={`Quitar ${record.number} de la selección`}
                      onClick={() => toggle(record.id)}>
                      <X size={14} aria-hidden="true" />{" "}{uiLabel("Quitar")}</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>}
        <div className="disposal-proposal__footer">
          <span aria-live="polite"><strong>{chosen.length}</strong>{" "}{uiLabel(chosen.length === 1 ? "expediente seleccionado" : "expedientes seleccionados")}</span>
          <button type="button" className="button button--primary" disabled={!chosen.length}
            onClick={() => review ? onSubmit(chosen.map(record => record.id)) : setReview(true)}>
            {uiLabel(review ? "Registrar propuesta" : "Revisar selección")}
          </button>
        </div>
      </fieldset>
    </section>
  </>;
}

function ResolutionForm({ busy, onResolve }: {
  busy: boolean;
  onResolve: (decision: {status:"BAJA"|"NO_PROCEDE";date:string;reference:string;notes:string}) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [status, setStatus] = useState<"" | "BAJA" | "NO_PROCEDE">("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const today = homeToday();
  const earliest = new Date(today + "T00:00:00Z");
  earliest.setUTCDate(earliest.getUTCDate() - 90);
  return <form className="surface disposal-resolution" onSubmit={event => {
    event.preventDefault();
    if (status && confirmed && !busy) onResolve({status, reference, date, notes});
  }}>
    <h3><FileCheck2 size={14} aria-hidden="true" />{uiLabel("Registrar dictamen recibido")}</h3>
    <fieldset disabled={busy} className="grid min-w-0 gap-2 sm:grid-cols-3">
      <label className="form-field"><span>{uiLabel("Resultado")}</span>
        <select value={status} required onChange={event => { setStatus(event.target.value as typeof status); setConfirmed(false); }}>
          <option value="">{uiLabel("Selecciona el resultado")}</option><option value="BAJA">{uiLabel("Baja autorizada")}</option><option value="NO_PROCEDE">{uiLabel("No procede")}</option>
        </select>
      </label>
      <label className="form-field"><span>{uiLabel("Folio del dictamen")}</span>
        <input required maxLength={160} value={reference} onChange={event => setReference(event.target.value)} />
      </label>
      <label className="form-field"><span>{uiLabel("Fecha del dictamen")}</span>
        <input type="date" required min={earliest.toISOString().slice(0, 10)} max={today} value={date} onChange={event => setDate(event.target.value)} />
        <small>{uiLabel("Hasta 90 días anteriores a hoy.")}</small>
      </label>
      <label className="form-field sm:col-span-3"><span>{uiLabel("Observaciones")}</span>
        <textarea rows={2} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} />
      </label>
      {status && <label className="flex items-start gap-2 sm:col-span-3">
        <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
        {status === "BAJA" ? "Confirmo que el dictamen autoriza la baja de todos los expedientes de esta propuesta." : "Confirmo que el dictamen indica que la baja no procede."}
      </label>}
    </fieldset>
    <div className="flex justify-end"><button type="submit" className="button button--primary" disabled={busy || !confirmed}>{uiLabel("Registrar resolución")}</button></div>
  </form>;
}

export default function DisposalsPanel({ currentUser, role, initialProposalId, onDischarged }: {
  currentUser: UserRecord; role: Role; initialProposalId?: string; onDischarged: (ids: string[]) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const disposalRevision=useLiveRevision("disposals","records");
  const [proposals, setProposals] = useState<DisposalProposal[]>([]);
  const [detail, setDetail] = useState<DisposalDetail>();
  const [detailTab, setDetailTab] = useState<DisposalTab>();
  const [archive, setArchive] = useState<ArchivalRecord[]>();
  const [candidates, setCandidates] = useState<DisposalRecord[]>();
  const [tab, setTab] = useState<DisposalTab | null>(null);
  const [proposalPage, setProposalPage] = useState(1);
  const [proposalFilters, setProposalFilters] = useState(emptyDisposalFilters);
  const filtersId = useId();
  const [showFilters, setShowFilters] = useState(false);
  const [available, setAvailable] = useState<DisposalRecord[]>();
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const canResolve = role === "Administrador / Coordinador";
  const tabs = canResolve ? [...proposalTabs, { id: "mine" as const, label: "Mis bajas" }] : proposalTabs;
  const tabProposals = proposals.filter(item => tab === "mine" ? item.requesterId === String(currentUser.id) : item.status === tab);
  const visibleProposals = tabProposals.filter(item => matchesDisposalFilters(proposalFilters, item.areaId, item.createdDate,
    [item.folio, item.requester, item.area, ...item.sections ?? [], ...item.series ?? []].join(" ")));

  const currentProposalPage = Math.min(proposalPage, disposalPageCount(visibleProposals.length));
  const proposalOffset = disposalPageOffset(currentProposalPage);
  const pageProposals = visibleProposals.slice(proposalOffset, proposalOffset + disposalPageSize);

  const refresh = async () => setProposals((await disposalApi.list()).proposals);
  useEffect(() => {
    let active = true;
    disposalApi.list().then(({ proposals: result }) => {
      if (!active) return;
      setProposals(result);
      setTab(current => current ?? (result.some(proposal => proposal.status === "PROPUESTA") ? "PROPUESTA" : "available"));
    })
      .catch(cause => { if (active) setError(message(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [disposalRevision]);
  const detailId = detail?.id;
  const archiveOpen = archive !== undefined;
  const candidatesOpen = candidates !== undefined;
  useEffect(() => {
    if (tab !== "available" || detailId || archiveOpen || candidatesOpen) return;
    let active = true;
    setLoadingAvailable(true);
    disposalApi.candidates().then(({ records }) => { if (active) setAvailable(records); })
      .catch(cause => { if (active) setError(message(cause)); })
      .finally(() => { if (active) setLoadingAvailable(false); });
    return () => { active = false; };
  }, [tab, disposalRevision, detailId, archiveOpen, candidatesOpen]);
  useEffect(() => {
    if (!disposalRevision) return;
    let active = true;
    const failed = (cause: unknown) => { if (active) setError(message(cause)); };
    if (detailId) disposalApi.detail(detailId).then(result => { if (active) setDetail(result.proposal); }).catch(failed);
    if (archiveOpen) disposalApi.archive().then(result => { if (active) setArchive(result.records); }).catch(failed);
    if (candidatesOpen) disposalApi.candidates().then(({records}) => {
      if (active) setCandidates(records);
    }).catch(failed);
    return () => { active = false; };
  }, [disposalRevision, detailId, archiveOpen, candidatesOpen]);

  useEffect(() => {
    if (!initialProposalId) return;
    let active = true;
    disposalApi.detail(initialProposalId).then(({proposal}) => {
      if (!active) return;
      setDetailTab(undefined);
      setDetail(proposal);
    })
      .catch(cause => { if (active) setError(message(cause)); });
    return () => { active = false; };
  }, [initialProposalId]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(message(cause)); }
    finally { setBusy(false); }
  };
  const open = async (id: string, source?: DisposalTab) => {
    const { proposal } = await disposalApi.detail(id);
    setDetailTab(source);
    setDetail(proposal);
    setCandidates(undefined);
  };

  if (canResolve && archive) return <>
    <button type="button" className="text-button mb-3" data-disposal-tour="archive-back" onClick={() => setArchive(undefined)}>
      <ArrowLeft size={16} />{" "}{uiLabel("Volver a propuestas")}</button>
    <ConcentrationPanel disposed currentUser={currentUser} role={role} records={archive}
      permissions={[]} onRecordsChange={setArchive} />
  </>;

  return <>
    <div className="records-page-heading">
      <div>
        <h2>{uiLabel("Bajas")}</h2>
        {!candidates && !detail && <p>{uiLabel("Pulsa «Nueva propuesta» y selecciona los expedientes que quieres proponer para baja.")}</p>}
      </div>
      {!candidates && !detail && <div className="flex flex-wrap gap-2">
        {canResolve && <button type="button" className="button button--secondary" disabled={busy}
          data-disposal-tour="archive" onClick={() => void run(async () => setArchive((await disposalApi.archive()).records))}>{uiLabel("Expedientes dados de baja")}</button>}
        <button type="button" className="button button--primary" disabled={busy}
          data-disposal-tour="create" onClick={() => void run(async () => { setNotice(""); setCandidates((await disposalApi.candidates()).records); })}>
          <Plus size={17} />{" "}{uiLabel("Nueva propuesta")}</button>
      </div>}
    </div>
    <div className="primary-builder grid gap-4">
      {error && <p className="validation-summary" role="alert">{uiLabel(error)}</p>}
      {notice && <p className="success-banner" role="status">{notice}</p>}
      {(busy || loading) && <p role="status">{uiLabel("Procesando…")}</p>}
      {candidates ? <NewProposal records={candidates} requester={fullName(currentUser)} chooseArea={canResolve} busy={busy} onBack={() => setCandidates(undefined)}
        onSubmit={ids => void run(async () => {
          const created = await disposalApi.create(ids);
          setNotice(`Propuesta ${created.folio} registrada.`);
          setCandidates(undefined);
          setAvailable(undefined);
          setTab("PROPUESTA");
          setProposalPage(1);
          setProposalFilters(emptyDisposalFilters);
          await open(created.id);
          await refresh();
        })} /> : detail ? <>
        <button type="button" className="text-button justify-self-start" disabled={busy}
          onClick={() => { setDetail(undefined); setDetailTab(undefined); void run(refresh); }}>
          <ArrowLeft size={16} />{" "}{uiLabel("Volver a Bajas")}</button>
        <section className="surface primary-builder__panel">
          <div className="primary-builder__heading flex-wrap">
            <div className="min-w-0 flex-1 basis-64 break-words">
              <h3 data-tour-context="Detalle de propuesta de baja">
                {uiLabel("Detalle de expedientes")} · {uiLabel(tabs.find(item => item.id === (detailTab ?? detail.status))?.label ?? statuses[detail.status])}
              </h3>
              <p><strong>{detail.folio} · {uiLabel(statuses[detail.status])}</strong></p>
              <p>{detail.area} · {detail.requester} · {dateLabel(detail.createdDate)}</p>
            </div>
            <button type="button" className="button button--secondary" disabled={busy} data-disposal-tour="download" onClick={() => void run(() => disposalApi.download(detail))}><Download size={16} />{" "}{uiLabel("Descargar listado Excel")}</button>
          </div>
          <DisposalDetailRecords key={detail.id} records={detail.records}>
            {detail.status !== "PROPUESTA" && <section className="disposal-detail__decision">
              <h4><FileCheck2 size={15} aria-hidden="true" />{uiLabel("Dictamen")}</h4>
              <dl className="disposal-detail__decision-grid">
                <div><dt>{uiLabel("Folio del dictamen")}</dt><dd>{detail.decisionReference || "—"}</dd></div>
                <div><dt>{uiLabel("Fecha del dictamen")}</dt><dd>{dateLabel(detail.decisionDate)}</dd></div>
                <div><dt>{uiLabel("Registró")}</dt><dd>{detail.resolvedBy || "—"}</dd></div>
                <div><dt>{uiLabel("Fecha de registro")}</dt><dd>{dateLabel(detail.resolvedDate)}</dd></div>
                {detail.notes?.trim() && <div className="disposal-detail__notes">
                  <dt>{uiLabel("Observaciones")}</dt><dd>{detail.notes}</dd>
                </div>}
              </dl>
            </section>}
          </DisposalDetailRecords>
        </section>
        {canResolve && detail.status === "PROPUESTA" && <ResolutionForm key={detail.id} busy={busy}
          onResolve={decision => void run(async () => {
            await disposalApi.resolve(detail.id, decision);
            setAvailable(undefined);
            if (decision.status === "BAJA") onDischarged(detail.records.map(record => record.id));
            setDetail(current => current && {...current,status:decision.status});
            setNotice(`Resolución de ${detail.folio} registrada.`);
            await open(detail.id, detailTab);
            await refresh();
          })} />}
      </> : <section className="surface primary-builder__panel">
        <div className="primary-builder__heading flex-wrap">
          <div className="min-w-0 flex-1 basis-48"><h3>{uiLabel("Propuestas y resoluciones")}</h3><p>{uiLabel(tab === "available"
            ? "Busca por nombre o número de expediente, o acota por fecha de cierre."
            : "Elige una pestaña según el estado que buscas. Si la fila muestra «Ver detalle», ábrelo para consultar el folio y sus expedientes.")}</p></div>
          {(tab === "available" ? Boolean(available) : tab !== null) && <button type="button" aria-expanded={showFilters} aria-controls={filtersId} data-disposal-tour="toggle-filters"
            className="ml-auto inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md border border-white/35 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white aria-expanded:bg-white/20"
            onClick={() => setShowFilters(open => !open)}>
            <SlidersHorizontal size={15} aria-hidden="true" />
            {uiLabel(showFilters ? "Ocultar filtros" : "Más filtros")}
            <ChevronDown size={14} aria-hidden="true" className={showFilters ? "rotate-180" : undefined} />
          </button>}
        </div>
        <nav className="primary-builder__tabs disposal-tabs m-4" aria-label={uiLabel("Vistas de Bajas")}>
          {tabs.map(item => <button key={item.id} type="button" data-disposal-tab={item.id} className={tab === item.id ? "is-active" : ""}
            aria-pressed={tab === item.id} disabled={busy} onClick={() => {
              if (tab !== item.id) {
                setShowFilters(false);
                setProposalPage(1);
                setProposalFilters(emptyDisposalFilters);
              }
              setTab(item.id);
              setError("");
            }}>{uiLabel(item.label)}</button>)}
        </nav>
        {tab === "available" ? (
          loadingAvailable && !available ? <p className="p-4" role="status">{uiLabel("Procesando…")}</p>
            : available && <AvailableRecords records={available} canFilterArea={canResolve} filtersId={filtersId} showFilters={showFilters} />
        ) : tab !== null && <>
          <DisposalListFilters proposal filters={proposalFilters}
            onChange={value => { setProposalFilters(value); setProposalPage(1); }}
            dates={tabProposals.map(item=>item.createdDate)} areas={canResolve ? tabProposals.map(item => ({ areaId: item.areaId, areaName: item.area })) : undefined}
            id={filtersId} open={showFilters} />
          <div className="table-scroll"><table className="data-table disposal-proposal-list">
            <thead><tr><th>{uiLabel("Folio")}</th><th>{uiLabel("Área")}</th><th>{uiLabel("Propuesta por")}</th><th>{uiLabel("Fecha de propuesta")}</th><th>{uiLabel("Sección documental")}</th><th>{uiLabel("Series documentales")}</th><th>{uiLabel("Expedientes")}</th><th>{uiLabel("Estado")}</th><th>{uiLabel("Acción")}</th></tr></thead>
            <tbody>{pageProposals.map(item => <tr key={item.id}>
              <td><strong>{item.folio}</strong></td><td>{item.area}</td><td>{item.requester}</td><td>{dateLabel(item.createdDate)}</td>
              <td><span className="disposal-proposal-list__clamp" title={item.sections?.join(" · ")}>{item.sections?.join(" · ") || "—"}</span></td>
              <td><span className="disposal-proposal-list__clamp" title={item.series?.join(" · ")}>{item.series?.join(" · ") || "—"}</span></td>
              <td className="tabular-nums">{item.recordCount}</td>
              <td>{uiLabel(statuses[item.status])}</td>
              <td>{(canResolve || item.status !== "BAJA") && <RowActionsMenu
                label={`${uiLabel("Acciones")} · ${item.folio}`}
                width={152}
                actions={[{
                  label: "Ver detalle",
                  icon: <FileText size={15} />,
                  disabled: busy,
                  onSelect: () => void run(async () => { setNotice(""); await open(item.id, tab); }),
                }]}
              />}</td>
            </tr>)}</tbody>
          </table></div>
          {!busy && !visibleProposals.length && <p className="p-4">{uiLabel(Object.values(proposalFilters).some(Boolean)
            ? "No hay propuestas que coincidan con los filtros." : "No hay propuestas en este estado.")}</p>}
          <DisposalPagination page={currentProposalPage} total={visibleProposals.length} onChange={setProposalPage}
            proposals />
        </>}
      </section>}
    </div>
  </>;
}
