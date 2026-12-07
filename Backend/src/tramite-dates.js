export const minimumTramiteDate = '1000-01-01';

// MySQL DATE supports years from 1000. Compare the round trip to reject
// impossible calendar dates (Date.parse alone can normalize February 30).
export function isTramiteCivilDate(value) {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<minimumTramiteDate)return false;
 const stamp=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===value;
}

export function tramiteDateErrors(open,close,today) {
 const errors={};
 if(open==null||open==='')errors.openDate='Captura la apertura.';
 else if(!isTramiteCivilDate(open))errors.openDate='Captura una fecha de apertura válida.';
 else if(open>today)errors.openDate='La apertura no puede ser posterior a hoy.';
 if(close!=null&&close!==''){
  if(!isTramiteCivilDate(close))errors.closeDate='Captura una fecha de cierre válida.';
  else if(close>today)errors.closeDate='El cierre no puede ser posterior a hoy.';
  else if(isTramiteCivilDate(open)&&close<open)errors.closeDate='El cierre es anterior a la apertura.';
 }
 return errors;
}
