import { roleNames } from './auth-policy.js';

// Las consultas que usan este filtro deben identificar el expediente con el alias e.
export function concentrationVisibility(user) {
 if (user.roles.includes(roleNames.ADMIN)) return { sql:'1=1', args:[] };
 return {
  sql:`(e.etapa<>'CONCENTRACION' OR NOT EXISTS (
   SELECT 1 FROM expedientes_acceso_bloqueado b WHERE b.expediente_id=e.id AND b.usuario_id=?
  ))`,
  args:[user.id],
 };
}

export function restrictLoanedConcentrationRecord(user,record) {
 if (user.roles.includes(roleNames.ADMIN) || record.stage!=='Archivo de concentración' || record.availability!=='Prestado')
  return record;
 const {id,title,recordNumber,stage,availability,areaId,areaName,areaActive,createdBy,createdByName,
  cadidoSectionId,cadidoSectionName,cadidoSeriesId,cadidoSeriesName,cadidoCode,cadidoYear,
  recordYear,inventoryDate,openDate,receptionDate,transferDate,transferAcceptedDate}=record;
 return {id,title,recordNumber,stage,availability,areaId,areaName,areaActive,createdBy,createdByName,
  cadidoSectionId,cadidoSectionName,cadidoSeriesId,cadidoSeriesName,cadidoCode,cadidoYear,
  recordYear,inventoryDate,openDate,receptionDate,transferDate,transferAcceptedDate,documentaryValues:[],detailLocked:true};
}

export function concentrationScope(user) {
 if (!user || user.mustChangePassword) return null;
 if (user.roles?.includes(roleNames.ADMIN) || user.roles?.includes(roleNames.PRESTAMOS)) return 'GLOBAL';
 if (user.roles?.includes(roleNames.JEFE_AREA)) return 'AREA';
 if (user.roles?.includes(roleNames.PERSONAL)) return 'PROPIO';
 return null;
}
export function canEditConcentrationLocation(user) {
 return Boolean(user && !user.mustChangePassword &&
  user.areaActive !== false && user.roles?.includes(roleNames.ADMIN));
}
export function canReadConcentrationRecord(user,record) {
 const scope=concentrationScope(user);
 if (!scope || !record || record.etapa!=='CONCENTRACION') return false;
 if (scope==='GLOBAL') return true;
 return scope==='AREA' ? record.areaCode===user.areaId : Number(record.creado_por)===Number(user.id);
}
export function parseLocation(data) {
 if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error('Ubicación inválida');
 const required=(key,max)=>{
  if (typeof data[key]!=='string') throw new Error('Falta '+key);
  const value=data[key].trim();
  if (!value || value.length>max) throw new Error('Valor inválido: '+key);
  return value;
 };
 const optional=(key,max)=>{
  if (data[key]===undefined || data[key]===null) return null;
  if (typeof data[key]!=='string' || data[key].trim().length>max) throw new Error('Valor inválido: '+key);
  return data[key].trim()||null;
 };
 const index=(key,max)=>{
  if (typeof data[key]!=='string' && typeof data[key]!=='number')throw new Error('Falta '+key);
  const n=Number(data[key]);
  if (!Number.isSafeInteger(n) || n<1 || n>max) throw new Error('Fuera de rango: '+key);
  return n;
 };
 return {
  archiveZone:required('archiveZone',160),
  room:required('room',150),
  shelf:index('shelf',255),
  level:index('level',255),
  physicalSection:index('physicalSection',255),
  position:optional('position',45),
  locationBox:optional('locationBox',60),
  locationNotes:optional('locationNotes',50000)
 };
}
