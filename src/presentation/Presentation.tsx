import { useEffect, useRef, useState, type ReactNode } from "react";
import DemoPointer from "./DemoPointer";
import { useDemoNarration } from "./useDemoNarration";
import { Archive, ArrowLeft, ArrowRight, Bell, BookOpenCheck, BriefcaseBusiness, Check, ChevronRight, CircleAlert, Clock3, Download, FileCheck2, Files, FolderArchive, MapPin, Pause, Play, Search, ShieldCheck, Users, Volume2, VolumeX, X } from "lucide-react";
import UserManualPanel from "../UserManualPanel";
import LocationShelf from "../LocationShelf";
import PartOneScenes, { isPartOneScene } from "./PartOneScenes";
import PartTwoScenes, { isPartTwoScene } from "./PartTwoScenes";
import { initialRolePermissions, permissions, roles } from "../data";

import type { PresentationProps } from "./PresentationHost";
import { advanceElapsed, area, fieldIsTyping, fieldValue, frameAt, offsets, recordCode, scenes, series, simulatedDate, subject, totalDuration, type DemoField, type DemoModule, type DemoRole, type DemoScene } from "./sequence.js";
import "../tramiteSheet.css";
import "./presentation.css";

const titleByModule:Record<DemoModule,string> = {
  inicio:"Inicio",tramite:"Archivo de trámite",transferencias:"Transferencias documentales",
  concentracion:"Archivo de concentración",prestamos:"Préstamos y devoluciones",inventarios:"Inventarios Excel",
  bajas:"Bajas", "control-area":"Control de área",administracion:"Administración"
};
const allowedFor = (role:DemoRole):DemoModule[] => role==="Administrador / Coordinador"
  ? ["inicio","tramite","transferencias","concentracion","prestamos","inventarios","bajas","administracion"]
  : role==="Encargado de préstamos / Control archivístico"
    ? ["inicio","concentracion","prestamos","inventarios"]
    : role==="Encargado de área" ? ["inicio","tramite","transferencias","concentracion","inventarios","bajas","control-area"]
      : ["inicio","tramite","transferencias","concentracion","inventarios"];

const oldCode = "SEMARNAT.2C.7.002.2015";
const oldTitle = "Dictamen jurídico histórico";
const borrowedCode = "SEMARNAT.2C.7.003.2023";
const transferFolio = "TP-DEMO-001";
const loanFolio = "PRE-DEMO-001";
const status = (value:string,tone:"green"|"gold"|"wine"="green") =>
  <span className={"record-badge record-badge--"+tone}><span/>{value}</span>;
const btn = (text:string,primary=false,icon?:ReactNode) =>
  <button type="button" className={"button "+(primary?"button--primary":"button--secondary")}>{icon}{text}</button>;
