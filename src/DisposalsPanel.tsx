import { useLocalizedLabels } from "./interfaceLabels";
import { useLiveRevision } from "./liveEvents";
import { useEffect, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Plus, Search, X } from "lucide-react";
import { disposalApi, type DisposalDetail, type DisposalProposal, type DisposalRecord } from "./api";
import type { Role, UserRecord } from "./data";
import type { ArchivalRecord } from "./records";
import ConcentrationPanel from "./ConcentrationPanel";
import { homeToday } from "./homePending";

const statuses = {
  PROPUESTA: "Pendiente de dictamen",
  BAJA: "Baja definitiva",
  NO_PROCEDE: "No procede",
} as const;
const dateLabel = (value: string | null) => value ? value.split("-").reverse().join("/") : "—";
const message = (error: unknown) => error instanceof Error ? error.message : "No se pudo completar la operación.";

type DisposalTab = DisposalProposal["status"] | "available" | "mine";
const proposalTabs: {id: DisposalTab; label: string}[] = [
  { id: "available", label: "Expedientes disponibles" },
  { id: "PROPUESTA", label: "Pendientes de dictamen" },
  { id: "BAJA", label: "Propuestas autorizadas" },
  { id: "NO_PROCEDE", label: "No procedieron" },
];

function AreaFilter({ records, area, onChange, placeholder }: {
  records: DisposalRecord[]; area: string; onChange: (area: string) => void; placeholder: string;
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

function RecordsTable({ records, selection, toggle, showArea }: {
  records: DisposalRecord[];
  selection?: Set<string>;
  toggle?: (id: string) => void;
  showArea?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  return <div className="table-scroll">
    <table className="data-table">
      <thead><tr>{toggle && <th>{uiLabel("Elegir")}</th>}<th>{uiLabel("Expediente")}</th>{showArea && <th>{uiLabel("Área")}</th>}<th>{uiLabel("Clasificación")}</th><th>{uiLabel("Cierre")}</th><th>{uiLabel("Vigencia total")}</th></tr></thead>
      <tbody>{records.map(record => <tr key={record.id}>
        {toggle && <td><input type="checkbox" className="accent-[#205b4d]" checked={selection?.has(record.id) ?? false}
          aria-label={`Seleccionar ${record.number} ${record.title}`} onChange={() => toggle(record.id)} /></td>}
        <td><strong>{record.title}</strong><small className="block text-[#526760]">{record.number}</small></td>
        {showArea && <td>{record.areaName}</td>}
        <td>{record.classification || record.code}</td><td>{dateLabel(record.closed)}</td><td>{record.retention || "—"}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function AvailableRecords({ records, canFilterArea }: { records: DisposalRecord[]; canFilterArea: boolean }) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const normalize = (value: string) => value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");
  const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
  const filtered = records.filter(record => {
    if ((area && record.areaId !== area) ||
      (from && (!record.closed || record.closed < from)) ||
      (to && (!record.closed || record.closed > to))) return false;
    const searchable = normalize([record.title, record.number].filter(Boolean).join(" "));
    return terms.every(term => searchable.includes(term));
  });
  const pageSize = 5;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * pageSize;

  return <>
    <div className="grid items-end gap-3 px-4 pb-4 sm:grid-cols-2 xl:grid-cols-5">
      <label className="form-field"><span>{uiLabel("Buscar expediente")}</span>
        <input type="search" placeholder={uiLabel("Nombre o número de expediente")} value={search}
          onChange={event => { setSearch(event.target.value); setPage(1); }} />
      </label>
      {canFilterArea && <AreaFilter records={records} area={area} placeholder={uiLabel("Todas las áreas")}
        onChange={value => { setArea(value); setPage(1); }} />}
      <label className="form-field"><span>{uiLabel("Fecha de cierre desde")}</span>
        <input type="date" value={from} max={to || undefined}
          onChange={event => { setFrom(event.target.value); setPage(1); }} />
      </label>
      <label className="form-field"><span>{uiLabel("Fecha de cierre hasta")}</span>
        <input type="date" value={to} min={from || undefined}
          onChange={event => { setTo(event.target.value); setPage(1); }} />
      </label>
      <button type="button" className="button button--secondary justify-self-start" disabled={!search && !area && !from && !to}
        onClick={() => { setSearch(""); setArea(""); setFrom(""); setTo(""); setPage(1); }}>{uiLabel("Limpiar filtros")}</button>
    </div>
    {filtered.length ? <>
      <RecordsTable records={filtered.slice(offset, offset + pageSize)} showArea={canFilterArea} />
      <nav className="primary-builder__pagination" aria-label={uiLabel("Páginas de expedientes disponibles")}>
        <button type="button" aria-label={uiLabel("Página anterior")} disabled={currentPage <= 1}
          onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
        <span aria-live="polite">{uiLabel("Página")}{" "}{currentPage}{" "}{uiLabel("de")}{" "}{pages} · {offset + 1}–{Math.min(offset + pageSize, filtered.length)}{" "}{uiLabel("de")}{" "}{filtered.length}</span>
        <button type="button" aria-label={uiLabel("Página siguiente")} disabled={currentPage >= pages}
          onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
      </nav>
    </> : <p className="p-4">{uiLabel("No hay expedientes disponibles que coincidan con los filtros.")}</p>}
  </>;
}

function NewProposal({ records, chooseArea, busy, onSubmit, onBack }: {
  records: DisposalRecord[]; chooseArea: boolean; busy: boolean; onSubmit: (ids: string[]) => void; onBack: () => void;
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
    <section className="surface primary-builder__panel">
      <div className="primary-builder__heading"><div>
        <h3>{uiLabel(review ? "Revisar selección" : "Seleccionar expedientes para baja")}</h3>
        <p>{review ? "Verifica los expedientes del listado para Oficina Central." : chooseArea ? "Elige el área y los expedientes que propondrás para baja." : "Selecciona los expedientes de tu área que propondrás para baja."}</p>
      </div></div>
      <ol className="disposal-proposal-steps" aria-label={uiLabel("Pasos de la propuesta")}>
        {["Seleccionar expedientes", "Revisar selección", "Enviar a revisión"].map((step, index) => (
          <li key={step} aria-current={index === (review ? 1 : 0) ? "step" : undefined}>
            <span aria-hidden="true">{index + 1}.</span> {uiLabel(step)}
          </li>
        ))}
      </ol>
      <fieldset disabled={busy} className="grid gap-3 p-4">
        {review ? <RecordsTable records={chosen} showArea={chooseArea} /> : <>
          {chooseArea && <AreaFilter records={records} area={area} placeholder={uiLabel("Selecciona un área")} onChange={value => {
            setArea(value);
            setSelected(new Set());
          }} />}
          <label className="search-box">
            <Search size={16} />
            <input type="search" aria-label={uiLabel("Buscar expedientes")} placeholder={uiLabel("Buscar por nombre, número, sección o serie")}
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          {!groups.size && <p>{chooseArea && !area ? "Selecciona un área para ver sus expedientes." : "No hay expedientes disponibles que coincidan con la búsqueda."}</p>}
          {[...groups].map(([key, group]) => <details key={key} className="primary-builder__inventory" open={query ? true : undefined}>
            <summary className="cursor-pointer px-4 py-3 text-sm">
              <strong>{group[0].code} · {group[0].series}</strong> <span>· {group[0].section} · {group.length}{" "}{uiLabel("expedientes")}</span>
            </summary>
            <RecordsTable records={group} selection={selected} toggle={toggle} />
          </details>)}
          {chosen.length > 0 && (
            <section className="overflow-hidden rounded-lg border border-[#b4c4bb]" aria-labelledby="disposal-selection-heading">
              <h4 id="disposal-selection-heading" className="bg-[#edf0ec] px-4 py-3 text-sm font-semibold text-[#243931]">{uiLabel("Expedientes seleccionados")}</h4>
              <ul className="divide-y divide-[#d6dfd9]">
                {chosen.map(record => (
                  <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="min-w-0 break-words">
                      <strong className="block text-sm">{record.title || record.number}</strong>
                      <small className="text-[#526760]">{[record.number, record.code, record.series].filter(Boolean).join(" · ")}</small>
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span aria-live="polite">{selected.size}{" "}{uiLabel("seleccionados")}</span>
          <button type="button" className="button button--primary" disabled={!selected.size}
            onClick={() => review ? onSubmit([...selected]) : setReview(true)}>
            {uiLabel(review ? "Enviar a revisión" : "Revisar selección")}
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
  return <form className="surface grid gap-3 p-4" onSubmit={event => {
    event.preventDefault();
    if (status && confirmed && !busy) onResolve({status, reference, date, notes});
  }}>
    <h3 className="font-semibold">{uiLabel("Registrar dictamen recibido")}</h3>
    <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-3">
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
      {status && <label className="flex items-start gap-2 text-sm sm:col-span-3">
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
  const [archive, setArchive] = useState<ArchivalRecord[]>();
  const [candidates, setCandidates] = useState<DisposalRecord[]>();
  const [selectedTab, setTab] = useState<DisposalTab>();
  const [available, setAvailable] = useState<DisposalRecord[]>();
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const canResolve = role === "Administrador / Coordinador";
  const tab = selectedTab === "mine" && !canResolve ? "available" : selectedTab ?? (canResolve ? "PROPUESTA" : "available");
  const tabs = canResolve
    ? [proposalTabs[1], proposalTabs[0], ...proposalTabs.slice(2), { id: "mine" as const, label: "Mis bajas" }]
    : proposalTabs;
  const visibleProposals = proposals.filter(item => tab === "mine" ? item.requesterId === String(currentUser.id) : item.status === tab);

  const refresh = async () => setProposals((await disposalApi.list()).proposals);
  useEffect(() => {
    let active = true;
    disposalApi.list().then(result => { if (active) setProposals(result.proposals); })
      .catch(cause => { if (active) setError(message(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [disposalRevision]);
  const detailId = detail?.id;
  const archiveOpen = archive !== undefined;
  const candidatesOpen = candidates !== undefined;
  const browsingAvailable = tab === "available" && !detailId && !candidatesOpen && !archiveOpen;
  useEffect(() => {
    if (!browsingAvailable) return;
    let active = true;
    setLoadingAvailable(true);
    disposalApi.candidates().then(({records}) => { if (active) setAvailable(records); })
      .catch(cause => { if (active) setError(message(cause)); })
      .finally(() => { if (active) setLoadingAvailable(false); });
    return () => { active = false; };
  }, [browsingAvailable, disposalRevision, currentUser.id, role]);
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
    disposalApi.detail(initialProposalId).then(({proposal}) => { if (active) setDetail(proposal); })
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
  const open = async (id: string) => {
    setDetail((await disposalApi.detail(id)).proposal);
    setCandidates(undefined);
  };

  if (canResolve && archive) return <>
    <button type="button" className="text-button mb-3" onClick={() => setArchive(undefined)}>
      <ArrowLeft size={16} />{" "}{uiLabel("Volver a propuestas")}</button>
    <ConcentrationPanel disposed currentUser={currentUser} role={role} records={archive}
      permissions={[]} onRecordsChange={setArchive} />
  </>;

  return <>
    <div className="records-page-heading">
      <div>
        <h2>{uiLabel("Bajas")}</h2>
        <p>{uiLabel("Propón expedientes de Concentración y consulta la resolución de cada solicitud.")}</p>
      </div>
      {!candidates && !detail && <div className="flex flex-wrap gap-2">
        {canResolve && <button type="button" className="button button--secondary" disabled={busy}
          onClick={() => void run(async () => setArchive((await disposalApi.archive()).records))}>{uiLabel("Expedientes dados de baja")}</button>}
        <button type="button" className="button button--primary" disabled={busy}
          onClick={() => void run(async () => { setNotice(""); setCandidates((await disposalApi.candidates()).records); })}>
          <Plus size={17} />{" "}{uiLabel("Seleccionar expedientes para baja")}</button>
      </div>}
    </div>
    <div className="primary-builder grid gap-4">
      {error && <p className="validation-summary" role="alert">{uiLabel(error)}</p>}
      {notice && <p className="success-banner" role="status">{notice}</p>}
      {(busy || (tab === "available" ? browsingAvailable && loadingAvailable : loading)) && <p role="status">{uiLabel("Procesando…")}</p>}
      {candidates ? <NewProposal records={candidates} chooseArea={canResolve} busy={busy} onBack={() => setCandidates(undefined)}
        onSubmit={ids => void run(async () => {
          const created = await disposalApi.create(ids);
          setNotice(`${uiLabel("Propuesta enviada a revisión")} · ${created.folio}`);
          setCandidates(undefined);
          setAvailable(undefined);
          setTab("PROPUESTA");
          await open(created.id);
          await refresh();
        })} /> : detail ? <>
        <button type="button" className="text-button justify-self-start" disabled={busy}
          onClick={() => { setDetail(undefined); void run(refresh); }}>
          <ArrowLeft size={16} />{" "}{uiLabel("Volver a Bajas")}</button>
        <section className="surface primary-builder__panel">
          <div className="primary-builder__heading">
            <div className="grow">
              <h3 data-tour-context="Detalle de propuesta de baja">{detail.folio} · {uiLabel(statuses[detail.status])}</h3>
              <p>{detail.area} · {detail.requester} · {dateLabel(detail.createdDate)}</p>
            </div>
            <button type="button" className="button button--secondary" disabled={busy} onClick={() => void run(() => disposalApi.download(detail))}><Download size={16} />{" "}{uiLabel("Descargar listado Excel")}</button>
          </div>
          {detail.status === "PROPUESTA" && <p className="disposal-next-action">
            <strong>{uiLabel("Siguiente acción")}</strong>{" · "}
            {uiLabel(canResolve ? "Revisar la propuesta y registrar el dictamen recibido" : "Administración registra el dictamen recibido")}
          </p>}
          <RecordsTable records={detail.records} />
          {detail.status !== "PROPUESTA" && <div className="grid gap-1 p-4 text-sm">
            <strong>{uiLabel("Dictamen")}{" "}{detail.decisionReference} · {dateLabel(detail.decisionDate)}</strong>
            <p>{uiLabel("Registró")}{" "}{detail.resolvedBy} · {dateLabel(detail.resolvedDate)}</p>
            {detail.notes && <p className="whitespace-pre-wrap">{detail.notes}</p>}
          </div>}
        </section>
        {canResolve && detail.status === "PROPUESTA" && <ResolutionForm key={detail.id} busy={busy}
          onResolve={decision => void run(async () => {
            await disposalApi.resolve(detail.id, decision);
            setAvailable(undefined);
            if (decision.status === "BAJA") onDischarged(detail.records.map(record => record.id));
            setDetail(current => current && {...current,status:decision.status});
            setNotice(`Resolución de ${detail.folio} registrada.`);
            await open(detail.id);
            await refresh();
          })} />}
      </> : <section className="surface primary-builder__panel">
        <div className="primary-builder__heading flex-wrap">
          <div className="grow">
            <h3>{uiLabel(tabs.find(item => item.id === tab)?.label ?? "Propuestas y resoluciones")}</h3>
            <p>{uiLabel(tab === "available"
              ? "Consulta los expedientes disponibles y usa Seleccionar expedientes para baja para iniciar la propuesta."
              : tab === "PROPUESTA"
                ? canResolve ? "Abre una propuesta para cotejar sus expedientes y registrar el dictamen recibido."
                  : "Consulta las propuestas que esperan el dictamen de Administración."
                : "Consulta el estado y descarga la relación de expedientes de cada propuesta.")}</p>
          </div>
        </div>
        <nav className="primary-builder__tabs m-4" aria-label={uiLabel("Vistas de Bajas")}>
          {tabs.map(item => <button key={item.id} type="button" className={tab === item.id ? "is-active" : ""}
            aria-pressed={tab === item.id} disabled={busy} onClick={() => {
              setTab(item.id);
              setError("");
            }}>{uiLabel(item.label)}</button>)}
        </nav>
        {tab === "available" ? (
          available && <AvailableRecords records={available} canFilterArea={canResolve} />
        ) : <>
          <div className="table-scroll"><table className="data-table">
            <thead><tr><th>{uiLabel("Folio")}</th><th>{uiLabel("Área")}</th><th>{uiLabel("Propuesta por")}</th><th>{uiLabel("Fecha")}</th><th>{uiLabel("Expedientes")}</th><th>{uiLabel("Estado")}</th><th>{uiLabel("Acción")}</th></tr></thead>
            <tbody>{visibleProposals.map(item => <tr key={item.id}>
              <td><strong>{item.folio}</strong></td><td>{item.area}</td><td>{item.requester}</td><td>{dateLabel(item.createdDate)}</td>
              <td>{item.recordCount}</td><td>{uiLabel(statuses[item.status])}</td><td>{(canResolve || item.status !== "BAJA") && <button type="button" className="button button--secondary" disabled={busy}
                onClick={() => void run(async () => { setNotice(""); await open(item.id); })}>{uiLabel(canResolve && item.status === "PROPUESTA" ? "Revisar propuesta" : "Ver detalle")}</button>}</td>
            </tr>)}</tbody>
          </table></div>
          {!busy && !loading && !visibleProposals.length && <p className="p-4">{uiLabel("No hay propuestas en este estado.")}</p>}
        </>}
      </section>}
    </div>
  </>;
}
