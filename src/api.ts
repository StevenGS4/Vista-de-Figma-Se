import type { UserRecord, Area, Role } from './data';
const API_BASE=(import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:3001' : '')).replace(/\/$/,'');
export const liveEventsUrl = API_BASE + "/api/live";
type JsonObject=Record<string,unknown>;
async function request<T>(path:string,options:RequestInit={}):Promise<T>{
 let response:Response;
 try{
  response=await fetch(API_BASE+path,{...options,credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})}});
 }catch(error){
  if (error instanceof Error && error.name === 'TimeoutError') {
   throw new Error('El servidor tardó demasiado en responder al inicio de sesión. Intenta nuevamente.');
  }
  throw new Error('No se pudo conectar con Node.js. Verifica que el backend esté encendido.');
 }
 const data=await response.json().catch(()=>({})) as JsonObject;
 if(!response.ok) throw new Error(typeof data.error==='string'?data.error:'Error del servidor');
 return data as T;
}
export const toUiUser=(u:UserRecord):UserRecord=>({...u,id:String(u.id),areaId:String(u.areaId),password:''});
export type WorkspacePreferences = {
 language:'es'|'en';
 background:'institutional'|'white'|'gray'|'slate'|'black'|'blue';
 textSize:100|112|125;
 brightness?:number;
 softLight:boolean;
 reduceMotion:boolean;
};
export const workspacePreferencesApi={
 get:async()=> (await request<{preferences:WorkspacePreferences|null}>('/api/auth/preferences')).preferences,
 save:async(preferences:WorkspacePreferences,initialize=false)=>
  (await request<{preferences:WorkspacePreferences}>('/api/auth/preferences'+(initialize?'?initialize=1':''),{
   method:'PUT',body:JSON.stringify(preferences),
  })).preferences,
};
export const authApi={
 presence:(active:boolean)=>request<{ok:boolean}>('/api/auth/presence',{method:'POST',body:JSON.stringify({active})}),
 idleActivity:()=>request<{ok:boolean}>('/api/auth/idle-activity',{method:'POST',body:'{}'}),
 login:async(email:string,password:string)=>toUiUser((await request<{user:UserRecord}>('/api/auth/login',{method:'POST',body:JSON.stringify({email,password}),signal:AbortSignal.timeout(15000)})).user),
 me:async()=>toUiUser((await request<{user:UserRecord}>('/api/auth/me')).user),
 logout:()=>request<{ok:boolean}>('/api/auth/logout',{method:'POST',body:'{}'}),
 changePassword:async(currentPassword:string,newPassword:string)=>toUiUser((await request<{user:UserRecord}>('/api/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})})).user),
};
export type UserPresence={status:'online'|'away'|'offline';lastLogin:string|null;lastActivity:string|null};
export const usersApi={
 presence:async()=> (await request<{presence:Record<string,UserPresence>}>('/api/users/presence')).presence,
 interfacePermissions:async()=> (await request<{permissions:Record<Role,string[]>|null}>('/api/users/interface-permissions')).permissions,
 saveInterfacePermissions:async(permissions:Record<Role,string[]>)=>
  (await request<{permissions:Record<Role,string[]>}>('/api/users/interface-permissions',{
   method:'PUT',body:JSON.stringify({permissions}),
  })).permissions,
 saveRoles:async(id:string,roles:Role[])=>toUiUser((await request<{user:UserRecord}>(
  '/api/users/'+encodeURIComponent(id)+'/roles',{method:'PUT',body:JSON.stringify({roles})},
 )).user),
 list:async()=>((await request<{users:UserRecord[]}>('/api/users')).users.map(toUiUser)),
 save:async(user:UserRecord,googleAccess?:{email:string;reason:string;enabled:true})=>toUiUser((await request<{user:UserRecord}>(user.id?.startsWith('USR-')?'/api/users':'/api/users/'+user.id,{
 method:user.id?.startsWith('USR-')?'POST':'PUT',
 body:JSON.stringify({...user,password:user.password||undefined,googleAccess}),
 })).user),
};

import type { ArchivalRecord, CadidoSection, CadidoSeries, ConcentrationInventoryData } from './records';
export type TrashRestorePlan = {
  folio: string;
  merged: boolean;
  rows: { id: string; number: string; position: string; code: string }[];
};
const trashRestorePath = (kind: "inventory" | "record", id: string, action: string) =>
  "/api/tramite/papelera/" + (kind === "inventory" ? "inventarios/" : "expedientes/") + encodeURIComponent(id) + "/" + action;

export type TramiteInfo = {
  administrativeUnit: string;
  fund: string;
  archiveAddress: string;
  initialSheetNumber: number;
};
export const tramiteApi = {
  information:async()=>(await request<{info:TramiteInfo}>('/api/tramite/informacion')).info,
  validateSeries:(body:string,signal:AbortSignal)=>request<{duplicate:boolean;message:string}>(
    '/api/tramite/validar-serie',{method:'POST',body,signal}),
  previewCodes:async(body:string,signal:AbortSignal)=>(await request<{codes:string[]}>(
    '/api/tramite/previsualizar-claves',{method:'POST',body,signal})).codes,
  columnWidths:async()=>(await request<{widths:Record<string,number>}>('/api/tramite/preferencias-columnas')).widths,
  saveColumnWidth:(column:string,width:number)=>request<{ok:boolean}>('/api/tramite/preferencias-columnas',
    {method:'PUT',body:JSON.stringify({column,width})}),
  catalog:()=>request<{sections:CadidoSection[],series:CadidoSeries[]}>('/api/tramite/catalogo'),
  list:async()=>((await request<{records:ArchivalRecord[]}>('/api/tramite/inventarios')).records),
  save:async(rows:ArchivalRecord[],editing:boolean)=>{
    const folio=rows[0]?.inventoryId;
    if(!folio) throw new Error('Inventario sin identificador');
    const path=editing?'/api/tramite/inventarios/'+encodeURIComponent(folio):'/api/tramite/inventarios';
    return (await request<{records:ArchivalRecord[]}>(path,{
      method:editing?'PUT':'POST',body:JSON.stringify({rows}),
    })).records;
  },
  remove:(folio:string)=>request<{ok:boolean}>('/api/tramite/inventarios/'+encodeURIComponent(folio),{method:'DELETE',body:'{}'}),
  trash:async()=>((await request<{records:ArchivalRecord[]}>('/api/tramite/papelera')).records),
  removeRecord:(folio:string,id:string)=>request<{ok:boolean}>('/api/tramite/inventarios/'+encodeURIComponent(folio)+'/expedientes/'+encodeURIComponent(id),{method:'DELETE',body:'{}'}),
  removeRecords:(folio:string,recordIds:string[])=>
    request<{ok:boolean,inventoryDeleted:boolean,removed:number}>(
      '/api/tramite/inventarios/'+encodeURIComponent(folio)+'/expedientes',
      {method:'DELETE',body:JSON.stringify({recordIds})},
    ),
  previewTrashRestore:(kind: "inventory" | "record", id: string)=>
    request<TrashRestorePlan>(trashRestorePath(kind, id, "vista-restauracion"), {method:"POST",body:"{}"}),
  restoreTrash:(kind: "inventory" | "record", id: string, plan: TrashRestorePlan)=>
    request<TrashRestorePlan>(trashRestorePath(kind, id, "restaurar"), {method:"POST",body:JSON.stringify({plan:{folio:plan.folio,merged:plan.merged,rows:plan.rows}})}),
  purgeInventory:(folio:string)=>request<{ok:boolean}>('/api/tramite/papelera/inventarios/'+encodeURIComponent(folio),{method:'DELETE',body:'{}'}),
  purgeRecord:(id:string)=>request<{ok:boolean}>('/api/tramite/papelera/expedientes/'+encodeURIComponent(id),{method:'DELETE',body:'{}'}),
  emptyTrash:()=>request<{ok:boolean}>('/api/tramite/papelera',{method:'DELETE',body:'{}'}),
};

import type { DocumentaryTransfer, ReceptionStatus } from './transfers';
export type ReceptionSourceBox={recordId:string;boxNumber:string};
export const transferApi={
 cancel:async(id:string,detail:string)=>(await request<{transfer:DocumentaryTransfer}>('/api/transferencias/'+encodeURIComponent(id)+'/cancelar',
  {method:'POST',body:JSON.stringify({detail})})).transfer,
 settings:()=>request<{testMode:boolean}>('/api/transferencias/configuracion'),
 setTestMode:(testMode:boolean)=>request<{testMode:boolean}>('/api/transferencias/configuracion',
  {method:'PUT',body:JSON.stringify({testMode})}),
 documentUrl:(id:string,documentId?:string,copy=false)=>API_BASE+'/api/transferencias/'+encodeURIComponent(id)+'/'+
   (documentId?'documentos/'+encodeURIComponent(documentId)+(copy?'?copia=1':''):'relacion.xlsx'+(copy?'?copia=1':'')),
 uploadSignedEvidence:async(id:string,kind:string,number:string,date:string,detail:string,files:{name:string;data:string}[])=>
  (await request<{transfer:DocumentaryTransfer}>('/api/transferencias/'+encodeURIComponent(id)+'/evidencia-firmada',
   {method:'POST',body:JSON.stringify({kind,number,date,detail,files})})).transfer,
 records:(id:string)=>request<{records:ArchivalRecord[]}>('/api/transferencias/'+encodeURIComponent(id)+'/expedientes'),
 historyRecords:(id:string)=>request<{
   createdAt:string;submittedAt:string;approvedAt:string;dictatedAt:string;
   records:{id:string;recordNumber:string;title:string;archiveCode:string;description:string;observations:string;
     box:string;folios:number;legajos:number;support:string;retention:number;openDate:string;closeDate:string;
     inventory:string;inventoryDate:string;inventoryResponsible:string;inventoryPosition:string;inventoryAuthor:string;
     seriesCode:string;seriesName:string;sectionCode:string;sectionName:string;seriesCreated:string;sectionCreated:string;
     catalogYear:number;catalogName:string;registeredDate:string;registeredBy:string;daysBeforeSubmission:number|null;
     room:string;shelf:string;level:string;physicalSection:string}[];
   documents:{id:string;kind:string;detail:string;date:string;actor:string;fileId?:string}[];
   changes:{id:string;kind:string;reference:string;date:string;actor:string}[];
   batches:{id:string;date:string;actor:string;state:string;recordIds:string[]}[];
 }>('/api/transferencias/'+encodeURIComponent(id)+'/historial-expedientes'),
 receptionBoxes:async(id:string)=>(await request<{boxes:ReceptionSourceBox[]}>(
   '/api/transferencias/'+encodeURIComponent(id)+'/reception-boxes'
 )).boxes,
 list:async()=>((await request<{transfers:DocumentaryTransfer[]}>('/api/transferencias')).transfers),
 submit:async(recordIds:string[], role:UserRecord["roles"][number])=>(await request<{transfer:DocumentaryTransfer}>(
  '/api/transferencias',{method:'POST',body:JSON.stringify({recordIds,role})})).transfer,
 areaApprove:async(id:string,reason?:string,days?:number)=>(await request<{transfer:DocumentaryTransfer}>(
  '/api/transferencias/'+encodeURIComponent(id)+'/approve-area',{method:'POST',body:JSON.stringify({reason,days})})).transfer,
 requestCancellation:async(id:string,detail:string,response=false)=>(await request<{transfer:DocumentaryTransfer}>(
  '/api/transferencias/'+encodeURIComponent(id)+'/solicitud-cancelacion',{method:'POST',body:JSON.stringify({detail,response})})).transfer,
 observe:async(id:string,observation:string)=>(await request<{transfer:DocumentaryTransfer}>('/api/transferencias/'+encodeURIComponent(id)+'/observe',{method:'POST',body:JSON.stringify({observation})})).transfer,
 accept:async(id:string,detail:string)=>(await request<{transfer:DocumentaryTransfer}>('/api/transferencias/'+encodeURIComponent(id)+'/accept',{method:'POST',body:JSON.stringify({detail})})).transfer,
 receive:async(id:string,status:ReceptionStatus,date:string,notes:string,location:ReceptionLocation|null,recordIds:string[])=>(await request<{transfer:DocumentaryTransfer}>('/api/transferencias/'+encodeURIComponent(id)+'/reception',{method:'POST',body:JSON.stringify({status,date,notes,location,recordIds})})).transfer,
};

export type ConcentrationAccessUser = {id:string;name:string;email:string;area:string;blocked:boolean};
const concentrationAccessPath=(id:string)=>'/api/concentracion/expedientes/'+encodeURIComponent(id)+'/acceso';
export const concentrationApi={
 accessUsers:async(id:string)=>(await request<{users:ConcentrationAccessUser[]}>(concentrationAccessPath(id))).users,
 setAccess:(id:string,userId:string,blocked:boolean)=>request<{blocked:boolean}>(
  concentrationAccessPath(id)+'/'+encodeURIComponent(userId),{method:'PUT',body:JSON.stringify({blocked})}),

 saveInventoryData:async(id:string,data:ConcentrationInventoryData)=>
  (await request<{data:ConcentrationInventoryData}>(
   '/api/concentracion/expedientes/'+encodeURIComponent(id)+'/datos-inventario',
   {method:'PUT',body:JSON.stringify(data)}
  )).data,
 list:async()=>((await request<{records:ArchivalRecord[]}>('/api/concentracion/expedientes')).records),
 saveLocation:async(record:ArchivalRecord)=>{
  const body={
   archiveZone:record.archiveZone,room:record.room,shelf:record.shelf,level:record.level,
   physicalSection:record.physicalSection,position:record.position,
   locationBox:record.locationBox,locationNotes:record.locationNotes
  };
  return (await request<{record:ArchivalRecord}>(
    '/api/concentracion/expedientes/'+encodeURIComponent(record.id)+'/ubicacion',
    {method:'PUT',body:JSON.stringify(body)}
  )).record;
 },
};

import type { ArchivalLoan, LoanReturnCondition } from './loans';
export type LoanEligibleUser={id:string;name:string;areaId:string;canDeliver:boolean;returnIncidentCount?:number;nonReturnCount?:number;overdueCount?:number;lateReturnCount?:number;overdueReportCount?:number};
export type NewLoanPayload={
 mode:'INDIVIDUAL';
 recordIds:string[];
 requestingAreaId:string;
 requesterUserId:string;
 delivererUserId:string;
 loanDate:string;
 expectedReturnDate:string;
 receivedBy:string;
 observations:string;
};
export type OverdueLoanReport = {
 id:string; number:string; loanFolio:string; requesterId:string; requesterName:string;
 areaId:string; loanStatus:"ACTIVO"|"DEVUELTO"; dueDate:string; date:string; reason:string;
 loanDate?:string; items?:import("./loans").LoanItem[]; pendingItems?:{title:string|null;number:string|null}[];
};
export type LoanRequester = { id: string; name: string };
export type LoanRequesterHistory = {
 start: string; today: string;
 entries: {
  folio: string; recordId: string; recordNumber: string | null; title: string | null;
  loanDate: string; returnedDate: string | null; nonReturnDate: string | null;
  condition: import("./loans").LoanReturnCondition | ""; incident: string | null;
 }[];
};
export type LoanSummary = Pick<ArchivalLoan, "id" | "folio" | "status" | "expectedReturnDate">;
export const loanApi={
 summaries:async()=>((await request<{loans:LoanSummary[]}>("/api/prestamos/resumen")).loans),
 reports:async()=>((await request<{reports:OverdueLoanReport[]}>('/api/prestamos/reportes')).reports),
 reportOverdue:async(id:string,reason:string)=>(await request<{number:string}>('/api/prestamos/'+encodeURIComponent(id)+'/reportes',{
  method:'POST',body:JSON.stringify({reason}),
 })).number,
 returnLocations:async()=> (await request<{rooms:PhysicalRoom[]}>("/api/prestamos/ubicaciones-devolucion")).rooms,
 downloadSummary:async(rows:{loanId:string;recordIds:string[]}[],status:string)=>{
  const response=await fetch(API_BASE+'/api/prestamos/concentrado.xlsx',{
   method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({rows,status}),
  });
  if(!response.ok){
   const data=await response.json().catch(()=>null);
   throw new Error(data?.error||'No se pudo generar el concentrado.');
  }
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');
  link.href=url;link.download='Concentrado-prestamos.xlsx';
  document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
 },
 historyRequesters: async () => (await request<{requesters: (LoanRequester & { areaId: string; areaName: string })[]}>("/api/prestamos/historial-solicitantes")).requesters,
 requesterHistory: (id: string, recent: boolean) => request<LoanRequesterHistory>(
  "/api/prestamos/historial-solicitantes/" + encodeURIComponent(id) + (recent ? "?period=recent" : "")),
 eligibleUsers:async()=>((await request<{users:LoanEligibleUser[]}>('/api/prestamos/usuarios-elegibles')).users),
 list:async()=>((await request<{loans:ArchivalLoan[]}>('/api/prestamos')).loans),
 create:async(payload:NewLoanPayload)=>(await request<{loan:ArchivalLoan}>('/api/prestamos',{
  method:'POST',body:JSON.stringify(payload)
 })).loan,
 returnItems:async(id:string,recordIds:string[],date:string,receivedBy:string,notes:string,conditions?:Record<string,LoanReturnCondition>,locations?:Record<string,PhysicalAddress>,incidents?:Record<string,string>)=>
  (await request<{loan:ArchivalLoan}>('/api/prestamos/'+encodeURIComponent(id)+'/returns',{
    method:'POST',body:JSON.stringify({recordIds,date,receivedBy,notes,conditions,locations,incidents})
  })).loan,
};

export type ExportType='tramite'|'concentracion'|'transferencia';
export type SeriesInventoryType = Exclude<ExportType, 'transferencia'>;
export type SeriesInventoryFilters = {
 section:string;series:string;from:string;to:string;year?:string;areas:string[];users:string[];includePhysicalLocation:boolean;
};
export type SeriesInventoryHeader = {
 administrativeUnit:string;areaName:string;responsible:string;responsiblePosition:string;fund:string;
 cadidoSectionId:string;cadidoSectionName:string;cadidoCode:string;cadidoSeriesName:string;inventoryDate:string;
};
export type SeriesInventoryOptions = {
 years?:string[];
 series:{section:string;sectionName:string;code:string;name:string}[];
 areas:{id:string;name:string}[];
 users:{id:string;name:string;areaId:string}[];
};
export const inventoriesApi={
 seriesOptions:(type:SeriesInventoryType)=>request<SeriesInventoryOptions>('/api/inventarios/'+type+'/series/opciones'),
 seriesPreview:(type:SeriesInventoryType,filters:SeriesInventoryFilters)=>
  request<{header:SeriesInventoryHeader|null;records:ArchivalRecord[]}>('/api/inventarios/'+type+'/series/vista-previa',{
   method:'POST',body:JSON.stringify(filters)
  }),
 async downloadSeries(type:SeriesInventoryType,filters:SeriesInventoryFilters){
  const url=API_BASE+'/api/inventarios/'+type+'/series.xlsx';
  let response:Response;
  try{response=await fetch(url,{method:'POST',credentials:'include',
   headers:{'Content-Type':'application/json'},body:JSON.stringify(filters)});}
  catch{throw new Error('No se pudo conectar con Node.js para generar Excel.');}
  if(!response.ok){
   const payload=await response.json().catch(()=>({})) as {error?:string};
   throw new Error(payload.error||'No se pudo generar el archivo Excel.');
  }
  const blob=await response.blob();
  if(!blob.size)throw new Error('El servidor devolvió un archivo vacío.');
  const nameFromHeader=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1];
  const name=nameFromHeader||'inventarios_'+type+'.xlsx';
  const downloadUrl=URL.createObjectURL(blob);
  const anchor=document.createElement('a');
  anchor.href=downloadUrl;
  anchor.download=name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(downloadUrl),30000);
 }
};

export type HomeActivity = { id:string; title:string; detail:string; module:string; action:string; date:string|null };
export type PersonalLoan = {
 folio:string;status:string;inventory:string|null;record:string|null;
 loanDate:string;dueDate:string|null;returnedDate:string|null;
 records:{
  id:string;number:string|null;title:string|null;returnedDate:string|null;returnIncident?:string|null;
  details?:{
   year:string|null;classificationCode:string|null;sectionCode:string|null;sectionName:string|null;
   seriesCode:string|null;seriesName:string|null;inventoryFolio:string|null;filesCount:string|null;tradition:string|null;
  }|null;
 }[];
};
export type LoanReturnReminder = {
 dueDate: string;
 pendingItems: {title: string | null; number: string | null}[];
};
export type MissingLoanNotice = {
 folio: string;
 dueDate: string;
 active: boolean;
 items: { recordId: string; title: string | null; number: string | null; classification: string | null; location: string | null }[];
};
export type StoredNotice = {
 id:string;title:string;detail:string;module:"inicio"|"transferencias"|"prestamos";
 targetFolio?:string;date:string;color:"green"|"wine"|"gold";report?:OverdueLoanReport;returnReminder?:LoanReturnReminder;missingLoan?:MissingLoanNotice;read:boolean;
};
export type SessionActivityPeriod = { id:string; startedAt:string; lastActiveAt:string; observedSeconds:number; firstInSession:boolean };
export const homeApi={
 notifications:async(role:string)=>((await request<{notices:StoredNotice[]}>('/api/inicio/notificaciones?role='+encodeURIComponent(role))).notices),
 markNoticesRead:(role:string,ids:string[])=>request<{ok:boolean}>('/api/inicio/notificaciones/revisadas',{
  method:'POST',body:JSON.stringify({role,ids}),
 }),
 recordSessionActivity:()=>request('/api/inicio/actividad-sesion',{method:'POST',body:'{}'}),
 sessionActivity:async(id:string)=>((await request<{periods:SessionActivityPeriod[]}>('/api/inicio/actividad-sesion/'+encodeURIComponent(id))).periods),
 activity:async()=>((await request<{activities:HomeActivity[]}>('/api/inicio/actividad')).activities),
 personalLoans:async()=>((await request<{loans:PersonalLoan[]}>("/api/inicio/mis-prestamos")).loans),
};

export const areasApi={
 list:async()=>((await request<{areas:Area[]}>('/api/catalogos/areas')).areas),
};

export type AdminVersion={id:number;year:number;name:string;reference:string|null;active:number};
export type AdminSeries={tramiteYears:number|null;concentrationYears:number|null;id:number;code:string;name:string;section:string;sectionName:string;active:number;enabled:number;records:number};
export type AdminManager={id:number;name:string;areaId:string;email:string;isAdmin:number};
export type AdminArea=Area & {parentId?:string;managerId?:number|null;active?:number|boolean;canDelete?:number|boolean};
export type CadidoManualRow={code:string;name:string;section:string;at:string;ac:string;documentaryValues:string[]};
const adminAreaPath=(id:string,suffix="")=>"/api/admin-catalog/areas/by-code"+suffix+"?areaCode="+encodeURIComponent(id);
export const adminCatalogApi={
 createManualCadido:(year:number,edition:{name:string;reference:string},rows:CadidoManualRow[])=>request<{created:number}>(
  '/api/admin-catalog/series/importar',{method:'POST',body:JSON.stringify({year,edition,rows})}),

 saveTramiteInformation:async(info:TramiteInfo)=>(await request<{info:TramiteInfo}>('/api/admin-catalog/informacion-tramite',
  {method:'PUT',body:JSON.stringify(info)})).info,
 areas:async()=>((await request<{areas:AdminArea[]}>('/api/admin-catalog/areas')).areas),
 managers:async()=>((await request<{users:AdminManager[]}>('/api/admin-catalog/encargados')).users),
 saveArea:async(area:AdminArea,originalCode:string|null)=>request<{areas:AdminArea[]}>(originalCode===null?'/api/admin-catalog/areas':adminAreaPath(originalCode),{
  method:originalCode===null?'POST':'PUT',body:JSON.stringify(area),
 }),
 deleteArea:(id:string)=>request<{areas:AdminArea[]}>(adminAreaPath(id),{method:'DELETE'}),
 setAreaActive:(id:string,active:boolean)=>request<{areas:AdminArea[]}>(adminAreaPath(id,"/estado"),{method:"PATCH",body:JSON.stringify({active})}),
 setVersionActive:(year:number,active:boolean)=>request<{ok:boolean}>('/api/admin-catalog/versions/'+year+'/estado',{method:'PATCH',body:JSON.stringify({active})}),
 versions:async()=>((await request<{versions:AdminVersion[]}>('/api/admin-catalog/versions')).versions),
 createVersion:(year:number,name:string,reference:string)=>request<{ok:boolean}>('/api/admin-catalog/versions',{
  method:'POST',body:JSON.stringify({year,name,reference}),
 }),
 series:async(year:number,areaId:string)=>((await request<{series:AdminSeries[]}>(
 '/api/admin-catalog/series?year='+year+'&area='+encodeURIComponent(areaId))).series),
 saveSeries:(areaId:string,year:number,seriesIds:number[])=>request<{ok:boolean;enabled:number}>(
 adminAreaPath(areaId,"/series"),{
 method:'PUT',body:JSON.stringify({year,seriesIds}),
 }),
 importSeries:(year:number,file:string,edition?:{name:string;reference:string})=>request<{created:number;completed:number;unchanged:number}>(
  '/api/admin-catalog/series/importar',{method:'POST',body:JSON.stringify({year,file,edition})}),
 downloadTemplate:async()=>{
  const response=await fetch(API_BASE+'/api/admin-catalog/series/plantilla.xlsx',{credentials:'include'});
  if(!response.ok) throw new Error('No se pudo descargar la plantilla CADIDO.');
  const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');
  link.href=url;link.download='Plantilla_importacion_CADIDO.xlsx';
  document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
 },
 createSeries:(year:number,code:string,name:string,sectionName:string)=>request<{ok:boolean}>('/api/admin-catalog/series',{
 method:'POST',body:JSON.stringify({year,code,name,sectionName}),
 }),
};

export type ReceptionLocation={archiveZone:string;room:string;shelf:string;level:string;physicalSection:string;position:string;locationBox:string;locationNotes:string};

export type AreaStaffSummary = {
  id:string; name:string; email:string; areaId:string; areaName:string;
  status:"Activo"|"Inactivo"; activeInventories:number; transferredInventories:number;
};
export type AreaStaffDetail = {
  user:AreaStaffSummary;
  inventories:{id:string;folio:string;openedAt:string;deletedAt:string|null;status:string;recordCount:number}[];
  transfers:{id:string;folio:string;inventoryFolio:string;sentAt:string;acceptedAt:string;status:string}[];
  records:{id:string;recordNumber:string;title:string;inventoryFolio:string;openedAt:string;closedAt:string;status:string}[];
  activity:{key:string;date:string;action:string;detail:string;actor:string;source:string}[];
};
export const areaControlApi = {
  list:async(area="")=>(await request<{users:AreaStaffSummary[]}>(
    "/api/control-area/usuarios"+(area?"?area="+encodeURIComponent(area):"")
  )).users,
  detail:async(id:string)=>(await request<AreaStaffDetail>(
    "/api/control-area/usuarios/"+encodeURIComponent(id)
  )),
};

export type PrimaryPeriod='all'|'week'|'twoweeks'|'fortnight'|'month'|'bimester'|'trimester'|'fourmonth'|'semester'|'year'|'custom';
export type PrimaryFilters={
  period:PrimaryPeriod;year:number;block:number;from:string;to:string;
  dateField:'inventory'|'opening'|'transfer';
  stage:'tramite'|'concentracion'|'ambos';
  area:string;creator:string;
  section:string;series:string;cadido:string;
  recordIds:string[];
};
export type PrimaryCandidate={
 id:string;recordNumber:string;title:string;openDate:string;areaId:string;cadidoCode:string;
 archiveClassificationCode:string;sectionCode:string;section:string;series:string;stage:string;
};
export type PrimaryPreviewRow=PrimaryCandidate;
async function primaryRequest<T>(path:string,filters:PrimaryFilters):Promise<T>{
 return request<T>('/api/inventarios/transferencia/'+path,{
   method:'POST',body:JSON.stringify(filters),
 });
}
export const primaryTransferApi={
 options:async(filters:PrimaryFilters)=>primaryRequest<{total:number,creators:{id:string,name:string}[],records:PrimaryCandidate[]}>('opciones',filters),
 preview:async(filters:PrimaryFilters)=>primaryRequest<{total:number,seriesCount:number,areas:number,records:PrimaryPreviewRow[],truncated:boolean}>('vista-previa',filters),
 async download(filters:PrimaryFilters){
  let response:Response;
  try{
   response=await fetch(API_BASE+'/api/inventarios/transferencia/seleccion.xlsx',{
     method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},
     body:JSON.stringify(filters),
   });
  }catch{throw new Error('No se pudo conectar con el servidor para descargar Excel.');}
  if(!response.ok){
   const payload=await response.json().catch(()=>({})) as {error?:string};
   throw new Error(payload.error||'No se pudo descargar el inventario.');
  }
  const blob=await response.blob();
  if(!blob.size)throw new Error('El servidor devolvió un Excel vacío.');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1]||
    'concentrado_documental_seleccionado.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
 }
};

