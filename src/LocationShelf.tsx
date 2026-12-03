import { Box, Warehouse } from "lucide-react";

export default function LocationShelf({level,section,levels}:{
  level:string;section:string;levels?:Record<string,number[]>;
}){
  const selectedLevel=Number(level),selectedSection=Number(section);
  const defaultLevels=Object.fromEntries([...new Set([1,2,3,4,selectedLevel].filter(Boolean))]
    .map(n=>[n,[...new Set([1,2,3,4,selectedSection].filter(Boolean))]]));
  const rows=levels??defaultLevels;
  const columns=[...new Set(Object.values(rows).flat())].sort((a,b)=>a-b);
  const ordered=Object.keys(rows).map(Number).sort((a,b)=>b-a);
  return (
    <div className="shelf-diagram">
      <div className="shelf-diagram__heading">
        <Warehouse size={18} aria-hidden="true" />
        <span><strong>Esquema del estante</strong>
          {ordered.length>0&&<small>Nivel {ordered[0]} arriba · Nivel {ordered.at(-1)} abajo</small>}
        </span>
      </div>
      {!ordered.length||!columns.length?<p>Este estante todavía no tiene secciones.</p>:
        <div className="overflow-x-auto">
          <table className="physical-shelf-map">
            <thead><tr><th scope="col">Nivel</th>{columns.map(n=><th key={n} scope="col">Sección {n}</th>)}</tr></thead>
            <tbody>{ordered.map(n=><tr key={n}>
              <th scope="row">{n}</th>
              {columns.map(column=>{
                const selected=n===selectedLevel&&column===selectedSection;
                return <td key={column} className={selected?"is-selected":undefined}>
                  {selected?<Box size={16} aria-label="Ubicación seleccionada" />:rows[n].includes(column)?<span className="sr-only">Sección configurada</span>:"—"}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div>}
    </div>
  );
}
