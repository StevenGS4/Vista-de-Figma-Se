import { useLocalizedLabels } from "./interfaceLabels";
import { useConfirmAction } from "./useConfirmAction";
import { useLiveRevision } from "./liveEvents";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Archive, FolderTree, Pencil, Plus, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { adminCatalogApi, AdminArea, AdminManager, AdminSeries, AdminVersion, areasApi, tramiteApi } from "./api";
import { setAreasCatalog } from "./data";
import { setCadidoCatalog } from "./records";

type View="list"|"edit"|"assign";
const blank:AdminArea={id:"",name:"",parent:"",parentId:"",manager:"",managerId:null};

export default function AdminAreasPanel(){
  const uiLabel = useLocalizedLabels();
 const {confirm,dialog}=useConfirmAction();
 const [items,setItems]=useState<AdminArea[]>([]);
 const [managers,setManagers]=useState<AdminManager[]>([]);
 const [versions,setVersions]=useState<AdminVersion[]>([]);
 const [view,setView]=useState<View>("list");
 const [originalCode,setOriginalCode]=useState<string|null>(null);
 const editing=originalCode!==null;
 const [form,setForm]=useState<AdminArea>(blank);
 const [selected,setSelected]=useState<AdminArea|null>(null);
 const [year,setYear]=useState(2023);
 const [series,setSeries]=useState<AdminSeries[]>([]);
 const [chosen,setChosen]=useState<number[]>([]);
 const [filter,setFilter]=useState("");
 const [onlyEnabled,setOnlyEnabled]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState("");
 useEffect(() => {
  if (!success) return;
  const timer=window.setTimeout(()=>setSuccess(""),4000);
  return ()=>window.clearTimeout(timer);
 },[success]);
 const clear=()=>{setError("");setSuccess("");};
 const catalogRevision=useLiveRevision("catalog","users");
 const refresh=async()=>{
  const [a,m,v]=await Promise.all([adminCatalogApi.areas(),adminCatalogApi.managers(),adminCatalogApi.versions()]);
  setItems(a);setManagers(m);setVersions(v);
  setAreasCatalog(await areasApi.list());
 };
 useEffect(()=>{let cancelled=false;
  Promise.all([adminCatalogApi.areas(),adminCatalogApi.managers(),adminCatalogApi.versions()])
   .then(([a,m,v])=>{if(!cancelled){setItems(a);setManagers(m);setVersions(v);setYear(current=>v.some(x=>x.year===current)?current:v[0]?.year??2023);}})
   .catch(e=>{if(!cancelled)setError(e.message||"No se pudieron cargar las áreas");})
   .finally(()=>{if(!cancelled)setLoading(false);});
  return()=>{cancelled=true;};
 },[catalogRevision]);
 const edit=(area?:AdminArea)=>{clear();setOriginalCode(area?.id??null);setForm(area?{...area}: {...blank});setView("edit");};
 const assign=async(area:AdminArea)=>{
  clear();setSelected(area);setView("assign");setFilter("");setOnlyEnabled(false);setLoading(true);
  try{const rows=await adminCatalogApi.series(year,area.id);setSeries(rows);setChosen(rows.filter(x=>x.enabled).map(x=>x.id));}
  catch(e){setError(e instanceof Error?e.message:"No se pudo consultar CADIDO");}
  finally{setLoading(false);}
 };
 const changeYear=async(value:number)=>{
  setYear(value);setFilter("");setOnlyEnabled(false);clear();
  if(!selected)return;
  setLoading(true);
  try{const rows=await adminCatalogApi.series(value,selected.id);setSeries(rows);setChosen(rows.filter(x=>x.enabled).map(x=>x.id));}
  catch(e){setError(e instanceof Error?e.message:"Error consultando versión");}
  finally{setLoading(false);}
 };
 const submitArea=async(event:FormEvent)=>{
  event.preventDefault();
  if(saving || !await confirm({title:editing?"Guardar cambios del área":"Registrar área",
   message:"Confirma los datos del área administrativa.",details:<p>{form.id} · {form.name}</p>,confirmText:"Guardar área"})) return;
  clear();setSaving(true);
  try{await adminCatalogApi.saveArea(form,originalCode);await refresh();setView("list");setSuccess(editing?"Área actualizada correctamente.":"Área registrada correctamente.");}
  catch(e){setError(e instanceof Error?e.message:"Error guardando área");}
  finally{setSaving(false);}
 };
 const saveAssignments=async()=>{
  if(!selected || saving || !await confirm({title:"Guardar asignación CADIDO",
   message:"Se actualizarán los códigos autorizados para esta área en la edición elegida.",
   details:<p>{selected.name} · {year} · {chosen.length} {uiLabel("series")}</p>,confirmText:"Guardar asignación"})) return;
  clear();setSaving(true);
  try{
   await adminCatalogApi.saveSeries(selected.id,year,chosen);
   const rows=await adminCatalogApi.series(year,selected.id);setSeries(rows);
   setChosen(rows.filter(x=>x.enabled).map(x=>x.id));
   try{const catalog=await tramiteApi.catalog();setCadidoCatalog(catalog.sections,catalog.series);}
   catch{setSuccess("Asignación guardada. Actualiza la página para ver los cambios.");return;}
   setSuccess("Asignación actualizada correctamente.");
  }catch(e){setError(e instanceof Error?e.message:"Error asignando series");}
  finally{setSaving(false);}
 };
 const changeAreaState=async(area:AdminArea)=>{
  const active=!area.active;
  const confirmed=await confirm({
   title:active?"Reactivar área":"Deshabilitar área",
   message:active
    ? `¿Quieres reactivar ${area.name}? Volverá a estar disponible para asignación.`
    : `¿Quieres deshabilitar ${area.name}? Se conservarán los expedientes y sus vínculos históricos.`,
   confirmText:active?"Reactivar área":"Deshabilitar área",
   danger:!active,
  });
  if(!confirmed)return;
  clear();setSaving(true);
  try{
   const result=await adminCatalogApi.setAreaActive(area.id,active);
   setItems(result.areas);setAreasCatalog(await areasApi.list());
   setSuccess(active?"Área reactivada.":"Área deshabilitada. Sus expedientes siguen disponibles para consulta y transferencia.");
  }catch(error){setError(error instanceof Error?error.message:"No se pudo cambiar el estado.");}
  finally{setSaving(false);}
 };
 const deleteArea=async(area:AdminArea)=>{
  const confirmed=await confirm({
   title:"Eliminar área definitivamente",
   message:`¿Quieres eliminar ${area.name} (${area.id})? Los usuarios asignados conservarán sus cuentas y quedarán sin área.`,
   confirmText:"Eliminar área",
   danger:true,
  });
  if(!confirmed)return;
  clear();setSaving(true);
  try{
   const result=await adminCatalogApi.deleteArea(area.id);
   setItems(result.areas);
   setAreasCatalog(await areasApi.list());
   setSuccess("Área eliminada.");
  }catch(error){
   setError(error instanceof Error?error.message:"No se pudo eliminar el área.");
   try{setItems(await adminCatalogApi.areas());}catch{}
  }finally{setSaving(false);}
 };
 const visible=useMemo(()=>series.filter(x=>(!onlyEnabled||chosen.includes(x.id))&&
   (!filter||[x.code,x.name,x.section,x.sectionName].join(" ").toLowerCase().includes(filter.toLowerCase()))),
 [series,chosen,filter,onlyEnabled]);
 const back=()=>{clear();setView("list");setSelected(null);};
 const status=<>{error&&<div role="alert" className="inline-notice" style={{margin:"12px 0",color:"var(--work-error-fg, #9d253c)"}}>{error}</div>}
  {success&&<div role="status" className="success-banner" style={{margin:"12px 0"}}><Check size={17}/>{success}</div>}</>;
 if(loading&&view==="list")return <div className="surface" style={{padding:24}}>{uiLabel("Cargando áreas...")}</div>;
 if(view==="edit")return <div className="admin-form-page" data-admin-tour-screen="area-form">
  {dialog}
  <button className="text-button" onClick={back}><ArrowLeft size={17}/>{uiLabel("Volver al catálogo")}</button>
  <div className="surface form-surface admin-catalog-surface">
   <div className="surface-heading"><div className="heading-icon"><Pencil size={22}/></div><div>
    <h2>{editing?"Editar área administrativa":"Registrar área administrativa"}</h2>
    <p>{uiLabel("Configura el encargado y los códigos autorizados para esta área.")}</p>
   </div></div>{status}
   <form onSubmit={submitArea}>
    <div className="form-grid">
     <label className="form-field"><span>{uiLabel("Código de área *")}</span><input required maxLength={32}
      value={form.id} onChange={e=>setForm({...form,id:e.target.value})}/></label>
     <label className="form-field"><span>{uiLabel("Nombre del área *")}</span><input required maxLength={200}
      value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
     <label className="form-field"><span>{uiLabel("Área superior")}</span><select disabled defaultValue="">
      <option value="">{uiLabel("Oficina de Representación")}</option>
     </select></label>
     <label className="form-field"><span>{uiLabel("Encargado de área")}</span><select value={form.managerId??""}
      onChange={e=>setForm({...form,managerId:e.target.value?Number(e.target.value):null})}>
      <option value="">{uiLabel("Sin asignar")}</option>{managers.filter(x=>x.isAdmin || x.areaId===originalCode)
       .map(u=><option key={u.id} value={u.id}>{u.name}{u.isAdmin ? " · Administrador" : ""} ({u.email})</option>)}
     </select></label>
    </div>
    <p className="catalog-note">{uiLabel("Puedes asignar a un administrador activo o a un usuario activo de esta área con rol «Encargado de área».")}</p>
    <div className="form-actions"><button className="button button--secondary" type="button" onClick={back}>{uiLabel("Cancelar")}</button>
     <button className="button button--primary" disabled={saving} type="submit">{saving?"Guardando...":"Guardar área"}</button></div>
   </form>
  </div></div>;
 if(view==="assign"&&selected)return <div className="admin-form-page" data-admin-tour-screen="area-cadido">
  {dialog}
  <button className="text-button" onClick={back}><ArrowLeft size={17}/>{uiLabel("Volver al catálogo")}</button>
  <div className="surface form-surface admin-catalog-surface">
   <div className="surface-heading"><div className="heading-icon"><FolderTree size={22}/></div><div>
    <h2>{uiLabel("Asignar códigos CADIDO")}</h2><p><strong>{selected.name}</strong> · {selected.id}{uiLabel(". Cada edición conserva sus propias series.")}</p>
   </div></div>{status}
   <div className="form-grid">
    <label className="form-field"><span>{uiLabel("Edición del catálogo")}</span><select value={year} onChange={e=>void changeYear(Number(e.target.value))}>
     {versions.map(v=><option key={v.id} value={v.year}>{v.year} — {v.name}</option>)}</select></label>
    <label className="form-field"><span>{uiLabel("Buscar sección, código o serie")}</span><input value={filter}
      onChange={e=>setFilter(e.target.value)} placeholder={uiLabel("Ej. 4C.3 / Recursos humanos")}/></label>
   </div>
   <div className="admin-catalog-actions">
    <button className="button button--secondary" type="button" onClick={()=>setOnlyEnabled(!onlyEnabled)}>
     {onlyEnabled?"Mostrar todos":"Solo seleccionados"} ({chosen.length})
    </button>
   </div>
   <p className="catalog-note">{uiLabel("Marcar autoriza nuevos expedientes en esta área. Desmarcar impide nuevas altas, pero jamás elimina el código ni los expedientes históricos asociados.")}</p>
   {loading?<p>{uiLabel("Cargando series...")}</p>:<div className="table-scroll admin-cadido-assignment-table">
    <table className="data-table"><thead><tr><th>{uiLabel("Habilitar")}</th><th>{uiLabel("Código")}</th><th>{uiLabel("Sección")}</th><th>{uiLabel("Serie")}</th><th>{uiLabel("Plazos AT / AC")}</th><th>{uiLabel("Expedientes históricos")}</th></tr></thead>
    <tbody>{visible.map(s=><tr key={s.id}><td><input aria-label={"Autorizar "+s.code} type="checkbox"
     checked={chosen.includes(s.id)} disabled={!s.active} onChange={e=>setChosen(prev=>e.target.checked?[...prev,s.id]:prev.filter(x=>x!==s.id))}/></td>
     <td><span className="record-id">{s.code}</span></td><td>{s.sectionName}</td><td>{s.name}</td><td>{s.tramiteYears ?? '—'} / {s.concentrationYears ?? '—'}</td><td>{s.records}</td></tr>)}
    {!visible.length&&<tr><td colSpan={6}>{uiLabel("No hay códigos con estos filtros.")}</td></tr>}</tbody></table></div>}
   <div className="form-actions"><button className="button button--secondary" type="button" onClick={back}>{uiLabel("Volver")}</button>
    <button className="button button--primary" type="button" disabled={saving||loading} onClick={()=>void saveAssignments()}>
      <ShieldCheck size={17}/>{saving?"Guardando...":"Guardar asignación ("+chosen.length+")"}
    </button></div>
  </div></div>;
 return <div className="surface table-surface admin-catalog-surface">
  {dialog}
  <div className="table-titlebar"><div><h2>{uiLabel("Catálogo de áreas")}</h2>
   <p>{uiLabel("Administra áreas, responsables de archivo y series CADIDO autorizadas por edición.")}</p></div>
   <button className="button button--primary" onClick={()=>edit()}><Plus size={17}/>{" "}{uiLabel("Registrar área")}</button>
  </div>{status}
  <div className="table-scroll"><table className="data-table admin-area-catalog-table"><thead><tr>
   <th>{uiLabel("Código")}</th><th>{uiLabel("Área administrativa")}</th><th>{uiLabel("Área superior")}</th><th>{uiLabel("Encargado")}</th><th>{uiLabel("Estado")}</th><th>{uiLabel("Operaciones")}</th>
  </tr></thead><tbody>{items.map(a=><tr key={a.id}>
   <td><span className="record-id">{a.id}</span></td><td><strong className="cell-primary">{a.name}</strong></td>
   <td>{a.parent}</td><td>{a.manager||uiLabel("Sin asignar")}</td>
   <td><span className={a.active?"admin-catalog-state":"admin-catalog-state is-inactive"}>{a.active?"Activa":"Inactiva"}</span></td>
   <td><div className="admin-catalog-actions">
    {Boolean(a.active) && <button className="button button--secondary" onClick={()=>edit(a)}><Pencil size={15}/>{" "}{uiLabel("Editar / Encargado")}</button>}
    {Boolean(a.active) && <button className="button button--primary" onClick={()=>void assign(a)}><FolderTree size={15}/>{" "}{uiLabel("Asignar CADIDO")}</button>}
    <button className={a.active?"button button--danger-outline":"button button--secondary"} disabled={saving} onClick={()=>void changeAreaState(a)}>{a.active?<Archive size={15}/>:<RotateCcw size={15}/>} {a.active?"Deshabilitar":"Reactivar"}</button>
    {Boolean(a.canDelete)&&<button className="button button--danger-outline" type="button" disabled={saving}
      aria-label={`Eliminar ${a.name}`} title={uiLabel("Eliminar área definitivamente")} onClick={()=>void deleteArea(a)}><Trash2 size={16} aria-hidden="true"/></button>}
   </div></td></tr>)}{!items.length&&<tr><td colSpan={6}>{uiLabel("Sin áreas registradas.")}</td></tr>}</tbody></table></div>

 </div>;
}
