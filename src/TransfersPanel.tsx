import { useLocalizedLabels } from "./interfaceLabels";
import { formatCivilDate, todayInTepic } from "./tepicTime";
import { useLiveRevision } from "./liveEvents";
import { transferTask } from "./transferTask";
import { FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileClock,
  FilePenLine,
  Files,
  FolderArchive,
  History,
  Inbox,
  ListChecks,
  MapPin,
  MessageSquareText,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Truck,
  UserRound,
  Upload,
  X,
} from "lucide-react";
import { useConfirmAction } from "./useConfirmAction";
import RowActionsMenu from "./RowActionsMenu";
import PhysicalLocationFields, { hasPhysicalAddress, roomId, usePhysicalRooms } from "./PhysicalLocationFields";
import LocationShelf from "./LocationShelf";
import { Role, UserRecord, areaName, fullName } from "./data";
import { transferApi, tramiteApi, concentrationApi, ReceptionLocation, type ReceptionSourceBox } from "./api";
import { ArchivalRecord } from "./records";
import {
  DocumentaryTransfer,
  ReceptionStatus,
  TransferStatus,
  todayIso,
} from "./transfers";

type TransferDetailView = "overview" | "tracking" | "documents";

type PanelView = "list" | "wizard" | "detail" | "reception" | "history";

const transferSteps = [
  { label: "Archivos de origen", icon: FolderArchive },
  { label: "Seleccionar expedientes", icon: ListChecks },
  { label: "Vista previa", icon: Files },
];

const formatDate = (value: string) =>
  value ? new Date(`${value}T12:00:00`).toLocaleDateString("es-MX") : "Sin registro";

function Button({
  children,
  className = "",
  disabled,
  onClick,
  type = "button",
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button className={`button ${className}`} disabled={disabled} onClick={onClick} type={type}>
      {children}
    </button>
  );
}

function TransferStatusBadge({ status }: { status: TransferStatus }) {
  const uiLabel = useLocalizedLabels();
  const tone =
    status === "Aceptada"
      ? "accepted"
      : status === "Con observaciones"
        ? "observed"
        : status === "Pendiente de visto bueno del área" ||
            status === "Pendiente de revisión administrativa"
          ? "pending"
          : "draft";
  return (
    <span className={`transfer-status transfer-status--${tone}`}>
      <span />
      {uiLabel(status)}
    </span>
  );
}

function ReceptionBadge({ status }: { status: ReceptionStatus }) {
  const uiLabel = useLocalizedLabels();
  const tone =
    status === "Recibida" ? "accepted" : status === "Diferencias pendientes" ? "observed" : "draft";
  return (
    <span className={`transfer-status transfer-status--${tone}`}>
      <span />
      {uiLabel(status)}
    </span>
  );
}

function userName(users: UserRecord[], id: string) {
  const user = users.find((item) => item.id === id);
  return user ? fullName(user) : id ? "Usuario no disponible" : "Pendiente";
}
function requesterName(transfer: DocumentaryTransfer, users: UserRecord[]) {
  return transfer.requesterName || userName(users, transfer.requestedBy);
}
const trackingSteps = [
  { title: "Solicitud", kinds: [] },
  { title: "Visto bueno", kinds: [] },
  { title: "Dictamen", kinds: [] },
  { title: "Oficio de transferencia primaria", kinds: ["OFICIO_TRANSFERENCIA"] },
  { title: "Entrega firmada y recepción física", kinds: ["ENTREGA_FIRMADA", "FORMATO_FIRMADO"] },
];

const emptyTrayFilters = {section:"",seriesFilter:"",area:"",requester:"",from:"",to:""};

