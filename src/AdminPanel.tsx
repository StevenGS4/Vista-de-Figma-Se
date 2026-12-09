import { createPortal } from "react-dom";
import "./googleAccess.css";
import {googleAccessApi,type GoogleAccount} from "./api";
import { useConfirmAction } from "./useConfirmAction";
import { useLocalizedLabels } from "./interfaceLabels";
import { useLiveRevision } from "./liveEvents";
import "./userPresence.css";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { homeApi, usersApi, transferApi, type SessionActivityPeriod, type UserPresence } from "./api";
import SystemPanel from "./SystemPanel";
import AdminInformationAccess from "./AdminInformationAccess";
import AdminPhysicalLayout from "./AdminPhysicalLayout";
import AreaControlPanel from "./AreaControlPanel";
import AdminTramiteInfoPanel from "./AdminTramiteInfoPanel";
import AdminCadidoPanel from "./AdminCadidoPanel";
import AdminAreasPanel from "./AdminAreasPanel";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  Filter,
  FlaskConical,
  Network,
  KeyRound,
  LockKeyhole,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  Users,
  X,
} from "lucide-react";
import {
  Role,
  UserRecord,
  UserStatus,
  areaName,
  areas,
  fullName,
  permissions,
  roles,
} from "./data";

type AdminTab = "users" | "areas" | "permissions" | "activity" | "physical-layout" | "information-access" | "transfer-tests" | "new-cadido" | "tramite-info" | "system";
type AdminView = "list" | "form" | "detail";
type FieldErrors = Partial<Record<keyof UserFormState | "roles", string>>;

type UserFormState = {
  title: string;
  firstName: string;
  paternalName: string;
  maternalName: string;
  email: string;
  areaId: string;
  password: string;
  confirmPassword: string;
  roles: Role[];
  status: UserStatus;
};

const emptyForm: UserFormState = {
  title: "",
  firstName: "",
  paternalName: "",
  maternalName: "",
  email: "",
  areaId: "",
  password: "",
  confirmPassword: "",
  roles: [],
  status: "Activo",
};

function Button({
  children,
  className = "",
  onClick,
  type = "button",
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit";
}) {
  return (
    <button className={`button ${className}`} onClick={onClick} type={type}>
      {children}
    </button>
  );
}

function StatusBadge({ status }: { status: UserStatus }) {
  const uiLabel = useLocalizedLabels();
  return (
    <span className={`badge badge--${status === "Activo" ? "active" : "inactive"}`}>
      <span />
      {uiLabel(status)}
    </span>
  );
}

