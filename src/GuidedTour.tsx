import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, CircleHelp, X } from "lucide-react";
import { actionDescription, cleanText, contextDescription, fieldDescription, filterDescription, homeTour, moduleTour, tramiteTours } from "./guidedTourContent";
import { useInterfaceText, useWorkspacePreferences } from "./WorkspacePreferences";
import { areaControlTour } from "./areaControlTour";
import { concentrationTour } from "./concentrationTour";
import type { Role } from "./data";
import { englishTourRules } from "./englishTour";
import { disposalTour } from "./disposalTour";
import { loanTour } from "./loanTour";
import { transferTour } from "./moduleTours";
import { administrationTour } from "./administrationTour";
import "./guidedTour.css";

type Step = { target: HTMLElement | null; title: string; description: string };
type Rect = { top: number; left: number; width: number; height: number };

function isVisible(node: HTMLElement) {
  if (!node.isConnected || node.closest('[aria-hidden="true"],[hidden],dialog:not([open])')) return false;
  const rect = node.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && getComputedStyle(node).visibility === "visible";
}

function activeModal() {
  const dialogs = document.querySelectorAll<HTMLElement>(
    'dialog[open]:not(.guided-tour), .modal-backdrop > .modal, .archive-confirm-dialog, [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
  );
  return [...dialogs].filter(isVisible).at(-1) ?? null;
}

