import { IdleScreen } from "./IdleScreen";
import PresentationHost from "./presentation/PresentationHost";
import ProjectIntroHost from "./presentation/ProjectIntroHost";
import "./googleLogin.css";
import { useLocalizedLabels } from "./interfaceLabels";
import { WorkspacePreferencesProvider, useInterfaceText, useWorkspacePreferences } from "./WorkspacePreferences";
import { useLiveConnection, useLiveRevision } from "./liveEvents";
import { FormEvent, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { googleAccessApi, authApi, usersApi, tramiteApi, transferApi, concentrationApi, loanApi, areasApi, homeApi, type LoanSummary, type PersonalLoan } from "./api";
import {
  Archive,
  ArrowRight,
  Bell,
  BookOpenCheck,
  Boxes,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileClock,
  FilePlus2,
  Files,
  FolderArchive,
  Home,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldCheck,
  Settings,
  UserRound,
  Users,
  X,
} from "lucide-react";
import {
  Role,
  UserRecord,
  areaName,
  setAreasCatalog,
  fullName,
  initialRolePermissions,
  initials,
} from "./data";
import { ArchivalRecord, setCadidoCatalog } from "./records";
import { ArchivalLoan } from "./loans";
import HomeDashboard from "./HomeDashboard";
import GuidedTour from "./GuidedTour";
import UserManualPanel from "./UserManualPanel";
import ProfileActivityDialog, { type ProfileActivityView } from "./ProfileActivityDialog";
import HomeHeaderTools from "./HomeHeaderTools";
import { DocumentaryTransfer } from "./transfers";

const DisposalsPanel = lazy(() => import("./DisposalsPanel"));
const AdminPanel = lazy(() => import("./AdminPanel"));
const AreaControlPanel = lazy(() => import("./AreaControlPanel"));
const ConcentrationPanel = lazy(() => import("./ConcentrationPanel"));
const InventoriesPanel = lazy(() => import("./InventoriesPanel"));
const LoansPanel = lazy(() => import("./LoansPanel"));
const RecordsPanel = lazy(() => import("./RecordsPanel"));
const TransfersPanel = lazy(() => import("./TransfersPanel"));

type ModuleId =
  | "inicio"
  | "tramite"
  | "concentracion"
  | "transferencias"
  | "prestamos"
  | "inventarios"
  | "bajas"
  | "control-area"
  | "administracion";

const roleAccess: Record<ModuleId, Role[]> = {
  inicio: [
    "Personal de área",
    "Encargado de área",
    "Encargado de préstamos / Control archivístico",
    "Administrador / Coordinador",
  ],
  tramite: ["Personal de área", "Encargado de área", "Administrador / Coordinador"],
  concentracion: [
    "Personal de área",
    "Encargado de área",
    "Encargado de préstamos / Control archivístico",
    "Administrador / Coordinador",
  ],
  transferencias: [
    "Personal de área",
    "Encargado de área",
    "Administrador / Coordinador",
  ],
  prestamos: ["Encargado de préstamos / Control archivístico", "Administrador / Coordinador"],
  inventarios: [
    "Personal de área",
    "Encargado de área",
    "Encargado de préstamos / Control archivístico",
    "Administrador / Coordinador",
  ],
  bajas: ["Administrador / Coordinador", "Encargado de área"],
  "control-area": ["Encargado de área"],
  administracion: ["Administrador / Coordinador"],
};

const modules = {
  inicio: {
    label: "Inicio",
    short: "Inicio",
    description: "Resumen de actividad, pendientes y accesos autorizados.",
    icon: Home,
  },
  tramite: {
    label: "Archivo de trámite",
    short: "Archivo de trámite",
    description: "Registro, consulta y seguimiento de expedientes activos por área.",
    icon: Files,
  },
  transferencias: {
    label: "Transferencias documentales",
    short: "Transferencias",
    description: "Preparación, revisión y seguimiento de transferencias primarias.",
    icon: FolderArchive,
  },
  concentracion: {
    label: "Archivo de concentración",
    short: "Concentración",
    description: "Consulta de expedientes transferidos y control de ubicación física.",
    icon: Archive,
  },
  prestamos: {
    label: "Préstamos y devoluciones",
    short: "Préstamos",
    description: "Control de salida, disponibilidad y devolución de expedientes.",
    icon: BriefcaseBusiness,
  },
  inventarios: {
    label: "Inventarios Excel",
    short: "Inventarios Excel",
    description: "Generación de inventarios con la información archivística registrada.",
    icon: Download,
  },
  bajas: {
    label: "Bajas",
    short: "Bajas",
    description: "Propón expedientes de Concentración y consulta la resolución de cada solicitud.",
    icon: FileClock,
  },
  "control-area": {
    label: "Control de área",
    short: "Control de área",
    description: "Consulta del personal, inventarios, transferencias y actividades de tu área.",
    icon: Users,
  },
  administracion: {
    label: "Administración",
    short: "Administración",
    description: "Gestión de usuarios, áreas, roles y permisos autorizados.",
    icon: Users,
  },
} satisfies Record<
  ModuleId,
  {
    label: string;
    short: string;
    description: string;
    icon: React.ComponentType<{ size?: number }>;
  }
>;

const englishModules: Record<ModuleId, [string, string, string]> = {
  inicio: ["Home", "Home", "Overview of your work and recent activity."],
  tramite: ["Active Records", "Active Records", "Register and track active records by department."],
  concentracion: ["Records Center", "Records Center", "Browse transferred records and manage their physical location."],
  transferencias: ["Records Transfers", "Transfers", "Prepare, review and track primary transfers."],
  prestamos: ["Loans and Returns", "Loans", "Track borrowed records, availability and returns."],
  inventarios: ["Excel Inventories", "Excel Inventories", "Generate inventories from registered records."],
  bajas: ["Records Disposal", "Disposal", "Submit disposal proposals and review their outcomes."],
  "control-area": ["Department Oversight", "Department Oversight", "Review staff, inventories, transfers and activity in your department."],
  administracion: ["Administration", "Administration", "Manage users, departments, roles and permissions."],
};
const englishRoles: Record<Role,string> = {
  "Personal de área":"Department Staff",
  "Encargado de área":"Department Lead",
  "Encargado de préstamos / Control archivístico":"Loans Officer / Records Control",
  "Administrador / Coordinador":"Administrator / Coordinator",
};

const moduleOrder = Object.keys(modules) as ModuleId[];

function rolesMatch(left: Record<Role, string[]>, right: Record<Role, string[]>) {
  return (Object.keys(left) as Role[]).every(role =>
    left[role].length === right[role].length && left[role].every(permission => right[role].includes(permission)));
}

function hasModulePermission(id: ModuleId, role: Role, permissions: string[]) {
  if (id === "inicio") return true;
  if (id === "bajas") return role === "Administrador / Coordinador" || role === "Encargado de área";
  if (id === "control-area") return role === "Encargado de área" && permissions.includes("view-records");
  if (id === "tramite" || id === "concentracion") return permissions.includes("view-records");
  if (id === "transferencias") {
    if (role === "Personal de área") return permissions.includes("prepare-transfers");
    if (role === "Encargado de área") return permissions.includes("approve-area-transfers");
    if (role === "Administrador / Coordinador")
      return permissions.includes("review-transfers") || permissions.includes("accept-transfers");
    return false;
  }
  if (id === "prestamos")
    return permissions.includes("register-loans") || permissions.includes("register-returns");
  if (id === "inventarios") return permissions.includes("download-inventories");
  return permissions.includes("manage-users");
}

function InstitutionalMarks({ inverse = false }: { inverse?: boolean }) {
  const uiLabel = useLocalizedLabels();
  if (inverse) return (
    <div className="institutional-marks institutional-marks--inverse" aria-label={uiLabel("Logotipos institucionales")}>
      <img className="institutional-logo institutional-logo--gobierno"
        src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/blpronyvdxik5tlnlups.png"
        alt={uiLabel("Gobierno de México")} loading="lazy" />
      <img className="institutional-logo institutional-logo--semarnat"
        src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/vl2lpdq6r8yhsfksdvif.webp"
        alt="SEMARNAT" loading="lazy" />
    </div>
  );
  return (
    <div className="institutional-marks institutional-marks--login" aria-label={uiLabel("Logotipos institucionales")}>
      <img className="institutional-logo institutional-logo--gobierno"
        src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/blpronyvdxik5tlnlups.png"
        alt={uiLabel("Gobierno de México")} />
      <span className="mark-divider" aria-hidden="true" />
      <img className="institutional-logo institutional-logo--semarnat"
        src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/vl2lpdq6r8yhsfksdvif.webp"
        alt="SEMARNAT" />
    </div>
  );
}

function Login({ onLogin }: { onLogin: (user: UserRecord) => void }) {
  const uiLabel = useLocalizedLabels();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleEnabled,setGoogleEnabled]=useState(false);
  useEffect(()=>{googleAccessApi.status().then(v=>setGoogleEnabled(v.enabled)).catch(()=>{});if(new URLSearchParams(window.location.search).has("google_error")){setError("No se pudo acceder con Google. Verifica que tu cuenta esté autorizada y activa.");window.history.replaceState(null,"",window.location.pathname);}},[]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Completa el correo electrónico y la contraseña.");
      return;
    }
    setLoading(true);
    try {
      const user = await authApi.login(email.trim().toLowerCase(), password);
      setPassword("");
      onLogin(user);
    } catch (error) {
      setError(error instanceof Error ? error.message : "No se pudo iniciar sesión.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <div className="institutional-line">
        <span />
        <span />
        <span />
      </div>
      <header className="login__header">
        <InstitutionalMarks />
        <div className="login__header-meta">
          <ShieldCheck size={17} />{uiLabel("Acceso institucional seguro")}</div>
      </header>

      <div className="login__main">
        <section className="login__identity">
          <div className="login__identity-inner">
            <img
              className="login__environment-logo"
              src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/cc5uyodeqcodgmdjuxpc.png"
              alt={uiLabel("Medio Ambiente — Gobierno de México")}
            />
            <span className="section-kicker">{uiLabel("Gestión documental institucional")}</span>
            <h1>{uiLabel("Sistema de Control Archivístico")}</h1>
            <p className="login__office">{uiLabel("Oficina de Representación de SEMARNAT en Nayarit")}</p>
            <p className="login__description">{uiLabel("Herramienta interna para registrar, organizar y dar seguimiento al ciclo de vida de los expedientes institucionales.")}</p>
            <div className="login__features">
              <div>
                <FileCheck2 size={19} />
                <span>
                  <strong>{uiLabel("Control documental")}</strong>
                  <small>{uiLabel("Expedientes y clasificación CADIDO")}</small>
                </span>
              </div>
              <div>
                <ShieldCheck size={19} />
                <span>
                  <strong>{uiLabel("Acceso por permisos")}</strong>
                  <small>{uiLabel("Información según área y rol autorizado")}</small>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="login__access">
          <div className="login-card">
            <div className="login-card__heading">
              <span className="login-card__icon">
                <LockKeyhole size={21} />
              </span>
              <div>
                <h2>{uiLabel("Acceso al sistema")}</h2>
                <p>{uiLabel("Ingresa tus credenciales institucionales")}</p>
              </div>
            </div>
            <form onSubmit={submit} noValidate>
              <label className="input-field">
                <span>{uiLabel("Correo electrónico")}</span>
                <div className="input-control">
                  <Mail size={18} />
                  <input
                    autoComplete="email"
                    disabled={loading}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="nombre@semarnat.gob.mx"
                    type="email"
                    value={email}
                  />
                </div>
              </label>
              <label className="input-field">
                <span>{uiLabel("Contraseña")}</span>
                <div className="input-control">
                  <KeyRound size={18} />
                  <input
                    autoComplete="current-password"
                    disabled={loading}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={uiLabel("Ingresa tu contraseña")}
                    type={showPassword ? "text" : "password"}
                    value={password}
                  />
                  <button
                    aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                    onClick={() => setShowPassword((current) => !current)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              {error && (
                <div className="login-error" role="alert">
                  <CircleAlert size={17} />
                  {error}
                </div>
              )}
              <button className="login-submit" disabled={loading} type="submit">
                {loading ? <span className="loader" /> : <LockKeyhole size={17} />}
                {loading ? "Verificando acceso…" : "Iniciar sesión"}
              </button>
            </form>
            <div className="google-login">
              <div className="google-login-divider"><span/> <span>o</span> <span/></div>
              <button type="button" className="google-login-button" disabled={!googleEnabled||loading} onClick={()=>window.location.assign(googleAccessApi.startUrl)}>
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.7c3.9-3.6 6-8.8 6-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.6-4.9l-6.7-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.7v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.7a20 20 0 0 0 0 17.6Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.7 15.2l6.9 5.2C14.2 15.6 18.7 12 24 12Z"/></svg>
                <span>Iniciar sesión con Google</span>
              </button>
              {!googleEnabled&&<p className="google-login-note">Acceso con Google no disponible. Pendiente de configuración del servicio.</p>}
            </div>
            <div className="restricted-note">
              <ShieldCheck size={16} />
              <span>
                <strong>{uiLabel("Acceso restringido")}</strong>{uiLabel("Exclusivo para personal autorizado.")}</span>
            </div>
          </div>

          <div className="demo-access">
            <div className="demo-access__heading">
              <div>
                <strong>{uiLabel("Acceso institucional")}</strong>
                <span>{uiLabel("Utiliza tu cuenta institucional para acceder.")}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer className="login__footer">
        <span>{uiLabel("Control Archivístico · SEMARNAT Nayarit")}</span>
        <span>{uiLabel("Acceso exclusivo para personal autorizado.")}</span>
      </footer>
    </main>
  );
}

function MandatoryPasswordChange({
  onComplete,
  onLogout,
  user,
}: {
  onComplete: (current: string, next: string) => Promise<void>;
  user: UserRecord;
  onLogout: () => void;
}) {
  const uiLabel = useLocalizedLabels();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!current || !next || !confirm) return setError("Todos los campos son obligatorios.");
    if (next === current) return setError("La nueva contraseña debe ser diferente de la anterior.");
    if (next !== confirm) return setError("La nueva contraseña y su confirmación no coinciden.");
    if (next.length < 8 || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/\d/.test(next))
      return setError("Utiliza al menos 8 caracteres, mayúscula, minúscula y número.");
    try { await onComplete(current,next); }
    catch (error) { setError(error instanceof Error ? error.message : "No se pudo actualizar la contraseña."); }
  };
  return (
    <div className="modal-backdrop mandatory-password-backdrop" role="dialog" aria-modal="true">
      <form className="modal mandatory-password-modal" onSubmit={submit}>
        <div className="modal__header">
          <div>
            <span>{uiLabel("Primer acceso")}</span>
            <h2>{uiLabel("Cambio de contraseña obligatorio")}</h2>
          </div>
          <KeyRound size={22} />
        </div>
        <div className="modal__body">
          <p className="modal__intro">{uiLabel("Por seguridad, debes cambiar la contraseña normal de SEMARNAT antes de continuar, incluso si ingresaste con Google.")}</p>
          <p className="field-hint">{uiLabel("Utiliza la contraseña temporal que te entregó el administrador. No introduzcas tu contraseña de Google. Si no la tienes, solicita una nueva al administrador.")}</p>
          <label className="form-field">
            <span>{uiLabel("Contraseña temporal de SEMARNAT")}<b>*</b>
            </span>
            <input
              autoFocus
              onChange={(event) => {
                setCurrent(event.target.value);
                setError("");
              }}
              type="password"
              autoComplete="current-password"
              value={current}
            />
          </label>
          <label className="form-field">
            <span>{uiLabel("Nueva contraseña")}<b>*</b>
            </span>
            <input
              onChange={(event) => {
                setNext(event.target.value);
                setError("");
              }}
              type="password"
              autoComplete="new-password"
              value={next}
            />
            <small className="field-hint">{uiLabel("Mínimo 8 caracteres, mayúscula, minúscula y número.")}</small>
          </label>
          <label className="form-field">
            <span>{uiLabel("Confirmar nueva contraseña")}<b>*</b>
            </span>
            <input
              onChange={(event) => {
                setConfirm(event.target.value);
                setError("");
              }}
              type="password"
              autoComplete="new-password"
              value={confirm}
            />
          </label>
          {error && (
            <div className="validation-summary" role="alert">
              <CircleAlert size={17} />
              {error}
            </div>
          )}
          <div className="inline-notice">
            <ShieldCheck size={18} />
            <span>
              <strong>{uiLabel("Protección de cuenta.")}</strong>{" "}{uiLabel("Tu contraseña se actualizará de forma segura.")}</span>
          </div>
        </div>
        <div className="modal__footer">
          <button type="button" className="button button--secondary" onClick={onLogout}>{uiLabel("Cerrar sesión")}</button>
          <button className="button button--primary" type="submit">
            <KeyRound size={17} />{uiLabel("Actualizar contraseña")}</button>
        </div>
      </form>
    </div>
  );
}

