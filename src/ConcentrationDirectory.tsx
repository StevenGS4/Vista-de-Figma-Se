import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Archive, ChevronDown, ChevronLeft, ChevronRight, Files, FolderTree, LockKeyhole, Search, SlidersHorizontal } from "lucide-react";
import { areaName } from "./data";
import type { ArchivalRecord } from "./records";

const PAGE_SIZE=5;
const MAX_OPEN=2;
const toggleExpanded=(items:string[],key:string)=>
  items.includes(key) ? items.filter(item=>item!==key) : [...items,key].slice(-MAX_OPEN);
const order=(a:string,b:string)=>a.localeCompare(b,"es",{numeric:true});
const fold=(value:string)=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es");
const matches=(record:ArchivalRecord,query:string)=>{
  const search=fold(query);
  return !search||fold(record.title).includes(search)||fold(record.recordNumber).includes(search);
};
const sectionName=(r:ArchivalRecord)=>r.cadidoSectionName||r.cadidoSectionId||"Sin sección";
const seriesName=(r:ArchivalRecord)=>[r.cadidoCode,r.cadidoSeriesName].filter(Boolean).join(" · ")||"Sin serie";
const seriesKey=(r:ArchivalRecord)=>JSON.stringify([r.cadidoSectionId,r.cadidoCode||r.cadidoSeriesId]);
const created=(r:ArchivalRecord)=>r.openDate||r.inventoryDate;
const yearOf=(r:ArchivalRecord)=>r.recordYear||created(r)?.slice(0,4)||"";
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

