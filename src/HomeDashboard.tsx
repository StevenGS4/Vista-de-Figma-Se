import { isLoanOfficeOpen, isLoanOverdue } from "../Backend/src/loan-timing.js";
import { useLocalizedLabels } from "./interfaceLabels";
import { useInterfaceText } from "./WorkspacePreferences";
import { tepicHour, formatTepicTimestamp } from "./tepicTime";
import { useLoanTestMode, useLiveRevision } from "./liveEvents";
import { useEffect, useState } from "react";
import { Archive, Check, ChevronRight, Clock3, Download, FileCheck2, FilePlus2, FolderArchive, PackageCheck, ClipboardList, RotateCcw } from "lucide-react";
import { disposalApi, homeApi, type DisposalProposal, type HomeActivity, type LoanSummary, type PersonalLoan } from "./api";
import { areaName, type UserRecord, type Role } from "./data";
import type { DocumentaryTransfer } from "./transfers";
import { assignedTransferTasks, lastActiveInventory, personalLoanTiming, orderPendingCards, transferPendingDate, inventoryPendingDate, personalLoanPendingDate, overdueLoanPendingDate } from "./homePending";
import type { ArchivalRecord } from "./records";

export type HomeModule = "inicio" | "tramite" | "concentracion" | "transferencias" | "prestamos" | "inventarios" | "bajas" | "control-area" | "administracion";
const greetingForHour = (hour: number) =>
  hour >= 5 && hour < 11.5 ? "Buenos días" :
  hour >= 11.5 && hour < 13 ? "Buen día" :
  hour >= 13 && hour < 18 ? "Buenas tardes" :
  "Buenas noches";

const activityIcon = (action:string) => action==="DESCARGAR"?Download:action==="DEVOLUCION"?RotateCcw:action==="ENTREGA"?PackageCheck:action==="CREAR"?FilePlus2:action==="ACEPTAR"||action==="VISTO_BUENO"?FileCheck2:FolderArchive;
const activityColor = (action:string) => action==="DEVOLUCION"||action==="DESCARGAR"?"gold":action==="OBSERVAR"||action==="ELIMINAR"?"wine":"green";
const dueDateLabel = (date: string) => date.slice(0,10).split("-").reverse().join("/");
const countRecords = (count: number) => count === 1 ? "1 expediente" : `${count} expedientes`;
const transferInstructions: Record<string, string> = {
  "Adjuntar acuse de solicitud": "Adjunta el PDF del acuse de la última Atenta Nota de solicitud para continuar con el visto bueno.",
  "Atender solicitud de cancelación": "Revisa el motivo, registra tu respuesta y decide si procede la cancelación.",
  "Dar visto bueno": "Coteja el inventario y sus documentos antes de registrar el visto bueno del área.",
  "Revisar y emitir dictamen": "Revisa los expedientes y la evidencia para registrar el dictamen administrativo.",
  "Registrar nota de traslado": "Registra la Atenta Nota para solicitar el vehículo al Enlace Administrativo.",
  "Adjuntar acuse de traslado": "Adjunta la copia con el sello de recibido de la nota de traslado.",
  "Registrar entrega": "Registra la entrega física de los expedientes que corresponde a esta transferencia.",
  "Adjuntar formato firmado": "Adjunta el formato con las firmas que acreditan la entrega física.",
  "Registrar recepción física": "Coteja los expedientes recibidos y registra su recepción y ubicación en Concentración.",
  "Preparar envío": "Revisa la relación de expedientes y los documentos antes de enviar la solicitud.",
};

function PendingCard({ title, summary, description, icon: Icon, color, onClick }: {
  title:string;summary:string;description:string;icon:typeof Archive;color?:string;onClick:()=>void;
}) {
  return <button type="button" className={color} onClick={onClick}>
    <span><Icon size={16} aria-hidden="true"/></span>
    <div><strong>{title}</strong><small>{summary}</small><p>{description}</p></div>
    <ChevronRight size={15} aria-hidden="true"/>
  </button>;
}