function VoluntaryPasswordChange({
  onCancel,
  onComplete,
  user,
}: {
  onCancel: () => void;
  onComplete: (current: string, next: string) => Promise<void>;
  user: UserRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!current || !next || !confirm) return setError("Todos los campos son obligatorios.");
    if (next === current) return setError("La nueva contraseña debe ser diferente de la actual.");
    if (next !== confirm) return setError("La nueva contraseña y su confirmación no coinciden.");
    if (next.length < 8 || !/[A-Z]/.test(next) || !/[a-z]/.test(next) || !/\d/.test(next))
      return setError("Utiliza al menos 8 caracteres, mayúscula, minúscula y número.");
    try { await onComplete(current,next); }
    catch (error) { setError(error instanceof Error ? error.message : "No se pudo actualizar la contraseña."); }
  };
  return (
    <div className="modal-backdrop" role="presentation">
      <form className="modal mandatory-password-modal" onSubmit={submit}>
        <div className="modal__header">
          <div><span>{uiLabel("Perfil de usuario")}</span><h2>{uiLabel("Cambiar contraseña")}</h2></div>
          <button aria-label={uiLabel("Cerrar")} className="icon-action" onClick={onCancel} type="button">
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">
          <p className="modal__intro">{uiLabel("Actualiza voluntariamente tu contraseña. Este cambio no reactiva el primer acceso.")}</p>
          <label className="form-field"><span>{uiLabel("Contraseña actual")}<b>*</b></span>
            <input autoFocus onChange={(event) => setCurrent(event.target.value)} type="password" />
          </label>
          <label className="form-field"><span>{uiLabel("Nueva contraseña")}<b>*</b></span>
            <input onChange={(event) => setNext(event.target.value)} type="password" />
            <small className="field-hint">{uiLabel("Mínimo 8 caracteres, mayúscula, minúscula y número.")}</small>
          </label>
          <label className="form-field"><span>{uiLabel("Confirmar nueva contraseña")}<b>*</b></span>
            <input onChange={(event) => setConfirm(event.target.value)} type="password" />
          </label>
          {error && <div className="validation-summary" role="alert"><CircleAlert size={17} />{error}</div>}
        </div>
        <div className="modal__footer">
          <button className="button button--secondary" onClick={onCancel} type="button">{uiLabel("Cancelar")}</button>
          <button className="button button--primary" type="submit"><KeyRound size={17} />{uiLabel("Actualizar contraseña")}</button>
        </div>
      </form>
    </div>
  );
}

