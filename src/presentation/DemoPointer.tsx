import { useLayoutEffect, useRef, type RefObject } from "react";
import { fieldIsTyping, scenes, type DemoScene } from "./sequence.js";

type Props={root:RefObject<HTMLDivElement|null>;scene:DemoScene;index:number;local:number;actualLocal:number;paused:boolean};
type Cue={selector:string;align?:"center"|"left";pulse?:boolean};
const pick=(selector:string,pulse=false,align:"center"|"left"="center"):Cue=>({selector,pulse,align});
function cueFor(scene:DemoScene,index:number,local:number,actualLocal:number):Cue {
  // El puntero es solamente una indicación visual; no despacha eventos de ratón.
  const previous=scenes[index-1];
  if(actualLocal<680&&(!previous||previous.module!==scene.module||previous.role!==scene.role))
    return pick('[data-tour-module="'+scene.module+'"]',true,"left");
  const writing=scene.fields.some(f=>fieldIsTyping(f,local)||(f.kind!=="type"&&local>=f.at&&local<f.at+900));
  if(writing&&scene.view!=="concentration")return pick('[data-demo-writing="true"] :is(input,select,textarea)',true,"left");
  const end=local>=scene.visualDuration-4200;
  if(scene.view==="header-collapse")return pick(".sidebar .collapse-button",true);
  if(scene.view==="manual"&&local<4500)return pick(".demo-header [aria-label=\"Manual de usuario\"]",true);
  switch(scene.view){
    case "home":return scene.id==="welcome"?pick(".sidebar__nav",false,"left"):pick(local<6500?".pending-panel .pending-list":".activity-panel .activity-item",false,"left");
    case "manual":return pick(local<4500?".demo-header .app-header__actions svg":".user-manual__index",false,"left");
    case "records":return pick(".record-form-top .button--primary",true);
    case "header":return pick(end?".record-wizard__footer .button--primary":local<3000?".transfer-summary-grid":".demo-fields .form-field:last-child",end,"left");
    case "capture":return pick(end?".record-wizard__footer .button--primary":local>=15000?".demo-sheet-scroll .tramite-sheet__row .form-field:nth-last-child(4)":".demo-sheet-scroll .tramite-sheet__row",end,"left");
    case "validation":return pick(local<7000?".demo-invalid input":".demo-writing input",local>=7000);
    case "saved":return pick(".demo-notice");
    case "transfer-origin":case "transfer-select":return pick(end?".record-wizard__footer .button--primary":".demo-record-card input",local>=3500);
    case "transfer-preview":return pick(local<7000?".data-table":".record-wizard__footer .button--primary",local>=7000);
    case "approval":return pick(local<5000?".data-table":".demo-actions .button--primary",local>=5000);
    case "reception":return pick(end?".demo-actions .button--primary":".demo-fields",end,"left");
    case "concentration":return pick(local>=9500?".data-table .button":".demo-filter input",local>=9500,"left");
    case "shelf":return pick(".physical-shelf-map td.is-selected",true);
    case "loan-select":return pick(local<5000?".loan-picker-unavailable":local<13500?".demo-record-card:not(.loan-picker-unavailable) input":".demo-actions .button--primary",local>=5000);
    case "loan-form":return pick(end?".demo-actions .button--primary":".demo-fields",end,"left");
    case "loan-active":return pick(local<6500?".data-table .record-badge":".data-table .button",local>=6500);
    case "loan-return":case "disposal-review":return pick(end?".demo-actions .button--primary":".demo-fields",end,"left");
    case "disposal-select":return pick(local<7500?".demo-record-card input":".demo-actions .button--primary",local>=4500);
    case "exports":return pick(end?".demo-actions .button--primary":".demo-fields",end,"left");
    case "admin-users":case "admin-assignment":case "admin-permissions":case "audit":case "admin-areas":case "admin-info":case "admin-new-cadido":case "admin-physical":case "admin-access":
      return pick(local<3000?".admin-tabs .is-active":".data-table",local<3000,"left");
    case "finish":return pick(".demo-notice");
    default:return pick(".demo-narration");
  }
}
function isVisible(node:Element|null):node is HTMLElement|SVGElement {
  if(!node)return false;
  const r=node.getBoundingClientRect();
  return r.width>0&&r.height>0&&getComputedStyle(node).visibility!=="hidden"&&getComputedStyle(node).display!=="none";
}
export default function DemoPointer({root,scene,index,local,actualLocal,paused}:Props) {
  const cursor=useRef<HTMLDivElement>(null);
  const pulse=useRef<HTMLSpanElement>(null);
  const lastTarget=useRef<Element|null>(null);
  const lastCue=useRef("");
  useLayoutEffect(()=>{
    const host=root.current,node=cursor.current;
    if(!host||!node)return;
    const cue=cueFor(scene,index,local,actualLocal);
    const modal=host.querySelector(".modal-backdrop .modal, .demo-profile-backdrop .workspace-preferences-dialog, .admin-information-access .archive-confirm-dialog");
    const marked=modal?.querySelector("[data-demo-target=\"true\"]")??(!modal?host.querySelector("[data-demo-target=\"true\"]"):modal);
    let target=scene.view==="header-collapse"||(scene.view==="manual"&&local<4500)||(actualLocal<680&&(!scenes[index-1]||scenes[index-1].module!==scene.module||scenes[index-1].role!==scene.role))?host.querySelector(cue.selector):marked?.matches(".form-field")?(marked.querySelector("input,select,textarea")??marked):marked??host.querySelector(cue.selector);
    if(!isVisible(target)&&marked)target=marked.querySelector("input,select,textarea,button")??marked;
    if(!isVisible(target))target=host.querySelector(".demo-native-layout .button--primary:not(:disabled)")??host.querySelector(".demo-native-layout h2")??host.querySelector(".demo-narration h2");
    if(!isVisible(target)){node.style.opacity="0";return;}
    const signature=scene.id+"|"+cue.selector+"|"+cue.pulse;
    const changed=lastTarget.current!==target||lastCue.current!==signature;
    // Registrar el objetivo antes de desplazar para no reiniciar el scroll en cada fotograma.
    lastTarget.current=target;lastCue.current=signature;
    const viewport=host.getBoundingClientRect();
    const scroller=host.querySelector(".demo-scroll");
    let rect=target.getBoundingClientRect();
    const clip=scroller?.contains(target)?scroller.getBoundingClientRect():viewport;
    if(changed&&!paused&&(scroller?.contains(target)||(scene.view.startsWith("header-")&&modal?.contains(target)))&&(rect.bottom>clip.bottom-8||rect.top<clip.top+8||rect.right>clip.right||rect.left<clip.left||Boolean(scene.view.startsWith("header-")&&modal?.contains(target)))){
      target.scrollIntoView({behavior:scene.id.startsWith("finish-")?"instant":"smooth",block:"nearest",inline:"nearest"});
    }
    rect=target.getBoundingClientRect();
    const left=Math.max(rect.left,clip.left+4),right=Math.min(rect.right,clip.right-4);
    const top=Math.max(rect.top,clip.top+4),bottom=Math.min(rect.bottom,clip.bottom-4);
    if(right<=left||bottom<=top){node.style.opacity="0";return;}
    const x=(cue.align==="left"?left+Math.min(24,(right-left)/2):(left+right)/2)-viewport.left;
    const y=(top+bottom)/2-viewport.top;
    node.style.transform="translate3d("+x+"px,"+y+"px,0)";
    node.style.opacity="1";
    if(changed&&(cue.pulse||Boolean(marked))&&!paused&&pulse.current){
      pulse.current.classList.remove("is-pulsing");
      void pulse.current.offsetWidth;
      pulse.current.classList.add("is-pulsing");
    }
  },[root,scene,index,local,actualLocal,paused]);
  return <div ref={cursor} className="demo-pointer" aria-hidden="true"><span ref={pulse} className="demo-pointer-pulse"/><svg width="29" height="34" viewBox="0 0 29 34"><path d="M2 2 L2 27 L9 20 L15 32 L20 29 L14 18 L25 17 Z" fill="#fff" stroke="#063d36" strokeWidth="2" strokeLinejoin="round"/></svg></div>;
}
