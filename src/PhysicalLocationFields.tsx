import { useLocalizedLabels } from "./interfaceLabels";
import { useEffect, useState } from "react";
import { physicalLayoutApi, type PhysicalRoom, type PhysicalAddress } from "./api";
import { useLiveRevision } from "./liveEvents";

export const emptyAddress: PhysicalAddress = {archiveZone:"",room:"",shelf:"",level:"",physicalSection:""};
const fold=(value:string)=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
export const roomId=(address:Pick<PhysicalAddress,"archiveZone"|"room">)=>
  JSON.stringify([fold(address.archiveZone),fold(address.room)]);
export const sortedIndexes=(items:object)=>Object.keys(items).map(Number).sort((a,b)=>a-b);

export function usePhysicalRooms(load = physicalLayoutApi.list){
  const revision=useLiveRevision("settings");
  const [rooms,setRooms]=useState<PhysicalRoom[]>([]);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    let active=true;
    load().then(items=>{
      if(active){setRooms(items);setError("");}
    }).catch(err=>{
      if(active){setRooms([]);setError(err instanceof Error?err.message:"No se pudo consultar el catálogo.");}
    }).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[revision,load]);
  return {rooms,setRooms,loading,error};
}

export function hasPhysicalAddress(rooms:PhysicalRoom[],address:PhysicalAddress){
  return Boolean(rooms.find(room=>roomId(room)===roomId(address))?.shelves[address.shelf]?.[address.level]?.includes(Number(address.physicalSection)));
}

export default function PhysicalLocationFields({rooms,value,onChange,disabled=false}:{
  rooms:PhysicalRoom[];value:PhysicalAddress;onChange:(address:PhysicalAddress)=>void;disabled?:boolean;
}){
  const uiLabel = useLocalizedLabels();
  const room=rooms.find(item=>roomId(item)===roomId(value));
  const levels=room?.shelves[value.shelf];
  const sections=levels?.[value.level];
  return <>
    <label className="form-field"><span>{uiLabel("Archivo y sala *")}</span>
      <select required value={room?roomId(room):""} disabled={disabled} onChange={event=>{
        const next=rooms.find(item=>roomId(item)===event.target.value);
        onChange({...emptyAddress,archiveZone:next?.archiveZone??"",room:next?.room??""});
      }}>
        <option value="">{uiLabel("Selecciona una sala")}</option>
        {rooms.map(item=><option value={roomId(item)} key={roomId(item)}>{item.archiveZone} · {item.room}</option>)}
      </select>
    </label>
    <label className="form-field"><span>{uiLabel("Estante *")}</span>
      <select required value={levels?value.shelf:""} disabled={disabled||!room}
        onChange={event=>onChange({...value,shelf:event.target.value,level:"",physicalSection:""})}>
        <option value="">{uiLabel("Selecciona un estante")}</option>
        {sortedIndexes(room?.shelves??{}).map(n=><option key={n} value={n}>{uiLabel("Estante")}{" "}{n}</option>)}
      </select>
    </label>
    <label className="form-field"><span>{uiLabel("Nivel *")}</span>
      <select required value={sections?value.level:""} disabled={disabled||!levels}
        onChange={event=>onChange({...value,level:event.target.value,physicalSection:""})}>
        <option value="">{uiLabel("Selecciona un nivel")}</option>
        {sortedIndexes(levels??{}).map(n=><option key={n} value={n}>{uiLabel("Nivel")}{" "}{n}</option>)}
      </select>
    </label>
    <label className="form-field"><span>{uiLabel("Sección física *")}</span>
      <select required value={sections?.includes(Number(value.physicalSection))?value.physicalSection:""} disabled={disabled||!sections}
        onChange={event=>onChange({...value,physicalSection:event.target.value})}>
        <option value="">{uiLabel("Selecciona una sección")}</option>
        {sections?.map(n=><option key={n} value={n}>{uiLabel("Sección")}{" "}{n}</option>)}
      </select>
    </label>
  </>;
}
