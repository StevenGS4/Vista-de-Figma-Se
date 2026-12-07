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
   const wasAway=time-last.current>=300000;
   if(time-last.current>=limit){tick();return;}
   last.current=time;setIdle(false);
   if(wasAway||time-sent.current>=30_000){sent.current=time;void authApi.idleActivity().catch(()=>{});void authApi.presence(true).catch(()=>{});}
  };
  const events=["pointerdown","pointermove","keydown","touchstart","wheel"];
  events.forEach(name=>window.addEventListener(name,activity,{passive:true,capture:true}));
  document.addEventListener("visibilitychange",tick);
  const heartbeat=()=>{if(!closed.current&&Date.now()-last.current<limit)void authApi.presence(document.visibilityState==="visible"&&Date.now()-last.current<300000).catch(()=>{});};
  const presenceTimer=window.setInterval(heartbeat,30000);
  const resume=()=>{if(document.visibilityState==="visible")heartbeat();};
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("focus",resume);
  heartbeat();
  const timer=window.setInterval(tick,1000);
  tick();
  return ()=>{window.clearInterval(timer);window.clearInterval(presenceTimer);events.forEach(name=>window.removeEventListener(name,activity,true));document.removeEventListener("visibilitychange",tick);document.removeEventListener("visibilitychange",resume);window.removeEventListener("focus",resume);};
 },[]);
 if(!idle)return null;
 const seconds=Math.max(0,Math.ceil((limit-(now-last.current))/1000));
 const time=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mazatlan",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(now);
 const date=new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mazatlan",dateStyle:"full"}).format(now);
 return createPortal(<div className="idle-screen" role="dialog" aria-modal="true" aria-label="Modo de reposo" tabIndex={-1}>
  <div className="idle-screen__glow" aria-hidden="true"/>
  <svg aria-hidden="true" focusable="false" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" style={{position:"absolute",inset:0,width:"100%",height:"100%",pointerEvents:"none",zIndex:-1}} fill="none" stroke="#a7cbb8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
   <defs><linearGradient id="idle-nature-fade" x1="0" y1="1" x2="1" y2="0"><stop stopColor="white" stopOpacity=".24"/><stop offset=".65" stopColor="white" stopOpacity=".08"/><stop offset="1" stopColor="white" stopOpacity="0"/></linearGradient><mask id="idle-nature-mask"><rect width="1440" height="900" fill="url(#idle-nature-fade)"/></mask></defs>
   <g mask="url(#idle-nature-mask)">
    <path d="M0 650 Q180 480 350 620 T690 650 M0 680 Q180 510 350 650 T690 680 M0 710 Q180 540 350 680 T690 710 M0 740 Q180 570 350 710 T690 740 M0 770 Q180 600 350 740 T690 770 M0 800 Q180 630 350 770 T690 800 M0 830 Q180 660 350 800 T690 830"/>
    <path d="M125 900 Q160 640 110 390 M110 390 Q40 270 -40 345 Q50 310 110 390 Q90 245 180 200 Q135 300 110 390 Q205 245 300 315 Q205 315 110 390 Q260 350 310 455 Q210 390 110 390 Q30 390 0 495 Q55 430 110 390"/>
    <path d="M260 900 Q290 710 380 560 M285 790 Q190 770 190 690 Q270 695 285 790 M305 735 Q410 740 440 650 Q345 650 305 735 M335 670 Q265 600 300 540 Q365 580 335 670 M365 600 Q455 600 480 520 Q400 530 365 600"/>
    <path d="M35 900 Q65 780 35 690 M35 690 Q-15 630 0 570 Q65 610 35 690 M48 765 Q120 720 145 755 Q105 800 48 765"/>
    <path d="M390 225 Q430 188 475 225 Q520 188 560 225 M570 160 Q595 138 620 160 Q645 138 670 160"/>
    <path d="M0 550 L180 420 300 510 490 330 690 550 M0 570 L180 445 300 535 490 355 690 570"/>
   </g>
  </svg>
  <div className="idle-screen__center"><small>SEMARNAT · NAYARIT</small><h2>Modo de reposo</h2><p>Mueve el ratón o pulsa una tecla para continuar.</p><p>Cierre automático de sesión en <strong>{String(Math.floor(seconds/60)).padStart(2,"0")}:{String(seconds%60).padStart(2,"0")}</strong></p></div>
  <div className="idle-screen__clock"><strong>{time}</strong><span>{date}</span><small>Hora de Tepic</small></div>
 </div>,document.body);
}