function Sidebar({
  active,
  allowed,
  collapsed,
  mobileOpen,
  onCollapse,
  onLogout,
  onMobileClose,
  onNavigate,
}: {
  active: ModuleId;
  allowed: ModuleId[];
  collapsed: boolean;
  mobileOpen: boolean;
  onCollapse: () => void;
  onLogout: () => void;
  onMobileClose: () => void;
  onNavigate: (id: ModuleId) => void;
}) {
  const uiLabel = useLocalizedLabels();
  const t = useInterfaceText();
  return (
    <>
      {mobileOpen && (
        <button aria-label={t("Cerrar navegación","Close navigation")} className="nav-overlay" onClick={onMobileClose} />
      )}
      <aside
        className={`sidebar ${collapsed ? "sidebar--collapsed" : ""} ${mobileOpen ? "is-open" : ""}`}
      >
        <div className="sidebar__top">
          <div className="sidebar__monogram">
            <img src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570907/wunnlrrfjovxbqopkewo.jpg"
              alt={uiLabel("Identidad del Sistema de Control Archivístico")} />
          </div>
          {!collapsed && (
            <div className="sidebar__title">
              <strong>{t("Control Archivístico","Records Management")}</strong>
              <span>SEMARNAT Nayarit</span>
            </div>
          )}
          <button
            aria-label={t("Cerrar navegación","Close navigation")}
            className="sidebar__mobile-close"
            onClick={onMobileClose}
          >
            <X size={20} />
          </button>
        </div>
        <div className="sidebar__institution">
          {!collapsed ? (
            <InstitutionalMarks inverse />
          ) : (
            <img
              className="sidebar__collapsed-logo"
              src="https://res.cloudinary.com/dalmibumw/image/upload/v1794570715/sldzajfjhdowg7luhsyk.jpg"
              alt={uiLabel("Control Archivístico SEMARNAT")}
              title={uiLabel("Oficina de Representación en Nayarit")}
            />
          )}
        </div>
        <nav className="sidebar__nav" aria-label={t("Navegación principal","Main navigation")}>
          {!collapsed && <span className="nav-section-label">{t("MENÚ PRINCIPAL","MAIN MENU")}</span>}
          {allowed.map((id) => {
            const label = t(modules[id].short,englishModules[id][1]);
            const item = modules[id];
            const ItemIcon = item.icon;
            return (
              <button
                className={active === id ? "is-active" : ""}
                data-tour-module={id}
                key={id}
                onClick={() => {
                  onNavigate(id);
                  onMobileClose();
                }}
                title={collapsed ? label : undefined}
              >
                <ItemIcon size={19} />
                {!collapsed && <span>{label}</span>}
                {active === id && !collapsed && <ChevronRight size={15} />}
              </button>
            );
          })}
        </nav>
        <div className="sidebar__bottom">
          <button onClick={onLogout} title={collapsed ? t("Cerrar sesión","Sign out") : undefined}>
            <LogOut size={18} />
            {!collapsed && <span>{t("Cerrar sesión","Sign out")}</span>}
          </button>
          <button
            aria-label={collapsed ? t("Expandir menú","Expand menu") : t("Contraer menú","Collapse menu")}
            className="collapse-button"
            onClick={onCollapse}
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            {!collapsed && <span>{t("Contraer menú","Collapse menu")}</span>}
          </button>
        </div>
      </aside>
    </>
  );
}

