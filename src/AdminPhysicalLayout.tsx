import { useConfirmAction } from "./useConfirmAction";
import { useLocalizedLabels } from "./interfaceLabels";
import { useEffect, useState, type FormEvent } from "react";
import { MapPin, Plus, Trash2, Warehouse } from "lucide-react";
import { physicalLayoutApi, type PhysicalOccupant, type PhysicalSelection } from "./api";
import PhysicalLocationFields, { emptyAddress, hasPhysicalAddress, roomId, sortedIndexes, usePhysicalRooms } from "./PhysicalLocationFields";
import LocationShelf from "./LocationShelf";

type Kind = "shelf" | "level" | "section";
const labels = {shelf:"Estante",level:"Nivel",section:"Sección"};
const message = (error:unknown) => error instanceof Error ? error.message : "No se pudo guardar el cambio.";

export default function AdminPhysicalLayout(){
  const {confirm,dialog} = useConfirmAction();
  const uiLabel = useLocalizedLabels();
  const {rooms,loading,error,setRooms}=usePhysicalRooms();
  const [selectedRoom,setSelectedRoom]=useState("");
  const room=rooms.find(item=>roomId(item)===selectedRoom)??rooms[0];
  const [shelf,setShelf]=useState("");
  const [level,setLevel]=useState("");
  const [section,setSection]=useState("");
  const [kind,setKind]=useState<Kind>("shelf");
  const [number,setNumber]=useState("");
  const [newRoom,setNewRoom]=useState(false);
  const [archiveZone,setZone]=useState("");
  const [roomName,setRoomName]=useState("");
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState("");
  const [failure,setFailure]=useState("");
  const [inspection,setInspection]=useState<PhysicalSelection|null>(null);
  const [occupants,setOccupants]=useState<PhysicalOccupant[]>([]);
  const [checked,setChecked]=useState<string[]>([]);
  const [destination,setDestination]=useState(emptyAddress);
  const currentLevels=room?.shelves[shelf];
  const currentSections=currentLevels?.[level];
  const target=room&&currentLevels?{archiveZone:room.archiveZone,room:room.room,shelf:Number(shelf),
    ...(currentSections?{level:Number(level)}:{}),
    ...(currentSections?.includes(Number(section))?{section:Number(section)}:{})}:null;
  const targetLabel=target?[target.room,`Estante ${target.shelf}`,target.level&&`Nivel ${target.level}`,target.section&&`Sección ${target.section}`].filter(Boolean).join(" · "):"";

  useEffect(()=>{
    setInspection(null);
    setChecked([]);
    setDestination(emptyAddress);
  },[selectedRoom,shelf,level,section]);

  async function refreshOccupancy(source:PhysicalSelection){
    const records=await physicalLayoutApi.occupancy(source);
    setOccupants(records);
    setChecked([]);
    setInspection(source);
  }

  async function add(event:FormEvent){
    event.preventDefault();
    const address=newRoom?{archiveZone,room:roomName}:room;
    if(!address)return;
    const next=Number(number);
    const source={archiveZone:address.archiveZone,room:address.room,shelf:kind==="shelf"?next:Number(shelf),
      ...(kind!=="shelf"?{level:kind==="level"?next:Number(level)}:{}),
      ...(kind==="section"?{section:next}:{})};
    if (!await confirm({title:"Agregar ubicación",message:"La ubicación se incorporará al catálogo de Concentración.",
      details:<p>{source.archiveZone} · {source.room} · {labels[kind]} {next}</p>,confirmText:"Agregar ubicación"})) return;
    setBusy(true);setFailure("");setFeedback("");
    try{
      setRooms(await physicalLayoutApi.change(source,"add"));
      setSelectedRoom(roomId(source));
      setShelf(String(source.shelf));
      setLevel(source.level?String(source.level):"");
      setSection(source.section?String(source.section):"");
      setNumber("");setNewRoom(false);
      setFeedback(`${labels[kind]} ${next} agregado a ${source.room}.`);
    }catch(error){setFailure(message(error));}
    finally{setBusy(false);}
  }

  async function inspect(){
    if(!target)return;
    setBusy(true);setFailure("");setFeedback("");
    try{await refreshOccupancy(target);}
    catch(error){setFailure(message(error));}
    finally{setBusy(false);}
  }

  async function remove(){
    if(!inspection || busy || occupants.length) return;
    if (!await confirm({title:"Retirar ubicación",message:"La ubicación vacía se retirará del catálogo de Concentración.",
      details:<p>{targetLabel}</p>,confirmText:"Retirar ubicación",danger:true})) return;
    setBusy(true);setFailure("");setFeedback("");
    try{
      setRooms(await physicalLayoutApi.change(inspection,"remove"));
      setInspection(null);
      if(inspection.section)setSection("");
      else if(inspection.level)setLevel("");
      else setShelf("");
      setFeedback(`Se retiró la ubicación ${targetLabel}.`);
    }catch(error){
      setFailure(message(error));
      try{await refreshOccupancy(inspection);}catch{setInspection(null);}
    }finally{setBusy(false);}
  }

  async function move(event:FormEvent){
    event.preventDefault();
    if(!inspection||!checked.length||busy)return;
    if (!await confirm({title:"Reubicar expedientes",message:"Se registrará el destino seleccionado como la nueva ubicación física.",
      details:<p>{checked.length} {uiLabel("expedientes")} · {destination.archiveZone} · {destination.room} · {uiLabel("Estante")} {destination.shelf} · {uiLabel("Nivel")} {destination.level} · {uiLabel("Sección")} {destination.physicalSection}</p>,confirmText:"Reubicar expedientes"})) return;
    setBusy(true);setFailure("");setFeedback("");
    try{
      setOccupants(await physicalLayoutApi.move(inspection,destination,checked));
      setFeedback(`Expedientes reubicados: ${checked.length}.`);
      setChecked([]);
    }catch(error){setFailure(message(error));}
    finally{setBusy(false);}
  }

  const canAdd=(newRoom||Boolean(room))&&(kind==="shelf"||Boolean(currentLevels))&&(kind!=="section"||Boolean(currentSections));
  return (
    <section className="surface form-surface admin-catalog-surface">
      {dialog}
      <div className="surface-heading">
        <div className="heading-icon"><Warehouse size={22} aria-hidden="true"/></div>
        <div><h2>{uiLabel("Ubicación física")}</h2><p>{uiLabel("Configura las ubicaciones disponibles para recibir y reubicar expedientes de Concentración.")}</p></div>
      </div>
      {loading&&<p role="status">{uiLabel("Cargando ubicaciones…")}</p>}
      {error&&<p className="field-error" role="alert">{uiLabel(error)}</p>}
      {!loading&&!error&&<>
        <div className="physical-layout-grid">
          <div className="admin-cadido-method">
            <h3><MapPin size={17} aria-hidden="true"/>{" "}{uiLabel("Croquis de la sala")}</h3>
            <label className="form-field mt-3"><span>{uiLabel("Archivo y sala")}</span>
              <select value={room?roomId(room):""} disabled={busy} onChange={event=>{
                setSelectedRoom(event.target.value);setShelf("");setLevel("");setSection("");
              }}>
                {rooms.map(item=><option key={roomId(item)} value={roomId(item)}>{item.archiveZone} · {item.room}</option>)}
              </select>
            </label>
            <div className="physical-shelf-buttons" aria-label={uiLabel("Estantes de la sala")}>
              {sortedIndexes(room?.shelves??{}).map(n=><button key={n} type="button" className="button button--secondary"
                disabled={busy} aria-pressed={shelf===String(n)} onClick={()=>{setShelf(String(n));setLevel("");setSection("");}}>{uiLabel("Estante")}{" "}{n}
              </button>)}
              {!sortedIndexes(room?.shelves??{}).length&&<p>{uiLabel("Esta sala todavía no tiene estantes.")}</p>}
            </div>
            {currentLevels&&<>
              <LocationShelf levels={currentLevels} level={level} section={section}/>
              <div className="form-grid mt-3">
                <label className="form-field"><span>{uiLabel("Nivel")}</span>
                  <select value={level} disabled={busy} onChange={event=>{setLevel(event.target.value);setSection("");}}>
                    <option value="">{uiLabel("Todo el estante")}</option>
                    {sortedIndexes(currentLevels).map(n=><option key={n} value={n}>{uiLabel("Nivel")}{" "}{n}</option>)}
                  </select>
                </label>
                <label className="form-field"><span>{uiLabel("Sección")}</span>
                  <select value={section} disabled={busy||!currentSections} onChange={event=>setSection(event.target.value)}>
                    <option value="">{uiLabel("Todo el nivel")}</option>
                    {currentSections?.map(n=><option key={n} value={n}>{uiLabel("Sección")}{" "}{n}</option>)}
                  </select>
                </label>
              </div>
              <button type="button" className="button button--secondary mt-3" disabled={busy} onClick={()=>void inspect()}>
                <Trash2 size={16} aria-hidden="true"/>{" "}{uiLabel("Revisar para retirar")}</button>
            </>}
          </div>
          <form className="admin-cadido-method" onSubmit={add}>
            <h3><Plus size={17} aria-hidden="true"/>{" "}{uiLabel("Agregar ubicación")}</h3>
            <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={newRoom} disabled={busy}
              onChange={event=>{setNewRoom(event.target.checked);setKind("shelf");}}/>{" "}{uiLabel("Agregar a una sala nueva")}</label>
            {newRoom&&<div className="mt-3 grid gap-3">
              <label className="form-field"><span>{uiLabel("Archivo o zona")}</span><input required maxLength={160} value={archiveZone} onChange={event=>setZone(event.target.value)}/></label>
              <label className="form-field"><span>{uiLabel("Sala")}</span><input required maxLength={150} value={roomName} onChange={event=>setRoomName(event.target.value)}/></label>
            </div>}
            <label className="form-field mt-3"><span>{uiLabel("Tipo de ubicación")}</span>
              <select value={kind} onChange={event=>setKind(event.target.value as Kind)} disabled={newRoom||busy}>
                <option value="shelf">{uiLabel("Estante")}</option><option value="level">{uiLabel("Nivel del estante seleccionado")}</option>
                <option value="section">{uiLabel("Sección del nivel seleccionado")}</option>
              </select>
            </label>
            <label className="form-field mt-3"><span>{uiLabel("Número")}</span>
              <input type="number" min={1} max={255} step={1} required value={number} onChange={event=>setNumber(event.target.value)}/>
            </label>
            {!canAdd&&<p className="catalog-note">{uiLabel("Selecciona el estante o nivel correspondiente en el croquis.")}</p>}
            <button type="submit" className="button button--primary mt-3" disabled={busy||!canAdd}>{uiLabel("Agregar")}{" "}{labels[kind].toLowerCase()}</button>
          </form>
        </div>
        {feedback&&<p role="status" className="catalog-note mt-3">{feedback}</p>}
        {failure&&<p role="alert" className="field-error mt-3">{failure}</p>}
        {inspection&&<div className="admin-cadido-method mt-4">
          <h3>{uiLabel("Retirar ubicación")}</h3><p>{targetLabel}</p>
          {occupants.length===0?<div className="grid gap-3">
            <p>{uiLabel("La ubicación está vacía. Puedes retirarla del catálogo.")}</p>
            <div><button type="button" className="button button--secondary" disabled={busy} onClick={()=>void remove()}>{uiLabel("Retirar ubicación")}</button></div>
          </div>:<>
            <p>{uiLabel("Reubica primero los")}{" "}{occupants.length}{" "}{uiLabel("expedientes. Los expedientes en préstamo deben devolverse antes de moverlos.")}</p>
            <form className="grid gap-4" onSubmit={move}>
              <div className="table-scroll"><table className="data-table">
                <thead><tr><th>{uiLabel("Mover")}</th><th>{uiLabel("Expediente")}</th><th>{uiLabel("Título o asunto")}</th><th>{uiLabel("Clave archivística")}</th><th>{uiLabel("Folio")}</th><th>{uiLabel("Ubicación")}</th></tr></thead>
                <tbody>{occupants.map(record=><tr key={record.id}>
                  <td>{record.availability==="PRESTADO"?"En préstamo":<input type="checkbox" aria-label={`Mover ${record.title}`}
                    checked={checked.includes(record.id)} disabled={busy||(!checked.includes(record.id)&&checked.length>=1000)}
                    onChange={event=>setChecked(current=>event.target.checked?[...current,record.id]:current.filter(id=>id!==record.id))}/>}</td>
                  <td>{record.number}</td><td>{record.title}</td><td>{record.code}</td><td>{record.folio}</td>
                  <td>{uiLabel("Nivel")}{" "}{record.level||"—"}{" "}{uiLabel("· Sección")}{" "}{record.section||"—"}</td>
                </tr>)}</tbody>
              </table></div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" className="button button--secondary" disabled={busy}
                  onClick={()=>setChecked(occupants.filter(record=>record.availability!=="PRESTADO").slice(0,1000).map(record=>record.id))}>{uiLabel("Seleccionar disponibles")}</button>
                <span>{checked.length}{" "}{uiLabel("seleccionados")}</span>
              </div>
              <h3>{uiLabel("Destino de los expedientes")}</h3>
              <div className="form-grid"><PhysicalLocationFields rooms={rooms} value={destination} onChange={setDestination} disabled={busy}/></div>
              <div><button type="submit" className="button button--primary"
                disabled={busy||!checked.length||!hasPhysicalAddress(rooms,destination)}>{uiLabel("Reubicar seleccionados")}</button></div>
            </form>
          </>}
        </div>}
      </>}
    </section>
  );
}
