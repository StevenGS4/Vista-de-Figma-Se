import { useLocalizedLabels } from "./interfaceLabels";
import { todayInTepic } from "./tepicTime";
import { useLiveRevision } from "./liveEvents";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download,
  Eye, FileSpreadsheet, FilterX, FolderArchive, Search, ShieldCheck, SlidersHorizontal
} from "lucide-react";
import { type UserRecord, type Role, areaName, areas } from "./data";
import { primaryTransferApi, type PrimaryCandidate, type PrimaryFilters, type PrimaryPreviewRow, type PrimaryPeriod } from "./api";

const periods: {value:PrimaryPeriod;label:string;blocks:number}[]=[
 {value:"all",label:"Todas las fechas",blocks:0},
 {value:"week",label:"Semana",blocks:53},
 {value:"twoweeks",label:"Cada 14 días",blocks:27},
 {value:"fortnight",label:"Quincena (1–15 / 16–fin)",blocks:24},
 {value:"month",label:"Mes",blocks:12},
 {value:"bimester",label:"Bimestre",blocks:6},
 {value:"trimester",label:"Trimestre",blocks:4},
 {value:"fourmonth",label:"Cuatrimestre",blocks:3},
 {value:"semester",label:"Semestre",blocks:2},
 {value:"year",label:"Año completo",blocks:1},
 {value:"custom",label:"Rango personalizado",blocks:0},
];

const initial:PrimaryFilters={
 period:"all",year:Number(todayInTepic().slice(0,4)),block:1,from:"",to:"",
 dateField:"opening",stage:"ambos",area:"",creator:"",
 section:"",series:"",cadido:"",recordIds:[],
};
const readable=(value:string)=>value?new Date(value.slice(0,10)+"T12:00:00").toLocaleDateString("es-MX"):"Sin fecha";
const groupBySeries=(list:PrimaryCandidate[])=>{
 const groups=new Map<string,PrimaryCandidate[]>();
 for(const item of list){
  const key=JSON.stringify([item.sectionCode,item.cadidoCode]);
  const group=groups.get(key);
  if(group)group.push(item);
  else groups.set(key,[item]);
 }
 return [...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],"es",{numeric:true}));
};
type Preview={total:number;seriesCount:number;areas:number;records:PrimaryPreviewRow[];truncated:boolean};

