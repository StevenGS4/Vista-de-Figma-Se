import { useLoanTestMode } from "./liveEvents";
import "./overdueReportDialog.css";
import { isLoanOfficeOpen, isLoanOverdue, isLoanWorkday, loanOfficeHours } from "../Backend/src/loan-timing.js";
import { useLocalizedLabels } from "./interfaceLabels";
import { todayInTepic } from "./tepicTime";
import { FormEvent, ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  Eye,
  FileCheck2,
  Files,
  History,
  Inbox,
  MapPin,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { emptyLoanFilters, LoanFilterFields, loanStates, matchesLoanState, matchLoanFilters, matchLoanItem, type LoanView } from "./loanFilters";
import { RequesterHistoryDialog, RequesterHistoryPage } from "./LoanRequesterHistory";
import LoanPreviousLocations from "./LoanPreviousLocations";
import LoanReturnLocations, { returnLocationText, type ReturnLocationMap } from "./LoanReturnLocations";
import LocationShelf from "./LocationShelf";
import RowActionsMenu from "./RowActionsMenu";
import { Role, UserRecord, areaName, areas, fullName } from "./data";
import { loanApi, concentrationApi, type LoanEligibleUser, type OverdueLoanReport } from "./api";
import { ArchivalLoan, effectiveLoanStatus, todayIso, type LoanReturnCondition } from "./loans";
import { ArchivalRecord, cadidoSections, locationSummary } from "./records";

type PanelView = "requester-history" | "summary" | "reports" | "list" | "select" | "form" | "detail" | "return" | "history";
type LoanFilter = Exclude<LoanView, "Todos">;

const loanTraditionLabels: Record<string, string> = { ORIGINAL: "Original", COPIA: "Copia", AMBAS: "Original y copia" };

const returnHoursLabel = "Horario de devolución en Nayarit, de lunes a viernes";
const returnHours = loanOfficeHours.opens + "–" + loanOfficeHours.closes;

const formatDate = (value: string) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX") : "Sin registro";

const offsetDate = (days: number) => {
  const date = new Date(`${todayIso()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const physicalCondition = (value?: LoanReturnCondition | "") =>
  value === "GOOD" ? "Buen estado" : value === "ISSUE" ? "Con incidencias" : "Sin registro";

async function downloadLoanReceipt(loan: ArchivalLoan, record?: ArchivalRecord) {
  const { jsPDF } = await import("jspdf");
  // The supplied CIS template uses 8.5 × 5.5 in landscape and 73 pt side margins.
  const pdf = new jsPDF({ orientation:"landscape", unit:"pt", format:[612,396] });
  const records = loan.items?.length ? loan.items : [{
    foliosCount:record?.foliosCount, title:record?.title || "",
  }];
  const left=73, right=539;
  const field=(label:string,value:string,y:number,start=left,end=right)=>{
    pdf.setFont("helvetica","bold").setFontSize(12.5).text(label,start,y);
    const x=start+pdf.getTextWidth(label)+6;
    pdf.setFont("helvetica","normal");
    const available=end-x;
    let size=12.5;
    while(pdf.getTextWidth(value)>available && size>9) pdf.setFontSize(--size);
    if (pdf.getTextWidth(value)<=available){
      pdf.text(value,x,y);
      pdf.line(x,y+2,end,y+2);
      return 0;
    }
    const words:string[]=pdf.splitTextToSize(value,available);
    pdf.text(words[0],x,y);
    pdf.line(x,y+2,end,y+2);
    const continued=words.slice(1).join(" ");
    const fullWidth=end-start;
    pdf.setFontSize(Math.max(6,size*Math.min(1,fullWidth/Math.max(fullWidth,pdf.getTextWidth(continued)))));
    pdf.text(continued,start,y+11);
    pdf.line(start,y+13,end,y+13);
    return 11;
  };
  pdf.setProperties({title:`Control de préstamo CIS · ${loan.folio}`});
  for(const [index,item] of records.entries()){
    if(index)pdf.addPage();
    pdf.setFont("helvetica","bold").setFontSize(19.5).text("CONTROL DE PRÉSTAMO DE EXPEDIENTES",306,49,{align:"center"});
    pdf.setFontSize(18.5).text("CENTRO INTEGRAL DE SERVICIOS (CIS)",306,71,{align:"center"});
    const folioShift=field("No. DE FOLIO DEL EXPEDIENTE",item.foliosCount ?? "",105,left,411);
    const titleShift=field("NOMBRE DEL EXPEDIENTE:",item.title,135+folioShift);
    if(!titleShift)pdf.line(left,165+folioShift,right,165+folioShift);
    const areaShift=field("UNIDAD ADMINISTRATIVA SOLICITANTE:",areaName(loan.requestingAreaId),193+folioShift);
    const receiverShift=field("NOMBRE DE QUIEN RECIBE EL (LOS) EXPEDIENTE(S):",loan.receivedBy,223+folioShift+areaShift);
    const extra=folioShift+areaShift;
    if(!receiverShift)pdf.line(left,253+extra,right,253+extra);
    field("FECHA DE SOLICITUD:",formatDate(loan.loanDate),281+extra,left,317);
    field("FECHA DE DEVOLUCIÓN:",formatDate(loan.actualReturnDate || loan.expectedReturnDate),281+extra,322,right);
    pdf.line(93,342+extra,297,342+extra);pdf.line(340,342+extra,519,342+extra);
    pdf.setFont("helvetica","bold").setFontSize(12.5);
    pdf.text("ENTREGO",197,358+extra,{align:"center"});
    pdf.text("RECIBIO",439,358+extra,{align:"center"});
  }
  pdf.save(`Control-CIS-${loan.folio}.pdf`);
}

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

function LoanStatusBadge({ loan, now }: { loan: ArchivalLoan; now?: Date }) {
  const uiLabel = useLocalizedLabels();
  const status = effectiveLoanStatus(loan, now);
  const icon =
    status === "Devuelto" ? (
      <CheckCircle2 size={12} />
    ) : status === "Vencido" || status === "No entregado" ? (
      <AlertCircle size={12} />
    ) : (
      <Clock3 size={12} />
    );
  return (
    <span className={`loan-status loan-status--${status === "No entregado" ? "vencido" : status.toLowerCase()}`}>
      {icon}
      {uiLabel(status)}
    </span>
  );
}

function recordFor(records: ArchivalRecord[], id: string) {
  return records.find((record) => record.id === id);
}

const loanRecordIds = (loan: ArchivalLoan) => loan.recordIds ?? [loan.recordId];

function LoanTray({
  initialSearch = "",
  canCreate,
  canReturn,
  loans,
  onCreate,
  onOpen,
  onReport,
  onViewReports,
  onViewSummary,
  onViewRequesterHistory,
  records,
}: {
  initialSearch?: string;
  canCreate: boolean;
  canReturn: boolean;
  loans: ArchivalLoan[];
  onCreate: () => void;
  onReport: (loan: ArchivalLoan) => void;
  onViewReports: () => void;
  onViewSummary: () => void;
  onViewRequesterHistory: () => void;
  onOpen: (loan: ArchivalLoan, action?: "return" | "history") => void;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [filter, setFilter] = useState<LoanFilter>(() => {
    const selected=loans.find(item=>item.folio===initialSearch);
    if(!selected)return "Activos";
    const state=effectiveLoanStatus(selected);
    return state==="Devuelto"?"Devueltos":state==="Vencido"?"Vencidos":state==="No entregado"?"Ocultos no entregados":"Activos";
  });
  const [search, setSearch] = useState(initialSearch);
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState(emptyLoanFilters);
  const [applied, setApplied] = useState(emptyLoanFilters);
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const now = useLoanClock();
  const filtered = useMemo(
    () =>
      loans.filter((loan) => {
        const record = recordFor(records, loan.recordId);
        const query = search.trim().toLowerCase();
        return (
          matchesLoanState(loan, filter, now) && matchLoanFilters(loan, applied) &&
          (!query ||
            loan.folio.toLowerCase().includes(query) ||
            loan.requesterName.toLowerCase().includes(query) ||
            record?.recordNumber.toLowerCase().includes(query) ||
            record?.title.toLowerCase().includes(query) ||
            loan.items?.some(item => [item.number, item.title, item.classification]
              .some(value => value?.toLowerCase().includes(query))))
        );
      }),
    [filter, loans, records, search, applied, now],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <>
      <div className="records-page-heading">
        <div>
          <h2>{uiLabel("Préstamos y devoluciones")}</h2>
          <p>{uiLabel("Controla la entrega física y devolución de expedientes en concentración.")}</p>
        </div>
        <div className="loan-heading-actions">
          <RowActionsMenu label={uiLabel("Más opciones de préstamos")} width={276} actions={[
            {label:"Reportes de préstamos vencidos",icon:<FileCheck2 size={16}/>,onSelect:onViewReports},
            {label:"Concentrado de préstamos",icon:<Download size={16}/>,onSelect:onViewSummary},
            {label:"Historial del solicitante",icon:<History size={16}/>,onSelect:onViewRequesterHistory},
          ]}/>
          {canCreate && <Button className="button--primary" onClick={onCreate}><Plus size={17}/>{uiLabel("Registrar préstamo")}</Button>}
        </div>
      </div>
      <section className="surface loan-tray">
        <div className="records-filter-head">
          <div>
            <h3>{uiLabel("Bandeja de préstamos")}</h3>
            <p>{loans.length}{" "}{uiLabel("préstamos registrados")}</p>
          </div>
          <span className="demo-label">{uiLabel("Préstamos registrados")}</span>
        </div>
        <div className="loan-filterbar">
          <div className="transfer-tabs">
            {loanStates.filter(item => item !== "Todos").map((item) => (
              <button
                className={filter === item ? "is-active" : ""}
                key={item}
                onClick={() => {
                  setFilter(item);
                  setPage(1);
                }}
              >
                {uiLabel(item)}
                <span>
                  {
                    loans.filter(loan => matchesLoanState(loan, item, now)).length
                  }
                </span>
              </button>
            ))}

          </div>
          <div className="loan-search-controls"><label className="search-box">
            <Search size={17} />
            <input
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder={uiLabel("Buscar folio, expediente o solicitante...")}
              value={search}
            />
          </label>
          <button type="button" className="button button--secondary" aria-expanded={showFilters}
            onClick={()=>setShowFilters(open=>!open)}>
            <SlidersHorizontal size={16}/>{uiLabel(showFilters ? "Ocultar filtros" : "Filtros")}
          </button></div>
        </div>
        {showFilters && <div className="loan-filter-tools">
          <form onSubmit={event=>{event.preventDefault();setApplied(draft);setPage(1);}}>
            <LoanFilterFields filters={draft} loans={loans} onChange={setDraft} actions={<div className="loan-filter-inline-actions">
              <Button className="button--secondary" onClick={()=>{setDraft(emptyLoanFilters);setApplied(emptyLoanFilters);setSearch("");setPage(1);}}>{uiLabel("Limpiar filtros")}</Button>
              <Button className="button--primary" type="submit">{uiLabel("Aplicar filtros")}</Button>
            </div>}/>
            <p className="field-hint">{uiLabel("El folio PRE identifica el préstamo. El sistema lo genera al registrar la entrega con el año y un identificador aleatorio.")}</p>
          </form>
        </div>}
        <div className="table-scroll">
          <table className="data-table loan-table">
            <thead>
              <tr>
                <th>{uiLabel("Sección")}</th>
                <th>{uiLabel("Serie")}</th>
                <th>{uiLabel("Número de expediente")}</th>
                <th>{uiLabel("Título")}</th>
                <th>{uiLabel("Área solicitante")}</th>
                <th>{uiLabel("Solicitante")}</th>
                <th>{uiLabel("Fecha de préstamo")}</th>
                <th>{uiLabel("Devolución prevista")}</th>
                <th>{uiLabel("Estado")}</th>
                <th className="align-right">{uiLabel("Acciones")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((loan) => {
                const record = recordFor(records, loan.recordId);
                const count = loan.items?.length ?? loan.deliveredRecordIds?.length ?? 1;
                const active = loan.status === "Activo";
                const sections = [...new Set(loan.items?.map(item => item.sectionName).filter(Boolean))];
                const series = [...new Set(loan.items?.map(item => item.seriesName).filter(Boolean))];
                return (
                  <tr key={loan.id}>
                    <td className="loan-classification-cell">
                      <button type="button" className="record-number-link" onClick={() => onOpen(loan)}
                        aria-label={`${uiLabel("Ver detalle")} · ${sections.join(" · ") || record?.cadidoSectionName || "—"}`}>
                        {sections.join(" · ") || record?.cadidoSectionName || "—"}
                      </button>
                    </td>
                    <td className="loan-classification-cell">
                      {series.join(" · ") || record?.cadidoSeriesName || "—"}
                    </td>
                    <td>
                      <span className="record-id">{count > 1 ? `${count} expedientes` : loan.items?.[0]?.number || record?.recordNumber}</span>
                    </td>
                    <td>
                      <span className="record-subject" title={record?.title}>
                        {record?.title}
                      </span>
                    </td>
                    <td>{areaName(loan.requestingAreaId)}</td>
                    <td>{loan.requesterName}</td>
                    <td>{formatDate(loan.loanDate)}</td>
                    <td>{formatDate(loan.expectedReturnDate)}</td>
                    <td>
                      <LoanStatusBadge loan={loan} now={now} />
                    </td>
                    <td>
                      <RowActionsMenu
                        label={`Acciones para ${loan.folio}`}
                        width={200}
                        actions={[
                          { label: effectiveLoanStatus(loan, now) === "Vencido" ? "Ver detalle" : "Ver seguimiento", icon: <Eye size={16}/>,
                            onSelect: () => onOpen(loan) },
                          ...(active && canReturn ? [{
                            label: "Registrar devolución",
                            icon: <RotateCcw size={15}/>,
                            onSelect: () => onOpen(loan, "return"),
                          }] : []),
                          ...(effectiveLoanStatus(loan, now) === "Vencido" ? [{
                            label: loan.overdueReportComment ? "Emitir reporte (ya emitido)" : "Emitir reporte",
                            disabled: Boolean(loan.overdueReportComment),
                            icon: <FileCheck2 size={15}/>, onSelect: () => onReport(loan),
                          }] : []),
                          { label: "Ver historial", icon: <History size={15}/>,
                            onSelect: () => onOpen(loan, "history") },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && (
            <div className="empty-state">
              <Inbox size={31} />
              <strong>{uiLabel("No hay préstamos en esta vista")}</strong>
              <p>{uiLabel("Selecciona otro estado o realiza una búsqueda diferente.")}</p>
            </div>
          )}
        </div>
        <div className="pagination">
          <span>{uiLabel("Mostrando")}{" "}{visible.length ? (currentPage - 1) * pageSize + 1 : 0}–
            {Math.min(currentPage * pageSize, filtered.length)}{" "}{uiLabel("de")}{" "}{filtered.length}
          </span>
          <div>
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
              <ChevronLeft size={16} />
            </button>
            <span>{uiLabel("Página")}{" "}{currentPage}{" "}{uiLabel("de")}{" "}{pageCount}
            </span>
            <button disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

function useLoanClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return now;
}

function LoanSummary({loans,onBack}:{loans:ArchivalLoan[];onBack:()=>void}) {
  const label = useLocalizedLabels();
  const filterId = useId();
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState(emptyLoanFilters);
  const [status, setStatus] = useState<LoanView>("Activos");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const now = useLoanClock();
  const rows = loans.filter(loan => matchLoanFilters(loan, filters)).flatMap(loan =>
    (loan.items ?? []).filter(item => matchLoanItem(item, filters) && (item.returnedDate
      ? status === "Todos" || status === "Devueltos"
      : status !== "Devueltos" && matchesLoanState(loan, status, now))).map(item => ({ loan, item })));

  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const visible = rows.slice(firstIndex, firstIndex + pageSize);

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      const byLoan = new Map<string, string[]>();
      for (const { loan, item } of rows) {
        const ids = byLoan.get(loan.id) ?? [];
        ids.push(item.id);
        byLoan.set(loan.id, ids);
      }
      await loanApi.downloadSummary([...byLoan].map(([loanId, recordIds]) => ({ loanId, recordIds })), status);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo generar el concentrado.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="loan-detail-page loan-workspace-page">
      <button type="button" className="text-button loan-workspace-back" onClick={onBack}>
        <ArrowLeft size={17} />{label("Volver a la bandeja")}
      </button>
      <section className="surface loan-report-view loan-summary-workspace" aria-labelledby="loan-summary-title">
        <header className="loan-report-header">
          <span className="loan-report-header-icon"><BriefcaseBusiness size={26} aria-hidden="true" /></span>
          <h2 id="loan-summary-title">{label("Concentrado de préstamos")}</h2>
          <span className="loan-report-count" aria-live="polite"><strong>{rows.length}</strong> {label(rows.length === 1 ? "expediente" : "expedientes")}</span>
        </header>
        <div className="loan-report-body">
          <div className="loan-summary-toolbar">
            <div>
              <button type="button" className="button button--secondary" aria-expanded={showFilters}
                aria-controls={filterId} onClick={() => setShowFilters(open => !open)}>
                <SlidersHorizontal size={16} />{label(showFilters ? "Ocultar filtros" : "Filtros")}
              </button>
              <span className="loan-summary-scope">{label("Estado")} · {label(status)}</span>
            </div>
            <Button className="button--primary" disabled={busy || !rows.length} onClick={download}>
              <Download size={16} />{label(busy ? "Generando Excel…" : "Descargar Excel")}
            </Button>
          </div>
          <div id={filterId} className="loan-view-filters loan-summary-filters" hidden={!showFilters}>
            <label className="form-field max-w-xs">
              <span>{label("Estado")}</span>
              <select value={status} onChange={event => { setStatus(event.target.value as LoanView); setPage(1); }}>
                {loanStates.map(state => <option key={state} value={state}>{label(state)}</option>)}
              </select>
            </label>
            <LoanFilterFields filters={filters} loans={loans} onChange={next => { setFilters(next); setPage(1); }} actions={
              <Button className="button--secondary" onClick={() => { setFilters(emptyLoanFilters); setStatus("Activos"); setPage(1); }}>
                {label("Limpiar filtros")}
              </Button>
            } />
          </div>
          {rows.length ? (
            <div className="table-scroll loan-result-table" tabIndex={0} role="region" aria-label={label("Concentrado de préstamos")}>
              <table className="data-table">
                <thead>
                  <tr>{["Folio de préstamo", "Expediente", "Ubicación al prestar", "Fecha del préstamo", "Solicitante", "Estado al entregar", "Estado"].map(heading =>
                    <th key={heading} scope="col">{label(heading)}</th>
                  )}</tr>
                </thead>
                <tbody>{visible.map(({ loan, item }) => {
                  const itemStatus = item.returnedDate ? "Devuelto" : matchesLoanState(loan, "Próximos a vencer", now)
                    ? "Próximo a vencer" : effectiveLoanStatus(loan, now);
                  return (
                    <tr key={loan.id + "-" + item.id}>
                      <td>{loan.folio}</td>
                      <td><strong>{item.title}</strong></td>
                      <td>{item.sourceLocation || item.location || "—"}</td>
                      <td>{formatDate(loan.loanDate)}</td>
                      <td>{loan.requesterName}</td>
                      <td>{label(physicalCondition(item.deliveryCondition))}</td>
                      <td><span className="loan-report-status" data-overdue={itemStatus === "Vencido" || itemStatus === "No entregado"}>{label(itemStatus)}</span></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          ) : (
            <div className="loan-report-empty">
              <span><Inbox size={30} aria-hidden="true" /></span>
              <strong>{label("No hay expedientes para los filtros seleccionados.")}</strong>
            </div>
          )}
          {rows.length > pageSize && (
            <div className="pagination">
              <span>{label("Mostrando")} {firstIndex + 1}–{firstIndex + visible.length} {label("de")} {rows.length}</span>
              <div>
                <button type="button" aria-label={label("Anterior")} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                  <ChevronLeft size={16} />
                </button>
                <span>{label("Página")} {currentPage} {label("de")} {pageCount}</span>
                <button type="button" aria-label={label("Siguiente")} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
          {error && <p className="field-error" role="alert">{label(error)}</p>}
        </div>
      </section>
    </div>
  );
}

function OverdueReports({loans,onOpen,onBack}:{loans:ArchivalLoan[];onOpen:(loan:ArchivalLoan)=>void;onBack:()=>void}) {
  const uiLabel = useLocalizedLabels();
  const [opened,setOpened]=useState<OverdueLoanReport|null>(null);
  const [reports, setReports] = useState<OverdueLoanReport[]>([]);
  const [area, setArea] = useState("");
  const [requester, setRequester] = useState("");
  const filterId = useId();
  const [showFilters, setShowFilters] = useState(false);
  const [draft, setDraft] = useState(emptyLoanFilters);
  const [applied, setApplied] = useState(emptyLoanFilters);
  const [draftStatus, setDraftStatus] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    loanApi.reports().then(items => { if (active) setReports(items); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "No se pudieron cargar los reportes."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const areaOptions = [...new Set(reports.map(report => report.areaId))]
    .sort((left, right) => areaName(left).localeCompare(areaName(right), "es"));
  const byArea = reports.filter(report => !area || report.areaId === area);
  const requesters = [...new Map(byArea.map(report => [report.requesterId, report.requesterName]))]
    .sort(([, left], [, right]) => left.localeCompare(right, "es"));
  const reportLoans = byArea.filter(report => !requester || report.requesterId === requester).map(report => {
    const loan = loans.find(item => item.folio === report.loanFolio);
    return {
      report,
      requestingAreaId: report.areaId,
      requesterName: report.requesterName,
      folio: report.loanFolio,
      loanDate: report.loanDate || loan?.loanDate || "",
      items: report.items?.length ? report.items : loan?.items,
    };
  });
  const filtered = reportLoans
    .filter(loan => (!status || loan.report.loanStatus === status) && matchLoanFilters(loan, applied))
    .map(loan => loan.report);
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const firstIndex = (currentPage - 1) * pageSize;
  const visible = filtered.slice(firstIndex, firstIndex + pageSize);
  const hasFilters = Boolean(area || requester || status || Object.values(applied).some(Boolean));
  const clearFilters = () => {
    setArea("");
    setRequester("");
    setDraft(emptyLoanFilters);
    setApplied(emptyLoanFilters);
    setDraftStatus("");
    setStatus("");
    setPage(1);
  };
  return (
    <div className="loan-detail-page loan-workspace-page">
      <button type="button" className="text-button loan-workspace-back" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel("Volver a la bandeja")}
      </button>
      <section className="surface loan-report-view" aria-labelledby="loan-report-view-title">
        <header className="loan-report-header">
          <span className="loan-report-header-icon"><FileCheck2 size={26} aria-hidden="true" /></span>
          <h2 id="loan-report-view-title">{uiLabel("Reportes de préstamos vencidos")}</h2>
          {!loading && !error && <span className="loan-report-count"><strong>{filtered.length}</strong> {uiLabel(filtered.length === 1 ? "reporte" : "reportes")}</span>}
        </header>
        <div className="loan-report-body">
          <div className="loan-report-filters">
            <label>{uiLabel("Área solicitante")}
              <select className="filter-select" value={area} disabled={!areaOptions.length}
                onChange={event => { setArea(event.target.value); setRequester(""); setPage(1); }}>
                <option value="">{uiLabel("Todas las áreas")}</option>
                {areaOptions.map(id => <option key={id} value={id}>{areaName(id)}</option>)}
              </select>
            </label>
            <label>{uiLabel("Solicitante")}
              <select className="filter-select" value={requester} disabled={!requesters.length}
                onChange={event => { setRequester(event.target.value); setPage(1); }}>
                <option value="">{uiLabel("Todos los solicitantes")}</option>
                {requesters.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <div className="loan-report-filter-actions">
              <button type="button" className="button button--secondary" aria-expanded={showFilters}
                aria-controls={filterId} onClick={() => setShowFilters(open => !open)}>
                <SlidersHorizontal size={16} />{uiLabel(showFilters ? "Ocultar filtros" : "Filtros")}
              </button>
              {hasFilters && !showFilters && <Button className="button--secondary" onClick={clearFilters}>
                <X size={16} />{uiLabel("Limpiar filtros")}
              </Button>}
            </div>
          </div>
          <form id={filterId} className="loan-view-filters loan-summary-filters" hidden={!showFilters}
            onSubmit={event => {
              event.preventDefault();
              setApplied(draft);
              setStatus(draftStatus);
              setPage(1);
            }}>
            <label className="form-field max-w-xs">
              <span>{uiLabel("Estado")}</span>
              <select value={draftStatus} onChange={event => setDraftStatus(event.target.value)}>
                <option value="">{uiLabel("Todos")}</option>
                <option value="ACTIVO">{uiLabel("Vencidos")}</option>
                <option value="DEVUELTO">{uiLabel("Devueltos")}</option>
              </select>
            </label>
            <LoanFilterFields filters={draft} loans={reportLoans} onChange={setDraft} hidePeople
              actions={<div className="loan-filter-inline-actions">
                <Button className="button--secondary" onClick={clearFilters}>{uiLabel("Limpiar filtros")}</Button>
                <Button className="button--primary" type="submit">{uiLabel("Aplicar filtros")}</Button>
              </div>} />
          </form>
        {loading ? <p className="loan-report-message" role="status">{uiLabel("Cargando reportes…")}</p> :
          error ? <p className="loan-report-message" role="alert">{uiLabel(error)}</p> :
          filtered.length ? <div className="table-scroll loan-result-table"><table className="data-table">
            <thead><tr><th>{uiLabel("Reporte")}</th><th>{uiLabel("Préstamo")}</th><th>{uiLabel("Expedientes")}</th><th>{uiLabel("Área")}</th><th>{uiLabel("Solicitante")}</th><th>{uiLabel("Fecha del préstamo")}</th><th>{uiLabel("Vencimiento")}</th><th>{uiLabel("Emisión")}</th><th>{uiLabel("Estado")}</th><th>{uiLabel("Acciones")}</th></tr></thead>
            <tbody>{visible.map(report => (
              <tr key={report.id}>
                <td><strong>{report.number}</strong></td><td>{report.loanFolio}</td><td>{(report.items??[]).map(item=>item.title).join(" · ")||"—"}</td><td>{areaName(report.areaId)}</td>
                <td>{report.requesterName}</td><td>{formatDate(report.loanDate??"")}</td><td>{formatDate(report.dueDate)}</td><td>{formatDate(report.date)}</td>
                <td><span className="loan-report-status" data-overdue={report.loanStatus === "ACTIVO"}>
                  {uiLabel(report.loanStatus === "ACTIVO" ? "Vencido" : "Devuelto")}
                </span></td>
                <td><RowActionsMenu label={`Acciones de ${report.number}`} actions={[{label:"Ver reporte",icon:<Eye size={16}/>,onSelect:()=>setOpened(report)}]}/></td>
              </tr>
            ))}</tbody>
          </table></div> : <div className="loan-report-empty" role="status">
            <span><Inbox size={30} aria-hidden="true" /></span>
            <strong>{uiLabel(reports.length ? "No hay reportes para los filtros seleccionados." : "Aún no hay reportes de préstamos vencidos.")}</strong>
          </div>}
          {filtered.length > pageSize && (
            <div className="pagination">
              <span>{uiLabel("Mostrando")} {firstIndex + 1}–{firstIndex + visible.length} {uiLabel("de")} {filtered.length}</span>
              <div>
                <button type="button" aria-label={uiLabel("Anterior")} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                  <ChevronLeft size={16} />
                </button>
                <span>{uiLabel("Página")} {currentPage} {uiLabel("de")} {pageCount}</span>
                <button type="button" aria-label={uiLabel("Siguiente")} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
        {opened && <OverdueReportDetail report={opened} loan={loans.find(loan=>loan.folio===opened.loanFolio)} onClose={()=>setOpened(null)} onOpen={onOpen}/>}
      </section>
    </div>
  );
}

function OverdueReportDetail({report,loan,onClose,onOpen}:{report:OverdueLoanReport;loan?:ArchivalLoan;onClose:()=>void;onOpen:(loan:ArchivalLoan)=>void}) {
  const label=useLocalizedLabels();
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const items = report.items?.length ? report.items : loan?.items ?? [];
  const facts = [
    ["Solicitante", report.requesterName],
    ["Área solicitante", areaName(report.areaId)],
    ["Folio de préstamo", report.loanFolio],
    ["Fecha del préstamo", formatDate(report.loanDate ?? "")],
    ["Vencimiento", formatDate(report.dueDate)],
    ["Fecha del reporte", formatDate(report.date)],
  ];

  return <dialog ref={dialog} className="modal overdue-report-dialog" aria-labelledby="overdue-report-title" onClose={onClose}>
    <header className="overdue-report-dialog__header">
      <div className="overdue-report-dialog__heading">
        <div className="overdue-report-dialog__icon"><FileCheck2 size={19} aria-hidden="true" /></div>
        <h2 id="overdue-report-title">{label("Reporte de no devolución")}</h2>
        <strong className="overdue-report-dialog__reference">{report.number}</strong>
      </div>
      <button type="button" className="icon-action" aria-label={label("Cerrar")} onClick={onClose}><X size={17} aria-hidden="true" /></button>
    </header>
    <div className="modal__body overdue-report-dialog__body">
      <dl className="overdue-report-dialog__facts">
        {facts.map(([name, value]) => <div key={name}><dt>{label(name)}</dt><dd>{value || "—"}</dd></div>)}
      </dl>
      {!!items.length && <section className="overdue-report-dialog__records">
        <h3><Files size={15} aria-hidden="true" />{label("Expedientes del reporte")}</h3>
        <ul>
          {items.map(item => {
            const returnedDate = loan?.items?.find(row => row.id === item.id)?.returnedDate;
            const reference = [item.classification, item.number].filter(Boolean).join(" · ");
            return <li key={item.id}>
              <div className="overdue-report-dialog__record-head">
                <div>
                  <h4>{item.title}</h4>
                  {reference && <p>{reference}</p>}
                </div>
                <span className="overdue-report-dialog__status" data-returned={Boolean(returnedDate)}>
                  {returnedDate ? label("Devuelto") + " · " + formatDate(returnedDate) : label("Pendiente de devolución")}
                </span>
              </div>
              {item.location && <p className="overdue-report-dialog__location"><MapPin size={14} aria-hidden="true" />{item.location}</p>}
              <dl className="overdue-report-dialog__record-facts">
                <div><dt>{label("Legajos")}</dt><dd>{item.filesCount ?? "—"}</dd></div>
                <div><dt>{label("Folios")}</dt><dd>{item.foliosCount ?? "—"}</dd></div>
                <div><dt>{label("Estado al entregar")}</dt><dd>{label(physicalCondition(item.deliveryCondition))}</dd></div>
              </dl>
            </li>;
          })}
        </ul>
      </section>}
      <section className="overdue-report-dialog__incident">
        <h3><AlertCircle size={15} aria-hidden="true" />{label("Incidencia registrada")}</h3>
        <p>{report.reason}</p>
      </section>
    </div>
    <footer className="modal__footer overdue-report-dialog__footer">
      {loan && <Button className="button--secondary" onClick={() => onOpen(loan)}>{label("Ver préstamo")}</Button>}
      <Button className="button--primary" onClick={onClose}>{label("Cerrar")}</Button>
    </footer>
  </dialog>;
}

function RecordSelector({
  loans, onBack, onSelect, records, selection,
}: {
  loans: ArchivalLoan[];
  onBack: () => void;
  onSelect: (records: ArchivalRecord[]) => void;
  records: ArchivalRecord[];
  selection: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [section, setSection] = useState("");
  const [series, setSeries] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(() => new Set(selection.map(record => record.id)));
  const [today, setToday] = useState(todayInTepic);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayInTepic()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const loansByRecord = useMemo(() => {
    const active = new Map<string, ArchivalLoan>();
    for (const loan of loans) {
      if (loan.status === "Activo") {
        for (const id of loanRecordIds(loan)) active.set(id, loan);
      }
    }
    return active;
  }, [loans]);
  const concentration = records.filter(record => record.stage === "Archivo de concentración");
  const missingLoanData = (record: ArchivalRecord) => {
    if (!record.receptionConfirmed) return "Recepción física pendiente";
    const validIndex = (value: string, max: number) => Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= max;
    if (!record.archiveZone.trim() || !record.room.trim() ||
      !validIndex(record.shelf, 25) || !validIndex(record.level, 4) || !validIndex(record.physicalSection, 4))
      return "Ubicación física incompleta";
    if (!record.concentrationData?.access || !record.concentrationData?.tradition)
      return "Completa las condiciones de acceso y la tradición documental";
    return "";
  };
  const isAvailable = (record: ArchivalRecord) => record.availability === "En archivo" &&
    !loansByRecord.has(record.id) && !missingLoanData(record);
  const removeSelection = (id: string) => setSelected(current => new Set([...current].filter(item => item !== id)));
  const remainingTime = (date?: string) => {
    const days = (Date.parse(date ?? "") - Date.parse(today)) / 86_400_000;
    if (!Number.isFinite(days)) return "Sin fecha prevista";
    if (days < 0) return `Vencido hace ${-days} ${days === -1 ? "día" : "días"}`;
    if (isLoanOverdue(date ?? "")) return "Vencido hoy";
    if (days === 0) return "Devuelve hoy";
    return days === 1 ? "Falta 1 día" : `Faltan ${days} días`;
  };
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const sectionName = (id: string) => cadidoSections.find(item => item.id === id)?.name || id || "Sin sección";
  const seriesOptions = new Map(concentration.filter(record => !section || record.cadidoSectionId === section)
    .map(record => [record.cadidoCode, record.cadidoSeriesName || record.cadidoCode]));
  const groups = new Map<string, ArchivalRecord[]>();
  for (const record of concentration) {
    const date = record.receptionDate || record.transferDate || record.inventoryDate || "";
    if ((area && record.areaId !== area) || (section && record.cadidoSectionId !== section) ||
      (series && record.cadidoCode !== series) || (from && date < from) || (until && (!date || date > until)) ||
      !terms.every(term => [record.title, record.recordNumber, record.archiveClassificationCode, record.cadidoCode,
        record.cadidoSeriesName, record.description].some(value => value?.toLowerCase().includes(term)))) continue;
    const key = record.cadidoSectionId + ":" + record.cadidoCode;
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }
  const grouped = [...groups].sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true }));
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(grouped.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const selectedRecords = concentration.filter(record => selected.has(record.id) && isAvailable(record));
  return (
    <div className="loan-select-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onBack}><ArrowLeft size={17} />{" "}{uiLabel("Volver a la bandeja")}</button>
          <h2>{uiLabel("Seleccionar expedientes para préstamo")}</h2>
          <p>{uiLabel("Despliega una serie y marca uno o varios expedientes disponibles.")}</p>
        </div>
        <span className="record-mode"><Archive size={16} />{" "}{uiLabel("Concentración")}</span>
      </div>
      <section className="surface select-record-card">
        <div className="loan-selection-filters" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))" }}>
          <label className="search-box"><Search size={16} />
            <input aria-label={uiLabel("Buscar expediente")} placeholder={uiLabel("Nombre, número o código CADIDO")} value={search}
              onChange={event => { setSearch(event.target.value); setPage(1); }} />
          </label>
          <select aria-label={uiLabel("Área")} value={area} onChange={event => { setArea(event.target.value); setPage(1); }}>
            <option value="">{uiLabel("Todas las áreas")}</option>
            {[...new Set(concentration.map(record => record.areaId))].sort().map(id => <option value={id} key={id}>{areaName(id)}</option>)}
          </select>
          <select aria-label={uiLabel("Sección documental")} value={section} onChange={event => { setSection(event.target.value); setSeries(""); setPage(1); }}>
            <option value="">{uiLabel("Todas las secciones")}</option>
            {[...new Set(concentration.map(record => record.cadidoSectionId).filter(Boolean))].sort().map(id => <option value={id} key={id}>{sectionName(id)}</option>)}
          </select>
          <select aria-label={uiLabel("Serie documental")} value={series} onChange={event => { setSeries(event.target.value); setPage(1); }}>
            <option value="">{uiLabel("Todas las series")}</option>
            {[...seriesOptions].sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true })).map(([code, title]) => <option value={code} key={code}>{code} · {title}</option>)}
          </select>
          <label className="loan-date-filter"><span>{uiLabel("Ingreso desde")}</span><input type="date" value={from} onChange={event => { setFrom(event.target.value); setPage(1); }} /></label>
          <label className="loan-date-filter"><span>{uiLabel("Hasta")}</span><input type="date" value={until} onChange={event => { setUntil(event.target.value); setPage(1); }} /></label>
          <Button className="button--secondary" onClick={() => { setArea(""); setSection(""); setSeries(""); setFrom(""); setUntil(""); setSearch(""); setPage(1); }}>{uiLabel("Limpiar filtros")}</Button>
        </div>
        {from && until && from > until && <p role="alert" className="px-5 py-2">{uiLabel("La fecha inicial debe ser anterior o igual a la final.")}</p>}
        <div className="grid gap-3 px-5 py-4">
          {grouped.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(([key, items]) => (
            <details key={key} className="overflow-hidden rounded-lg border border-[#d0d7d2] bg-[#faf9f5]" open={terms.length > 0 || Boolean(series) || undefined}>
              <summary className="cursor-pointer bg-[#edf0ec] px-4 py-3 text-sm font-semibold text-[#243931]">
                {sectionName(items[0].cadidoSectionId)} · {items[0].cadidoCode} · {items[0].cadidoSeriesName || uiLabel("Serie documental")} <small>({items.length})</small>
              </summary>
              <ul className="grid gap-2 p-3">
                {items.map(record => {
                  const activeLoan = loansByRecord.get(record.id);
                  const borrowed = Boolean(activeLoan) || record.availability === "Prestado";
                  const available = isAvailable(record);
                  return (
                    <li key={record.id}>
                      <label className={`flex flex-wrap items-center gap-3 rounded-md border p-3 ${available
                        ? "cursor-pointer border-[#c8d4cc] bg-white hover:bg-[#eef4ef]"
                         : "cursor-not-allowed loan-picker-unavailable"}`}>
                        <input type="checkbox" className="size-4 shrink-0 accent-[#205b4d]" checked={available && selected.has(record.id)}
                          disabled={!available} onChange={event => {
                            if (event.target.checked) setSelected(current => new Set([...current, record.id]));
                            else removeSelection(record.id);
                          }} />
                        <span className="min-w-0 grow break-words">
                          <strong className="block">{record.title}</strong>
                          <small className="text-[#687570]">{record.recordNumber} · {record.archiveClassificationCode || record.cadidoCode}</small>
                        </span>
                        {!available && (
                          <span className="grid gap-0.5 text-xs">
                            <span className="loan-picker-unavailable__badge">{uiLabel("No disponible")}</span>
                            {borrowed ? (
                              <>
                                <strong>{uiLabel("Prestado")}</strong>
                                <span>{remainingTime(activeLoan?.expectedReturnDate)}</span>
                                {activeLoan?.expectedReturnDate && <span>{uiLabel("Fecha prevista:")}{" "}{formatDate(activeLoan.expectedReturnDate)}</span>}
                              </>
                            ) : missingLoanData(record) && <small>{uiLabel(missingLoanData(record))}</small>}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
          {!grouped.length && <p className="py-4 text-center">{uiLabel("No hay expedientes que coincidan con los filtros.")}</p>}
        </div>
        <div className="pagination">
          <span>{uiLabel("Página")}{" "}{currentPage}{" "}{uiLabel("de")}{" "}{pageCount}</span>
          <div>
            <button type="button" aria-label={uiLabel("Página anterior")} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
            <button type="button" aria-label={uiLabel("Página siguiente")} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
          </div>
        </div>
        <section className="mx-5 mt-3 overflow-hidden rounded-lg border border-[#b4c4bb]" aria-labelledby="loan-selection-summary">
          <h3 id="loan-selection-summary" className="bg-[#edf0ec] px-4 py-3 text-sm font-semibold text-[#243931]">{uiLabel("Expedientes seleccionados")}</h3>
          {selectedRecords.length ? (
            <ul className="divide-y divide-[#d9e3dc] bg-[#f8f7f2] px-4">
              {selectedRecords.map(record => (
                <li key={record.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0 break-words">
                    <strong className="block text-[#173c34]">{record.title}</strong>
                    <small>{record.recordNumber}</small>
                  </span>
                  <button type="button" className="text-button" aria-label={`Quitar selección de ${record.recordNumber}`} onClick={() => removeSelection(record.id)}>
                    <X size={14} />{" "}{uiLabel("Quitar selección")}</button>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-3 text-sm text-[#687570]">{uiLabel("Todavía no has seleccionado expedientes.")}</p>}
        </section>
        <div className="flex flex-wrap items-center justify-end gap-3 p-4">
          <span aria-live="polite">{selectedRecords.length}{" "}{uiLabel("seleccionados")}</span>
          <Button className="button--primary" disabled={!selectedRecords.length} onClick={() => onSelect(selectedRecords)}>{uiLabel("Continuar")}</Button>
        </div>
      </section>
    </div>
  );
}

type LoanFormData = {
  requestingAreaId: string;
  requesterUserId: string;
  loanDate: string;
  expectedReturnDate: string;
  delivererUserId: string;
  receivedBy: string;
  observations: string;
};

function LoanField({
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

function LoanConfirmModal({
  onCancel,
  onConfirm,
  records,
}: {
  onCancel: () => void;
  onConfirm: () => Promise<void>;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [saving, setSaving] = useState(false);
  return (
    <div className="modal-backdrop">
      <div className="modal loan-confirm-modal">
        <div className="transfer-confirm-modal__icon">
          <BriefcaseBusiness size={23} />
        </div>
        <h2>{uiLabel("Confirmar entrega física")}</h2>
        <p>{uiLabel("Se registrará el préstamo de")}{" "}
          <strong>
            {records.length === 1 ? records[0].recordNumber : `${records.length} expedientes`}
          </strong>{" "}{uiLabel("y su disponibilidad cambiará a")}{" "}<strong>{uiLabel("Prestado")}</strong>.
        </p>
        <div className="transfer-rule">
          <ShieldCheck size={17} />{uiLabel("La etapa permanecerá en Archivo de concentración.")}</div>
        <div className="modal__footer">
          <Button className="button--secondary" disabled={saving} onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" disabled={saving} onClick={async () => {
            setSaving(true);
            try { await onConfirm(); } finally { setSaving(false); }
          }}>
            <Check size={17} />
            {saving ? "Registrando…" : "Confirmar entrega"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function LoanForm({
  currentUser,
  onBack,
  onConfirm,
  records,
}: {
  currentUser: UserRecord;
  onBack: () => void;
  onConfirm: (data: LoanFormData) => Promise<void>;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const record = records[0];
  const [form, setForm] = useState<LoanFormData>({
    requestingAreaId: "",
    requesterUserId: "",
    loanDate: todayIso(),
    expectedReturnDate: offsetDate(14),
    delivererUserId: "",
    receivedBy: "",
    observations: "",
  });
  const [staff, setStaff] = useState<LoanEligibleUser[]>([]);
  const [staffError, setStaffError] = useState("");
  const [staffLoading, setStaffLoading] = useState(true);
  const [requesterHistoryOpen, setRequesterHistoryOpen] = useState(false);
  const now = useLoanClock();
  const testMode = useLoanTestMode();
  const officeOpen = testMode || isLoanOfficeOpen(now);
  const staffDay = todayInTepic(now);
  const initializedDeliverer = useRef(false);
  useEffect(() => {
    let alive = true;
    loanApi.eligibleUsers().then(users => {
      if (!alive) return;
      setStaff(users);
      setStaffError("");
      if (!initializedDeliverer.current) {
        initializedDeliverer.current = true;
        setForm(current => ({
          ...current,
          delivererUserId: users.some(u => u.id === currentUser.id && u.canDeliver) ? currentUser.id : ""
        }));
      }
    }).catch(error => {
      if (alive) setStaffError(error instanceof Error ? error.message : "No fue posible consultar el personal");
    }).finally(() => { if (alive) setStaffLoading(false); });
    return () => { alive = false; };
  }, [currentUser.id, staffDay]);
  const requesterOptions = staff.filter(user => user.areaId === form.requestingAreaId);
  const delivererOptions = staff.filter(user => user.canDeliver);
  const requester = requesterOptions.find(user => user.id === form.requesterUserId);
  const recentIncidents = requester?.returnIncidentCount ?? 0;
  const nonReturns = requester?.nonReturnCount ?? 0;
  const historyShortcut = requester && (
    <Button className="button--secondary requester-history-shortcut" onClick={() => setRequesterHistoryOpen(true)}>
      <History size={16} />{uiLabel("Historial del solicitante")}
    </Button>
  );
  const [errors, setErrors] = useState<Partial<Record<keyof LoanFormData, string>>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  useEffect(() => { if (!officeOpen) setConfirmOpen(false); }, [officeOpen]);

  const update = (field: keyof LoanFormData, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };
  const validate = () => {
    const next: Partial<Record<keyof LoanFormData, string>> = {};
    if (!form.requestingAreaId) next.requestingAreaId = "Selecciona el área solicitante.";
    if (!staff.length || staffError || staffLoading) next.requesterUserId = "No se pudo cargar el catálogo del personal.";
    else if (!requesterOptions.some(user => user.id === form.requesterUserId))
      next.requesterUserId = "Selecciona un empleado activo del área solicitante.";
    if (!testMode && !isLoanOfficeOpen()) next.loanDate = "Los préstamos se entregan de lunes a viernes, de 08:00 a 13:30 (hora de Nayarit).";
    else if (!form.loanDate) next.loanDate = "Captura la fecha del préstamo.";
    if (!form.expectedReturnDate) next.expectedReturnDate = "Captura la fecha prevista.";
    else if (form.loanDate && form.expectedReturnDate < form.loanDate)
      next.expectedReturnDate = "La devolución prevista no puede ser anterior al préstamo.";
    else if (!testMode && !isLoanWorkday(form.expectedReturnDate))
      next.expectedReturnDate = "Selecciona una fecha de devolución de lunes a viernes";
    else if (!testMode && isLoanOverdue(form.expectedReturnDate))
      next.expectedReturnDate = "El horario de devolución de hoy ya terminó. Selecciona una fecha posterior";
    if (!delivererOptions.some(user => user.id === form.delivererUserId))
      next.delivererUserId = "Selecciona quién entrega, del personal autorizado.";
    if (!form.receivedBy.trim()) next.receivedBy = "Ingresa la persona que recibe.";
    setErrors(next);
    return !Object.keys(next).length;
  };
  return (
    <div className="loan-form-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={17} />{uiLabel("Cambiar selección")}</button>
          <h2>{uiLabel("Registrar préstamo")}</h2>
          <p>{uiLabel("Registra el préstamo y la entrega física. La autorización queda vinculada a tu cuenta.")}</p>
        </div>
        <span className="record-mode">
          <BriefcaseBusiness size={16} />{uiLabel("Nuevo préstamo")}</span>
      </div>
      <form
        className="surface loan-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (validate()) setConfirmOpen(true);
        }}
      >
        <section className="form-section">
          <div className="form-section__title">
            <span>
              <Files size={21} />
            </span>
            <div>
              <h3>{uiLabel("Expedientes seleccionados")}</h3>
            </div>
          </div>
          {records.length === 1 && <dl className="loan-record-readonly">
            {[
              ["Inventario de origen", record.inventoryId],
              ["Modalidad", uiLabel("Expediente individual")],
              ["Área generadora", areaName(record.areaId)],
              ["Código CADIDO", record.cadidoCode],
            ].map(([label, value]) => <div key={label}><dt>{uiLabel(label)}</dt><dd>{value}</dd></div>)}
            <div>
              <dt>{uiLabel("Estado")}</dt>
              <dd><span className="record-badge record-badge--green"><span />{uiLabel("En archivo")}</span></dd>
            </div>
          </dl>}
          <ul className="loan-selected-records">
            {records.map(item => <SelectedLoanRecord key={item.id} record={item} />)}
          </ul>
        </section>
        <section className="form-section">
          <div className="form-section__title">
            <span>
              <UserCheck size={21} />
            </span>
            <div>
              <h3>{uiLabel("Datos del préstamo")}</h3>
              <p>{uiLabel("Personas responsables y periodo previsto de consulta.")}</p>
            </div>
          </div>
          {staffError && <div className="validation-summary" role="alert">{uiLabel("No se pudo consultar el personal:")}{" "}{staffError}</div>}
          {staffLoading && <p className="field-hint">{uiLabel("Cargando personal autorizado…")}</p>}
          <div className="record-form-grid">
            <LoanField error={errors.requestingAreaId} label={uiLabel("Área solicitante")} required>
              <select
                value={form.requestingAreaId}
                onChange={(event) => {
                  setForm(current => ({ ...current, requestingAreaId: event.target.value, requesterUserId: "", receivedBy: "" }));
                  setErrors(current => ({ ...current, requestingAreaId: undefined, requesterUserId: undefined }));
                }}
              >
                <option value="">{uiLabel("Selecciona un área")}</option>
                {areas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {area.name}
                  </option>
                ))}
              </select>
            </LoanField>
            <LoanField error={errors.requesterUserId} label={uiLabel("Persona solicitante")} required>
              <select
                value={form.requesterUserId}
                onChange={(event) => {
                  const id=event.target.value;
                  const requester=requesterOptions.find(employee=>employee.id===id);
                  setForm(current=>({...current,requesterUserId:id,receivedBy:requester?.name??""}));
                  setErrors(current=>({...current,requesterUserId:undefined,receivedBy:undefined}));
                }}
                disabled={!form.requestingAreaId || staffLoading || Boolean(staffError)}
              >
                <option value="">{!form.requestingAreaId ? "Selecciona primero el área" : "Selecciona un empleado del área"}</option>
                {requesterOptions.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
            </LoanField>
            <LoanField error={errors.loanDate} label={uiLabel("Fecha del préstamo")} required>
              <input
                type="date"
                value={form.loanDate}
                readOnly
              />
            </LoanField>
            <LoanField
              error={errors.expectedReturnDate}
              label={uiLabel("Fecha prevista de devolución")}
              required
            >
              <input
                min={form.loanDate}
                type="date"
                value={form.expectedReturnDate}
                onChange={(event) => update("expectedReturnDate", event.target.value)}
              />
              <small className="field-hint">{uiLabel(returnHoursLabel)} · {returnHours}</small>
            </LoanField>
            <LoanField label={uiLabel("Persona que autoriza (sesión actual)")}>
              <input value={fullName(currentUser)} readOnly disabled />
            </LoanField>
            <LoanField error={errors.delivererUserId} label={uiLabel("Persona que entrega")} required>
              <select
                value={form.delivererUserId}
                onChange={(event) => update("delivererUserId", event.target.value)}
                disabled={staffLoading || Boolean(staffError)}
              >
                <option value="">{uiLabel("Selecciona quién entrega el expediente")}</option>
                {delivererOptions.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
            </LoanField>
            <LoanField error={errors.receivedBy} label={uiLabel("Persona que recibe")} required>
              <input
                value={form.receivedBy}
                onChange={(event) => update("receivedBy", event.target.value)}
              />
            </LoanField>
            <LoanField label={uiLabel("Observaciones")}>
              <textarea
                rows={3}
                value={form.observations}
                onChange={(event) => update("observations", event.target.value)}
              />
            </LoanField>
          </div>
        </section>
        <div className="concentration-location-form__footer loan-requester-footer">
          <div className="loan-requester-notice-slot" role="status">
            {requester && (recentIncidents > 0 || nonReturns > 0 ? (
              <aside className="loan-requester-notice">
                <AlertCircle size={18} aria-hidden="true" />
                <div>
                  <strong>{uiLabel("Antecedentes del solicitante")} · {requester.name}</strong>
                  {nonReturns > 0 && <p><strong>{uiLabel("Expedientes con antecedente de no entrega")} · {nonReturns}</strong></p>}
                  {recentIncidents > 0 && <p>{uiLabel("Expedientes devueltos con incidencias")} · {recentIncidents} · {uiLabel("Últimos 365 días")}</p>}
                  {historyShortcut}
                </div>
              </aside>
            ) : historyShortcut)}
          </div>
          {!officeOpen && <p className="field-hint" role="status">{uiLabel("Los préstamos se entregan de lunes a viernes, de 08:00 a 13:30 (hora de Nayarit).")}</p>}
          <div className="loan-requester-actions">
            <Button className="button--secondary" onClick={onBack}>{uiLabel("Cancelar")}</Button>
            <Button className="button--primary" type="submit" disabled={!officeOpen}>
              <Check size={17} />{uiLabel("Revisar entrega")}</Button>
          </div>
        </div>
      </form>
      {requesterHistoryOpen && requester &&
        <RequesterHistoryDialog requester={requester} onClose={() => setRequesterHistoryOpen(false)} />}
      {confirmOpen && officeOpen && (
        <LoanConfirmModal
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => onConfirm(form)}
          records={records}
        />
      )}
    </div>
  );
}

function SelectedLoanRecord({ record }: { record: ArchivalRecord }) {
  const uiLabel = useLocalizedLabels();
  const [showLocation, setShowLocation] = useState(false);
  const locationId = useId();
  const locationTitleId = useId();
  const hasShelf = [record.shelf, record.level, record.physicalSection].every(value => value?.trim());
  const location = [record.archiveZone, record.room, locationSummary(record)].filter(Boolean).join(" · ");

  return (
    <li className="loan-selected-records__item">
      <div className="loan-selected-records__heading">
        <div className="min-w-0 break-words">
          <strong className="block">{record.title || "Sin título"}</strong>
          <small className="text-[#687570]">{record.recordNumber}</small>
        </div>
        <button
          type="button"
          className="button button--secondary ml-auto shrink-0"
          aria-expanded={showLocation}
          aria-controls={locationId}
          aria-label={`${showLocation ? "Ocultar" : "Ver"} ubicación de ${record.title || record.recordNumber}`}
          onClick={() => setShowLocation(open => !open)}
        >
          <MapPin size={16} />
          {showLocation ? "Ocultar ubicación" : "Ver ubicación"}
          <ChevronDown size={15} className={showLocation ? "rotate-180" : ""} />
        </button>
      </div>
      <div id={locationId} hidden={!showLocation} className="loan-record-location mt-3">
        <section className="record-detail-group" aria-labelledby={locationTitleId}>
          <h3 id={locationTitleId}><MapPin size={17} />{" "}{uiLabel("Croquis de ubicación")}</h3>
          <div>
            <div className="col-span-full grid min-w-0 gap-2">
              <p className="text-sm">{location}</p>
              {hasShelf ? <LocationShelf level={record.level} section={record.physicalSection} /> : (
                <p className="text-sm text-[#61726b]">{uiLabel("Faltan datos de estante, nivel o sección para mostrar el croquis.")}</p>
              )}
            </div>
            {record.position?.trim() && <DetailField label={uiLabel("Posición alfanumérica")} value={record.position} />}
            {record.locationNotes?.trim() && (
              <div className="col-span-full whitespace-pre-wrap break-words">
                <DetailField label={uiLabel("Observaciones de ubicación")} value={record.locationNotes} />
              </div>
            )}
          </div>
        </section>
      </div>
    </li>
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

function LoanDetail({
  canReturn,
  loan,
  onBack,
  backLabel,
  onHistory,
  onReturn,
  onReport,
  record,
}: {
  canReturn: boolean;
  loan: ArchivalLoan;
  onBack: () => void;
  backLabel: string;
  onHistory: () => void;
  onReturn: () => void;
  onReport: () => void;
  record?: ArchivalRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const now = useLoanClock();
  const status = effectiveLoanStatus(loan, now);
  const inventoryLoan = loan.mode === "Inventario completo";
  const multiple = (loan.items?.length ?? 0) > 1;
  const [receiptError, setReceiptError] = useState("");
  return (
    <div className="loan-detail-page">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel(backLabel)}</button>
      <div className="surface loan-detail-hero">
        <div className="transfer-detail-hero__icon">
          <BriefcaseBusiness size={23} />
        </div>
        <div>
          <span>{uiLabel("Préstamo físico")}</span>
          <h2 data-tour-context="Detalle de préstamo">{loan.folio}</h2>
          <p>
            {inventoryLoan ? loan.inventoryFolio || "Inventario completo" : multiple ? `${loan.items?.length} expedientes` : loan.items?.[0]?.title || record?.title || uiLabel("Expediente")}
          </p>
        </div>
        <LoanStatusBadge loan={loan} now={now} />
        <Button className="button--secondary" onClick={() => {
          setReceiptError("");
          void downloadLoanReceipt(loan, record).catch(() => setReceiptError("No fue posible generar el recibo. Inténtalo nuevamente."));
        }}>
          <Download size={16} />{" "}{uiLabel("Descargar recibo PDF")}</Button>
        <Button className="button--secondary" onClick={onHistory}>
          <History size={16} />{uiLabel("Historial")}</Button>
        {status === "Vencido" && <Button className="button--danger-outline" disabled={Boolean(loan.overdueReportComment)} onClick={onReport}>
          <FileCheck2 size={16} />{" "}{uiLabel(loan.overdueReportComment ? "Reporte emitido" : "Emitir reporte")}</Button>}
        {loan.status === "Activo" && canReturn && (
          <Button className="button--primary" onClick={onReturn}>
            <RotateCcw size={16} />{uiLabel("Registrar devolución")}</Button>
        )}
      </div>
      {receiptError && <p role="alert" className="field-error">{receiptError}</p>}
      {(status === "Vencido" || status === "No entregado") && (
        <div className="overdue-banner">
          <AlertCircle size={18} />
          <span>
            <strong>{uiLabel(status === "No entregado" ? "Préstamo no entregado" : "Préstamo vencido y activo")}</strong>
            {uiLabel(status === "No entregado" ? "El plazo de 15 días terminó. Se conserva el antecedente y todavía puedes registrar la devolución física."
              : "La fecha prevista ya fue superada. El expediente permanece como Prestado hasta registrar su devolución física.")}</span>
        </div>
      )}
      <div className="loan-detail-grid">
        {record && !inventoryLoan && !multiple && <section className="record-detail-group">
          <h3>
            <Files size={17} />{uiLabel("Expediente")}</h3>
          <div>
            <DetailField label={uiLabel("Inventario de origen")} value={record.inventoryId} />
            <DetailField label={uiLabel("Número de expediente")} value={record.recordNumber} />
            <DetailField label={uiLabel("Título o asunto")} value={record.title} />
            <DetailField label={uiLabel("Área generadora")} value={areaName(record.areaId)} />
            <DetailField label={uiLabel("Código CADIDO")} value={record.cadidoCode} />
            <DetailField label={uiLabel("Ubicación de origen")} value={locationSummary(record)} />
            <DetailField label={uiLabel("Etapa archivística")} value={uiLabel(record.stage)} />
          </div>
        </section>}
        <section className="record-detail-group">
          <h3>
            <CalendarClock size={17} />{uiLabel("Datos del préstamo")}</h3>
          <div>
            <DetailField label={uiLabel("Área solicitante")} value={areaName(loan.requestingAreaId)} />
            <DetailField label={uiLabel("Solicitante")} value={loan.requesterName} />
            <DetailField label={uiLabel("Fecha del préstamo")} value={formatDate(loan.loanDate)} />
            <DetailField label={uiLabel("Devolución prevista")} value={formatDate(loan.expectedReturnDate)} />
            <DetailField label={uiLabel("Devolución real")} value={formatDate(loan.actualReturnDate)} />
            <DetailField label={uiLabel("Estado")} value={uiLabel(status)} />
          </div>
        </section>
        <section className="record-detail-group">
          <h3>
            <UserCheck size={17} />{uiLabel("Responsables")}</h3>
          <div>
            <DetailField label={uiLabel("Persona que autoriza")} value={loan.authorizedBy} />
            <DetailField label={uiLabel("Persona que entrega")} value={loan.deliveredBy} />
            <DetailField label={uiLabel("Persona que recibe")} value={loan.receivedBy} />
            <DetailField label={uiLabel("Recibió devolución")} value={loan.returnReceivedBy} />
          </div>
        </section>
        <div className={loan.overdueReportComment ? "loan-detail-grid" : "contents"}
          style={loan.overdueReportComment
            ? { gridColumn: "1 / -1", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))" }
            : undefined}>
          <section className="record-detail-group">
            <h3>
              <FileCheck2 size={17} />{uiLabel("Observaciones")}</h3>
            <div>
              <DetailField label={uiLabel("Observaciones del préstamo")} value={loan.observations} />
              <DetailField label={uiLabel("Observaciones de devolución")} value={loan.returnObservations} />
            </div>
          </section>
          {loan.overdueReportComment && <section className="record-detail-group">
            <h3><FileCheck2 size={17} />{uiLabel("Reporte por tardanza")}</h3>
            <div><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{loan.overdueReportComment}</p></div>
          </section>}
        </div>
      </div>
      {Boolean(loan.items?.length) && (
        <section className="record-detail-group mt-4">
          <h3><Files size={17} />{" "}{uiLabel("Expedientes prestados (")}{loan.items?.length})</h3>
          <div className="table-scroll" tabIndex={0} role="region" aria-label={uiLabel("Expedientes prestados")}>
            <table className="data-table loan-followup-items">
              <thead>
                <tr>
                  {["Expediente", "Número de expediente", "Número de legajos", "Número de folios",
                    "Tradición documental", "Fecha de elaboración", "Elaborado por"].map(label =>
                    <th key={label} scope="col">{uiLabel(label)}</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {loan.items?.map(item => (
                  <tr key={item.id}>
                    <th scope="row">{item.title || uiLabel("Sin descripción")}</th>
                    <td>{item.number || "—"}</td>
                    <td>{item.filesCount ?? "—"}</td>
                    <td>{item.foliosCount ?? "—"}</td>
                    <td>{uiLabel(loanTraditionLabels[item.tradition ?? ""] ?? "—")}</td>
                    <td>{item.preparedDate ? formatDate(item.preparedDate) : "—"}</td>
                    <td>{item.preparedBy || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="border-t border-[#d9e3dc] px-4 py-3">
            <summary className="cursor-pointer font-semibold">{uiLabel("Estado físico de los expedientes")}</summary>
            <ul className="mt-2 grid gap-2 text-sm">
              {loan.items?.map(item => (
                <li key={item.id}>
                  <strong>{item.number || item.id}</strong>{" "}{uiLabel("· Entrega:")}{" "}{physicalCondition(item.deliveryCondition)}{" "}{uiLabel("· Devolución:")}{" "}{item.returnedDate ? physicalCondition(item.condition) : uiLabel("Pendiente")}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <div className="record-rule-note">
        <ShieldCheck size={18} />
        <span>
          <strong>{uiLabel("Etapa archivística protegida")}</strong>{uiLabel("El préstamo y la devolución no cambian la etapa Archivo de concentración.")}</span>
      </div>
    </div>
  );
}

function ReturnConfirmModal({
  complete,
  busy,
  onCancel,
  onConfirm,
}: {
  complete: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="modal-backdrop">
      <div className="modal loan-confirm-modal return-confirm-modal">
        <div className="transfer-confirm-modal__icon">
          <PackageCheck size={23} />
        </div>
        <h2>{uiLabel("Confirmar devolución física")}</h2>
        <p>
          {complete
            ? "El préstamo cambiará a Devuelto y todos los expedientes recibidos volverán a estar En archivo."
            : "Se registrará una devolución parcial; los expedientes faltantes continuarán Prestados y el préstamo seguirá activo."}
        </p>
        <div className="transfer-rule">
          <ShieldCheck size={17} />{uiLabel("La etapa permanecerá en Archivo de concentración.")}</div>
        <div className="modal__footer">
          <Button className="button--secondary" disabled={busy} onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" disabled={busy} onClick={onConfirm}>
            <Check size={17} />{uiLabel("Confirmar devolución")}</Button>
        </div>
      </div>
    </div>
  );
}

function ReturnForm({
  currentUser,
  loan,
  onBack,
  onSave,
  record,
}: {
  currentUser: UserRecord;
  loan: ArchivalLoan;
  onBack: () => void;
  onSave: (date: string, receivedBy: string, notes: string, returnedIds: string[], conditions: Record<string, LoanReturnCondition>, locations: ReturnLocationMap, incidents: Record<string,string>) => Promise<void>;
  record?: ArchivalRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const testMode = useLoanTestMode();
  const date = todayIso();
  const [receivedBy, setReceivedBy] = useState(fullName(currentUser));
  const [notes, setNotes] = useState("");
  const inventoryLoan = loan.mode === "Inventario completo";
  const pendingIds = loanRecordIds(loan);
  const pendingItems = pendingIds.map(id => loan.items?.find(item => item.id === id) ??
    { id, number: record?.recordNumber || id, title: record?.title || "Expediente", location:record?.id===id?locationSummary(record):"" });
  const allowsPartialReturn = inventoryLoan || (loan.items?.length ?? pendingIds.length) > 1;
  const [returnedIds, setReturnedIds] = useState<string[]>([]);
  const [incidents,setIncidents]=useState<Record<string,string>>({});
  const [conditions, setConditions] = useState<Record<string, LoanReturnCondition>>({});
  const [locations,setLocations]=useState<ReturnLocationMap>({});
  const [locationOpen,setLocationOpen]=useState(false);
  const [previousLocationOpen,setPreviousLocationOpen]=useState(false);
  const [saving, setSaving] = useState(false);
  const selectedIds = allowsPartialReturn ? returnedIds.filter(id => pendingIds.includes(id)) : pendingIds;
  const [errors, setErrors] = useState<{ date?: string; receivedBy?: string; items?: string }>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <div className="return-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={17} />{uiLabel("Volver al préstamo")}</button>
          <h2>{uiLabel("Registrar devolución")}</h2>
          <p>{testMode ? uiLabel("Modo de pruebas activado") : `${uiLabel(returnHoursLabel)} · ${returnHours}`}</p>
          <p>
            {loan.folio} · {inventoryLoan ? loan.inventoryFolio || "Inventario completo" : record?.recordNumber}
          </p>
        </div>
        <LoanStatusBadge loan={loan} />
      </div>
      <form
        className="surface return-form"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          const next: { date?: string; receivedBy?: string; items?: string } = {};
          if (!testMode && !isLoanOfficeOpen()) next.date = "El registro de devoluciones está cerrado en este momento.";
          else if (!date) next.date = "Captura la fecha real de devolución.";
          else if (date < loan.loanDate)
            next.date = "La devolución no puede ser anterior a la fecha del préstamo.";
          if (!receivedBy.trim()) next.receivedBy = "Ingresa la persona que recibe.";
          if (!selectedIds.length) next.items = "Marca al menos un expediente recibido.";
          else if (selectedIds.some(id => !conditions[id]))
            next.items = "Indica el estado de cada expediente marcado.";
          else if (selectedIds.some(id=>conditions[id]==="ISSUE"&&!incidents[id]?.trim()))
            next.items = "Describe la incidencia de cada expediente marcado con incidencias.";
          setErrors(next);
          if (!Object.keys(next).length) setConfirmOpen(true);
        }}
      >
        <section className="form-section">
          <div className="form-section__title">
            <span><BriefcaseBusiness size={15} /></span>
            <div>
              <h3>{uiLabel("Datos de la devolución")}</h3>
              <p>{loan.folio} · {loan.requesterName}{" "}{uiLabel("· devolución prevista")}{" "}{formatDate(loan.expectedReturnDate)}</p>
            </div>
          </div>
          <div className="record-form-grid">
            <LoanField error={errors.date} label={uiLabel("Fecha real de devolución")} required>
              <input
                min={loan.loanDate}
                type="date"
                value={date}
                readOnly
              />
            </LoanField>
            <LoanField error={errors.receivedBy} label={uiLabel("Persona que recibe la devolución")} required>
              <input value={receivedBy} onChange={(event) => setReceivedBy(event.target.value)} />
            </LoanField>
            <div className="col-span-full">
              <LoanField label={uiLabel("Observaciones")}>
                <textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} />
              </LoanField>
            </div>
          </div>
        </section>
        {pendingItems.length > 0 && (
          <section className="form-section">
            <div className="form-section__title">
              <span><PackageCheck size={15} /></span>
              <div>
                <h3>{uiLabel("Recepción por expediente")}</h3>
                <p>{selectedIds.length}{" "}{uiLabel("de")}{" "}{pendingItems.length}{" "}{uiLabel("expedientes pendientes marcados como recibidos.")}</p>
              </div>
            </div>
            <div className="table-scroll rounded-lg border border-[#c8d4cc] bg-[#fbfaf6]">
              <table className="data-table">
                <thead><tr>{allowsPartialReturn && <th>{uiLabel("Recibido")}</th>}<th>{uiLabel("Expediente")}</th><th>{uiLabel("Asunto")}</th><th>{uiLabel("Ubicación física")}</th><th>{uiLabel("Estado al recibir")}</th></tr></thead>
                <tbody>{pendingItems.map(item => {
                  const checked = selectedIds.includes(item.id);
                  return (
                    <tr key={item.id}>
                      {allowsPartialReturn && <td><input type="checkbox" aria-label={`Recibido ${item.number}`} checked={checked}
                        onChange={() => setReturnedIds(current => checked
                          ? current.filter(id => id !== item.id) : [...current, item.id])} /></td>}
                      <td>{item.number}</td><td>{item.title}</td>
                      <td>{item.location||"—"}{checked && locations[item.id] && <small className="block">{uiLabel("Destino")} · {returnLocationText(locations[item.id])}</small>}</td>
                      <td><label className="filter-select">
                        <select className="w-full" aria-label={`Estado de ${item.number}`} disabled={!checked}
                          value={checked ? conditions[item.id] ?? "" : ""} onChange={event => {
                            const value = event.target.value as LoanReturnCondition;
                            setConditions(current => ({ ...current, [item.id]: value }));
                          }}>
                          <option value="">{uiLabel("Selecciona el estado")}</option>
                          <option value="GOOD">{uiLabel("Buen estado")}</option>
                          <option value="ISSUE">{uiLabel("Con incidencias")}</option>
                        </select>
                      </label>
                      {checked && conditions[item.id]==="ISSUE" && <label className="form-field loan-return-incident">
                        <span>{uiLabel("Describe la incidencia")}</span>
                        <textarea required maxLength={1000} rows={3} value={incidents[item.id]??""}
                          onChange={event=>setIncidents(current=>({...current,[item.id]:event.target.value}))}/>
                      </label>}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            <div className="loan-filter-actions">
              <Button className="button--secondary" disabled={saving} onClick={()=>setPreviousLocationOpen(true)}>
                <Eye size={16}/>{uiLabel("Ver ubicación anterior")}
              </Button>
              <Button className="button--secondary" disabled={!selectedIds.length||saving} onClick={()=>setLocationOpen(true)}>
                <MapPin size={16}/>{uiLabel("Editar ubicación física")}
              </Button>
            </div>
            {errors.items && <p className="inline-notice" role="alert">{errors.items}</p>}
          </section>
        )}
        <div className="concentration-location-form__footer">
          <Button className="button--secondary" onClick={onBack}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" type="submit">
            <Check size={17} />{uiLabel("Revisar devolución")}</Button>
        </div>
      </form>
      {previousLocationOpen && <LoanPreviousLocations items={pendingItems} onClose={()=>setPreviousLocationOpen(false)}/>}
      {locationOpen && <LoanReturnLocations items={pendingItems.filter(item=>selectedIds.includes(item.id))}
        current={locations} onClose={()=>setLocationOpen(false)} onApply={next=>{setLocations(next);setLocationOpen(false);}}/>}
      {confirmOpen && (
        <ReturnConfirmModal
          complete={selectedIds.length === pendingIds.length}
          busy={saving}
          onCancel={() => { if (!saving) setConfirmOpen(false); }}
          onConfirm={async () => {
            if (saving) return;
            setSaving(true);
            try {
              await onSave(date, receivedBy.trim(), notes.trim(), selectedIds, conditions, Object.fromEntries(selectedIds.filter(id=>locations[id]).map(id=>[id,locations[id]])),
                Object.fromEntries(selectedIds.filter(id=>conditions[id]==="ISSUE").map(id=>[id,incidents[id].trim()])));
            } finally {
              setSaving(false);
              setConfirmOpen(false);
            }
          }}
        />
      )}
    </div>
  );
}

function LoanHistory({
  loan,
  onBack,
  record,
}: {
  loan: ArchivalLoan;
  onBack: () => void;
  record?: ArchivalRecord;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <div className="history-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={17} />{uiLabel("Volver al préstamo")}</button>
          <h2>{uiLabel("Historial de movimientos")}</h2>
          <p>
            {loan.folio} · {record?.recordNumber ?? loan.items?.[0]?.number ?? "—"}
          </p>
        </div>
        <LoanStatusBadge loan={loan} />
      </div>
      <section className="surface loan-history-card">
        <div className="timeline-card__heading">
          <History size={20} />
          <div>
            <h3>{uiLabel("Entrega y devolución")}</h3>
            <p>{uiLabel("Movimientos físicos registrados para el expediente.")}</p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="data-table loan-history-table">
            <thead>
              <tr>
                <th>{uiLabel("Movimiento")}</th>
                <th>{uiLabel("Fecha")}</th>
                <th>{uiLabel("Responsable")}</th>
                <th>{uiLabel("Detalle")}</th>
              </tr>
            </thead>
            <tbody>
              {loan.history.map((movement) => {
                const returnedItem = movement.type === "Devolución" && movement.recordId
                  ? loan.items?.find(item => item.id === movement.recordId && item.returnedDate)
                  : undefined;
                return (
                  <tr key={movement.id}>
                    <td>
                      <span className={`movement-type movement-type--${movement.type.toLowerCase()}`}>
                        {movement.type === "Entrega" ? (
                          <BriefcaseBusiness size={14} />
                        ) : (
                          <PackageCheck size={14} />
                        )}
                        {movement.type}
                      </span>
                    </td>
                    <td>{formatDate(movement.date)}</td>
                    <td>{movement.responsible}</td>
                    <td className="loan-movement-detail">
                      {returnedItem ? (
                        <>
                          <strong>{uiLabel(physicalCondition(returnedItem.condition))}</strong>
                          <span>{returnedItem.title || returnedItem.number}</span>
                          <p>{returnedItem.returnIncident || uiLabel(movement.detail)}</p>
                        </>
                      ) : uiLabel(movement.detail)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function LoansPanel({
  initialSearch = "",
  currentUser,
  loans,
  onLoansChange,
  onRecordsChange,
  permissions,
  records,
}: {
  initialSearch?: string;
  currentUser: UserRecord;
  loans: ArchivalLoan[];
  onLoansChange: (loans: ArchivalLoan[]) => void;
  onRecordsChange: (records: ArchivalRecord[]) => void;
  permissions: string[];
  records: ArchivalRecord[];
  role: Role;
}) {
  const uiLabel = useLocalizedLabels();
  const initialLoanId = loans.find(loan => loan.folio === initialSearch)?.id;
  const [view, setView] = useState<PanelView>(() => initialLoanId ? "detail" : "list");
  const [detailOrigin, setDetailOrigin] = useState<"list" | "reports">("list");
  const [selectedRecords, setSelectedRecords] = useState<ArchivalRecord[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string | undefined>(initialLoanId);
  const selectedLoan = loans.find(loan => loan.id === selectedLoanId);
  const setSelectedLoan = (loan: ArchivalLoan | null) => setSelectedLoanId(loan?.id);
  const [message, setMessage] = useState("");
  const [reportLoanId, setReportLoanId] = useState<string | null>(null);
  const reportLoan = loans.find(loan => loan.id === reportLoanId && !loan.overdueReportComment);
  const [reportReason,setReportReason]=useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const openReport = (loan: ArchivalLoan) => {
    setReportError("");
    setReportReason("");
    setReportLoanId(loan.id);
  };
  const [loanError, setLoanError] = useState<{ title: string; detail: string } | null>(null);
  useEffect(() => {
    if (!/registrado correctamente|devolución completada|devolución parcial registrada/i.test(message)) return;
    const timer=window.setTimeout(()=>setMessage(""),4000);
    return ()=>window.clearTimeout(timer);
  },[message]);
  const canCreate = permissions.includes("register-loans");
  const canReturn = permissions.includes("register-returns");

  const updateConcentrationRecords = (fresh: ArchivalRecord[]) =>
    onRecordsChange([...records.filter(record => record.stage !== "Archivo de concentración"), ...fresh]);
  const refreshRecords=async()=>{
    updateConcentrationRecords(await concentrationApi.list());
  };
  const createLoan=async(data:LoanFormData)=>{
    if(!selectedRecords.length)return;
    try{
      const created=await loanApi.create({
        mode:"INDIVIDUAL",recordIds:selectedRecords.map(r=>r.id),
        requestingAreaId:data.requestingAreaId,requesterUserId:data.requesterUserId,
        delivererUserId:data.delivererUserId,
        loanDate:data.loanDate,expectedReturnDate:data.expectedReturnDate,
        receivedBy:data.receivedBy,observations:data.observations,
      });
      onLoansChange([created,...loans]);
      const updatedList=await concentrationApi.list().catch(error=>{
        console.error("Préstamo confirmado; no se pudo actualizar la lista de expedientes:",error);
        return null;
      });
      if(updatedList){
        updateConcentrationRecords(updatedList);
      } else {
        const selectedIds=new Set(selectedRecords.map(row=>row.id));
        onRecordsChange(records.map(row=>selectedIds.has(row.id)?{...row,availability:"Prestado"}:row));
      }
      setSelectedRecords([]);
      setMessage(created.folio+" registrado correctamente.");
      setSelectedLoan(created);
      setView("detail");
      void downloadLoanReceipt(created, selectedRecords[0]).catch(() => {
        setMessage("Préstamo registrado. Usa Descargar recibo PDF para volver a intentarlo.");
      });
    }catch(error){
      const message=error instanceof Error?error.message:"No se pudo registrar el préstamo.";
      setLoanError({ title: "No se pudo registrar el préstamo", detail: message });
    }
  };
  const returnLoan=async(date:string,receivedBy:string,notes:string,returnedIds:string[],conditions:Record<string,LoanReturnCondition>,locations:ReturnLocationMap,incidents:Record<string,string>)=>{
    if(!selectedLoan)return;
    try{
      const updated=await loanApi.returnItems(selectedLoan.id,returnedIds,date,receivedBy,notes,conditions,locations,incidents);
      onLoansChange(loans.map(l=>l.id===updated.id?updated:l));
      const updatedRecords=await concentrationApi.list().catch(error=>{
        console.error("Devolución confirmada; no se pudo actualizar la consulta:",error);
        return null;
      });
      if(updatedRecords){
        updateConcentrationRecords(updatedRecords);
      } else {
        const returned=new Set(returnedIds);
        onRecordsChange(records.map(row=>returned.has(row.id)?{...row,availability:"En archivo"}:row));
      }
      setSelectedLoan(updated);
      setMessage(updated.status==="Devuelto"
        ?"Devolución completada correctamente."
        :"Devolución parcial registrada. El préstamo permanece activo.");
      setView("detail");
    }catch(error){
      const message=error instanceof Error?error.message:"No se pudo registrar la devolución.";
      setLoanError({ title: "No se pudo registrar la devolución", detail: message });
      // Actualizar tras un conflicto con otra sesión.
      try{
        const [freshLoans,freshRecords]=await Promise.all([loanApi.list(),concentrationApi.list()]);
        onLoansChange(freshLoans);
        const current=freshLoans.find(l=>l.id===selectedLoan.id);
        if(current)setSelectedLoan(current);
        updateConcentrationRecords(freshRecords);
      }catch(syncError){console.error("Error sincronizando devolución:",syncError);}
    }
  };

  if (view === "select")
    return (
      <RecordSelector
        loans={loans}
        onBack={() => setView("list")}
        selection={selectedRecords}
        onSelect={(selected) => {
          setSelectedRecords(selected);
          setView("form");
        }}
        records={records}
      />
    );

  const errorDialog = loanError && (
    <div className="modal-backdrop" style={{ zIndex: 110 }}>
      <section className="modal decision-modal" role="alertdialog" aria-modal="true"
        aria-labelledby="loan-error-title" aria-describedby="loan-error-detail"
        onKeyDown={event => { if (event.key === "Escape") setLoanError(null); }}>
        <div className="modal__header">
          <h2 id="loan-error-title" data-tour-context="Operación de préstamo rechazada">{loanError.title}</h2>
          <AlertCircle size={20} className="text-[#75163c]" aria-hidden="true" />
        </div>
        <div className="modal__body">
          <p id="loan-error-detail" className="break-words text-sm">{loanError.detail}</p>
        </div>
        <div className="modal__footer">
          <button type="button" className="button button--primary" autoFocus onClick={() => setLoanError(null)}>{uiLabel("Entendido")}</button>
        </div>
      </section>
    </div>
  );

  const reportDialog = reportLoan && (
    <div className="modal-backdrop">
      <section className="modal decision-modal loan-issue-dialog" role="dialog" aria-modal="true" aria-labelledby="issue-loan-report">
        <header className="modal__header loan-issue-header">
          <span className="loan-issue-icon"><FileCheck2 size={23} aria-hidden="true" /></span>
          <div>
            <h2 id="issue-loan-report">{uiLabel("Emitir reporte por tardanza")}</h2>
            <p className="loan-issue-folio">{uiLabel("Folio de préstamo")} · {reportLoan.folio}</p>
          </div>
        </header>
        <div className="modal__body loan-issue-body">
          <dl className="loan-issue-facts">
            <div><dt>{uiLabel("Solicitante")}</dt><dd>{reportLoan.requesterName}</dd></div>
            <div><dt>{uiLabel("Área solicitante")}</dt><dd>{areaName(reportLoan.requestingAreaId)}</dd></div>
            <div><dt>{uiLabel("Fecha del préstamo")}</dt><dd>{formatDate(reportLoan.loanDate)}</dd></div>
            <div><dt>{uiLabel("Vencimiento")}</dt><dd>{formatDate(reportLoan.expectedReturnDate)}</dd></div>
            <div><dt>{uiLabel("Fecha del reporte")}</dt><dd>{formatDate(todayInTepic())}</dd></div>
          </dl>
          <p className="loan-issue-notice">
            <AlertCircle size={18} aria-hidden="true" />
            {uiLabel("El préstamo no se devolvió en tiempo y forma. Se notificará al solicitante que debe devolverlo a la brevedad.")}
          </p>
          {!!reportLoan.items?.some(item => !item.returnedDate) && <section className="loan-issue-records">
            <h3>{uiLabel("Expedientes pendientes")}</h3>
            <ul>{reportLoan.items.filter(item => !item.returnedDate).map(item => <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <small>{uiLabel("Número de expediente")} · {item.number}</small>
              </div>
              <div className="loan-issue-record-meta">
                <span>{item.filesCount ?? "—"} {uiLabel("legajos")}</span>
                <span>{item.foliosCount ?? "—"} {uiLabel("folios")}</span>
                <span>{uiLabel(physicalCondition(item.deliveryCondition))}</span>
              </div>
            </li>)}</ul>
          </section>}
          <label className="form-field"><span>{uiLabel("Motivo de la incidencia")}</span>
            <textarea rows={4} maxLength={2000} value={reportReason} onChange={event=>setReportReason(event.target.value)} required/>
          </label>
          {reportError && <p className="field-error" role="alert">{reportError}</p>}
        </div>
        <div className="modal__footer">
          <Button className="button--secondary" disabled={reportBusy} onClick={() => setReportLoanId(null)}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" disabled={reportBusy||!reportReason.trim()} onClick={async () => {
            setReportBusy(true);
            setReportError("");
            try {
              const comment = reportReason.trim();
              const number = await loanApi.reportOverdue(reportLoan.id, comment);
              onLoansChange(loans.map(loan => loan.id === reportLoan.id ? { ...loan, overdueReportComment: comment } : loan));
              setMessage(`Reporte ${number} registrado correctamente. Se notificó al solicitante.`);
              setReportLoanId(null);
            } catch (error) {
              setReportError(error instanceof Error ? error.message : "No se pudo emitir el reporte.");
            } finally {
              setReportBusy(false);
            }
          }}>{reportBusy ? "Emitiendo…" : uiLabel("Emitir reporte")}</Button>
        </div>
      </section>
    </div>
  );

  if (view === "form" && selectedRecords.length)
    return (
      <>
        <LoanForm
          currentUser={currentUser}
          onBack={() => setView("select")}
          onConfirm={createLoan}
          records={selectedRecords}
        />
        {errorDialog}
      </>
    );

  if (view === "return" && selectedLoan) {
    const record = recordFor(records, selectedLoan.recordId);
    if (record || selectedLoan.items?.length || selectedLoan.mode === "Inventario completo")
      return (
        <>
          <ReturnForm
            key={selectedLoan.id}
            currentUser={currentUser}
            loan={selectedLoan}
            onBack={() => setView("detail")}
            onSave={returnLoan}
            record={record}
          />
          {errorDialog}
        </>
      );
  }

  if (view === "history" && selectedLoan) {
    const record = recordFor(records, selectedLoan.recordId);
    return <LoanHistory loan={selectedLoan} onBack={() => setView("detail")} record={record} />;
  }

  if (view === "requester-history") {
    return <RequesterHistoryPage onBack={() => setView("list")} />;
  }

  if (view === "summary") {
    return <LoanSummary loans={loans} onBack={() => setView("list")} />;
  }

  if (view === "reports") {
    return (
      <OverdueReports
        loans={loans}
        onBack={() => setView("list")}
        onOpen={loan => {
          setSelectedLoan(loan);
          setDetailOrigin("reports");
          setView("detail");
        }}
      />
    );
  }

  if (view === "detail" && selectedLoan) {
    const record = recordFor(records, selectedLoan.recordId);
    if (record || selectedLoan.items?.length || selectedLoan.mode === "Inventario completo")
      return (
        <>
          {message && (
            <div className="toast record-toast">
              <Check size={18} />
              {message}
            </div>
          )}
          <LoanDetail
            canReturn={canReturn}
            loan={selectedLoan}
            backLabel={detailOrigin === "reports" ? "Volver a reportes" : "Volver a la bandeja"}
            onBack={() => {
              setSelectedLoan(null);
              setView(detailOrigin);
            }}
            onHistory={() => setView("history")}
            onReturn={() => setView("return")}
            onReport={() => openReport(selectedLoan)}
            record={record}
          />
          {reportDialog}
        </>
      );
  }

  return (
    <>
      {message && (
        <div className="toast record-toast">
          <Check size={18} />
          {message}
        </div>
      )}
      {reportDialog}
      <LoanTray
        onReport={openReport}
        onViewReports={() => setView("reports")}
        onViewSummary={() => setView("summary")}
        onViewRequesterHistory={() => setView("requester-history")}
        initialSearch={initialSearch}
        canCreate={canCreate}
        canReturn={canReturn}
        loans={loans}
        onCreate={() => {
          setSelectedRecords([]);
          setView("select");
        }}
        onOpen={(loan, action) => {
          setDetailOrigin("list");
          setSelectedLoan(loan);
          setView(action === "return" ? "return" : action === "history" ? "history" : "detail");
        }}
        records={records}
      />
    </>
  );
}
