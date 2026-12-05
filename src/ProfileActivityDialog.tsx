import MissingLoanDialog from "./MissingLoanDialog";
import { useLocalizedLabels } from "./interfaceLabels";
import { useInterfaceText } from "./WorkspacePreferences";
import { useLiveRevision } from "./liveEvents";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Archive, Bell, BriefcaseBusiness, Check, ChevronLeft, ChevronRight, Clock3, FileText, FolderArchive, Search, X } from "lucide-react";
import { homeApi, type PersonalLoan, type OverdueLoanReport } from "./api";
import type { Role, UserRecord } from "./data";
import type { ArchivalRecord } from "./records";
import type { DocumentaryTransfer } from "./transfers";
import { type HomeModule } from "./HomeDashboard";
import { assignedTransferTasks, lastActiveInventory, personalLoanTiming } from "./homePending";
import { displayNoticeDetail, useProfileNotices, type ProfileNotice } from "./profileNotices";

export type ProfileActivityView = "notifications" | "pending" | "loans";
const views = {
  notifications: { title: "Mis notificaciones", description: "Consulta tus avisos pendientes y revisados.", icon: Bell },
  pending: { title: "Mis pendientes", description: "Revisa las tareas y devoluciones que requieren atención.", icon: Clock3 },
  loans: { title: "Mis préstamos", description: "Consulta los expedientes de cada préstamo y su devolución.", icon: BriefcaseBusiness },
};

const dateKey = (value?: string | null) => value?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? "";
const displayDate = (value?: string | null) => {
  const day = dateKey(value);
  return day ? day.split("-").reverse().join("/") : "Sin fecha";
};
const searchable = (value: string) => value.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "");

function PageControls({ page, pages, total, onChange }: {
  page: number; pages: number; total: number; onChange: (page: number) => void;
}) {
  const uiLabel = useLocalizedLabels();
  return <nav className="primary-builder__pagination profile-activity-pagination" aria-label={uiLabel("Paginación")}>
    <button type="button" aria-label={uiLabel("Página anterior")} disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} /></button>
    <span aria-live="polite">{uiLabel("Página")}{" "}{page}{" "}{uiLabel("de")}{" "}{pages} · {total}{" "}{uiLabel("resultados")}</span>
    <button type="button" aria-label={uiLabel("Página siguiente")} disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={16} /></button>
  </nav>;
}

