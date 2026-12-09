import { ArrowLeft, BookOpen, Download } from "lucide-react";
import type { Role } from "../data";
import { manualFor } from "../userManualContent";
import "../userManual.css";

// Misma presentación visual del manual. Solo se omite la referencia a Pruebas
// en esta copia de consulta; el manual operativo y su PDF no se modifican.
export default function DemoManual({role,modules,permissions}:{role:Role;modules:readonly string[];permissions:readonly string[]}){
 const sections=manualFor(role,modules,permissions).map(section=>({...section,steps:section.steps.map(step=>step.replace(" En Pruebas puedes gestionar el modo de pruebas de transferencias.",""))}));
 return <article className="user-manual" id="user-manual" aria-labelledby="user-manual-title">
 <button type="button" className="text-button"><ArrowLeft size={17}/> Volver al módulo</button>
 <div className="surface user-manual__hero"><span className="transfer-detail-hero__icon"><BookOpen size={24} aria-hidden="true"/></span><div><h2 id="user-manual-title">Manual de usuario</h2><p>{role}</p></div><button type="button" className="button button--primary"><Download size={16}/>Descargar PDF</button></div>
 <div className="user-manual__layout"><nav className="surface user-manual__index" aria-label="Índice del manual"><h3>Contenido</h3><ul>{sections.map(section=><li key={section.id}><button type="button">{section.title}</button></li>)}</ul></nav><div className="user-manual__sections">{sections.map(section=><section key={section.id} id={"manual-"+section.id} className="surface user-manual__section"><h3>{section.title}</h3><ol>{section.steps.map((step,i)=><li key={i}>{step}</li>)}</ol></section>)}</div></div>
 </article>;
}
