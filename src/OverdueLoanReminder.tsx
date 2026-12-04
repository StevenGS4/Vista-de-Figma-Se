import { useEffect, useRef, useState } from "react";
import { FileText, TriangleAlert } from "lucide-react";
import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate } from "./tepicTime";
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
    <header className="modal__header loan-overdue-header">
      <div className="loan-overdue-icon"><TriangleAlert size={24} aria-hidden="true" /></div>
      <h2 id="loan-overdue-heading">{label("Entrega los expedientes pendientes")}</h2>
      {seconds > 0 && <div className="loan-overdue-clock" role="timer"
        style={{"--clock-progress": `${seconds / 30 * 100}%`} as React.CSSProperties}
        aria-label={`${label("Espera para cerrar")} · ${seconds} s`}>{seconds}<small aria-hidden="true">s</small></div>}
    </header>
    <div className="modal__body loan-overdue-body">
      <p>{label("Lleva los expedientes que aún faltan al Archivo de Concentración para registrar su devolución.")}</p>
      {reports.map(report => <section className="loan-overdue-report" key={report.id}>
        <div className="loan-overdue-report-header">
          <h3>{label("Expedientes por devolver")}</h3>
          {report.pendingItems && <span>{report.pendingItems.length}</span>}
        </div>
        {report.pendingItems?.length ? <ul className="loan-overdue-files">
          {report.pendingItems.map((item, index) => <li key={index}>
            <FileText size={17} aria-hidden="true" />
            <div>
              <strong>{item.title || label("Expediente sin título")}</strong>
              {item.number && <small>{label("Número de expediente")} · {item.number}</small>}
            </div>
          </li>)}
        </ul> : <p className="loan-overdue-empty">{label("El detalle de los expedientes no está disponible en este aviso.")}</p>}
        <dl className="loan-overdue-report-details">
          <div><dt>{label("Fecha prevista de devolución")}</dt><dd>{formatCivilDate(report.dueDate, "—")}</dd></div>
          <div><dt>{label("Motivo del reporte")}</dt><dd>{report.reason}</dd></div>
        </dl>
      </section>)}
    </div>
    <div className="modal__footer loan-overdue-footer">
      <button type="button" className="button button--primary" disabled={seconds > 0} onClick={onClose}>
        {label(seconds ? "Espera para cerrar" : "Cerrar aviso")}
      </button>
    </div>
  </dialog>;
}