export default function ConcentrationDirectory({records,initialSearch,canFilterArea,canFilterOwner,actions,onView,isLocked}:{
  records:ArchivalRecord[];initialSearch:string;canFilterArea:boolean;canFilterOwner:boolean;
  actions:(record:ArchivalRecord)=>ReactNode;onView?:(record:ArchivalRecord)=>void;isLocked:(record:ArchivalRecord)=>boolean;
}){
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
      matches(r,query)&&(!filters.year||yearOf(r)===filters.year)&&(!filters.section||r.cadidoSectionId===filters.section)&&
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
    <div className="records-page-heading"><div>
      <h2>Archivo de concentración</h2>
      <p>Consulta los expedientes transferidos por sección y serie documental.</p>
    </div></div>
    <section className="surface records-table-card concentration-directory">
      <header className="records-filter-head concentration-directory__heading">
        <Archive size={24} aria-hidden="true"/>
        <h3>Secciones documentales</h3>
      </header>
      <div className="records-filters concentration-directory__filters">
        <label className="search-box records-search"><Search size={20} aria-hidden="true"/>
          <input type="search" aria-label="Buscar por título o número de expediente" placeholder="Nombre o número de expediente"
            value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/>
        </label>
        <Select label="Año" items={years(records)} value={filters.year} onChange={v=>change("year",v)} all="Todos los años"/>
        <Select label="Sección" items={sections} value={filters.section} onChange={v=>change("section",v)} all="Todas las secciones"/>
        <Select label="Serie" items={options(related,seriesKey,seriesName)} value={filters.series} onChange={v=>change("series",v)} all="Todas las series"/>
        <button type="button" className="button button--secondary" aria-expanded={more} aria-controls="concentration-extra"
          onClick={()=>setMore(open=>!open)}>
          <SlidersHorizontal size={19} aria-hidden="true"/>{more?"Ocultar filtros":"Más filtros"}
          {hasExtra&&<span className="tramite-filter-dot" aria-label="Hay filtros adicionales aplicados"/>}
        </button>
        {(query||Object.values(filters).some(Boolean))&&<button type="button" className="button button--secondary"
          onClick={()=>{setQuery("");setFilters(initial);setPage(1);}}>Limpiar filtros</button>}
      </div>
      <div id="concentration-extra" className="concentration-directory__extra" hidden={!more}>
        {(canFilterArea||areas.length>1)&&<Select label="Área generadora" items={areas} value={filters.area} onChange={v=>change("area",v)} all="Todas las áreas"/>}
        {canFilterOwner&&<Select label="Usuario que registró el expediente"
          items={options(ownArea,r=>r.createdBy,r=>r.createdByName||`Usuario ${r.createdBy}`)}
          value={filters.owner} onChange={v=>change("owner",v)} all="Todos los usuarios"/>}
        <Select label="Edición CADIDO" items={options(records,r=>r.cadidoYear||"",r=>r.cadidoYear||"")} value={filters.edition}
          onChange={v=>change("edition",v)} all="Todas las ediciones"/>
        <Select label="Disponibilidad" items={[["En archivo","En archivo"],["Prestado","En préstamo"]]}
          value={filters.availability} onChange={v=>change("availability",v)} all="Todas las disponibilidades"/>
        <label className="form-field"><span>Ingreso a Concentración desde</span><input type="date" value={filters.from}
          max={filters.to||undefined} onChange={e=>change("from",e.target.value)}/></label>
        <label className="form-field"><span>Ingreso a Concentración hasta</span><input type="date" value={filters.to}
          min={filters.from||undefined} onChange={e=>change("to",e.target.value)}/></label>
      </div>
      {filters.from&&filters.to&&filters.from>filters.to&&<p className="field-error" role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
      <div className="table-scroll">
        <table className="data-table records-table tramite-inventory-list concentration-directory__table">
          <thead><tr><th>Sección</th><th>Área generadora</th><th>Ingreso más reciente</th><th>Series</th><th>Expedientes</th></tr></thead>
          <tbody>{groups.slice((current-1)*PAGE_SIZE,current*PAGE_SIZE).map(([key,group])=>{
            const open=expanded.includes(key);
            return <Fragment key={key}>
              <tr className={open?"concentration-directory__section-row is-open":"concentration-directory__section-row"}><td><button type="button" className="record-number-link concentration-inventory-toggle" aria-expanded={open}
                onClick={()=>setExpanded(items=>toggleExpanded(items,key))}>
                <FolderTree size={23} aria-hidden="true"/><strong>{sectionName(group.records[0])}</strong><ChevronDown size={20} className={open?"is-expanded":""} aria-hidden="true"/>
              </button></td>
              <td>{options(group.records,r=>r.areaId,r=>r.areaName||areaName(r.areaId)).map(([,name])=>name).join(", ")||"—"}</td>
              <td>{date(added(group.records[0]))}</td><td>{group.series.size}</td><td>{group.records.length}</td></tr>
              {open&&<tr><td colSpan={5} className="tramite-series-panel concentration-directory__section-content">
                <SeriesDirectory series={group.series} actions={actions} onView={onView} isLocked={isLocked}/>
              </td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
        {!groups.length&&<div className="empty-state"><Files size={30} aria-hidden="true"/><strong>No se encontraron expedientes</strong></div>}
      </div>
      <div className="pagination">
        <span role="status">
          Mostrando secciones {groups.length ? (current - 1) * PAGE_SIZE + 1 : 0}–
          {Math.min(current * PAGE_SIZE, groups.length)} de {groups.length}
        </span>
        <div>
          <button type="button" aria-label="Página anterior" disabled={current === 1} onClick={() => setPage(current - 1)}>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span>Página {current} de {pages}</span>
          <button type="button" aria-label="Página siguiente" disabled={current === pages} onClick={() => setPage(current + 1)}>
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
  const [filter,setFilter]=useState("");
  const [showFilter,setShowFilter]=useState(false);
  const [expanded,setExpanded]=useState<string[]>([]);
  return <div className="concentration-directory__series">
    <div className="concentration-directory__mini">
      <button type="button" className="button button--secondary" aria-expanded={showFilter} onClick={()=>setShowFilter(v=>!v)}>
        <SlidersHorizontal size={19} aria-hidden="true"/> Filtrar por serie {filter&&"· Activo"}
      </button>
      {showFilter&&<Select label="Serie de esta sección" items={[...series].map(([key,items])=>[key,seriesName(items[0])])}
        value={filter} onChange={setFilter} all="Todas las series de la sección"/>}
    </div>
    <table className="data-table tramite-series-table">
      <thead><tr><th>Serie</th><th>Expediente más antiguo</th><th>Ingreso más reciente</th><th>Último expediente agregado</th><th>Expedientes</th></tr></thead>
      <tbody>{[...series].filter(([key])=>!filter||!series.has(filter)||key===filter).map(([key,items])=>{
        const open=expanded.includes(key);
        return <Fragment key={key}>
          <tr className={open?"concentration-directory__series-row is-open":"concentration-directory__series-row"}><td><button type="button" className="record-number-link concentration-inventory-toggle" aria-expanded={open}
            onClick={()=>setExpanded(previous=>toggleExpanded(previous,key))}>
            <FolderTree size={22} aria-hidden="true"/><strong>{seriesName(items[0])}</strong><ChevronDown size={20} className={open?"is-expanded":""} aria-hidden="true"/>
          </button></td>
          <td>{date(items.map(created).filter(Boolean).sort()[0])}</td><td>{date(added(items[0]))}</td>
          <td>{items[0].title}</td><td>{items.length}</td></tr>
          {open&&<tr><td colSpan={5} className="concentration-directory__expedients">
            <h4 className="concentration-directory__expedient-heading"><Files size={21} aria-hidden="true"/>{seriesName(items[0])}</h4>
            <Expedients records={items} actions={actions} onView={onView} isLocked={isLocked}/>
          </td></tr>}
        </Fragment>;
      })}</tbody>
    </table>
  </div>;
}

function Expedients({records,actions,onView,isLocked}:{
  records:ArchivalRecord[];actions:(record:ArchivalRecord)=>ReactNode;onView?:(record:ArchivalRecord)=>void;isLocked:(record:ArchivalRecord)=>boolean;
}){
  const [query,setQuery]=useState("");
  const [year,setYear]=useState("");
  const [more,setMore]=useState(false);
  const visible=records.filter(r=>matches(r,query)&&(!year||yearOf(r)===year));
  return <>
    <div className="concentration-directory__mini">
      <label className="search-box"><Search size={20} aria-hidden="true"/>
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Buscar expediente en esta serie" placeholder="Buscar en esta serie"/>
      </label>
      <button className="button button--secondary" type="button" aria-expanded={more} onClick={()=>setMore(v=>!v)}>
        <SlidersHorizontal size={19} aria-hidden="true"/> Filtrar por año {year&&`· ${year}`}
      </button>
      {more&&<Select label="Año del expediente" items={years(records)} value={year} onChange={setYear} all="Todos los años"/>}
    </div>
    <div className="table-scroll">
      <table className="data-table concentration-expedient-table">
        <thead><tr><th>Expediente</th><th>Número</th><th>Folio</th><th>Legajos</th><th>Elaboración</th>
          <th>Actualización</th><th>Transferencia</th><th>Disponibilidad</th><th>Acciones</th></tr></thead>
        <tbody>{visible.map(record=>{
          const locked=isLocked(record);
          return <tr key={record.id}>
          <td>{onView&&!locked?<button type="button" className="record-number-link" onClick={()=>onView(record)}>{record.title}</button>:<strong>{record.title}</strong>}</td>
          <td>{record.recordNumber||"—"}</td><td>{record.inventoryId||"—"}</td><td>{record.filesCount||"—"}</td>
          <td>{locked?"—":date(created(record))}</td><td>{locked?"—":date(record.recordUpdatedAt)}</td><td>{locked?"—":date(record.transferDate)}</td>
          <td><span className={`record-badge record-badge--${record.availability==="Prestado"?"wine":"green"}`}>
            {record.availability==="Prestado"?"En préstamo":"En archivo"}</span></td>
          <td>{locked?<span className="inline-flex items-center gap-2" title="Detalle disponible al registrar la devolución">
            <LockKeyhole size={15} aria-hidden="true"/> Bloqueado
          </span>:actions(record)}</td>
        </tr>;})}
        {!visible.length&&<tr><td colSpan={9}>No hay expedientes que coincidan con estos filtros.</td></tr>}</tbody>
      </table>
    </div>
  </>;
}
