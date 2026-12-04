import { useConfirmAction } from "./useConfirmAction";
import { useLocalizedLabels } from "./interfaceLabels";
import { useEffect, useState, type FormEvent } from "react";
import { Save, Settings } from "lucide-react";
import { adminCatalogApi, tramiteApi, type TramiteInfo } from "./api";

export default function AdminTramiteInfoPanel() {
  const {confirm,dialog} = useConfirmAction();
  const uiLabel = useLocalizedLabels();
  const [info, setInfo] = useState<TramiteInfo>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    tramiteApi.information().then(value=>{if(active)setInfo(value);})
      .catch(cause=>{if(active)setError(cause.message);});
    return ()=>{active=false;};
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!info || saving) return;
    if (!await confirm({title:"Guardar información",message:"Los nuevos inventarios de Trámite usarán estos datos.",confirmText:"Guardar información"})) return;
    setSaving(true);
    setMessage("");
    setError("");
    try {
      setInfo(await adminCatalogApi.saveTramiteInformation(info));
      setMessage("Información guardada para los inventarios nuevos.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la información.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="surface form-surface admin-catalog-surface admin-tramite-info">
    {dialog}
    <header className="surface-heading">
      <div className="heading-icon"><Settings size={22} aria-hidden="true" /></div>
      <div><h2>{uiLabel("Editar información")}</h2><p>{uiLabel("Datos que se completan al crear un inventario en Archivo de Trámite.")}</p></div>
    </header>
    {error && <p className="inline-notice" role="alert">{error}</p>}
    {message && <p className="success-banner" role="status">{message}</p>}
    {!info && !error && <p role="status">{uiLabel("Consultando información…")}</p>}
    {info && <form onSubmit={save}>
      <fieldset disabled={saving} className="form-grid">
        <label className="form-field"><span>{uiLabel("Unidad administrativa")}</span>
          <input required maxLength={220} value={info.administrativeUnit} onChange={event=>setInfo({...info,administrativeUnit:event.target.value})} />
        </label>
        <label className="form-field"><span>{uiLabel("Fondo documental")}</span>
          <input required maxLength={160} value={info.fund} onChange={event=>setInfo({...info,fund:event.target.value})} />
        </label>
        <label className="form-field"><span>{uiLabel("Domicilio de resguardo")}</span>
          <textarea required rows={3} maxLength={350} value={info.archiveAddress} onChange={event=>setInfo({...info,archiveAddress:event.target.value})} />
        </label>
        <label className="form-field"><span>{uiLabel("Número de hoja inicial")}</span>
          <input required type="number" min={1} max={65535} value={info.initialSheetNumber || ""} onChange={event=>setInfo({...info,initialSheetNumber:Number(event.target.value)})} />
        </label>
      </fieldset>
      <div className="form-actions">
        <button className="button button--primary" disabled={saving}><Save size={16}/>{saving?"Guardando…":"Guardar información"}</button>
      </div>
    </form>}
  </section>;
}