export default function PrimaryTransferBuilder({
  currentUser,role,onBack,
}:{
  currentUser:UserRecord;role:Role;onBack:()=>void;
}){
  const uiLabel = useLocalizedLabels();
 const inventoryRevision=useLiveRevision("records","transfers","catalog","users");
 const isAdmin=role==="Administrador / Coordinador";
 const [draft,setDraft]=useState<PrimaryFilters>(initial);
 const [applied,setApplied]=useState<PrimaryFilters>(initial);
 const [dirty,setDirty]=useState(false);
 const [candidates,setCandidates]=useState<PrimaryCandidate[]>([]);
 const [catalog,setCatalog]=useState<PrimaryCandidate[]>([]);
 const [creators,setCreators]=useState<{id:string;name:string}[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const [preview,setPreview]=useState<Preview|null>(null);
 const [previewBusy,setPreviewBusy]=useState(false);
 const [downloading,setDownloading]=useState(false);
 const [success,setSuccess]=useState("");
 const [keyword,setKeyword]=useState("");
 const [page,setPage]=useState(1);
 const [expanded,setExpanded]=useState<string[]>([]);
 const [records,setRecords]=useState<string[]>([]);
 const [tab,setTab]=useState<"filters"|"selection"|"preview">("filters");

 const change=<K extends keyof PrimaryFilters>(key:K,value:PrimaryFilters[K])=>{
  setDraft(prev=>({...prev,[key]:value}));setDirty(true);setPreview(null);
 };
 const load=async(filters:PrimaryFilters)=>{
  setLoading(true);setError("");setSuccess("");
  try{
   const data=await primaryTransferApi.options({...filters,recordIds:[]});
   setCandidates(data.records);setApplied({...filters});
   if(!catalog.length){setCatalog(data.records);setCreators(data.creators);}
   setRecords([]);setKeyword("");
   setPreview(null);setPage(1);setExpanded([]);setDirty(false);
   setTab("selection");
  }catch(e){setError(e instanceof Error?e.message:"No se pudieron consultar los expedientes.");}
  finally{setLoading(false);}
 };
 useEffect(()=>{
  let active=true;
  primaryTransferApi.options({...initial,recordIds:[]}).then(data=>{
   if(active){setCatalog(data.records);setCreators(data.creators);}
  }).catch(e=>{if(active)setError(e instanceof Error?e.message:"No se pudieron consultar los expedientes.");});
  return ()=>{active=false;};
 },[inventoryRevision]);
 useEffect(()=>{
  if(tab==="filters")return;
  let active=true;
  primaryTransferApi.options({...applied,recordIds:[]}).then(data=>{
   if(!active)return;
   setCandidates(data.records);
   const ids=new Set(data.records.map(record=>record.id));
   setRecords(current=>current.every(id=>ids.has(id))?current:current.filter(id=>ids.has(id)));
  }).catch(e=>{if(active)setError(e instanceof Error?e.message:"No se pudieron actualizar los expedientes.");});
  return ()=>{active=false;};
 },[inventoryRevision,applied,tab]);
 useEffect(()=>{
  if(!success)return;
  const timeout=window.setTimeout(()=>setSuccess(""),4000);
  return ()=>window.clearTimeout(timeout);
 },[success]);
 const filtered=useMemo(()=>{
  const q=keyword.toLowerCase().trim();
  return groupBySeries(candidates.filter(r=>!q||
   [r.title,r.recordNumber,r.archiveClassificationCode,r.series,r.section,areaName(r.areaId)]
    .some(value=>(value||"").toLowerCase().includes(q))));
 },[candidates,keyword]);
 const limit=8, pages=Math.max(1,Math.ceil(filtered.length/limit));
 const visiblePage=Math.min(page,pages);
 const pageGroups=filtered.slice((visiblePage-1)*limit,visiblePage*limit);
 const options=periods.find(p=>p.value===draft.period)||periods[0];
 const sections=new Map(catalog.map(r=>[r.sectionCode,r.section]));
 const series=new Map(catalog.filter(r=>!draft.section||r.sectionCode===draft.section)
  .map(r=>[r.cadidoCode,r.series]));
 const activeSelection:PrimaryFilters={...applied,recordIds:records};
 useEffect(()=>{
  if(tab!=="preview" || dirty)return;
  if(!records.length){setPreview(null);return;}
  let active=true;
  primaryTransferApi.preview({...applied,recordIds:records}).then(data=>{
   if(active)setPreview(data);
  }).catch(e=>{if(active){setPreview(null);setError(e instanceof Error?e.message:"No se pudo actualizar la vista previa.");}});
  return ()=>{active=false;};
 },[inventoryRevision,applied,records,tab,dirty]);
 const selectedSet=new Set(records);
 const selectionCount=records.length;
 const toggleRecord=(id:string)=>{
  setRecords(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  setPreview(null);
 };
 const validate=()=>!dirty&&selectionCount>0;
 const showPreview=async()=>{
  if(!validate()){setError(dirty?"Aplica los filtros antes de generar la vista previa.":"Selecciona al menos un expediente.");return;}
  setPreviewBusy(true);setError("");
  try{setPreview(await primaryTransferApi.preview(activeSelection));setTab("preview");}
  catch(e){setError(e instanceof Error?e.message:"No se pudo preparar la vista previa.");}
  finally{setPreviewBusy(false);}
 };
 const download=async()=>{
  if(!preview||!validate()){setError("Genera primero una vista previa actualizada.");return;}
  setDownloading(true);setError("");
  try{await primaryTransferApi.download(activeSelection);setSuccess("Inventario Excel descargado correctamente.");}
  catch(e){setError(e instanceof Error?e.message:"No se pudo descargar el Excel.");}
  finally{setDownloading(false);}
 };
 return <div className="primary-builder">
  <div className="record-form-top">
   <div>
    <button className="text-button" type="button" onClick={onBack}><ArrowLeft size={16}/>{" "}{uiLabel("Volver a tipos de inventario")}</button>
    <h2>{uiLabel("Concentrado documental")}</h2>
    <p>{uiLabel("Filtra por sección y serie documental y elige los expedientes que quieres incluir.")}</p>
   </div>
   <span className="record-mode"><FileSpreadsheet size={16}/>{" "}{uiLabel("Reporte documental")}</span>
  </div>
  <section className="surface primary-builder__note">
   <ShieldCheck size={19}/>
   <span>{uiLabel("Este reporte reúne los expedientes seleccionados en una hoja. El formato de Transferencia Documental Primaria se descarga desde la solicitud en el módulo Transferencias.")}</span>
  </section>
  <nav className="primary-builder__tabs" aria-label={uiLabel("Pasos de preparación")}>
   <button type="button" disabled={loading||previewBusy||downloading} className={tab==="filters"?"is-active":""} onClick={()=>setTab("filters")}><SlidersHorizontal size={16}/>{" "}{uiLabel("1. Filtros")}</button>
   <button type="button" disabled={loading||previewBusy||downloading} className={tab==="selection"?"is-active":""} onClick={()=>setTab("selection")}><FolderArchive size={16}/>{" "}{uiLabel("2. Selección")}</button>
   <button type="button" disabled={!preview||downloading} className={tab==="preview"?"is-active":""} onClick={()=>setTab("preview")}><Eye size={16}/>{" "}{uiLabel("3. Vista previa")}</button>
  </nav>
  {error&&<div className="validation-summary" role="alert">{error}</div>}
  {success&&<div className="toast record-toast" role="status">{success}</div>}
  {tab==="filters"&&<section className="surface primary-builder__panel">
   <div className="primary-builder__heading"><CalendarDays size={18}/><div><h3>{uiLabel("Filtrar documentación")}</h3><p>{uiLabel("Combina fechas, clasificación y usuarios. Al aplicar los filtros se actualizan los expedientes disponibles.")}</p></div></div>
   <fieldset className="primary-builder__filters" disabled={loading}>
    <label className="form-field"><span>{uiLabel("Etapa documental")}</span><select value={draft.stage} onChange={e=>change("stage",e.target.value as PrimaryFilters["stage"])}>
     <option value="ambos">{uiLabel("Trámite y concentración")}</option><option value="tramite">{uiLabel("Solo en trámite")}</option><option value="concentracion">{uiLabel("Solo en concentración")}</option>
    </select></label>
    <label className="form-field"><span>{uiLabel("Fecha inicial")}</span>
      <input type="date" aria-label={uiLabel("Fecha inicial de apertura del expediente")} value={draft.from}
       max={draft.period==="custom" ? draft.to || undefined : undefined}
       onChange={e=>change("from",e.target.value)}/>
    </label>
    <label className="form-field"><span>{uiLabel("Periodo")}</span><select value={draft.period} onChange={e=>{change("period",e.target.value as PrimaryPeriod);change("block",1);}}>
      {periods.map(x=><option key={x.value} value={x.value}>{x.value==="all"&&draft.from?"Desde la fecha inicial":x.label}</option>)}
    </select></label>
    {draft.period!=="all"&&draft.period!=="custom"&&<label className="form-field"><span>{uiLabel("Año")}</span><input type="number" min={1900} max={2200} value={draft.year} onChange={e=>change("year",Number(e.target.value))}/></label>}
    {options.blocks>1&&<label className="form-field"><span>{draft.period==="month"?"Mes":"Periodo número"}</span>
      <select value={draft.block} onChange={e=>change("block",Number(e.target.value))}>
       {Array.from({length:options.blocks},(_,i)=>i+1).map(n=><option key={n} value={n}>
        {draft.period==="month"?new Date(2026,n-1,1).toLocaleDateString("es-MX",{month:"long"}):"Periodo "+n}
       </option>)}
      </select></label>}
    {draft.period==="custom"&&<>
      <label className="form-field"><span>{uiLabel("Fecha final")}</span><input type="date" min={draft.from || undefined} value={draft.to} onChange={e=>change("to",e.target.value)}/></label>
    </>}
    <label className="form-field"><span>{uiLabel("Área administrativa")}</span><select disabled={!isAdmin} value={isAdmin?draft.area:currentUser.areaId} onChange={e=>change("area",e.target.value)}>
      {isAdmin&&<option value="">{uiLabel("Todas las áreas")}</option>}
      {areas.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
    </select></label>
    <label className="form-field"><span>{uiLabel("Usuario creador")}</span><select disabled={role==="Personal de área"} value={draft.creator} onChange={e=>change("creator",e.target.value)}>
      <option value="">{role==="Personal de área"?"Solo mis expedientes":"Todos los usuarios autorizados"}</option>
      {creators.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}
    </select></label>
    <label className="form-field"><span>{uiLabel("Sección CADIDO")}</span><select value={draft.section} onChange={e=>{change("section",e.target.value);change("series","");}}>
      <option value="">{uiLabel("Todas las secciones")}</option>{[...sections].map(([code,name])=><option key={code} value={code}>{code} · {name}</option>)}
    </select></label>
    <label className="form-field"><span>{uiLabel("Serie CADIDO")}</span><select value={draft.series} onChange={e=>change("series",e.target.value)}>
      <option value="">{uiLabel("Todas las series")}</option>{[...series].map(([code,name])=><option key={code} value={code}>{code} · {name}</option>)}
    </select></label>
    <label className="form-field primary-builder__wide"><span>{uiLabel("Buscar nomenclatura CADIDO")}</span>
     <input placeholder={uiLabel("Ej. SEMARNAT.1C.11")} value={draft.cadido} onChange={e=>change("cadido",e.target.value)}/>
    </label>
   </fieldset>
   <div className="primary-builder__toolbar">
    <button disabled={loading} className="button button--secondary" type="button" onClick={()=>{setDraft(initial);setDirty(true);setPreview(null);}}><FilterX size={16}/>{" "}{uiLabel("Limpiar filtros")}</button>
    <button className="button button--primary" type="button" disabled={loading} onClick={()=>void load(draft)}><Search size={16}/>{loading?"Consultando...":"Aplicar filtros y seleccionar"}</button>
   </div>
  </section>}
  {tab==="selection"&&<section className="surface primary-builder__panel">
   <div className="primary-builder__heading"><FolderArchive size={18}/><div>
    <h3>{uiLabel("Seleccionar expedientes por serie")}</h3>
    <p>{candidates.length}{" "}{uiLabel("expedientes elegibles según los filtros aplicados.")}</p></div>
   </div>
   {dirty&&<div className="primary-builder__warning">{uiLabel("Cambiaste filtros. Regresa al paso 1 y presiona «Aplicar filtros» antes de continuar.")}</div>}
   <div className="primary-builder__controls">
    <label className="search-box"><Search size={16}/><input value={keyword} onChange={e=>{setKeyword(e.target.value);setPage(1);}}
      placeholder={uiLabel("Buscar expediente, asunto, serie o CADIDO...")} aria-label={uiLabel("Buscar documentos")}/></label>
    <strong>{selectionCount}{" "}{uiLabel("expedientes seleccionados")}</strong>
   </div>
   {loading?<div className="primary-builder__empty">{uiLabel("Consultando expedientes...")}</div>:
     !filtered.length?<div className="primary-builder__empty">{uiLabel("No hay documentos que coincidan con los filtros o la búsqueda.")}</div>:
     <div className="primary-builder__inventory-list">
      {pageGroups.map(([key,rows])=><article key={key} className="primary-builder__inventory">
       <div className="primary-builder__inventory-head">
        <div className="primary-builder__inventory-title"><strong>{rows[0].cadidoCode} · {rows[0].series}</strong>
         <span>{rows[0].section} · {rows.length}{" "}{uiLabel("expedientes")}</span>
        </div>
        <button type="button" className="button button--secondary" aria-expanded={expanded.includes(key)}
         onClick={()=>setExpanded(v=>v.includes(key)?v.filter(x=>x!==key):[...v,key])}>
         {expanded.includes(key)?"Ocultar":"Ver"}{" "}{uiLabel("expedientes")}{" "}<ChevronDown size={15}/>
        </button>
       </div>
       {expanded.includes(key)&&<div className="table-scroll"><table className="data-table">
        <thead><tr><th>{uiLabel("Elegir")}</th><th>{uiLabel("Expediente")}</th><th>{uiLabel("Asunto")}</th><th>CADIDO</th><th>{uiLabel("Área")}</th><th>{uiLabel("Etapa")}</th><th>{uiLabel("Apertura")}</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>
          <td><input type="checkbox" aria-label={"Seleccionar expediente "+row.recordNumber}
           disabled={previewBusy||dirty} checked={selectedSet.has(row.id)} onChange={()=>toggleRecord(row.id)}/></td>
          <td><strong>{row.recordNumber}</strong></td><td>{row.title}</td><td>{row.archiveClassificationCode||row.cadidoCode}</td>
          <td>{areaName(row.areaId)}</td><td>{row.stage==="Archivo de concentración"?uiLabel("Concentración"):"Trámite"}</td><td>{readable(row.openDate)}</td>
        </tr>)}</tbody>
       </table></div>}
      </article>)}
     </div>}
   {filtered.length>limit&&<div className="primary-builder__pagination">
    <button type="button" disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ChevronLeft size={16}/></button>
    <span>{uiLabel("Página")}{" "}{visiblePage}{" "}{uiLabel("de")}{" "}{pages}</span>
    <button type="button" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}><ChevronRight size={16}/></button>
   </div>}
   <div className="primary-builder__toolbar">
    <button type="button" className="button button--secondary" disabled={previewBusy} onClick={()=>{setTab("filters");setPreview(null);}}><ArrowLeft size={16}/>{" "}{uiLabel("Modificar filtros")}</button>
    <button type="button" className="button button--primary" disabled={previewBusy||loading||!validate()} onClick={()=>void showPreview()}>
      <Eye size={16}/>{previewBusy?"Preparando vista...":"Vista previa de la selección"}
    </button>
   </div>
  </section>}
  {tab==="preview"&&<section className="surface primary-builder__panel">
   <div className="primary-builder__heading"><Eye size={18}/><div><h3>{uiLabel("Vista previa del consolidado")}</h3><p>{uiLabel("Revisa los documentos que compondrán el archivo antes de descargarlo.")}</p></div></div>
   {!preview?<div className="primary-builder__empty">{uiLabel("Genera la vista previa desde el paso 2 para comprobar tu selección.")}</div>:<>
    <div className="primary-builder__stats"><div><span>{uiLabel("Expedientes")}</span><strong>{preview.total}</strong></div>
     <div><span>{uiLabel("Series")}</span><strong>{preview.seriesCount}</strong></div>
     <div><span>{uiLabel("Áreas")}</span><strong>{preview.areas}</strong></div></div>
    <div className="table-scroll"><table className="data-table">
     <thead><tr><th>{uiLabel("Serie documental")}</th><th>{uiLabel("Expediente")}</th><th>{uiLabel("Asunto")}</th><th>CADIDO</th><th>{uiLabel("Etapa")}</th><th>{uiLabel("Fecha de apertura")}</th></tr></thead>
     <tbody>{preview.records.map(r=><tr key={r.id}>
       <td><strong>{r.cadidoCode} · {r.series}</strong></td><td>{r.recordNumber}</td><td>{r.title}</td>
       <td>{r.archiveClassificationCode}</td><td>{r.stage==="Archivo de concentración"?uiLabel("Concentración"):"Trámite"}</td>
       <td>{readable(r.openDate)}</td>
     </tr>)}</tbody>
    </table></div>
    {preview.truncated&&<p className="primary-builder__warning">{uiLabel("Vista previa de los primeros 250 expedientes. El XLSX contendrá los")}{" "}{preview.total}{" "}{uiLabel("expedientes seleccionados.")}</p>}
   </>}
   <div className="primary-builder__toolbar">
    <button className="button button--secondary" type="button" onClick={()=>setTab("selection")}><ArrowLeft size={16}/>{" "}{uiLabel("Volver a la selección")}</button>
    <button className="button button--primary" type="button" disabled={!preview||!preview.total||downloading} onClick={()=>void download()}>
     <Download size={16}/>{downloading?"Generando Excel...":"Descargar Excel seleccionado"}
    </button>
   </div>
  </section>}
 </div>;
}
