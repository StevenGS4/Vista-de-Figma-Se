import { useEffect, useRef, useState } from "react";
import type { DemoScene } from "./sequence.js";
type AudioState="ready"|"speaking"|"muted"|"error"|"unavailable";
const spanish=(voice:SpeechSynthesisVoice)=>/^es(?:[-_]|$)/i.test(voice.lang);
function chooseVoice(voices:SpeechSynthesisVoice[]) {
  const es=voices.filter(spanish);
  return es.find(v=>v.localService&&/^es[-_]mx$/i.test(v.lang))
    ??es.find(v=>v.localService)
    ??es.find(v=>/^es[-_]mx$/i.test(v.lang))
    ??es[0];
}
export function useDemoNarration(scene:DemoScene,paused:boolean,muted:boolean,finished:boolean,retry:number):AudioState {
  const [state,setState]=useState<AudioState>("ready");
  const pausedRef=useRef(paused);pausedRef.current=paused;
  const syncRef=useRef<()=>void>(()=>{});
  useEffect(()=>{
    if(muted||finished){setState("muted");return;}
    if(typeof window.speechSynthesis==="undefined"||typeof window.SpeechSynthesisUtterance==="undefined"){
      setState("unavailable");return;
    }
    const synth=window.speechSynthesis;
    let alive=true,started=false,done=false;
    const utterance=new SpeechSynthesisUtterance(scene.caption);
    utterance.lang="es-MX";
    // El guion tiene frases cortas, con margen para la transición siguiente.
    const words=scene.caption.trim().split(/\s+/).length;
    const budget=Math.max(1,scene.duration/1000-0.7);
    utterance.rate=Math.min(1.25,Math.max(1.06,words*60/(145*budget)));
    utterance.pitch=1;
    utterance.volume=1;
    const voice=chooseVoice(synth.getVoices());
    if(voice){utterance.voice=voice;utterance.lang=voice.lang;}
    utterance.onstart=()=>{if(alive)setState("speaking");};
    utterance.onend=()=>{done=true;if(alive)setState("ready");};
    utterance.onerror=()=>{done=true;if(alive)setState("error");};
    const sync=()=>{
      if(!alive||done)return;
      if(pausedRef.current||document.visibilityState!=="visible"){
        if(started&&!synth.paused)synth.pause();
        return;
      }
      try{
        if(!started){
          // Chrome/Edge pueden poblar la lista de voces después de la carga.
          const currentVoice=chooseVoice(synth.getVoices());
          if(currentVoice){utterance.voice=currentVoice;utterance.lang=currentVoice.lang;}
          started=true;
          synth.resume();
          synth.speak(utterance);
        }else if(synth.paused)synth.resume();
      }catch{done=true;if(alive)setState("error");}
    };
    setState("ready");
    syncRef.current=sync;
    document.addEventListener("visibilitychange",sync);
    sync();
    return ()=>{
      alive=false;
      syncRef.current=()=>{};
      document.removeEventListener("visibilitychange",sync);
      utterance.onstart=null;utterance.onend=null;utterance.onerror=null;
      // Cancelar únicamente la narración de la presentación al cambiar de escena o salir.
      if(started){synth.cancel();synth.resume();}
    };
  },[scene,muted,finished,retry]);
  useEffect(()=>{syncRef.current();},[paused]);
  return state;
}