export type DisposalRecord = {
 id:string;number:string;title:string;inventory:string;
 section:string;sectionCode:string;series:string;code:string;classification:string;
 opened:string;closed:string;retention:string;areaId:string;areaName:string;
 createdByName?:string|null;inventoryDate?:string|null;concentrationDueDate?:string|null;
};
export type DisposalProposal = {
 id:string;folio:string;area:string;areaId:string;requester:string;requesterId:string;createdDate:string;recordCount:number;
 series?: string[];
 sections?: string[];
 status:'PROPUESTA'|'BAJA'|'NO_PROCEDE';
 decisionReference:string|null;decisionDate:string|null;notes:string|null;
 resolvedBy:string|null;resolvedDate:string|null;
};
export type DisposalDetail = DisposalProposal & {records:DisposalRecord[]};
export const disposalApi = {
 async downloadArchive(ids:string[]|null){
  const response=await fetch(API_BASE+'/api/bajas/archivo/listado.xlsx',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})});
  if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'No se pudo descargar el historial.');}
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');link.href=url;link.download='historial-bajas.xlsx';document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
 },
 archive:()=>request<{records:ArchivalRecord[]}>('/api/bajas/archivo'),
 list:()=>request<{proposals:DisposalProposal[]}>('/api/bajas'),
 candidates:()=>request<{records:DisposalRecord[]}>('/api/bajas/expedientes'),
 detail:(id:string)=>request<{proposal:DisposalDetail}>('/api/bajas/'+encodeURIComponent(id)),
 create:(recordIds:string[])=>request<{id:string;folio:string}>('/api/bajas',{
  method:'POST',body:JSON.stringify({recordIds}),
 }),
 resolve:(id:string,decision:{status:'BAJA'|'NO_PROCEDE';date:string;reference:string;notes:string})=>
  request<{ok:boolean}>('/api/bajas/'+encodeURIComponent(id)+'/resolucion',{
   method:'POST',body:JSON.stringify(decision),
  }),
 async download(proposal:DisposalProposal){
  const response=await fetch(API_BASE+'/api/bajas/'+encodeURIComponent(proposal.id)+'/listado.xlsx',{credentials:'include'});
  if(!response.ok){
   const data=await response.json().catch(()=>({}));
   throw new Error(data.error||'No se pudo descargar el listado.');
  }
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');
  link.href=url;
  link.download=proposal.folio+'.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
 },
};

