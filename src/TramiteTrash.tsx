import { useLiveRevision } from "./liveEvents";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArchiveRestore, CalendarDays, Files, FolderTree, Search, Trash2 } from "lucide-react";
import { tramiteApi } from "./api";
import type { ArchivalRecord } from "./records";
import RowActionsMenu from "./RowActionsMenu";
import { useConfirmAction } from "./useConfirmAction";

type TrashItem = { kind: "inventory" | "record"; key: string; folio: string; date: string; records: ArchivalRecord[] };
const tepic = "America/Mazatlan";
const trashTimestamp = (value: string) =>
  new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)
    ? value.replace(" ", "T") + "Z" : value);
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: tepic, year: "numeric", month: "2-digit", day: "2-digit" });
const longDate = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const day = (value: string) => {
  const instant = trashTimestamp(value);
  return Number.isNaN(instant.getTime()) ? "Sin fecha" : localDay.format(instant);
};
const dateLabel = (value: string) => {
  const parsed = new Date(value + "T12:00:00Z");
  return Number.isNaN(parsed.getTime()) ? value : longDate.format(parsed);
};
const expiryLabel = (value: string) => {
  const parsed = trashTimestamp(value);
  if (Number.isNaN(parsed.getTime())) return "";
  parsed.setUTCDate(parsed.getUTCDate() + 60);
  return dateLabel(localDay.format(parsed));
};

function TrashFacts({ fields }: { fields: [string, string][] }) {
  return <dl className="tramite-trash__facts">
    {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>)}
  </dl>;
}