const englishActivityTitles: Record<string,string> = {
  "Movimiento registrado": "Activity recorded",
  "Inventario registrado": "Inventory registered",
  "Inventario actualizado": "Inventory updated",
  "Inventario eliminado": "Inventory deleted",
  "Transferencia solicitada": "Transfer requested",
  "Transferencia reenviada": "Transfer resubmitted",
  "Visto bueno registrado": "Approval recorded",
  "Observaciones registradas": "Review comments recorded",
  "Transferencia aceptada": "Transfer accepted",
  "Recepción física registrada": "Physical receipt recorded",
  "Préstamo registrado": "Loan registered",
  "Devolución registrada": "Return recorded",
  "Reporte por tardanza emitido": "Overdue report issued",
  "Ubicación actualizada": "Location updated",
  "Inventario Excel descargado": "Excel inventory downloaded",
};
export default function HomeDashboard({user,role,allowedModules,onNavigate,onOpenFolio,onOpenInventory,onOpenDisposal,transfers,personalLoans,staffLoans,permissions,onOpenLoans,records}:{
  user:UserRecord;role:Role;allowedModules:HomeModule[];onNavigate:(module:HomeModule)=>void;
  onOpenFolio:(module:"transferencias"|"prestamos",folio:string)=>void;
  onOpenInventory:(folio:string)=>void;
  onOpenDisposal:(id:string)=>void;
  staffLoans:LoanSummary[];
  transfers:DocumentaryTransfer[];personalLoans:PersonalLoan[];permissions:string[];onOpenLoans:()=>void;records:ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const activityRevision = useLiveRevision("activity");
  const t = useInterfaceText();
  const [activity,setActivity]=useState<HomeActivity[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [now,setNow]=useState(() => new Date());
  const hour=tepicHour();
  useEffect(()=>{
    let alive=true;
    const refresh=async()=>{
      try{const rows=await homeApi.activity();if(alive){setActivity(rows);setError("");}}
      catch(e){if(alive)setError(e instanceof Error?e.message:"No se pudo consultar la actividad");}
      finally{if(alive)setLoading(false);}
    };
    void refresh();
    return ()=>{alive=false;};
  },[user.id,activityRevision]);
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const clock = window.setInterval(refresh,1000);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return () => { window.clearInterval(clock); window.removeEventListener("focus",refresh); document.removeEventListener("visibilitychange",refresh); };
  }, []);

  const canOpenDisposals = allowedModules.includes("bajas");
  const canResolve = role === "Administrador / Coordinador";
  const disposalRevision = useLiveRevision("disposals");
  const [proposals, setProposals] = useState<DisposalProposal[]>([]);
  const [disposalsError, setDisposalsError] = useState(false);
  const [loadingDisposals, setLoadingDisposals] = useState(canOpenDisposals);
  useEffect(() => {
    if (!canOpenDisposals) return;
    let active = true;
    setLoadingDisposals(true);
    disposalApi.list().then(({proposals: rows}) => {
      if (active) { setProposals(rows); setDisposalsError(false); }
    }).catch(() => { if (active) setDisposalsError(true); })
      .finally(() => { if (active) setLoadingDisposals(false); });
    return () => { active = false; };
  }, [canOpenDisposals, user.id, user.areaId, disposalRevision]);
  const pendingDisposals = canOpenDisposals ? proposals.filter(proposal =>
    proposal.status === "PROPUESTA" && (canResolve || proposal.areaId === user.areaId)) : [];

  const pending = allowedModules.includes("transferencias") ? assignedTransferTasks(user,role,transfers,permissions) : [];
  const testMode = useLoanTestMode();
  const showLoanTasks = !canResolve || testMode || isLoanOfficeOpen(now);
  const reminders = showLoanTasks ? personalLoans.filter(loan => personalLoanTiming(loan,now).reminder) : [];
  const lastInventory = allowedModules.includes("tramite") ? lastActiveInventory(user,records) : undefined;
  const lastInventoryCount = lastInventory ? records.filter(record => record.inventoryId === lastInventory.inventoryId &&
    record.stage === "Archivo de trámite" && !record.recordDeletedAt && !record.inventoryDeletedAt).length : 0;
  const overdue = showLoanTasks && allowedModules.includes("prestamos")
    ? staffLoans.filter(loan => loan.status === "Activo" && isLoanOverdue(loan.expectedReturnDate, now))
    : [];
  const pendingCards = orderPendingCards([
    ...reminders.map(loan => {
            const outstanding = loan.records.filter(record => !record.returnedDate);
            return {key:`personal-${loan.folio}`,date:personalLoanPendingDate(loan),card:<PendingCard key={`personal-${loan.folio}`} icon={Clock3} color="home-pending--amber" title={t("Devolver préstamo", "Return borrowed records")}
              summary={`${loan.folio} · ${personalLoanTiming(loan,now).label}`}
              description={`Fecha prevista: ${dueDateLabel(loan.dueDate ?? "")}. Consulta ${outstanding.length ? countRecords(outstanding.length) + " por devolver" : "el préstamo"} y coordina la entrega al archivo.`}
              onClick={onOpenLoans}/>};
    }),
    ...overdue.map(loan => ({key:`staff-${loan.id}`,date:overdueLoanPendingDate(loan.expectedReturnDate),card:<PendingCard key={`staff-${loan.id}`} icon={Clock3} color="home-pending--amber" title={t("Dar seguimiento a préstamo vencido", "Follow up on an overdue loan")}
            summary={`${loan.folio} · Venció el ${dueDateLabel(loan.expectedReturnDate)}`}
            description={uiLabel("Consulta los expedientes que siguen prestados. Registra la devolución cuando los recibas o emite un reporte de atraso si corresponde.")}
            onClick={()=>onOpenFolio("prestamos",loan.folio)}/>})),
    ...pending.map(({transfer,task}) => ({key:`transfer-${transfer.id}`,date:transferPendingDate(transfer),card:<PendingCard key={`transfer-${transfer.id}`} icon={FolderArchive} color="home-pending--blue" title={uiLabel(task.label)}
            summary={`${transfer.seriesNames?.join(", ") || "Transferencia primaria"} · ${areaName(transfer.areaId)} · ${countRecords(transfer.recordIds.length)}`}
            description={[`${transfer.status}.`, transferInstructions[task.label],
              transfer.status === "Con observaciones" && transfer.observation ? `Observación: ${transfer.observation}` : ""].filter(Boolean).join(" ")}
            onClick={()=>onOpenFolio("transferencias",transfer.folio)}/>})),
    ...pendingDisposals.map(proposal => ({key:`baja-${proposal.id}`,date:proposal.createdAt || proposal.createdDate,card:<PendingCard key={"baja-"+proposal.id} icon={ClipboardList}
            title={uiLabel(canResolve ? "Revisar propuesta de baja" : "Dar seguimiento a propuesta de baja")}
            summary={`${proposal.folio} · ${proposal.area} · ${proposal.requester} · ${countRecords(proposal.recordCount)}`}
            description={`En propuesta desde el ${dueDateLabel(proposal.createdDate)}. ${canResolve
              ? "Coteja la relación de expedientes y registra la resolución cuando recibas el dictamen."
              : "Consulta la relación enviada y verifica si Administración ya registró el dictamen."}`}
            onClick={()=>onOpenDisposal(proposal.id)}/>})),
    ...(lastInventory ? [{key:`inventory-${lastInventory.inventoryId}`,date:inventoryPendingDate(lastInventory),card:<PendingCard key={`inventory-${lastInventory.inventoryId}`} icon={Archive} title={t("Consultar último inventario en trámite", "View the latest active records inventory")}
            summary={[lastInventory.inventoryId,lastInventory.cadidoSeriesName || lastInventory.cadidoCode,countRecords(lastInventoryCount)].filter(Boolean).join(" · ")}
            description={`Inventario elaborado el ${dueDateLabel(lastInventory.inventoryDate)}. Abre el listado para revisar los expedientes activos de esta serie.`}
            onClick={()=>onOpenInventory(lastInventory.inventoryId)}/>}] : []),
  ]);
  return <div className="dashboard">
    <div className="home-greeting" role="status">
      <h3>{t(greetingForHour(hour),hour < 12 ? "Good morning" : hour < 19 ? "Good afternoon" : "Good evening")}, {user.firstName}.</h3>
      <p>{t("Estos son tus movimientos y asuntos que requieren atención.", "Here is your recent activity and the work that needs your attention.")}</p>
    </div>
    <div className="dashboard-grid dashboard-grid--focused">
      <aside className="surface pending-panel">
        <div className="section-heading"><div><h2>{t("Pendientes operativos", "Tasks")}</h2><p>{t("Revisa las tareas que requieren tu atención y consulta el estado de tus trámites.", "Review tasks and check the status of your requests.")}</p></div></div>
        <div className="pending-list">
          {canOpenDisposals && loadingDisposals && <p className="home-empty-line" role="status">{t("Consultando propuestas de baja…", "Loading disposal proposals…")}</p>}
          {canOpenDisposals && disposalsError && <p className="home-empty-line" role="alert">{t("No se pudieron consultar las propuestas de baja.", "Could not load disposal proposals.")}</p>}
          {pendingCards.length===0 && !(canOpenDisposals && (loadingDisposals || disposalsError)) &&
            <div className="empty-state compact-empty"><Check size={25}/><strong>{t("Sin pendientes detectados", "No pending tasks")}</strong><p>{t("No hay acciones vencidas o esperando revisión en los datos consultados.", "There are no overdue tasks or requests awaiting review.")}</p></div>}
          {pendingCards.map(({card}) => card)}
        </div>
      </aside>
      <section className="surface activity-panel">
        <div className="section-heading"><div><h2>{t("Actividad reciente", "Recent activity")}</h2><p>{t("Tus últimos cinco movimientos registrados en la bitácora.", "Your last five logged actions.")}</p></div></div>
        <div className="activity-list">
          {loading && <p className="home-empty-line">{t("Consultando movimientos…", "Loading activity…")}</p>}
          {error && <p className="home-empty-line" role="alert">{error}</p>}
          {!loading && !error && activity.length===0 && <p className="home-empty-line">{t("Aún no has realizado movimientos registrados.", "No activity has been recorded yet.")}</p>}
          {activity.map(item=>{const Icon=activityIcon(item.action);const target=allowedModules.includes(item.module as HomeModule)?item.module as HomeModule:null;return (
            <button type="button" className="activity-item home-activity-button" key={item.id} disabled={!target} onClick={()=>target&&onNavigate(target)}>
              <span className={"activity-item__icon activity-item__icon--"+activityColor(item.action)}><Icon size={17}/></span>
              <span><strong>{t(item.title,englishActivityTitles[item.title] ?? "Activity recorded")}</strong><small>{item.detail}</small></span>
              <time><Clock3 size={14}/>{item.date ? formatTepicTimestamp(item.date) : t("Registrado","Recorded")}</time>
            </button>
          );})}
        </div>
      </section>
    </div>
  </div>;
}
