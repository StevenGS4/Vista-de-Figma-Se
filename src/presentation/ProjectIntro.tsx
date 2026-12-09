import { useEffect, useRef, useState, type ReactNode } from "react";
import { Archive, ArrowLeft, ArrowRight, Check, CheckCircle2, ClipboardList, Database, FileSpreadsheet, Files, FolderArchive, Layers, MapPin, Maximize2, Minimize2, Play, Search, ShieldCheck, Users, Workflow, X } from "lucide-react";
import type { ProjectIntroProps } from "./ProjectIntroHost";
import { keyboardIndex, slideIndex, slideLabels } from "./projectIntroNavigation.js";
import "./projectIntro.css";

function Kicker({children}:{children:ReactNode}){return <span className="project-intro__kicker">{children}</span>;}
function Heading({label,title,sub}:{label:string;title:string;sub?:string}){return <div className="project-intro__heading"><Kicker>{label}</Kicker><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>;}
function Feature({icon,title,copy}:{icon:ReactNode;title:string;copy:string}){return <div className="project-intro__feature"><span className="project-intro__feature-icon">{icon}</span><div><h3>{title}</h3><p>{copy}</p></div></div>;}

function Cover(){
 return <div className="project-intro__cover">
  <div className="project-intro__cover-copy">
   <Kicker>GESTIÓN DE PROYECTOS DE SOFTWARE</Kicker>
   <h1>Sistema de<br/>Control Archivístico<span>.</span></h1>
   <p className="project-intro__lead">Gestión y seguimiento del ciclo documental institucional.</p>
   <div className="project-intro__institution"><span className="project-intro__rule"/><strong>SEMARNAT</strong><small>Secretaría de Medio Ambiente y Recursos Naturales<br/>Oficina de Representación en Nayarit</small></div>
  </div>
  <div className="project-intro__cover-visual" aria-hidden="true">
   <svg className="project-intro__orbit" viewBox="0 0 400 400" fill="none"><circle cx="200" cy="200" r="170"/><circle cx="200" cy="200" r="130"/><circle cx="200" cy="200" r="88"/><path d="M30 200H370M200 30V370M80 80L320 320M320 80L80 320" strokeDasharray="4 9"/></svg>
   <div className="project-intro__archive-illustration"><span className="project-intro__folder-tab"/><div className="project-intro__document-sheet"><span/><span/><span/><span/></div><div className="project-intro__folder-front"><Archive size={50} strokeWidth={1.3}/><strong>CONTROL DOCUMENTAL</strong></div></div>
   <div className="project-intro__satellite project-intro__satellite--top"><ShieldCheck size={25}/><span>Acceso</span></div><div className="project-intro__satellite project-intro__satellite--right"><Search size={25}/><span>Consulta</span></div><div className="project-intro__satellite project-intro__satellite--bottom"><Workflow size={25}/><span>Seguimiento</span></div>
   <div className="project-intro__cover-caption">REGISTRO <span/> RESGUARDO <span/> DISPOSICIÓN</div>
  </div>
 </div>;
}
function Problem(){
 return <><Heading label="01 · CONTEXTO Y ALCANCE" title="¿Qué necesidad atiende el proyecto?" sub="Facilitar el control de los expedientes durante toda su vida documental."/>
 <div className="project-intro__problem-grid"><div className="project-intro__problem-list">
  <Feature icon={<Search size={24}/>} title="Localización de información" copy="Identificar expedientes, clasificación, vigencias y ubicación física."/>
  <Feature icon={<ClipboardList size={24}/>} title="Seguimiento de movimientos" copy="Controlar transferencias, préstamos, devoluciones y bajas."/>
  <Feature icon={<ShieldCheck size={24}/>} title="Responsabilidades y acceso" copy="Delimitar quién registra, consulta, autoriza y resguarda."/>
 </div><div className="project-intro__objective"><Kicker>OBJETIVO GENERAL</Kicker><h3>Centralizar y automatizar el control archivístico.</h3><p>Integrar en un sistema web el registro, la consulta y el seguimiento de expedientes, respetando las etapas y responsabilidades institucionales.</p><div className="project-intro__objective-foot"><CheckCircle2 size={21}/> Alcance: gestión documental y control de acceso.</div></div></div></>;
}
function Development(){
 const steps=[
  {number:"01",icon:<ClipboardList size={28}/>,title:"Análisis",copy:"Necesidades, alcance, actores y reglas documentales."},
  {number:"02",icon:<Layers size={28}/>,title:"Diseño",copy:"Flujos, interfaces, modelo de datos y permisos."},
  {number:"03",icon:<Database size={28}/>,title:"Implementación",copy:"Módulos integrados, validaciones y consultas."},
  {number:"04",icon:<CheckCircle2 size={28}/>,title:"Revisión",copy:"Comprobación de flujos, correcciones y documentación."}
 ];
 return <><Heading label="02 · GESTIÓN DEL PROYECTO" title="Del requerimiento al producto" sub="El trabajo técnico se organiza alrededor de los procesos que el sistema debe resolver."/>
 <div className="project-intro__roadmap">{steps.map((s,i)=><div className="project-intro__phase" key={s.number}><span className="project-intro__phase-number">{s.number}</span><div className="project-intro__phase-icon">{s.icon}</div><h3>{s.title}</h3><p>{s.copy}</p>{i<steps.length-1&&<ArrowRight className="project-intro__phase-arrow" size={20}/>}</div>)}</div>
 <div className="project-intro__tech"><span>ARQUITECTURA</span><div><strong>React + TypeScript</strong><small>Interfaz web</small></div><div><strong>Node.js + Express</strong><small>Servicios y reglas</small></div><div><strong>MySQL</strong><small>Información relacionada</small></div></div></>;
}
function Product(){
 const nodes=[["Trámite",<Files size={24}/>, "Registro"],["Transferencias",<Workflow size={24}/>,"Autorización y recepción"],["Concentración",<Archive size={24}/>,"Resguardo y consulta"],["Préstamos",<FolderArchive size={24}/>,"Control de disponibilidad"],["Bajas",<ClipboardList size={24}/>,"Disposición documental"]] as const;
 return <><Heading label="03 · PRODUCTO ENTREGADO" title="Un sistema, un ciclo documental" sub="Módulos coordinados con etapas, estados y responsabilidades definidas."/>
 <div className="project-intro__flow">{nodes.map(([title,icon,copy],i)=><div className="project-intro__flow-node" key={title}><span>{icon}</span><h3>{title}</h3><small>{copy}</small>{i<nodes.length-1&&<ArrowRight size={19} className="project-intro__flow-arrow"/>}</div>)}</div>
 <div className="project-intro__support"><Feature icon={<Users size={23}/>} title="Cuatro roles" copy="Personal, encargado de área, administrador y control archivístico."/><Feature icon={<FileSpreadsheet size={23}/>} title="Inventarios y reportes" copy="Consultas, formatos Excel y seguimiento de operaciones."/><Feature icon={<MapPin size={23}/>} title="Administración" copy="CADIDO, áreas, usuarios, permisos y ubicación física."/></div>
 <p className="project-intro__footnote">Los préstamos y devoluciones controlan la disponibilidad en Concentración; no cambian la etapa archivística.</p></>;
}
function Benefits(){
 return <><Heading label="04 · VALOR DEL PRODUCTO" title="¿Qué aporta el sistema?" sub="Un control documental más organizado, trazable y fácil de operar."/>
 <div className="project-intro__benefits"><Feature icon={<Search size={26}/>} title="Agilidad operativa" copy="Búsquedas, filtros y captura con datos reutilizados."/><Feature icon={<ShieldCheck size={26}/>} title="Seguridad y control" copy="Roles, restricciones de acceso y validaciones preventivas."/><Feature icon={<Workflow size={26}/>} title="Trazabilidad" copy="Estados, autorizaciones, evidencias e historial de movimientos."/><Feature icon={<Database size={26}/>} title="Información consistente" copy="Clasificación común y registros relacionados, sin recaptura innecesaria."/></div>
 <div className="project-intro__transition"><span className="project-intro__transition-icon"><Play size={25} fill="currentColor"/></span><div><Kicker>SIGUIENTE PARTE</Kicker><h3>Del proyecto al funcionamiento</h3><p>Demostración del ciclo documental y de sus principales controles, con datos ficticios.</p></div><ArrowRight size={29}/></div></>;
}
const slides=[Cover,Problem,Development,Product,Benefits] as const;

