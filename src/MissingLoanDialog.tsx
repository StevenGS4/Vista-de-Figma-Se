import { useEffect, useId, useRef } from "react";
import { FileWarning, MapPin } from "lucide-react";
import type { StoredNotice } from "./api";
import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate } from "./tepicTime";
import "./missingLoanDialog.css";

export default function MissingLoanDialog({ notices, onClose }: {
  notices: StoredNotice[];
  onClose: () => void;
}) {
  const label = useLocalizedLabels();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} className="modal missing-loan-dialog" aria-labelledby={titleId}
    onClose={event => { event.stopPropagation(); onClose(); }}>
    <header className="modal__header missing-loan-dialog__heading">
      <FileWarning size={24} aria-hidden="true" />
      <h2 id={titleId}>{label("Expedientes no entregados")}</h2>
    </header>
    <div className="modal__body missing-loan-dialog__body">
      {notices.map(({id,date,missingLoan}) => missingLoan && <section key={id} className="missing-loan-dialog__group">
        <header>
          <h3>{label("Préstamo")} · {missingLoan.folio}</h3>
          <p>{label("Devolución prevista")} · {formatCivilDate(missingLoan.dueDate, "—")}<br />
            {label("Fin del plazo de 15 días")} · {formatCivilDate(date, "—")}</p>
        </header>
        <p className="missing-loan-dialog__instruction">{missingLoan.active
          ? label("Vuelve a imprimir los documentos pendientes y colócalos en el estante indicado para cada expediente.")
          : label("Este préstamo ya no tiene expedientes pendientes de devolución.")}</p>
        <ul>{missingLoan.items.map(item => <li key={item.recordId}>
          <strong>{item.title || item.number || label("Expediente sin título")}</strong>
          {(item.number || item.classification) && <span>{[item.number, item.classification].filter(Boolean).join(" · ")}</span>}
          <div className="missing-loan-dialog__location">
            <MapPin size={17} aria-hidden="true" />
            <div><strong>{label("Ubicación de resguardo")}</strong>{item.location || label("Estante sin registrar. Confirma la ubicación con el Archivo de Concentración.")}</div>
          </div>
        </li>)}</ul>
      </section>)}
    </div>
    <footer className="modal__footer">
      <button type="button" className="button button--primary" autoFocus onClick={() => dialog.current?.close()}>
        {label("Cerrar")}
      </button>
    </footer>
  </dialog>;
}