function Header({
  active,
  onProfileActivity,
  onSettings,
  onChangePassword,
  onLogout,
  onMenu,
  onRoleChange,
  role,
  user,
  records,
  transfers,
  loans,
  allowed,
  onNavigate,
  onSearchRecord,
  onSearchFolio,
  onRefresh,
  manualOpen,
  onManual,
}: {
  active: ModuleId;
  onSettings: () => void;
  onProfileActivity: (view: ProfileActivityView) => void;
  records: ArchivalRecord[];
  transfers: DocumentaryTransfer[];
  loans: LoanSummary[];
  allowed: ModuleId[];
  onNavigate: (id: ModuleId) => void;
  onSearchRecord: (record: ArchivalRecord) => void;
  onSearchFolio: (module: "transferencias" | "prestamos", folio: string) => void;
  onRefresh: () => Promise<void>;
  manualOpen: boolean;
  onManual: () => void;
  onChangePassword: () => void;
  onLogout: () => void;
  onMenu: () => void;
  onRoleChange: (role: Role) => void;
  role: Role;
  user: UserRecord;
}) {
  const t = useInterfaceText();
  const moduleTitle = t(modules[active].label,englishModules[active][0]);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenu=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!profileOpen)return;
    const close=(event:PointerEvent)=>{
      if(event.target instanceof Node&&!profileMenu.current?.contains(event.target))setProfileOpen(false);
    };
    document.addEventListener("pointerdown",close);
    return ()=>document.removeEventListener("pointerdown",close);
  },[profileOpen]);
  return (
    <header className="app-header">
      <button aria-label={t("Abrir navegación","Open navigation")} className="mobile-menu" onClick={onMenu}>
        <Menu size={21} />
      </button>
      <div className="app-header__page">
        <h1>{moduleTitle}</h1>
        <div>
          <span>{t("Sistema archivístico","Records management system")}</span>
          <ChevronRight size={12} />
          <strong>{moduleTitle}</strong>
        </div>
      </div>
      <div className="app-header__actions">
        <HomeHeaderTools user={user} role={role} records={records} transfers={transfers} loans={loans}
          allowed={allowed} onNavigate={onNavigate} onSearchRecord={onSearchRecord} onSearchFolio={onSearchFolio} onRefresh={onRefresh}
          manualOpen={manualOpen} onManual={onManual} />
        <span className="header-divider" />
        <div ref={profileMenu} className="profile-menu">
          <button className="profile-trigger" aria-expanded={profileOpen} onClick={() => setProfileOpen((current) => !current)}>
            <span className="profile-avatar">{initials(user)}</span>
            <span className="profile-copy">
              <strong>{fullName(user)}</strong>
              <small>{areaName(user.areaId)}</small>
            </span>
            <ChevronDown size={16} />
          </button>
          {profileOpen && (
            <div className="profile-popover">
              <div className="profile-popover__head">
                <span className="profile-avatar">{initials(user)}</span>
                <div>
                  <strong>{fullName(user)}</strong>
                  <small>{user.email}</small>
                </div>
              </div>
              <div className="profile-popover__section">
                <span>{t("Rol activo","Active role")}</span>
                {user.roles.map((item) => (
                  <button
                    className={role === item ? "is-selected" : ""}
                    key={item}
                    onClick={() => {
                      onRoleChange(item);
                      setProfileOpen(false);
                    }}
                  >
                    <span>{t(item,englishRoles[item])}</span>
                    {role === item && <Check size={15} />}
                  </button>
                ))}
              </div>
              {([
                ["notifications", t("Mis notificaciones","My notifications"), Bell],
                ["pending", t("Mis pendientes","My tasks"), Clock3],
                ["loans", t("Mis préstamos","My loans"), BriefcaseBusiness],
              ] as const).map(([view, label, Icon]) => (
                <button key={view} className="profile-logout" onClick={() => { setProfileOpen(false); onProfileActivity(view); }}>
                  <Icon size={17} /> {label}
                </button>
              ))}
              <button type="button" className="profile-logout" onClick={() => { profileMenu.current?.querySelector("button")?.focus(); setProfileOpen(false); onSettings(); }}>
                <Settings size={17} /> {t("Configuración","Settings")}
              </button>
              <button
                className="profile-logout"
                onClick={() => {
                  setProfileOpen(false);
                  onChangePassword();
                }}
              >
                <KeyRound size={17} />
                {t("Cambiar contraseña","Change password")}
              </button>
              <button className="profile-logout" onClick={onLogout}>
                <LogOut size={17} />
                {t("Cerrar sesión","Sign out")}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

const previewRows: Record<Exclude<ModuleId, "inicio" | "administracion" | "control-area" | "bajas">, string[][]> = {
  tramite: [
    ["SEMARNAT-NAY/UJ/2025/0042", "Unidad Jurídica", "4C.3 — Asuntos jurídicos", "En trámite"],
    ["SEMARNAT-NAY/DA/2025/0018", "Recursos Materiales", "6C.6 — Adquisiciones", "En trámite"],
  ],
  concentracion: [
    ["SEMARNAT-NAY/DA/2021/0189", "E-02 · N-03 · C-14", "2021", "En archivo"],
    ["SEMARNAT-NAY/RH/2020/0071", "E-01 · N-02 · C-06", "2020", "Prestado"],
  ],
  transferencias: [
    ["TP-2025-008", "Unidad Jurídica", "12 jun 2025", "En revisión"],
    ["TP-2025-007", "Recursos Humanos", "09 jun 2025", "Con observaciones"],
  ],
  prestamos: [
    ["SEMARNAT-NAY/RH/2020/0071", "Dirección Administrativa", "20 jun 2025", "Prestado"],
    ["SEMARNAT-NAY/UJ/2019/0104", "Unidad Jurídica", "11 jun 2025", "Devuelto"],
  ],
  inventarios: [
    ["Inventario archivo de trámite", "Unidad Jurídica · 2025", "12 jun 2025", "XLSX"],
    ["Inventario de concentración", "Todas las áreas · 2020–2024", "10 jun 2025", "XLSX"],
  ],
};

function ModulePreview({ id }: { id: Exclude<ModuleId, "inicio" | "administracion" | "control-area" | "bajas"> }) {
  const uiLabel = useLocalizedLabels();
  const ItemIcon = modules[id].icon;
  const columns =
    id === "tramite"
      ? ["Código de expediente", "Área", "Clasificación CADIDO", "Estado"]
      : id === "concentracion"
        ? ["Código de expediente", "Ubicación", "Año", "Disponibilidad"]
        : id === "transferencias"
          ? ["Folio", "Área solicitante", "Fecha de envío", "Estado"]
          : id === "prestamos"
            ? ["Expediente", "Solicitante", "Fecha límite", "Estado"]
            : ["Nombre del inventario", "Alcance", "Última generación", "Formato"];
  return (
    <section className="surface module-preview">
      <div className="table-titlebar">
        <div className="module-preview__title">
          <span>
            <ItemIcon size={21} />
          </span>
          <div>
            <h2>{uiLabel("Registros recientes")}</h2>
            <p>{uiLabel("Vista ilustrativa del formato de registros.")}</p>
          </div>
        </div>
        <span className="demo-label">{uiLabel("Vista ilustrativa")}</span>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewRows[id].map((row) => (
              <tr key={row[0]}>
                {row.map((cell, index) => (
                  <td key={cell}>
                    {index === row.length - 1 ? (
                      <span className="badge badge--neutral">{cell}</span>
                    ) : (
                      cell
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="module-placeholder">
        <FileClock size={19} />
        <div>
          <strong>{uiLabel("Módulo preparado para la siguiente etapa.")}</strong>
          <span>{uiLabel("Las operaciones completas se incorporarán en los siguientes incrementos.")}</span>
        </div>
      </div>
    </section>
  );
}

function Application({
  archivalRecords,
  currentUser,
  loans,
  onLogout,
  onSettings,
  onChangePassword,
  onLoansChange,
  onRecordsChange,
  onRolePermissionsChange,
  onStartPresentation,
  onStartProjectIntro,
  onTransfersChange,
  onUsersChange,
  transfers,
  users,
  rolePermissions,
  recordsLoadError,
}: {
  archivalRecords: ArchivalRecord[];
  recordsLoadError: string;
  currentUser: UserRecord;
  loans: ArchivalLoan[];
  onSettings: () => void;
  onLogout: () => void;
  onChangePassword: () => void;
  onLoansChange: (loans: ArchivalLoan[]) => void;
  onRecordsChange: (records: ArchivalRecord[]) => void;
  onRolePermissionsChange: (permissions: Record<Role, string[]>) => void;
  onStartPresentation: () => void;
  onStartProjectIntro: () => void;
  onTransfersChange: (transfers: DocumentaryTransfer[]) => void;
  onUsersChange: (users: UserRecord[]) => void;
  transfers: DocumentaryTransfer[];
  users: UserRecord[];
  rolePermissions: Record<Role, string[]>;
}) {
  const uiLabel = useLocalizedLabels();
  const t = useInterfaceText();
  const preferences = useWorkspacePreferences();
  const [active, setActive] = useState<ModuleId>("inicio");
  const [manualOpen, setManualOpen] = useState(false);
  const [role, setRole] = useState<Role>(currentUser.roles[0]);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [profileLoanFolio,setProfileLoanFolio] = useState("");
  const [folioNavigation,setFolioNavigation] = useState(0);
  const [profileActivity,setProfileActivity] = useState<ProfileActivityView | null>(null);
  const loanRevision = useLiveRevision("loans");
  const [personalLoans,setPersonalLoans] = useState<PersonalLoan[]>([]);
  useEffect(() => {
    let alive = true;
    const refresh = () => homeApi.personalLoans().then(items => { if (alive) setPersonalLoans(items); })
      .catch(error => console.error("No fue posible consultar tus préstamos:",error));
    void refresh();
    return () => { alive = false; };
  },[currentUser.id, loanRevision]);
  const currentPermissions = rolePermissions[role];
  const allowed = useMemo(
    () =>
      moduleOrder.filter(
        (id) => roleAccess[id].includes(role) && hasModulePermission(id, role, currentPermissions),
      ),
    [currentPermissions, role],
  );

  useEffect(() => {
    if (!currentUser.roles.includes(role)) {
      setRole(currentUser.roles[0]);
      setActive("inicio");
      return;
    }
    if (!allowed.includes(active)) setActive("inicio");
  }, [active, allowed, currentUser.roles, role]);

  const [loanSummaries, setLoanSummaries] = useState<LoanSummary[]>([]);
  const [loansLoading, setLoansLoading] = useState(false);
  const [loansError, setLoansError] = useState("");
  const [loanRetry, setLoanRetry] = useState(0);
  const canListLoans = allowed.includes("prestamos") && !currentUser.mustChangePassword;
  const homeLoans = active === "prestamos" && !loansLoading && !loansError ? loans : loanSummaries;

  useEffect(() => {
    if (!canListLoans) {
      setLoanSummaries([]);
      return;
    }
    let current = true;
    loanApi.summaries().then(items => { if (current) setLoanSummaries(items); })
      .catch(error => { if (current) console.error("No se pudo cargar el resumen de préstamos:", error); });
    return () => { current = false; };
  }, [canListLoans, currentUser.id, loanRevision]);

  useEffect(() => {
    if (active !== "prestamos" || !canListLoans) return;
    setLoansLoading(true);
    setLoansError("");
    return () => setLoansLoading(false);
  }, [active, canListLoans, currentUser.id, loanRetry]);

  useEffect(() => {
    if (active !== "prestamos" || !canListLoans) return;
    let current = true;
    loanApi.list().then(items => {
      if (current) { onLoansChange(items); setLoansError(""); }
    }).catch(error => {
      if (current) setLoansError(error instanceof Error ? error.message : "No se pudieron cargar los préstamos.");
    }).finally(() => { if (current) setLoansLoading(false); });
    return () => { current = false; };
  }, [active, canListLoans, currentUser.id, loanRetry, loanRevision, onLoansChange]);

  const refreshHomeEvents = async () => {
    if (currentUser.mustChangePassword) return;
    const operations: Promise<unknown>[] = [];
    if (currentUser.roles.some(r => r === "Personal de área" || r === "Encargado de área" || r === "Administrador / Coordinador"))
      operations.push(transferApi.list().then(onTransfersChange));
    if (canListLoans) operations.push(loanApi.summaries().then(setLoanSummaries));
    const results = await Promise.allSettled(operations);
    results.forEach(result => { if (result.status === "rejected") console.error("No fue posible actualizar avisos:", result.reason); });
  };
  const navigate = (id: ModuleId) => {
    if (allowed.includes(id)) {
      setManualOpen(false);
      setGlobalQuery("");
      setActive(id);
      if (id === "inicio") void refreshHomeEvents();
    }
  };
  const openSearchResult = (record: ArchivalRecord) => {
    const target: ModuleId = record.stage === "Archivo de concentración" ? "concentracion" : "tramite";
    if (!allowed.includes(target)) return;
    setManualOpen(false);
    setGlobalQuery(record.recordNumber);
    setActive(target);
  };

  const openFolio = (module: "transferencias" | "prestamos" | "bajas" | "tramite", folio: string) => {
    if (!allowed.includes(module)) return;
    setManualOpen(false);
    setGlobalQuery(folio);
    setFolioNavigation(value => value + 1);
    setActive(module);
  };
  const changeRole = (next: Role) => {
    setRole(next);
    if (!roleAccess[active].includes(next)) setActive("inicio");
  };

  const moduleFallback = (
    <div className="surface module-loading" role="status">
      <span className="loader" />{uiLabel("Cargando módulo…")}</div>
  );

  return (
    <div className={`app-shell ${collapsed ? "app-shell--collapsed" : ""}`}>
      <Sidebar
        active={active}
        allowed={allowed}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onCollapse={() => setCollapsed((current) => !current)}
        onLogout={onLogout}
        onMobileClose={() => setMobileOpen(false)}
        onNavigate={navigate}
      />
      {profileActivity && <ProfileActivityDialog key={profileActivity} view={profileActivity} targetFolio={profileLoanFolio} user={currentUser} role={role}
        permissions={currentPermissions} allowed={allowed} records={archivalRecords} transfers={transfers}
        onClose={() => { setProfileLoanFolio(""); setProfileActivity(null); }}
        onOpenNotice={notice => {
          const folio = notice.targetFolio || notice.detail.split(" · ")[0];
          if (notice.id.startsWith("requester-")) {
            setProfileLoanFolio(folio);
            setProfileActivity("loans");
          } else {
            setProfileActivity(null);
            if (notice.module === "transferencias" || notice.module === "prestamos") openFolio(notice.module, folio);
            else navigate(notice.module);
          }
        }}
        onOpenTransfer={folio => { setProfileActivity(null); openFolio("transferencias",folio); }}
        onOpenRecord={record => { setProfileActivity(null); openSearchResult(record); }} />}
      <div className="app-main" data-reduce-motion={preferences.reduceMotion}>
        <Header
          onSettings={onSettings}
          active={active}
          onProfileActivity={view => { setProfileActivity(view); void refreshHomeEvents(); }}
          onChangePassword={onChangePassword}
          onLogout={onLogout}
          onMenu={() => {
            setCollapsed(false);
            setMobileOpen(true);
          }}
          onRoleChange={changeRole}
          role={role}
          user={currentUser}
          records={archivalRecords}
          transfers={transfers}
          loans={homeLoans}
          allowed={allowed}
          onNavigate={navigate}
          onSearchRecord={openSearchResult}
          onSearchFolio={openFolio}
          onRefresh={refreshHomeEvents}
          manualOpen={manualOpen}
          onManual={() => setManualOpen(open => !open)}
        />
        <main className={manualOpen ? "workspace workspace--manual" : "workspace"}
          style={preferences.textSize === 100 ? undefined : { zoom: preferences.textSize / 100 }}>
          {active !== "tramite" &&
            active !== "concentracion" &&
            active !== "transferencias" &&
            active !== "prestamos" &&
            active !== "inventarios" &&
            active !== "bajas" && (
              <div className="page-intro">
                <div>
                  <h2>{t(modules[active].label,englishModules[active][0])}</h2>
                  <p>{t(modules[active].description,englishModules[active][2])}</p>
                </div>
                {active === "administracion" && (
                  <span className="access-chip">
                    <ShieldCheck size={15} />
                    {t("Acceso de administrador","Administrator access")}
                  </span>
                )}
              </div>
            )}
          {active === "inicio" ? (
            <HomeDashboard user={currentUser} role={role} allowedModules={allowed} onNavigate={navigate}
                onOpenFolio={openFolio} onOpenInventory={folio => openFolio("tramite", folio)}
                transfers={transfers} personalLoans={personalLoans} staffLoans={homeLoans} permissions={currentPermissions}
                onOpenDisposal={id => openFolio("bajas", id)}
                onOpenLoans={() => setProfileActivity("loans")} records={archivalRecords} />
          ) : active === "tramite" ? (
            <Suspense fallback={moduleFallback}>
              <RecordsPanel
                key={"tramite-"+role+"-"+globalQuery}
                initialSearch={globalQuery}
                loadError={recordsLoadError}
                onRecordsChange={onRecordsChange}
                records={archivalRecords}
                role={role}
                permissions={currentPermissions}
                protectedRecordIds={
                  new Set(
                    transfers
                      .filter((transfer) => !["Cancelada","Con observaciones"].includes(transfer.status))
                      .flatMap((transfer) => transfer.recordIds),
                  )
                }
                user={currentUser}
              />
            </Suspense>
          ) : active === "concentracion" ? (
            <Suspense fallback={moduleFallback}>
              <ConcentrationPanel
                key={"concentracion-"+globalQuery}
                initialSearch={globalQuery}
                currentUser={currentUser}
                onRecordsChange={onRecordsChange}
                records={archivalRecords}
                role={role}
                permissions={currentPermissions}
              />
            </Suspense>
          ) : active === "transferencias" ? (
            <Suspense fallback={moduleFallback}>
              <TransfersPanel
                key={"transferencias-"+globalQuery+"-"+folioNavigation}
                initialSearch={globalQuery}
                currentUser={currentUser}
                onRecordsChange={onRecordsChange}
                onTransfersChange={onTransfersChange}
                records={archivalRecords}
                role={role}
                permissions={currentPermissions}
                transfers={transfers}
                users={users}
              />
            </Suspense>
          ) : active === "prestamos" ? loansLoading ? moduleFallback : loansError ? (
            <div className="surface p-4">
              <p role="alert">{loansError}</p>
              <button type="button" className="button button--secondary" onClick={() => setLoanRetry(value => value + 1)}>{uiLabel("Reintentar")}</button>
            </div>
          ) : (
            <Suspense fallback={moduleFallback}>
              <LoansPanel
                key={"prestamos-"+globalQuery+"-"+folioNavigation}
                initialSearch={globalQuery}
                currentUser={currentUser}
                loans={loans}
                onLoansChange={items => {
                  onLoansChange(items);
                  setLoanSummaries(items.map(({id,folio,status,expectedReturnDate}) => ({id,folio,status,expectedReturnDate})));
                }}
                onRecordsChange={onRecordsChange}
                records={archivalRecords}
                role={role}
                permissions={currentPermissions}
              />
            </Suspense>
          ) : active === "inventarios" ? (
            <Suspense fallback={moduleFallback}>
              <InventoriesPanel currentUser={currentUser} role={role} />
            </Suspense>
          ) : active === "bajas" ? (
            <Suspense fallback={moduleFallback}>
              <DisposalsPanel key={globalQuery} initialProposalId={globalQuery} currentUser={currentUser} role={role} onDischarged={ids => {
                const discharged = new Set(ids);
                onRecordsChange(archivalRecords.filter(record => !discharged.has(record.id)));
              }} />
            </Suspense>
          ) : active === "control-area" && role === "Encargado de área" ? (
            <Suspense fallback={moduleFallback}><AreaControlPanel mode="area"/></Suspense>
          ) : active === "administracion" &&
            role === "Administrador / Coordinador" &&
            currentPermissions.includes("manage-users") ? (
            <Suspense fallback={moduleFallback}>
              <AdminPanel
                onStartPresentation={onStartPresentation}
                onStartProjectIntro={onStartProjectIntro}
                onRolePermissionsChange={onRolePermissionsChange}
                onUsersChange={onUsersChange}
                rolePermissions={rolePermissions}
                users={users}
              />
            </Suspense>
          ) : (
            <ModulePreview id={active as Exclude<ModuleId, "inicio" | "administracion" | "control-area" | "bajas">} />
          )}
          {manualOpen && (
            <UserManualPanel key={role} role={role} modules={allowed} permissions={currentPermissions}
              onClose={() => setManualOpen(false)} />
          )}
          <GuidedTour key={manualOpen ? "manual" : active} module={manualOpen ? "manual" : active} role={role} />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const uiLabel = useLocalizedLabels();
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [archivalRecords, setArchivalRecords] = useState<ArchivalRecord[]>([]);
  const [recordsLoadError, setRecordsLoadError] = useState("");
  const [loans, setLoans] = useState<ArchivalLoan[]>([]);
  const [transfers, setTransfers] = useState<DocumentaryTransfer[]>([]);
  const [rolePermissions, setRolePermissions] = useState(initialRolePermissions);
  const [currentUser, setCurrentUser] = useState<UserRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [voluntaryPasswordOpen, setVoluntaryPasswordOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState<"demo" | "intro" | null>(null);
  const presentationOpen = presentationMode !== null;

  useEffect(() => {
    let mounted = true;
    authApi.me().then((user) => {
      if (!mounted) return;
      setCurrentUser(user);
      setUsers([user]);
    }).catch(() => {
      if (mounted) setCurrentUser(null);
    }).finally(() => { if (mounted) setAuthLoading(false); });
    return () => { mounted = false; };
  }, []);

  const liveUserId = !presentationOpen && currentUser && !currentUser.mustChangePassword ? currentUser.id : undefined;
  useLiveConnection(liveUserId);
  const recordsRevision = useLiveRevision("records");
  const catalogRevision = useLiveRevision("catalog");
  const transferRevision = useLiveRevision("transfers");
  const usersRevision = useLiveRevision("users");
  const roles = currentUser?.roles.join(",");
  const canTramite = !!currentUser?.roles.some(role =>
    role === "Personal de área" || role === "Encargado de área" || role === "Administrador / Coordinador");
  const canManageUsers = currentUser?.roles.includes("Administrador / Coordinador");
  useEffect(() => {
    if (presentationOpen && (!canManageUsers || currentUser?.mustChangePassword)) setPresentationMode(null);
  }, [presentationOpen, canManageUsers, currentUser?.mustChangePassword]);

  useEffect(() => {
    if (presentationOpen) return;
    if (!liveUserId) {
      setRolePermissions(initialRolePermissions);
      return;
    }
    let alive = true;
    usersApi.interfacePermissions()
      .then(matrix => {
        if (!alive) return;
        const next = matrix ?? initialRolePermissions;
        setRolePermissions(current => rolesMatch(current, next) ? current : next);
      })
      .catch(error => console.error("No se pudieron consultar los permisos de interfaz:", error));
    return () => { alive = false; };
  }, [liveUserId, usersRevision, presentationOpen]);

  useEffect(() => {
    if (!liveUserId || !canManageUsers) return;
    let alive = true;
    usersApi.list().then(list => { if (alive) setUsers(list); })
      .catch(error => console.error("No se pudieron actualizar los usuarios:", error));
    return () => { alive = false; };
  }, [liveUserId, canManageUsers, usersRevision]);

  useEffect(() => {
    if (!liveUserId || !usersRevision) return;
    let alive = true;
    authApi.me().then(user => {
      if (alive) setCurrentUser(previous => previous?.id === user.id &&
        JSON.stringify(previous) === JSON.stringify(user) ? previous : user);
    }).catch(error => console.error("No se pudo actualizar la sesión:", error));
    return () => { alive = false; };
  }, [liveUserId, usersRevision]);

  useEffect(() => {
    if (!liveUserId) return;
    let alive = true;
    Promise.all([tramiteApi.catalog(), areasApi.list()]).then(([catalog, activeAreas]) => {
      if (!alive) return;
      setCadidoCatalog(catalog.sections, catalog.series);
      setAreasCatalog(activeAreas);
      // Las opciones de los formularios se obtienen de estos catálogos compartidos.
      setArchivalRecords(records => [...records]);
    }).catch(error => console.error("No se pudieron actualizar los catálogos:", error));
    return () => { alive = false; };
  }, [liveUserId, roles, catalogRevision]);

  useEffect(() => {
    if (!liveUserId) return;
    let alive = true;
    Promise.all([
      canTramite ? tramiteApi.list() : Promise.resolve([] as ArchivalRecord[]),
      concentrationApi.list(),
    ]).then(([tramite, concentracion]) => {
      if (!alive) return;
      setArchivalRecords([...tramite.filter(record => record.stage !== "Archivo de concentración"), ...concentracion]);
      setRecordsLoadError("");
    }).catch(error => {
      if (alive) setRecordsLoadError(error instanceof Error ? error.message : "No fue posible consultar los archivos.");
    });
    return () => { alive = false; };
  }, [liveUserId, roles, canTramite, recordsRevision]);

  useEffect(() => {
    if (!liveUserId) return;
    if (!canTramite) { setTransfers([]); return; }
    let alive = true;
    transferApi.list().then(list => { if (alive) setTransfers(list); })
      .catch(error => console.error("No se pudieron actualizar las transferencias:", error));
    return () => { alive = false; };
  }, [liveUserId, roles, canTramite, transferRevision]);

  const logout = async () => {
    try { await authApi.logout(); }
    catch (error) { console.error("Error de cierre de sesión:",error); }
    setCurrentUser(null);
    setUsers([]);
    setArchivalRecords([]);
    setLoans([]);
    setTransfers([]);
    setRecordsLoadError("");
    setVoluntaryPasswordOpen(false);
  };

  // La presentación desmonta la interfaz operativa y el registro de inactividad.
  // Los datos de ejemplo nunca se entregan a los estados reales de App.
  if (presentationOpen && currentUser?.roles.includes("Administrador / Coordinador") && !currentUser.mustChangePassword) {
    if (presentationMode === "intro") return <ProjectIntroHost onExit={() => setPresentationMode(null)} onDemo={() => setPresentationMode("demo")} />;
    return <PresentationHost onExit={() => setPresentationMode(null)} renderSidebar={(active, allowed, collapsed) =>
      <Sidebar active={active} allowed={allowed} collapsed={collapsed} mobileOpen={false}
        onCollapse={() => {}} onLogout={() => {}} onMobileClose={() => {}} onNavigate={() => {}} />
    } />;
  }
  if (authLoading) return <main className="login"><p style={{padding:"3rem"}}>{uiLabel("Verificando sesión...")}</p></main>;
  return currentUser ? (
    <>
      <IdleScreen key={currentUser.id} onLogout={logout}/>
      {!currentUser.mustChangePassword && (
        <WorkspacePreferencesProvider key={currentUser.id} userId={currentUser.id}>
          {onSettings => <Application
          onSettings={onSettings}
          archivalRecords={archivalRecords}
          recordsLoadError={recordsLoadError}
          currentUser={currentUser}
          loans={loans}
          onLogout={logout}
          onChangePassword={() => setVoluntaryPasswordOpen(true)}
          onLoansChange={setLoans}
          onRecordsChange={setArchivalRecords}
          onRolePermissionsChange={setRolePermissions}
          onStartPresentation={() => setPresentationMode("demo")}
          onStartProjectIntro={() => setPresentationMode("intro")}
          onTransfersChange={setTransfers}
          onUsersChange={setUsers}
          transfers={transfers}
          users={users}
          rolePermissions={rolePermissions}
          />}
        </WorkspacePreferencesProvider>
      )}
      {currentUser.mustChangePassword && (
        <MandatoryPasswordChange
          onLogout={logout}
          onComplete={async (current,next) => {
            const user = await authApi.changePassword(current,next);
            setCurrentUser(user);
            setUsers((all)=>all.map(u=>u.id===user.id?user:u));
          }}
          user={currentUser}
        />
      )}
      {voluntaryPasswordOpen && !currentUser.mustChangePassword && (
        <VoluntaryPasswordChange
          onCancel={() => setVoluntaryPasswordOpen(false)}
          onComplete={async (current,next) => {
            const user = await authApi.changePassword(current,next);
            setCurrentUser(user);
            setUsers((all)=>all.map(u=>u.id===user.id?user:u));
            setVoluntaryPasswordOpen(false);
          }}
          user={currentUser}
        />
      )}
    </>
  ) : (
    <Login onLogin={(user) => {
      setArchivalRecords([]);
      setLoans([]);
      setTransfers([]);
      setRecordsLoadError("");
      setUsers([user]);
      setCurrentUser(user);
    }} />
  );
}
