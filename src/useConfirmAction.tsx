import { useLocalizedLabels } from "./interfaceLabels";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, X } from "lucide-react";

type Confirmation = {
  title: string;
  message: string;
  details?: ReactNode;
  confirmText?: string;
  danger?: boolean;
};
type PendingConfirmation = Confirmation & { resolve: (confirmed: boolean) => void };

export function useConfirmAction() {
  const uiLabel = useLocalizedLabels();
  const [pending, setPending] = useState<PendingConfirmation | null>(null);
  const current = useRef<PendingConfirmation | null>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLElement>(null);
  const close = (confirmed: boolean) => {
    const action = current.current;
    current.current = null;
    setPending(null);
    restoreFocus.current?.focus();
    restoreFocus.current = null;
    action?.resolve(confirmed);
  };
  const confirm = (options: Confirmation): Promise<boolean> => new Promise(resolve => {
    if (current.current) current.current.resolve(false);
    else restoreFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const next = { ...options, resolve };
    current.current = next;
    setPending(next);
  });

  useEffect(() => () => {
    current.current?.resolve(false);
    current.current = null;
  }, []);

  useEffect(() => {
    if (!pending) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest(".guided-tour[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        close(false);
      }
      if (event.key !== "Tab") return;
      const buttons = panel.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
      const first = buttons?.[0];
      const last = buttons?.[buttons.length - 1];
      if (!first || !last) return;
      if (!panel.current?.contains(document.activeElement) ||
          (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", handleKey, true);
    return () => document.removeEventListener("keydown", handleKey, true);
  }, [pending]);

  const dialog = pending && createPortal(
    <div className="archive-confirm-overlay" role="presentation">
      <section ref={panel} className="archive-confirm-dialog" role="alertdialog" aria-modal="true"
        aria-labelledby="archive-confirm-heading" aria-describedby="archive-confirm-desc">
        <div className="archive-confirm-dialog__top">
          <span className="archive-confirm-dialog__icon"><AlertTriangle size={23}/></span>
          <button type="button" className="archive-confirm-dialog__close"
            aria-label={uiLabel("Cerrar confirmación")} onClick={() => close(false)}><X size={20}/></button>
        </div>
        <h3 id="archive-confirm-heading">{uiLabel(pending.title)}</h3>
        <p id="archive-confirm-desc">{uiLabel(pending.message)}</p>
        {pending.details}
        <div className="archive-confirm-dialog__buttons">
          <button type="button" className="button button--secondary" onClick={() => close(false)}
            autoFocus>{uiLabel("Cancelar")}</button>
          <button type="button" className={pending.danger ? "button archive-confirm-dialog__danger" : "button button--primary"}
            onClick={() => close(true)}>{uiLabel(pending.confirmText || "Confirmar")}</button>
        </div>
      </section>
    </div>, document.body
  );
  return { confirm, dialog };
}
