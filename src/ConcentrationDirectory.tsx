import { useInterfaceText } from "./WorkspacePreferences";
import { Fragment, useId, useMemo, useState, type ReactNode } from "react";
import { Archive, ChevronDown, ChevronLeft, ChevronRight, Files, FolderTree, LockKeyhole, Search, SlidersHorizontal } from "lucide-react";
import { areaName } from "./data";
import type { ArchivalRecord } from "./records";

const PAGE_SIZE=5;
const MAX_OPEN=2;
const toggleExpanded=(items:string[],key:string)=>
  items.includes(key) ? items.filter(item=>item!==key) : [...items,key].slice(-MAX_OPEN);
const order=(a:string,b:string)=>a.localeCompare(b,"es",{numeric:true});
const fold=(value:string)=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es");
const matches=(query:string,...fields:(string|undefined)[])=>{
  const search=fold(query);
  return !search||fields.some(value=>value&&fold(value).includes(search));
};
const sectionName=(r:ArchivalRecord)=>r.cadidoSectionName||r.cadidoSectionId||"Sin sección";
const seriesName=(r:ArchivalRecord)=>[r.cadidoCode,r.cadidoSeriesName].filter(Boolean).join(" · ")||"Sin serie";
const seriesKey=(r:ArchivalRecord)=>JSON.stringify([r.cadidoSectionId,r.cadidoCode||r.cadidoSeriesId]);
const created=(r:ArchivalRecord)=>r.openDate||r.inventoryDate;
const yearOf=(r:ArchivalRecord)=>r.archiveClassificationCode?.match(/\.(\d{4})$/)?.[1]||
  r.recordYear||created(r)?.slice(0,4)||"";
const added=(r:ArchivalRecord)=>r.receptionDate||r.transferAcceptedDate||r.transferDate||r.inventoryDate;
const latestFirst=(a:ArchivalRecord,b:ArchivalRecord)=>
  order(added(b)||"",added(a)||"")||order(b.id,a.id);
const date=(value?:string)=>{
  if(!value)return "—";
  const [year,month,day]=value.slice(0,10).split("-");
  return day?`${day}/${month}/${year}`:"—";
};