function Notifications({ notices, markRead, onOpenNotice, loading, error }: {
  onOpenNotice: (notice: ProfileNotice) => void;
  notices: ProfileNotice[]; markRead: (id: string) => Promise<boolean>; loading: boolean; error: string;
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [openReport, setOpenReport] = useState<string>();
  const terms = searchable(search).trim().split(/\s+/).filter(Boolean);
  const filtered = notices.filter(notice => {
    const day = dateKey(notice.date);
    if ((from && (!day || day < from)) || (to && (!day || day > to))) return false;
    if (status !== "all" && notice.read !== (status === "read")) return false;
    const content = searchable([notice.title, notice.detail, notice.report?.number, notice.report?.loanFolio].filter(Boolean).join(" "));
    return terms.every(term => content.includes(term));
  });
  const pageSize = 6;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const groups = new Map<string, ProfileNotice[]>();
  for (const notice of filtered.slice((current - 1) * pageSize, current * pageSize)) {
    const day = dateKey(notice.date);
    const group = groups.get(day);
    if (group) group.push(notice);
    else groups.set(day, [notice]);
  }

  return <>
    <div className="profile-activity-filters">
      <label className="form-field"><span>{uiLabel("Buscar notificación")}</span>
        <input type="search" placeholder={uiLabel("Asunto o folio")} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
      </label>
      <label className="form-field"><span>{uiLabel("Desde")}</span><input type="date" value={from} max={to || undefined}
        onChange={e => { setFrom(e.target.value); setPage(1); }} /></label>
      <label className="form-field"><span>{uiLabel("Hasta")}</span><input type="date" value={to} min={from || undefined}
        onChange={e => { setTo(e.target.value); setPage(1); }} /></label>
      <label className="form-field"><span>{uiLabel("Estado de lectura")}</span>
        <select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="all">{uiLabel("Todas")}</option><option value="unread">{uiLabel("Pendientes")}</option><option value="read">{uiLabel("Revisadas")}</option>
        </select>
      </label>
    </div>
    {Array.from(groups, ([day, items]) => <section className="profile-activity-group" key={day}>
      <h3>{displayDate(day)}</h3>
      {items.map(notice => {
        const read = notice.read;
        const report = notice.report;
        const expanded = openReport === notice.id;
        const Icon = read ? Check : Bell;
        return <article className="profile-activity-item" key={notice.id}>
          <span className={"activity-item__icon activity-item__icon--" + notice.color}><Icon size={16} aria-hidden="true"/></span>
          <div><strong>{notice.title}</strong><small>{displayNoticeDetail(notice)}</small></div>
          <span className={read ? "profile-status" : "profile-status profile-status--pending"}>{read ? "Revisada" : uiLabel("Pendiente")}</span>
          {report ? <button type="button" className="text-button" aria-expanded={expanded}
            onClick={async () => { if (read || await markRead(notice.id)) setOpenReport(expanded ? undefined : notice.id); }}>
            {expanded ? "Ocultar reporte" : "Ver reporte"}
          </button> : <button type="button" className="text-button" onClick={async () => {
            if (read || await markRead(notice.id)) onOpenNotice(notice);
          }}>{uiLabel("Abrir notificación")}</button>}
          {report && expanded && <div className="profile-notice-report">
            <strong>{report.number} · {report.loanFolio}</strong>
            <p>{uiLabel("Devolución prevista:")}{" "}{displayDate(report.dueDate)}. {report.reason}</p>
            <p>{report.loanStatus === "ACTIVO" ? "El préstamo sigue pendiente de devolución." : "La devolución ya quedó registrada."}</p>
          </div>}
        </article>;
      })}
    </section>)}
    {!loading && !error && !filtered.length && <p className="profile-activity-empty">{uiLabel("No hay notificaciones que coincidan con los filtros.")}</p>}
    {filtered.length > 0 && <PageControls page={current} pages={pages} total={filtered.length} onChange={setPage} />}
  </>;
}

function MyLoans({ loans, today, loading, error, targetFolio, reports }: { loans: PersonalLoan[]; today: Date; loading: boolean; error: string; targetFolio?: string; reports: OverdueLoanReport[] }) {
  const uiLabel = useLocalizedLabels();
  const detailId = useId();
  const [openRecord, setOpenRecord] = useState<string | null>(null);
  const traditionLabels: Record<string,string> = {ORIGINAL:"Original", COPIA:"Copia", AMBAS:"Original y copia"};
  const [focused, setFocused] = useState(Boolean(targetFolio));
  const [view, setView] = useState<"pending" | "returned">("pending");
  const [page, setPage] = useState(1);
  const filtered = loans.filter(loan => focused ? loan.folio === targetFolio : (loan.status === "DEVUELTO") === (view === "returned"))
    .sort((a,b) => view === "returned"
      ? (b.returnedDate ?? "").localeCompare(a.returnedDate ?? "")
      : (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  const displayedView = focused ? (filtered[0]?.status === "DEVUELTO" ? "returned" : "pending") : view;
  const pageSize = 4;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  return <>
    <nav className="primary-builder__tabs profile-loan-tabs" aria-label={uiLabel("Estado de mis préstamos")}>
      <button type="button" aria-pressed={displayedView === "pending"} className={displayedView === "pending" ? "is-active" : ""}
        onClick={() => { setOpenRecord(null); setFocused(false); setView("pending"); setPage(1); }}>{uiLabel("Por devolver")}</button>
      <button type="button" aria-pressed={displayedView === "returned"} className={displayedView === "returned" ? "is-active" : ""}
        onClick={() => { setOpenRecord(null); setFocused(false); setView("returned"); setPage(1); }}>{uiLabel("Devueltos")}</button>
    </nav>
    {filtered.slice((current - 1) * pageSize, current * pageSize).map(loan => {
      const timing = personalLoanTiming(loan,today);
      const returned = loan.status === "DEVUELTO";
      return <article className="profile-loan-card" key={loan.folio}>
        <header>
          <span className="activity-item__icon activity-item__icon--green"><BriefcaseBusiness size={17} aria-hidden="true" /></span>
          <div><h3>{loan.folio}</h3><p>{returned ? "Devuelto el" : uiLabel("Devolución prevista")} {displayDate(returned ? loan.returnedDate : loan.dueDate)}</p></div>
          <span className={timing.reminder ? "profile-status profile-status--pending" : "profile-status"}>{timing.label}</span>
        </header>
        {loan.records?.length ? <div className="table-scroll">
          <table className="data-table profile-loan-table">
            <caption className="sr-only">{uiLabel("Expedientes del préstamo")}{" "}{loan.folio}</caption>
            <thead><tr><th>{uiLabel("Expediente")}</th><th>{uiLabel("Número")}</th><th>{uiLabel("Devolución")}</th><th>{uiLabel("Acciones")}</th></tr></thead>
            <tbody>{loan.records.map(record => {
              const returnedOn = record.returnedDate || (returned ? loan.returnedDate : null);
              const key = loan.folio + ":" + record.id;
              const id = detailId + "-" + key;
              const details = record.details;
              const expanded = openRecord === key;
              const fields: [string, string | null][] = details ? [
                ["Año del expediente", details.year],
                ["Clave archivística", details.classificationCode],
                ["Nombre", record.title],
                ["Sección", [details.sectionCode, details.sectionName].filter(Boolean).join(" · ")],
                ["Serie", [details.seriesCode, details.seriesName].filter(Boolean).join(" · ")],
                ["Folio del inventario", details.inventoryFolio],
                ["Legajos", details.filesCount],
                ["Tradición documental", uiLabel(traditionLabels[details.tradition ?? ""] ?? "")],
              ] : [];
              return <Fragment key={key}><tr>
                <td><span className="profile-record-title"><FileText size={16} aria-hidden="true" /><span>{record.title || "Expediente sin título"}</span></span></td>
                <td>{record.number || "—"}</td>
                <td>{returnedOn ? displayDate(returnedOn) : returned ? uiLabel("Devuelto") : uiLabel("Pendiente")}</td>
                <td>{details ? <button type="button" className="button button--secondary" aria-expanded={expanded}
                  aria-controls={expanded ? id : undefined} onClick={() => setOpenRecord(expanded ? null : key)}>
                  {uiLabel(expanded ? "Ocultar detalles" : "Ver detalles")}
                </button> : <span>—</span>}</td>
              </tr>{details && expanded && <tr id={id}><td colSpan={4} className="profile-loan-record-details">
                <dl>{fields.map(([label,value]) => <div key={label}>
                  <dt>{uiLabel(label)}</dt><dd>{value || "—"}</dd>
                </div>)}</dl>
                {record.returnIncident && <p className="mt-2 whitespace-pre-wrap"><strong>{uiLabel("Incidencia de devolución")}</strong> · {record.returnIncident}</p>}
              </td></tr>}</Fragment>;
            })}</tbody>
          </table>
        </div> : <p className="profile-activity-empty">{loan.record || "Expediente sin identificar"}</p>}
        {reports.filter(report=>report.loanFolio===loan.folio).map(report=><details className="profile-loan-report" key={report.id}>
          <summary>{uiLabel("Reporte de no devolución")} · {report.number}</summary>
          <p>{displayDate(report.date)} · {report.loanStatus==="DEVUELTO"?uiLabel("Devuelto"):uiLabel("Pendiente de devolución")}</p>
          <p className="whitespace-pre-wrap">{report.reason}</p>
        </details>)}
      </article>;
    })}
    {!loading && !error && !filtered.length && <p className="profile-activity-empty">{focused ? "El préstamo de esta notificación ya no está disponible." : view === "pending" ? "No tienes préstamos por devolver." : "No tienes préstamos devueltos."}</p>}
    {filtered.length > 0 && <PageControls page={current} pages={pages} total={filtered.length} onChange={setPage} />}
  </>;
}

export default function ProfileActivityDialog({view,user,role,permissions,allowed,records,transfers,onClose,onOpenTransfer,onOpenRecord,onOpenNotice,targetFolio}: {
  onOpenNotice: (notice: ProfileNotice) => void; targetFolio?: string;
  view: ProfileActivityView; user: UserRecord; role: Role; permissions: string[]; allowed: HomeModule[];
  records: ArchivalRecord[]; transfers: DocumentaryTransfer[];
  onClose: () => void; onOpenTransfer: (folio:string) => void; onOpenRecord: (record:ArchivalRecord) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const dialog = useRef<HTMLDialogElement>(null);
  const t = useInterfaceText();
  const [openMissing,setOpenMissing] = useState<ProfileNotice>();
  const [personalLoans,setLoans] = useState<PersonalLoan[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [today,setToday] = useState(() => new Date());
  const loanRevision = useLiveRevision("loans");
  const serverNotices = useProfileNotices(user.id,role,user.roles,view === "notifications" || view === "loans");
  useEffect(() => { dialog.current?.showModal(); },[]);
  useEffect(() => {
    if (view === "notifications") return;
    let active = true;
    const refresh = async () => {
      setToday(new Date());
      try {
        const data = await homeApi.personalLoans();
        if (active) setLoans(data);
        if (active) setError("");
      } catch {
        if (active) setError("No se pudieron consultar tus préstamos.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    return () => { active=false; };
  },[user.id,view,loanRevision]);

  const busy = view === "notifications" ? serverNotices.loading : loading;
  const message = view === "notifications" ? serverNotices.error : error;
  const tasks = allowed.includes("transferencias") ? assignedTransferTasks(user,role,transfers,permissions) : [];
  const last = allowed.includes("tramite") ? lastActiveInventory(user,records) : undefined;
  const activeLoans = personalLoans.filter(loan => loan.status !== "DEVUELTO");
  const viewText = {
    notifications: ["My notifications","Review your notifications and open related records."],
    pending: ["My tasks","Review actions that need your attention."],
    loans: ["My loans","Review your borrowed records and return dates."],
  } as const;
  const { title, description, icon: Icon } = views[view];

  return <dialog ref={dialog} className="modal profile-activity-dialog" aria-labelledby="profile-activity-title" onClose={onClose}>
    <header className="modal__header profile-activity-header">
      <div className="profile-activity-heading">
        <span className="activity-item__icon activity-item__icon--green"><Icon size={20} aria-hidden="true"/></span>
        <div><h2 id="profile-activity-title">{t(title,viewText[view][0])}</h2><p>{t(description,viewText[view][1])}</p></div>
      </div>
      <button type="button" className="header-icon" aria-label={t("Cerrar","Close")} onClick={() => dialog.current?.close()}><X size={20}/></button>
    </header>
    <div className="modal__body profile-activity-body">
      {busy && <p role="status">{t("Cargando…","Loading…")}</p>}
      {message && <p className="field-error" role="alert">{message}</p>}
      {view === "notifications" && <Notifications notices={serverNotices.notices.filter(notice => allowed.includes(notice.module))}
        markRead={serverNotices.markRead} onOpenNotice={notice => {
          if (notice.missingLoan) setOpenMissing(notice);
          else onOpenNotice(notice);
        }} loading={busy} error={message} />}
      {view === "pending" && <>
        {!loading && !error && !tasks.length && !last && !activeLoans.length && <p className="profile-activity-empty">{t("No tienes pendientes.","You have no pending tasks.")}</p>}
        {tasks.map(({transfer,task}) => <article className="profile-activity-item home-pending--blue" key={transfer.id}>
          <span className="activity-item__icon activity-item__icon--green"><FolderArchive size={16} aria-hidden="true"/></span>
          <div><strong>{uiLabel(task.label)}</strong><small>{transfer.seriesNames?.join(", ") || uiLabel("Transferencia primaria")}</small></div>
          <button type="button" className="button button--secondary" onClick={()=>onOpenTransfer(transfer.folio)}>{uiLabel("Ver transferencia")}</button>
        </article>)}
        {last && <article className="profile-activity-item">
          <span className="activity-item__icon activity-item__icon--green"><Archive size={16} aria-hidden="true"/></span>
          <div><strong>{uiLabel("Último archivo activo en Trámite")}</strong><small>{last.cadidoSeriesName || last.cadidoCode} · {last.inventoryId}</small></div>
          <button type="button" className="button button--secondary" onClick={()=>onOpenRecord(last)}>{uiLabel("Ver archivo")}</button>
        </article>}
        {activeLoans.map(loan => <article key={loan.folio} className="profile-activity-item home-pending--amber">
          <span className="activity-item__icon activity-item__icon--gold"><Clock3 size={16} aria-hidden="true"/></span>
          <div><strong>{uiLabel("Devolver préstamo")}</strong><small>{loan.folio} · {loan.record || loan.inventory || uiLabel("Préstamo")}</small></div>
          <span className="profile-status profile-status--pending">{personalLoanTiming(loan,today).label}</span>
        </article>)}
      </>}
      {view === "loans" && <MyLoans reports={serverNotices.notices.flatMap(notice=>notice.report?[notice.report]:[])} targetFolio={targetFolio} loans={personalLoans} today={today} loading={loading} error={error} />}
    </div>
    {openMissing && <MissingLoanDialog notices={[openMissing]} onClose={() => setOpenMissing(undefined)} />}
  </dialog>;
}
