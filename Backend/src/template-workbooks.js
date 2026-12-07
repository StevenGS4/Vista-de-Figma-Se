import ExcelJS from 'exceljs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { access } from 'node:fs/promises';
import { safeCell } from './export-policy.js';

const TEMPLATES = Object.freeze({
  tramite: 'inventario_tramite.xlsx',
  concentracion: 'inventario_concentracion.xlsx',
  transferencia: 'inventario_transferencia_primaria.xlsx',
});
const TEMPLATE_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), '../plantillas');
const MAX_ROWS = 15000;
const normalize = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g,' ').trim().toUpperCase();
const visible = value => {
  if(value == null) return '';
  if(typeof value === 'object') {
    if(value.richText) return value.richText.map(x=>x.text||'').join('');
    if(value.text) return String(value.text);
    if(value.result != null) return String(value.result);
    return '';
  }
  return String(value);
};
const date = value => {
  const s=String(value||'').slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(8)+'/'+s.slice(5,7)+'/'+s.slice(0,4) : '';
};
const fillCell=(sheet,address,value)=>{
  const cell=sheet.getCell(address);
  // Nunca sustituir los textos fijos de la plantilla o sus fórmulas.
  if(cell.type === ExcelJS.ValueType.Formula) throw new Error('La plantilla contiene una fórmula en '+address);
  cell.value=safeCell(value == null ? '' : value);
};
const eachCell=(sheet,maxRow,visitor)=>{
  for(let r=1;r<=maxRow;r++) {
    const row=sheet.getRow(r);
    row.eachCell({includeEmpty:false},(cell,col)=>{
      if(cell.isMerged && cell.master !== cell) return;
      const text=normalize(visible(cell.value));
      if(text)visitor(cell,r,col,text);
    });
  }
};
const findCell=(sheet,maxRow,matcher)=>{
  let result;
  eachCell(sheet,maxRow,(cell,row,col,text)=>{
    if(!result && matcher(text,cell,row,col))result={cell,row,col,text};
  });
  return result;
};
const col=(sheet,from,to,matcher,fallback)=>{
  for(let row=from;row<=to;row++) {
    const found=findCellInRow(sheet,row,matcher);
    if(found)return found.col;
  }
  return fallback;
};
function findCellInRow(sheet,row,matcher){
  let out;
  sheet.getRow(row).eachCell({includeEmpty:false},(cell,c)=>{
    if(out || cell.isMerged && cell.master !== cell)return;
    if(matcher(normalize(visible(cell.value))))out={cell,col:c};
  });
  return out;
}
function locate(sheet){
  const limit=Math.min(sheet.rowCount,120);
  const marker=findCell(sheet,limit,text=>text.includes('CONSECUTIVO') && !text.includes('PRESENTE'));
  const summary=findCell(sheet,Math.min(sheet.rowCount,650),text=>text.includes('EL PRESENTE INVENTARIO CONSTA'));
  if(!marker || !summary)throw new Error('La plantilla no contiene encabezados de consecutivo y cierre reconocibles');
  const headerStart=marker.row;
  // El encabezado contiene una fila de agrupadores y otra de subencabezados.
  let headerEnd=headerStart;
  for(let r=headerStart;r<=Math.min(headerStart+3,summary.row-1);r++){
    const values=[];
    sheet.getRow(r).eachCell({includeEmpty:false},cell=>values.push(normalize(visible(cell.value))));
    if(values.some(v=>['INICIO','CIERRE','FISICO','ELECTRONICO','A.T.','A.C.'].includes(v)))headerEnd=Math.max(headerEnd,r);
  }
  const start=headerEnd+1;
  if(start>=summary.row)throw new Error('La plantilla no tiene espacio para expedientes');
  const fallback={seq:2,box:3,number:4,classification:5,title:7,opened:8,closed:9,files:10,folios:11,
    physical:12,electronic:13,admin:14,legal:15,fiscal:16,accounting:17,at:18,ac:19,total:20,address:21,notes:22};
  const top=(test,key)=>col(sheet,headerStart,headerEnd,test,fallback[key]);
  const fields={
    seq:top(x=>x.includes('CONSECUTIVO'),'seq'),
    box:top(x=>x.includes('CAJA')&&!x.includes('EXPEDIENTE'),'box'),
    number:top(x=>x.includes('NO. DE EXPEDIENTE')||x.includes('N° DE EXPEDIENTE')||x.includes('NÚMERO DE EXPEDIENTE'),'number'),
    classification:top(x=>x.includes('CLASIFICACION ARCHIVISTICA'),'classification'),
    title:top(x=>x.includes('TITULO Y DESCRIPCION')||x.includes('ASUNTO QUE TRATA'),'title'),
    files:top(x=>x.includes('LEGAJOS'),'files'),
    folios:top(x=>x.includes('FOLIOS'),'folios'),
    address:top(x=>x.includes('UBICACION TOPOGRAFICA'),'address'),
    notes:top(x=>x.includes('OBSERVACIONES'),'notes'),
  };
  // Estos campos ocupan subcolumnas dentro de los grupos originales.
  const extremes=top(x=>x.includes('FECHAS EXTREMAS'),'opened');
  const support=top(x=>x.includes('SOPORTE DOCUMENTAL'),'physical');
  const values=top(x=>x.includes('VALOR DOCUMENTAL'),'admin');
  const validity=top(x=>x.includes('VIGENCIA DOCUMENTAL'),'at');
  Object.assign(fields,{
    opened:extremes,closed:extremes+1,
    physical:support,electronic:support+1,
    admin:values,legal:values+1,fiscal:values+2,accounting:values+3,
    at:validity,ac:validity+1,total:validity+2,
  });
  if(new Set(Object.values(fields)).size!==Object.keys(fields).length)
    throw new Error('La plantilla tiene columnas solapadas: revisar su distribución antes de exportar');
  return {start,summaryRow:summary.row,fields};
}
function copyStyle(source,target){
  target.style=structuredClone(source.style);
  if(source.numFmt)target.numFmt=source.numFmt;
}
function expandDetail(sheet,{start,summaryRow,fields},recordCount){
  const available=summaryRow-start;
  if(available<1)throw new Error('La plantilla no tiene renglones de detalle');
  const extra=Math.max(0,recordCount-available);
  if(!extra)return;
  // Las fusiones del cierre y las firmas deben acompañar a las filas desplazadas.
  const merges=Object.values(sheet._merges||{}).map(range=>({
    top:range.top,bottom:range.bottom,left:range.left,right:range.right,
  })).filter(x=>Number.isInteger(x.top));
  const moving=merges.filter(m=>m.top>=summaryRow);
  if(merges.some(m=>m.top<summaryRow && m.bottom>=summaryRow))
    throw new Error('El rango combinado de la plantilla cruza el inicio del cierre');
  moving.forEach(m=>sheet.unMergeCells(m.top,m.left,m.bottom,m.right));
  const base=sheet.getRow(start);
  const styles=new Map();
  for(const c of Object.values(fields)) styles.set(c,structuredClone(base.getCell(c).style));
  sheet.insertRows(summaryRow,Array.from({length:extra},()=>[]),'i+');
  // Réplica de bordes/alineaciones del primer renglón original.
  for(let r=summaryRow;r<summaryRow+extra;r++){
    const row=sheet.getRow(r);
    row.height=base.height||26;
    for(const [c,style] of styles)row.getCell(c).style=structuredClone(style);
  }
  moving.forEach(m=>sheet.mergeCells(m.top+extra,m.left,m.bottom+extra,m.right));
  const lineMerges=merges.filter(m=>m.top===start && m.bottom===start);
  for(let r=summaryRow;r<summaryRow+extra;r++)
    for(const m of lineMerges)sheet.mergeCells(r,m.left,r,m.right);
}
const findLabel=(sheet,limit,pattern)=>findCell(sheet,limit,t=>pattern.test(t));
function fillHeader(sheet,first,location,kind){
  if(!first)return;
  const {start}=location;
  // Coordinadas establecidas por el instructivo del modelo institucional.
  // Solo rellenar espacios: conservar rotulación, fórmulas y logos.
  const catalogLabel=(code,name)=>[...new Set([code,name].filter(Boolean))].join(' — ');
  const items=[
    [/NOMBRE DE LA UNIDAD ADMINISTRATIVA/,first.administrativeUnit,'E6'],
    [/NOMBRE DEL AREA GENERADORA/,first.areaName||first.areaId,'E9'],
    [/NOMBRE Y CARGO DEL RESPONSABLE/, [first.responsible,first.responsiblePosition].filter(Boolean).join(' · '),'E12'],
    [/^FONDO/,first.fund,'E14'],
    [/^SECCION/,kind==='tramite'?catalogLabel(first.cadidoSectionId,first.cadidoSectionName):first.cadidoSectionName||first.cadidoSectionId,'E16'],
    [/^SERIE/,kind==='tramite'?catalogLabel(first.cadidoCode,first.cadidoSeriesName):first.cadidoSeriesName||first.cadidoCode,'E18'],
    [/FECHA DE ELABORACION/,date(first.inventoryDate),'V9'],
  ];
  for(const [pattern,val,fallback] of items){
    const anchor=findLabel(sheet,start-1,pattern);
    if(!anchor)continue;
    // El original coloca los valores debajo de la etiqueta, sobre líneas impresas.
    // Si el destino conocido contiene texto fijo, no sustituirlo.
    const target=sheet.getCell(fallback);
    if(target.row>=start)continue;
    const existing=normalize(visible(target.value));
    if(target.type===ExcelJS.ValueType.Formula || (existing && !/^\(\d+\)$/.test(existing)))continue;
    fillCell(sheet,fallback,val);
  }
}
function fillRecords(sheet,records,location,kind){
  const {start,fields}=location;
  expandDetail(sheet,location,records.length);
  for(let i=0;i<records.length;i++){
    const rec=records[i],r=start+i;
    const support=normalize(rec.supportType);
    const values=new Set((rec.documentaryValues||[]).map(normalize));
    const classification=String(rec.archiveClassificationCode||'').trim();
    const combinedValue=values.has('FISCAL_CONTABLE')||values.has('FISCAL/CONTABLE');
    const data={
      seq:kind==='tramite'?i+1:rec.consecutive,box:rec.boxNumber,
      number:rec.recordNumber,
      classification:rec.archiveClassificationCode||(kind==='tramite'?'Pendiente':rec.cadidoCode),
      title:[rec.title,rec.description].filter(Boolean).join(' — '),
      opened:date(rec.openDate),closed:date(rec.closeDate)||(kind==='tramite'?'---':''),files:rec.filesCount,folios:rec.foliosCount,
      physical:['FISICO','MIXTO'].includes(support)?'X':'',
      electronic:['ELECTRONICO','MIXTO'].includes(support)?'X':'',
      admin:values.has('ADMINISTRATIVO')?'X':'',legal:values.has('LEGAL')?'X':'',
      fiscal:values.has('FISCAL')?'X':kind==='tramite'&&combinedValue?'F/C':'',accounting:values.has('CONTABLE')?'X':'',
      at:rec.currentValidity,ac:rec.concentrationValidity,total:rec.totalValidity,
      address:rec.archiveAddress||'',
      notes:[rec.observations,kind!=='tramite'&&combinedValue?'Valor documental: Fiscal/Contable':''].filter(Boolean).join('\n'),
    };
    for(const [key,val] of Object.entries(data)){
      const cell=sheet.getRow(r).getCell(fields[key]);
      if(cell.type===ExcelJS.ValueType.Formula)
        throw new Error('No se puede sobreescribir fórmula de la plantilla en '+cell.address);
      cell.value=kind==='tramite' && key==='closed' && val==='---' ? '---' : safeCell(val==null?'':val);
      if(kind==='tramite'&&key==='fiscal'&&combinedValue)cell.note='F/C: Fiscal/Contable, casilla conjunta en el CADIDO.';
      cell.alignment={...cell.alignment,wrapText:true,vertical:'middle'};
    }
  }
}
function fillSummary(sheet,records,location,kind){
  const extra=Math.max(0,records.length-(location.summaryRow-location.start));
  const summary=sheet.getRow(location.summaryRow+extra);
  const root=summary.getCell(2);
  // Respeta la leyenda y su estilo en la plantilla: cambia únicamente los
  // números que el instructivo marca como campos de cálculo.
  const original=visible(root.value);
  if(!normalize(original).includes('EL PRESENTE INVENTARIO CONSTA'))return;
  const years=records.flatMap(r=>[r.openDate,r.closeDate])
    .map(d=>Number(String(d||'').slice(0,4))).filter(y=>y>=1900&&y<=2200);
  const boxes=new Set(records.map(r=>String(r.boxNumber||'').trim()).filter(Boolean));
  const electronic=records.filter(r=>['ELECTRONICO','MIXTO'].includes(normalize(r.supportType))).length;
  const replacements=new Map([
    ['22',kind==='tramite'?'(véase numeración al pie)':String(Math.max(1,Math.ceil(records.length/11)))],['23',String(records.length)],
    ['24',years.length?String(Math.min(...years)):'SIN DATO'],
    ['25',years.length?String(Math.max(...years)):'SIN DATO'],
    ['26',String(boxes.size)],['29',String(electronic)],
  ]);
  if(kind==='transferencia'){
    replacements.set('27',boxes.size ? String(boxes.size*20) : '0');
    replacements.set('28',boxes.size ? String(Number((boxes.size*0.40).toFixed(2))) : '0');
    replacements.set('29',electronic ? 'Volumen digital no registrado' : '0');
    replacements.set('30',electronic ? 'Medio de almacenamiento no registrado' : 'No aplica');
  }
  if(kind==='tramite'){
    const closed=records.filter(r=>r.closeDate).length;
    replacements.set('23',closed===records.length?String(closed):closed+' cerrados y '+(records.length-closed)+' abiertos');
    replacements.set('27',String(boxes.size*20));
    replacements.set('28',String(boxes.size*0.40));
    replacements.set('30',electronic?'Pendiente de indicar medio y tamaño':'No aplica');
  }
  const substitute=text=>String(text||'').replace(/\\?\(\s*(22|23|24|25|26|27|28|29|30)\s*\)/g,
    (full,n)=>replacements.get(n)||full);
  if(root.value && typeof root.value==='object' && Array.isArray(root.value.richText)){
    // Mantener los tramos rojos, sus fuentes y colores del pie institucional.
    const parts=root.value.richText;
    root.value={richText:parts.map((part,index)=>{
      const token=String(part.text||'').trim();
      const splitMarker=/\(\s*$/.test(parts[index-1]?.text||'') && /^\s*\)/.test(parts[index+1]?.text||'');
      return {...part,text:splitMarker && replacements.has(token)?replacements.get(token):substitute(part.text)};
    })};
  } else root.value=substitute(original);
}
function cloneSheet(book,source,name) {
  const copy=book.addWorksheet(name.slice(0,31));
  const model=structuredClone(source.model);
  model.name=copy.name;
  model.id=copy.id;
  model.mergeCells=model.merges;
  copy.model=model;
  for(const pic of source.getImages()){
    // Las imágenes de logotipos están registradas en la colección media del libro.
    if(!copy.getImages().some(i=>i.imageId===pic.imageId))
      copy.addImage(pic.imageId,structuredClone(pic.range));
  }
  return copy;
}
function sheetName(kind,index,total){
  if(total !== 1)return ('INV '+String(index+1).padStart(3,'0'));
  return kind==='transferencia'?'INVENTARIO A.TP.':
    kind==='concentracion'?'INVENTARIO A.C.':'INVENTARIO A.T.';
}
function fillPrimaryPages(book,source,records,transfer,kind='transferencia'){
  const tramite=kind==='tramite';
  const groups=new Map();
  for(const record of records){
    const key=[record.cadidoYear,record.cadidoSectionId,record.cadidoCode,record.areaId, ...(tramite?[record.responsible,record.inventoryCreatorName]:[])].join('|');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(record);
  }
  const pages=[];
  for(const group of groups.values()){
    group.sort((a,b)=>String(a.archiveClassificationCode||'').localeCompare(String(b.archiveClassificationCode||''),'es',{numeric:true}));
    const total=Math.ceil(group.length/11);
    for(let i=0;i<total;i++)pages.push({group,rows:group.slice(i*11,(i+1)*11).map((r,j)=>({...r,consecutive:i*11+j+1})),page:i+1,total});
  }
  if(!pages.length)throw new Error('No hay expedientes para exportar');
  const sheets=[source,...pages.slice(1).map((_,i)=>cloneSheet(book,source,'TP '+(i+2)))];
  const pictures=source.getImages().map(pic=>({imageId:pic.imageId,tl:{col:pic.range.tl.col,row:pic.range.tl.row},br:pic.range.br&&{col:pic.range.br.col,row:pic.range.br.row},ext:pic.range.ext}));
  for(let i=0;i<pages.length;i++){
    const sheet=sheets[i],{group,rows,page,total}=pages[i],first=group[0],layout=locate(sheet);
    sheet.name=(String(i+1)+' '+(first.cadidoCode||'Serie')+' H'+page).replace(/[\\/?*\[\]:]/g,'-').slice(0,31);
    fillHeader(sheet,first,layout,'tramite');
    if(tramite){fillCell(sheet,'V9',date(transfer.inventoryDate||first.inventoryDate));}
    fillCell(sheet,'U5','HOJA '+page+' DE '+total);
    for(const address of ['E6','E9','E12','E14','E16','E18','V9']){
      const cell=sheet.getCell(address);
      cell.alignment={...cell.alignment,wrapText:true,vertical:'middle'};
      const merge=Object.values(sheet._merges||{}).find(m=>m.top===cell.row&&m.left===cell.col);
      for(let c=cell.col;c<=(merge?.right||cell.col);c++){
        const target=sheet.getRow(cell.row).getCell(c);
        target.border={...target.border,bottom:{style:'thin',color:{argb:'FF555555'}}};
      }
    }
    for(let c=2;c<=23;c++){
      const cell=sheet.getRow(layout.start-3).getCell(c);
      if(/^\(\s*\d+\s*\)$/.test(visible(cell.value)))cell.value=null;
    }
    fillRecords(sheet,rows,layout,kind);
    if(tramite)rows.forEach((record,index)=>fillCell(sheet,sheet.getRow(layout.start+index).getCell(layout.fields.seq).address,record.consecutive));
    // Ajustes exclusivos de la transferencia primaria: conservar la plantilla y sus fusiones.
    const {fields}=layout;
    for(const key of ['opened','closed']){
      const column=sheet.getColumn(fields[key]);
      column.width=Math.max(column.width||0,13);
    }
    const classification=sheet.getColumn(fields.classification);
    classification.width=Math.max(classification.width||0,29);
    for(let row=layout.start;row<layout.summaryRow;row++){
      for(const [key,column] of Object.entries(fields)){
        const cell=sheet.getRow(row).getCell(column);
        const singleLine=['opened','closed','classification'].includes(key);
        cell.alignment={...cell.alignment,horizontal:'center',vertical:'middle',
          wrapText:!singleLine,shrinkToFit:singleLine};
      }
    }
    const years=group.flatMap(r=>[r.openDate,r.closeDate]).map(d=>Number(String(d||'').slice(0,4))).filter(y=>y>=1900&&y<=2200);
    const boxes=new Set(group.map(r=>String(r.boxNumber||'').trim()).filter(Boolean)).size;
    fillCell(sheet,'B'+layout.summaryRow,'EL PRESENTE INVENTARIO CONSTA DE '+total+' FOJAS Y AMPARA LA CANTIDAD DE '+group.length+' EXPEDIENTES, DE LOS AÑOS DE '+(years.length?Math.min(...years):'SIN DATO')+' A '+(years.length?Math.max(...years):'SIN DATO')+', CONTENIDOS EN '+boxes+' CAJAS, CON UN PESO APROXIMADO DE '+(boxes*20)+' KILOGRAMOS, CORRESPONDIENTES A '+Number((boxes*.4).toFixed(2))+' METROS LINEALES.');
    const summary=sheet.getCell('B'+layout.summaryRow);summary.alignment={...summary.alignment,wrapText:true,vertical:'middle'};
    const signers=tramite?[
      ['B',first.inventoryCreatorName,'Personal del área generadora'],
      ['G',null,'Responsable del Archivo de Trámite'],
      ['J',first.responsible,first.responsiblePosition||'Responsable del área generadora'],
      ['U',null,'Titular de la unidad administrativa o dirección de área'],
    ]:[
      ['B',first.inventoryCreatorName||transfer.requester,'Personal del área generadora'],
      ['G',transfer.manager||first.responsible,first.responsiblePosition||'Encargado de área'],
      ['J',transfer.areaApprover,first.responsiblePosition||'Responsable del área generadora'],
      ['U',transfer.reviewer,'Administrador / Coordinador · dictamen del sistema'],
    ];
    for(const [column,name,position] of signers){
      fillCell(sheet,column+'41','');
      fillCell(sheet,column+'47',[name||'Pendiente de consignar',position,'Nombre, cargo y firma'].join('\n'));
      const cell=sheet.getCell(column+'47');cell.alignment={...cell.alignment,horizontal:'center',vertical:'middle',wrapText:true};cell.font={...cell.font,size:9};
    }
    // Conservar el logotipo original con dimensiones absolutas y relación de aspecto.
    sheet._media=(sheet._media||[]).filter(m=>m.type!=='image');
    for(const pic of pictures){
      const media=book.getImage(pic.imageId);
      const buffer=media?.buffer;
      let ratio=0;
      if(buffer&&buffer.length>=24&&buffer.subarray(1,4).toString()==='PNG')ratio=buffer.readUInt32BE(16)/buffer.readUInt32BE(20);
      const width=pic.ext?.width||Math.max(1,((pic.br?.col||pic.tl.col+4)-pic.tl.col)*64);
      const height=pic.ext?.height||Math.max(1,((pic.br?.row||pic.tl.row+3)-pic.tl.row)*20);
      const w=ratio?Math.min(width,height*ratio):width;
      sheet.addImage(pic.imageId,{tl:pic.tl,ext:{width:w,height:ratio?w/ratio:height},editAs:'absolute'});
    }
    sheet.pageSetup={...sheet.pageSetup,printArea:'B2:W50',printTitlesRow:undefined,fitToPage:true,fitToWidth:1,fitToHeight:1};
  }
  for(const sheet of [...book.worksheets])if(!sheets.includes(sheet))book.removeWorksheet(sheet.id);
  return book;
}