function UserForm({
  editing,
  onCancel,
  onSave,
  saveError,
  isSaving,
  onErrorClear,
  users,
}: {
  editing: UserRecord | null;
  onCancel: () => void;
  onSave: (user: UserRecord, googleAccess?: {email:string;reason:string;enabled:true}) => void;
  saveError: string;
  isSaving: boolean;
  onErrorClear: () => void;
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [form, setForm] = useState<UserFormState>(
    editing
      ? {
          title: editing.title ?? "",
          firstName: editing.firstName,
          paternalName: editing.paternalName,
          maternalName: editing.maternalName,
          email: editing.email,
          areaId: editing.areaId,
          password: "",
          confirmPassword: "",
          roles: editing.roles,
          status: editing.status,
        }
      : emptyForm,
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [resetPassword, setResetPassword] = useState(false);
  const changeCredentials = !editing || resetPassword;
  const [googleOpen,setGoogleOpen]=useState(false),[googleEnabled,setGoogleEnabled]=useState(false),[googleEmail,setGoogleEmail]=useState(''),[googleReason,setGoogleReason]=useState(''),[googleFormError,setGoogleFormError]=useState('');

  const update = <K extends keyof UserFormState>(field: K, value: UserFormState[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    onErrorClear();
  };

  const toggleRole = (role: Role) => {
    update(
      "roles",
      form.roles.includes(role)
        ? form.roles.filter((item) => item !== role)
        : [...form.roles, role],
    );
    setErrors((current) => ({ ...current, roles: undefined }));
  };

  const validate = () => {
    const next: FieldErrors = {};
    if (!form.firstName.trim()) next.firstName = "Ingresa el nombre.";
    if (!form.paternalName.trim()) next.paternalName = "Ingresa el apellido paterno.";
    if (!form.email.trim()) next.email = "Ingresa el correo electrónico.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email))
      next.email = "Ingresa un correo válido.";
    else if (
      users.some(
        (user) =>
          user.email.toLowerCase() === form.email.trim().toLowerCase() && user.id !== editing?.id,
      )
    )
      next.email = "Este correo ya está registrado.";
    if (!form.roles.length) next.roles = "Selecciona al menos un rol.";
    if (changeCredentials) {
      if (form.password.length < 8 || form.password.length > 128 || !/[A-Z]/.test(form.password) ||
          !/[a-z]/.test(form.password) || !/[0-9]/.test(form.password))
        next.password = "La contraseña debe tener entre 8 y 128 caracteres, mayúscula, minúscula y número.";
      if (form.password !== form.confirmPassword)
        next.confirmPassword = "Las contraseñas no coinciden.";
    }
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isSaving || !validate()) return;
    setGoogleFormError('');
    const address=(googleEmail.trim()||form.email.trim()).toLowerCase();
    if(!editing&&googleEnabled&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)||!googleReason.trim())){setGoogleFormError('Indica un correo Google válido y el motivo de autorización.');setGoogleOpen(true);return;}
    onSave({
      id: editing?.id ?? `USR-${String(users.length + 1).padStart(3, "0")}`,
      title: form.title.trim(),
      firstName: form.firstName.trim(),
      paternalName: form.paternalName.trim(),
      maternalName: form.maternalName.trim(),
      email: form.email.trim().toLowerCase(),
      areaId: form.areaId,
      roles: form.roles,
      status: form.status,
      password: changeCredentials ? form.password : "",
      mustChangePassword: changeCredentials ? true : (editing?.mustChangePassword ?? true),
    }, !editing&&googleEnabled?{email:address,reason:googleReason.trim(),enabled:true}:undefined);
  };

  return (
    <div className="admin-form-page" data-admin-tour-screen="user-form">
      <button className="text-button" onClick={onCancel}>
        <ArrowLeft size={17} />{uiLabel("Volver al listado")}</button>
      <div className="surface form-surface">
        <div className="surface-heading">
          <div className="heading-icon">
            <UserCog size={22} />
          </div>
          <div>
            <h2>{editing ? "Editar usuario" : uiLabel("Registrar usuario")}</h2>
            <p>
              {editing
                ? "Actualiza la información autorizada y los roles asignados."
                : "Captura la información de la nueva cuenta institucional."}
            </p>
          </div>
        </div>

        <form onSubmit={submit}>
          {saveError && (
            <div className="inline-notice" role="alert" aria-live="assertive" style={{marginBottom: 20}}>
              <span><strong>{uiLabel("No se pudo guardar el usuario.")}</strong> {saveError}</span>
            </div>
          )}
          <div className="form-section" data-admin-tour-section="identity">
            <div className="form-section__title">
              <span>01</span>
              <div>
                <h3>{uiLabel("Información personal")}</h3>
                <p>{uiLabel("Datos de identificación de la persona usuaria.")}</p>
              </div>
            </div>
            <div className="form-grid">
              <FormField label={uiLabel("Título o cargo antes del nombre")}>
                <input value={form.title} maxLength={120} onChange={event=>update("title",event.target.value)}
                  placeholder={uiLabel("Ej. Lic., Dra., Mtro., Ing. o Jefe de Despacho")} />
              </FormField>
              <FormField label={uiLabel("Nombre")} error={errors.firstName} required>
                <input
                  onChange={(event) => update("firstName", event.target.value)}
                  placeholder={uiLabel("Ej. María Elena")}
                  value={form.firstName}
                />
              </FormField>
              <FormField label={uiLabel("Apellido paterno")} error={errors.paternalName} required>
                <input
                  onChange={(event) => update("paternalName", event.target.value)}
                  placeholder={uiLabel("Ej. Hernández")}
                  value={form.paternalName}
                />
              </FormField>
              <FormField label={uiLabel("Apellido materno")} error={errors.maternalName}>
                <input
                  onChange={(event) => update("maternalName", event.target.value)}
                  placeholder={uiLabel("Ej. García")}
                  value={form.maternalName}
                />
              </FormField>
              <FormField label={uiLabel("Correo electrónico")} error={errors.email} required>
                <input
                  onChange={(event) => update("email", event.target.value)}
                  placeholder="nombre@semarnat.gob.mx"
                  type="email"
                  value={form.email}
                />
              </FormField>
            </div>
          </div>

          <div className="form-section" data-admin-tour-section="access">
            <div className="form-section__title">
              <span>02</span>
              <div>
                <h3>{uiLabel("Adscripción y acceso")}</h3>
                <p>{uiLabel("Área, estado y credenciales de la cuenta.")}</p>
              </div>
            </div>
            <div className="form-grid">
              <FormField label={uiLabel("Área administrativa")} error={errors.areaId}>
                <select
                  onChange={(event) => update("areaId", event.target.value)}
                  value={form.areaId}
                >
                  <option value="">{uiLabel("Sin área")}</option>
                  {form.areaId && !areas.some(area=>area.id===form.areaId) && <option value={form.areaId}>{form.areaId} (inactiva)</option>}
                  {areas.map((area) => (
                    <option key={area.id} value={area.id}>
                      {area.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={uiLabel("Estado de la cuenta")} required>
                <select
                  onChange={(event) => update("status", event.target.value as UserStatus)}
                  value={form.status}
                >
                  <option value="Activo">{uiLabel("Activo")}</option>
                  <option value="Inactivo">{uiLabel("Inactivo")}</option>
                </select>
              </FormField>
              {editing && (
                <label className="google-access-check" style={{gridColumn:"1 / -1"}}>
                  <input type="checkbox" checked={resetPassword} disabled={isSaving} onChange={event => {
                    setResetPassword(event.target.checked);
                    setForm(current => ({...current,password:"",confirmPassword:""}));
                    setErrors(current => ({...current,password:undefined,confirmPassword:undefined}));
                    onErrorClear();
                  }} />
                  <span><strong>{uiLabel("Restablecer contraseña")}</strong><small>{uiLabel("Asigna una nueva contraseña temporal sin conocer la anterior.")}</small></span>
                </label>
              )}
              {changeCredentials && (
                <>
                  <FormField label={uiLabel(editing ? "Nueva contraseña temporal" : "Contraseña")} error={errors.password} required>
                    <input
                      onChange={(event) => update("password", event.target.value)}
                      placeholder={uiLabel("8 caracteres, mayúscula, minúscula y número")}
                      type="password"
                      autoComplete="new-password"
                      value={form.password}
                    />
                  </FormField>
                  <FormField label={uiLabel("Confirmar contraseña")} error={errors.confirmPassword} required>
                    <input
                      onChange={(event) => update("confirmPassword", event.target.value)}
                      placeholder={uiLabel("Repite la contraseña")}
                      type="password"
                      autoComplete="new-password"
                      value={form.confirmPassword}
                    />
                  </FormField>
                </>
              )}
            </div>
            {editing && (
              <div className="inline-notice">
                <KeyRound size={18} />
                <span>
                  <strong>{uiLabel("La contraseña actual permanece protegida.")}</strong> {uiLabel(resetPassword ? "Al guardar, se cerrarán las sesiones activas y el usuario deberá cambiar la contraseña temporal en su próximo acceso." : "Si no marcas Restablecer contraseña, se conserva la contraseña existente.")}</span>
              </div>
            )}
          </div>

          <div className="form-section" data-admin-tour-section="roles">
            <div className="form-section__title">
              <span>03</span>
              <div>
                <h3>{uiLabel("Roles autorizados")}</h3>
                <p>{uiLabel("Una persona puede disponer de más de un rol.")}</p>
              </div>
            </div>
            <div className="role-options">
              {roles.map((role) => (
                <label className={form.roles.includes(role) ? "is-checked" : ""} key={role}>
                  <input
                    checked={form.roles.includes(role)}
                    onChange={() => toggleRole(role)}
                    type="checkbox"
                  />
                  <span className="check-control">
                    {form.roles.includes(role) && <Check size={14} />}
                  </span>
                  <span>
                    <strong>{role}</strong>
                    <small>
                      {role === "Personal de área"
                        ? "Registro y consulta de expedientes de su área."
                        : role === "Encargado de área"
                          ? "Supervisión de inventarios y transferencias de su área."
                          : role === "Encargado de préstamos / Control archivístico"
                            ? "Resguardo, préstamos y devoluciones documentales."
                            : "Administración, revisión y coordinación institucional."}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            {errors.roles && <p className="field-error">{errors.roles}</p>}
          </div>

          {!editing && <div className="form-section google-access-section" data-admin-tour-section="google">
            <div className="form-section__title"><span>04</span><div><h3>Método de acceso</h3><p>Normal por defecto. Google es opcional.</p></div></div>
            <div className="google-access-card">
              <div className="google-access-header">
                <div className="google-access-heading"><ShieldCheck size={20}/><div><strong>Acceso con Google</strong><small>Autorización individual de la cuenta</small></div></div>
                <span className="google-access-status" data-enabled={googleEnabled}>{googleEnabled ? "Normal y Google" : "Normal"}</span>
                <button type="button" className="button button--secondary google-access-toggle" data-google-tour="configure" aria-expanded={googleOpen} onClick={()=>setGoogleOpen(v=>!v)}>{googleOpen ? "Ocultar configuración" : "Configurar cuenta Google"}<ChevronRight size={16}/></button>
              </div>
              {googleOpen && <div className="google-access-body">
                <label className="google-access-check"><input type="checkbox" data-google-tour="enable" checked={googleEnabled} onChange={e=>{if(e.target.checked&&!googleEmail.trim())setGoogleEmail(form.email.trim());setGoogleEnabled(e.target.checked);}}/><span><strong>Permitir acceso con Google</strong><small>El acceso normal con contraseña permanece habilitado.</small></span></label>
                {googleEnabled && <><div className="google-access-fields">
                  <label className="form-field"><span>Correo Google autorizado <span aria-hidden="true">*</span></span><input data-google-tour="email" type="email" value={googleEmail} placeholder={form.email||"Correo registrado"} onChange={e=>setGoogleEmail(e.target.value)}/><small>Autocompletado con el correo registrado. Puedes corregirlo.</small></label>
                  <label className="form-field"><span>Motivo de autorización <span aria-hidden="true">*</span></span><textarea data-google-tour="reason" rows={3} maxLength={500} placeholder="Escribe la justificación de la autorización" value={googleReason} onChange={e=>setGoogleReason(e.target.value)}/><small className="google-access-count">{googleReason.length}/500 caracteres</small></label>
                </div><div className="google-access-note"><LockKeyhole size={15}/><span>En el primer acceso, normal o Google, el usuario deberá cambiar la contraseña temporal de SEMARNAT. No se solicita la contraseña de Google.</span></div></>}
              </div>}
            </div>
            {googleFormError&&<p className="field-error" role="alert">{googleFormError}</p>}
          </div>}
          <div className="form-actions">
            <Button className="button--secondary" onClick={onCancel}>{uiLabel("Cancelar")}</Button>
            <button className="button button--primary" type="submit" disabled={isSaving} aria-busy={isSaving}>
              <Check size={17} />
              {isSaving ? "Guardando..." : editing ? "Guardar cambios" : uiLabel("Registrar usuario")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function FormField({
  children,
  error,
  label,
  required,
}: {
  children: React.ReactNode;
  error?: string;
  label: string;
  required?: boolean;
}) {
  const uiLabel = useLocalizedLabels();
  return (
    <label className={`form-field ${error ? "has-error" : ""}`}>
      <span>
        {label}
        {required && <b>*</b>}
      </span>
      {children}
      {error && <small className="field-error">{uiLabel(error)}</small>}
    </label>
  );
}

function formatObservedDuration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const remainder = seconds % 60;
  return [hours && hours + " h", minutes && minutes + " min", remainder + " s"].filter(Boolean).join(" ");
}

function UserDetail({
  onBack,
  onEdit,
  onPermissions,
  user,
}: {
  onBack: () => void;
  onEdit: () => void;
  onPermissions: () => void;
  user: UserRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const [periods,setPeriods] = useState<SessionActivityPeriod[]>([]);
  const [activityError,setActivityError] = useState("");
  const [activityLoading,setActivityLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setActivityLoading(true);
    setActivityError("");
    homeApi.sessionActivity(String(user.id)).then(rows => { if(active)setPeriods(rows); })
      .catch(() => { if(active)setActivityError("No se pudo consultar la actividad de sesión."); })
      .finally(() => { if(active)setActivityLoading(false); });
    return () => { active = false; };
  }, [user.id]);

  return (
    <div className="admin-form-page admin-user-detail" data-admin-tour-screen="user-detail">
      <button className="text-button" onClick={onBack}>
        <ArrowLeft size={17} />{uiLabel("Volver al listado")}</button>
      <div className="surface detail-surface">
        <div className="detail-header">
          <div className="detail-avatar">
            {user.firstName.charAt(0)}
            {user.paternalName.charAt(0)}
          </div>
          <div>
            <h2 data-tour-context="Detalle de usuario">{fullName(user)}</h2>
            <p>{user.email}</p>
          </div>
          <StatusBadge status={user.status} />
          <div className="detail-header__actions">
            <Button className="button--secondary" onClick={onPermissions}>
              <ShieldCheck size={17} />{uiLabel("Permisos")}</Button>
            <Button className="button--primary" onClick={onEdit}>
              <Pencil size={17} />{uiLabel("Editar")}</Button>
          </div>
        </div>
        <div className="detail-grid">
          <div>
            <span>{uiLabel("Área administrativa")}</span>
            <strong>{areaName(user.areaId)}</strong>
          </div>
          <div>
            <span>{uiLabel("Estado de cuenta")}</span>
            <strong>{uiLabel(user.status)}</strong>
          </div>
          <div>
            <span>{uiLabel("Correo institucional")}</span>
            <strong>{user.email}</strong>
          </div>
          <div>
            <span>{uiLabel("Roles asignados")}</span>
            <div className="role-tags">
              {user.roles.map((role) => (
                <span key={role}>{role}</span>
              ))}
            </div>
          </div>
        </div>

      </div>
      <section className="surface detail-surface admin-session-activity">
        <div className="records-filter-head"><div>
          <h3>{uiLabel("Actividad de sesión")}</h3>
          <p>{uiLabel("Últimos 100 periodos registrados, en hora de Nayarit.")}</p>
        </div></div>
        {activityLoading ? <p className="p-4" role="status">{uiLabel("Cargando actividad…")}</p>
          : activityError ? <p className="p-4 field-error" role="alert">{activityError}</p>
          : periods.length ? <div className="table-scroll"><table className="data-table">
            <thead><tr><th scope="col">{uiLabel("Tipo de registro")}</th><th scope="col">{uiLabel("Inicio del periodo")}</th>
              <th scope="col">{uiLabel("Última actividad")}</th><th scope="col">{uiLabel("Tiempo observado")}</th></tr></thead>
            <tbody>{periods.map(period => <tr key={period.id}>
              <td><strong>{uiLabel(period.firstInSession ? "Primer registro de la sesión" : "Actividad retomada")}</strong></td>
              <td>{period.startedAt}</td><td>{period.lastActiveAt}</td>
              <td>{period.observedSeconds === 0 ? uiLabel("Una sola marca") : formatObservedDuration(period.observedSeconds)}</td>
            </tr>)}</tbody>
          </table></div> : <p className="p-4">{uiLabel("Aún no hay actividad registrada para esta cuenta.")}</p>}
      </section>
    </div>
  );
}

function PermissionsDialog({
  busy,
  error,
  onClose,
  onSave,
  rolePermissions,
  user,
}: {
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (roles: Role[]) => void;
  rolePermissions: Record<Role, string[]>;
  user: UserRecord;
}) {
  const uiLabel = useLocalizedLabels();
  const [selected, setSelected] = useState<Role[]>(user.roles);
  const effective = useMemo(
    () => new Set(selected.flatMap((role) => rolePermissions[role])),
    [rolePermissions, selected],
  );

  const toggle = (role: Role) =>
    setSelected((current) => {
      if (current.includes(role) && current.length === 1) return current;
      return current.includes(role) ? current.filter((item) => item !== role) : [...current, role];
    });

  return (
    <div className="modal-backdrop" role="presentation">
      <div aria-labelledby="permissions-title" aria-modal="true" className="modal" role="dialog">
        <div className="modal__header">
          <div>
            <span>{uiLabel("Roles del usuario")}</span>
            <h2 id="permissions-title" data-tour-context="Permisos del usuario">{fullName(user)}</h2>
          </div>
          <button aria-label={uiLabel("Cerrar")} className="icon-action" disabled={busy} onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        <div className="modal__body">
          <p className="modal__intro">{uiLabel("Asigna uno o varios roles. Debe quedar al menos uno.")}</p>
          <div className="modal-role-list">
            {roles.map((role) => (
              <label className={selected.includes(role) ? "is-selected" : ""} key={role}>
                <input
                  checked={selected.includes(role)}
                  disabled={busy}
                  onChange={() => toggle(role)}
                  type="checkbox"
                />
                <span className="check-control">
                  {selected.includes(role) && <Check size={14} />}
                </span>
                <span>{role}</span>
              </label>
            ))}
          </div>
          {error && <p className="field-error" role="alert">{uiLabel(error)}</p>}
          <div className="effective-permissions">
            <strong>{uiLabel("Permisos de interfaz (")}{effective.size})</strong>
            <div>
              {permissions.map((permission) => (
                <span
                  className={effective.has(permission.id) ? "is-granted" : ""}
                  key={permission.id}
                >
                  {effective.has(permission.id) ? <Check size={13} /> : <X size={13} />}
                  {permission.label}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="modal__footer">
          <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>{uiLabel("Cancelar")}</button>
          <button type="button" className="button button--primary" disabled={busy || !selected.length}
            onClick={() => onSave(selected)}>
            <Check size={17} />{uiLabel(busy ? "Guardando…" : "Guardar roles")}
          </button>
        </div>
      </div>
    </div>
  );
}

function UsersList({
  onCreate,
  onEdit,
  onPermissions,
  onView,
  users,
}: {
  onCreate: () => void;
  onEdit: (user: UserRecord) => void;
  onPermissions: (user: UserRecord) => void;
  onView: (user: UserRecord) => void;
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [googleAccounts,setGoogleAccounts]=useState<GoogleAccount[]>([]);
  const [googleFilter,setGoogleFilter]=useState("");
  const [presence,setPresence]=useState<Record<string,UserPresence>|null>(null);
  const [presenceFilter,setPresenceFilter]=useState("");
  const [presenceUser,setPresenceUser]=useState<string|null>(null);
  useEffect(()=>{let alive=true;let pending=false;const refresh=async()=>{if(pending)return;pending=true;try{const data=await usersApi.presence();if(alive)setPresence(data);}catch{if(alive)setPresence(null);}finally{pending=false;}};void refresh();const timer=window.setInterval(refresh,15000);return()=>{alive=false;window.clearInterval(timer);};},[]);
  const connection=(id:string)=>presence?presence[id]?.status??"offline":"unknown";
  const connectionLabel=(status:string)=>({online:"En línea",away:"Ausente",offline:"Offline",unknown:"Sin datos"}[status]??"Sin datos");
  const connectionDate=(value:string|null|undefined)=>value?new Intl.DateTimeFormat("es-MX",{timeZone:"America/Mazatlan",dateStyle:"short",timeStyle:"short"}).format(new Date(value)):"Sin registro";
  const [googleUser,setGoogleUser]=useState<UserRecord|null>(null);
  const [googleEmail,setGoogleEmail]=useState(""),[googleReason,setGoogleReason]=useState(""),[googleAllowed,setGoogleAllowed]=useState(false),[googleError,setGoogleError]=useState(""),[googleBusy,setGoogleBusy]=useState(false),[migrationRequired,setMigrationRequired]=useState(false);
  const refreshGoogle=()=>googleAccessApi.accounts().then(v=>{setGoogleAccounts(v.accounts);setMigrationRequired(Boolean(v.migrationRequired));}).catch(e=>setGoogleError(e.message));
  useEffect(()=>{void refreshGoogle();},[]);
  const openGoogle=(user:UserRecord)=>{const account=googleAccounts.find(a=>a.userId===String(user.id));setGoogleUser(user);setGoogleEmail(account?.email||user.email);setGoogleReason(account?.reason||"");setGoogleAllowed(Boolean(account?.enabled));setGoogleError("");};
  const pageSize = 5;
  const filtered = useMemo(
    () =>
      users.filter((user) => {
        const query = search.toLowerCase();
        return (
          (!query ||
            fullName(user).toLowerCase().includes(query) ||
            user.email.toLowerCase().includes(query)) &&
          (!presenceFilter || (presence?presence[String(user.id)]?.status??"offline":"unknown")===presenceFilter) &&
          (!area || user.areaId === area) &&
          (!role || user.roles.includes(role as Role)) && (!googleFilter || (googleFilter==="google")===googleAccounts.some(a=>a.userId===String(user.id)&&Boolean(a.enabled)))
        );
      }),
    [area, role, search, users,googleFilter,googleAccounts,presence,presenceFilter],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((Math.min(page,pages) - 1) * pageSize, Math.min(page,pages) * pageSize);

  return (
    <div className="surface table-surface admin-users-compact">
      <div className="table-titlebar">
        <div>
          <h2>{uiLabel("Usuarios registrados")}</h2>
          <p>{users.length}{" "}{uiLabel("cuentas registradas")}</p>
        </div>
        <Button className="button--primary" onClick={onCreate}>
          <Plus size={17} />{uiLabel("Registrar usuario")}</Button>
      </div>
      <div className="table-filters">
        <label className="search-box">
          <Search size={17} />
          <input
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder={uiLabel("Buscar por nombre o correo...")}
            value={search}
          />
        </label>
        <label className="filter-select">
          <MapPin size={16} />
          <select
            aria-label={uiLabel("Filtrar por área")}
            onChange={(event) => {
              setArea(event.target.value);
              setPage(1);
            }}
            value={area}
          >
            <option value="">{uiLabel("Todas las áreas")}</option>
            {areas.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-select">
          <Filter size={16} />
          <select
            aria-label={uiLabel("Filtrar por rol")}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
            value={role}
          >
            <option value="">{uiLabel("Todos los roles")}</option>
            {roles.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="filter-select"><KeyRound size={16}/><select aria-label="Método de acceso" value={googleFilter} onChange={e=>{setGoogleFilter(e.target.value);setPage(1);}}><option value="">Todos los métodos de acceso</option><option value="google">Normal y Google</option><option value="password">Normal</option></select></label><label className="filter-select"><select aria-label="Estado de conexión" value={presenceFilter} onChange={e=>{setPresenceFilter(e.target.value);setPage(1);}}><option value="">Todas las conexiones</option><option value="online">En línea</option><option value="away">Ausente</option><option value="offline">Offline</option></select></label></div>
      {migrationRequired&&<p className="system-muted">Google: pendiente instalar la tabla de autorización.</p>}
      {googleError&&!googleUser&&<p role="alert">{googleError}</p>}
      <div className="table-scroll">
        <table className="data-table"><colgroup><col style={{width:"4%"}}/><col style={{width:"23%"}}/><col style={{width:"17.5%"}}/><col style={{width:"18%"}}/><col style={{width:"6%"}}/><col style={{width:"7%"}}/><col style={{width:"9%"}}/><col style={{width:"15.5%"}}/></colgroup>
          <thead>
            <tr>
              <th title={uiLabel("Identificador")}>ID</th>
              <th>{uiLabel("Usuario")}</th>
              <th>{uiLabel("Área administrativa")}</th>
              <th>{uiLabel("Rol")}</th>
              <th title="Método de acceso">Acceso</th><th>{uiLabel("Estado")}</th><th>Conexión</th>
              <th className="align-right">{uiLabel("Acciones")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((user) => (
              <tr key={user.id}>
                <td>
                  <span className="record-id">{user.id}</span>
                </td>
                <td>
                  <div className="user-cell">
                    <span>
                      {user.firstName.charAt(0)}
                      {user.paternalName.charAt(0)}
                    </span>
                    <div>
                      <strong>{fullName(user)}</strong>
                      <small>{user.email}</small>
                    </div>
                  </div>
                </td>
                <td>{areaName(user.areaId)}</td>
                <td>
                  <span className="role-label">
                    {user.roles[0]}
                    {user.roles.length > 1 && <b>+{user.roles.length - 1}</b>}
                  </span>
                </td>
                <td><span className="admin-access-short" title={googleAccounts.some(a=>a.userId===String(user.id)&&Boolean(a.enabled))?"Normal y Google":"Normal"}>{googleAccounts.some(a=>a.userId===String(user.id)&&Boolean(a.enabled))?"N + G":"N"}</span></td>
                <td>
                  <StatusBadge status={user.status} />
                </td>
                <td><button type="button" className="user-presence-button" aria-expanded={presenceUser===String(user.id)} onClick={()=>setPresenceUser(v=>v===String(user.id)?null:String(user.id))}><span className={"user-presence-dot "+connection(String(user.id))}/>{connectionLabel(connection(String(user.id)))}</button>{presenceUser===String(user.id)&&<div className="user-presence-detail"><strong>Última conexión</strong><span>{connectionDate(presence?.[String(user.id)]?.lastLogin)}</span><strong>Última actividad</strong><span>{connectionDate(presence?.[String(user.id)]?.lastActivity)}</span><small>Hora de Tepic</small></div>}</td>
                <td>
                  <div className="row-actions"><button type="button" title="Configurar acceso Google" aria-label={`Configurar acceso Google de ${fullName(user)}`} onClick={()=>openGoogle(user)}><span style={{fontWeight:700}}>G</span></button>
                    <button
                      aria-label={`Ver ${fullName(user)}`}
                      onClick={() => onView(user)}
                      title={uiLabel("Ver detalles")}
                    >
                      <Eye size={17} />
                    </button>
                    <button
                      aria-label={`Editar ${fullName(user)}`}
                      onClick={() => onEdit(user)}
                      title={uiLabel("Editar")}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      aria-label={`Modificar permisos de ${fullName(user)}`}
                      onClick={() => onPermissions(user)}
                      title={uiLabel("Modificar permisos")}
                    >
                      <ShieldCheck size={17} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && (
          <div className="empty-state">
            <Users size={30} />
            <strong>{uiLabel("No encontramos usuarios")}</strong>
            <p>{uiLabel("Ajusta la búsqueda o limpia los filtros seleccionados.")}</p>
            <button
              className="text-button"
              onClick={() => {
                setSearch("");
                setArea("");
                setRole("");setGoogleFilter("");setPage(1);
              }}
            >{uiLabel("Limpiar filtros")}</button>
          </div>
        )}
      </div>
      {googleUser && createPortal(
        <div className="modal-backdrop" role="presentation">
          <div className="modal google-access-modal" role="dialog" aria-modal="true" aria-labelledby="google-access-title" onKeyDown={e=>{if(e.key==="Escape"&&!googleBusy)setGoogleUser(null);}}>
            <div className="modal__header"><div><span>Administración · Usuarios</span><h2 id="google-access-title">Configurar acceso Google</h2></div><button type="button" className="icon-action" aria-label="Cerrar" disabled={googleBusy} onClick={()=>setGoogleUser(null)}><X size={19}/></button></div>
            <div className="modal__body google-access-modal-body">
              <div className="google-access-modal-user"><ShieldCheck size={22}/><div><strong>{fullName(googleUser)}</strong><small>{googleUser.email}</small></div><span className="google-access-status" data-enabled={googleAllowed}>{googleAllowed?"Normal y Google":"Normal"}</span></div>
              <label className="google-access-check"><input autoFocus type="checkbox" checked={googleAllowed} disabled={googleBusy} onChange={e=>setGoogleAllowed(e.target.checked)}/><span><strong>Permitir inicio de sesión con Google</strong><small>El acceso normal con contraseña permanece habilitado.</small></span></label>
              <div className="google-access-fields google-access-modal-fields">
                <label className="form-field"><span>Correo Google autorizado</span><input type="email" value={googleEmail} disabled={googleBusy} onChange={e=>setGoogleEmail(e.target.value)}/></label>
                <label className="form-field"><span>Motivo de autorización o excepción</span><textarea rows={3} value={googleReason} disabled={googleBusy} onChange={e=>setGoogleReason(e.target.value)} maxLength={500}/><small className="google-access-count">{googleReason.length}/500 caracteres</small></label>
              </div>
              <div className="google-access-note"><LockKeyhole size={15}/><span>{googleAllowed?"Solo podrá acceder con Google el correo autorizado.":"Al guardar, se revocará el acceso con Google. La contraseña seguirá funcionando."}</span></div>
              {googleError&&<p className="field-error" role="alert">{googleError}</p>}
            </div>
            <div className="modal__footer"><button type="button" className="button button--secondary" disabled={googleBusy} onClick={()=>setGoogleUser(null)}>Cancelar</button><button type="button" className="button button--primary" disabled={googleBusy||migrationRequired||!googleEmail.trim()||!googleReason.trim()} onClick={async()=>{setGoogleBusy(true);setGoogleError("");try{await googleAccessApi.save(googleUser.id,googleEmail,googleAllowed,googleReason);await refreshGoogle();setGoogleUser(null);}catch(e){setGoogleError(e instanceof Error?e.message:"No se pudo guardar");}finally{setGoogleBusy(false);}}}>Guardar acceso</button></div>
          </div>
        </div>,document.body)}
      <div className="pagination">
        <span>{uiLabel("Mostrando")}{" "}{visible.length ? (page - 1) * pageSize + 1 : 0}–
          {Math.min(page * pageSize, filtered.length)}{" "}{uiLabel("de")}{" "}{filtered.length}
        </span>
        <div>
          <button
            aria-label={uiLabel("Página anterior")}
            disabled={page === 1}
            onClick={() => setPage((current) => current - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span>{uiLabel("Página")}{" "}{page}{" "}{uiLabel("de")}{" "}{pages}
          </span>
          <button
            aria-label={uiLabel("Página siguiente")}
            disabled={page === pages}
            onClick={() => setPage((current) => current + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function PermissionMatrix({
  onChange,
  rolePermissions,
}: {
  onChange: (permissions: Record<Role, string[]>) => void;
  rolePermissions: Record<Role, string[]>;
}) {
  const uiLabel = useLocalizedLabels();
  const [matrix, setMatrix] = useState(rolePermissions);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const {confirm,dialog} = useConfirmAction();
  useEffect(() => setMatrix(rolePermissions), [rolePermissions]);

  async function save() {
    if (saving || !await confirm({title:"Guardar permisos de interfaz",message:"Cambiarán los módulos y acciones visibles para los roles seleccionados.",confirmText:"Guardar permisos"})) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      onChange(await usersApi.saveInterfacePermissions(matrix));
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la configuración.");
    } finally {
      setSaving(false);
    }
  }

  const toggle = (role: Role, permission: string) => {
    setSaved(false);
    setMatrix((current) => ({
      ...current,
      [role]: current[role].includes(permission)
        ? current[role].filter((item) => item !== permission)
        : [...current[role], permission],
    }));
  };

  return (
    <div className="surface permission-surface">
      {dialog}
      <div className="table-titlebar">
        <div>
          <h2>{uiLabel("Roles y permisos")}</h2>
          <p>{uiLabel("Configura los módulos y acciones que aparecen en la interfaz para cada rol.")}</p>
        </div>
        <button type="button" className="button button--primary" disabled={saving} onClick={() => void save()}>
          <Check size={17} />{uiLabel("Guardar configuración")}
        </button>
      </div>
      {error && <p className="field-error" role="alert">{uiLabel(error)}</p>}
      {saved && (
        <div className="success-banner" role="status">
          <Check size={17} />{uiLabel("Los permisos de interfaz se guardaron correctamente.")}</div>
      )}
      <div className="permission-scroll">
        <table className="permission-table">
          <thead>
            <tr>
              <th>{uiLabel("Permiso")}</th>
              {roles.map((role) => (
                <th key={role}>
                  <span>{role}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permissions.map((permission) => (
              <tr key={permission.id}>
                <td>{permission.label}</td>
                {roles.map((role) => (
                  <td key={role}>
                    <label className="matrix-check">
                      <input
                        aria-label={`${permission.label}: ${role}`}
                        checked={matrix[role].includes(permission.id)}
                        disabled={saving || (role === "Administrador / Coordinador" && permission.id === "manage-users")}
                        onChange={() => toggle(role, permission.id)}
                        type="checkbox"
                      />
                      <span>{matrix[role].includes(permission.id) && <Check size={14} />}</span>
                    </label>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="permission-legend">
        <ShieldCheck size={18} />
        <span>
          <strong>{uiLabel("Control de acceso por rol.")}</strong>{" "}{uiLabel("El servidor conserva las reglas de acceso y el alcance de cada rol.")}</span>
      </div>
    </div>
  );
}

function TransferTestSettings({onStartPresentation,onStartProjectIntro}:{onStartPresentation:()=>void;onStartProjectIntro:()=>void}) {
  const {confirm,dialog} = useConfirmAction();
  const uiLabel = useLocalizedLabels();
  const settingsRevision = useLiveRevision("settings");
  const [mode, setMode] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    transferApi.settings()
      .then(({testMode}) => { if(active)setMode(testMode); })
      .catch((error: Error) => { if(active)setError(error.message); });
    return () => { active = false; };
  }, [settingsRevision]);
  return <><section className="surface transfer-documents transfer-test-settings">
    {dialog}
    <header className="surface-heading">
      <div className="heading-icon"><FlaskConical size={22} aria-hidden="true" /></div>
      <div><h3>{uiLabel("Modo de pruebas")}</h3></div>
    </header>
    <p>{uiLabel("Permite enviar inventarios recién registrados, incluso con expedientes abiertos o con el plazo AT pendiente. También permite registrar préstamos y devoluciones sin restricciones de horario o día de la semana. Las operaciones se guardan en esta misma base de datos.")}</p>
    <label className="transfer-test-settings__switch">
      <input type="checkbox" role="switch" checked={mode === true} disabled={busy || mode === null}
        onChange={async event => {
          const enabled = event.target.checked;
          if (!await confirm({
            title:enabled ? "Activar modo de pruebas" : "Desactivar modo de pruebas",
            message:enabled ? "Se permitirán transferencias sin cumplir los plazos habituales y préstamos y devoluciones fuera del horario de atención." : "Las transferencias volverán a validar sus plazos habituales y los préstamos y devoluciones su horario de atención.",
            confirmText:enabled ? "Activar pruebas" : "Desactivar pruebas",
          })) return;
          setBusy(true);
          setError("");
          try { setMode((await transferApi.setTestMode(enabled)).testMode); }
          catch(error) { setError(error instanceof Error ? error.message : "No se pudo guardar la configuración."); }
          finally { setBusy(false); }
        }} />
      {mode === null ? "Modo sin confirmar" : mode ? "Modo de pruebas activado" : "Modo de pruebas apagado"}
    </label>
    {error && <p role="alert" className="field-error">{uiLabel(error)}</p>}
  </section>
  <section className="surface transfer-documents transfer-test-settings" style={{marginTop:12}}>
    <header className="surface-heading"><div className="heading-icon"><FileSpreadsheet size={22} aria-hidden="true"/></div><div><h3>Presentación del proyecto</h3><p>Introducción para la exposición de Gestión de Proyectos de Software.</p></div></header>
    <p>Cinco diapositivas con navegación manual y opción de pantalla completa. No requiere activar el modo de pruebas.</p>
    <button type="button" className="button button--primary" disabled={busy} onClick={onStartProjectIntro}><FileSpreadsheet size={17} aria-hidden="true"/> Abrir presentación del proyecto</button>
  </section>
  <section className="surface transfer-documents transfer-test-settings" style={{marginTop:12}}>
    <header className="surface-heading"><div className="heading-icon"><FlaskConical size={22} aria-hidden="true"/></div><div><h3>Demostración automática</h3><p>Presentación institucional con datos ficticios, independiente del modo de pruebas.</p></div></header>
    <p>Reproducción continua en el navegador. No registra expedientes, transferencias ni préstamos reales.</p>
    <button type="button" className="button button--primary" disabled={busy} onClick={onStartPresentation}>▶ Reproducir presentación</button>
  </section></>;
}

export default function AdminPanel({
  onRolePermissionsChange,
  onStartPresentation,
  onStartProjectIntro,
  onUsersChange,
  rolePermissions,
  users,
}: {
  onRolePermissionsChange: (permissions: Record<Role, string[]>) => void;
  onStartPresentation: () => void;
  onStartProjectIntro: () => void;
  onUsersChange: (users: UserRecord[]) => void;
  rolePermissions: Record<Role, string[]>;
  users: UserRecord[];
}) {
  const uiLabel = useLocalizedLabels();
  const {confirm,dialog} = useConfirmAction();
  const [tab, setTab] = useState<AdminTab>("users");
  const [view, setView] = useState<AdminView>("list");
  const [selected, setSelected] = useState<UserRecord | null>(null);
  const [permissionsUser, setPermissionsUser] = useState<UserRecord | null>(null);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast || !toast.includes("correctamente")) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const [roleError, setRoleError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const saveUser = async (user: UserRecord,googleAccess?:{email:string;reason:string;enabled:true}) => {
    if (isSaving) return;
    const exists = users.some((item) => item.id === user.id);
    const resetting = exists && Boolean(user.password);
    if (!await confirm({
      title:resetting ? "Restablecer contraseña del usuario" : exists ? "Guardar cambios del usuario" : "Registrar usuario",
      message:resetting ? "Se reemplazará la contraseña de SEMARNAT, se cerrarán las sesiones activas y el usuario deberá cambiar la contraseña temporal al iniciar sesión. También se guardarán los datos de la cuenta." : "Confirma los datos, el estado y los roles de esta cuenta.",
      details:<p>{fullName(user)} · {user.status}</p>,
      confirmText:resetting ? "Restablecer contraseña" : exists ? "Guardar cambios" : "Registrar usuario",
    })) return;
    setIsSaving(true);
    setSaveError("");
    setToast("");
    try {
      const saved = await usersApi.save(user,googleAccess);
      onUsersChange(exists ? users.map((item) => (item.id === saved.id ? saved : item)) : [saved,...users]);
      setToast(resetting ? "Contraseña restablecida correctamente. El usuario deberá cambiarla al iniciar sesión." : exists ? "Usuario actualizado correctamente." : "Usuario registrado correctamente.");
      setView("list");
      setSelected(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "No se pudo guardar el usuario.");
    } finally {
      setIsSaving(false);
    }
  };

  const openRoles = (user: UserRecord | null) => {
    setRoleError("");
    setPermissionsUser(user);
  };

  const updateRoles = async (nextRoles: Role[]) => {
    if (!permissionsUser || isSaving) return;
    if (!await confirm({
      title:"Actualizar roles del usuario",message:"La cuenta quedará con los roles seleccionados.",
      details:<p>{fullName(permissionsUser)} · {nextRoles.map(uiLabel).join(", ")}</p>,
      confirmText:"Guardar roles",
    })) return;
    setIsSaving(true);
    setToast("");
    setRoleError("");
    try {
      const saved = await usersApi.saveRoles(permissionsUser.id,nextRoles);
      onUsersChange(users.map((user)=>(user.id===saved.id?saved:user)));
      if (selected?.id === saved.id) setSelected(saved);
      setPermissionsUser(null);
      setToast("Roles actualizados correctamente.");
    } catch(error) {
      setRoleError(error instanceof Error ? error.message : "No se pudieron actualizar los roles.");
    } finally {
      setIsSaving(false);
    }
  };

  if (view === "form")
    return (
      <>{dialog}<UserForm
        editing={selected}
        onCancel={() => {
          setView("list");
          setSelected(null);
        }}
        onSave={saveUser}
        saveError={saveError}
        isSaving={isSaving}
        onErrorClear={() => setSaveError("")}
        users={users}
      /></>
    );

  if (view === "detail" && selected)
    return (
      <>
        {dialog}
        <UserDetail
          onBack={() => {
            setView("list");
            setSelected(null);
          }}
          onEdit={() => setView("form")}
          onPermissions={() => openRoles(selected)}
          user={selected}
        />
        {permissionsUser && (
          <PermissionsDialog key={permissionsUser.id} busy={isSaving} error={roleError}
            onClose={() => setPermissionsUser(null)}
            onSave={updateRoles}
            rolePermissions={rolePermissions}
            user={permissionsUser}
          />
        )}
      </>
    );

  return (
    <div className="admin-module">
      {dialog}
      <div className="admin-tabs" role="tablist">
        <button
          data-admin-tour-tab="users" aria-selected={tab === "users"}
          className={tab === "users" ? "is-active" : ""}
          onClick={() => setTab("users")}
          role="tab"
        >
          <Users size={17} />{uiLabel("Usuarios")}</button>
        <button
          data-admin-tour-tab="areas" aria-selected={tab === "areas"}
          className={tab === "areas" ? "is-active" : ""}
          onClick={() => setTab("areas")}
          role="tab"
        >
          <MapPin size={17} />{uiLabel("Catálogo de áreas")}</button>
        <button data-admin-tour-tab="tramite-info" aria-selected={tab === "tramite-info"} className={tab === "tramite-info" ? "is-active" : ""}
          onClick={() => setTab("tramite-info")} role="tab" type="button"><Pencil size={17} aria-hidden="true" />{uiLabel("Editar información")}</button>
        <button data-admin-tour-tab="new-cadido" aria-selected={tab === "new-cadido"} className={tab === "new-cadido" ? "is-active" : ""}
          onClick={() => setTab("new-cadido")} role="tab" type="button"><FileSpreadsheet size={17} aria-hidden="true" />{uiLabel("Nuevo CADIDO")}</button>
        <button
          data-admin-tour-tab="permissions" aria-selected={tab === "permissions"}
          className={tab === "permissions" ? "is-active" : ""}
          onClick={() => setTab("permissions")}
          role="tab"
        >
          <SlidersHorizontal size={17} />{uiLabel("Roles y permisos")}</button>
        <button
          data-admin-tour-tab="activity" aria-selected={tab === "activity"}
          className={tab === "activity" ? "is-active" : ""}
          onClick={() => setTab("activity")}
          role="tab"
        >
          <Users size={17} />{uiLabel("Seguimiento por área")}</button>
        <button data-admin-tour-tab="information-access" aria-selected={tab === "information-access"} className={tab === "information-access" ? "is-active" : ""}
          onClick={() => setTab("information-access")} role="tab" type="button">
          <LockKeyhole size={17} aria-hidden="true" />{uiLabel("Acceso de información")}</button>
        <button data-admin-tour-tab="physical-layout" aria-selected={tab === "physical-layout"} className={tab === "physical-layout" ? "is-active" : ""}
          onClick={() => setTab("physical-layout")} role="tab" type="button">
          <MapPin size={17} aria-hidden="true" />{" "}{uiLabel("Ubicación física")}</button>
        <button data-admin-tour-tab="transfer-tests" aria-selected={tab === "transfer-tests"} className={tab === "transfer-tests" ? "is-active" : ""}
          onClick={() => setTab("transfer-tests")} role="tab" type="button"><FlaskConical size={17} aria-hidden="true" />{uiLabel("Pruebas")}</button>
        <button aria-selected={tab === "system"} className={tab === "system" ? "is-active" : ""} onClick={() => setTab("system")} role="tab" type="button"><Network size={17} aria-hidden="true" />{uiLabel("Sistema")}</button>
      </div>

      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}

      {tab === "users" && (
        <UsersList
          onCreate={() => {
            setSaveError("");
            setToast("");
            setSelected(null);
            setView("form");
          }}
          onEdit={(user) => {
            setSaveError("");
            setToast("");
            setSelected(user);
            setView("form");
          }}
          onPermissions={openRoles}
          onView={(user) => {
            setSelected(user);
            setView("detail");
          }}
          users={users}
        />
      )}
      {tab === "areas" && <AdminAreasPanel />}
      {tab === "new-cadido" && <AdminCadidoPanel />}
      {tab === "tramite-info" && <AdminTramiteInfoPanel />}
      {tab === "transfer-tests" && <TransferTestSettings onStartPresentation={onStartPresentation} onStartProjectIntro={onStartProjectIntro}/>}
      {tab === "system" && <SystemPanel />}
      {tab === "activity" && <AreaControlPanel mode="admin" />}
      {tab === "physical-layout" && <AdminPhysicalLayout />}
      {tab === "information-access" && <AdminInformationAccess />}
      {tab === "permissions" && (
        <PermissionMatrix onChange={onRolePermissionsChange} rolePermissions={rolePermissions} />
      )}
      {permissionsUser && (
        <PermissionsDialog key={permissionsUser.id} busy={isSaving} error={roleError}
          onClose={() => setPermissionsUser(null)}
          onSave={updateRoles}
          rolePermissions={rolePermissions}
          user={permissionsUser}
        />
      )}
    </div>
  );
}
