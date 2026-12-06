import { useEffect, useRef, useState } from "react";
import { FileText, TriangleAlert } from "lucide-react";
import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate } from "./tepicTime";
import { loanGraceDays, loanGracePeriod, loanOfficeHours } from "../Backend/src/loan-timing.js";
import type { LoanReturnReminder } from "./api";

export default function OverdueLoanReminder({reminders,onClose}:{reminders:(LoanReturnReminder & {id:string})[];onClose:()=>void}) {
  const label=useLocalizedLabels();
  const dialog=useRef<HTMLDialogElement>(null);
  const [seconds,setSeconds]=useState(30);
  const [now,setNow]=useState(() => new Date());
  useEffect(() => {
    const timer=window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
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
      {reminders.map(reminder => {
        const grace=loanGracePeriod(reminder.dueDate,now);
        const remaining=Math.ceil(grace.remainingMs/1000);
        const units=[{value:Math.floor(remaining/86400),name:'Días'},{value:Math.floor(remaining/3600)%24,name:'Horas'},{value:Math.floor(remaining/60)%60,name:'Minutos'},{value:remaining%60,name:'Segundos'}];
        return <section className="loan-overdue-report" key={reminder.id}>
          <div className="loan-overdue-report-header">
            <h3>{label("Expedientes por devolver")}</h3>
            <span>{reminder.pendingItems.length}</span>
          </div>
          <ul className="loan-overdue-files">
            {reminder.pendingItems.map((item, index) => <li key={index}>
              <FileText size={17} aria-hidden="true" />
              <div>
                <strong>{item.title || label("Expediente sin título")}</strong>
                {item.number && <small>{label("Número de expediente")} · {item.number}</small>}
              </div>
            </li>)}
          </ul>
          <dl className="loan-overdue-report-details">
            <div><dt>{label("Fecha prevista de devolución")}</dt><dd>{formatCivilDate(reminder.dueDate, "—")}</dd></div>
            <div><dt>{label("Límite para devolver")}</dt><dd>{formatCivilDate(grace.deadline, "—")} · {loanOfficeHours.closes} h</dd></div>
          </dl>
          <div className={"loan-grace-warning"+(grace.expired?" loan-grace-warning--expired":"")}>
            <h4><TriangleAlert size={16} aria-hidden="true"/>{label(grace.expired?"Plazo agotado":"Tiempo restante para devolver")}</h4>
            {grace.deadline && <div className="loan-grace-countdown" role="timer" aria-live="off">
              {units.map(unit=><div key={unit.name}><strong>{String(unit.value).padStart(2,"0")}</strong><small>{label(unit.name)}</small></div>)}
            </div>}
            <p>{grace.expired ? label("El plazo venció. Los expedientes pendientes quedan sujetos al registro como No entregados en tu historial.")
              : grace.deadline ? `${label("Dispones de")} ${loanGraceDays} ${label("días naturales desde el vencimiento. Si no devuelves los expedientes antes del límite, se registrarán como No entregados en tu historial de préstamos.")}`
              : label("No se pudo determinar el plazo de devolución.")}</p>
          </div>
        </section>;
      })}
    </div>
    <div className="modal__footer loan-overdue-footer">
      <button type="button" className="button button--primary" disabled={seconds > 0} onClick={onClose}>
        {label(seconds ? "Espera para cerrar" : "Cerrar aviso")}
      </button>
    </div>
  </dialog>;
}
