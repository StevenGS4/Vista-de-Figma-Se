const zone = 'America/Mazatlan';
const civil = new Intl.DateTimeFormat('sv-SE', {
 timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
});
const wallClock = new Intl.DateTimeFormat('sv-SE', {
 timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
 hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23',
});

export const todayInTepic = (now=new Date()) => civil.format(now);

export function utcTimestamp(value){
 if(value instanceof Date)return Number.isNaN(value.getTime())?null:value.toISOString();
 if(!value)return null;
 const raw=String(value);
 const date=new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
  ? raw.replace(' ','T')+'Z':raw);
 return Number.isNaN(date.getTime())?null:date.toISOString();
}

export function dateInTepic(value){
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const iso=utcTimestamp(value);
 return iso?civil.format(new Date(iso)):'';
}

export function sqlTimeInTepic(value){
 const iso=utcTimestamp(value);
 return iso?wallClock.format(new Date(iso)):'';
}
