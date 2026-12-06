import { useConfirmAction } from "./useConfirmAction";
import { useLocalizedLabels } from "./interfaceLabels";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, FileSpreadsheet, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { adminCatalogApi, type CadidoManualRow, type AdminVersion } from "./api";
import { todayInTepic } from "./tepicTime";

const blankRow: CadidoManualRow = {code:"",name:"",section:"",at:"",ac:"",documentaryValues:[]};
const documentaryValues = ["Administrativo","Legal","Fiscal","Contable","Técnico"];

export default function AdminCadidoPanel() {
  const {confirm,dialog:confirmationDialog} = useConfirmAction();
  const uiLabel = useLocalizedLabels();
  const [versions,setVersions]=useState<AdminVersion[]>([]);
  const [versionBusy,setVersionBusy]=useState(false);
  const [versionError,setVersionError]=useState("");
  async function loadVersions(){try{setVersions(await adminCatalogApi.versions());setVersionError("");}catch(e){setVersionError(e instanceof Error?e.message:"No se pudieron consultar las ediciones.");}}
  useEffect(()=>{void loadVersions();},[]);
  async function changeVersion(version:AdminVersion){
    const active=!Boolean(version.active);
    if(!await confirm({title:active?"Reactivar edición":"Desactivar edición",message:active?"Se habilitará nuevamente la edición con sus asignaciones existentes.":"Se impedirá registrar expedientes nuevos con esta edición. Los expedientes existentes y sus referencias se conservan.",details:<p>{version.year} · {version.name}</p>,confirmText:active?"Reactivar":"Desactivar",danger:!active}))return;
    setVersionBusy(true);setVersionError("");
    try{await adminCatalogApi.setVersionActive(version.year,active);await loadVersions();}catch(e){setVersionError(e instanceof Error?e.message:"No se pudo cambiar el estado.");}finally{setVersionBusy(false);}
  }
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [rows,setRows]=useState<CadidoManualRow[]>([]);
  const [draft,setDraft]=useState(blankRow);
  const [rowIndex,setRowIndex]=useState<number|null>(null);
  const [rowError,setRowError]=useState("");
  const dialog=useRef<HTMLDialogElement>(null);

  function openRow(index: number | null) {
    setRowIndex(index);
    setDraft(index===null?blankRow:rows[index]);
    setRowError("");
    dialog.current?.showModal();
  }

  function saveRow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code=draft.code.trim().toUpperCase();
    if(!/^\d{1,2}[CS]\.\d{1,3}$/.test(code)||!draft.name.trim()||!draft.section.trim()||!draft.documentaryValues.length){
      setRowError("Revisa el código, la sección, la serie y los valores documentales.");
      return;
    }
    if(rows.some((row,index)=>index!==rowIndex&&row.code===code)){
      setRowError("Ya capturaste ese código en esta edición.");
      return;
    }
    const saved={...draft,code,name:draft.name.trim(),section:draft.section.trim()};
    setRows(current=>rowIndex===null?[...current,saved]:current.map((row,index)=>index===rowIndex?saved:row));
    dialog.current?.close();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const manual=submitter?.value==="manual";
    if (saving || (manual ? !rows.length : !file)) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    if (!await confirm({
      title:"Activar edición del CADIDO",
      message:manual ? "Se creará y activará la edición con las series capturadas." : "Se importarán las series del archivo y se activará la edición.",
      details:<p>{String(fields.get("year"))} · {String(fields.get("name"))}</p>,
      confirmText:"Activar edición",
    })) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const year=Number(fields.get("year"));
      const edition={name:String(fields.get("name")??""),reference:String(fields.get("reference")??"")};
      let result;
      if(manual){
        result=await adminCatalogApi.createManualCadido(year,edition,rows);
      }else{
        if(!file || !file.name.toLowerCase().endsWith(".xlsx") || file.size>2_000_000)
          throw new Error("Selecciona un Excel .xlsx de hasta 2 MB.");
        const data=await new Promise<string>((resolve,reject)=>{
          const reader=new FileReader();
          reader.onload=()=>resolve(String(reader.result).split(",")[1]);
          reader.onerror=()=>reject(new Error("No se pudo leer el Excel."));
          reader.readAsDataURL(file);
        });
        result=await adminCatalogApi.importSeries(year,data,edition);
      }
      setMessage(`Edición ${year} activa con ${result.created} series. Autoriza sus códigos desde Asignar CADIDO en el catálogo de áreas.`);
      await loadVersions();
      setRows([]);
      form.reset();
      setFile(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo importar el CADIDO.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="surface form-surface admin-catalog-surface admin-cadido-import">
    {confirmationDialog}
    <header className="surface-heading">
      <div className="heading-icon"><FileSpreadsheet size={22} aria-hidden="true" /></div>
      <div><h2>{uiLabel("Nuevo CADIDO")}</h2><p>{uiLabel("Define la edición y elige cómo cargar sus series, vigencias y valores documentales.")}</p></div>
    </header>
    {error && <p className="inline-notice" role="alert">{uiLabel(error)}</p>}
    {message && <p className="success-banner" role="status">{message}</p>}
    <section className="admin-cadido-method" data-admin-tour="cadido-versions">
      <h3>Ediciones registradas</h3><p>Activa otra edición antes de desactivar la última disponible. Se conservan las series, asignaciones por área y expedientes históricos.</p>
      {versionError&&<p role="alert" className="inline-notice">{versionError}</p>}
      <div className="table-scroll"><table className="data-table"><thead><tr><th>Año</th><th>Edición</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{versions.map(v=><tr key={v.id}><td>{v.year}</td><td>{v.name}</td><td>{v.active?"Activa":"Inactiva"}</td><td><button type="button" className="button button--secondary" disabled={saving||versionBusy||Boolean(v.active)&&versions.filter(item=>item.active).length===1} onClick={()=>void changeVersion(v)}>{v.active?"Desactivar":"Reactivar"}</button></td></tr>)}</tbody></table></div>
      <p className="catalog-note">La edición vigente para nuevas capturas del personal depende de las ediciones activas y series autorizadas para su área.</p>
    </section>
    <form onSubmit={submit}>
      <div className="form-grid">
        <label className="form-field"><span>{uiLabel("Año de la edición")}</span><input name="year" type="number" min={1900} max={2200} defaultValue={todayInTepic().slice(0, 4)} required /></label>
        <label className="form-field"><span>{uiLabel("Nombre")}</span><input name="name" maxLength={220} required /></label>
        <label className="form-field"><span>{uiLabel("Referencia documental")}</span><input name="reference" maxLength={350} /></label>
      </div>
      <div className="admin-cadido-methods">
      <section className="admin-cadido-method">
      <h3><Pencil size={17} aria-hidden="true"/>{" "}{uiLabel("Captura manual")}</h3>
      <p>{uiLabel("Agrega una serie a la vez y activa la edición cuando termines.")}</p>
      <div className="admin-cadido-manual-actions">
        <button className="button button--secondary" type="button" disabled={saving} onClick={()=>openRow(null)}><Plus size={16}/>{" "}{uiLabel("Agregar manualmente")}</button>
        <button className="button button--primary" type="submit" value="manual" disabled={!rows.length||saving}>{uiLabel("Crear y activar edición")}</button>
      </div>
      {rows.length>0&&<ul className="admin-cadido-draft">
        {rows.map((row,index)=><li key={row.code}>
          <div><strong>{row.code} · {row.name}</strong><small>{row.section} · AT {row.at} / AC {row.ac}{" "}{uiLabel("años ·")}{" "}{row.documentaryValues.join(", ")}</small></div>
          <button className="icon-button" type="button" aria-label={`Editar ${row.code}`} disabled={saving} onClick={()=>openRow(index)}><Pencil size={16}/></button>
          <button className="icon-button" type="button" aria-label={`Quitar ${row.code}`} disabled={saving} onClick={async ()=>{
            if (await confirm({title:"Quitar serie del borrador",message:"La serie se retirará de esta captura.",details:<p>{row.code} · {row.name}</p>,confirmText:"Quitar serie",danger:true}))
              setRows(current=>current.filter(item=>item.code!==row.code));
          }}><Trash2 size={16}/></button>
        </li>)}
      </ul>}
      </section>
      <section className="admin-cadido-method">
      <h3><FileSpreadsheet size={17} aria-hidden="true"/>{" "}{uiLabel("Importar desde Excel")}</h3>
      <label className="form-field admin-cadido-file">
        <span><FileSpreadsheet size={17} aria-hidden="true" />{" "}{uiLabel("Archivo de la edición (.xlsx)")}</span>
        <input type="file" accept=".xlsx" disabled={saving} onChange={event=>setFile(event.target.files?.[0])} />
      </label>
      <p className="catalog-note">{uiLabel("La hoja Guía incluye ejemplos y explica cómo llenar la hoja CADIDO. Escribe los valores documentales completos, separados por comas.")}</p>
      <div className="form-actions">
        <button className="button button--secondary" type="button" onClick={()=>void adminCatalogApi.downloadTemplate().catch(cause=>setError(cause.message))}><Download size={16}/>{" "}{uiLabel("Descargar plantilla")}</button>
        <button className="button button--primary" type="submit" value="excel" disabled={!file||saving}><Upload size={16}/>{saving?"Importando…":"Crear edición e importar"}</button>
      </div>
      </section>
      </div>
    </form>
    <dialog ref={dialog} className="admin-cadido-dialog" aria-labelledby="cadido-manual-heading">
      <form onSubmit={saveRow}>
        <header><h3 id="cadido-manual-heading">{rowIndex===null?"Agregar serie manualmente":"Editar serie capturada"}</h3></header>
        {rowError&&<p role="alert" className="inline-notice">{rowError}</p>}
        <div className="form-grid">
          <label className="form-field"><span>{uiLabel("Código CADIDO")}</span><input required maxLength={7} placeholder="1C.11" value={draft.code} onChange={e=>setDraft({...draft,code:e.target.value.toUpperCase()})}/></label>
          <label className="form-field"><span>{uiLabel("Nombre de la sección")}</span><input required maxLength={220} value={draft.section} onChange={e=>setDraft({...draft,section:e.target.value})}/></label>
          <label className="form-field admin-cadido-full"><span>{uiLabel("Nombre de la serie documental")}</span><input required maxLength={300} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <label className="form-field"><span>{uiLabel("Vigencia en Trámite (años)")}</span><input required type="number" min={0} max={65535} step={1} value={draft.at} onChange={e=>setDraft({...draft,at:e.target.value})}/></label>
          <label className="form-field"><span>{uiLabel("Vigencia en Concentración (años)")}</span><input required type="number" min={0} max={65535} step={1} value={draft.ac} onChange={e=>setDraft({...draft,ac:e.target.value})}/></label>
        </div>
        <fieldset className="admin-cadido-values"><legend>{uiLabel("Valores documentales")}</legend>
          {documentaryValues.map(value=><label key={value}><input type="checkbox" checked={draft.documentaryValues.includes(value)}
            onChange={e=>setDraft({...draft,documentaryValues:e.target.checked?[...draft.documentaryValues,value]:draft.documentaryValues.filter(item=>item!==value)})}/>{value}</label>)}
        </fieldset>
        <div className="form-actions">
          <button className="button button--secondary" type="button" onClick={()=>dialog.current?.close()}>{uiLabel("Cancelar")}</button>
          <button className="button button--primary" type="submit">{rowIndex===null?"Agregar serie":"Guardar serie"}</button>
        </div>
      </form>
    </dialog>
  </section>;
}
