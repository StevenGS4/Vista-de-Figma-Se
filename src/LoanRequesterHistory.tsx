import { useEffect, useRef, useState } from "react";
import { ArrowLeft, History, Inbox, X } from "lucide-react";
import { loanApi, type LoanRequester, type LoanRequesterHistory as HistoryData } from "./api";
import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate, todayInTepic } from "./tepicTime";

export function RequesterHistory({ requester }: { requester?: LoanRequester }) {
  const label = useLocalizedLabels();
  const [people, setPeople] = useState<LoanRequester[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [result, setResult] = useState<{ id: string; data?: HistoryData; error?: string }>();
  const [peopleError, setPeopleError] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(!requester);
  const [period, setPeriod] = useState({ year: "", from: "", to: "" });
  const [today, setToday] = useState(todayInTepic);
  const id = requester?.id ?? selectedId;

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
  const entryDate = (entry: HistoryData["entries"][number]) => entry.returnedDate || entry.loanDate;
  const years = [...new Set(entries.map(entry => entryDate(entry).slice(0, 4)))].sort().reverse();
  const visible = entries.filter(entry => {
    if (requester) return true;
    const date = entryDate(entry);
    return (!period.year || date.startsWith(period.year)) && (!period.from || date >= period.from) && (!period.to || date <= period.to);
  });
  return (
    <>
      {!requester && <div className="loan-report-filters requester-history-filters">
        <label>{label("Solicitante")}
          <select value={selectedId} disabled={loadingPeople || peopleError || !people.length} onChange={event => {
            setSelectedId(event.target.value);
            setResult(undefined);
            setPeriod({ year: "", from: "", to: "" });
          }}>
            <option value="">{label("Selecciona un solicitante")}</option>
            {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>{label("Año")}
          <select value={period.year} onChange={event => setPeriod({ ...period, year: event.target.value })}>
            <option value="">{label("Todos")}</option>
            {years.map(year => <option key={year}>{year}</option>)}
          </select>
        </label>
        <label>{label("Desde")}
          <input type="date" max={period.to || undefined} value={period.from}
            onChange={event => setPeriod({ ...period, from: event.target.value })} />
        </label>
        <label>{label("Hasta")}
          <input type="date" min={period.from || undefined} value={period.to}
            onChange={event => setPeriod({ ...period, to: event.target.value })} />
        </label>
        <p className="field-hint">{label("Se filtra por fecha de devolución o, si sigue pendiente, por fecha del préstamo.")}</p>
      </div>}
      {requester && data && <p className="field-hint">{label("Últimos 365 días")} · {formatCivilDate(data.start)} – {formatCivilDate(data.today)}</p>}
      {(loadingPeople || (id && !current)) && <p role="status">{label("Cargando historial…")}</p>}
      {(peopleError || current?.error) && <p role="alert" className="field-error">{label("No se pudo cargar el historial del solicitante.")}</p>}
      {data && <>
        <dl className="requester-history-totals">
          {[
            ["Expedientes solicitados", visible.length],
            ["Expedientes devueltos", visible.filter(entry => entry.returnedDate).length],
            ["Expedientes devueltos con incidencias", visible.filter(entry => entry.condition === "ISSUE").length],
          ].map(([name, total]) => <div key={name}><dt>{label(String(name))}</dt><dd>{total}</dd></div>)}
        </dl>
        {visible.length ? <div className="table-scroll loan-result-table" tabIndex={0} role="region" aria-label={label("Historial del solicitante")}>
          <table className="data-table requester-history-table">
            <thead><tr>{["Folio de préstamo", "Expediente", "Fecha del préstamo", "Devolución", "Estado", "Detalle"].map(heading =>
              <th key={heading} scope="col">{label(heading)}</th>)}</tr></thead>
            <tbody>{visible.map(entry => <tr key={entry.folio + "-" + entry.recordId}>
              <td>{entry.folio}</td>
              <td><strong>{entry.title || "—"}</strong><br />{entry.recordNumber}</td>
              <td>{formatCivilDate(entry.loanDate, "—")}</td>
              <td>{formatCivilDate(entry.returnedDate, "—")}</td>
              <td><span className="loan-report-status" data-overdue={entry.condition === "ISSUE"}>
                {label(!entry.returnedDate ? "Pendiente de devolución" : entry.condition === "ISSUE" ? "Con incidencias" :
                  entry.condition === "GOOD" ? "Buen estado" : "Sin registro")}
              </span></td>
              <td className="whitespace-pre-wrap">{entry.incident || "—"}</td>
            </tr>)}</tbody>
          </table>
        </div> : <div className="loan-report-empty"><Inbox size={28} aria-hidden="true" />{label("No hay expedientes en este periodo.")}</div>}
      </>}
    </>
  );
}

export function RequesterHistoryPage({ onBack }: { onBack: () => void }) {
  const label = useLocalizedLabels();
  return (
    <div className="loan-detail-page overdue-reports-page">
      <button type="button" className="button button--secondary loan-report-back" onClick={onBack}>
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
    <dialog ref={dialog} className="modal loan-summary-dialog" onClose={onClose} aria-labelledby="recent-history-heading">
      <div className="modal__header loan-view-heading">
        <h2 id="recent-history-heading">{label("Historial del solicitante")} · {requester.name}</h2>
        <button type="button" className="icon-action" aria-label={label("Cerrar")} onClick={onClose}><X size={18} /></button>
      </div>
      <div className="modal__body loan-report-body"><RequesterHistory requester={requester} /></div>
    </dialog>
  );
}
