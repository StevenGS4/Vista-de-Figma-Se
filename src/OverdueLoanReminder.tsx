import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { useLocalizedLabels } from "./interfaceLabels";
import type { OverdueLoanReport } from "./api";

export default function OverdueLoanReminder({reports,onClose}:{reports:OverdueLoanReport[];onClose:()=>void}) {
  const label=useLocalizedLabels();
  const dialog=useRef<HTMLDialogElement>(null);
  const [seconds,setSeconds]=useState(30);
  useEffect(()=>{
    const popup=dialog.current;
    popup?.showModal();
    const deadline=Date.now()+30_000;
    const timer=window.setInterval(()=>{
      const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      setSeconds(remaining);
      if(!remaining)window.clearInterval(timer);
    },250);
    return ()=>{window.clearInterval(timer);popup?.close();};
  },[]);
  return <dialog ref={dialog} className="modal loan-overdue-reminder" aria-labelledby="loan-overdue-heading"
    onCancel={event=>{event.preventDefault();if(!seconds)onClose();}}>
    <div className="modal__header">
      <div><TriangleAlert size={29} aria-hidden="true"/><h2 id="loan-overdue-heading">{label("Entrega los expedientes pendientes")}</h2></div>
      <span className="loan-overdue-clock" style={{"--clock-progress":`${seconds/30*100}%`} as React.CSSProperties} aria-label={`${seconds} s`}>{seconds}</span>
    </div>
    <div className="modal__body grid gap-3">
      <p>{label("Se emitió un reporte de no devolución. Entrégalo al Archivo de Concentración para que se registre la devolución.")}</p>
      {reports.map(report=><section className="surface p-3" key={report.id}>
        <h3 className="font-semibold">{report.number} · {report.loanFolio}</h3>
        <p>{label("Fecha prevista de devolución")} {report.dueDate}</p>
        <p className="whitespace-pre-wrap">{report.reason}</p>
      </section>)}
    </div>
    <div className="modal__footer"><button type="button" className="button archive-confirm-dialog__danger" disabled={seconds>0} onClick={onClose}>{label(seconds?"Espera para cerrar":"Cerrar aviso")}</button></div>
  </dialog>;
}
