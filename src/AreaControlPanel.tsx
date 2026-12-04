import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate, formatTepicTimestamp } from "./tepicTime";
import { useLiveRevision } from "./liveEvents";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Eye, FileClock, Files, FolderArchive, Search, ShieldCheck, Users } from "lucide-react";
import { areaControlApi, type AreaStaffDetail, type AreaStaffSummary } from "./api";
import { areaName, areas } from "./data";
import RowActionsMenu from "./RowActionsMenu";

const readableDate = formatCivilDate;
const activityLabels: Record<string,string> = {
  INICIO_SESION:"Inicio de sesión", CIERRE_SESION:"Cierre de sesión", CREAR:"Creación de inventario", ACTUALIZAR:"Edición de inventario",
  ALTA_EXPEDIENTE:"Expediente agregado", EDITAR_EXPEDIENTE:"Expediente editado", MOVER_PAPELERA:"Movido a papelera",
  ELIMINACION_DEFINITIVA:"Eliminación definitiva", CADUCIDAD_PAPELERA_60_DIAS:"Vencimiento en papelera", VACIAR_PAPELERA:"Vaciado de papelera",
  SOLICITAR:"Solicitud registrada", ENVIAR:"Transferencia enviada", PREPARAR:"Preparación de la transferencia",
  OBSERVAR:"Devuelta con observaciones", VISTO_BUENO:"Visto bueno", ACEPTAR:"Aceptación",
  DICTAMEN_FAVORABLE:"Dictamen favorable", DICTAMEN_DESFAVORABLE:"Dictamen desfavorable",
  SOLICITUD_AMPLIACION:"Ampliación de plazo", CANCELAR:"Transferencia cancelada",
  SOLICITAR_CANCELACION:"Cancelación solicitada", RESPONDER_CANCELACION:"Respuesta a la cancelación",
  OFICIO_TRANSFERENCIA:"Oficio adjuntado", ENTREGA_FIRMADA:"Entrega firmada", RECEPCION:"Recepción física",
  DIFERENCIA:"Diferencias en recepción", CREAR_USUARIO:"Usuario registrado", EDITAR_USUARIO:"Usuario editado",
  BAJA_NO_PROCEDE:"Baja rechazada", BAJA_DOCUMENTAL:"Baja autorizada", PROPUESTA_BAJA:"Propuesta de baja registrada",
};
const transferLabels: Record<string,string> = {
  ACTIVO:"Activo", PENDIENTE_VB:"Pendiente de visto bueno", PENDIENTE_ADMIN:"Pendiente de dictamen",
  OBSERVACIONES:"Devuelta con observaciones", CANCELADA:"Cancelada", ACEPTADA:"Aceptada",
};
const statusWord=(value:string)=>transferLabels[value]||value.replace(/_/g," ");
const displayTime = formatTepicTimestamp;

