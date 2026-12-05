import MissingLoanDialog from "./MissingLoanDialog";
import OverdueLoanReminder from "./OverdueLoanReminder";
import { useLocalizedLabels } from "./interfaceLabels";
import { useInterfaceText } from "./WorkspacePreferences";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type LoanSummary, type OverdueLoanReport, type StoredNotice } from "./api";
import { Bell, BookOpen, Eye, FileText, MessageSquareWarning, PenLine, Search } from "lucide-react";
import { areaName, type UserRecord, type Role } from "./data";
import type { ArchivalRecord } from "./records";
import type { DocumentaryTransfer } from "./transfers";
import { type HomeModule } from "./HomeDashboard";

import { displayNoticeDetail, useProfileNotices } from "./profileNotices";

export default function HomeHeaderTools({user,role,records,transfers,loans,allowed,onNavigate,onSearchRecord,onSearchFolio,onRefresh,manualOpen,onManual}:{
 user:UserRecord;role:Role;records:ArchivalRecord[];transfers:DocumentaryTransfer[];loans:LoanSummary[];
 allowed:HomeModule[];onNavigate:(id:HomeModule)=>void;onSearchRecord:(record:ArchivalRecord)=>void;
 onSearchFolio:(module:"transferencias"|"prestamos",folio:string)=>void;
 onRefresh:()=>Promise<void>;
 manualOpen:boolean;onManual:()=>void;
}) {
  const uiLabel = useLocalizedLabels();
  const t = useInterfaceText();
 const [searchOpen,setSearchOpen]=useState(false);
 const [notificationsOpen,setNotificationsOpen]=useState(false);
 const [openReport,setOpenReport]=useState<OverdueLoanReport|null>(null);
 const [openedMissing,setOpenedMissing]=useState<StoredNotice>();
 const [dismissedMissing,setDismissedMissing]=useState<string[]>([]);
 const [dismissedReminders,setDismissedReminders]=useState<string[]>([]);
 const [query,setQuery]=useState("");
 const {notices,markRead,reload,error,loading}=useProfileNotices(user.id,role,user.roles);
 const pendingNotices=notices.filter(notice=>!notice.read && allowed.includes(notice.module));
 const returnReminders=notices.flatMap(notice=>notice.returnReminder
  ? [{id:notice.id,...notice.returnReminder}] : []);
 const showReturnReminder=returnReminders.some(reminder=>!dismissedReminders.includes(reminder.id));
 const newMissing=pendingNotices.filter(notice=>notice.missingLoan?.active && !dismissedMissing.includes(notice.id));
 const missingNotices=openedMissing?[openedMissing]:newMissing;
 const unread=pendingNotices.length;
 const notificationButton=useRef<HTMLButtonElement>(null);
 const notificationMenu=useRef<HTMLDivElement>(null);
 const toastRegion=useRef<HTMLDivElement>(null);
 const seen=useRef<{scope:string;ids:Set<string>} | undefined>(undefined);
 const [toasts,setToasts]=useState<StoredNotice[]>([]);
 const toast=toasts[0];
 const noticeScope=user.id+"|"+role;
 useEffect(()=>{
  seen.current=undefined;
  setToasts([]);
  setOpenedMissing(undefined);
  setDismissedMissing([]);
 },[noticeScope]);
 useEffect(()=>{
  if(loading||error||!notices.length && !seen.current)return;
  if(seen.current?.scope!==noticeScope){
   seen.current={scope:noticeScope,ids:new Set(notices.map(notice=>notice.id))};
   return;
  }
  const known=seen.current.ids;
  const fresh=notices.filter(notice=>!notice.read&&allowed.includes(notice.module)&&!known.has(notice.id)&&!notice.missingLoan);
  notices.forEach(notice=>known.add(notice.id));
  if(fresh.length)setToasts(current=>[...current,...fresh]);
 },[allowed,error,loading,noticeScope,notices]);
 // An empty initial inbox is a valid baseline.
 useEffect(()=>{
  if(!loading&&!error&&!seen.current)seen.current={scope:noticeScope,ids:new Set()};
 },[error,loading,noticeScope]);
 useEffect(()=>{
  if(!toast)return;
  const timer=window.setTimeout(()=>setToasts(current=>current.slice(1)),4000);
  return ()=>window.clearTimeout(timer);
 },[toast]);
 useEffect(()=>{
  if(!notificationsOpen)return;
  const close=(event:PointerEvent)=>{
   const target=event.target;
   if(target instanceof Node&&!notificationButton.current?.contains(target)&&
      !notificationMenu.current?.contains(target)&&!toastRegion.current?.contains(target))setNotificationsOpen(false);
  };
  document.addEventListener("pointerdown",close);
  return ()=>document.removeEventListener("pointerdown",close);
 },[notificationsOpen]);
 const openNotice=async(notice:StoredNotice)=>{
  if(!await markRead(notice.id))return;
  setNotificationsOpen(false);
  setToasts(current=>current.filter(item=>item.id!==notice.id));
  if(notice.missingLoan)setOpenedMissing(notice);
  else if(notice.report)setOpenReport(notice.report);
  else if(notice.module==="transferencias"||notice.module==="prestamos")
   onSearchFolio(notice.module,notice.targetFolio||notice.detail.split(" · ")[0]);
  else onNavigate(notice.module);
 };
 const ToastIcon=toast && /visto bueno|autorizar/i.test(toast.title)?Eye:
  toast && /dictamen|revisar/i.test(toast.title)?PenLine:
  toast && /observaci|cancelaci|cerrada/i.test(toast.title)?MessageSquareWarning:Bell;
 const results=useMemo(()=>{
  const q=query.trim().toLowerCase();
  if(q.length<2)return [];
  return records.filter(record=>{
   const module=record.stage==="Archivo de concentración"?"concentracion":"tramite";
   if(!allowed.includes(module))return false;
   if(role!=="Administrador / Coordinador" && role!=="Encargado de préstamos / Control archivístico"){
    if(record.areaId!==user.areaId && record.createdBy!==user.id)return false;
    if(role==="Personal de área" && record.createdBy!==user.id)return false;
   }
   return [record.recordNumber,record.archiveClassificationCode,record.inventoryId,record.title].some(value=>(value||"").toLowerCase().includes(q));
  }).slice(0,7);
 },[query,records,role,allowed,user.id,user.areaId]);
 const transferMatches = query.trim().length>=2 && allowed.includes("transferencias")
   ? transfers.filter(t=>{
       if(role==="Personal de área" && t.requestedBy!==user.id)return false;
       if(role==="Encargado de área" && t.areaId!==user.areaId && t.requestedBy!==user.id)return false;
       return [...(t.seriesNames ?? []), areaName(t.areaId), t.requesterName ?? ""]
         .some(value=>value.toLowerCase().includes(query.trim().toLowerCase()));
     }).slice(0,4) : [];
 const loanMatches = query.trim().length>=2 && allowed.includes("prestamos")
   ? loans.filter(l=>l.folio.toLowerCase().includes(query.trim().toLowerCase())).slice(0,4) : [];
 return <>
  <button aria-label={t("Búsqueda global", "Global search")} aria-expanded={searchOpen} className="header-icon" onClick={()=>{setSearchOpen(!searchOpen);setNotificationsOpen(false);}}><Search size={19}/></button>
  <button type="button" aria-label={t("Manual de usuario", "User manual")} title={t("Manual de usuario", "User manual")} aria-pressed={manualOpen} className="header-icon"
    onClick={()=>{setSearchOpen(false);setNotificationsOpen(false);onManual();}}><BookOpen size={19}/></button>
  <div className="header-notification-anchor">
  <button ref={notificationButton} aria-label={t("Notificaciones","Notifications")+(unread?" ("+unread+" "+t("sin leer","unread")+")":"")} aria-expanded={notificationsOpen} className="header-icon" onClick={()=>{if(!notificationsOpen){void onRefresh();reload();}setNotificationsOpen(!notificationsOpen);setSearchOpen(false);}}>
   <Bell size={19}/>{unread>0 && <i/>}
  </button>
  {toast && !notificationsOpen && <div ref={toastRegion} className="home-notice-toast" key={toast.id} aria-live="polite">
    <button type="button" onClick={()=>void openNotice(toast)}>
      <span className={"activity-item__icon activity-item__icon--"+toast.color}><ToastIcon size={17} aria-hidden="true"/></span>
      <span><strong>{toast.title}</strong><small>{displayNoticeDetail(toast)}</small></span>
    </button>
    <span className="home-notice-toast__progress" aria-hidden="true"/>
  </div>}
  </div>
  {searchOpen && <div className="header-popover header-popover--search home-header-popover">
    <strong>{t("Búsqueda de expedientes autorizados", "Search authorized records")}</strong>
    <label><Search size={16}/><input autoFocus value={query} onChange={e=>setQuery(e.target.value)} placeholder={t("Folio, código CADIDO o asunto…", "Reference, CADIDO code or subject…")}/></label>
    <div className="home-search-results">
      {query.trim().length<2 && <small>{t("Escribe al menos dos caracteres.", "Enter at least two characters.")}</small>}
      {query.trim().length>=2 && results.length===0 && transferMatches.length===0 && loanMatches.length===0 && <small>{t("Sin coincidencias entre tus expedientes autorizados.", "No matching authorized records.")}</small>}
      {results.map(record=><button type="button" key={record.id} onClick={()=>{onSearchRecord(record);setSearchOpen(false);setQuery("");}}>
        <FileText size={17}/><span><b>{record.recordNumber}</b><small>{record.title} · {record.stage}</small></span>
      </button>)}
      {transferMatches.map(t=><button type="button" key={t.id} onClick={()=>{onSearchFolio("transferencias",t.folio);setSearchOpen(false);setQuery("");}}><FileText size={17}/><span><b>{t.seriesNames?.join(", ") || uiLabel("Transferencia primaria")}</b><small>{t.status}</small></span></button>)}
      {loanMatches.map(l=><button type="button" key={l.id} onClick={()=>{onSearchFolio("prestamos",l.folio);setSearchOpen(false);setQuery("");}}><FileText size={17}/><span><b>{l.folio}</b><small>{uiLabel("Préstamo ·")}{" "}{l.status}</small></span></button>)}
    </div>
  </div>}
  {notificationsOpen && <div ref={notificationMenu} className="header-popover header-popover--notifications home-header-popover">
    <div className="home-notice-heading"><strong>{t("Notificaciones", "Notifications")}</strong><small>{unread} {t("sin leer","unread")}</small></div>
    <div className="home-notice-items">
      {error && <p className="home-no-notices" role="alert">{uiLabel(error)}</p>}
      {!unread && !error && <p className="home-no-notices">{t("No tienes notificaciones pendientes.", "You have no unread notifications.")}</p>}
      {pendingNotices.slice(0,12).map(n=><button type="button" key={n.id} onClick={()=>void openNotice(n)}>
        <span className={"activity-item__icon activity-item__icon--"+n.color}><Bell size={15}/></span>
        <span><b>{n.title}</b><small>{displayNoticeDetail(n)}</small></span>
      </button>)}
    </div>
    <small>{t("Consulta el historial en Perfil → Mis notificaciones.", "View history in Profile → My notifications.")}</small>
  </div>}
  {showReturnReminder &&
    <OverdueLoanReminder reminders={returnReminders} onClose={()=>setDismissedReminders(returnReminders.map(reminder=>reminder.id))}/>}
  {!showReturnReminder && !openReport && missingNotices.length > 0 && <MissingLoanDialog notices={missingNotices} onClose={()=>{
    setDismissedMissing(current=>[...current,...missingNotices.map(notice=>notice.id)]);
    setOpenedMissing(undefined);
  }}/> }
  {openReport && createPortal(
    <div className="modal-backdrop">
      <section className="modal decision-modal" role="dialog" aria-modal="true" aria-labelledby="loan-report-notice-title"
        onKeyDown={event=>{if(event.key==="Escape")setOpenReport(null);}}>
        <div className="modal__header">
          <div><span>{openReport.number}</span><h2 id="loan-report-notice-title">{t("Reporte por tardanza de devolución", "Overdue return report")}</h2></div>
        </div>
        <div className="modal__body grid gap-3 text-sm">
          <p>{uiLabel("Se emitió el reporte")}{" "}<strong>{openReport.number}</strong>{" "}{uiLabel("para el préstamo")}{" "}<strong>{openReport.loanFolio}</strong>.</p>
          <p>{uiLabel("La fecha prevista de devolución era")}{" "}{openReport.dueDate.split("-").reverse().join("/")}. {openReport.reason}</p>
          <p>{openReport.loanStatus==="ACTIVO" ? "Devuelve los expedientes pendientes a la brevedad." : "La devolución ya quedó registrada."}</p>
        </div>
        <div className="modal__footer"><button type="button" className="button button--primary" autoFocus onClick={()=>setOpenReport(null)}>{uiLabel("Entendido")}</button></div>
      </section>
    </div>, document.body)}
 </>;
}