const facts = (items:[string,ReactNode][]) =>
  <div className="transfer-summary-grid">{items.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
function Table({headers,rows}:{headers:string[];rows:ReactNode[][]}) {
  return <div className="table-scroll"><table className="data-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
    {rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}
  </tbody></table></div>;
}
function Surface({title,description,children,action}:{title:string;description?:string;children:ReactNode;action?:ReactNode}) {
  return <section className="surface records-table-card demo-zone"><div className="records-filter-head">
    <div><h3>{title}</h3>{description&&<p>{description}</p>}</div>{action}</div>{children}</section>;
}
function Heading({title,sub,action}:{title:string;sub?:string;action?:ReactNode}) {
  return <div className="record-form-top"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{action}</div>;
}
function Filter({value="",placeholder="Buscar por nombre, número o código"}:{value?:string;placeholder?:string}) {
  return <div className="demo-filter"><label className="search-box"><Search size={16}/><input aria-label="Buscar" readOnly value={value} placeholder={placeholder}/></label>
    <select aria-label="Área" defaultValue=""><option value="">Todas las áreas</option></select>{btn("Más filtros")}</div>;
}
function Notice({children,error=false}:{children:ReactNode;error?:boolean}) {
  return <div role="status" className={error?"validation-summary demo-notice demo-error":"inline-notice demo-notice"}>
    {error?<CircleAlert size={18}/>:<Check size={18}/>}<span>{children}</span></div>;
}
function Fields({fields,local}:{fields:DemoField[];local:number}) {
  return <div className="record-form-grid demo-fields">{fields.map((field,i)=>{
    const value=fieldValue(field,local);
    const active=fieldIsTyping(field,local)||(field.kind!=="type"&&local>=field.at&&local<field.at+900);
    return <label key={i} className={"form-field"+(active?" demo-writing":"")} data-demo-writing={active?"true":undefined}>
      <span>{field.label}</span>
      {field.kind==="select"?<select aria-label={field.label} value={value} onChange={()=>{}}><option value="">Selecciona una opción</option><option value={field.value}>{field.value}</option></select>
       :<input aria-label={field.label} type={field.kind==="date"?"date":"text"} readOnly value={value}/>}
    </label>;
  })}</div>;
}
function CardRecord({title,code,checked=false,blocked=false}:{title:string;code:string;checked?:boolean;blocked?:boolean}) {
  return <label className={"demo-record-card"+(blocked?" loan-picker-unavailable":"")+(checked?" demo-selected":"")}>
    <input type="checkbox" checked={checked&&!blocked} disabled={blocked} readOnly/>
    <span className="demo-record-copy"><strong>{title}</strong><small>{code}</small></span>
    {blocked?<span className="demo-unavailable"><span className="loan-picker-unavailable__badge">No disponible</span><strong>Prestado</strong><span>Fecha prevista: 11/12/2026</span></span>:status("En archivo")}</label>;
}
function Content({scene,local}:{scene:DemoScene;local:number}) {
  const fields=<Fields fields={scene.fields} local={local}/>;
  if(isPartOneScene(scene))return <PartOneScenes scene={scene} local={local} allowed={allowedFor(scene.role)}/>;
  if(isPartTwoScene(scene))return <PartTwoScenes scene={scene} local={local}/>;
  switch(scene.view) {
    case "exports":return <><Heading title="Inventarios Excel" sub="Generación de instrumentos de consulta."/><Surface title="Configurar inventario">{fields}<div className="demo-actions">{btn("Vista previa",true)}{btn("Descargar Excel",false,<Download size={17}/>)}</div>{local>=8500&&<Table headers={["Clave archivística","Asunto","Ubicación","Estado"]} rows={[[recordCode,subject,"Sala 1 · E2 · N3 · S4","En archivo"]]}/>}</Surface></>;
    case "admin-users":return <><Heading title="Administración" sub="Gestión de usuarios y accesos." action={<span className="access-chip"><ShieldCheck size={15}/>Acceso de administrador</span>}/><Tabs active="Usuarios"/><Surface title="Usuarios registrados" action={btn("Nuevo usuario",true,<Users size={16}/>)}><Filter/><Table headers={["Nombre","Área","Rol","Estado","Conexión"]} rows={roles.map((role,i)=>["Usuario de ejemplo "+(i+1),area,role,status("Activo"),i===3?"En línea":"Offline"])}/></Surface></>;
    case "admin-cadido":return <><Heading title="Administración"/><Tabs active="Áreas"/><Surface title="Asignación de CADIDO por área">{facts([["Área",area],["Edición","2023"],["Sección","2C · ASUNTOS JURÍDICOS"]])}<Table headers={["Código","Serie documental","Trámite","Concentración","Habilitada"]} rows={[["2C.7","ESTUDIOS, DICTÁMENES E INFORMES","2 años","5 años",<input type="checkbox" checked readOnly/>]]}/></Surface></>;
    case "admin-permissions":return <><Heading title="Administración"/><Tabs active="Permisos"/><Surface title="Roles y permisos" description="Matriz predeterminada de referencia."><Table headers={["Permiso",...roles]} rows={permissions.map(p=>[p.label,...roles.map(r=><input type="checkbox" readOnly checked={initialRolePermissions[r].includes(p.id)}/>)])}/></Surface></>;
    case "audit":return <><Heading title="Seguimiento de área"/><Tabs active="Seguimiento de área"/><Surface title="Bitácora cronológica" description="Movimientos ficticios de la demostración. Consulta de solo lectura."><Table headers={["Fecha","Movimiento","Detalle","Origen"]} rows={[[simulatedDate,"DEVOLUCIÓN",loanFolio,"Préstamos"],[simulatedDate,"RECEPCIÓN",transferFolio,"Transferencias"],[simulatedDate,"CREAR",recordCode,"Archivo de trámite"]]}/></Surface></>;
    default:return null;
  }
}
function Tabs({active}:{active:string}) {
  return <div className="admin-tabs demo-admin-tabs">{["Usuarios","Áreas","Editar información","Nuevo CADIDO","Permisos","Seguimiento de área","Ubicación física","Pruebas"].map(t=><button className={t===active?"is-active":""} type="button" key={t}>{t}</button>)}</div>;
}

export default function Presentation({onExit,renderSidebar}:PresentationProps) {
  const [elapsed,setElapsed]=useState(0);
  const [paused,setPaused]=useState(false);
  const [muted,setMuted]=useState(false);
  const [voiceRetry,setVoiceRetry]=useState(0);
  const frame=frameAt(elapsed);
  const {scene,index,local,actualLocal,finished}=frame;
  const narration=useDemoNarration(scene,paused,muted,finished,voiceRetry);
  const audio=narration.state;
  const canAdvanceRef=useRef(narration.canAdvance);
  canAdvanceRef.current=narration.canAdvance;
  const demoRoot=useRef<HTMLDivElement>(null);
  const scroller=useRef<HTMLDivElement>(null);
  const ended=useRef(false);
  const onExitRef=useRef(onExit);
  onExitRef.current=onExit;
  useEffect(()=>{
    if(paused||finished)return;
    let last=performance.now();
    const timer=window.setInterval(()=>{
      const now=performance.now();
      const delta=now-last;
      last=now;
      if(document.visibilityState==="visible")setElapsed(value=>advanceElapsed(value,Math.min(delta,250),canAdvanceRef.current(frameAt(value).scene.id)));
    },20);
    return ()=>window.clearInterval(timer);
  },[paused,finished]);
  useEffect(()=>{
    if(finished&&!ended.current){ended.current=true;onExitRef.current();}
  },[finished]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();onExitRef.current();}
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);
  useEffect(()=>{
    scroller.current?.scrollTo({top:0,left:0,behavior:"instant"});
  },[index]);
  const activeField=scene.view==="capture"&&local>=15000&&local<15800?scene.fields.length:scene.fields.findIndex(field=>fieldIsTyping(field,local)||(field.kind!=="type"&&local>=field.at&&local<field.at+900));
  useEffect(()=>{
    if(isPartOneScene(scene)||isPartTwoScene(scene)||activeField<0)return;
    const element=scroller.current?.querySelector<HTMLElement>('[data-demo-writing="true"]');
    element?.scrollIntoView({behavior:"smooth",block:"nearest",inline:"nearest"});
  },[index,activeField]);
  const manualScroll=scene.view==="manual"&&local>=5000;
  useEffect(()=>{
    if(manualScroll)scroller.current?.scrollBy({top:260,behavior:"smooth"});
  },[manualScroll,index]);
  const revealResult=!isPartOneScene(scene)&&!isPartTwoScene(scene)&&scene.fields.length>0&&local>=scene.visualDuration-3500;
  useEffect(()=>{
    if(revealResult)scroller.current?.scrollTo({top:scroller.current.scrollHeight,behavior:"smooth"});
  },[revealResult,index]);
  const jump=(next:number)=>{ended.current=false;setElapsed(offsets[Math.max(0,Math.min(scenes.length-1,next))]);};
  const time=(ms:number)=>{const seconds=Math.max(0,Math.ceil(ms/1000));return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");};
  return <div ref={demoRoot} className="semarnat-demo" data-demo-focus={scene.focus} aria-label="Demostración automática">
    <div className="app-shell demo-shell" inert>
      {renderSidebar(scene.module,allowedFor(scene.role))}
      <div className="app-main demo-main">
        <header className="app-header demo-header"><div className="app-header__page"><h1>{titleByModule[scene.module]}</h1><div>Sistema archivístico <ChevronRight size={12}/><strong>{titleByModule[scene.module]}</strong></div></div>
          <div className="app-header__actions"><BookOpenCheck size={19}/><Bell size={19}/><span className="header-divider"/><span className="profile-avatar">D</span><span className="profile-copy"><strong>Cuenta de demostración</strong><small>{scene.role}</small></span></div></header>
        <div className="demo-narration" key={scene.id}><span>DEMOSTRACIÓN · {String(index+1).padStart(2,"0")} / {scenes.length}</span><h2>{scene.title}</h2><p>{scene.caption}</p></div>
        <div className="demo-scroll" ref={scroller}><main className={"workspace demo-workspace"+((isPartOneScene(scene)||isPartTwoScene(scene))?" demo-native-layout":"")} key={scene.id}><Content scene={scene} local={local}/></main></div>
      </div>
    </div>
    <DemoPointer root={demoRoot} scene={scene} index={index} local={local} actualLocal={actualLocal} paused={paused}/>
    <footer className="demo-player"><div className="demo-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsed/totalDuration*100)}><span style={{width:(elapsed/totalDuration*100)+"%"}}/></div>
      <div className="demo-player-row"><span className="demo-local-label"><ShieldCheck size={16}/> Simulación local · sin guardar{!muted&&(audio==="error"||audio==="unavailable")&&<span className="demo-audio-warning" role="status">Audio no disponible; usa el botón de sonido.</span>}</span><div className="demo-controls">
        <button type="button" aria-label="Etapa anterior" onClick={()=>jump(index-1)} disabled={index===0}><ArrowLeft size={18}/></button>
        <button type="button" aria-label={paused?"Reanudar":"Pausar"} onClick={()=>setPaused(value=>!value)}>{paused?<Play size={19}/>:<Pause size={19}/>}</button>
        <button type="button" aria-label="Etapa siguiente" onClick={()=>jump(index+1)} disabled={index===scenes.length-1}><ArrowRight size={18}/></button>
        <button type="button" aria-label={muted?"Activar narración":audio==="error"||audio==="unavailable"?"Reintentar narración":"Silenciar narración"} title={muted?"Activar narración":audio==="error"||audio==="unavailable"?"Audio no disponible; pulsa para reintentar":"Silenciar narración"} onClick={()=>{if(!muted&&(audio==="error"||audio==="unavailable"))setVoiceRetry(value=>value+1);else setMuted(value=>!value);}}>{muted||audio==="error"||audio==="unavailable"?<VolumeX size={18}/>:<Volume2 size={18}/>}</button>
        <span>{time(elapsed)} / {time(totalDuration)}</span>
      </div><button type="button" className="demo-exit" onClick={onExit}><X size={17}/> Salir (Esc)</button></div>
    </footer>
  </div>;
}