export type PhysicalRoom = {
 archiveZone:string; room:string; shelves:Record<string,Record<string,number[]>>;
};
export type PhysicalAddress = {archiveZone:string;room:string;shelf:string;level:string;physicalSection:string};
export type PhysicalSelection = {archiveZone:string;room:string;shelf:number;level?:number;section?:number};
export type PhysicalOccupant = {
 id:string;number:string;title:string;code:string;folio:string;availability:string;level:number;section:number;
};
const physicalPath='/api/ubicaciones-fisicas';
export const physicalLayoutApi={
 list:async()=>(await request<{rooms:PhysicalRoom[]}>(physicalPath)).rooms,
 occupancy:async(source:PhysicalSelection)=>(await request<{records:PhysicalOccupant[]}>(physicalPath+'/ocupacion',
  {method:'POST',body:JSON.stringify(source)})).records,
 change:async(source:PhysicalSelection,action:'add'|'remove')=>(await request<{rooms:PhysicalRoom[]}>(physicalPath,
  {method:'PATCH',body:JSON.stringify({...source,action})})).rooms,
 move:async(source:PhysicalSelection,destination:PhysicalAddress,ids:string[])=>(await request<{records:PhysicalOccupant[]}>(physicalPath+'/reubicar',
  {method:'POST',body:JSON.stringify({source,destination,ids})})).records,
};