function TransferTray({
  canCreate,
  currentUser,
  onCreate,
  onOpen,
  permissions,
  role,
  transfers,
  users,
}: {
  canCreate: boolean;
  currentUser: UserRecord;
  onCreate: () => void;
  onOpen: (transfer: DocumentaryTransfer, action?: "history" | "reception") => void;
  permissions: string[];
  role: Role;
  transfers: DocumentaryTransfer[];
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const views = ["Pendiente", "Todas", "Con observaciones", "Aceptadas", "Mis transferencias"] as const;
  const [view, setView] = useState<(typeof views)[number]>("Pendiente");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState(emptyTrayFilters);
  const [draft, setDraft] = useState(emptyTrayFilters);
  const {section,seriesFilter,area,requester,from,to} = filters;
  const appliedCount = Object.values(filters).filter(Boolean).length;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const visibleByRole = useMemo(() => {
    if (role === "Administrador / Coordinador") return transfers;
    if (role === "Encargado de área")
      return transfers.filter((item) => item.areaId === currentUser.areaId || item.requestedBy === currentUser.id);
    return transfers.filter(
      (item) => item.requestedBy === currentUser.id,
    );
  }, [currentUser.areaId, currentUser.id, role, transfers]);
  const matchesView = (transfer: DocumentaryTransfer, currentView: typeof view) => {
    switch (currentView) {
      case "Mis transferencias": return transfer.requestedBy === currentUser.id;
      case "Pendiente": return !["Cancelada","Con observaciones"].includes(transfer.status) && transfer.receptionStatus !== "Recibida";
      case "Con observaciones": return transfer.status === "Con observaciones";
      case "Aceptadas": return transfer.status === "Aceptada" && transfer.receptionStatus === "Recibida";
      case "Todas": return true;
    }
  };
  const classifications = visibleByRole.flatMap(transfer => transfer.classification ?? []);
  const areas = [...new Set(visibleByRole.map(transfer => transfer.areaId))]
    .sort((left, right) => areaName(left).localeCompare(areaName(right), "es"));
  const isAdmin = role === "Administrador / Coordinador";
  const requesters = new Map<string, string>();
  if (isAdmin) {
    for (const transfer of visibleByRole) {
      if (!draft.area || transfer.areaId === draft.area) {
        requesters.set(transfer.requestedBy, requesterName(transfer, users));
      }
    }
  }
  const requesterOptions = [...requesters].sort(([, left], [, right]) => left.localeCompare(right, "es"));
  const query = search.trim().toLowerCase();
  const invalidDates = Boolean(draft.from && draft.to && draft.from > draft.to);
  const filtered = visibleByRole.filter(transfer => {
    const date = (transfer.submittedAt || transfer.createdAt || "").slice(0, 10);
    return matchesView(transfer, view) &&
      ((!section && !seriesFilter) || transfer.classification?.some(item => (!section || item.section===section) && (!seriesFilter || item.series===seriesFilter))) &&
      (!isAdmin || ((!area || transfer.areaId === area) && (!requester || transfer.requestedBy === requester))) &&
      (!from || date >= from) &&
      (!to || Boolean(date && date <= to)) &&
      (!query || [...(transfer.seriesNames ?? []), ...(transfer.archiveCodes ?? []), areaName(transfer.areaId), requesterName(transfer, users)]
        .some(value => value.toLowerCase().includes(query)));
  });
  const showReceptionStatus = view === "Mis transferencias";
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  return (
    <>
      <div className="records-page-heading">
        <div>
          <h2>{uiLabel("Transferencias documentales")}</h2>
          <p>{uiLabel("Prepara, revisa y da seguimiento a las transferencias primarias.")}</p>
        </div>
        {canCreate && (
          <Button className="button--primary" onClick={onCreate}>
            <Plus size={17} />{uiLabel("Nueva transferencia")}</Button>
        )}
      </div>
      <section className="surface transfer-tray">
        <div className="records-filter-head">
          <div>
            <h3>{uiLabel("Bandeja de transferencias")}</h3>
            <p>{visibleByRole.filter(item => matchesView(item, "Pendiente")).length}{" "}{uiLabel("solicitudes en curso")}</p>
          </div>

        </div>
        <nav className="transfer-tabs flex-wrap" aria-label={uiLabel("Vistas de transferencias")}>
          {views.filter(item => item !== "Mis transferencias" || isAdmin || role === "Encargado de área").map(item => (
            <button type="button" key={item} className={view === item ? "is-active" : ""}
              aria-current={view === item ? "true" : undefined}
              onClick={() => {
                setView(item);
                if (item === "Mis transferencias") {
                  setFilters(current=>({...current,area:"",requester:""}));
                  setDraft(current=>({...current,area:"",requester:""}));
                }
                setPage(1);
              }}>
              {uiLabel(item)}<span>{visibleByRole.filter(transfer => matchesView(transfer, item)).length}</span>
            </button>
          ))}
        </nav>
        <div className="transfer-searchbar transfer-tray-search">
          <label className="search-box">
            <Search size={17} />
            <input aria-label={uiLabel("Buscar transferencias")} autoComplete="off" value={search}
              onChange={event=>{setSearch(event.target.value);setPage(1);}}
              placeholder={uiLabel("Buscar por clave archivística, serie, área o solicitante...")} />
          </label>
          <button type="button" className="button button--secondary" onClick={()=>setFiltersOpen(current=>!current)}
            aria-expanded={filtersOpen} aria-controls="transfer-tray-filters">{uiLabel("Más filtros")}{appliedCount ? ` (${appliedCount})` : ""} <ChevronDown size={16} className={filtersOpen ? "rotate-180" : ""}/>
          </button>
        </div>
        <form id="transfer-tray-filters" className={isAdmin ? "transfer-tray-filters transfer-tray-filters--admin" : "transfer-tray-filters"} hidden={!filtersOpen}
          onSubmit={event=>{
            event.preventDefault();
            if(invalidDates)return;
            setFilters(draft);setPage(1);
          }}>
          {isAdmin && <>
            <label className="form-field"><span>{uiLabel("Área")}</span>
              <select value={draft.area} onChange={event=>setDraft({...draft,area:event.target.value,requester:""})}>
                <option value="">{uiLabel("Todas las áreas")}</option>
                {areas.map(id=><option key={id} value={id}>{areaName(id)}</option>)}
              </select>
            </label>
            <label className="form-field"><span>{uiLabel("Solicitante")}</span>
              <select value={draft.requester} onChange={event=>setDraft({...draft,requester:event.target.value})}>
                <option value="">{uiLabel("Todos los solicitantes")}</option>
                {requesterOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          </>}
          <label className="form-field"><span>{uiLabel("Envío o creación desde")}</span>
            <input type="date" value={draft.from} onChange={event=>setDraft({...draft,from:event.target.value})} />
          </label>
          <label className="form-field"><span>{uiLabel("Hasta")}</span>
            <input type="date" value={draft.to} onChange={event=>setDraft({...draft,to:event.target.value})} />
          </label>
          <ClassificationFilters items={classifications} section={draft.section} series={draft.seriesFilter}
            onSection={value=>setDraft({...draft,section:value,seriesFilter:""})}
            onSeries={value=>setDraft({...draft,seriesFilter:value})} />
          <div className="transfer-tray-filter-actions">
            <Button className="button--secondary" onClick={()=>{
              setDraft(emptyTrayFilters);setFilters(emptyTrayFilters);setPage(1);
            }}>{uiLabel("Limpiar")}</Button>
            <Button type="submit" className="button--primary" disabled={invalidDates}>{uiLabel("Aplicar filtros")}</Button>
          </div>
          {invalidDates && <p role="alert" className="transfer-tray-filter-error">{uiLabel("La fecha inicial debe ser anterior o igual a la fecha final.")}</p>}
        </form>
        <div className="table-scroll">
          <table className="data-table transfer-table">
            <thead>
              <tr>
                <th className="transfer-table__identity">{uiLabel("Transferencia")}</th>
                <th>{uiLabel("Usuario solicitante")}</th>
                <th>{uiLabel("Fecha")}</th>
                <th className="transfer-table__count">{uiLabel("Inventarios / expedientes")}</th>
                <th>{uiLabel("Estado")}</th>
                <th>{uiLabel("Siguiente acción")}</th>
                <th className="transfer-table__actions align-right">{uiLabel("Acciones")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((transfer) => {
                const task = transferTask(transfer, currentUser, role, permissions);
                const series = transfer.seriesNames?.join(", ") || "Sin serie registrada";
                const title = `Transferencia primaria · ${areaName(transfer.areaId)}`;
                return (
                  <tr key={transfer.id}>
                    <td>
                      <div className="grid gap-0.5 [contain:inline-size]">
                        <strong className="truncate text-xs text-[#173c34]" title={series}>{series}</strong>
                        <button type="button" className="record-number-link max-w-none!" title={title} onClick={() => onOpen(transfer)}>
                          {title}
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="requester-cell">
                        <span>
                          <UserRound size={14} />
                        </span>
                        <strong>{requesterName(transfer, users)}</strong>
                      </div>
                    </td>
                    <td>{formatDate(transfer.submittedAt || transfer.createdAt)}</td>
                    <td className="transfer-table__count">
                      <span className="record-count">
                        {transfer.inventoryCount ?? "—"} / {new Set(transfer.recordIds).size}
                      </span>
                    </td>
                    <td>
                      <TransferStatusBadge status={transfer.status} />
                      {showReceptionStatus && transfer.status === "Aceptada" && (
                        <div className="mt-1"><ReceptionBadge status={transfer.receptionStatus} /></div>
                      )}
                    </td>
                    <td>
                      {task.mine && <span className="mb-1 block font-semibold text-[#1e5b4f]">{uiLabel("Te toca a ti")}</span>}
                      <strong className="block">{uiLabel(task.label)}</strong>
                      {task.owner && !task.mine && <small>{task.owner}</small>}
                    </td>
                    <td>
                      <RowActionsMenu
                        label={uiLabel("Acciones de la transferencia")}
                        width={210}
                        actions={[
                          { label: "Ver solicitud", icon: <Files size={16}/>,
                            onSelect: () => onOpen(transfer) },
                          ...(transfer.status === "Aceptada" && task.mine && task.step === 4 && !("kind" in task) ? [{
                              label: "Registrar recepción",
                              icon: <PackageCheck size={15}/>,
                              onSelect: () => onOpen(transfer, "reception"),
                            }] : []),
                          { label: "Ver historial", icon: <History size={15}/>,
                            onSelect: () => onOpen(transfer, "history") },
                        ]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && (
            <div className="empty-state">
              <Inbox size={31} />
              <strong>{uiLabel("No hay solicitudes en esta vista")}</strong>
              <p>{uiLabel("Cambia el filtro o realiza una nueva búsqueda.")}</p>
            </div>
          )}
        </div>
        <div className="pagination">
          <span>{uiLabel("Mostrando")}{" "}{visible.length ? (currentPage - 1) * pageSize + 1 : 0}–
            {Math.min(currentPage * pageSize, filtered.length)}{" "}{uiLabel("de")}{" "}{filtered.length}
          </span>
          <div>
            <button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
              <ChevronLeft size={16} />
            </button>
            <span>{uiLabel("Página")}{" "}{currentPage}{" "}{uiLabel("de")}{" "}{pageCount}
            </span>
            <button disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

function ClassificationFilters({items,section,series,onSection,onSeries}: {
  items: NonNullable<DocumentaryTransfer["classification"]>;
  section:string;series:string;onSection:(value:string)=>void;onSeries:(value:string)=>void;
}) {
  const uiLabel = useLocalizedLabels();
  const sections=new Map(items.map(item=>[item.section,item.sectionName]));
  const options=new Map(items.filter(item=>!section||item.section===section).map(item=>[item.series,item.seriesName]));
  return <>
    <label className="form-field"><span>{uiLabel("Sección")}</span><select value={section} onChange={event=>onSection(event.target.value)}>
      <option value="">{uiLabel("Todas las secciones")}</option>{[...sections].map(([code,name])=><option key={code} value={code}>{name||code}</option>)}
    </select></label>
    <label className="form-field"><span>{uiLabel("Serie")}</span><select value={series} onChange={event=>onSeries(event.target.value)}>
      <option value="">{uiLabel("Todas las series")}</option>{[...options].map(([code,name])=><option key={code} value={code}>{name||code}</option>)}
    </select></label>
  </>;
}

function TransferProgress({ current }: { current: number }) {
  const uiLabel = useLocalizedLabels();
  const steps = transferSteps;
  return (
    <div className="transfer-progress" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      <div className="transfer-progress__line">
        <span style={{ width: `${(current / (steps.length - 1)) * 100}%` }} />
      </div>
      {steps.map((step, index) => {
        const Icon = step.icon;
        return (
          <div
            className={current === index ? "is-current" : current > index ? "is-complete" : ""}
            key={step.label}
            aria-current={current === index ? "step" : undefined}
          >
            <span>{current > index ? <Check size={15} /> : <Icon size={16} />}</span>
            <small>{uiLabel("Paso")}{" "}{index + 1}</small>
            <strong>{uiLabel(step.label)}</strong>
          </div>
        );
      })}
    </div>
  );
}

function InventoryTable({ records }: { records: ArchivalRecord[] }) {
  const uiLabel = useLocalizedLabels();
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(records.length / pageSize));
  const visible = records.slice((page - 1) * pageSize, page * pageSize);
  return (
    <>
    <div className="table-scroll transfer-inventory-wrap">
      <table className="data-table transfer-inventory">
        <thead>
          <tr>
            <th>{uiLabel("Título o asunto")}</th><th>{uiLabel("Identificación archivística")}</th>
            <th>{uiLabel("Área")}</th>
            <th>{uiLabel("Fechas")}</th>
            <th>{uiLabel("Vigencias")}</th>
            <th>{uiLabel("Datos documentales")}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((record) => (
            <tr key={record.id}>
              <td>
                <strong className="block min-w-56 max-w-lg whitespace-normal text-sm">{record.title}</strong>
              </td><td>
                <span className="inventory-stack" style={{minWidth:0,whiteSpace:"normal",overflowWrap:"anywhere",gap:1,fontSize:8,lineHeight:1.2}}>
                  <span className="block break-words font-medium" style={{color:"var(--work-fg,#34443d)",overflowWrap:"anywhere",fontSize:8,lineHeight:1.2}}>{record.archiveClassificationCode?.trim() || uiLabel("Clave no recuperada")}</span>
                  <small style={{color:"var(--work-muted,#52605a)",lineHeight:1.2,fontSize:8,marginTop:0}}>{uiLabel("Número de expediente")}: {record.recordNumber || "—"}</small>
                  <small style={{color:"var(--work-muted,#52605a)",lineHeight:1.2,fontSize:8,marginTop:0}}>{uiLabel("Sección:")} {record.cadidoSectionName || record.cadidoSectionId || "—"}</small>
                  <small style={{color:"var(--work-muted,#52605a)",opacity:.88,lineHeight:1.2,fontSize:8,marginTop:0}}>{uiLabel("Serie:")} {record.cadidoSeriesName || record.cadidoCode || "—"}</small>
                </span>
              </td>
              <td>{areaName(record.areaId)}</td>
              <td>
                <span className="inventory-stack">
                  <b>{uiLabel("Apertura:")}{" "}{formatDate(record.openDate)}</b>
                  <small>{uiLabel("Cierre:")}{" "}{record.closeDate ? formatDate(record.closeDate) : "Abierto"}
                  </small>
                </span>
              </td>
              <td>
                <span className="inventory-stack">
                  <b>{record.totalValidity}{" "}{uiLabel("años totales")}</b>
                  <small>
                    {record.currentValidity}{" "}{uiLabel("trámite ·")}{" "}{record.concentrationValidity}{" "}{uiLabel("concentración")}</small>
                </span>
              </td>
              <td>
                <span className="inventory-stack">
                  <b>
                    {record.filesCount}{" "}{uiLabel("legajos ·")}{" "}{record.foliosCount}{" "}{uiLabel("folios")}</b>
                  <small>
                    {record.supportType} · {record.documentaryValues.join(", ")}
                  </small>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <div className="pagination">
      <span>{uiLabel("Mostrando")}{" "}{visible.length ? (page - 1) * pageSize + 1 : 0}–
        {Math.min(page * pageSize, records.length)}{" "}{uiLabel("de")}{" "}{records.length}
      </span>
      <div>
        <button disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
          <ChevronLeft size={16} />
        </button>
        <span>{uiLabel("Página")}{" "}{page}{" "}{uiLabel("de")}{" "}{pageCount}</span>
        <button disabled={page === pageCount} onClick={() => setPage((value) => value + 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
    </>
  );
}

function ConfirmationModal({
  count,
  onCancel,
  onConfirm,
}: {
  count: number;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const uiLabel = useLocalizedLabels();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="modal-backdrop">
      <div className="modal transfer-confirm-modal" role="dialog" aria-modal="true">
        <div className="transfer-confirm-modal__icon">
          <Send size={23} />
        </div>
        <h2>{uiLabel("¿Enviar transferencia a revisión?")}</h2>
        <p>{uiLabel("Se incluirán")}{" "}{count}{" "}{uiLabel("expediente")}{count === 1 ? "" : "s"}{" "}{uiLabel("de la selección. El envío remitirá la solicitud al responsable de revisión. Los expedientes permanecerán en Archivo de trámite.")}</p>
        <div className="transfer-rule">
          <ShieldCheck size={17} />{uiLabel("Enviar no cambia la etapa archivística.")}</div>
        {error && <p className="field-error" role="alert">{uiLabel(error)}</p>}
        <div className="modal__footer">
          <Button className="button--secondary" onClick={onCancel} disabled={saving}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" disabled={saving} onClick={async()=>{
            setSaving(true);setError("");
            try{await onConfirm();}
            catch(error){setError(error instanceof Error?error.message:"No se pudo enviar la solicitud.");}
            finally{setSaving(false);}
          }}>
            <Send size={16} />{uiLabel("Confirmar envío")}</Button>
        </div>
      </div>
    </div>
  );
}

function TransferWizard({
  allRecords,
  currentUser,
  onCancel,
  onSubmit,
  transfers,
}: {
  allRecords: ArchivalRecord[];
  currentUser: UserRecord;
  onCancel: () => void;
  onSubmit: (recordIds: string[]) => Promise<void>;
  transfers: DocumentaryTransfer[];
}) {
  const uiLabel = useLocalizedLabels();
  const settingsRevision = useLiveRevision("settings");
  const [testMode, setTestMode] = useState<boolean | null>(null);
  const [settingsError, setSettingsError] = useState("");
  useEffect(() => {
    let active = true;
    transferApi.settings().then(({testMode}) => { if(active)setTestMode(testMode); })
      .catch((error: Error) => { if(active)setSettingsError(error.message); });
    return () => { active = false; };
  }, [settingsRevision]);
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState("");
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draftClassification,setDraftClassification]=useState({section:"",series:""});
  const [classification,setClassification]=useState(draftClassification);
  const [year,setYear]=useState("");
  const finalStep=2;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const blockedIds = new Set(
    transfers
      .filter(
        (transfer) =>
          (transfer.status === "Aceptada" ||
          [
            "En preparación",
            "Pendiente de visto bueno del área",
            "Pendiente de revisión administrativa",
          ].includes(
            transfer.status,
          )),
      )
      .flatMap((transfer) => transfer.recordIds),
  );
  const today = todayInTepic();
  const eligible = allRecords.filter(record => record.stage === "Archivo de trámite"
      && (record.inventoryCreatedBy ?? record.createdBy) === currentUser.id
      && !blockedIds.has(record.id) && !record.transferReference && record.availability !== "Prestado"
      && (testMode === true || Boolean(record.closeDate && record.tramiteDueDate && record.tramiteDueDate <= today)));
  const shown = eligible.filter((record) => {
    const query = search.trim().toLowerCase();
    return (!year || (record.recordYear || record.archiveClassificationCode?.slice(-4) || record.openDate.slice(0,4)) === year) && (
      !query ||
      record.recordNumber.toLowerCase().includes(query) ||
      record.title.toLowerCase().includes(query) ||
      record.cadidoCode.toLowerCase().includes(query) ||
      (record.archiveClassificationCode || "").toLowerCase().includes(query)
    );
  });
  const selectedRecords = eligible.filter((record) =>
    sourceIds.includes(record.inventoryId || record.id) && selectedIds.includes(record.id),
  );
  const eligibleInventories = Array.from(
    eligible.reduce((groups, record) => {
      const key = record.inventoryId || record.id;
      groups.set(key, [...(groups.get(key) ?? []), record]);
      return groups;
    }, new Map<string, ArchivalRecord[]>()),
  );

  const visibleExpedientes = shown.filter(record => sourceIds.includes(record.inventoryId || record.id));
  const selectedSources = eligibleInventories.filter(([id]) => sourceIds.includes(id));
  const sourceArea = selectedSources[0]?.[1][0]?.areaId;
  const goToStep = (target: number) => {
    setSearch("");
    setStep(target);
  };

  return (
    <div className="transfer-wizard-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onCancel}>
            <ArrowLeft size={17} />{uiLabel("Volver a la bandeja")}</button>
          <h2>{uiLabel("Nueva transferencia")}</h2>
          <p>{uiLabel("Prepara el inventario de transferencia primaria sin modificar la etapa de los expedientes.")}</p>
        </div>
        <span className="record-mode">
          <Files size={16} />{uiLabel("Transferencia primaria")}</span>
      </div>
      <TransferProgress current={step} />
      <section className="surface transfer-wizard">
        {step === 0 && (
          <div className="transfer-step">
            <div className="step-heading">
              <span><FolderArchive size={21} /></span>
              <div><h3>{uiLabel("Selecciona los archivos de Trámite")}</h3><p>{uiLabel("Marca uno o varios de tus archivos. Después elegirás los expedientes de cada uno.")}</p></div>
            </div>
            <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={event=>{event.preventDefault();setClassification(draftClassification);}}>
              <ClassificationFilters items={eligible.map(record=>({section:record.cadidoSectionId,sectionName:record.cadidoSectionName||record.cadidoSectionId,series:record.cadidoCode,seriesName:record.cadidoSeriesName||record.cadidoCode}))}
                section={draftClassification.section} series={draftClassification.series}
                onSection={section=>setDraftClassification({section,series:""})}
                onSeries={series=>setDraftClassification(current=>({...current,series}))} />
              <Button type="submit" className="button--primary">{uiLabel("Aplicar filtros")}</Button>
              <Button className="button--secondary" onClick={()=>{const empty={section:"",series:""};setDraftClassification(empty);setClassification(empty);}}>{uiLabel("Limpiar")}</Button>
            </form>
            {settingsError && <p role="alert" className="field-error">{settingsError}</p>}
            {testMode === null && !settingsError && <p role="status">{uiLabel("Consultando archivos elegibles…")}</p>}
            {!eligibleInventories.length && testMode !== null && <p>{uiLabel("No hay archivos con expedientes elegibles.")}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {eligibleInventories.filter(([, [record]]) =>
                (!sourceArea || record.areaId === sourceArea) &&
                (!classification.section||record.cadidoSectionId===classification.section) &&
                (!classification.series||record.cadidoCode===classification.series)).map(([id, records]) => (
                <label key={id} className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-4 ${sourceIds.includes(id) ? "border-emerald-700 bg-emerald-50" : "border-[#c8d4cc] bg-[#fbfaf6]"}`}>

                    <input type="checkbox" className="mt-1 size-4 shrink-0 accent-emerald-800" checked={sourceIds.includes(id)}
                      onChange={event => {
                        if (event.target.checked) {
                          setSourceIds(current => [...current, id]);
                        } else {
                          setSourceIds(current => current.filter(source => source !== id));
                          setSelectedIds(current => current.filter(recordId => !records.some(record => record.id === recordId)));
                        }
                      }} />
                    <span className="min-w-0 break-words"><strong className="block text-sm">{records[0].cadidoSeriesName || records[0].cadidoCode}</strong>
                      <small className="block text-[#435951]">{records[0].areaName || areaName(records[0].areaId)} · {records.length}{" "}{uiLabel("expedientes elegibles")}</small></span>
                </label>
              ))}
            </div>
            {!!selectedSources.length && <section className="transfer-selected-series" aria-labelledby="transfer-selected-series-title">
              <h4 id="transfer-selected-series-title">
                <ListChecks size={17} aria-hidden="true" />{uiLabel("Series seleccionadas")}<span aria-label={`${selectedSources.length} archivos seleccionados`}>{selectedSources.length}</span>
              </h4>
              <ul>{selectedSources.map(([id,[record]])=><li key={id}>
                <div className="transfer-selected-series__item">
                  <FolderArchive size={17} aria-hidden="true" />
                  <div>
                    {record.cadidoSeriesName && record.cadidoCode && <small>{record.cadidoCode}</small>}
                    <span className="transfer-selected-series__name">{record.cadidoSeriesName||record.cadidoCode}</span>
                  </div>
                </div>
                <button type="button" className="transfer-selected-series__remove"
                  aria-label={`Quitar ${record.cadidoSeriesName||record.cadidoCode}`} onClick={()=>{
                  setSourceIds(current=>current.filter(source=>source!==id));
                  setSelectedIds(current=>current.filter(recordId=>!eligible.some(row=>row.id===recordId&&(row.inventoryId||row.id)===id)));
                }}><X size={14} aria-hidden="true" />{" "}{uiLabel("Quitar")}</button>
              </li>)}</ul>
            </section>}
          </div>
        )}
        {step === 1 && (
          <div className="transfer-step">
            <div className="step-heading">
              <span>
                <ListChecks size={21} />
              </span>
              <div>
                <h3>{uiLabel("Seleccionar expedientes de Trámite")}</h3>
                <p>{uiLabel("Selecciona los expedientes que vas a transferir de tus archivos en el área")}{" "}
                  {areaName(currentUser.areaId)}.
                </p>
              </div>
            </div>
            <div className="eligible-toolbar">
              <label className="search-box">
                <Search size={17} />
                <input
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={uiLabel("Buscar por clave archivística, número, asunto o CADIDO...")}
                  value={search}
                />
              </label>
              <label className="form-field"><span>{uiLabel("Año")}</span><select value={year} onChange={event=>setYear(event.target.value)}>
                <option value="">{uiLabel("Todos los años")}</option>
                {[...new Set(selectedSources.flatMap(([,rows])=>rows.map(record=>record.recordYear || record.archiveClassificationCode?.slice(-4) || record.openDate.slice(0,4))))].filter(Boolean).sort().reverse().map(value=><option key={value}>{value}</option>)}
              </select></label>
              <span>{selectedIds.length}{" "}{uiLabel("expedientes seleccionados")}</span>
            </div>
            {settingsError && <p role="alert" className="field-error">{settingsError}</p>}
            <div className="eligible-list inventory-eligible-list">
              {visibleExpedientes.length > 0 ? (
                <div className="table-scroll">
                  <table className="data-table proposal-records">
                    <thead><tr>
                      <th>{uiLabel("Seleccionar")}</th><th>{uiLabel("Número de expediente")}</th><th>{uiLabel("Título o asunto")}</th>
                      <th>{uiLabel("Clave archivística")}</th><th>{uiLabel("Archivo de origen")}</th>
                      <th>{uiLabel("Área generadora")}</th><th>{uiLabel("Generado por")}</th>
                      <th>{uiLabel("Elaboración del inventario")}</th><th>{uiLabel("Cierre")}</th>
                      <th>{uiLabel("Vigencia total")}</th><th>{uiLabel("Fin de vigencia en Concentración")}</th>
                    </tr></thead>
                    <tbody>{visibleExpedientes.map(record => {
                      const checked = selectedIds.includes(record.id);
                      const atLimit = !checked && selectedIds.length >= 1000;
                      const toggle = () => setSelectedIds(current => current.includes(record.id)
                        ? current.filter(id => id !== record.id)
                        : current.length < 1000 ? [...current, record.id] : current);
                      return <tr key={record.id} className={atLimit ? undefined : "expedient-pick-row"}
                        data-selected={checked}
                        onClick={event => {
                          if (!atLimit && event.target instanceof Element && !event.target.closest("input")) toggle();
                        }}>
                        <td><input type="checkbox" aria-label={`${uiLabel("Transferir expediente")} ${record.recordNumber}`}
                          style={{ appearance: "auto", width: 18, height: 18, accentColor: "#245348" }}
                          checked={checked} disabled={atLimit} onChange={toggle} /></td>
                        <td><strong>{record.recordNumber}</strong></td>
                        <td>{record.title}</td>
                        <td><span className="cadido-code">{record.archiveClassificationCode || record.cadidoCode}</span></td>
                        <td>{record.cadidoSeriesName || record.cadidoCode}</td>
                        <td>{record.areaName || areaName(record.areaId)}</td>
                        <td>{record.createdByName || "—"}</td>
                        <td>{formatCivilDate(record.inventoryDate, "—")}</td>
                        <td>{formatCivilDate(record.closeDate, "—")}</td>
                        <td>{record.totalValidity || "—"}</td>
                        <td>{formatCivilDate(record.concentrationDueDate, "—")}</td>
                      </tr>;
                    })}</tbody>
                  </table>
                </div>
              ) : (
                <div className="empty-state compact-empty">
                  <Files size={27} />
                  <strong>{uiLabel("No hay expedientes elegibles")}</strong>
                  <p>{uiLabel("Los expedientes incluidos en solicitudes activas no pueden seleccionarse nuevamente.")}</p>
                </div>
              )}
            </div>

          </div>
        )}
        {step === 2 && (
          <div className="transfer-step transfer-step--wide">
            <div className="step-heading">
              <span>
                <Files size={21} />
              </span>
              <div>
                <h3>{uiLabel("Vista previa del inventario")}</h3>
                <p>{uiLabel("Inventario de transferencia primaria generado con los datos archivísticos registrados.")}</p>
              </div>
            </div>
            <dl className="mb-4 grid gap-3 rounded-lg border border-[#b4c4ba] bg-[#e5eae2] px-4 py-3 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-[#435951]">{uiLabel("Solicitante")}</dt><dd className="font-semibold">{fullName(currentUser)}</dd></div>
              <div><dt className="text-xs text-[#435951]">{uiLabel("Área solicitante")}</dt><dd className="font-semibold">{areaName(currentUser.areaId)}</dd></div>
              <div><dt className="text-xs text-[#435951]">{uiLabel("Selección")}</dt><dd className="font-semibold">{new Set(selectedRecords.map(record => record.inventoryId)).size}{" "}{uiLabel("archivos ·")}{" "}{selectedRecords.length}{" "}{uiLabel("expedientes")}</dd></div>
            </dl>
            <InventoryTable records={selectedRecords} />
            <div className="inventory-note">
              <ShieldCheck size={17} />{uiLabel("Esta vista previa no modifica los expedientes ni su etapa archivística.")}</div>
          </div>
        )}
        <div className="record-wizard__footer transfer-step-actions">
          <Button className="button--ghost" onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <div>
            {step > 0 && (
              <Button
                className="button--secondary"
                onClick={() => goToStep(step - 1)}
              >
                <ChevronLeft size={17} />{uiLabel("Anterior")}</Button>
            )}
            {step < finalStep ? (
              <Button className="button--primary" disabled={step === 0 ? !selectedSources.length : !selectedRecords.length}
                onClick={() => goToStep(step + 1)}>
                {step === 0 ? uiLabel("Continuar") : uiLabel("Ver vista previa")} <ArrowRight size={17} />
              </Button>
            ) : (
              <Button className="button--primary" disabled={!selectedRecords.length} onClick={() => setConfirmOpen(true)}>
                <Send size={17} />{" "}{uiLabel("Enviar solicitud")}</Button>
            )}
          </div>
        </div>
      </section>
      {confirmOpen && (
        <ConfirmationModal
          count={selectedRecords.length}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => onSubmit(selectedRecords.map(record => record.id))}
        />
      )}
    </div>
  );
}

const hasStorageLocation = (record: ArchivalRecord) =>
  record.stage === "Archivo de concentración" && Boolean(record.shelf && record.level && record.physicalSection);

function TransferStorage({ records }: { records: ArchivalRecord[] }) {
  const uiLabel = useLocalizedLabels();
  const groups = new Map<string, ArchivalRecord[]>();
  const located = records.filter(hasStorageLocation);
  for (const record of located) {
    const key = JSON.stringify([record.archiveZone, record.room, record.shelf, record.level, record.physicalSection, record.position]);
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  return (
    <section className="surface transfer-storage">
      <div className="records-filter-head">
        <div className="transfer-storage__heading"><MapPin size={19} aria-hidden="true" /><h3>{uiLabel("Ubicación actual en Concentración")}</h3></div>
      </div>
      <div className="transfer-storage__groups">
        {!groups.size && <p>{uiLabel("No hay una ubicación disponible para los expedientes visibles.")}</p>}
        {[...groups.entries()].map(([key, group]) => {
          const record = group[0];
          const boxes = [...new Set(group.map(item => item.locationBox || item.boxNumber).filter(Boolean))];
          return (
            <article key={key} className="transfer-storage__group">
              <div className="transfer-storage__heading">
                <Files size={17} aria-hidden="true" />
                <h4>{uiLabel("Expedientes en esta ubicación")}</h4>
                <span className="transfer-storage__count">{group.length}</span>
              </div>
              <ul className="transfer-storage__records" aria-label={uiLabel("Expedientes en esta ubicación")}>
                {group.map(item => <li key={item.id}>
                  <strong>{item.title || "Sin asunto registrado"}</strong>
                  <dl>
                    <div><dt>{uiLabel("Número de expediente")}</dt><dd>{item.recordNumber || "Sin número"}</dd></div>
                    <div><dt>{uiLabel("Clave archivística")}</dt><dd>{item.archiveClassificationCode || "Sin clave"}</dd></div>
                    <div><dt>{uiLabel("Folios")}</dt><dd>{item.foliosCount || "Sin registro"}</dd></div>
                  </dl>
                </li>)}
              </ul>
              <div className="transfer-storage__address">
                <MapPin size={18} aria-hidden="true" />
                <div>
                  <p>{[record.archiveZone, record.room].filter(Boolean).join(" · ")}</p>
                  <p><strong>{uiLabel("Estante")}{" "}{record.shelf}{" "}{uiLabel("· Nivel")}{" "}{record.level}{" "}{uiLabel("· Sección")}{" "}{record.physicalSection}</strong></p>
                  {record.position && <p>{uiLabel("Posición")}{" "}{record.position}</p>}
                  {boxes.length > 0 && <p>{boxes.length === 1 ? uiLabel("Caja") : "Cajas"} {boxes.join(", ")}</p>}
                </div>
              </div>
              <LocationShelf level={record.level} section={record.physicalSection} />
              <details className="transfer-storage__details">
                <summary>{uiLabel("Ver caja y notas por expediente")}</summary>
                <ul>
                  {group.map(item => <li key={item.id}>
                    <strong>{item.title || item.recordNumber || uiLabel("Expediente")}</strong>
                    <span>{item.locationBox || item.boxNumber ? `Caja ${item.locationBox || item.boxNumber}` : "Sin caja registrada"}</span>
                    {item.locationNotes && <small>{item.locationNotes}</small>}
                  </li>)}
                </ul>
              </details>
            </article>
          );
        })}
        {located.length > 0 && located.length < records.length && <p>{uiLabel("Hay expedientes visibles sin ubicación completa.")}</p>}
      </div>
    </section>
  );
}

function RequestDetail({
  onDocumentsChange,
  onCancelRequest,
  onRequestCancellation,
  onAnswerCancellation,
  onAreaApprove,
  canReceive,
  currentUser,
  onAccept,
  onBack,
  onHistory,
  onReceive,
  onReturn,
  permissions,
  records,
  role,
  transfer,
  users,
}: {
  canReceive: boolean;
  currentUser: UserRecord;
  onAccept: () => void;
  onAreaApprove: () => void;
  onCancelRequest?: () => void;
  onRequestCancellation?: () => void;
  onAnswerCancellation?: () => void;
  onDocumentsChange: (transfer: DocumentaryTransfer) => void;
  onBack: () => void;
  onHistory: () => void;
  onReceive: () => void;
  onReturn: () => void;
  permissions: string[];
  records: ArchivalRecord[];
  role: Role;
  transfer: DocumentaryTransfer;
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [detailView, setDetailView] = useState<TransferDetailView>("overview");
  const task = transferTask(transfer, currentUser, role, permissions);
  const [openEvidence, setOpenEvidence] = useState<string>();
  const received = transfer.receptionStatus === "Recibida";
  const canSeeStorage = role === "Administrador / Coordinador" ||
    (role === "Encargado de área" && transfer.areaId === currentUser.areaId);
  const [expandedStep, setExpandedStep] = useState<number | null>(() => received ? trackingSteps.length - 1 : null);
  const [transferRecords, setTransferRecords] = useState<{ id: string; records: ArchivalRecord[] }>();
  const [transferRecordsError, setTransferRecordsError] = useState("");
  const isAdmin = role === "Administrador / Coordinador";
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    setTransferRecordsError("");
    transferApi.records(transfer.id).then(result => {
      if (active) setTransferRecords({ id: transfer.id, records: result.records });
    }).catch(error => {
      if (active) setTransferRecordsError(error instanceof Error ? error.message : "No se pudieron consultar los expedientes.");
    });
    return () => { active = false; };
  }, [isAdmin, transfer.id, transfer.receptionStatus]);
  const availableRecords = isAdmin && transferRecords?.id === transfer.id ? transferRecords.records : records;
  const linkedIds = new Set(transfer.recordIds);
  const included = availableRecords.filter(record => linkedIds.has(record.id)).map(record => ({
    ...record,
    archiveClassificationCode: transfer.archiveCodesByRecord?.[record.id] || record.archiveClassificationCode,
  }));
  const showStorage = received && canSeeStorage && included.some(record =>
    !record.recordDeletedAt && !record.inventoryDeletedAt && hasStorageLocation(record));
  const documents = visibleTransferDocuments(transfer, role);
  const canReview =
    role === "Administrador / Coordinador" &&
    transfer.status === "Pendiente de revisión administrativa" &&
    permissions.includes("review-transfers");
  const canAccept =
    role === "Administrador / Coordinador" &&
    transfer.status === "Pendiente de revisión administrativa" &&
    permissions.includes("accept-transfers");
  const canAreaReview =
    (role === "Administrador / Coordinador" || (role === "Encargado de área" &&
      transfer.areaId === currentUser.areaId && permissions.includes("approve-area-transfers"))) &&
    transfer.status === "Pendiente de visto bueno del área";
  return (
    <div className="transfer-detail-page">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel("Volver a la bandeja")}</button>
      <header className="surface transfer-request-hero">
        <div className="transfer-request-identity">
          <span className="transfer-panel-icon"><FolderArchive size={16} aria-hidden="true" /></span>
          <div className="min-w-0">
            <h2>{uiLabel("Transferencia primaria ·")}{" "}{areaName(transfer.areaId)}</h2>
            <p>{linkedIds.size}{" "}{uiLabel(linkedIds.size === 1 ? "expediente" : "expedientes")}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TransferStatusBadge status={transfer.status} />
          {transfer.status === "Aceptada" && <ReceptionBadge status={transfer.receptionStatus} />}
          <button type="button" className="button button--secondary" onClick={onHistory}>
            <History size={15} />{" "}{uiLabel("Historial")}</button>
        </div>
      </header>
      <section className="surface transfer-request-facts">
        <div className="transfer-panel-heading"><ListChecks size={15} aria-hidden="true" /><h3>{uiLabel("Datos de la solicitud")}</h3></div>
        <dl>
          {([
            ["Solicitante", requesterName(transfer, users), UserRound],
            ["Envío", formatDate(transfer.submittedAt), Send],
            ["Encargado", transfer.assignedAreaManagerName || "Sin encargado registrado", UserRound],
            ...(transfer.bypassedAreaReview || transfer.areaApproverId ? [[
              "Visto bueno", transfer.bypassedAreaReview ? (transfer.areaInactive ? "Revisión directa por Administración" : "Omitido por el rol de origen") : transfer.areaApproverName || userName(users, transfer.areaApproverId || ""), ShieldCheck,
            ] as const] : []),
            ...(transfer.status === "Aceptada" ? [
              ["Dictamen", [formatDate(transfer.acceptedAt), transfer.reviewerName || userName(users, transfer.reviewerId)].filter(Boolean).join(" · "), FilePenLine] as const,
              ["Recepción", <><ReceptionBadge status={transfer.receptionStatus} />{transfer.receptionDate && <> · {formatDate(transfer.receptionDate)}</>}{transfer.receptionResponsible && <> · {transfer.receptionResponsibleName || userName(users, transfer.receptionResponsible)}</>}</>, PackageCheck] as const,
            ] : []),
          ] as const).map(([label,value,Icon])=><div key={String(label)}>
            <dt><Icon size={13} aria-hidden="true" /> {uiLabel(label)}</dt><dd>{value}</dd>
          </div>)}
        </dl>
      </section>
      <nav className="mb-4 flex flex-wrap gap-2 rounded-xl border border-[#c8d4cc] bg-[#e9eee8] p-2" aria-label={uiLabel("Detalle de la transferencia")}>
        {([["overview", "Vista"], ["tracking", "Seguimiento"], ["documents", "Documentos de la transferencia"]] as const).map(([value, label]) => (
          <button type="button" key={value} aria-current={detailView === value ? "true" : undefined}
            className={`inline-flex items-center gap-2 rounded-md border px-3 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e5b4f] ${detailView === value ? "border-[#789b8a] bg-[#fbfaf6] text-[#002f2a] shadow-sm" : "border-transparent text-[#35584b] hover:bg-[#dce7df]"}`} onClick={() => setDetailView(value)}>
            {value === "overview" ? <Files size={16} aria-hidden="true" /> : value === "tracking" ? <ListChecks size={16} aria-hidden="true" /> : <FolderArchive size={16} aria-hidden="true" />}
            {uiLabel(label)}{value === "documents" && <span className="rounded-full bg-[#dce7df] px-1.5 text-xs text-[#244f41]">{documents.length+1}</span>}
          </button>
        ))}
      </nav>
      {transfer.status === "Con observaciones" && <section className="transfer-observation-banner" aria-label={uiLabel("Motivo de cierre")}>
        <span className="transfer-observation-banner__icon"><MessageSquareText size={19} aria-hidden="true" /></span>
        <div className="transfer-observation-banner__body">
          <h3>{uiLabel("Solicitud cerrada con observaciones")}</h3>
          {transfer.observation && <p className="transfer-observation-banner__message">{transfer.observation}</p>}
          <p className="transfer-observation-banner__next">{uiLabel("Atiende estas observaciones y registra una nueva transferencia.")}</p>
        </div>
      </section>}
      {transfer.cancellationReason && <section className="transfer-observation-banner">
        <span className="transfer-observation-banner__icon"><MessageSquareText size={19} aria-hidden="true" /></span>
        <div className="transfer-observation-banner__body">
          <h3>{transfer.pendingCancellation ? "Solicitud de cancelación en revisión" : "Solicitud de cancelación atendida"}</h3>
          <p className="transfer-observation-banner__message">{transfer.cancellationReason}</p>
          {transfer.cancellationResponse && <p className="transfer-observation-banner__message">{uiLabel("Respuesta de Administración:")}{" "}{transfer.cancellationResponse}</p>}
        </div>
        {onAnswerCancellation && <Button className="button--primary" onClick={onAnswerCancellation}>{uiLabel("Atender solicitud")}</Button>}
      </section>}
      {!transfer.cancellationReason && transfer.status === "Cancelada" && transfer.cancellationResponse &&
        <p className="transfer-observation-banner">{uiLabel("Motivo de cancelación:")}{" "}{transfer.cancellationResponse}</p>}
      {detailView === "overview" && (
        <>
          <section className="surface request-inventory">
            <div className="section-heading flex-wrap gap-3">
              <div>
                <h2>{uiLabel("Expedientes de la solicitud")}</h2>
                <p>{linkedIds.size}{" "}{uiLabel("expedientes en el inventario de transferencia")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {transfer.status !== "Cancelada" && <a className="button button--secondary" href={transferApi.documentUrl(transfer.id)}>
                  <Download size={15} />{" "}{uiLabel("Descargar transferencia primaria (Excel)")}</a>}
              </div>
            </div>
            {isAdmin && transferRecordsError && <p className="field-error" role="alert">{uiLabel(transferRecordsError)}</p>}
            {isAdmin && !transferRecordsError && transferRecords?.id !== transfer.id && included.length !== linkedIds.size
              ? <p className="p-3" role="status">{uiLabel("Procesando…")}</p>
              : <InventoryTable records={included} />}
          </section>
          <div className="mt-4 grid gap-3">
            {canAccept && (
              <p className="text-sm">{uiLabel("El dictamen favorable autoriza el traslado. La etapa cambia al confirmar la recepción física.")}</p>
            )}
              {"kind" in task && task.kind==="OFICIO_TRANSFERENCIA" && !task.mine &&
                <p className="w-full rounded-lg border border-[#c8d4cc] bg-[#edf2ec] p-3 text-sm text-[#35584b]">{uiLabel("Oficio pendiente de adjuntar por")}{" "}{transfer.submitterRole==="Administrador / Coordinador"
                    ? requesterName(transfer,users) : transfer.assignedAreaManagerName || "el encargado del área"}.
                </p>}
            <div className="transfer-step-actions">
              {onCancelRequest && <Button className="button--danger-outline" onClick={onCancelRequest}>{uiLabel("Cancelar solicitud")}</Button>}
              {onRequestCancellation && <Button className="button--danger-outline" onClick={onRequestCancellation}>{uiLabel("Solicitar cancelación")}</Button>}
              {(canAreaReview || canReview) && (
                <Button className="button--danger-outline" onClick={onReturn}>
                  <RotateCcw size={16} />{" "}{uiLabel("Devolver con observaciones")}</Button>
              )}
              {canAreaReview && (
                <Button className="button--primary" onClick={onAreaApprove}>
                  <Check size={17} />{" "}{uiLabel("Dar visto bueno")}</Button>
              )}
              {canAccept && (
                <Button className="button--primary" onClick={onAccept}>
                  <Check size={17} />{" "}{uiLabel("Emitir dictamen")}</Button>
              )}
              {task.mine && "kind" in task && ["OFICIO_TRANSFERENCIA","ENTREGA_FIRMADA"].includes(task.kind) &&
                <Button className="button--primary" onClick={() => setOpenEvidence(openEvidence === task.kind ? undefined : task.kind)}>
                  <Upload size={16} aria-hidden="true" /> {uiLabel(task.label)}
                </Button>}
              {canReceive && task.mine && task.step === 4 && !("kind" in task) && (
                <Button className="button--primary" onClick={onReceive}>
                  <PackageCheck size={16} />{" "}{uiLabel("Registrar recepción")}</Button>
              )}
            </div>
            {task.mine && "kind" in task && openEvidence === task.kind &&
              <SignedEvidenceForm key={task.kind} transfer={transfer} office={task.kind==="OFICIO_TRANSFERENCIA"}
                onSaved={updated=>{setOpenEvidence(undefined);onDocumentsChange(updated);}} />}
          </div>
        </>
      )}
      {detailView === "documents" && <div className="transfer-document-stack">
        <section className="surface transfer-document-card">
          <span className="transfer-document-icon"><ListChecks size={20} aria-hidden="true" /></span>
          <div className="transfer-document-copy"><h3>{uiLabel("Relación de expedientes")}</h3>
            <p>{included.length}{" "}{uiLabel("expedientes en la transferencia")}</p>
          </div>
          {transfer.status !== "Cancelada" && <a className="button button--secondary" href={transferApi.documentUrl(transfer.id)}>
            <Download size={16}/>{" "}{uiLabel("Formato de transferencia primaria (Excel)")}</a>}
        </section>
        <section className="transfer-document-stack" aria-label={uiLabel("Evidencias de la transferencia")}>
          {documents.length ? <EvidenceLinks transfer={transfer} documents={documents}/>
            : <p className="surface transfer-document-empty">{uiLabel("Todavía no hay evidencias adjuntas.")}</p>}
        </section>
      </div>}
      {detailView === "tracking" && <>
      <div className={showStorage ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]" : "grid gap-4"}>
        <section className="surface min-w-0 overflow-hidden rounded-xl">
          <div className="records-filter-head"><h3>{uiLabel("Progreso de la transferencia")}</h3></div>
          <div className="grid min-w-0 gap-4 bg-[#e5eae2] p-4 sm:p-5">
            {task.step >= 0 && <ol className="m-0 list-none p-0">
              {trackingSteps.map(({ title, kinds }, index) => {
                const current = index === task.step;
                const done = index < task.step;
                const expanded = expandedStep === index;
                const evidence = documents.filter(doc => kinds.includes(doc.kind));
                return <li key={title} aria-current={current ? "step" : undefined}
                  className="relative min-h-10 pb-3 last:pb-0">
                  {index < trackingSteps.length - 1 && <span aria-hidden="true" className="absolute top-6 bottom-0 left-[11px] w-px bg-[#a9beb5]" />}
                  <button type="button" aria-expanded={expanded} onClick={() => setExpandedStep(expanded ? null : index)}
                    className="relative flex w-full cursor-pointer items-start gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2">
                    <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold ${current ? "border-[#1e5b4f] bg-[#1e5b4f] text-white" : done ? "border-[#a9beb5] bg-[#dfe9e4] text-[#002f2a]" : "border-[#a9beb5] bg-white text-[#435951]"}`}>
                      {done ? <Check size={14} /> : index + 1}
                    </span>
                    <span className="flex-1">
                      <strong>{uiLabel(title)}</strong>
                      <small className="block text-[#435951]">{index===1&&transfer.bypassedAreaReview ? "Omitido por rol" : current ? "En curso" : done ? "Completado" : uiLabel("Pendiente")}</small>
                    </span>
                    <ChevronDown size={16} aria-hidden="true" className={expanded ? "rotate-180" : ""} />
                  </button>
                  {expanded && <div className="ml-8 mt-2 rounded-lg border border-[#b4c4ba] bg-[#f8f7f2] p-3">
                    {index === 0 && transfer.status !== "Cancelada" ? <a className="text-button" href={transferApi.documentUrl(transfer.id)}><Download size={14}/>{" "}{uiLabel("Relación por serie (Excel)")}</a>
                    : index === 1 && transfer.bypassedAreaReview ? <p>{uiLabel("Visto bueno omitido por el rol de origen de la solicitud.")}</p>
                    : index === 1 && transfer.deadlineExtension ? <p>{transfer.deadlineExtension}</p>
                    : index === 2 && transfer.verdict ? <p className="whitespace-pre-wrap">{transfer.verdict}</p>
                    : evidence.length > 0 ? <ul className="grid gap-2">
                      {evidence.map(doc => <li key={doc.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                        <span>{documentNames[doc.kind] ?? doc.kind}{doc.date && <small className="block text-[#435951]">{formatDate(doc.date)}</small>}</span>
                        <a className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-semibold text-[#1e5b4f] hover:bg-[#dfebe3] focus-visible:outline-2" aria-label={`Descargar ${documentNames[doc.kind] ?? doc.kind}`} href={transferApi.documentUrl(transfer.id, doc.id)}><Download size={14} />{" "}{uiLabel("Descargar")}</a>
                        {doc.detail && <details className="basis-full text-xs"><summary className="cursor-pointer text-[#1e5b4f]">{uiLabel("Ver datos")}</summary><p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{doc.detail}</p></details>}
                      </li>)}
                    </ul> : <p className="text-sm">{uiLabel("Sin documentos registrados para esta etapa.")}</p>}
                  </div>}
                </li>;
              })}
            </ol>}
          {!received && <div className="rounded-lg border border-[#b4c4ba] bg-[#f8f7f2] p-4">
            <p className="text-sm font-semibold text-[#1e5b4f]">{task.mine ? uiLabel("Te toca a ti") : task.owner ? uiLabel("Siguiente acción") : "Solicitud cerrada"}</p>
            <h3 className="mt-1 text-lg font-semibold">{uiLabel(task.label)}</h3>
            {task.owner && <p className="mt-1 text-sm">{task.owner}</p>}

          </div>}
          </div>
        </section>
        {showStorage && <TransferStorage records={included.filter(record => !record.recordDeletedAt && !record.inventoryDeletedAt)} />}
      </div>
      {onRequestCancellation && <div className="mt-4 transfer-step-actions">
        <Button className="button--danger-outline" onClick={onRequestCancellation}>{uiLabel("Solicitar cancelación")}</Button>
      </div>}
      </>}
    </div>
  );
}

function ReturnModal({
  onCancel,
  onConfirm,
}: {
  onCancel: () => void;
  onConfirm: (observation: string) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [observation, setObservation] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="modal-backdrop">
      <div className="modal decision-modal">
        <div className="modal__header">
          <div>
            <span>{uiLabel("Decisión administrativa")}</span>
            <h2>{uiLabel("Devolver con observaciones")}</h2>
          </div>
          <button className="icon-action" onClick={onCancel}>
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">
          <p className="modal__intro">{uiLabel("La observación será visible para el área solicitante y deberá atenderse antes del reenvío.")}</p>
          <label className={`form-field ${error ? "has-error" : ""}`}>
            <span>{uiLabel("Observaciones de la revisión")}<b>*</b>
            </span>
            <textarea
              onChange={(event) => {
                setObservation(event.target.value);
                setError("");
              }}
              placeholder={uiLabel("Describe con claridad los ajustes requeridos...")}
              rows={5}
              value={observation}
            />
            {error && <small className="field-error">{uiLabel(error)}</small>}
          </label>
        </div>
        <div className="modal__footer">
          <Button className="button--secondary" onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <Button
            className="button--danger"
            onClick={() => {
              if (!observation.trim()) {
                setError("Registra una observación antes de devolver la solicitud.");
                return;
              }
              onConfirm(observation.trim());
            }}
          >
            <RotateCcw size={16} />{uiLabel("Confirmar devolución")}</Button>
        </div>
      </div>
    </div>
  );
}

const documentNames: Record<string,string> = {
  SOLICITUD:"Atenta Nota de solicitud", ACUSE_SOLICITUD:"Acuse de solicitud",
  AUTORIZACION:"Autorización del área", SOLICITUD_AMPLIACION:"Ampliación de plazo (si el área no responde)",
  DICTAMEN_FAVORABLE:"Dictamen favorable", DICTAMEN_DESFAVORABLE:"Dictamen desfavorable",
  RECEPCION:"Constancia interna de recepción", DIFERENCIAS:"Registro de diferencias en recepción",
  CANCELACION:"Constancia de cancelación",
  CORRECCION_FORMATO:"Registro de corrección y reenvío a Concentración",
  OBSERVACION_AREA:"Observación del área", NOTA_TRASLADO:"Atenta Nota al Enlace Administrativo",
  ACUSE_TRASLADO:"Acuse de traslado", ENTREGA:"Registro interno de entrega con representante del área",
  FORMATO_FIRMADO:"Formato de transferencia con firmas autógrafas",
};

function visibleTransferDocuments(transfer: DocumentaryTransfer, role: Role) {
  return (transfer.documents ?? []).filter(doc=>["OFICIO_TRANSFERENCIA","ENTREGA_FIRMADA"].includes(doc.kind) ||
    role!=="Personal de área" && ["ENTREGA","FORMATO_FIRMADO"].includes(doc.kind));
}

function EvidenceLinks({transfer,documents}: {transfer:DocumentaryTransfer;documents:NonNullable<DocumentaryTransfer["documents"]>}) {
  const uiLabel = useLocalizedLabels();
  return <ul className="transfer-document-stack transfer-document-list">
    {documents.map(doc=><li key={doc.id} className="surface transfer-document-card">
      <span className="transfer-document-icon"><FilePenLine size={20} aria-hidden="true" /></span>
      <div className="transfer-document-copy">
        <strong>{doc.kind==="OFICIO_TRANSFERENCIA"?"Oficio del área":doc.kind==="ENTREGA_FIRMADA"?"Entrega firmada por Administración":documentNames[doc.kind]}</strong>
        <dl className="transfer-document-meta">
          {doc.number&&<div><dt>{doc.kind==="OFICIO_TRANSFERENCIA"?"Número de oficio":"Folio de entrega"}</dt><dd>{doc.number}</dd></div>}
          {doc.officeDate&&<div><dt>{uiLabel("Fecha de oficio")}</dt><dd>{formatDate(doc.officeDate)}</dd></div>}
          {(doc.kind==="ENTREGA_FIRMADA"||doc.kind==="FORMATO_FIRMADO")&&doc.date&&
            <div><dt>{uiLabel("Fecha de registro de la entrega")}</dt><dd><time dateTime={doc.date}>{formatDate(doc.date)}</time></dd></div>}
          {doc.fileName&&<div><dt>{uiLabel("Archivo")}</dt><dd>{doc.fileName}</dd></div>}
        </dl>
        {doc.detail && <p className="transfer-document-note">{doc.detail}</p>}
      </div>
      <a className="button button--secondary" href={transferApi.documentUrl(transfer.id,doc.id)}><Download size={16}/>{" "}{uiLabel("Descargar")}</a>
    </li>)}
  </ul>;
}

function SignedEvidenceForm({transfer,office,onSaved}: {
  transfer:DocumentaryTransfer;office:boolean;onSaved:(value:DocumentaryTransfer)=>void;
}) {
  const uiLabel = useLocalizedLabels();
  const [number,setNumber]=useState("");
  const [date,setDate]=useState(todayInTepic);
  const [detail,setDetail]=useState("");
  const [files,setFiles]=useState<File[]>([]);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const title=office?"Datos del oficio de transferencia primaria":"Registrar entrega firmada";
  return <section className="surface w-full rounded-lg p-4" data-tour-context={title}>
    <h3 className="font-semibold">{title}</h3>
    {office ? <p className="my-2 text-sm">{uiLabel("Adjunta el formato completo por serie con los datos de cierre, los nombres de quienes elaboraron, revisaron y validaron, y las firmas y sellos del área.")}</p>
      : <><p className="my-2 text-sm">{uiLabel("Descarga la evidencia del área, fírmala y séllala. Adjunta los formatos para completar el registro de entrega. La fecha se asigna automáticamente al guardar.")}</p>
        <EvidenceLinks transfer={transfer} documents={(transfer.documents??[]).filter(doc=>doc.kind==="OFICIO_TRANSFERENCIA")} /></>}
    <form className="mt-3 grid gap-3" onSubmit={async event=>{
      event.preventDefault();
      if(saving||!files.length)return;
      setSaving(true);setError("");
      try{
        const payload=[];
        for(const file of files){
          const data=await new Promise<string>((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(String(reader.result).split(",")[1]);
            reader.onerror=()=>reject(new Error("No se pudo leer "+file.name));
            reader.readAsDataURL(file);
          });
          payload.push({name:file.name,data});
        }
        onSaved(await transferApi.uploadSignedEvidence(transfer.id,office?"OFICIO_TRANSFERENCIA":"ENTREGA_FIRMADA",number.trim(),date,detail.trim(),payload));
      }catch(cause){setError(cause instanceof Error?cause.message:"No se pudo subir la evidencia.");}
      finally{setSaving(false);}
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="form-field"><span>{office?"Número de oficio":"Folio de entrega"} *</span>
          <input required maxLength={120} value={number} onChange={event=>setNumber(event.target.value)} />
        </label>
        {office&&<label className="form-field"><span>{uiLabel("Fecha de oficio *")}</span>
          <input required type="date" max={todayInTepic()} value={date} onChange={event=>setDate(event.target.value)} />
        </label>}
      </div>
      <label className="form-field"><span>{office?"Datos del oficio *":"Observaciones de entrega"}</span>
        <textarea required={office} maxLength={1000} rows={3} value={detail} onChange={event=>setDetail(event.target.value)} />
      </label>
      <label className="transfer-signed-picker">
        <Upload size={21} aria-hidden="true"/><span><strong>{uiLabel("Adjuntar evidencia firmada y sellada")}</strong><small>{uiLabel("PDF o Excel (.xlsx) · Hasta 20 archivos y 100 MB en total")}</small></span>
        <input className="sr-only" type="file" multiple accept=".pdf,.xlsx" onChange={event=>{
          const selected=Array.from(event.target.files??[]);
          const invalid=selected.length>20||selected.some(file=>!/\.(pdf|xlsx)$/i.test(file.name)||!file.size)||
            selected.reduce((sum,file)=>sum+file.size,0)>100*1024*1024;
          setFiles(invalid?[]:selected);
          setError(invalid?"Selecciona hasta 20 archivos PDF o XLSX con un máximo total de 100 MB.":"");
          if(invalid)event.target.value="";
        }}/>
      </label>
      {!!files.length&&<ul className="grid gap-1 text-sm">{files.map((file,i)=><li className="break-all" key={i}>{file.name}</li>)}</ul>}
      {error&&<p className="field-error" role="alert">{uiLabel(error)}</p>}
      <div className="flex justify-end"><Button type="submit" className="button--primary" disabled={saving||!files.length}>
        {saving?"Subiendo evidencia…":office?"Guardar oficio y evidencia":"Registrar entrega firmada"}
      </Button></div>
    </form>
  </section>;
}

function TransferReasonModal({mode,onClose,onSave}: {
  mode:"cancel"|"request"|"answer"|"extension";onClose:()=>void;
  onSave:(reason:string,days:number,cancel:boolean)=>Promise<void>;
}) {
  const uiLabel = useLocalizedLabels();
  const [reason,setReason]=useState("");
  const [days,setDays]=useState(7);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const title={cancel:"Cancelar solicitud",request:"Solicitar cancelación",answer:"Atender solicitud de cancelación",extension:"Ampliación de plazo para el visto bueno"}[mode];
  const submit=async(cancel=false)=>{
    if(saving)return;
    if(reason.trim().length<5 || (mode==="extension"&&(!Number.isInteger(days)||days<1||days>365))){
      setError("Indica el fundamento y, si corresponde, entre 1 y 365 días naturales.");return;
    }
    setSaving(true);setError("");
    try{await onSave(reason.trim(),days,cancel);}
    catch(error){setError(error instanceof Error?error.message:"No se pudo completar la operación.");}
    finally{setSaving(false);}
  };
  return <div className="modal-backdrop">
    <form className="modal decision-modal" role="dialog" aria-modal="true" aria-labelledby="transfer-reason-title"
      onSubmit={event=>{event.preventDefault();void submit(mode==="cancel");}}>
      <div className="modal__header"><h2 id="transfer-reason-title">{uiLabel(title)}</h2></div>
      <div className="modal__body">
        {mode==="extension" && <p>{uiLabel("Han transcurrido siete días naturales. Explica la demora e indica la ampliación antes de otorgar el visto bueno.")}</p>}
        <label className="form-field"><span>{mode==="answer"?"Comentario de Administración":"Fundamento o motivo"}</span>
          <textarea autoFocus rows={4} maxLength={mode==="extension"?1500:2000} value={reason} onChange={event=>setReason(event.target.value)}/>
        </label>
        {mode==="extension"&&<label className="form-field"><span>{uiLabel("Días naturales de ampliación")}</span>
          <input type="number" min={1} max={365} value={days} onChange={event=>setDays(Number(event.target.value))}/>
        </label>}
        {error && <p className="field-error" role="alert">{uiLabel(error)}</p>}
      </div>
      <div className="modal__footer">
        <Button className="button--secondary" disabled={saving} onClick={onClose}>{uiLabel("Volver")}</Button>
        {mode==="answer" && <Button className="button--danger-outline" disabled={saving} onClick={()=>void submit(true)}>{uiLabel("Cancelar solicitud")}</Button>}
        <Button className={mode==="cancel"?"button--danger":"button--primary"} type="submit" disabled={saving}>
          {mode==="answer"?"Enviar comentario":mode==="request"?"Notificar a Administración":mode==="extension"?"Registrar ampliación y visto bueno":"Confirmar cancelación"}
        </Button>
      </div>
    </form>
  </div>;
}

function AcceptModal({
  count,
  onCancel,
  onConfirm,
}: {
  count: number;
  onCancel: () => void;
  onConfirm: (detail: string) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [detail, setDetail] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="modal-backdrop">
      <div className="modal decision-modal decision-modal--accept">
        <div className="transfer-confirm-modal__icon">
          <CheckCircle2 size={24} />
        </div>
        <h2>{uiLabel("Emitir dictamen favorable")}</h2>
        <p>{uiLabel("Se autorizará preparar el traslado de")}{" "}{count}{" "}{uiLabel("expediente")}{count === 1 ? "" : "s"}.
        </p>
        <div className="accept-warning">
          <AlertCircle size={17} />{uiLabel("La recepción física se registrará posteriormente.")}</div>
        <div className="modal__body" style={{ boxSizing: "border-box", width: "100%", padding: "12px 24px 20px" }}>
          <label className="form-field transfer-dictamen-field" style={{ width: "auto", margin: 0 }}>
            <span>{uiLabel("Fundamento del dictamen")}{" "}<b>*</b></span>
            <textarea rows={4} value={detail} onChange={e => {setDetail(e.target.value); setError("");}} maxLength={2000}
              placeholder={uiLabel("Explica por qué procede la transferencia.")} aria-invalid={Boolean(error)} />
            {error && <small className="field-error" role="alert">{uiLabel(error)}</small>}
          </label>
        </div>
        <div className="modal__footer">
          <Button className="button--secondary" onClick={onCancel}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" onClick={() => { if (detail.trim().length >= 5) onConfirm(detail.trim()); else setError("Captura un fundamento de al menos 5 caracteres."); }}>
            <Check size={17} />{uiLabel("Confirmar dictamen")}</Button>
        </div>
      </div>
    </div>
  );
}

function ReceptionForm({
  currentUser,
  onBack,
  onSave,
  transfer,
  records,
}: {
  currentUser: UserRecord;
  onBack: () => void;
  onSave: (status: ReceptionStatus, date: string, notes: string, location: ReceptionLocation | null, ids: string[]) => Promise<void>;
  transfer: DocumentaryTransfer;
  records: ArchivalRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const [status, setStatus] = useState<ReceptionStatus>(
    transfer.receptionStatus === "Pendiente" ? "Recibida" : transfer.receptionStatus,
  );
  const [date, setDate] = useState(transfer.receptionDate || todayIso());
  const missingEvidence = !transfer.deliveryComplete;
  const [selection,setSelection]=useState<string[]>([]);
  const [section,setSection]=useState("");
  const [series,setSeries]=useState("");
  const done=new Set(transfer.receivedRecordIds??[]);
  const pending=records.filter(record=>!done.has(record.id));
  const ids=selection.filter(id=>!done.has(id));
  const visible=pending.filter(record=>(!section||record.cadidoSectionId===section)&&(!series||record.cadidoCode===series));
  const [batchMessage,setBatchMessage]=useState("");
  const [saving, setSaving] = useState(false);
  const [notes, setNotes] = useState(transfer.receptionNotes);
  const [error, setError] = useState("");
  const [sourceBoxes,setSourceBoxes]=useState<ReceptionSourceBox[]>([]);
  const [boxesLoading,setBoxesLoading]=useState(true);
  const [boxesError,setBoxesError]=useState("");
  const [location,setLocation]=useState<ReceptionLocation>(()=>({
    archiveZone:"Archivo de concentración",
    room:"Sótano",shelf:"",level:"",physicalSection:"",
    position:"",locationBox:"",locationNotes:"",
  }));
  useEffect(()=>{
    let active=true;
    setBoxesLoading(true);
    transferApi.receptionBoxes(transfer.id)
      .then(boxes=>{
        if(!active)return;
        setSourceBoxes(boxes);
        setBoxesError("");

      })
      .catch(err=>{
        if(active){
          setBoxesError(err instanceof Error?err.message:"No se pudieron consultar las cajas originales.");
          setSourceBoxes([]);
        }
      })
      .finally(()=>{if(active)setBoxesLoading(false);});
    return ()=>{active=false;};
  },[transfer.id]);
  const selectedBoxes = sourceBoxes.filter(box=>ids.includes(box.recordId));
  const existingBoxes=[...new Set(selectedBoxes.map(item=>item.boxNumber.trim()).filter(Boolean))];
  const missingBoxCount=selectedBoxes.filter(item=>!item.boxNumber.trim()).length;
  const allBoxesLocked=existingBoxes.length>0&&missingBoxCount===0;
  const uniformBox=allBoxesLocked&&existingBoxes.length===1;
  const boxNeedsManual=missingBoxCount>0;
  const physicalRooms=usePhysicalRooms();
  const currentShelf=physicalRooms.rooms.find(room=>roomId(room)===roomId(location))?.shelves[location.shelf];
  const updateLocation=(key:keyof ReceptionLocation,value:string)=>{
    setLocation(current=>({...current,[key]:value}));
    setError("");
  };
  return (
    <div className="reception-page">
      <div className="record-form-top">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={17} />{uiLabel("Volver a la solicitud")}</button>
          <h2 ref={heading} tabIndex={-1}>{uiLabel("Recepción física")}</h2>
          <p>{areaName(transfer.areaId)}{" "}{uiLabel("· Seguimiento posterior a la aceptación administrativa.")}</p>
        </div>
        <span className="record-mode">
          <Truck size={16} />{uiLabel("Seguimiento físico")}</span>
      </div>
      <form
        className="surface reception-form"
        onSubmit={async (event: FormEvent) => {
          event.preventDefault();
          if (saving) return;
          setError("");
          if(!ids.length){setError("Selecciona al menos un expediente pendiente.");return;}
          if (status === "Diferencias pendientes" && notes.trim().length < 5) {
            setError("Describe las diferencias encontradas con al menos 5 caracteres.");
            return;
          }
          if(status==="Recibida" && missingEvidence){
            setError("Completa la evidencia pendiente indicada al inicio del formulario.");
            return;
          }
          if(status==="Recibida" && (boxesLoading || boxesError)){
            setError(boxesError||"Consulta las cajas antes de registrar la recepción.");
            return;
          }
          if(status==="Recibida" && (
            !location.archiveZone.trim() || !location.room.trim() ||
            !location.shelf || !location.level || !location.physicalSection
          )){
            setError("Completa zona, sala, estante, nivel y sección física. Esta ubicación se asignará al grupo seleccionado.");
            return;
          }
          setSaving(true);
          try {
            await onSave(status,date,notes.trim(),status==="Recibida"?location:null,ids);
            if(status==="Recibida"){setSelection([]);setNotes("");}
            setBatchMessage(status==="Recibida"?"Grupo recibido y ubicado.":"Diferencias registradas. Los expedientes siguen pendientes.");
          }
          catch(error) { setError(error instanceof Error ? error.message : "No se pudo registrar la recepción."); }
          finally { setSaving(false); }
        }}
      >
        <div className="step-heading">
          <span>
            <PackageCheck size={21} />
          </span>
          <div>
            <h3>{uiLabel("Registrar resultado de recepción")}</h3>
            <p>{uiLabel("La recepción cotejada y acreditada incorpora los expedientes a Concentración.")}</p>

          </div>
        </div>
        {status === "Recibida" && missingEvidence && (
          <div className="transfer-evidence" role="status">
            <strong>{uiLabel("Evidencia pendiente")}</strong>
            <p>{uiLabel("Registra la entrega firmada y sellada por Administración desde Vista.")}</p>
            <Button className="button--secondary" onClick={onBack}>{uiLabel("Volver a Vista")}</Button>
          </div>
        )}
        <section className="reception-panel reception-panel--records" data-tour-context="Seleccionar grupo para recepción">
          <div className="reception-record-heading">
            <div className="transfer-panel-heading"><FolderArchive size={19} aria-hidden="true" /><h3>{uiLabel("Expedientes pendientes de ubicar")}</h3></div>
            <div className="reception-record-totals" role="status">
              <span><FileClock size={15} aria-hidden="true" /> {pending.length}{" "}{uiLabel("pendientes")}</span>
              <span><CheckCircle2 size={15} aria-hidden="true" /> {done.size}{" "}{uiLabel("registrados")}</span>
              <span><ListChecks size={15} aria-hidden="true" /> {ids.length}{" "}{uiLabel("seleccionados")}</span>
            </div>
          </div>
          {batchMessage && <p role="status">{batchMessage}</p>}
          <div className="reception-record-filters">
            <ClassificationFilters items={pending.map(record=>({section:record.cadidoSectionId,sectionName:record.cadidoSectionName||record.cadidoSectionId,series:record.cadidoCode,seriesName:record.cadidoSeriesName||record.cadidoCode}))}
              section={section} series={series} onSection={value=>{setSection(value);setSeries("");}} onSeries={setSeries} />
            <Button className="button--secondary" disabled={!visible.length}
              onClick={()=>setSelection(current=>[...new Set([...current,...visible.map(record=>record.id)])] )}><ListChecks size={15} aria-hidden="true" />{" "}{uiLabel("Seleccionar filtrados")}</Button>
            <Button className="button--secondary" onClick={()=>setSelection([])}><X size={15} aria-hidden="true" />{" "}{uiLabel("Limpiar selección")}</Button>
          </div>
          {!visible.length && <p className="reception-record-empty">{pending.length ? "No hay expedientes con estos filtros." : "No quedan expedientes por ubicar."}</p>}
          <ul className="reception-record-list">
            {visible.map(record=><li key={record.id}><label>
              <input type="checkbox" checked={ids.includes(record.id)} onChange={event=>setSelection(current=>
                event.target.checked?[...current,record.id]:current.filter(id=>id!==record.id))}/>
              <span><strong>{record.title}</strong><small>{record.recordNumber} · {record.cadidoSeriesName||record.cadidoCode}</small></span>
            </label></li>)}
          </ul>
          {!!done.size&&<details className="reception-registered" open><summary>{uiLabel("Ver expedientes ya registrados (")}{done.size})</summary>
            <ul className="reception-record-list">{records.filter(record=>done.has(record.id)).map(record=><li key={record.id}>
              <label><input type="checkbox" checked disabled/><span><strong>{record.title}</strong>
                <small>{[record.room,record.shelf&&`Estante ${record.shelf}`,record.level&&`Nivel ${record.level}`,record.physicalSection&&`Sección ${record.physicalSection}`].filter(Boolean).join(" · ")||"Ubicación registrada"}</small></span></label>
            </li>)}</ul>
          </details>}
        </section>
        <section className="reception-panel" aria-label={uiLabel("Resultado de la recepción")}>
        <div className="reception-options">
          {(["Recibida", "Diferencias pendientes"] as ReceptionStatus[]).map((item) => (
            <label className={status === item ? "is-selected" : ""} key={item}>
              <input checked={status === item} onChange={() => {setStatus(item); setError("");}} name="reception-status" type="radio" />
              <span>
                {item === "Recibida" ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
              </span>
              <div>
                <strong>
                  {item === "Recibida" ? "Recepción correcta" : "Diferencias pendientes"}
                </strong>
                <small>
                  {item === "Recibida"
                    ? "Los expedientes físicos coinciden con el inventario."
                    : "Existen diferencias que requieren seguimiento."}
                </small>
              </div>
            </label>
          ))}
        </div>
        <div className="record-form-grid reception-fields">
          <label className="form-field">
            <span>{uiLabel("Fecha de recepción")}<b>*</b>
            </span>
            <input
              onChange={(event) => setDate(event.target.value)}
              required
              type="date"
              value={date}
            />
          </label>
          <label className="form-field">
            <span>{uiLabel("Responsable")}</span>
            <input disabled value={fullName(currentUser)} />
          </label>
          <label className="form-field record-field--wide">
            <span>
              {status === "Diferencias pendientes" ? <>{uiLabel("Describe las diferencias")}{" "}<b>*</b></> : "Observaciones generales (opcional)"}
            </span>
            <textarea
              onChange={(event) => {
                setNotes(event.target.value);
                setError("");
              }}
              placeholder={status === "Diferencias pendientes" ? "Indica qué faltó o no coincidió." : "Agrega una nota si hace falta."}
              maxLength={2000}
              rows={4}
              value={notes}
            />
          </label>
        </div>
        </section>
        {status==="Recibida" && <section className="surface reception-panel transfer-reception-location">
          <div className="step-heading"><span><FolderArchive size={21}/></span><div>
            <h3>{uiLabel("Ubicación física del inventario recibido")}</h3>
            <p>{uiLabel("Selecciona el destino físico de los expedientes del grupo.")}</p>
          </div></div>
          <div className="reception-location-layout">
            <div className="record-form-grid reception-location-fields">
            <PhysicalLocationFields rooms={physicalRooms.rooms} value={location}
              disabled={physicalRooms.loading||Boolean(physicalRooms.error)}
              onChange={address=>{setLocation(current=>({...current,...address}));setError("");}}/>
            {physicalRooms.error&&<p className="field-error" role="alert">{physicalRooms.error}</p>}
            <label className="form-field"><span>{allBoxesLocked?"Caja(s) original(es)":"Caja o referencia"}</span>
              <input
                maxLength={60}
                value={uniformBox?existingBoxes[0]:allBoxesLocked?"Cajas individuales conservadas":location.locationBox}
                disabled={boxesLoading||allBoxesLocked}
                placeholder={boxesLoading?"Consultando cajas...":boxNeedsManual?"Solo para expedientes sin caja":"Sin caja en Trámite"}
                onChange={e=>updateLocation("locationBox",e.target.value)}
                className={allBoxesLocked?"reception-box-locked":""}
              />
              {uniformBox&&<small className="reception-box-note">{uiLabel("Caja heredada de Archivo de trámite. No se puede modificar.")}</small>}
              {existingBoxes.length>1&&<small className="reception-box-note">{uiLabel("Se conservarán las cajas originales:")}{" "}{existingBoxes.join(", ")}.</small>}
              {existingBoxes.length===1&&!uniformBox&&<small className="reception-box-note">{uiLabel("Caja existente:")}{" "}{existingBoxes[0]}{uiLabel(". No se reemplazará.")}</small>}
              {boxNeedsManual&&existingBoxes.length>0&&<small className="reception-box-note">{uiLabel("Este campo solo completará")}{" "}{missingBoxCount}{" "}{uiLabel("expediente(s) sin caja.")}</small>}
              {boxesError&&<small className="field-error" role="alert">{boxesError}</small>}
            </label>
            <label className="form-field"><span>{uiLabel("Posición")}</span>
              <input maxLength={45} value={location.position} onChange={e=>updateLocation("position",e.target.value.toUpperCase())}/>
            </label>
            <label className="form-field record-field--wide"><span>{uiLabel("Observaciones de ubicación")}</span>
              <textarea rows={2} value={location.locationNotes} onChange={e=>updateLocation("locationNotes",e.target.value)}/>
            </label>
            </div>
            {currentShelf&&<LocationShelf level={location.level} section={location.physicalSection} levels={currentShelf}/>}
          </div>
          <p className="catalog-note">{uiLabel("El estante, nivel y sección se aplicarán al grupo seleccionado. Las cajas registradas en Trámite se conservarán por expediente.")}</p>
        </section>}
        {error && <div role="alert" className="validation-summary">{error}</div>}
        <div className="reception-rule">
          <ShieldCheck size={17} />{uiLabel("La recepción física incluirá la ubicación registrada.")}</div>
        <div className="concentration-location-form__footer transfer-step-actions">
          <Button className="button--secondary" onClick={onBack}>{uiLabel("Cancelar")}</Button>
          <Button className="button--primary" type="submit" disabled={saving || !ids.length || (status==="Recibida" && (missingEvidence || boxesLoading || Boolean(boxesError) || !hasPhysicalAddress(physicalRooms.rooms,location)))}>
            <Check size={17} />
            {saving ? "Guardando…" : "Guardar recepción"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function TransferHistory({
  onBack,
  transfer,
  users,
}: {
  onBack: () => void;
  transfer: DocumentaryTransfer;
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [audit,setAudit]=useState<Awaited<ReturnType<typeof transferApi.historyRecords>>>();
  const [failed,setFailed]=useState(false);
  const revision=useLiveRevision("transfers");
  useEffect(()=>{
    let current=true;
    transferApi.historyRecords(transfer.id).then(result=>{
      if(current){setAudit(result);setFailed(false);}
    }).catch(()=>{if(current)setFailed(true);});
    return ()=>{current=false;};
  },[transfer.id,revision]);
  const unknown="Sin registro histórico";
  const records=audit?.records??[];
  const oldest=records.map(record=>record.inventoryDate).filter(Boolean).sort()[0];
  const byId=new Map(records.map(record=>[record.id,record]));
  const labels:Record<string,string>={
    VISTO_BUENO_OMITIDO:"Visto bueno omitido por rol", SOLICITUD_AMPLIACION:"Ampliación de plazo",
    DICTAMEN_FAVORABLE:"Dictamen favorable", DICTAMEN_DESFAVORABLE:"Dictamen desfavorable",
    PETICION_CANCELACION:"Solicitud de cancelación", RESPUESTA_CANCELACION:"Respuesta a la cancelación",
    CANCELACION:"Resolución de cierre", OFICIO_TRANSFERENCIA:"Oficio de transferencia primaria",
    ENTREGA_FIRMADA:"Entrega firmada por Administración", RECEPCION:"Constancia de recepción", DIFERENCIAS:"Diferencias en recepción",
    CREAR:"Creación del inventario", ACTUALIZAR:"Actualización del inventario",
  };
  const events=[
    ...transfer.history.map(event=>({id:event.id,type:event.type,date:event.date,actor:event.actorName||userName(users,event.actor),detail:event.detail,fileId:undefined})),
    ...(audit?.documents??[]).map(doc=>({id:"D-"+doc.id,type:labels[doc.kind]||documentNames[doc.kind]||doc.kind,date:doc.date,actor:doc.actor,detail:doc.detail,fileId:doc.fileId})),
    ...(audit?.changes??[]).map(change=>({id:"A-"+change.id,type:labels[change.kind]||change.kind,date:change.date,actor:change.actor,detail:change.reference,fileId:undefined})),
    ...(audit?.batches??[]).filter(batch=>batch.recordIds.length).map(batch=>({
      id:"L-"+batch.id,type:batch.state==="Recibida"?"Expedientes recibidos en el lote":"Expedientes cotejados con diferencias",
      date:batch.date,actor:batch.actor,fileId:undefined,
      detail:batch.recordIds.map(id=>{const record=byId.get(id);return record?`${record.recordNumber} · ${record.title}`:"Expediente sin ficha disponible";}).join("\n"),
    })),
  ].sort((left,right)=>left.date.localeCompare(right.date));
  return (
    <div className="transfer-history">
      <div className="record-form-top transfer-history__header">
        <div>
          <button className="text-button" onClick={onBack}><ArrowLeft size={14} />{" "}{uiLabel("Volver a la solicitud")}</button>
          <h2>{uiLabel("Historial de la transferencia")}</h2>
          <p>{areaName(transfer.areaId)}</p>
        </div>
        <TransferStatusBadge status={transfer.status} />
      </div>
      {failed && <p className="transfer-history__status" role="alert">{uiLabel("No se pudo actualizar el historial de origen y evidencias.")}</p>}
      {!audit&&!failed&&<p className="transfer-history__status" role="status">{uiLabel("Consultando el historial…")}</p>}
      <section className="surface transfer-history__card">
        <div className="transfer-history__section-head"><FileClock size={15} aria-hidden="true" /><h3>{uiLabel("Fechas y responsables")}</h3></div>
        <dl className="transfer-history__facts">
          {[
            ["Inventario de Trámite más antiguo",oldest&&formatDate(oldest)],
            ["Creación de la transferencia",audit?.createdAt],
            ["Envío de la solicitud",[audit?.submittedAt,requesterName(transfer,users),transfer.submitterRole].filter(Boolean).join(" · ")],
            ["Visto bueno",transfer.bypassedAreaReview?(transfer.areaInactive?"Revisión directa por Administración":"Omitido por el rol de origen"):[audit?.approvedAt,transfer.areaApproverName].filter(Boolean).join(" · ")],
            ["Dictamen",[audit?.dictatedAt,transfer.reviewerName].filter(Boolean).join(" · ")],
            ["Recepción física",[transfer.receptionDate&&formatDate(transfer.receptionDate),transfer.receptionResponsibleName].filter(Boolean).join(" · ")],
          ].map(([label,value])=><div key={label} className="min-w-0 break-words"><dt className="font-semibold">{uiLabel(label ?? "")}</dt><dd>{value||unknown}</dd></div>)}
        </dl>
      </section>
      <section className="surface transfer-history__card">
        <div className="transfer-history__section-head">
          <FolderArchive size={15} aria-hidden="true" /><h3>{uiLabel("Origen de los expedientes")}</h3>
          {audit && <span className="transfer-history__count" aria-label={`${records.length} expedientes`}>{records.length}</span>}
        </div>
        {audit&&!records.length&&<p>{uiLabel("Sin expedientes de origen disponibles.")}</p>}
        {records.map(record=>{
          const details=[
            ["Clave archivística",record.archiveCode],
            ["Inventario de Trámite",[record.inventory,record.inventoryDate&&formatDate(record.inventoryDate)].filter(Boolean).join(" · ")],
            ["Elaboró el inventario",record.inventoryAuthor],
            ["Responsable del inventario",[record.inventoryResponsible,record.inventoryPosition].filter(Boolean).join(" · ")],
            ["Registró el expediente",record.registeredBy],
            ["Alta en Trámite",record.registeredDate],
            ["Tiempo del alta al envío",record.daysBeforeSubmission===null?unknown:record.daysBeforeSubmission===0?"Menos de un día":record.daysBeforeSubmission+" días completos"],
            ["Sección",[record.sectionCode,record.sectionName].filter(Boolean).join(" · ")],
            ["Fecha de registro de la sección",record.sectionCreated],
            ["Serie",[record.seriesCode,record.seriesName].filter(Boolean).join(" · ")],
            ["Fecha de registro de la serie",record.seriesCreated],
            ["Edición CADIDO",[record.catalogYear,record.catalogName].filter(Boolean).join(" · ")],
            ["Apertura",record.openDate&&formatDate(record.openDate)],
            ["Cierre",record.closeDate&&formatDate(record.closeDate)],
            ["Soporte",record.support],
            ["Folios y legajos",`${record.folios??"—"} folios · ${record.legajos??"—"} legajos`],
            ["Vigencia en Trámite",record.retention==null?"":record.retention+" años"],
            ["Ubicación actual",[record.room,record.shelf&&"Estante "+record.shelf,record.level&&"Nivel "+record.level,record.physicalSection&&"Sección "+record.physicalSection,record.box&&"Caja "+record.box].filter(Boolean).join(" · ")],
            ["Descripción del expediente",record.description],
            ["Observaciones del expediente",record.observations],
          ];
          return <details key={record.id} className="transfer-history__record">
            <summary>
              <span className="transfer-history__number">{record.recordNumber}</span>
              <span><strong>{record.title}</strong>
                <small>{record.registeredDate?"Alta · "+record.registeredDate:record.openDate?"Apertura · "+formatDate(record.openDate):unknown}</small>
              </span>
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <dl className="transfer-history__facts transfer-history__facts--record">
              {details.map(([label,value])=><div key={label} className="min-w-0 break-words"><dt className="font-semibold">{uiLabel(label)}</dt><dd className="whitespace-pre-wrap">{value||unknown}</dd></div>)}
            </dl>
          </details>;
        })}
      </section>
      <section className="surface transfer-history__card">
        <div className="transfer-history__section-head"><History size={15} aria-hidden="true" /><h3>{uiLabel("Línea de tiempo")}</h3></div>
        <ol className="transfer-history__timeline">
          {events.map(event=>(
            <li className="transfer-history__event" key={event.id}>
              <span className="transfer-history__marker"><History size={12} aria-hidden="true" /></span>
              <div className="transfer-history__entry">
                <h4>{event.type}</h4>
                <p className="transfer-history__byline">{event.actor||unknown} · {event.date||unknown}</p>
                {event.detail&&<p className="whitespace-pre-wrap break-words">{event.detail}</p>}
                {event.fileId&&<a className="text-button" href={transferApi.documentUrl(transfer.id,event.fileId)}><Download size={13} />{" "}{uiLabel("Descargar evidencia")}</a>}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function TransfersPanel({
  initialSearch = "",
  currentUser,
  onRecordsChange,
  onTransfersChange,
  permissions,
  records,
  role,
  transfers,
  users,
}: {
  initialSearch?: string;
  currentUser: UserRecord;
  onRecordsChange: (records: ArchivalRecord[]) => void;
  onTransfersChange: (transfers: DocumentaryTransfer[]) => void;
  permissions: string[];
  records: ArchivalRecord[];
  role: Role;
  transfers: DocumentaryTransfer[];
  users: UserRecord[];
}) {
  const [view, setView] = useState<PanelView>(()=>transfers.some(transfer=>transfer.folio===initialSearch)?"detail":"list");
  const [selectedId, setSelectedId] = useState<string>(()=>transfers.find(transfer=>transfer.folio===initialSearch)?.id||"");
  const selected = transfers.find(transfer => transfer.id === selectedId);
  const setSelected = (transfer: DocumentaryTransfer | null) => setSelectedId(transfer?.id||"");
  const [returnOpen, setReturnOpen] = useState(false);
  const [reasonMode, setReasonMode] = useState<"cancel"|"request"|"answer"|"extension">();
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!/enviada para visto bueno|devuelta con observaciones|visto bueno registrado|transferencia aceptada|recepción registrada/i.test(message)) return;
    const timer=window.setTimeout(()=>setMessage(""),4000);
    return ()=>window.clearTimeout(timer);
  },[message]);
  const canReceive =
    role === "Administrador / Coordinador" &&
    permissions.includes("update-location");
  const canCreate = ["Personal de área","Encargado de área","Administrador / Coordinador"].includes(role);

  const saveTransferState=(updated:DocumentaryTransfer)=>{
    onTransfersChange(transfers.some(t=>t.id===updated.id)
      ? transfers.map(t=>t.id===updated.id?updated:t)
      : [updated,...transfers]);
    setSelected(updated);
  };
  const failure=(error:unknown)=>{
    setMessage(error instanceof Error ? error.message : "No se pudo completar la operación.");
  };
  const submitTransfer=async(recordIds:string[])=>{
      const updated=await transferApi.submit(recordIds,role);
      saveTransferState(updated);
      setView("list");
      setMessage(updated.status==="Pendiente de revisión administrativa" ? "Solicitud enviada para dictamen." : "Solicitud enviada para visto bueno del área.");
  };
  const returnTransfer=async(observation:string)=>{
    if(!selected)return;
    try{
      const updated=await transferApi.observe(selected.id,observation);
      saveTransferState(updated);
      setReturnOpen(false);
      setMessage("La solicitud fue devuelta con observaciones.");
    }catch(error){failure(error);}
  };
  const approveAreaTransfer=async()=>{
    if(!selected)return;
    try{
      const updated=await transferApi.areaApprove(selected.id);
      saveTransferState(updated);
      setMessage("Visto bueno registrado correctamente.");
    }catch(error){failure(error);}
  };
  const acceptTransfer=async(detail:string)=>{
    if(!selected)return;
    try{
      const updated=await transferApi.accept(selected.id,detail);
      saveTransferState(updated);
      setAcceptOpen(false);
      setMessage("Dictamen favorable registrado. Pendiente de traslado y recepción física.");
    }catch(error){failure(error);}
  };
  const saveReception=async(status:ReceptionStatus,date:string,notes:string,location:ReceptionLocation|null,ids:string[])=>{
    if(!selected)return;
    const updated=await transferApi.receive(selected.id,status,date,notes,location,ids);
    saveTransferState(updated);
    try{
      if(status==="Recibida"){
        const [tramite,concentracion]=await Promise.all([tramiteApi.list(),concentrationApi.list()]);
        onRecordsChange([...tramite.filter(r=>r.stage!=="Archivo de concentración"),...concentracion]);
      }
    }catch(e){console.error("Recepción confirmada, pero falló actualizar pantalla:",e);}
    if(updated.receptionStatus==="Recibida"){setMessage("Recepción completa.");setView("detail");}
  };

  if (view === "wizard")
    return (
      <TransferWizard
        allRecords={records}
        currentUser={currentUser}
        onCancel={() => {
              setView("list");
        }}
        onSubmit={submitTransfer}
        transfers={transfers}
      />
    );

  if (view === "history" && selected)
    return <TransferHistory onBack={() => setView("detail")} transfer={selected} users={users} />;

  if (view === "reception" && selected && canReceive && selected.status === "Aceptada" && selected.receptionStatus !== "Recibida")
    return (
      <ReceptionForm key={selected.id} currentUser={currentUser} onBack={()=>setView("detail")} onSave={saveReception}
        records={records.filter(record=>selected.recordIds.includes(record.id))} transfer={selected} />
    );

  if ((view === "detail" || view === "reception") && selected)
    return (
      <>
        {message && (
          <div className="toast record-toast">
            <Check size={18} />
            {message}
          </div>
        )}
        <RequestDetail
          key={selected.id}
          canReceive={canReceive}
          currentUser={currentUser}
          onAccept={() => setAcceptOpen(true)}
          onAreaApprove={() => selected.areaReviewOverdue ? setReasonMode("extension") : void approveAreaTransfer()}
          onRequestCancellation={role !== "Administrador / Coordinador" && !selected.pendingCancellation && !selected.cancellationReason &&
            (selected.requestedBy === currentUser.id || role === "Encargado de área" && selected.areaId === currentUser.areaId) &&
            (selected.status === "Pendiente de revisión administrativa" || selected.status === "Aceptada") &&
            selected.receptionStatus === "Pendiente" && !selected.deliveryStarted ? () => setReasonMode("request") : undefined}
          onAnswerCancellation={role === "Administrador / Coordinador" && selected.pendingCancellation ? () => setReasonMode("answer") : undefined}
          onCancelRequest={role === "Administrador / Coordinador" && !["Cancelada","Con observaciones"].includes(selected.status) && !selected.receivedRecordIds?.length && selected.receptionStatus !== "Recibida" ? () => setReasonMode("cancel") : undefined}
          onDocumentsChange={saveTransferState}
          onBack={() => {
            setSelected(null);
            setView("list");
          }}
          onHistory={() => setView("history")}
          onReceive={() => setView("reception")}
          onReturn={() => setReturnOpen(true)}
          permissions={permissions}
          records={records}
          role={role}
          transfer={selected}
          users={users}
        />
        {reasonMode && <TransferReasonModal mode={reasonMode} onClose={()=>setReasonMode(undefined)}
          onSave={async(reason,days,cancel)=>{
            const updated=reasonMode==="extension" ? await transferApi.areaApprove(selected.id,reason,days)
              : cancel ? await transferApi.cancel(selected.id,reason)
              : await transferApi.requestCancellation(selected.id,reason,reasonMode==="answer");
            saveTransferState(updated);setReasonMode(undefined);
            setMessage(cancel?"Solicitud cancelada.":reasonMode==="extension"?"Ampliación y visto bueno registrados.":"Administración y el área pueden consultar la actualización.");
          }}/>}
        {returnOpen && (
          <ReturnModal onCancel={() => setReturnOpen(false)} onConfirm={returnTransfer} />
        )}
        {acceptOpen && (
          <AcceptModal
            count={selected.recordIds.length}
            onCancel={() => setAcceptOpen(false)}
            onConfirm={acceptTransfer}
          />
        )}
      </>
    );

  return (
    <>
      {message && (
        <div className="toast record-toast">
          <Check size={18} />
          {message}
        </div>
      )}
      <TransferTray
        permissions={permissions}
        canCreate={canCreate}
        currentUser={currentUser}
        onCreate={() => {
              setView("wizard");
        }}
        onOpen={(transfer, action) => {
          setSelected(transfer);
          if (action === "history") setView("history");
          else if (action === "reception") setView("reception");
          else setView("detail");
        }}
        role={role}
        transfers={transfers}
        users={users}
      />
    </>
  );
}
