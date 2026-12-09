import { useEffect, useRef, useState } from "react";
import DemoPointer from "./DemoPointer";
import { useDemoNarration } from "./useDemoNarration";
import { ArrowLeft, ArrowRight, ChevronRight, Pause, Play, ShieldCheck, Volume2, VolumeX, X } from "lucide-react";
import PartOneScenes, { isPartOneScene } from "./PartOneScenes";
import PartTwoScenes, { isPartTwoScene } from "./PartTwoScenes";
import PartThreeScenes from "./PartThreeScenes";
import DemoHeaderTools, { DemoProfileDialog, isHeaderScene, sidebarCollapsed } from "./DemoHeaderTools";

import type { PresentationProps } from "./PresentationHost";
import { advanceElapsed, frameAt, offsets, scenes, totalDuration, type DemoModule, type DemoRole, type DemoScene } from "./sequence.js";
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

function Content({scene,local}:{scene:DemoScene;local:number}) {
  if(isHeaderScene(scene))return <PartOneScenes scene={{...scene,view:"home"}} local={local} allowed={allowedFor(scene.role)}/>;
  if(isPartOneScene(scene))return <PartOneScenes scene={scene} local={local} allowed={allowedFor(scene.role)}/>;
  if(isPartTwoScene(scene))return <PartTwoScenes scene={scene} local={local}/>;
  return <PartThreeScenes scene={scene} local={local}/>;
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
  const collapsed=sidebarCollapsed(scene,local);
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
  const manualScroll=scene.view==="manual"&&local>=5000;
  useEffect(()=>{
    if(manualScroll)scroller.current?.scrollBy({top:260,behavior:"smooth"});
  },[manualScroll,index]);
  const jump=(next:number)=>{ended.current=false;setElapsed(offsets[Math.max(0,Math.min(scenes.length-1,next))]);};
  const time=(ms:number)=>{const seconds=Math.max(0,Math.ceil(ms/1000));return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");};
  return <div ref={demoRoot} className="semarnat-demo" data-demo-focus={scene.focus} aria-label="Demostración automática">
    <div className={"app-shell demo-shell"+(collapsed?" app-shell--collapsed":"")} inert>
      {renderSidebar(scene.module,allowedFor(scene.role),collapsed)}
      <div className="app-main demo-main">
        <header className="app-header demo-header"><div className="app-header__page"><h1>{titleByModule[scene.module]}</h1><div>Sistema archivístico <ChevronRight size={12}/><strong>{titleByModule[scene.module]}</strong></div></div>
          <DemoHeaderTools scene={scene} local={local}/></header>
        <div className="demo-narration" key={scene.id}><span>DEMOSTRACIÓN · {String(index+1).padStart(2,"0")} / {scenes.length}</span><h2>{scene.title}</h2><p>{scene.caption}</p></div>
        <div className="demo-scroll" ref={scroller}><main className="workspace demo-workspace demo-native-layout" key={scene.id}><Content scene={scene} local={local}/></main></div>
      </div>
      <DemoProfileDialog scene={scene} local={local}/>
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
