import { roleNames } from './auth-policy.js';
export const canManageLoans = u => Boolean(u && !u.mustChangePassword && u.roles?.some(
 r=>r===roleNames.ADMIN||r===roleNames.PRESTAMOS));
export function parseLoanSelection(payload){
 if (!payload || typeof payload!=='object') throw new Error('Datos requeridos');
 if (payload.mode !== 'INDIVIDUAL') throw new Error('Selecciona expedientes individuales');
 if (!Array.isArray(payload.recordIds)||!payload.recordIds.length||payload.recordIds.length>20000)
  throw new Error('Selecciona uno o más expedientes');
 const ids=payload.recordIds.map(s=>typeof s==='string'&&/^REG-[1-9]\d*$/.test(s)?Number(s.slice(4)):NaN);
 if(ids.some(n=>!Number.isSafeInteger(n))||new Set(ids).size!==ids.length)
  throw new Error('Expedientes duplicados o inválidos');
 return {mode:payload.mode,ids};
}
export function validDate(s){
 return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
 !Number.isNaN(Date.parse(s+'T00:00:00Z')) &&
 new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
}
export function parseReturnItems(records){
 if(!Array.isArray(records)||!records.length||records.length>20000)throw new Error('Selecciona expedientes devueltos');
 const ids=records.map(s=>typeof s==='string'&&/^REG-[1-9]\d*$/.test(s)?Number(s.slice(4)):NaN);
 if(ids.some(n=>!Number.isSafeInteger(n))||new Set(ids).size!==ids.length)
  throw new Error('Expedientes devueltos duplicados o inválidos');
 return ids;
}

const incidentLabel = '\nIncidencia de devolución: ';
export function parseReturnIncidents(ids, conditions, raw) {
 const issues=raw??{};
 if(typeof issues!=='object'||Array.isArray(issues))throw new Error('Incidencias inválidas');
 const expected=new Set(ids.map(id=>'REG-'+id).filter(id=>conditions[id]==='ISSUE'));
 if(Object.keys(issues).some(id=>!expected.has(id)))throw new Error('Solo describe incidencias de los expedientes marcados con incidencias');
 return new Map([...expected].map(id=>{
  const detail=typeof issues[id]==='string'?issues[id].trim():'';
  if(!detail||detail.length>1000)throw new Error('Describe cada incidencia en un máximo de 1,000 caracteres.');
  return [id,detail];
 }));
}
export function returnObservation(prefix,notes,incident) {
 const suffix=incident?incidentLabel+incident:'';
 return (prefix+(notes?' | '+notes.replaceAll(incidentLabel,' | Incidencia de devolución: '):'')).slice(0,2000-suffix.length)+suffix;
}
export function readReturnIncident(observation) {
 if(typeof observation!=='string'||!observation.startsWith('Estado al recibir: Con incidencias.'))return null;
 const start=observation.indexOf(incidentLabel);
 return start<0?null:observation.slice(start+incidentLabel.length)||null;
}
