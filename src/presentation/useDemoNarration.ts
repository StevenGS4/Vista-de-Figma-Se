import { useEffect, useRef, useState } from "react";
import type { DemoScene } from "./sequence.js";
type AudioState="ready"|"speaking"|"muted"|"error"|"unavailable";
const spanish=(voice:SpeechSynthesisVoice)=>/^es(?:[-_]|$)/i.test(voice.lang);
function chooseVoice(voices:SpeechSynthesisVoice[]) {
 const es=voices.filter(spanish);
 return es.find(v=>v.localService&&/^es[-_]mx$/i.test(v.lang))??es.find(v=>v.localService)??es.find(v=>/^es[-_]mx$/i.test(v.lang))??es[0];
}
export function useDemoNarration(scene:DemoScene,paused:boolean,muted:boolean,finished:boolean,retry:number) {
 const [state,setState]=useState<AudioState>("ready");
 const pausedRef=useRef(paused);pausedRef.current=paused;
 const syncRef=useRef<()=>void>(()=>{});
 const completion=useRef<{id:string;retry:number;release:number}>({id:"",retry:-1,release:Infinity});
 useEffect(()=>{
  completion.current={id:scene.id,retry,release:Infinity};
  const finish=(value:AudioState,gap=0)=>{
    completion.current={id:scene.id,retry,release:performance.now()+gap};
    setState(value);
  };
  if(muted||finished){finish("muted");return;}
  if(typeof window.speechSynthesis==="undefined"||typeof window.SpeechSynthesisUtterance==="undefined"){finish("unavailable");return;}
  const synth=window.speechSynthesis;
  let alive=true,queued=false,started=false,done=false,waiting=0,silent=0;
  const utterance=new SpeechSynthesisUtterance(scene.caption);
  utterance.lang="es-MX";
  const words=scene.caption.trim().split(/\s+/).length;
  utterance.rate=Math.min(1.18,Math.max(1,words*60/(145*Math.max(1,scene.duration/1000-.8))));
  utterance.pitch=1;utterance.volume=1;
  const release=(value:AudioState,gap=300)=>{
    if(!alive||done)return;
    done=true;finish(value,gap);
  };
  utterance.onstart=()=>{if(alive&&!done){started=true;setState("speaking");}};
  utterance.onend=()=>release("ready");
  utterance.onerror=()=>release("error");
  const sync=()=>{
    if(!alive||done)return;
    if(pausedRef.current||document.visibilityState!=="visible"){
      if(queued&&!synth.paused)synth.pause();
      return;
    }
    try{
      if(!queued){
        const voice=chooseVoice(synth.getVoices());
        if(voice){utterance.voice=voice;utterance.lang=voice.lang;}
        queued=true;synth.resume();synth.speak(utterance);
      }else if(synth.paused)synth.resume();
    }catch{release("error");}
  };
  setState("ready");
  syncRef.current=sync;
  document.addEventListener("visibilitychange",sync);
  // StrictMode's setup/cleanup cycle must not start two utterances.
  const kickoff=window.setTimeout(sync,80);
  const watchdog=window.setInterval(()=>{
    if(!alive||done||pausedRef.current||document.visibilityState!=="visible"||!queued)return;
    if(!started){
      if(synth.speaking){started=true;setState("speaking");}
      else if((waiting+=250)>=8000){release("error");synth.cancel();}
    }else if(!synth.speaking&&!synth.pending&&!synth.paused){
      // Some browser voices omit the end event. Only release after sustained silence.
      if((silent+=250)>=1000)release("ready");
    }else silent=0;
  },250);
  return ()=>{
    alive=false;syncRef.current=()=>{};
    window.clearTimeout(kickoff);window.clearInterval(watchdog);
    document.removeEventListener("visibilitychange",sync);
    utterance.onstart=null;utterance.onend=null;utterance.onerror=null;
    if(queued&&!done){synth.cancel();synth.resume();}
  };
 },[scene,muted,finished,retry]);
 useEffect(()=>{
  const timer=window.setTimeout(()=>syncRef.current(),80);
  return ()=>window.clearTimeout(timer);
 },[paused]);
 const canAdvance=(id:string)=>muted||finished||(completion.current.id===id&&completion.current.retry===retry&&performance.now()>=completion.current.release);
 return {state,canAdvance};
}
