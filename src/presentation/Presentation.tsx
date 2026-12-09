import { useEffect, useRef, useState, type ReactNode } from "react";
import DemoPointer from "./DemoPointer";
import { useDemoNarration } from "./useDemoNarration";
import { Archive, ArrowLeft, ArrowRight, Bell, BookOpenCheck, BriefcaseBusiness, Check, ChevronRight, CircleAlert, Clock3, Download, FileCheck2, Files, FolderArchive, MapPin, Pause, Play, Search, ShieldCheck, Users, Volume2, VolumeX, X } from "lucide-react";
import UserManualPanel from "../UserManualPanel";
import LocationShelf from "../LocationShelf";
import SystemDiagrams from "../SystemDiagrams";
import { initialRolePermissions, permissions, roles } from "../data";
import type { SystemSchema } from "../api";
import type { PresentationProps } from "./PresentationHost";
import { area, fieldIsTyping, fieldValue, frameAt, offsets, recordCode, scenes, series, simulatedDate, subject, totalDuration, type DemoField, type DemoModule, type DemoRole, type DemoScene } from "./sequence.js";
import "../tramiteSheet.css";
import "./presentation.css";

const titleByModule:Record<DemoModule,string> = {
  inicio:"Inicio",tramite:"Archivo de trámite",transferencias:"Transferencias documentales",
  concentracion:"Archivo de concentración",prestamos:"Préstamos y devoluciones",inventarios:"Inventarios Excel",
  bajas:"Bajas", "control-area":"Control de área",administracion:"Administración"
};
const allowedFor = (role:DemoRole):DemoModule[] => role==="Administrador / Coordinador"
  ? ["inicio","tramite","transferencias","concentracion","prestamos","inventarios","bajas","administracion"]
  : role==="Encargado de préstamos / Control archivístico"
    ? ["inicio","concentracion","prestamos","inventarios"]
    : role==="Encargado de área" ? ["inicio","tramite","transferencias","concentracion","inventarios","bajas","control-area"]
      : ["inicio","tramite","transferencias","concentracion","inventarios"];

const oldCode = "SEMARNAT.2C.7.002.2015";
const oldTitle = "Dictamen jurídico histórico";
const borrowedCode = "SEMARNAT.2C.7.003.2023";
const transferFolio = "TP-DEMO-001";
const loanFolio = "PRE-DEMO-001";
const status = (value:string,tone:"green"|"gold"|"wine"="green") =>
  <span className={"record-badge record-badge--"+tone}><span/>{value}</span>;
const btn = (text:string,primary=false,icon?:ReactNode) =>
  <button type="button" className={"button "+(primary?"button--primary":"button--secondary")}>{icon}{text}</button>;