export default function TramiteTrash({
  onBack,
  onChange,
}: {
  onBack: () => void;
  onChange: () => Promise<void>;
}) {
  const recordsRevision = useLiveRevision("records");
  const [records, setRecords] = useState<ArchivalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const { confirm, dialog } = useConfirmAction();

  const load = async () => {
    setLoading(true);
    try {
      setRecords(await tramiteApi.trash());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo consultar la papelera.");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void load(); }, [recordsRevision]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const items = useMemo(() => {
    const groups = new Map<string, TrashItem>();
    for (const record of records) {
      const inventoryGone = Boolean(record.inventoryDeletedAt);
      const key = inventoryGone ? "inventory:"+record.inventoryId : "record:"+record.id;
      const current = groups.get(key);
      if (current) current.records.push(record);
      else groups.set(key, {
        kind: inventoryGone ? "inventory" : "record",
        key, folio: record.inventoryId,
        date: inventoryGone ? record.inventoryDeletedAt! : record.recordDeletedAt!,
        records: [record],
      });
    }
    return [...groups.values()].sort((a,b) => b.date.localeCompare(a.date));
  }, [records]);
  const visible = items.filter(item =>
    !search.trim() || item.records.flatMap(r=>[r.recordNumber,r.title,r.description,r.archiveClassificationCode,r.inventoryId,r.cadidoSeriesName])
      .some(value=>String(value||"").toLowerCase().includes(search.toLowerCase().trim()))
  );
  const grouped = new Map<string, TrashItem[]>();
  visible.forEach(item => {
    const label = day(item.date);
    grouped.set(label, [...(grouped.get(label) || []), item]);
  });

  const perform = async (prompt: string, fn: () => Promise<unknown>, success: string) => {
    if (busy) return;
    const agreed = await confirm({
      title: prompt.includes("DEFINITIVAMENTE") ? "Eliminación definitiva" :
        "Confirmar operación",
      message: prompt,
      danger: prompt.includes("DEFINITIVAMENTE"),
      confirmText: "Confirmar",
    });
    if (!agreed) return;
    setBusy(true); setError("");
    try {
      await fn();
      await onChange();
      await load();
      setMessage(success);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la operación.");
    } finally {
      setBusy(false);
    }
  };

  const restore = async (item: TrashItem) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const first = item.records[0];
      const id = item.kind === "inventory" ? item.folio : first.id;
      const plan = await tramiteApi.previewTrashRestore(item.kind, id);
      const titlesById = new Map(item.records.map(record => [record.id, record.title || record.description || ""]));
      const agreed = await confirm({
        title: item.kind === "inventory" ? "Restaurar archivo de trámite" : "Restaurar expediente",
        message: plan.merged
          ? "Los expedientes se agregarán al final del inventario activo de esta serie. Revisa los renglones y claves que se asignarán."
          : "Revisa dónde aparecerá la documentación al restaurarla.",
        confirmText: "Restaurar",
        details: <div className="tramite-restore-details">
          <TrashFacts fields={[["Serie de destino", first.cadidoSeriesName || first.cadidoCode],
            ["Folio del inventario", plan.folio]]} />
          <ul className="tramite-restore-rows" aria-label="Renglones que se restaurarán" tabIndex={0}>
            {plan.rows.map(row => <li key={row.id}><TrashFacts fields={[
              ["Número de expediente", row.number],
              ["Nombre del expediente", titlesById.get(row.id) ?? ""],
              ["Renglón de destino", row.position],
              ["Clave archivística", row.code],
            ]} /></li>)}
          </ul>
        </div>,
      });
      if (!agreed) return;
      await tramiteApi.restoreTrash(item.kind, id, plan);
      await onChange();
      await load();
      setMessage(plan.merged ? `Expedientes incorporados al inventario ${plan.folio}.` : "Elemento restaurado correctamente.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo restaurar el elemento.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tramite-trash">
      <div className="records-page-heading">
        <div>
          <button type="button" className="text-button" onClick={onBack}>
            <ArrowLeft size={17}/> Volver a archivos activos
          </button>
          <h2>Papelera de reciclaje</h2>
          <p>Inventarios y expedientes retirados, agrupados por fecha. Permanecen 60 días desde su última eliminación; después se depuran automáticamente si no tienen restricciones documentales.</p>
        </div>
        <button
          type="button"
          className="button button--secondary"
          disabled={busy || !items.length}
          onClick={() => void perform(
            "¿Eliminar DEFINITIVAMENTE todo el contenido visible para tu área en la papelera? Esta acción no se puede deshacer.",
            tramiteApi.emptyTrash,
            "Papelera vaciada correctamente.",
          )}
        ><Trash2 size={16}/> Vaciar papelera</button>
      </div>
      {message && <div className="toast" role="status"><ArchiveRestore size={16}/>{message}</div>}
      {error && <div className="validation-summary" role="alert">{error}</div>}
      <section className="surface records-table-card">
        <div className="records-filter-head">
          <div><h3>Elementos eliminados</h3><p>{items.length} elementos recuperables</p></div>
          <label className="search-box"><Search size={16}/>
            <input aria-label="Buscar en papelera" value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Buscar expediente o inventario..." />
          </label>
        </div>
        {loading ? <div className="empty-state">Cargando papelera...</div> :
          !visible.length ? <div className="empty-state"><Trash2 size={28}/>
            <strong>{items.length ? "Sin coincidencias" : "La papelera está vacía"}</strong>
            <p>{items.length ? "Prueba con otro término." : "Los inventarios eliminados aparecerán aquí."}</p>
          </div> : [...grouped.entries()].map(([date,rows])=>(
            <div className="tramite-trash__day" key={date}>
              <div className="tramite-trash__day-title"><CalendarDays size={17}/>{dateLabel(date)}</div>
              {rows.map(item=>{
                const first=item.records[0], inventory=item.kind==="inventory";
                const title=inventory ? "Archivo de trámite completo" : "Expediente individual";
                return <div className="tramite-trash__item" key={item.key}>
                  <span className="tramite-trash__icon">{inventory?<FolderTree size={19}/>:<Files size={19}/>}</span>
                  <div className="tramite-trash__info">
                    <strong>{title}</strong>
                    {inventory ? <TrashFacts fields={[
                      ["Serie", first.cadidoSeriesName || first.cadidoCode],
                      ["Folio del inventario", item.folio],
                      ["Expedientes", String(item.records.filter(record => !record.recordDeletedAt).length)],
                    ]} /> : <TrashFacts fields={[
                      ["Número de expediente", first.recordNumber],
                      ["Título o asunto", [first.title, first.description].filter(Boolean).join(" ")],
                      ["Apertura", dateLabel(first.openDate)],
                      ...(first.closeDate ? [["Cierre", dateLabel(first.closeDate)] as [string, string]] : []),
                      ["Folio del inventario", item.folio],
                      ["Folios", first.foliosCount],
                      ["Legajos", first.filesCount],
                      ["Clave archivística", first.archiveClassificationCode || ""],
                    ]} />}
                    {expiryLabel(item.date) && <small>Eliminación automática a partir del {expiryLabel(item.date)}, salvo restricciones documentales.</small>}
                  </div>
                  <RowActionsMenu label={"Acciones para "+(inventory?(first.cadidoSeriesName || first.cadidoCode):first.recordNumber)}
                    actions={[
                      {label:"Restaurar",icon:<ArchiveRestore size={16}/>,onSelect:()=>void restore(item)},
                      {label:"Eliminar definitivamente",icon:<Trash2 size={16}/>,danger:true,
                        onSelect:()=>void perform(
                          "¿Eliminar DEFINITIVAMENTE "+(inventory?"el inventario y todos sus expedientes":"este expediente")+"? No podrás recuperarlo.",
                          ()=>inventory?tramiteApi.purgeInventory(item.folio):tramiteApi.purgeRecord(first.id),
                          "Elemento eliminado definitivamente.",
                        )},
                    ]}
                  />
                </div>;
              })}
            </div>
          ))}
      </section>
      {dialog}
    </div>
  );
}