export async function makeOfficialTemplateWorkbook(records,kind,transfer,seriesHeader){
  const templateName=kind==='concentracion' && seriesHeader?.includePhysicalLocation ? 'inventario_concentracion_Ubicacion.xlsx' : TEMPLATES[kind];
  if(!templateName)throw new Error('Tipo de plantilla no soportado: '+kind);
  if(records.length>MAX_ROWS)throw new Error('El inventario supera el límite de exportación');
  const templatePath=resolve(TEMPLATE_DIRECTORY,templateName);
  try { await access(templatePath); }
  catch { throw new Error('Falta la plantilla institucional '+templateName+' en Backend/plantillas'); }
  const book=new ExcelJS.Workbook();
  await book.xlsx.readFile(templatePath);
  const source=book.worksheets.find(s=>/^INVENTARIO/i.test(s.name))||book.worksheets[0];
  if(!source)throw new Error('La plantilla no tiene hojas');
  if(kind==='concentracion' && seriesHeader){
    const groups=new Map();
    for(const rec of records){
      const key=JSON.stringify([rec.areaId,rec.cadidoYear,rec.cadidoSectionId,rec.cadidoCode,rec.responsible,rec.inventoryCreatorName]);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(rec);
    }
    const pages=[];
    for(const group of groups.values()){
      const total=Math.ceil(group.length/12);
      for(let i=0;i<total;i++)pages.push({group,rows:group.slice(i*12,(i+1)*12),page:i+1,total,offset:i*12});
    }
    if(!pages.length)throw new Error('No hay expedientes para exportar');
    const sheets=[source,...pages.slice(1).map((_,i)=>cloneSheet(book,source,'AC '+(i+2)))];
    const mark=v=>['S','SI','X','1','TRUE'].includes(normalize(v))?'S':'';
    for(let i=0;i<pages.length;i++){
      const sheet=sheets[i],{group,rows,page,total,offset}=pages[i],first=group[0];
      const fields={seq:2,box:3,number:4,classification:5,title:7,opened:8,closed:9,files:10,folios:11,physical:12,electronic:13,admin:14,legal:15,fiscal:16,accounting:17,at:18,ac:19,total:20,address:21,notes:30};
      const layout={start:23,summaryRow:35,fields};
      sheet.name='AC '+(i+1);
      fillHeader(sheet,first,layout,'tramite');
      fillCell(sheet,'V9',date(seriesHeader.inventoryDate||first.inventoryDate));
      fillCell(sheet,'U5','HOJA '+page+' DE '+total);
      for(let c=2;c<=31;c++){const cell=sheet.getRow(20).getCell(c);if(/^\(\d+\)$/.test(visible(cell.value)))cell.value=null;}
      fillRecords(sheet,rows.map((r,j)=>({...r,consecutive:offset+j+1,boxNumber:r.locationBox||r.boxNumber})),layout,'concentracion');
      rows.forEach((r,j)=>{
        const d=r.concentrationData||{},row=23+j;
        const values=new Set((r.documentaryValues||[]).map(normalize));
        if(values.has('FISCAL_CONTABLE')||values.has('FISCAL/CONTABLE')){fillCell(sheet,'P'+row,'X');fillCell(sheet,'Q'+row,'X');}
        for(const [col,val] of Object.entries({V:d.access==='P'?'X':'',W:d.access==='C'?'X':'',X:d.access==='R'?'X':'',Y:['ORIGINAL','AMBAS'].includes(d.tradition)?'X':'',Z:['COPIA','AMBAS'].includes(d.tradition)?'X':'',AA:mark(d.m),AB:mark(d.n),AC:mark(d.p)}))fillCell(sheet,col+row,val);
        if(seriesHeader.includePhysicalLocation)fillCell(sheet,'AE'+row,[r.archiveZone,r.room,r.shelf&&'Estante '+r.shelf,r.level&&'Nivel '+r.level,r.physicalSection,r.position,r.locationBox,r.locationNotes].filter(Boolean).join(' · '));
      });
      // Centrar únicamente el detalle de las dos plantillas de concentración.
      const lastColumn=seriesHeader.includePhysicalLocation?31:30;
      for(let row=layout.start;row<layout.summaryRow;row++){
        for(let column=2;column<=lastColumn;column++){
          const cell=sheet.getRow(row).getCell(column);
          if(cell.isMerged && cell.master!==cell)continue;
          cell.alignment={...cell.alignment,horizontal:'center',vertical:'middle',wrapText:true,shrinkToFit:false};
        }
      }
      const years=group.flatMap(r=>[r.openDate,r.closeDate]).map(d=>Number(String(d||'').slice(0,4))).filter(y=>y>=1900&&y<=2200);
      const boxes=new Set(group.map(r=>String(r.locationBox||r.boxNumber||'').trim()).filter(Boolean)).size;
      fillCell(sheet,'B35','EL PRESENTE INVENTARIO CONSTA DE '+total+' FOJAS Y AMPARA LA CANTIDAD DE '+group.length+' EXPEDIENTES, DE LOS AÑOS DE '+(years.length?Math.min(...years):'SIN DATO')+' A '+(years.length?Math.max(...years):'SIN DATO')+', CONTENIDOS EN '+boxes+' CAJAS, CON UN PESO APROXIMADO DE '+boxes*20+' KILOGRAMOS, CORRESPONDIENTES A '+Number((boxes*.4).toFixed(2))+' METROS LINEALES.');
      for(const [col,name] of [['B',first.inventoryCreatorName],['G',null],['J',first.responsible],['U',null]])fillCell(sheet,col+'41',name||'');
      sheet.pageSetup={...sheet.pageSetup,printArea:'B2:'+(seriesHeader.includePhysicalLocation?'AE':'AD')+'50',fitToPage:true,fitToWidth:1,fitToHeight:1};
    }
    for(const sheet of [...book.worksheets])if(!sheets.includes(sheet))book.removeWorksheet(sheet.id);
    return book;
  }
  if(kind==='tramite' && records.length)return fillPrimaryPages(book,source,records,seriesHeader||{},'tramite');
  if(kind==='transferencia' && transfer?.perSeries)return fillPrimaryPages(book,source,records,transfer);
  const locations=locate(source);
  // Transferencia primaria es UNA relación consolidada, no una hoja por inventario.
  // Ordenar por el año del código archivístico (CADIDO) y luego por su nomenclatura,
  // sin perder el vínculo individual de cada expediente con su inventario.
  if(kind==='transferencia' && !transfer?.perSeries){
    const yearOf=r=>{
      const code=String(r.archiveClassificationCode||r.cadidoCode||'');
      const matched=code.match(/(?:^|[.\-_])((?:19|20|21)\d{2})$/);
      const fallback=Number(r.cadidoYear);
      return matched?Number(matched[1]):Number.isInteger(fallback)&&fallback>=1900&&fallback<=2199?fallback:9999;
    };
    const sorted=[...records].sort((a,b)=>
      yearOf(a)-yearOf(b) ||
      String(a.archiveClassificationCode||a.cadidoCode||'').localeCompare(
        String(b.archiveClassificationCode||b.cadidoCode||''),'es',{numeric:true}) ||
      String(a.inventoryId||'').localeCompare(String(b.inventoryId||''),'es',{numeric:true}) ||
      String(a.recordNumber||'').localeCompare(String(b.recordNumber||''),'es',{numeric:true})
    );
    const uniqueValue=(field,label)=>{
      const values=[...new Set(sorted.map(r=>String(r[field]||'').trim()).filter(Boolean))];
      return values.length>1?label:(values[0]||'');
    };
    const first=sorted[0]&&{
      ...sorted[0],
      areaName:uniqueValue('areaName','VARIAS ÁREAS GENERADORAS'),
      responsible:uniqueValue('responsible','VARIOS RESPONSABLES'),
      fund:uniqueValue('fund','VARIOS FONDOS'),
      cadidoSectionName:uniqueValue('cadidoSectionName','VARIAS SECCIONES'),
      cadidoSeriesName:uniqueValue('cadidoSeriesName','VARIAS SERIES'),
      administrativeUnit:uniqueValue('administrativeUnit','VARIAS UNIDADES ADMINISTRATIVAS'),
    };
    const singleLayout=locate(source);
    // Un consecutivo único del consolidado: 1..N (en vez de reiniciar por inventario).
    const consolidated=sorted.map((r,i)=>({...r,consecutive:String(i+1)}));
    fillHeader(source,first,singleLayout);
    if(transfer){
      fillCell(source,'G3',transfer.approved?'FORMATO DE TRANSFERENCIA DOCUMENTAL PRIMARIA':'RELACIÓN DE EXPEDIENTES PARA TRANSFERENCIA');
      source.mergeCells('B19:W19');
      fillCell(source,'B19',[transfer.copy?'Copia':'Original',
        transfer.approvedAt&&'Visto bueno: '+date(transfer.approvedAt)].filter(Boolean).join(' · '));
    }
    fillRecords(source,consolidated,singleLayout);
    fillSummary(source,consolidated,singleLayout);
    const extra=Math.max(0,consolidated.length-(singleLayout.summaryRow-singleLayout.start));
    const oldPrint=String(source.pageSetup?.printArea||'');
    source.pageSetup={...source.pageSetup,
      printArea:oldPrint.replace(/(:[A-Z]+)(\d+)$/,(_,a,b)=>a+(Number(b)+extra))||undefined,
      printTitlesRow:'1:'+String(singleLayout.start-1),
      fitToPage:true,fitToWidth:1,fitToHeight:0};
    source.name='INVENTARIO A.TP.';
    // La descarga específica de transferencia primaria contiene una sola pestaña,
    // por lo que también se quita el instructivo de la plantilla.
    for(const sheet of [...book.worksheets]){
      if(sheet!==source)book.removeWorksheet(sheet.id);
    }
    return book;
  }
  const groups=new Map();
  for(const record of records){
    const k=transfer?.perSeries ? [record.cadidoYear,record.cadidoSectionId,record.cadidoCode].join('|') : seriesHeader?'SERIE':record.inventoryId||'SIN INVENTARIO';
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(record);
  }
  if(groups.size===0)groups.set('VACIO',[]);
  const entries=[...groups.values()];
  // Clonar el modelo original ANTES de insertar las filas de detalle.
  const copies=entries.slice(1).map((_,i)=>cloneSheet(book,source,'INV '+String(i+2).padStart(3,'0')));
  source.name=sheetName(kind,0,entries.length);
  const sheets=[source,...copies];
  for(let i=0;i<sheets.length;i++){
    const sheet=sheets[i];
    const layout=locate(sheet);
    const rows=transfer?.perSeries ? [...entries[i]].sort((a,b)=>{
      const key=r=>String(r.archiveClassificationCode||r.recordNumber||'');
      return key(a).slice(-4).localeCompare(key(b).slice(-4))||key(a).localeCompare(key(b),'es',{numeric:true});
    }).map((record,index)=>({...record,consecutive:String(index+1)})) : entries[i];
    if(transfer?.perSeries && rows[0]?.cadidoCode){
      sheet.name=(String(i+1)+' '+rows[0].cadidoCode).slice(0,31);
      fillCell(sheet,'G3','FORMATO DE TRANSFERENCIA DOCUMENTAL PRIMARIA');
      fillCell(sheet,'U5','HOJA: VÉASE NUMERACIÓN AL PIE');
      sheet.headerFooter={...sheet.headerFooter,differentFirst:false,differentOddEven:false,oddFooter:'&RHoja &P de &N'};
    }
    fillHeader(sheet,seriesHeader||rows[0],layout,kind);
    fillRecords(sheet,rows,layout,kind);
    fillSummary(sheet,rows,layout,kind);
    if(kind==='tramite'){
      fillCell(sheet,'U5','HOJA: VÉASE NUMERACIÓN AL PIE');
      sheet.headerFooter={...sheet.headerFooter,differentFirst:false,differentOddEven:false,
        oddFooter:'&RHoja &P de &N'};
    }
    const extra=Math.max(0,rows.length-(layout.summaryRow-layout.start));
    if(transfer?.perSeries){
      const first=rows[0];
      // Los recuadros inferiores combinados sustituyen la leyenda de nombre y cargo.
      const captionRow=layout.summaryRow+extra+12;
      const manager=transfer.manager||first?.responsible;
      const signers=[
        ['B',first?.inventoryCreatorName||transfer.requester,'Área generadora'],
        ['G',manager||'Pendiente de asignar',manager&&first?.responsiblePosition],
        ['J',manager||'Pendiente de asignar',manager&&first?.responsiblePosition],
        ['U',transfer.reviewer||'Pendiente de dictamen',transfer.reviewer&&'Administrador / Coordinador'],
      ];
      for(const [column,name,position] of signers){
        const address=column+captionRow;
        sheet.getCell(column+(captionRow-6)).value=null;
        fillCell(sheet,address,[name,position].filter(Boolean).join('\n'));
        const cell=sheet.getCell(address);
        cell.alignment={...cell.alignment,horizontal:'center',vertical:'middle',wrapText:true};
      }
    }
    const oldPrint=String(sheet.pageSetup?.printArea||'');
    const print=oldPrint.replace(/(:[A-Z]+)(\d+)$/,(_,a,b)=>a+(Number(b)+extra));
    sheet.pageSetup={...sheet.pageSetup,printArea:print||(kind==='tramite'?'B2:W'+sheet.rowCount:undefined),
      printTitlesRow:'1:'+String(layout.start-1),
      fitToPage:true,fitToWidth:1,fitToHeight:0};
  }
  if(seriesHeader){
    for(const sheet of [...book.worksheets]){
      if(sheet!==source)book.removeWorksheet(sheet.id);
    }
  }
  if(transfer?.perSeries){
    for(const sheet of [...book.worksheets])if(!sheets.includes(sheet))book.removeWorksheet(sheet.id);
  }
  return book;
}

