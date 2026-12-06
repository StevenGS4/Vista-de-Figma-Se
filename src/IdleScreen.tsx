import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { authApi } from "./api";
import "./idleScreen.css";

const rest=10*60_000, limit=40*60_000;
export function IdleScreen({onLogout}:{onLogout:()=>Promise<void>}) {
 const last=useRef(Date.now()), sent=useRef(0), closed=useRef(false);
 const logout=useRef(onLogout); logout.current=onLogout;
 const [now,setNow]=useState(Date.now());
 const [idle,setIdle]=useState(false);
 useEffect(()=>{
  const tick=()=>{
   const time=Date.now(), elapsed=time-last.current;
   setNow(time);setIdle(elapsed>=rest);
   if(elapsed>=limit&&!closed.current){closed.current=true;void logout.current();}
  };
  const activity=(event:Event)=>{
   if(!event.isTrusted||document.visibilityState!=="visible"||closed.current)return;
   const time=Date.now();
   if(time-last.current>=limit){tick();return;}
   last.current=time;setIdle(false);
   if(time-sent.current>=30_000){sent.current=time;void authApi.idleActivity().catch(()=>{});}
  };
  const events=["pointerdown","pointermove","keydown","touchstart","wheel"];
  events.forEach(name=>window.addEventListener(name,activity,{passive:true,capture:true}));
  document.addEventListener("visibilitychange",tick);
  const timer=window.setInterval(tick,1000);
  tick();
  return ()=>{window.clearInterval(timer);events.forEach(name=>window.removeEventListener(name,activity,true));document.removeEventListener("visibilitychange",tick);};
 },[]);
 if(!idle)return null;
 const seconds=Math.max(0,Math.ceil((limit-(now-last.current))/1000));
 const time=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mazatlan",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(now);
 const date=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mazatlan",dateStyle:"full"}).format(now);
 return createPortal(<div className="idle-screen" role="dialog" aria-modal="true" aria-label="Modo de reposo" tabIndex={-1}>
  <div className="idle-screen__glow" aria-hidden="true"/>
  <div className="idle-screen__center"><small>SEMARNAT · NAYARIT</small><h2>Modo de reposo</h2><p>Mueve el ratón o pulsa una tecla para continuar.</p><p>Cierre automático de sesión en <strong>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</strong></p></div>
  <div className="idle-screen__clock"><strong>{time}</strong><span>{date}</span><small>Hora de Tepic</small></div>
 </div>,document.body);
}