type Option=[string,string];
function options(records:ArchivalRecord[],key:(r:ArchivalRecord)=>string,label:(r:ArchivalRecord)=>string):Option[]{
  return [...new Map(records.filter(r=>key(r)).map(r=>[key(r),label(r)] as Option))]
    .sort((a,b)=>order(a[1],b[1]));
}
const years=(records:ArchivalRecord[])=>options(records,yearOf,yearOf).reverse();
function Select({label,value,onChange,items,all}:{
  label:string;value:string;onChange:(s:string)=>void;items:Option[];all:string;
}){
  return <label className="form-field">
    <span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>
      <option value="">{all}</option>
      {items.map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select>
  </label>;
}

const initial={year:"",section:"",series:"",area:"",owner:"",edition:"",availability:"",from:"",to:""};
type Filters=typeof initial;

export default function ConcentrationDirectory({records,initialSearch,canEdit,canFilterArea,canFilterOwner,actions,onView,isLocked}:{
  records:ArchivalRecord[];initialSearch:string;canEdit:boolean;canFilterArea:boolean;canFilterOwner:boolean;
  actions:(record:ArchivalRecord)=>ReactNode;onView?:(record:ArchivalRecord)=>void;isLocked:(record:ArchivalRecord)=>boolean;
}){
  const t = useInterfaceText();
  const [query,setQuery]=useState(initialSearch);
  const [filters,setFilters]=useState<Filters>(initial);
  const [more,setMore]=useState(false);
  const [page,setPage]=useState(1);
  const [expanded,setExpanded]=useState<string[]>([]);
  const change=(key:keyof Filters,value:string)=>{
    setFilters(current=>({...current,[key]:value,
      ...(key==="section"?{series:""}:key==="series"&&value?{section:JSON.parse(value)[0]}:key==="area"?{owner:""}:{})}));
    setPage(1);
  };
  const groups=useMemo(()=>{
    const sections=new Map<string,{records:ArchivalRecord[];series:Map<string,ArchivalRecord[]>}>();
    const visible=[...new Map(records.map(record=>[record.id,record])).values()].filter(r=>
      matches(query,r.title,r.recordNumber,r.cadidoSectionId,sectionName(r),r.cadidoSeriesId,seriesName(r))
      &&(!filters.year||yearOf(r)===filters.year)&&(!filters.section||r.cadidoSectionId===filters.section)&&
      (!filters.series||seriesKey(r)===filters.series)&&(!filters.area||r.areaId===filters.area)&&
      (!filters.owner||r.createdBy===filters.owner)&&(!filters.edition||r.cadidoYear===filters.edition)&&
      (!filters.availability||r.availability===filters.availability)&&
      (!filters.from||Boolean(added(r)&&added(r)>=filters.from))&&(!filters.to||Boolean(added(r)&&added(r)<=filters.to)));
    for(const record of visible.sort(latestFirst)){
      const section=sections.get(record.cadidoSectionId)??{records:[] as ArchivalRecord[],series:new Map<string,ArchivalRecord[]>()};
      sections.set(record.cadidoSectionId,section);
      section.records.push(record);
      const key=seriesKey(record),series=section.series.get(key)??[];
      series.push(record);
      section.series.set(key,series);
    }
    return [...sections];
  },[records,query,filters]);
  const pages=Math.max(1,Math.ceil(groups.length/PAGE_SIZE));
  const current=Math.min(page,pages);
  const sections=options(records,r=>r.cadidoSectionId,sectionName);
  const related=records.filter(r=>!filters.section||r.cadidoSectionId===filters.section);
  const ownArea=records.filter(r=>!filters.area||r.areaId===filters.area);
  const areas=options(records,r=>r.areaId,r=>r.areaName||areaName(r.areaId));
  const hasExtra=Boolean(filters.area||filters.owner||filters.edition||filters.availability||filters.from||filters.to);
  return <>
    <div className="records-page-heading concentration-directory__page-heading"><div>
      <h2>{t("Archivo de concentración","Records Center")}</h2>
      <p>{t("Consulta los expedientes transferidos por sección y serie documental.","Browse transferred records by section and series.")}</p>
    </div></div>
    <section className="surface records-table-card concentration-directory"
      data-concentration-edit={canEdit} data-concentration-detail={Boolean(onView)}>
      <header className="records-filter-head concentration-directory__heading">
        <Archive size={17} aria-hidden="true"/>
        <h3>{t("Secciones documentales","Records Sections")}</h3>
      </header>
      <div className="records-filters concentration-directory__filters">
        <label className="search-box records-search"><Search size={15} aria-hidden="true"/>
          <input type="search" aria-label={t("Buscar por expediente, sección o serie","Search by record, section or series")} placeholder={t("Expediente, sección o serie","Record, section or series")}
            value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
        </label>
        <Select label={t("Año","Year")} items={years(records)} value={filters.year} onChange={v=>change("year",v)} all={t("Todos los años","All years")}/>
        <Select label={t("Sección","Section")} items={sections} value={filters.section} onChange={v=>change("section",v)} all={t("Todas las secciones","All sections")}/>
        <Select label={t("Serie","Series")} items={options(related,seriesKey,seriesName)} value={filters.series} onChange={v=>change("series",v)} all={t("Todas las series","All series")}/>
        <button type="button" className="button button--secondary" aria-expanded={more} aria-controls="concentration-extra"
          onClick={()=>setMore(open=>!open)}>
          <SlidersHorizontal size={15} aria-hidden="true"/>{more?t("Ocultar filtros","Hide filters"):t("Más filtros","More filters")}
          {hasExtra&&<span className="tramite-filter-dot" aria-label={t("Hay filtros adicionales aplicados","Additional filters are active")}/>}
        </button>
        {(query||Object.values(filters).some(Boolean))&&<button type="button" className="button button--secondary"
          onClick={()=>{setQuery("");setFilters(initial);setPage(1);}}>{t("Limpiar filtros","Clear filters")}</button>}
      </div>
      <div id="concentration-extra" className="concentration-directory__extra" hidden={!more}>
        {(canFilterArea||areas.length>1)&&<Select label={t("Área generadora","Originating department")} items={areas} value={filters.area} onChange={v=>change("area",v)} all={t("Todas las áreas","All departments")}/>}
        {canFilterOwner&&<Select label={t("Usuario que registró el expediente","Registered by")}
          items={options(ownArea,r=>r.createdBy,r=>r.createdByName||`Usuario ${r.createdBy}`)}
          value={filters.owner} onChange={v=>change("owner",v)} all={t("Todos los usuarios","All users")}/>}
        <Select label={t("Edición CADIDO","CADIDO edition")} items={options(records,r=>r.cadidoYear||"",r=>r.cadidoYear||"")} value={filters.edition}
          onChange={v=>change("edition",v)} all={t("Todas las ediciones","All editions")}/>
        <Select label={t("Disponibilidad","Availability")} items={[["En archivo",t("En archivo","In storage")],["Prestado",t("En préstamo","On loan")]]}
          value={filters.availability} onChange={v=>change("availability",v)} all={t("Todas las disponibilidades","Any availability")}/>
        <label className="form-field"><span>{t("Ingreso a Concentración desde","Received from")}</span><input type="date" value={filters.from}
          max={filters.to||undefined} onChange={e=>change("from",e.target.value)}/></label>
        <label className="form-field"><span>{t("Ingreso a Concentración hasta","Received through")}</span><input type="date" value={filters.to}
          min={filters.from||undefined} onChange={e=>change("to",e.target.value)}/></label>
      </div>
      {filters.from&&filters.to&&filters.from>filters.to&&<p className="field-error" role="alert">{t("La fecha inicial debe ser anterior o igual a la final.","The start date must be on or before the end date.")}</p>}
      <div className="table-scroll">
        <table className="data-table records-table tramite-inventory-list concentration-directory__table">
          <thead><tr><th>{t("Sección","Section")}</th><th>{t("Área generadora","Originating department")}</th><th>{t("Ingreso más reciente","Most recent receipt")}</th><th>{t("Series","Series")}</th><th>{t("Expedientes","Records")}</th></tr></thead>
          <tbody>{groups.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE).map(([key,group])=>{
            const open=expanded.includes(key);
            return <Fragment key={key}>
              <tr className={open?"concentration-directory__section-row is-open":"concentration-directory__section-row"}><td><button type="button" className="record-number-link concentration-inventory-toggle" aria-expanded={open}
                onClick={()=>setExpanded(items=>toggleExpanded(items,key))}>
                <FolderTree size={16} aria-hidden="true"/><strong>{sectionName(group.records[0])}</strong><ChevronDown size={15} className={open?"is-expanded":""} aria-hidden="true"/>
              </button></td>
              <td>{options(group.records,r=>r.areaId,r=>r.areaName||areaName(r.areaId)).map(([,name])=>name).join(", ")||"—"}</td>
              <td>{date(added(group.records[0]))}</td><td>{group.series.size}</td><td>{group.records.length}</td></tr>
              {open&&<tr><td colSpan={5} className="tramite-series-panel concentration-directory__section-content">
                <SeriesDirectory series={group.series} actions={actions} onView={onView} isLocked={isLocked}/>
              </td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
        {!groups.length&&<div className="empty-state"><Files size={30} aria-hidden="true"/><strong>{t("No se encontraron expedientes","No records found")}</strong></div>}
      </div>
      <div className="pagination">
        <span role="status">
          {t("Mostrando secciones","Showing sections")} {groups.length ? (current - 1) * PAGE_SIZE + 1 : 0}–
          {Math.min(current * PAGE_SIZE, groups.length)} {t("de","of")} {groups.length}
        </span>
        <div>
          <button type="button" aria-label={t("Página anterior","Previous page")} disabled={current === 1} onClick={() => setPage(current - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span>{t("Página","Page")} {current} {t("de","of")} {pages}</span>
          <button type="button" aria-label={t("Página siguiente","Next page")} disabled={current === pages} onClick={() => setPage(current + 1)}>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  </>;
}

function SeriesDirectory({series,actions,onView,isLocked}:{
  series:Map<string,ArchivalRecord[]>;actions:(record:ArchivalRecord)=>ReactNode;onView?:(record:ArchivalRecord)=>void;isLocked:(record:ArchivalRecord)=>boolean;
}){
  const t = useInterfaceText();
  const groupId = useId();
  const [filter,setFilter]=useState("");
  const [showFilter,setShowFilter]=useState(false);
  const [expanded,setExpanded]=useState<string[]>([]);
  return <div className="concentration-directory__series">
    <div className="concentration-directory__mini">
      <button type="button" className="button button--secondary" aria-expanded={showFilter} onClick={()=>setShowFilter(v=>!v)}>
        <SlidersHorizontal size={15} aria-hidden="true"/> {t("Filtrar por serie","Filter by series")} {filter&&t("· Activo","· Active")}
      </button>
      {showFilter&&<Select label={t("Serie de esta sección","Series in this section")} items={[...series].map(([key,items])=>[key,seriesName(items[0])])}
        value={filter} onChange={setFilter} all={t("Todas las series de la sección","All series in this section")}/>}
    </div>
    <table className="data-table tramite-series-table">
      <thead><tr><th>{t("Serie","Series")}</th><th>{t("Expediente más antiguo","Oldest record")}</th><th>{t("Ingreso más reciente","Most recent receipt")}</th><th>{t("Último expediente agregado","Most recently added record")}</th><th>{t("Expedientes","Records")}</th></tr></thead>
      {[...series].filter(([key])=>!filter||!series.has(filter)||key===filter).map(([key,items],index)=>{
        const open=expanded.includes(key);
        const detailsId = `${groupId}-${index}`;
        return <tbody key={key}>
          <tr className={open?"concentration-directory__series-row is-open":"concentration-directory__series-row"}><td><button type="button" className="record-number-link concentration-inventory-toggle" aria-expanded={open}
            aria-controls={open ? detailsId : undefined}
            onClick={()=>setExpanded(previous=>toggleExpanded(previous,key))}>
            <FolderTree size={16} aria-hidden="true"/><strong>{seriesName(items[0])}</strong><ChevronDown size={15} className={open?"is-expanded":""} aria-hidden="true"/>
          </button></td>
          <td>{date(items.map(created).filter(Boolean).sort()[0])}</td><td>{date(added(items[0]))}</td>
          <td>{items[0].title}</td><td>{items.length}</td></tr>
          {open&&<tr id={detailsId}><td colSpan={5} className="concentration-directory__expedients">
            <h4 className="concentration-directory__expedient-heading"><Files size={15} aria-hidden="true"/>{t("Expedientes de","Records in")} {seriesName(items[0])}</h4>
            <Expedients records={items} actions={actions} onView={onView} isLocked={isLocked}/>
            <p className="concentration-directory__series-end">{t("Fin de la serie","End of series")} · {seriesName(items[0])}</p>
          </td></tr>}
          <tr className="concentration-directory__series-gap" aria-hidden="true"><td colSpan={5} /></tr>
        </tbody>;
      })}
    </table>
  </div>;
}

function Expedients({records,actions,onView,isLocked}:{
  records:ArchivalRecord[];actions:(record:ArchivalRecord)=>ReactNode;onView?:(record:ArchivalRecord)=>void;isLocked:(record:ArchivalRecord)=>boolean;
}){
  const t = useInterfaceText();
  const [query,setQuery]=useState("");
  const [year,setYear]=useState("");
  const [more,setMore]=useState(false);
  const visible=records.filter(r=>matches(query,r.title,r.recordNumber)&&(!year||yearOf(r)===year));
  return <>
    <div className="concentration-directory__mini">
      <label className="search-box"><Search size={15} aria-hidden="true"/>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label={t("Buscar expediente en esta serie","Search for a record in this series")} placeholder={t("Buscar en esta serie","Search in this series")}/>
      </label>
      <button className="button button--secondary" type="button" aria-expanded={more} onClick={()=>setMore(v=>!v)}>
        <SlidersHorizontal size={15} aria-hidden="true"/> {t("Filtrar por año","Filter by year")} {year&&`· ${year}`}
      </button>
      {more&&<Select label={t("Año del expediente","Record year")} items={years(records)} value={year} onChange={setYear} all={t("Todos los años","All years")}/>}
    </div>
    <div className="table-scroll">
      <table className="data-table concentration-expedient-table">
        <thead><tr><th>{t("Expediente","Record")}</th><th>{t("Número","Number")}</th><th>{t("Folio","Reference")}</th><th>{t("Legajos","Folders")}</th><th>{t("Elaboración","Created")}</th>
          <th>{t("Actualización","Updated")}</th><th>{t("Transferencia","Transferred")}</th><th>{t("Disponibilidad","Availability")}</th><th>{t("Acciones","Actions")}</th></tr></thead>
        <tbody>{visible.map(record=>{
          const locked=isLocked(record);
          return <tr key={record.id}>
          <td>{onView&&!locked?<button type="button" className="record-number-link" onClick={()=>onView(record)}>{record.title}</button>:<strong>{record.title}</strong>}</td>
          <td>{record.recordNumber||"—"}</td><td>{record.inventoryId||"—"}</td><td>{record.filesCount||"—"}</td>
          <td>{locked?"—":date(created(record))}</td><td>{locked?"—":date(record.recordUpdatedAt)}</td><td>{locked?"—":date(record.transferDate)}</td>
          <td><span className={`record-badge record-badge--${record.availability==="Prestado"?"wine":"green"}`}>
            {record.availability==="Prestado"?t("En préstamo","On loan"):t("En archivo","In storage")}</span></td>
          <td>{locked?<span className="inline-flex items-center gap-2" title={t("Detalle disponible al registrar la devolución","Details available after return")}>
            <LockKeyhole size={15} aria-hidden="true"/> {t("Bloqueado","Locked")}
          </span>:actions(record)}</td>
        </tr>;})}
        {!visible.length&&<tr><td colSpan={9}>{t("No hay expedientes que coincidan con estos filtros.","No records match these filters.")}</td></tr>}</tbody>
      </table>
    </div>
  </>;
}