export type SystemSchema={tables:{name:string;kind:string}[];columns:{tableName:string;name:string;type:string;nullable:string;columnKey:string}[];relations:{child:string;columnName:string;parent:string;parentColumn:string}[];triggers:{name:string;tableName:string;timing:string;event:string}[];routines:{name:string;kind:string}[];indexes:{tableName:string;name:string;columnName:string;nonUnique:number}[];events:{name:string;status:string}[];constraints:{tableName:string;name:string;kind:string}[];updatedAt:string};
export const systemApi={schema:()=>request<SystemSchema>('/api/system/schema')};

export type GoogleAccount={userId:string;email:string;enabled:boolean|number;reason:string};
export const googleAccessApi={
 status:()=>request<{enabled:boolean}>('/api/auth/google/status'),
 startUrl:API_BASE+'/api/auth/google/start',
 accounts:()=>request<{accounts:GoogleAccount[];migrationRequired?:boolean}>('/api/auth/google/accounts'),
 save:(id:string,email:string,enabled:boolean,reason:string)=>request<{ok:boolean}>('/api/auth/google/accounts/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({email,enabled,reason})})
};

export type GuideFilters={type:SeriesInventoryType;sections:string[];series:string[];years:string[];editions:string[];areas:string[];users:string[];from:string;to:string;inventoryDate:string};
export type GuideRow={code:string;name:string;start:string;end:string;open:boolean;count:number;address:string};
export type GuidePage={header:{area:string;unit:string;responsible:string;position:string;fund:string;section:string;edition:string;address:string;author:string;inventoryDate:string};rows:GuideRow[];total:number;extremes:{start:string;end:string;open:boolean};sectionKey:string};
export type GuideResult={pages:GuidePage[];total:number;sections:number;series:number};
export const guideApi={
 editions:(type:SeriesInventoryType)=>request<{editions:string[]}>('/api/inventarios/guia/ediciones?type='+type),
 preview:(filters:GuideFilters)=>request<GuideResult>('/api/inventarios/guia/vista-previa',{method:'POST',body:JSON.stringify(filters)}),
 async download(filters:GuideFilters){
  const response=await fetch(API_BASE+'/api/inventarios/guia/descarga.xlsx',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(filters)});
  if(!response.ok){const error=await response.json().catch(()=>({}));throw new Error(error.error||'No se pudo descargar la guía');}
  const blob=await response.blob();if(!blob.size)throw new Error('Archivo vacío');
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='guia_archivo_documental_'+filters.type+'.xlsx';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
};

export type MaintenanceCount={count:number|null;error:string|null};
export type MaintenanceReport={
 at:string;days:number;
 tables:{name:string;engine:string;estimatedRows:number;dataBytes:number;indexBytes:number;freeBytes:number;canAnalyze:boolean}[];
 indexes:{tableName:string;name:string;unique:boolean;kind:string;visible:string;columns:{name:string|null;prefix:number|null;direction:string|null}[]}[];
 indexError:string|null;
 candidates:{table:string;columns:string[];reason:string;covered:boolean}[];
 duplicates:{table:string;first:string;second:string}[];
 aging:(MaintenanceCount&{id:string;label:string;policy:string})[];
 integrity:(MaintenanceCount&{label:string})[];
 performance:{digest:string;executions:number|string;totalSeconds:number|string;avgMs:number|string;examined:number|string;returned:number|string}[];
 performanceError:string|null;
 serverStatus:{Variable_name:string;Value:string}[];statusError:string|null;
};
export type MaintenanceResult={table:string;ok:boolean;audited:boolean;at:string;result:{type:string;message:string}[]};
export type MaintenanceConnection={ok:boolean;version:string;at:string;latencyMs:number};
export type MaintenanceProgram={id:string;name:string;intervalDays:number;ageDays:number;nextRun:string;enabled:boolean};
export type MaintenanceRun={id:string;name:string;scheduledAt:string;startedAt:string;finishedAt:string|null;status:string;summary:{at?:string;tables?:number;bytes?:number;indexes?:number|null;findings?:number;unavailable?:number;message?:string;aging?:{label:string;count:number|null}[];integrity?:{label:string;count:number|null}[]}|null};
export type MaintenanceSchedule={installed:boolean;programs:MaintenanceProgram[];runs:MaintenanceRun[]};
export const maintenanceApi={
 connection:()=>request<MaintenanceConnection>('/api/mantenimiento/conexion'),
 schedule:()=>request<MaintenanceSchedule>('/api/mantenimiento/programacion'),
 createProgram:(program:{name:string;interval:number;days:number;firstRun:string;enabled:boolean})=>request<{ok:boolean}>('/api/mantenimiento/programacion',{method:'POST',body:JSON.stringify(program)}),
 toggleProgram:(id:string,enabled:boolean)=>request<{ok:boolean}>('/api/mantenimiento/programacion/'+encodeURIComponent(id)+'/estado',{method:'PUT',body:JSON.stringify({enabled})}),
 diagnose:(days:number)=>request<MaintenanceReport>('/api/mantenimiento/diagnostico?days='+encodeURIComponent(String(days))),
 analyze:(table:string,confirmation:string,backupVerified:boolean)=>request<MaintenanceResult>('/api/mantenimiento/estadisticas',{method:'POST',body:JSON.stringify({table,confirmation,backupVerified})}),
};

export type BackupEntry={token:string;createdAt:string|null;bytes:number;origin:string|null;verifiedAt:string|null;sha256:string|null;error:string|null};
export type BackupJob={id:string;origin:string;startedAt:string;state:string;finishedAt?:string;message?:string;token?:string};
export type BackupStatus={ready:boolean;blockers:string[];freeBytes:number|null;policy:{enabled:boolean;hour:number;lastScheduledDate:string|null};job:BackupJob|null;backups:BackupEntry[];total:number;busy?:boolean};
export type MaintenanceHistory={installed:boolean;truncated:boolean;points:{at:string;program:string;status:string;bytes:number|null;findings:number|null;unavailable:number|null;slowQueries:number|null;threadsRunning:number|null}[]};
export const backupApi={
 status:()=>request<BackupStatus>('/api/mantenimiento/respaldos'),
 create:()=>request<BackupJob>('/api/mantenimiento/respaldos/crear',{method:'POST',body:JSON.stringify({confirmation:'GENERAR RESPALDO'})}),
 policy:(enabled:boolean,hour:number)=>request<{ok:boolean}>('/api/mantenimiento/respaldos/politica',{method:'PUT',body:JSON.stringify({enabled,hour,confirmation:'GUARDAR POLITICA'})}),
 verify:(token:string)=>request<{sha256:string;verifiedAt:string}>('/api/mantenimiento/respaldos/'+encodeURIComponent(token)+'/verificar',{method:'POST',body:'{}'}),
 downloadUrl:(token:string)=>API_BASE+'/api/mantenimiento/respaldos/'+encodeURIComponent(token)+'/descargar',
 history:(days:number)=>request<MaintenanceHistory>('/api/mantenimiento/programacion/historial?days='+days),
};
