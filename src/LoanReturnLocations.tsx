import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import { useLocalizedLabels } from "./interfaceLabels";
import { loanApi, type PhysicalAddress } from "./api";
import PhysicalLocationFields, { emptyAddress, hasPhysicalAddress, usePhysicalRooms } from "./PhysicalLocationFields";

export type ReturnLocationMap = Record<string,PhysicalAddress>;
export type ReturnLocationItem = {id:string;title:string;number:string;location?:string};

export const returnLocationText = (location:PhysicalAddress) =>
  `${location.archiveZone} · ${location.room} · Estante ${location.shelf} · Nivel ${location.level} · Sección ${location.physicalSection}`;

export default function LoanReturnLocations({items,current,onApply,onClose}:{
  items:ReturnLocationItem[];current:ReturnLocationMap;onApply:(map:ReturnLocationMap)=>void;onClose:()=>void;
}) {
  const label=useLocalizedLabels();
  const dialog=useRef<HTMLDialogElement>(null);
  const {rooms,loading,error}=usePhysicalRooms(loanApi.returnLocations);
  const [group,setGroup]=useState<string[]>([]);
  const [dest,setDest]=useState(emptyAddress);
  const [draft,setDraft]=useState(current);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className="modal loan-summary-dialog" aria-labelledby="return-location-title" onClose={onClose}>
    <div className="modal__header"><h2 id="return-location-title"><MapPin size={18}/>{label("Editar ubicación física")}</h2></div>
    <div className="modal__body grid gap-3">
      <p>{label("Marca uno o varios expedientes recibidos para asignarles el mismo destino. Repite para los que irán a otra ubicación.")}</p>
      <div className="table-scroll"><table className="data-table"><thead><tr>{["Seleccionar","Expediente","Ubicación anterior","Destino pendiente"].map(h=><th key={h}>{label(h)}</th>)}</tr></thead>
        <tbody>{items.map(item=><tr key={item.id}>
          <td><input type="checkbox" aria-label={item.title||item.number} checked={group.includes(item.id)}
            onChange={event=>setGroup(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))}/></td>
          <td>{item.title} · {item.number}</td><td>{item.location||"—"}</td>
          <td>{draft[item.id] ? <div>{returnLocationText(draft[item.id])}<button type="button" className="text-button" onClick={()=>setDraft(previous=>{
            const next={...previous};delete next[item.id];return next;
          })}>{label("Conservar ubicación anterior")}</button></div> : label("Conservar ubicación anterior")}</td>
        </tr>)}</tbody>
      </table></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="loan-advanced-filters"><PhysicalLocationFields rooms={rooms} disabled={loading||Boolean(error)} value={dest} onChange={setDest}/></div>
      <button type="button" className="button button--secondary justify-self-start" disabled={!group.length||!hasPhysicalAddress(rooms,dest)}
        onClick={()=>{setDraft(previous=>({...previous,...Object.fromEntries(group.map(id=>[id,dest]))}));setGroup([]);}}>
        {label("Asignar destino a seleccionados")}
      </button>
    </div>
    <div className="modal__footer"><button type="button" className="button button--secondary" onClick={onClose}>{label("Cancelar")}</button>
      <button type="button" className="button button--primary" onClick={()=>onApply(draft)}>{label("Aplicar ubicaciones a la devolución")}</button></div>
  </dialog>;
}