export default function AreaControlPanel({ mode }: {mode:"area"|"admin"}) {
  const uiLabel = useLocalizedLabels();
  const areaRevision=useLiveRevision("records","transfers","loans","users","catalog","activity");
  const [users,setUsers]=useState<AreaStaffSummary[]>([]);
  const [chosen,setChosen]=useState<AreaStaffDetail|null>(null);
  const [chosenId,setChosenId]=useState("");
  const [loading,setLoading]=useState(true);
  const [detailLoading,setDetailLoading]=useState(false);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [areaFilter,setAreaFilter]=useState("");
  const [page,setPage]=useState(1);
  const [detailTab,setDetailTab]=useState<"inventories"|"records"|"transfers"|"activity">("inventories");
  const [detailPage,setDetailPage]=useState(1);
  useEffect(()=>{
    let active=true;
    areaControlApi.list(areaFilter)
      .then(rows=>{if(active){setUsers(rows);setError("");}})
      .catch(e=>{if(active){setUsers([]);setError(e instanceof Error?e.message:"No fue posible consultar el personal.");}})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[areaFilter,areaRevision]);
  useEffect(()=>{
    if(!chosenId)return;
    let active=true;
    areaControlApi.detail(chosenId)
      .then(data=>{if(active){setChosen(data);setError("");}})
      .catch(e=>{if(active){setChosen(null);setError(e instanceof Error?e.message:"No fue posible consultar el detalle.");}})
      .finally(()=>{if(active)setDetailLoading(false);});
    return ()=>{active=false;};
  },[chosenId,areaRevision]);
  const openDetail=(id:string)=>{
    setChosenId(id);setChosen(null);setDetailLoading(true);setError("");setDetailTab("inventories");
  };
  const back=()=>{setChosenId("");setChosen(null);setError("");};
  useEffect(()=>setDetailPage(1),[detailTab,chosenId]);
  const detailTotal=chosen?(detailTab==="inventories"?chosen.inventories.length:detailTab==="records"?chosen.records.length:detailTab==="transfers"?chosen.transfers.length:chosen.activity.length):0;
  const detailPageCount=Math.max(1,Math.ceil(detailTotal/20));
  useEffect(()=>setDetailPage(page=>Math.min(page,detailPageCount)),[detailPageCount]);
  const matches=useMemo(()=>users.filter(user=>
    [user.name,user.email,user.areaName].some(v=>v.toLowerCase().includes(query.toLowerCase().trim()))
  ),[users,query]);
  const pageCount=Math.max(1,Math.ceil(matches.length/8));
  const pageUsers=matches.slice((page-1)*8,page*8);
  useEffect(()=>setPage(1),[query,areaFilter]);

  if(chosenId){
    return <div className="area-control" data-area-tour={mode === "area" ? "lead" : undefined}>
      <button type="button" className="text-button" onClick={back}><ArrowLeft size={16}/>{" "}{uiLabel("Volver al personal")}</button>
      {error&&<div className="validation-summary" role="alert">{uiLabel(error)}</div>}
      {detailLoading&&<div className="area-control__empty">{uiLabel("Consultando historial del usuario...")}</div>}
      {chosen&&!detailLoading&&<>
        <div className="surface area-control__hero">
          <div className="area-control__avatar"><Users size={24}/></div>
          <div className="area-control__identity">
            <small>{uiLabel("Expediente de actividad del personal")}</small>
            <h2 data-tour-context="Detalle de seguimiento de personal">{chosen.user.name}</h2>
            <p>{chosen.user.email} · {chosen.user.areaName}</p>
            <span>{uiLabel(chosen.user.status)}</span>
          </div>
        </div>
        <div className="area-control__stats">
          <div><span>{uiLabel("Archivos de trámite activos")}</span><strong>{chosen.user.activeInventories}</strong></div>
          <div><span>{uiLabel("Inventarios enviados a concentración")}</span><strong>{chosen.user.transferredInventories}</strong></div>
          <div><span>{uiLabel("Expedientes relacionados")}</span><strong>{chosen.records.length}</strong></div>
          <div><span>{uiLabel("Movimientos de bitácora consultados")}</span><strong>{chosen.activity.length}</strong></div>
        </div>
        <div className="admin-tabs area-control__tabs" role="tablist" aria-label={uiLabel("Seguimiento documental")}>
          {([
            ["inventories","Archivos de trámite",Files],
            ["records","Expedientes",ClipboardList],
            ["transfers","Transferencias",FolderArchive],
            ["activity","Bitácora",FileClock],
          ] as const).map(([id,label,Icon])=><button key={id} role="tab"
            data-area-tour-tab={id} aria-selected={detailTab===id} className={detailTab===id?"is-active":""}
            type="button" onClick={()=>setDetailTab(id)}><Icon size={16}/>{uiLabel(label)}</button>)}
        </div>
        <section className={detailTab==="activity"?"surface area-control__table area-control__activity":"surface area-control__table"}>
          <div className="area-control__section-head">
            <h3>{detailTab==="inventories"?"Inventarios registrados":detailTab==="records"?uiLabel("Expedientes relacionados"):detailTab==="transfers"?"Transferencias enviadas":"Bitácora cronológica"}</h3>
            <span>{uiLabel("Consulta de solo lectura")}</span>
          </div>
          <div className="table-scroll">
          {detailTab==="inventories"?<table className="data-table">
            <thead><tr><th>{uiLabel("Inventario")}</th><th>{uiLabel("Fecha de elaboración")}</th><th>{uiLabel("Expedientes activos")}</th><th>{uiLabel("Estado")}</th></tr></thead>
            <tbody>{chosen.inventories.slice((detailPage-1)*20,detailPage*20).map(x=><tr key={x.id}><td><strong>{x.folio}</strong></td><td>{readableDate(x.openedAt)}</td><td>{x.recordCount}</td><td>{uiLabel(x.status)}</td></tr>)}</tbody>
          </table>:detailTab==="records"?<table className="data-table">
            <thead><tr><th>{uiLabel("Expediente")}</th><th>{uiLabel("Asunto")}</th><th>{uiLabel("Inventario")}</th><th>{uiLabel("Apertura")}</th><th>{uiLabel("Cierre")}</th><th>{uiLabel("Etapa")}</th></tr></thead>
            <tbody>{chosen.records.slice((detailPage-1)*20,detailPage*20).map(x=><tr key={x.id}><td><strong>{x.recordNumber}</strong></td><td>{x.title}</td><td>{x.inventoryFolio}</td><td>{readableDate(x.openedAt)}</td><td>{readableDate(x.closedAt)}</td><td>{uiLabel(x.status)}</td></tr>)}</tbody>
          </table>:detailTab==="transfers"?<table className="data-table">
            <thead><tr><th>{uiLabel("Transferencia")}</th><th>{uiLabel("Inventario")}</th><th>{uiLabel("Fecha de envío")}</th><th>{uiLabel("Fecha de aceptación")}</th><th>{uiLabel("Estado")}</th></tr></thead>
            <tbody>{chosen.transfers.slice((detailPage-1)*20,detailPage*20).map(x=><tr key={x.id+"-"+x.inventoryFolio}><td><strong>{x.folio}</strong></td><td>{x.inventoryFolio}</td><td>{readableDate(x.sentAt)}</td><td>{readableDate(x.acceptedAt)}</td><td>{statusWord(x.status)}</td></tr>)}</tbody>
          </table>:<table className="data-table">
            <thead><tr><th>{uiLabel("Fecha y hora")}</th><th>{uiLabel("Movimiento")}</th><th>{uiLabel("Detalle")}</th><th>{uiLabel("Quién lo realizó")}</th><th>{uiLabel("Origen")}</th></tr></thead>
            <tbody>{chosen.activity.slice((detailPage-1)*20,detailPage*20).map(x=><tr key={x.key}><td>{displayTime(x.date)}</td><td><strong>{activityLabels[x.action] || x.action.replace(/_/g," ")}</strong></td><td className="whitespace-pre-wrap break-words">{x.detail}</td><td>{x.actor || "Sin registro"}</td><td>{x.source}</td></tr>)}</tbody>
          </table>}
          </div>
          {detailTotal>20&&<div className="area-control__pagination">
            <span>{uiLabel("Mostrando")}{" "}{(detailPage-1)*20+1}–{Math.min(detailPage*20,detailTotal)}{" "}{uiLabel("de")}{" "}{detailTotal}</span>
            <div>
              <button type="button" aria-label={uiLabel("Página anterior")} disabled={detailPage<=1} onClick={()=>setDetailPage(p=>p-1)}><ChevronLeft size={17}/></button>
              <span>{uiLabel("Página")}{" "}{detailPage}{" "}{uiLabel("de")}{" "}{detailPageCount}</span>
              <button type="button" aria-label={uiLabel("Página siguiente")} disabled={detailPage>=detailPageCount} onClick={()=>setDetailPage(p=>p+1)}><ChevronRight size={17}/></button>
            </div>
          </div>}
          {((detailTab==="inventories"&&!chosen.inventories.length)||
            (detailTab==="records"&&!chosen.records.length)||
            (detailTab==="transfers"&&!chosen.transfers.length)||
            (detailTab==="activity"&&!chosen.activity.length))&&
            <p className="area-control__empty">{uiLabel("No hay movimientos registrados para esta categoría.")}</p>}
          <p className="area-control__note">{uiLabel("Las relaciones se muestran a partir de registros archivísticos y movimientos disponibles en el historial. No se alteran los expedientes.")}</p>
        </section>
      </>}
    </div>;
  }
  return <div className="area-control" data-area-tour={mode === "area" ? "lead" : undefined}>
    <section className="surface area-control__table">
      <div className="area-control__section-head">
        <div><h3>{mode==="area"?"Personal de mi área":"Seguimiento del personal por área"}</h3>
          <p>{mode==="area"?"Consulta de usuarios y movimientos documentales del área a tu cargo.":"Consulta institucional de actividad por usuario y área administrativa."}</p></div>
        <span className="area-control__count"><ShieldCheck size={15}/>{" "}{uiLabel("Solo lectura")}</span>
      </div>
      <div className="area-control__filters">
        <label className="search-box"><Search size={17}/>
          <input aria-label={uiLabel("Buscar usuario")} placeholder={uiLabel("Buscar por nombre, correo o área...")}
            value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>
        {mode==="admin"&&<label className="area-control__area-filter">
          <span>{uiLabel("Área administrativa")}</span>
          <select value={areaFilter} onChange={e=>setAreaFilter(e.target.value)}>
            <option value="">{uiLabel("Todas las áreas")}</option>
            {areas.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>}
      </div>
      {error&&<div className="validation-summary" role="alert">{uiLabel(error)}</div>}
      {loading?<div className="area-control__empty">{uiLabel("Consultando personal autorizado...")}</div>:
        <div className="table-scroll"><table className="data-table">
          <thead><tr><th>{uiLabel("Usuario")}</th><th>{uiLabel("Correo")}</th><th>{uiLabel("Área")}</th><th>{uiLabel("Trámite activos")}</th><th>{uiLabel("Enviados a concentración")}</th><th>{uiLabel("Acciones")}</th></tr></thead>
          <tbody>{pageUsers.map(user=><tr key={user.id}>
            <td><strong>{user.name}</strong><small className="area-control__status">{uiLabel(user.status)}</small></td>
            <td>{user.email}</td><td>{user.areaName}</td>
            <td><strong>{user.activeInventories}</strong></td>
            <td><strong>{user.transferredInventories}</strong></td>
            <td><RowActionsMenu label={"Acciones para "+user.name}
              actions={[{label:"Ver detalle y bitácora",icon:<Eye size={16}/>,onSelect:()=>void openDetail(user.id)}]}/></td>
          </tr>)}</tbody>
        </table></div>}
      {!loading&&!matches.length&&<p className="area-control__empty">{uiLabel("No hay usuarios que coincidan con los filtros.")}</p>}
      {!loading&&matches.length>0&&<div className="area-control__pagination">
        <span>{uiLabel("Mostrando")}{" "}{(page-1)*8+1}–{Math.min(page*8,matches.length)}{" "}{uiLabel("de")}{" "}{matches.length}</span>
        <div><button type="button" aria-label={uiLabel("Página anterior")} disabled={page<=1}
          onClick={()=>setPage(p=>p-1)}><ChevronLeft size={17}/></button>
          <span>{uiLabel("Página")}{" "}{page}{" "}{uiLabel("de")}{" "}{pageCount}</span>
          <button type="button" aria-label={uiLabel("Página siguiente")} disabled={page>=pageCount}
            onClick={()=>setPage(p=>p+1)}><ChevronRight size={17}/></button></div>
      </div>}
    </section>
  </div>;
}