export default function ProjectIntro({onExit,onDemo}:ProjectIntroProps){
 const [index,setIndex]=useState(0);
 const [fullscreen,setFullscreen]=useState(false);
 const [fullscreenNotice,setFullscreenNotice]=useState("");
 const root=useRef<HTMLDivElement>(null);
 const exitRef=useRef(onExit);exitRef.current=onExit;
 const slideRef=useRef<HTMLElement>(null);
 const closing=useRef(false);
 const Slide=slides[index];
 const last=index===slides.length-1;
 useEffect(()=>{
   const sync=()=>setFullscreen(document.fullscreenElement===root.current);
   const keys=(event:KeyboardEvent)=>{
     if(event.altKey||event.ctrlKey||event.metaKey||event.repeat)return;
     if(event.key==="Escape"){
       event.preventDefault();
       if(document.fullscreenElement===root.current){void document.exitFullscreen().catch(()=>{});}
       else exitRef.current();
       return;
     }
     if(["ArrowLeft","ArrowRight","PageUp","PageDown","Home","End"].includes(event.key)){
       event.preventDefault();
       setIndex(value=>keyboardIndex(value,event.key));
     }
   };
   document.addEventListener("fullscreenchange",sync);
   window.addEventListener("keydown",keys);
   return ()=>{document.removeEventListener("fullscreenchange",sync);window.removeEventListener("keydown",keys);};
 },[]);
 useEffect(()=>{slideRef.current?.scrollTo({top:0,left:0});},[index]);
 async function toggleFullscreen(){
   setFullscreenNotice("");
   try {
     if(document.fullscreenElement===root.current){await document.exitFullscreen();}
     else if(root.current?.requestFullscreen){await root.current.requestFullscreen();}
     else setFullscreenNotice("El navegador no admite pantalla completa. La presentación sigue disponible.");
   } catch {setFullscreenNotice("No fue posible activar la pantalla completa en este navegador.");}
 }
 async function leave(next:()=>void){
   if(closing.current)return;
   closing.current=true;
   try{if(document.fullscreenElement===root.current)await document.exitFullscreen();}catch{}
   next();
 }
 return <div className="project-intro" ref={root} aria-label="Presentación del proyecto">
   <header className="project-intro__toolbar"><div className="project-intro__brand"><span className="project-intro__brand-icon"><Archive size={23}/></span><div><strong>SEMARNAT</strong><small>Presentación del proyecto · GPS</small></div></div><div className="project-intro__toolbar-actions">
    <button type="button" onClick={()=>void toggleFullscreen()} aria-label={fullscreen?"Salir de pantalla completa":"Pantalla completa"} title={fullscreen?"Salir de pantalla completa":"Pantalla completa"}>{fullscreen?<Minimize2 size={18}/>:<Maximize2 size={18}/>}<span>{fullscreen?"Salir de pantalla completa":"Pantalla completa"}</span></button>
    <button type="button" onClick={()=>void leave(onExit)} aria-label="Cerrar presentación"><X size={19}/><span>Salir</span></button>
   </div></header>
   {fullscreenNotice&&<div className="project-intro__notice" role="status">{fullscreenNotice}</div>}
   <main ref={slideRef} className={"project-intro__stage"+(index===0?" project-intro__stage--cover":"")} aria-label={slideLabels[index]}><article key={index} className="project-intro__slide"><Slide/></article></main>
   <footer className="project-intro__footer"><div className="project-intro__progress" role="progressbar" aria-label="Progreso de diapositivas" aria-valuemin={1} aria-valuemax={slides.length} aria-valuenow={index+1}><span style={{width:((index+1)/slides.length*100)+"%"}}/></div><div className="project-intro__footer-inner">
    <button type="button" className="project-intro__nav" onClick={()=>setIndex(v=>slideIndex(v,-1))} disabled={index===0}><ArrowLeft size={18}/> Anterior</button>
    <div className="project-intro__position"><div className="project-intro__dots" role="group" aria-label="Ir a una diapositiva">{slideLabels.map((label,i)=><button key={label} type="button" onClick={()=>setIndex(i)} aria-label={"Diapositiva "+(i+1)+": "+label} title={label} aria-current={i===index?"step":undefined}>{i+1}</button>)}</div><span aria-live="polite">{index+1} / {slides.length} · {slideLabels[index]}</span></div>
    {last?<button type="button" className="project-intro__nav project-intro__nav--primary" onClick={()=>void leave(onDemo)}><Play size={18}/> Iniciar demostración</button>:<button type="button" className="project-intro__nav project-intro__nav--primary" onClick={()=>setIndex(v=>slideIndex(v,1))}>Siguiente <ArrowRight size={18}/></button>}
   </div></footer>
 </div>;
}