function collectSteps(module: string, role: Role): Step[] {
  const steps: Step[] = [];
  const used = new Set<HTMLElement>();
  const add = (target: HTMLElement | null, title: string, description: string) => {
    if (!title || !description || (target && (used.has(target) || !isVisible(target)))) return;
    if (target) used.add(target);
    steps.push({ target, title, description });
  };

  const modal = activeModal();

  if (module === "inicio" && !modal) {
    for (const [selector, title, description] of homeTour) {
      const nodes = [...document.querySelectorAll<HTMLElement>(selector)];
      const visible = nodes.filter(node => isVisible(node) && node.getBoundingClientRect().right > 0);
      if (selector === ".sidebar__nav button") {
        for (const node of visible) {
          const label = cleanText(node.textContent) || node.title || node.getAttribute("aria-label") || title;
          const moduleHelp = moduleTour[node.dataset.tourModule ?? ""]?.[1];
          add(node, label, moduleHelp ?? description);
        }
      } else if (visible[0]) add(visible[0], title, description);
    }
    return steps;
  }

  const root = modal ?? document.querySelector<HTMLElement>(module === "manual" ? ".user-manual" : ".workspace");
  if (!root) return steps;
  if (module === "manual" && !modal) {
    add(root.querySelector(".user-manual__hero"), "Manual del rol activo",
      "Revisa el rol que aparece en el encabezado. Descargar PDF guarda los procedimientos mostrados en tu manual.");
    add(root.querySelector(".user-manual__index"), "Índice del manual",
      "Selecciona un tema para ir a sus pasos. Usa Volver al módulo para regresar al sistema.");
    return steps;
  }
  if (module === "transferencias" && !modal) {
    const scope = role === "Administrador / Coordinador"
      ? "Puedes consultar transferencias de las áreas, enviar solicitudes, emitir dictámenes y registrar la recepción física, según tus permisos."
      : role === "Encargado de área"
        ? "Consulta las solicitudes de tu área. Da el visto bueno cuando corresponda y sigue el dictamen y la recepción que registra Administración."
        : "Consulta tus solicitudes. En el flujo habitual, el encargado de tu área da el visto bueno antes del dictamen y la recepción.";
    const heading = root.querySelector<HTMLElement>(".transfer-tray .records-filter-head > div, .record-form-top h2");
    if (heading) add(heading, "Transferencias según tu rol", scope);
  }
  if (module === "transferencias") {
    for (const [selector, title, description, label] of transferTour) {
      const target = [...root.querySelectorAll<HTMLElement>(selector)].find(node =>
        isVisible(node) && !used.has(node) && (!label || label.test(cleanText(node.textContent))));
      if (target) add(target, title, description);
    }
    return steps;
  }
  if (module === "tramite" && !modal) {
    const tour = tramiteTours.find(([selector]) => root.querySelector(selector));
    if (tour) {
      for (const [selector, title, description] of tour[1]) {
        const target = [...root.querySelectorAll<HTMLElement>(selector)].find(isVisible);
        if (target?.matches(".tramite-supervision-toggle")) {
          const label = cleanText(target.textContent);
          const help = label === "Ver archivos de mi área"
            ? "Consulta los inventarios activos registrados por el personal de tu área. Puedes acotar el listado por usuario."
            : label === "Ver archivos de todos los usuarios"
              ? "Consulta los inventarios activos de otros usuarios. Usa los filtros de área y usuario para acotar la consulta."
              : "Regresa al listado de los inventarios activos que registraste con tu cuenta.";
          add(target, label, help);
        } else if (target) {
          if (selector === ".records-page-heading h2" && target.textContent?.trim() !== "Mis archivos de Trámite")
            add(target, title, "Consulta los archivos activos de otras personas dentro del alcance de tu cuenta. Los inventarios se agrupan por sección y área generadora.");
          else add(target, title, description);
        }
      }
      return steps;
    }
  }

  const declaredHeading = modal?.getAttribute("aria-labelledby")?.split(/\s+/)
    .map(id => document.getElementById(id)).find((node): node is HTMLElement => Boolean(node && root.contains(node) && isVisible(node)));
  const heading = declaredHeading || (!modal && [...root.querySelectorAll<HTMLElement>(".step-heading h3")].find(isVisible))
    || [...root.querySelectorAll<HTMLElement>("h2,h3")].find(isVisible);
  const [title, description] = moduleTour[module] ?? ["Ayuda de la pantalla", "Revisa el encabezado para identificar el registro que tienes abierto. El recorrido señala los campos y acciones visibles. Avanza para entender qué dato se usa en cada control y regresa a la pantalla cuando estés listo para capturarlo. Puedes abrir la ayuda de nuevo en el paso siguiente."];
  const headingText = cleanText(heading?.textContent);
  const stepHeading = heading?.closest<HTMLElement>(".step-heading");
  const stepDescription = cleanText(stepHeading?.querySelector("p")?.textContent);
  const screenDescription = contextDescription(heading?.dataset.tourContext ?? headingText) || actionDescription(headingText)?.[1]
    || (stepDescription ? `${stepDescription} Revisa el folio y los datos que aparecen en este paso antes de continuar. Los siguientes puntos explican qué debes verificar en los campos y cómo se usa lo que captures. Si necesitas revisar otro paso, cierra la ayuda y ábrela de nuevo en esa pantalla.` : description);
  add(stepHeading ?? heading ?? root, headingText || title, screenDescription);

  const picker = root.querySelector<HTMLElement>(".record-selector-strip,.inventory-expedients__toolbar");
  if (picker) add(picker, "Expediente en edición", "Elige la ficha que quieres revisar por su número o posición en el inventario. Los campos de abajo corresponden a la ficha seleccionada. Antes de cambiar de expediente, identifica cuál estás editando y coteja sus datos en el resumen para evitar capturar información en la fila equivocada.");
  for (const option of root.querySelectorAll<HTMLElement>(".inventory-type-card")) {
    const label = cleanText(option.querySelector("h3")?.textContent);
    const help = /guía de archivo/i.test(label)
      ? "Genera la guía de Trámite o Concentración, sin combinar ambos archivos. Selecciona el tipo, las secciones y los años; revisa los totales por serie y descarga el Excel institucional."
      : /concentraci/i.test(label)
        ? "Genera un inventario por serie con los expedientes que se resguardan en Concentración. Elige la sección, la serie y el periodo. Solo Administración puede marcar Incluir ubicación física para descargar la plantilla con ubicación interna; los demás roles descargan la normal. Comprueba las columnas y el total en la vista previa."
        : "Genera el inventario de Trámite por serie documental. Selecciona sección y serie, el año de la clave archivística si lo necesitas y acota el periodo por fecha de apertura y agrega los filtros de área o usuario que correspondan. Revisa la vista previa, en especial el encabezado y el número de expedientes, antes de descargar la plantilla en Excel.";
    add(option, label, help);
  }

  if (module === "inventarios") {
    const guide = root.querySelector<HTMLElement>(".guide-documental");
    if (guide) {
      const field = (label: string) => [...guide.querySelectorAll<HTMLElement>("label.form-field")].find(node => cleanText(node.querySelector("span")?.textContent) === label);
      const type = field("Tipo de archivo");
      if (type) add(type, "Tipo de archivo", "Elige Trámite o Concentración. Al cambiar se recargan las opciones y se limpian las selecciones anteriores; nunca se combinan ambos archivos.");
      for (const control of guide.querySelectorAll<HTMLElement>("fieldset details")) {
        const label = cleanText(control.closest("fieldset")?.querySelector("legend")?.textContent);
        add(control, label || "Filtros de la guía", /sección/i.test(label) ? "Selecciona una o varias secciones. Sus series se incluyen automáticamente." : label === "Año" ? "Selecciona uno o varios años de la clave archivística. Sin selección se incluyen todos." : "Acota la consulta dentro del alcance autorizado de tu cuenta. Sin selección se incluyen todas las opciones disponibles.");
      }
      const edition = field("Edición CADIDO");
      if (edition) add(edition, "Edición CADIDO", "Selecciona una edición registrada; si solo existe una, se selecciona automáticamente. La fecha de elaboración se asigna desde el servidor.");
      const more = [...guide.querySelectorAll<HTMLElement>("button")].find(node => /^(Más|Menos) filtros$/.test(cleanText(node.textContent)));
      if (more) add(more, "Más filtros", "Opcionalmente limita series, fechas de apertura o usuarios según tu rol. Limpiar filtros restablece las selecciones sin cambiar el tipo de archivo.");
      const metrics = guide.querySelector<HTMLElement>(".guide-metrics");
      if (metrics) add(metrics, "Totales de la guía", "Consulta secciones por área y edición, series, expedientes únicos y páginas.");
      const table = guide.querySelector<HTMLElement>("table");
      if (table) add(table, "Resumen por sección", "Revisa fechas extremas, cantidades y domicilios por serie. Los expedientes abiertos se identifican sin inventar cierres. Usa Anterior y Siguiente para recorrer las hojas.");
      const download = [...guide.querySelectorAll<HTMLElement>("button")].find(node => cleanText(node.textContent).includes("Descargar guía Excel"));
      if (download) add(download, "Descargar guía Excel", "Descarga todas las hojas de la consulta, con hasta once series por hoja. Comprueba el tipo de archivo y los recuadros inferiores de nombres y cargos; el espacio superior queda libre para firmar.");
    }
    const config = root.querySelector<HTMLElement>(".inventory-config-page");
    if (config) {
      const fields = [...config.querySelectorAll<HTMLElement>("label.form-field")];
      const year = fields.find(node => cleanText(node.textContent).includes("Año de la clave archivística"));
      if (year) add(year, "Año de la clave archivística", "Filtra por el año de la clave del expediente, independientemente del periodo de apertura. Todos los años no aplica esta restricción.");
      for (const field of config.querySelectorAll<HTMLElement>("fieldset details")) {
        const label = cleanText(field.closest("fieldset")?.querySelector("legend")?.textContent);
        add(field, label || "Selección múltiple", "Selecciona las opciones necesarias dentro del alcance de tu cuenta. Sin selección se incluyen todas las opciones autorizadas.");
      }
      const location = config.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const locationLabel = [...config.querySelectorAll<HTMLElement>("label")].find(node => cleanText(node.textContent).includes("Incluir ubicación física"));
      if (role === "Administrador / Coordinador" && location && locationLabel) add(locationLabel, "Incluir ubicación física", "Activa esta opción para solicitar la plantilla de Concentración con ubicación interna; desactívala para la plantilla normal.");
    }
    const preview = root.querySelector<HTMLElement>(".inventory-preview-toolbar");
    if (preview) add(preview, "Revisar y descargar", "Coteja los expedientes, sus números originales, claves archivísticas y el total antes de descargar Excel. Regresa a los filtros si necesitas cambiar la selección.");
  }

  const presence = root.querySelector<HTMLElement>(".user-presence-button");
  if (presence) add(presence, "Estado de conexión", "Consulta En línea, Ausente u Offline. Pulsa para ver la última conexión y actividad registradas. El filtro de conexión es independiente del estado de la cuenta.");
  const seenLabels = new Set<string>();
  for (const input of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input:not([type="hidden"]),select,textarea')) {
    if (!isVisible(input)) continue;
    const label = input.labels?.[0] ?? input.closest<HTMLElement>("label,.form-field");
    const labelText = label && (cleanText(label.querySelector(":scope > span")?.textContent)
      || [...label.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join(" "));
    const text = cleanText(input.getAttribute("aria-label") || labelText || input.getAttribute("placeholder")).replace(/\s*\*$/, "");
    const key = text.replace(/^(seleccionar expediente|transferir expediente|recibido|estado de) .+/i, "$1");
    if (!text || seenLabels.has(key)) continue;
    seenLabels.add(key);
    const isFilter = input.matches('[type="search"]') || /^(filtrar|buscar)/i.test(text)
      || Boolean(input.closest('.records-filters,.concentration-filters,.table-filters,[class*="filterbar"],[class*="__filters"]'));
    const target = label && isVisible(label) && root.contains(label) ? label : input;
    add(target, text, isFilter ? filterDescription(text) : fieldDescription(text, input));
  }

  for (const node of root.querySelectorAll<HTMLElement>("h3, h2")) {
    if (node === heading) continue;
    const text = cleanText(node.textContent);
    const help = contextDescription(node.dataset.tourContext ?? text);
    if (help) add(node, text, help);
  }

  const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"],.transfer-tabs button,.primary-builder__tabs button,nav[aria-label="Detalle de la transferencia"] button')].filter(isVisible);
  for (const tab of tabs) {
    const label = cleanText(tab.textContent);
    const name = label.replace(/^\d+\.\s*/, "").replace(/\s+\d+$/, "");
    add(tab, label, contextDescription(name) ?? `Abre «${name}» para consultar la parte del registro que indica su nombre. Revisa qué información cambia al seleccionarla. Las pestañas pueden mostrar estados de una bandeja, evidencias de un folio o pasos de preparación. Si necesitas modificar datos, busca la acción del registro dentro de la vista correspondiente.`);
  }

  for (const table of root.querySelectorAll<HTMLElement>("table")) {
    const head = table.querySelector<HTMLElement>("thead") ?? table;
    const columns = [...head.querySelectorAll("th")].map(node => cleanText(node.textContent)).filter(Boolean);
    if (!columns.length) continue;
    add(head, "Columnas del listado", `Las columnas describen los datos de la tabla: ${columns.join(", ")}. Recorre la fila de izquierda a derecha y coteja sus identificadores antes de abrirla. Si hay una columna de estado o acciones, usa el folio para asegurarte de que consultas el registro correcto.`);
  }

  const seenActions = new Set<string>();
  for (const button of root.querySelectorAll<HTMLElement>('button,a[download],a[aria-label^="Descargar"]')) {
    if (!isVisible(button) || used.has(button) || button.closest(".wizard-progress,.guided-tour-help")) continue;
    const label = cleanText(button.getAttribute("aria-label") || button.textContent || button.title);
    const action = actionDescription(label);
    if (!label || !action) continue;
    const [pattern, help] = action;
    const key = button.closest("tbody") ? pattern.source
      : label.replace(/^(Quitar selección de|Quitar|Ver ubicación de|Ocultar ubicación de|Acciones (?:del|para)) .+/i, "$1");
    if (seenActions.has(key)) continue;
    seenActions.add(key);
    add(button, /^acciones/i.test(label) ? "Acciones por fila" : label, help);
  }
  return steps;
}

function collectEnglishSteps(module: string, role: Role): Step[] {
  const modal = activeModal();
  const root = modal ?? (module === "inicio" ? document : document.querySelector(module === "manual" ? ".user-manual" : ".workspace"));
  const seen = new Set<HTMLElement>();
  const steps: Step[] = [];
  if (root) {
    for (const [selector,title,description] of englishTourRules(modal ? "" : module, role)) {
      const target = [...root.querySelectorAll<HTMLElement>(selector)].find(node => !seen.has(node) && isVisible(node));
      if (target) {
        seen.add(target);
        steps.push({target,title,description});
      }
    }
  }
  return [{
    target:null,
    title:"Working with records in English",
    description:"English changes the interface. Enter institutional procedure and record data in Spanish. Existing information and official documents remain in their original language.",
  },...steps];
}

export default function GuidedTour({ module, role }: { module: string; role: Role }) {
  const t = useInterfaceText();
  const {language} = useWorkspacePreferences();
  const [steps, setSteps] = useState<Step[]>([]);
  const [index, setIndex] = useState(0);
  const [modalTarget, setModalTarget] = useState<HTMLElement | null>(null);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [position, setPosition] = useState({ top: 16, left: 16 });
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = steps[index];
  const isOpen = Boolean(active);

  useEffect(() => {
    const trackModal = () => setModalTarget(activeModal());
    const observer = new MutationObserver(trackModal);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "hidden", "aria-hidden", "aria-modal"] });
    trackModal();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const layer = dialog.current;
    if (layer && !layer.open) layer.showModal();
    return () => { if (layer?.open) layer.close(); };
  }, [isOpen]);

  useEffect(() => { setSteps([]); },[language]);

  useLayoutEffect(() => {
    if (!active) return;
    const target = active.target;
    target?.scrollIntoView?.({ block: "center", inline: "nearest", behavior: "instant" });
    heading.current?.focus({ preventScroll: true });

    function measure() {
      if (!card.current) return;
      const margin = 12;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const box = card.current.getBoundingClientRect();
      const bounds = target && isVisible(target) ? target.getBoundingClientRect() : null;
      const left = bounds ? Math.max(margin, bounds.left - 6) : 0;
      const top = bounds ? Math.max(margin, bounds.top - 6) : 0;
      const right = bounds ? Math.min(width - margin, bounds.right + 6) : 0;
      const bottom = bounds ? Math.min(height - margin, bounds.bottom + 6) : 0;
      const focus = right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
      setSpot(focus);
      const clampX = (x: number) => Math.max(margin, Math.min(x, width - box.width - margin));
      const clampY = (y: number) => Math.max(margin, Math.min(y, height - box.height - margin));
      if (!focus) setPosition({ left: clampX((width - box.width) / 2), top: clampY((height - box.height) / 2) });
      else if (bottom + box.height + margin * 2 <= height) setPosition({ left: clampX(left), top: bottom + margin });
      else if (top >= box.height + margin * 2) setPosition({ left: clampX(left), top: top - box.height - margin });
      else if (right + box.width + margin * 2 <= width) setPosition({ left: right + margin, top: clampY(top) });
      else if (left >= box.width + margin * 2) setPosition({ left: left - box.width - margin, top: clampY(top) });
      else setPosition({ left: clampX(width - box.width - margin), top: clampY(height - box.height - margin) });
    }

    measure();
    const observer = new ResizeObserver(measure);
    if (target) observer.observe(target);
    if (card.current) observer.observe(card.current);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active]);

  const close = () => { dialog.current?.close(); setSteps([]); };
  const start = () => {
    const modal = activeModal();
    const workspace = document.querySelector<HTMLElement>(".workspace");
    const concentrationRoot = modal ?? workspace;
    const adminSteps = module === "administracion" && workspace
      ? administrationTour(workspace, modal, language, isVisible)
      : [];
    const disposalSteps = module === "bajas" && concentrationRoot && !modal
      ? disposalTour(concentrationRoot, role, language, isVisible) : [];
    const available = disposalSteps.length ? disposalSteps : module === "prestamos" && concentrationRoot
      ? loanTour(concentrationRoot, role, language, isVisible)
      : adminSteps.length ? adminSteps : module === "concentracion" && concentrationRoot
      ? concentrationTour(concentrationRoot, role, language, isVisible)
      : module === "control-area" && workspace && !modal
        ? areaControlTour(workspace, language, isVisible)
        : language === "en" ? collectEnglishSteps(module, role) : collectSteps(module, role);
    setIndex(0);
    setSteps(available.length ? available : [{
      target: null, title: t("Ayuda de la pantalla","Screen help"),
      description: t("Espera a que el panel termine de cargar y vuelve a abrir la ayuda.","Wait for the panel to load, then reopen help."),
    }]);
  };

  const helpButton = (
    <button type="button" className={modalTarget ? "guided-tour-help guided-tour-help--modal" : "guided-tour-help"} title={t("Ayuda guiada","Guided help")} aria-label={t("Abrir ayuda guiada","Open guided help")} onClick={start}>
      <CircleHelp size={22} aria-hidden="true" />
    </button>
  );

  return (
    <>
      {modalTarget ? createPortal(helpButton, modalTarget) : helpButton}
      {active && createPortal(
        <dialog ref={dialog} className="guided-tour" aria-labelledby="guided-tour-title" aria-describedby="guided-tour-description"
          onCancel={event => { event.preventDefault(); close(); }}
          onKeyDown={event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            setIndex(current => Math.max(0, Math.min(steps.length - 1, current + (event.key === "ArrowRight" ? 1 : -1))));
          }}>
          {spot ? <div className="guided-tour__spot" style={spot} aria-hidden="true" />
            : <div className="guided-tour__shade" aria-hidden="true" />}
          <div className="guided-tour__card" ref={card} style={position}>
            <button type="button" className="icon-action guided-tour__close" aria-label={t("Cerrar recorrido","Close tour")} onClick={close}>
              <X size={18} />
            </button>
            <p className="guided-tour__count">{t("Paso","Step")} {index + 1} {t("de","of")} {steps.length}</p>
            <h2 id="guided-tour-title" ref={heading} tabIndex={-1}>{active.title}</h2>
            <p key={index} id="guided-tour-description">{active.description}</p>
            <div className="guided-tour__dots" aria-hidden="true">
              {steps.map((_, step) => <span key={step} data-status={step === index ? "current" : step < index ? "previous" : "pending"} />)}
            </div>
            <div className="guided-tour__navigation">
              <button type="button" className="button button--secondary" disabled={index === 0}
                onClick={() => setIndex(index - 1)}><ChevronLeft size={17} />{t("Anterior","Back")}</button>
              <button type="button" className="button button--primary" onClick={() => {
                if (index + 1 === steps.length) close();
                else setIndex(index + 1);
              }}>{index + 1 === steps.length ? t("Finalizar","Finish") : t("Siguiente","Next")}<ChevronRight size={17} /></button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
