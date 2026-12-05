import "./overdueReportDialog.css";
import "./loanRequesterHistory.css";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Filter, History, Inbox, X } from "lucide-react";
import { loanApi, type LoanRequester, type LoanRequesterHistory as HistoryData } from "./api";
import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate, todayInTepic } from "./tepicTime";

type HistoryEntry = HistoryData["entries"][number];
const historyCategories = [
  { id: "all", name: "Expedientes solicitados", matches: () => true },
  { id: "returned", name: "Expedientes devueltos", matches: (entry: HistoryEntry) => Boolean(entry.returnedDate) },
  { id: "not-returned", name: "Expedientes con antecedente de no entrega", matches: (entry: HistoryEntry) => Boolean(entry.nonReturnDate) },
  { id: "issues", name: "Expedientes devueltos con incidencias", matches: (entry: HistoryEntry) => Boolean(entry.returnedDate) && entry.condition === "ISSUE" },
] as const;

export function RequesterHistory({ requester }: { requester?: LoanRequester }) {
  const label = useLocalizedLabels();
  const [people, setPeople] = useState<Awaited<ReturnType<typeof loanApi.historyRequesters>>>([]);
  const [areaId, setAreaId] = useState("");
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState<(typeof historyCategories)[number]["id"]>("all");
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<{ id: string; data?: HistoryData; error?: string }>();
  const [peopleError, setPeopleError] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(!requester);
  const [period, setPeriod] = useState({ year: "", from: "", to: "" });
  const [today, setToday] = useState(todayInTepic);
  const id = requester?.id ?? selectedId;
  const areas = [...new Map(people.map(person => [person.areaId, person.areaName]))];
  const areaPeople = people.filter(person => person.areaId === areaId);
  const selectRequester = (id: string) => {
    setSelectedId(id);
    setCategory("all");
    setResult(undefined);
    setPeriod({ year: "", from: "", to: "" });
    setPage(1);
  };
  const updatePeriod = (key: keyof typeof period, value: string) => {
    setPeriod(current => ({ ...current, [key]: value }));
    setPage(1);
  };

  useEffect(() => {
    if (!requester) return;
    const refresh = () => setToday(todayInTepic());
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [requester]);

  useEffect(() => {
    if (requester) return;
    let active = true;
    loanApi.historyRequesters().then(rows => { if (active) setPeople(rows); })
      .catch(() => { if (active) setPeopleError(true); })
      .finally(() => { if (active) setLoadingPeople(false); });
    return () => { active = false; };
  }, [requester]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    loanApi.requesterHistory(id, Boolean(requester))
      .then(data => { if (active) setResult({ id, data }); })
      .catch(() => { if (active) setResult({ id, error: "No se pudo cargar el historial del solicitante." }); });
    return () => { active = false; };
  }, [id, requester, today]);

  const current = result?.id === id ? result : undefined;
  const data = current?.data;
  const entries = data?.entries ?? [];
  const entryDate = (entry: HistoryData["entries"][number]) => entry.returnedDate || entry.nonReturnDate || entry.loanDate;
  const years = [...new Set(entries.map(entry => entryDate(entry).slice(0, 4)))].sort().reverse();
  const inPeriod = entries.filter(entry => {
    if (requester) return true;
    const date = entryDate(entry);
    return (!period.year || date.startsWith(period.year)) && (!period.from || date >= period.from) && (!period.to || date <= period.to);
  });
  const selectedCategory = historyCategories.find(item => item.id === category) ?? historyCategories[0];
  const visible = inPeriod.filter(selectedCategory.matches);
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const pageEntries = visible.slice(firstIndex, firstIndex + pageSize);
  return (
    <>
      {!requester && <div className="loan-report-filters requester-history-filters">
        <label>{label("Área solicitante")}
          <select value={areaId} disabled={loadingPeople || peopleError || !areas.length} onChange={event => {
            setAreaId(event.target.value);
            selectRequester("");
          }}>
            <option value="">{label("Selecciona un área")}</option>
            {areas.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>{label("Solicitante")}
          <select value={selectedId} disabled={!areaPeople.length} onChange={event => selectRequester(event.target.value)}>
            <option value="">{label("Selecciona un solicitante")}</option>
            {areaPeople.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>{label("Año")}
          <select value={period.year} onChange={event => updatePeriod("year", event.target.value)}>
            <option value="">{label("Todos")}</option>
            {years.map(year => <option key={year}>{year}</option>)}
          </select>
        </label>
        <label>{label("Desde")}
          <input type="date" max={period.to || undefined} value={period.from}
            onChange={event => updatePeriod("from", event.target.value)} />
        </label>
        <label>{label("Hasta")}
          <input type="date" min={period.from || undefined} value={period.to}
            onChange={event => updatePeriod("to", event.target.value)} />
        </label>
        <p className="field-hint">{label("Se filtra por fecha de devolución, de no entrega o del préstamo, según el estado.")}</p>
      </div>}
      {requester && data && <p className="field-hint">{label("Últimos 365 días y no entregas pendientes")} · {formatCivilDate(data.start)} – {formatCivilDate(data.today)}</p>}
      {(loadingPeople || (id && !current)) && <p role="status">{label("Cargando historial…")}</p>}
      {(peopleError || current?.error) && <p role="alert" className="field-error">{label("No se pudo cargar el historial del solicitante.")}</p>}
      {data && <>
        <div className="requester-history-totals requester-history-categories" role="group" aria-label={label("Filtrar por estado del expediente")}>
          {historyCategories.map(item => <button type="button" key={item.id} aria-pressed={category === item.id}
            onClick={() => { setCategory(item.id); setPage(1); }}>
            <span>{label(item.name)}</span>
            <strong>{inPeriod.filter(item.matches).length}</strong>
            <Filter size={13} aria-hidden="true" />
          </button>)}
        </div>
        <p className="requester-history-result-count" role="status">
          {label(selectedCategory.name)} · {visible.length}
        </p>
        {visible.length ? <div className="table-scroll loan-result-table" tabIndex={0} role="region" aria-label={label("Historial del solicitante")}>
          <table className="data-table requester-history-table">
            <thead><tr>{["Folio de préstamo", "Expediente", "Fecha del préstamo", "Devolución", "Estado", "Detalle"].map(heading =>
              <th key={heading} scope="col">{label(heading)}</th>)}</tr></thead>
            <tbody>{pageEntries.map(entry => <tr key={entry.folio + "-" + entry.recordId}>
              <td>{entry.folio}</td>
              <td><strong>{entry.title || "—"}</strong><br />{entry.recordNumber}</td>
              <td>{formatCivilDate(entry.loanDate, "—")}</td>
              <td>{formatCivilDate(entry.returnedDate, "—")}</td>
              <td><span className="loan-report-status" data-overdue={Boolean(entry.nonReturnDate) || entry.condition === "ISSUE"}>
                {label(entry.nonReturnDate ? entry.returnedDate ? "Devuelto después del plazo" : "No entregado"
                  : !entry.returnedDate ? "Pendiente de devolución" : entry.condition === "ISSUE" ? "Con incidencias" :
                  entry.condition === "GOOD" ? "Buen estado" : "Sin registro")}
              </span></td>
              <td className="whitespace-pre-wrap">{entry.nonReturnDate && entry.condition === "ISSUE" && <div>{label("Devolución con incidencias")}</div>}
                {entry.nonReturnDate && <div>{label("No se devolvió dentro del plazo de 15 días")} · {formatCivilDate(entry.nonReturnDate)}</div>}
                {entry.incident || (!entry.nonReturnDate && "—")}</td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="loan-report-empty"><Inbox size={28} aria-hidden="true" />{label(category === "all" ? "No hay expedientes en este periodo." : "No hay expedientes en esta categoría.")}</div>}
        {visible.length > pageSize && <div className="pagination">
          <span>{label("Mostrando")} {firstIndex + 1}–{firstIndex + pageEntries.length} {label("de")} {visible.length}</span>
          <div>
            <button type="button" aria-label={label("Anterior")} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
              <ChevronLeft size={16} />
            </button>
            <span>{label("Página")} {currentPage} {label("de")} {pageCount}</span>
            <button type="button" aria-label={label("Siguiente")} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>}
      </>}
    </>
  );
}

export function RequesterHistoryPage({ onBack }: { onBack: () => void }) {
  const label = useLocalizedLabels();
  return (
    <div className="loan-detail-page loan-workspace-page">
      <button type="button" className="text-button loan-workspace-back" onClick={onBack}>
        <ArrowLeft size={17} />{label("Volver a la bandeja")}
      </button>
      <section className="surface loan-report-view" aria-labelledby="requester-history-heading">
        <header className="loan-report-header">
          <span className="loan-report-header-icon"><History size={24} aria-hidden="true" /></span>
          <h2 id="requester-history-heading">{label("Historial del solicitante")}</h2>
        </header>
        <div className="loan-report-body"><RequesterHistory /></div>
      </section>
    </div>
  );
}

export function RequesterHistoryDialog({ requester, onClose }: { requester: LoanRequester; onClose: () => void }) {
  const label = useLocalizedLabels();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="modal overdue-report-dialog requester-history-dialog" onClose={onClose} aria-labelledby="recent-history-heading">
      <header className="overdue-report-dialog__header">
        <div className="overdue-report-dialog__heading">
          <div className="overdue-report-dialog__icon"><History size={17} aria-hidden="true" /></div>
          <div>
            <h2 id="recent-history-heading">{label("Historial del solicitante")}</h2>
            <p>{requester.name}</p>
          </div>
        </div>
        <button type="button" className="icon-action" aria-label={label("Cerrar")} onClick={onClose}><X size={17} aria-hidden="true" /></button>
      </header>
      <div className="modal__body overdue-report-dialog__body"><RequesterHistory requester={requester} /></div>
      <footer className="modal__footer overdue-report-dialog__footer">
        <button type="button" className="button button--secondary" onClick={onClose}>{label("Cerrar")}</button>
      </footer>
    </dialog>
  );
}