const facts = (items:[string,ReactNode][]) =>
  <div className="transfer-summary-grid">{items.map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
function Table({headers,rows}:{headers:string[];rows:ReactNode[][]}) {
  return <div className="table-scroll"><table className="data-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
    {rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}
  </tbody></table></div>;
}
function Surface({title,description,children,action}:{title:string;description?:string;children:ReactNode;action?:ReactNode}) {
  return <section className="surface records-table-card demo-zone"><div className="records-filter-head">
    <div><h3>{title}</h3>{description&&<p>{description}</p>}</div>{action}</div>{children}</section>;
}
function Heading({title,sub,action}:{title:string;sub?:string;action?:ReactNode}) {
  return <div className="record-form-top"><div><h2>{title}</h2>{sub&&<p>{sub}</p>}</div>{action}</div>;
}
function Filter({value="",placeholder="Buscar por nombre, número o código"}:{value?:string;placeholder?:string}) {
  return <div className="demo-filter"><label className="search-box"><Search size={16}/><input aria-label="Buscar" readOnly value={value} placeholder={placeholder}/></label>
    <select aria-label="Área" defaultValue=""><option value="">Todas las áreas</option></select>{btn("Más filtros")}</div>;
}
function Notice({children,error=false}:{children:ReactNode;error?:boolean}) {
  return <div role="status" className={error?"validation-summary demo-notice demo-error":"inline-notice demo-notice"}>
    {error?<CircleAlert size={18}/>:<Check size={18}/>}<span>{children}</span></div>;
}
function Fields({fields,local}:{fields:DemoField[];local:number}) {
  return <div className="record-form-grid demo-fields">{fields.map((field,i)=>{
    const value=fieldValue(field,local);
    const active=fieldIsTyping(field,local)||(field.kind!=="type"&&local>=field.at&&local<field.at+900);
    return <label key={i} className={"form-field"+(active?" demo-writing":"")} data-demo-writing={active?"true":undefined}>
      <span>{field.label}</span>
      {field.kind==="select"?<select aria-label={field.label} value={value} onChange={()=>{}}><option value="">Selecciona una opción</option><option value={field.value}>{field.value}</option></select>
       :<input aria-label={field.label} type={field.kind==="date"?"date":"text"} readOnly value={value}/>}
    </label>;
  })}</div>;
}
function CaptureSheet({fields,local}:{fields:DemoField[];local:number}) {
  const spec=(label:string)=>fields.find(f=>f.label===label);
  const columns:[string,number,string?,string?][]=[
    ["Acciones",55],["Consec.",66],["Caja",70,"Número de caja"],["Año de la clave *",100,"Año del código archivístico"],
    ["Núm. exp. *",90,"Número de expediente"],["Clave archivística",235,undefined,local>=3500?recordCode:"Calculando…"],
    ["Asunto o descripción *",280,"Asunto o descripción"],["Apertura *",145,"Inicio / Apertura"],["Cierre",145,"Fecha de cierre"],
    ["Legajos *",82,"Número de legajos"],["Folios *",80,"Número de folios"],["Soporte documental *",140,"Soporte documental"],
    ["Valor documental *",155,undefined,local>=15000?"Administrativo · Legal":""],
    ["Vigencia en Trámite *",115,undefined,local>=15000?"2":""],["Vigencia en Concentración *",130,undefined,local>=15000?"5":""],
    ["Vigencia total",100,undefined,local>=15000?"7":""]
  ];
  return <div className="tramite-sheet-scroll demo-sheet-scroll"><div className="tramite-sheet" style={{gridTemplateColumns:columns.map(c=>c[1]+"px").join(" ")}}>
    <div className="tramite-sheet__header">{columns.map(([label])=><span key={label}>{label}</span>)}</div>
    <div className="tramite-sheet__row">{columns.map(([label, , key, fixed],index)=>{
      const field=key?spec(key):undefined;
      const value=field?fieldValue(field,local):fixed||"";
      const active=field?(fieldIsTyping(field,local)||(field.kind!=="type"&&local>=field.at&&local<field.at+900)):index===12&&local>=15000&&local<15800;
      if(index===0)return <div className="tramite-row-action" key={label}>—</div>;
      if(index===1)return <div className="form-field tramite-cell--short" key={label}><strong>1</strong></div>;
      return <label key={label} className={"form-field"+(active?" demo-writing":"")} data-demo-writing={active?"true":undefined}>
        <span>{label}</span>{field?.kind==="select"?<select aria-label={label} value={value} onChange={()=>{}}><option value="">Selecciona</option><option value={field.value}>{field.value}</option></select>:
        index===5?<div className="read-only-code"><ShieldCheck size={12}/><strong>{value}</strong></div>:
        <input aria-label={label} readOnly type={field?.kind==="date"?"date":"text"} value={value}/>}</label>;
    })}</div>
  </div></div>;
}
function Wizard({title,steps,current,children,footer}:{title:string;steps:string[];current:number;children:ReactNode;footer?:ReactNode}) {
  return <><Heading title={title} action={<span className="record-mode"><Files size={16}/> Simulación</span>}/>
    <div className="demo-steps">{steps.map((step,i)=><div className={i===current?"is-current":i<current?"is-done":""} key={step}><span>{i<current?<Check size={14}/>:i+1}</span>{step}</div>)}</div>
    <section className="surface record-wizard demo-zone"><div className="record-wizard__content">{children}</div>
      {footer&&<div className="record-wizard__footer">{btn("Volver",false,<ArrowLeft size={16}/>)}<div>{footer}</div></div>}</section></>;
}
function CardRecord({title,code,checked=false,blocked=false}:{title:string;code:string;checked?:boolean;blocked?:boolean}) {
  return <label className={"demo-record-card"+(blocked?" loan-picker-unavailable":"")+(checked?" demo-selected":"")}>
    <input type="checkbox" checked={checked&&!blocked} disabled={blocked} readOnly/>
    <span className="demo-record-copy"><strong>{title}</strong><small>{code}</small></span>
    {blocked?<span className="demo-unavailable"><span className="loan-picker-unavailable__badge">No disponible</span><strong>Prestado</strong><span>Fecha prevista: 11/12/2026</span></span>:status("En archivo")}</label>;
}
const schema: SystemSchema = {
  tables:["usuarios","areas","roles","inventarios","expedientes","series_cadido","transferencias","prestamos","prestamo_expedientes","propuestas_baja","propuesta_baja_expedientes","series_areas"].map(name=>({name,kind:"BASE TABLE"})),
  columns:Object.entries({
    usuarios:["id","area_id","codigo","estado"], areas:["id","codigo","nombre"], roles:["id","codigo","nombre"],
    inventarios:["id","area_id","serie_id","creado_por","estado"], expedientes:["id","inventario_id","serie_id","numero_expediente","etapa"],
    series_cadido:["id","codigo","nombre"], transferencias:["id","area_id","estado"], prestamos:["id","inventario_id","estado"],
    prestamo_expedientes:["prestamo_id","expediente_id"], propuestas_baja:["id","estado"],
    propuesta_baja_expedientes:["propuesta_id","expediente_id"], series_areas:["serie_id","area_id"]
  }).flatMap(([tableName,names])=>names.map(name=>({tableName,name,type:"",nullable:"",columnKey:name==="id"?"PRI":""}))),
  relations:[
    ["usuarios","area_id","areas"],["inventarios","area_id","areas"],["inventarios","creado_por","usuarios"],["inventarios","serie_id","series_cadido"],
    ["expedientes","inventario_id","inventarios"],["expedientes","serie_id","series_cadido"],["transferencias","area_id","areas"],
    ["prestamos","inventario_id","inventarios"],["prestamo_expedientes","prestamo_id","prestamos"],["prestamo_expedientes","expediente_id","expedientes"],
    ["propuesta_baja_expedientes","propuesta_id","propuestas_baja"],["propuesta_baja_expedientes","expediente_id","expedientes"],
    ["series_areas","serie_id","series_cadido"],["series_areas","area_id","areas"]
  ].map(([child,columnName,parent])=>({child,columnName,parent,parentColumn:"id"})),
  triggers:["bi_expedientes","bu_expedientes","bd_expedientes","bi_inventarios","bu_inventarios","bd_inventarios"].map(name=>({name,tableName:name.slice(3),timing:"BEFORE",event:name.startsWith("bi")?"INSERT":name.startsWith("bu")?"UPDATE":"DELETE"})),
  routines:["sp_aceptar_transferencia","sp_registrar_prestamo","sp_devolver_expediente"].map(name=>({name,kind:"PROCEDURE"})),
  indexes:[],events:[],constraints:[],updatedAt:"2026-12-09T00:00:00Z"
};
function Home({finished=false}:{finished?:boolean}) {
  return <div className="dashboard"><div className="home-greeting"><h3>Bienvenido al sistema.</h3><p>Estos son tus movimientos y asuntos que requieren atención.</p></div>
    <div className="dashboard-grid dashboard-grid--focused">
      <section className="surface pending-panel demo-zone"><div className="section-heading"><div><h2>Pendientes operativos</h2><p>Consulta las tareas que requieren tu atención.</p></div></div>
        <div className="pending-list">{finished?<div className="empty-state compact-empty"><Check size={25}/><strong>Sin pendientes de la demostración</strong><p>Los ejemplos se descartarán al finalizar.</p></div>:
          <div className="demo-home-item"><FolderArchive size={26}/><div><strong>Revisar transferencia primaria</strong><p>Solicitud de ejemplo · 1 expediente</p><small>Consulta la relación documental.</small></div></div>}</div></section>
      <section className="surface activity-panel demo-zone"><div className="section-heading"><div><h2>Actividad reciente</h2><p>Últimos movimientos registrados.</p></div></div>
        <div className="activity-list">{(finished?["Devolución registrada","Dictamen de baja registrado","Recepción física registrada"]:["Inventario registrado","Transferencia consultada","Ubicación consultada"]).map((x,i)=><div className="activity-item" key={x}><span className="activity-item__icon"><FileCheck2 size={17}/></span><span><strong>{x}</strong><small>Ejemplo ilustrativo</small></span><time>{["09:20","09:10","08:50"][i]}</time></div>)}</div></section>
    </div></div>;
}
function Content({scene,local}:{scene:DemoScene;local:number}) {
  const fields=<Fields fields={scene.fields} local={local}/>;
  const steps=["Datos generales","Expedientes y revisión"];
  const transferSteps=["Archivos de origen","Seleccionar expedientes","Vista previa"];
  const recordRow=[recordCode,subject,area,series,status("En trámite")];
  switch(scene.view) {
    case "home":return <Home/>;
    case "finish":return <><Home finished/><Notice>Demostración finalizada. Regreso automático al sistema habitual.</Notice></>;
    case "manual":return <UserManualPanel role={scene.role} modules={allowedFor(scene.role)} permissions={initialRolePermissions[scene.role]} onClose={()=>{}}/>;
    case "records":return <><Heading title="Archivo de trámite" sub="Registro, consulta y seguimiento de expedientes activos por área." action={btn("Registrar inventario",true,<Files size={17}/>)}/><Surface title="Inventarios de archivo de trámite"><Filter/><div className="empty-state"><Files size={30}/><strong>No encontramos inventarios</strong><p>Comienza registrando un inventario documental.</p></div></Surface></>;
    case "header":return <Wizard title="Registrar inventario documental" steps={steps} current={0} footer={btn("Continuar",true,<ArrowRight size={16}/>)}>
      <h3>Datos generales del inventario</h3><p>Este encabezado se registra una sola vez y se aplica a todas las filas.</p>
      {facts([["Área administrativa",area],["Responsable","Encargado de ejemplo"],["Fondo","SEMARNAT Nayarit"],["Edición vigente del CADIDO","2023"],["Fecha de elaboración",simulatedDate],["Hoja inicial","1"]])}{fields}
      {local>=9000&&<Notice>Serie documental habilitada · sin inventario duplicado (ejemplo).</Notice>}</Wizard>;
    case "capture":return <Wizard title="Registrar inventario documental" steps={steps} current={1} footer={btn("Guardar inventario",true,<Check size={16}/>)}>
      <h3>Expedientes y revisión</h3><p>Completa un expediente por fila. Datos de ejemplo.</p>
      <CaptureSheet fields={scene.fields} local={local}/><div className="tramite-sheet__actions">{btn("Agregar otro expediente")}</div>
      {local>=15000&&facts([["Clave archivística",recordCode],["Valor documental","Administrativo, Legal"],["Vigencia en Trámite","2 años"],["Vigencia en Concentración","5 años"],["Vigencia total","7 años"]])}</Wizard>;
    case "validation":return <Wizard title="Registrar inventario documental" steps={steps} current={1} footer={btn("Guardar inventario",true)}>
      <h3>Validación de fechas</h3><div className="record-form-grid demo-fields"><label className="form-field"><span>Inicio / Apertura</span><input type="date" readOnly value="2023-01-10"/></label>
      <label className={"form-field "+(local<7000?"demo-invalid":"demo-writing")}><span>Fecha de cierre</span><input type="date" readOnly value={local<7000?"2022-12-15":"2023-12-15"}/></label></div>
      {local<7000?<Notice error>La fecha de cierre no puede ser anterior a la fecha de apertura.</Notice>:<Notice>Fecha corregida. Vigencia en Trámite: cumplida.</Notice>}</Wizard>;
    case "saved":return <><Heading title="Archivo de trámite" action={btn("Registrar inventario",true)}/><Notice>Inventario guardado correctamente (simulación).</Notice><Surface title="Inventario de trámite · 1 expediente"><Filter/><Table headers={["Clave archivística","Asunto o descripción","Área","Serie","Etapa"]} rows={[recordRow]}/></Surface></>;
    case "transfer-origin":return <Wizard title="Nueva transferencia primaria" steps={transferSteps} current={0} footer={btn("Continuar",true)}>
      <h3>Archivos de origen</h3><Filter/><div className="demo-record-card"><input type="checkbox" readOnly checked={local>3500}/><span className="demo-record-copy"><strong>{area}</strong><small>{series} · 1 inventario · 1 expediente</small></span>{status("Vigencia cumplida")}</div>
      {local>3500&&<Notice>Inventario de origen seleccionado.</Notice>}</Wizard>;
    case "transfer-select":return <Wizard title="Nueva transferencia primaria" steps={transferSteps} current={1} footer={btn("Continuar",true)}>
      <h3>Seleccionar expedientes</h3><p>{series}</p><CardRecord title={subject} code={recordCode} checked={local>=3500}/><p className="demo-note">Cierre: 15/12/2023 · Vigencia AT: 2 años · Cumplida.</p></Wizard>;
    case "transfer-preview":return <Wizard title="Nueva transferencia primaria" steps={transferSteps} current={2} footer={btn(local>8500?"Solicitud enviada":"Enviar solicitud",true,<Check size={16}/>)}>
      <h3>Vista previa</h3>{facts([["Área de origen",area],["Expedientes","1"],["Folio simulado",transferFolio]])}
      <Table headers={["Clave archivística","Asunto","Fecha de cierre","Vigencia AT"]} rows={[[recordCode,subject,"15/12/2023","2 años · cumplida"]]}/>
      {local>8500&&<Notice>Solicitud enviada · Pendiente de visto bueno del área.</Notice>}</Wizard>;
    case "approval": {
      const adminReview=scene.id==="admin-review",done=local>=8000;
      const label=adminReview?(done?"Aceptada":"Pendiente de revisión administrativa"):(done?"Pendiente de revisión administrativa":"Pendiente de visto bueno del área");
      return <><Heading title="Detalle de la transferencia" sub={transferFolio}/><Surface title="Datos de la solicitud" action={status(label,done?"green":"gold")}>
        {facts([["Área solicitante",area],["Expedientes","1"],["Recepción física","Pendiente"],["Rol responsable",scene.role]])}
        <Table headers={["Clave archivística","Asunto","Documentación"]} rows={[[recordCode,subject,"Relación y oficio cotejados (ejemplo)"]]}/>
        <div className="demo-actions">{btn("Registrar observaciones")}{btn(adminReview?"Aceptar transferencia":"Dar visto bueno",true,<ShieldCheck size={17}/>)}</div>
        {done&&<Notice>{adminReview?"Transferencia aceptada. Recepción física pendiente.":"Visto bueno registrado. Solicitud enviada a Administración."}</Notice>}</Surface></>;
    }
    case "reception":return <><Heading title="Registrar entrega física" sub={transferFolio}/><Surface title="Datos de la recepción" description="Cotejo del expediente y ubicación de resguardo.">{fields}
      <div className="demo-actions">{btn("Registrar recepción",true,<Check size={16}/>)}</div>{local>=15000&&<Notice>Recepción física registrada (simulación).</Notice>}</Surface></>;
    case "concentration":return <><Heading title="Archivo de concentración" sub="Consulta y localización de expedientes."/><Surface title="Expedientes por sección y serie"><Filter value={fieldValue(scene.fields[0],local)}/><Table headers={["Clave archivística","Asunto","Ubicación","Estado","Acciones"]} rows={[[recordCode,subject,"Sala 1 · E2 · N3 · S4",status("En archivo"),btn("Ver ubicación")],...(local<2000?[[borrowedCode,"Consulta jurídica de ejemplo","Sala 1 · E2 · N2 · S1",status("Prestado","wine"),"Ver"]]:[])]}/></Surface></>;
    case "shelf":return <><Heading title="Detalles del expediente" sub={recordCode}/><Surface title="Ubicación física del expediente" action={status("En archivo")}>{facts([["Zona","Archivo de concentración"],["Sala","Sala 1"],["Estante","2"],["Nivel","3"],["Sección física","4"],["Caja","12"]])}<LocationShelf level="3" section="4"/></Surface></>;
    case "loan-select":return <><Heading title="Seleccionar expedientes para préstamo" sub="Despliega una serie y marca uno o varios expedientes disponibles."/><Surface title="Concentración"><Filter/><div className="demo-series"><strong>{series} (2)</strong><CardRecord title={subject} code={recordCode} checked={local>=8000}/><CardRecord title="Consulta jurídica de ejemplo" code={borrowedCode} blocked/></div>
      <div className="demo-actions">{btn(local>=8000?"Continuar con 1 expediente":"Seleccionar expediente",true)}</div></Surface></>;
    case "loan-form":return <><Heading title="Registrar préstamo" sub="Registra el préstamo y la entrega física."/><Surface title="Expedientes seleccionados"><CardRecord title={subject} code={recordCode} checked/>{facts([["Modalidad","Expediente individual"],["Fecha de préstamo",simulatedDate],["Persona que autoriza","Control archivístico (ejemplo)"]])}</Surface><Surface title="Datos del préstamo">{fields}<div className="demo-actions">{btn("Revisar entrega",true,<Check size={17}/>)}</div>{local>16500&&<Notice>Entrega confirmada (simulación).</Notice>}</Surface></>;
    case "loan-active":return <><Heading title="Préstamos y devoluciones" action={btn("Nuevo préstamo",true)}/><Surface title="Préstamos activos"><Filter/><Table headers={["Folio","Expediente","Solicitante","Fecha prevista","Estado","Acciones"]} rows={[[loanFolio,recordCode,"Solicitante de ejemplo","11/12/2026",status("Prestado","wine"),btn("Registrar devolución")]]}/></Surface><Notice>El expediente queda bloqueado para nuevos préstamos.</Notice></>;
    case "loan-return":return <><Heading title="Registrar devolución" sub={loanFolio}/><Surface title="Expedientes entregados"><div className="demo-record-card"><input type="checkbox" checked readOnly/><span className="demo-record-copy"><strong>{subject}</strong><small>{recordCode}</small></span>{status(local>=12000?"En archivo":"Prestado",local>=12000?"green":"wine")}</div>{fields}<div className="demo-actions">{btn("Confirmar devolución",true)}</div>{local>=12000&&<Notice>Devolución registrada · expediente disponible nuevamente (simulación).</Notice>}</Surface></>;
    case "disposal-select":return <><Heading title="Nueva propuesta de baja" sub="Expedientes de concentración con vigencia concluida."/><Surface title="Seleccionar expedientes"><div className="demo-record-card"><input type="checkbox" checked={local>=4500} readOnly/><span className="demo-record-copy"><strong>{oldTitle}</strong><small>{oldCode} · Cierre 15/12/2015 · Vigencia concluida (ejemplo histórico)</small></span>{status("Elegible")}</div><div className="demo-actions">{btn("Enviar propuesta",true)}</div>{local>=10000&&<Notice>En propuesta de baja · excluido de nuevos préstamos (simulación).</Notice>}</Surface></>;
    case "disposal-review":return <><Heading title="Resolución de propuesta de baja"/><Surface title="Dictamen de baja documental" action={status(local>=11000?"Baja definitiva":"En propuesta",local>=11000?"green":"gold")}>{facts([["Expediente",oldCode],["Asunto",oldTitle],["Folio","BAJA-DEMO-001"]])}{fields}<div className="demo-actions">{btn("Registrar resolución",true)}</div>{local>=11000&&<Notice>Dictamen registrado. El expediente permanece en el historial de bajas.</Notice>}</Surface></>;
    case "exports":return <><Heading title="Inventarios Excel" sub="Generación de instrumentos de consulta."/><Surface title="Configurar inventario">{fields}<div className="demo-actions">{btn("Vista previa",true)}{btn("Descargar Excel",false,<Download size={17}/>)}</div>{local>=8500&&<Table headers={["Clave archivística","Asunto","Ubicación","Estado"]} rows={[[recordCode,subject,"Sala 1 · E2 · N3 · S4","En archivo"]]}/>}</Surface></>;
    case "admin-users":return <><Heading title="Administración" sub="Gestión de usuarios y accesos." action={<span className="access-chip"><ShieldCheck size={15}/>Acceso de administrador</span>}/><Tabs active="Usuarios"/><Surface title="Usuarios registrados" action={btn("Nuevo usuario",true,<Users size={16}/>)}><Filter/><Table headers={["Nombre","Área","Rol","Estado","Conexión"]} rows={roles.map((role,i)=>["Usuario de ejemplo "+(i+1),area,role,status("Activo"),i===3?"En línea":"Offline"])}/></Surface></>;
    case "admin-cadido":return <><Heading title="Administración"/><Tabs active="Áreas"/><Surface title="Asignación de CADIDO por área">{facts([["Área",area],["Edición","2023"],["Sección","2C · ASUNTOS JURÍDICOS"]])}<Table headers={["Código","Serie documental","Trámite","Concentración","Habilitada"]} rows={[["2C.7","ESTUDIOS, DICTÁMENES E INFORMES","2 años","5 años",<input type="checkbox" checked readOnly/>]]}/></Surface></>;
    case "admin-permissions":return <><Heading title="Administración"/><Tabs active="Permisos"/><Surface title="Roles y permisos" description="Matriz predeterminada de referencia."><Table headers={["Permiso",...roles]} rows={permissions.map(p=>[p.label,...roles.map(r=><input type="checkbox" readOnly checked={initialRolePermissions[r].includes(p.id)}/>)])}/></Surface></>;
    case "audit":return <><Heading title="Seguimiento de área"/><Tabs active="Seguimiento de área"/><Surface title="Bitácora cronológica" description="Movimientos ficticios de la demostración. Consulta de solo lectura."><Table headers={["Fecha","Movimiento","Detalle","Origen"]} rows={[[simulatedDate,"DEVOLUCIÓN",loanFolio,"Préstamos"],[simulatedDate,"RECEPCIÓN",transferFolio,"Transferencias"],[simulatedDate,"CREAR",recordCode,"Archivo de trámite"]]}/></Surface></>;
    case "schema":return <><Heading title="Sistema" sub="Vista técnica · extracto de tablas y columnas seleccionadas, no consulta en vivo."/><Tabs active="Sistema"/><Surface title="Arquitectura del sistema">{facts([["Frontend","React · TypeScript"],["Backend","Node.js · Express"],["Datos","MySQL · InnoDB"]])}
      {local<10000?<SystemDiagrams schema={schema} section="Relaciones" onTable={()=>{}}/>:<SystemDiagrams schema={schema} section={local<15000?"Triggers":"Procedimientos"} onTable={()=>{}}/>}</Surface></>;
    default:return null;
  }
}
function Tabs({active}:{active:string}) {
  return <div className="admin-tabs demo-admin-tabs">{["Usuarios","Áreas","Editar información","Nuevo CADIDO","Permisos","Seguimiento de área","Ubicación física","Pruebas","Sistema"].map(t=><button className={t===active?"is-active":""} type="button" key={t}>{t}</button>)}</div>;
}

export default function Presentation({onExit,renderSidebar}:PresentationProps) {
  const [elapsed,setElapsed]=useState(0);
  const [paused,setPaused]=useState(false);
  const [muted,setMuted]=useState(false);
  const [voiceRetry,setVoiceRetry]=useState(0);
  const frame=frameAt(elapsed);
  const {scene,index,local,actualLocal,finished}=frame;
  const audio=useDemoNarration(scene,paused,muted,finished,voiceRetry);
  const demoRoot=useRef<HTMLDivElement>(null);
  const scroller=useRef<HTMLDivElement>(null);
  const ended=useRef(false);
  const onExitRef=useRef(onExit);
  onExitRef.current=onExit;
  useEffect(()=>{
    if(paused||finished)return;
    let last=performance.now();
    const timer=window.setInterval(()=>{
      const now=performance.now();
      const delta=now-last;
      last=now;
      if(document.visibilityState==="visible")setElapsed(value=>Math.min(totalDuration,value+Math.min(delta,250)));
    },20);
    return ()=>window.clearInterval(timer);
  },[paused,finished]);
  useEffect(()=>{
    if(finished&&!ended.current){ended.current=true;onExitRef.current();}
  },[finished]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(event.key==="Escape"){event.preventDefault();onExitRef.current();}
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);
  useEffect(()=>{
    scroller.current?.scrollTo({top:0,left:0,behavior:"instant"});
  },[index]);
  const activeField=scene.view==="capture"&&local>=15000&&local<15800?scene.fields.length:scene.fields.findIndex(field=>fieldIsTyping(field,local)||(field.kind!=="type"&&local>=field.at&&local<field.at+900));
  useEffect(()=>{
    if(activeField<0)return;
    const element=scroller.current?.querySelector<HTMLElement>('[data-demo-writing="true"]');
    element?.scrollIntoView({behavior:"smooth",block:"nearest",inline:"nearest"});
  },[index,activeField]);
  const manualScroll=scene.view==="manual"&&local>=5000;
  useEffect(()=>{
    if(manualScroll)scroller.current?.scrollBy({top:260,behavior:"smooth"});
  },[manualScroll,index]);
  const revealResult=scene.fields.length>0&&local>=scene.visualDuration-3500;
  useEffect(()=>{
    if(revealResult)scroller.current?.scrollTo({top:scroller.current.scrollHeight,behavior:"smooth"});
  },[revealResult,index]);
  const jump=(next:number)=>{ended.current=false;setElapsed(offsets[Math.max(0,Math.min(scenes.length-1,next))]);};
  const time=(ms:number)=>{const seconds=Math.max(0,Math.ceil(ms/1000));return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");};
  return <div ref={demoRoot} className="semarnat-demo" data-demo-focus={scene.focus} aria-label="Demostración automática">
    <div className="app-shell demo-shell" inert>
      {renderSidebar(scene.module,allowedFor(scene.role))}
      <div className="app-main demo-main">
        <header className="app-header demo-header"><div className="app-header__page"><h1>{titleByModule[scene.module]}</h1><div>Sistema archivístico <ChevronRight size={12}/><strong>{titleByModule[scene.module]}</strong></div></div>
          <div className="app-header__actions"><BookOpenCheck size={19}/><Bell size={19}/><span className="header-divider"/><span className="profile-avatar">D</span><span className="profile-copy"><strong>Cuenta de demostración</strong><small>{scene.role}</small></span></div></header>
        <div className="demo-narration" key={scene.id}><span>DEMOSTRACIÓN · {String(index+1).padStart(2,"0")} / {scenes.length}</span><h2>{scene.title}</h2><p>{scene.caption}</p></div>
        <div className="demo-scroll" ref={scroller}><main className="workspace demo-workspace" key={scene.id}><Content scene={scene} local={local}/></main></div>
      </div>
    </div>
    <DemoPointer root={demoRoot} scene={scene} index={index} local={local} actualLocal={actualLocal} paused={paused}/>
    <footer className="demo-player"><div className="demo-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(elapsed/totalDuration*100)}><span style={{width:(elapsed/totalDuration*100)+"%"}}/></div>
      <div className="demo-player-row"><span className="demo-local-label"><ShieldCheck size={16}/> Simulación local · sin guardar{!muted&&(audio==="error"||audio==="unavailable")&&<span className="demo-audio-warning" role="status">Audio no disponible; usa el botón de sonido.</span>}</span><div className="demo-controls">
        <button type="button" aria-label="Etapa anterior" onClick={()=>jump(index-1)} disabled={index===0}><ArrowLeft size={18}/></button>
        <button type="button" aria-label={paused?"Reanudar":"Pausar"} onClick={()=>setPaused(value=>!value)}>{paused?<Play size={19}/>:<Pause size={19}/>}</button>
        <button type="button" aria-label="Etapa siguiente" onClick={()=>jump(index+1)} disabled={index===scenes.length-1}><ArrowRight size={18}/></button>
        <button type="button" aria-label={muted?"Activar narración":audio==="error"||audio==="unavailable"?"Reintentar narración":"Silenciar narración"} title={muted?"Activar narración":audio==="error"||audio==="unavailable"?"Audio no disponible; pulsa para reintentar":"Silenciar narración"} onClick={()=>{if(!muted&&(audio==="error"||audio==="unavailable"))setVoiceRetry(value=>value+1);else setMuted(value=>!value);}}>{muted||audio==="error"||audio==="unavailable"?<VolumeX size={18}/>:<Volume2 size={18}/>}</button>
        <span>{time(elapsed)} / {time(totalDuration)}</span>
      </div><button type="button" className="demo-exit" onClick={onExit}><X size={17}/> Salir (Esc)</button></div>
    </footer>
  </div>;
}
