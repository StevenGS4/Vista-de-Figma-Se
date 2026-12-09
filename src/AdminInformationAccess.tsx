import { useConfirmAction } from "./useConfirmAction";
import { useLocalizedLabels } from "./interfaceLabels";
import { useEffect, useState } from "react";
import { LockKeyhole, UnlockKeyhole } from "lucide-react";
import { concentrationApi, type ConcentrationAccessUser } from "./api";
import { useLiveRevision } from "./liveEvents";
import type { ArchivalRecord } from "./records";
import "./adminInformationAccess.css";

const matches = (query: string, ...fields: (string | undefined)[]) =>
  fields.some(field => field?.toLocaleLowerCase("es-MX").includes(query.trim().toLocaleLowerCase("es-MX")));
const describeError = (error: unknown) => error instanceof Error ? error.message : "No fue posible consultar el acceso.";

export default function AdminInformationAccess() {
  const uiLabel = useLocalizedLabels();
  const revision = useLiveRevision("records", "users");
  const [records, setRecords] = useState<ArchivalRecord[]>([]);
  const [recordId, setRecordId] = useState("");
  const [recordQuery, setRecordQuery] = useState("");
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState("");

  useEffect(() => {
    let active = true;
    concentrationApi.list().then(rows => {
      if (!active) return;
      setRecords(rows);
      setRecordsError("");
    }).catch(error => {
      if (active) setRecordsError(describeError(error));
    }).finally(() => {
      if (active) setRecordsLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  const selected = records.find(record => record.id === recordId);
  const filtered = records.filter(record => record.id === recordId ||
    matches(recordQuery, record.title, record.archiveClassificationCode, record.inventoryId, record.areaName));

  return (
    <section className="surface form-surface admin-catalog-surface admin-information-access">
      <div className="surface-heading">
        <div className="heading-icon"><LockKeyhole size={22} aria-hidden="true" /></div>
        <div>
          <h2>{uiLabel("Acceso de información")}</h2>
          <p>{uiLabel("Controla qué personas pueden consultar cada expediente de Concentración.")}</p>
        </div>
      </div>
      <div className="admin-information-access__body">
        <div className="form-grid">
          <label className="form-field"><span>{uiLabel("Buscar expediente")}</span>
            <input type="search" value={recordQuery} onChange={event => setRecordQuery(event.target.value)}
              placeholder={uiLabel("Título, clave archivística, folio o área")} />
          </label>
          <label className="form-field"><span>{uiLabel("Expediente de Concentración")}</span>
            <select value={selected?.id ?? ""} onChange={event => setRecordId(event.target.value)}
              disabled={recordsLoading || Boolean(recordsError)}>
              <option value="">{uiLabel("Selecciona un expediente")}</option>
              {filtered.map(record => <option key={record.id} value={record.id}>
                {[record.title, record.archiveClassificationCode, record.areaName].filter(Boolean).join(" · ")}
              </option>)}
            </select>
          </label>
        </div>
        {recordsLoading && <p role="status">{uiLabel("Cargando expedientes…")}</p>}
        {recordsError && <p className="field-error" role="alert">{recordsError}</p>}
        {!recordsLoading && !recordsError && !filtered.length && <p className="catalog-note">{uiLabel("No se encontraron expedientes.")}</p>}
        {selected && !recordsError && <AccessList key={selected.id} record={selected} revision={revision} />}
      </div>
    </section>
  );
}

function AccessList({ record, revision }: { record: ArchivalRecord; revision: number }) {
  const {confirm,dialog} = useConfirmAction();
  const uiLabel = useLocalizedLabels();
  const [users, setUsers] = useState<ConcentrationAccessUser[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    concentrationApi.accessUsers(record.id).then(rows => {
      if (!active) return;
      setUsers(rows);
      setError("");
    }).catch(error => {
      if (active) setError(describeError(error));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [record.id, revision]);

  async function changeAccess(user: ConcentrationAccessUser) {
    const blocked = !user.blocked;
    if (pending || !await confirm({
      title:blocked ? "Bloquear acceso al expediente" : "Restaurar acceso al expediente",
      message:blocked ? "Esta persona perderá el acceso a este expediente de Concentración." : "La persona podrá consultarlo si sus permisos habituales se lo permiten.",
      details:<p className={"admin-information-access__confirm-details "+(blocked?"is-blocking":"is-restoring")}>{user.name} · {record.title}</p>,
      confirmText:blocked ? "Bloquear acceso" : "Restaurar acceso",danger:blocked,
    })) return;
    setPending(user.id);
    setError("");
    setNotice("");
    try {
      await concentrationApi.setAccess(record.id, user.id, blocked);
      setUsers(current => current.map(item => item.id === user.id ? { ...item, blocked } : item));
      setNotice(blocked ? `Acceso bloqueado para ${user.name}.` : `Acceso habitual restablecido para ${user.name}.`);
    } catch (error) {
      setError(describeError(error));
    } finally {
      setPending("");
    }
  }

  const visible = users.filter(user => matches(query, user.name, user.email, user.area));
  return (
    <div className="admin-information-access__users">
      {dialog}
      <div className="admin-information-access__record">
        <small>{uiLabel("Expediente seleccionado")}</small>
        <h3>{record.title}</h3>
        <p>{[record.archiveClassificationCode, record.inventoryId, record.areaName].filter(Boolean).join(" · ")}</p>
      </div>
      <label className="form-field"><span>{uiLabel("Buscar empleado o encargado")}</span>
        <input type="search" value={query} placeholder={uiLabel("Nombre, correo o área")} onChange={event => setQuery(event.target.value)} />
      </label>
      {loading && <p role="status">{uiLabel("Consultando usuarios…")}</p>}
      {error && <p className="field-error" role="alert">{uiLabel(error)}</p>}
      {notice && <p className="catalog-note admin-information-access__notice" role="status">{notice}</p>}
      {!loading && <div className="table-scroll">
        <table className="data-table admin-information-access__table">
          <thead><tr><th>{uiLabel("Usuario")}</th><th>{uiLabel("Área")}</th><th>{uiLabel("Restricción")}</th><th>{uiLabel("Acción")}</th></tr></thead>
          <tbody>
            {visible.map(user => <tr key={user.id}>
              <td><strong>{user.name}</strong><small className="admin-information-access__email">{user.email}</small></td>
              <td>{user.area}</td>
              <td><span className={user.blocked ? "profile-status admin-information-access__status is-blocked" : "profile-status admin-information-access__status is-unrestricted"}>{uiLabel(user.blocked ? "Bloqueado" : "Sin bloqueo adicional")}</span></td>
              <td><button className={"button button--secondary admin-information-access__action "+(user.blocked?"is-restoring":"is-blocking")} type="button" disabled={Boolean(pending)} onClick={() => void changeAccess(user)}>
                {user.blocked ? <UnlockKeyhole size={16} aria-hidden="true" /> : <LockKeyhole size={16} aria-hidden="true" />}
                {uiLabel(pending === user.id ? "Guardando…" : user.blocked ? "Restaurar acceso" : "Bloquear acceso")}
              </button></td>
            </tr>)}
            {!visible.length && <tr><td colSpan={4}>{uiLabel("No se encontraron usuarios.")}</td></tr>}
          </tbody>
        </table>
      </div>}
    </div>
  );
}