export function documentaryGuidePages(records, inventoryDate){
 const groups=new Map(),seen=new Set();
 const unique=values=>[...new Set(values.filter(Boolean))].join(' · ');
 const extremes=rows=>({start:rows.map(r=>r.openDate).filter(Boolean).sort()[0]||'',end:rows.map(r=>r.closeDate).filter(Boolean).sort().at(-1)||'',open:rows.some(r=>!r.closeDate)});
 for(const r of records){
  if(seen.has(r.id))continue;seen.add(r.id);
  const key=JSON.stringify([r.areaId,r.cadidoYear,r.cadidoSectionId]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(r);
 }
 const pages=[];
 for(const group of groups.values()){
  const first=group[0],series=new Map();
  for(const r of group){const key=r.cadidoCode;if(!series.has(key))series.set(key,[]);series.get(key).push(r);}
  const rows=[...series.values()].map(items=>({code:items[0].cadidoCode,name:unique(items.map(r=>r.cadidoSeriesName)),...extremes(items),count:items.length,address:unique(items.map(r=>r.archiveAddress))})).sort((a,b)=>String(a.code).localeCompare(String(b.code),'es',{numeric:true}));
  const header={area:unique(group.map(r=>r.areaName||r.areaId)),unit:unique(group.map(r=>r.administrativeUnit)),responsible:unique(group.map(r=>r.responsible)),position:unique(group.map(r=>r.responsiblePosition)),fund:unique(group.map(r=>r.fund)),section:unique(group.map(r=>[r.cadidoSectionId,r.cadidoSectionName].filter(Boolean).join(' · '))),edition:first.cadidoYear,address:unique(group.map(r=>r.archiveAddress)),author:unique(group.map(r=>r.inventoryCreatorName)),inventoryDate};
  for(let i=0;i<rows.length;i+=11)pages.push({header,rows:rows.slice(i,i+11),total:group.length,extremes:extremes(group),sectionKey:JSON.stringify([first.areaId,first.cadidoYear,first.cadidoSectionId])});
 }
 return {pages,total:seen.size,sections:groups.size,series:pages.reduce((n,p)=>n+p.rows.length,0)};
}
export async function makeDocumentaryGuideWorkbook(guide){
 const book=new ExcelJS.Workbook();
 await book.xlsx.readFile(resolve(TEMPLATE_DIRECTORY,'GUÍA DE ARCHIVO DOCUMENTAL (1) (1).xlsx'));
 const source=book.worksheets[0];
 if(!source||!guide.pages.length)throw new Error('No hay datos para la guía');
 const names=new Set(book.worksheets.map(s=>s.name.toLowerCase()));
 const nextName=i=>{let name='GAD '+String(i+1).padStart(3,'0');while(names.has(name.toLowerCase()))name+='-';names.add(name.toLowerCase());return name;};
 source.name=nextName(0);
 const sheets=[source,...guide.pages.slice(1).map((_,i)=>cloneSheet(book,source,nextName(i+1)))];
 const end=r=>[date(r.end),r.open?'Expedientes abiertos':''].filter(Boolean).join(' · ');
 for(let i=0;i<sheets.length;i++){
  const sheet=sheets[i],p=guide.pages[i],h=p.header;
  const put=(a,v)=>{fillCell(sheet,a,v);const c=sheet.getCell(a);c.alignment={...c.alignment,horizontal:'center',vertical:'middle',wrapText:true};};
  for(const [a,v] of Object.entries({A15:guide.type==='concentracion'?'ARCHIVO DE CONCENTRACIÓN':'ARCHIVO DE TRÁMITE',H11:'HOJA '+(i+1)+' DE '+sheets.length,I12:date(h.inventoryDate),B16:h.unit,B18:h.area,A21:h.responsible,B21:h.position,C21:h.address,F21:'',H21:'',B24:h.fund,B26:[h.section,h.edition].filter(Boolean).join(' · '),C41:[date(p.extremes.start),end(p.extremes)].filter(Boolean).join(' — '),E41:p.total,A45:'',B45:'',C45:'',F45:''}))put(a,v);
  // Localizar los recuadros de identificación por las leyendas originales de la plantilla.
  const signatureCells=[];
  for(let row=46;row<=52;row++)for(let col=1;col<=9;col++){
   const cell=sheet.getRow(row).getCell(col);
   if(cell.isMerged&&cell.master!==cell)continue;
   const label=String(cell.text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
   if(label.includes('NOMBRE')&&label.includes('FIRMA'))signatureCells.push(cell);
  }
  if(signatureCells.length!==4)throw new Error('La plantilla de guía no contiene los cuatro recuadros de firmas esperados');
  signatureCells.sort((a,b)=>a.col-b.col);
  const signatures=[[h.author,''],['',''],[h.responsible,h.position],['','']];
  signatureCells.forEach((cell,index)=>{
   const [name,position]=signatures[index];
   if(name)put(cell.address,[name,position].filter(Boolean).join('\n'));
   else put(cell.address,'Nombre, cargo y firma');
  });
  for(let j=0;j<11;j++){const r=p.rows[j],n=29+j;for(const [c,v] of Object.entries({A:r?[r.code,r.name].filter(Boolean).join(' · '):'',C:r?date(r.start):'',D:r?end(r):'',E:r?r.count:'',F:r?r.address:''}))put(c+n,v);}
  sheet.pageSetup={...sheet.pageSetup,printArea:'A1:I52',fitToPage:true,fitToWidth:1,fitToHeight:1};
 }
 for(const sheet of [...book.worksheets])if(!sheets.includes(sheet))book.removeWorksheet(sheet.id);
 return book;
}
