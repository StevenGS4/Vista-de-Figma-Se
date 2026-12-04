import { useEffect, useRef } from "react";
import { MapPin, X } from "lucide-react";
import { loanApi } from "./api";
import { useLocalizedLabels } from "./interfaceLabels";
import type { ReturnLocationItem } from "./LoanReturnLocations";
import LocationShelf from "./LocationShelf";
import { usePhysicalRooms } from "./PhysicalLocationFields";

type PreviousItem = ReturnLocationItem & { sourceLocation?: string | null };

export default function LoanPreviousLocations({items,onClose}:{items:PreviousItem[];onClose:()=>void}) {
  const label=useLocalizedLabels();
  const dialog=useRef<HTMLDialogElement>(null);
  const {rooms,loading}=usePhysicalRooms(loanApi.returnLocations);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const grouped=new Map<string,{address:string;historical:boolean;items:PreviousItem[]}>();
  for(const item of items){
    const address=item.sourceLocation||item.location||"";
    const historical=Boolean(item.sourceLocation);
    const key=JSON.stringify([address,historical]);
    const group=grouped.get(key)??{address,historical,items:[]};
    group.items.push(item);
    grouped.set(key,group);
  }
  return <dialog ref={dialog} className="modal loan-summary-dialog loan-summary-view" aria-labelledby="loan-previous-title" onClose={onClose}>
    <div className="modal__header loan-view-heading">
      <h2 id="loan-previous-title"><MapPin size={19}/>{label("Ubicación anterior de los expedientes")}</h2>
      <button type="button" className="icon-action" aria-label={label("Cerrar")} onClick={onClose}><X size={18}/></button>
    </div>
    <div className="modal__body loan-previous-grid">
      {[...grouped].map(([key,group])=>{
        const address=group.address.match(/^(.*) · Estante (\d+) · Nivel (\d+) · Sección (\d+)$/u);
        const [,roomLabel,shelf,level,section]=address??[];
        const room=rooms.find(item=>`${item.archiveZone} · ${item.room}`===roomLabel);
        const levels=room?.shelves[shelf];
        const map=levels?.[level]?.includes(Number(section)) ? levels : {[level]:[Number(section)]};
        return <section key={key} className="surface loan-previous-card">
          <h3>{group.address||label("Sin ubicación registrada")}</h3>
          {!group.historical && group.address && <p className="field-hint">{label("Ubicación registrada actualmente. Este préstamo no conserva una ubicación histórica.")}</p>}
          <ul>{group.items.map(item=><li key={item.id}>{item.title} · {item.number}</li>)}</ul>
          {address && (loading ? <p className="field-hint" role="status">{label("Cargando croquis…")}</p> :
            <LocationShelf level={level} section={section} levels={map}/>)}
        </section>;
      })}
    </div>
    <div className="modal__footer"><button type="button" className="button button--primary" onClick={onClose}>{label("Cerrar")}</button></div>
  </dialog>;
}
