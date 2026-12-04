import ExcelJS from 'exceljs';

const headers = ['codigo', 'serie', 'seccion', 'anios_tramite', 'anios_concentracion', 'valores_documentales'];
const values = new Map(['Administrativo','Legal','Fiscal','Contable','Técnico'].map(value=>[value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase(),value]));
export function parseDocumentaryValues(raw) {
 const tokens=String(raw??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().split(/[,;\/]/).map(value=>value.trim()).filter(Boolean);
 return tokens.every(value=>values.has(value))?[...new Set(tokens.map(value=>values.get(value)))]:null;
}
const invalid = message => Object.assign(new Error(message), {status:400});

export async function cadidoTemplate() {
 const book = new ExcelJS.Workbook();
 const sheet = book.addWorksheet('CADIDO');
 sheet.columns = headers.map((header,i) => ({header,width:[15,45,35,22,24,36][i]}));
 sheet.getRow(1).font = {bold:true};
 sheet.views = [{state:'frozen',ySplit:1}];
 const guide = book.addWorksheet('Guía');
 guide.columns = [26, 31, 28, 21, 25, 39].map(width => ({width}));
 const band = (cells, title, dark = false) => {
  guide.mergeCells(cells);
  const cell = guide.getCell(cells.split(':')[0]);
  cell.value = title;
  cell.font = {bold:true,color:{argb:dark?'FFFFFFFF':'FF194F44'}};
  cell.fill = {type:'pattern',pattern:'solid',fgColor:{argb:dark?'FF194F44':'FFE8F1EA'}};
  cell.alignment = {vertical:'middle'};
  guide.getRow(cell.row).height = 24;
 };
 const instruction = (row, label, description) => {
  guide.mergeCells(row, 2, row, 6);
  guide.getCell(row, 1).value = label;
  guide.getCell(row, 1).font = {bold:true};
  guide.getCell(row, 2).value = description;
  guide.getRow(row).alignment = {vertical:'middle',wrapText:true};
  guide.getRow(row).height = 32;
 };

 band('A1:F1', 'Instructivo para importar una edición CADIDO', true);
 instruction(2, 'Dónde capturar', 'Llena únicamente la hoja CADIDO. Conserva su nombre y los encabezados de la fila 1. Captura una serie por fila desde la fila 2, en el orden indicado abajo.');
 band('A4:F4', 'Ejemplo de llenado · Datos ilustrativos, usa los de tu catálogo validado');
 guide.getRow(5).values = headers;
 guide.getRow(5).font = {bold:true};
 guide.getRow(6).values = ['1C.11','Ejemplo de serie con un valor','Legislación',2,5,'Legal'];
 guide.getRow(7).values = ['1C.12','Ejemplo de serie con varios valores','Legislación',0,4,'Administrativo, Técnico, Contable'];
 for (const row of [5,6,7]) {
  guide.getRow(row).alignment = {vertical:'middle',wrapText:true};
  guide.getRow(row).height = 30;
 }

 band('A9:F9', 'Qué escribir en cada columna');
 instruction(10, 'A · codigo', 'Copia el código de la serie del catálogo validado, por ejemplo 1C.11. El punto separa la sección de la serie. Evita agregar otro punto al final y evita repetir códigos.');
 instruction(11, 'B · serie', 'Escribe el nombre completo de la serie documental como aparece en el catálogo validado.');
 instruction(12, 'C · seccion', 'Escribe el nombre completo de la sección a la que pertenece esa serie. Si varias series pertenecen a la misma sección, repite el nombre en cada fila.');
 instruction(13, 'D · anios_tramite', 'Escribe el plazo en el Archivo de Trámite como número entero. Usa 0 únicamente si así consta en el catálogo. Ejemplo: 2.');
 instruction(14, 'E · anios_concentracion', 'Escribe el plazo en el Archivo de Concentración como número entero. Captura ambos plazos en una edición nueva. Escribe solo el número, por ejemplo 5.');
 instruction(15, 'F · valores_documentales', 'Escribe uno o más nombres completos: '+[...values.values()].join(', ')+'. Una edición nueva requiere al menos un valor por serie.');
 instruction(16, 'Separación y puntuación', 'Con un valor escribe Legal. Con varios, sepáralos con coma dentro de la misma celda: Administrativo, Técnico. Puedes escribirlos en cualquier orden. Evita abreviaturas, letras sueltas y el punto final.');

 band('A18:F18', 'Guardar e importar');
 instruction(19, 'Revisa el archivo', 'Usa valores directos, sin fórmulas. Guarda el archivo como .xlsx de hasta 2 MB. Las filas de ejemplo de esta guía sirven como referencia y quedan fuera de la importación.');
 instruction(20, 'Registra la edición', 'En Administración → Nuevo CADIDO indica el año, el nombre y, si corresponde, la referencia documental. Selecciona el archivo y confirma Crear edición e importar. El año debe ser nuevo y distinto de 2023.');
 instruction(21, 'Asigna las series', 'Después de importar, abre Catálogo de áreas → Asignar CADIDO para autorizar las series de la edición en cada área.');
 return book.xlsx.writeBuffer();
}

export async function readCadidoFile(base64,{complete=false}={}) {
 if(typeof base64 !== 'string' || base64.length > 3_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
  throw invalid('Selecciona un archivo .xlsx de hasta 2 MB');
 const book = new ExcelJS.Workbook();
 try { await book.xlsx.load(Buffer.from(base64,'base64')); }
 catch { throw invalid('No se pudo abrir el Excel. Usa la plantilla de importación.'); }
 const sheet = book.getWorksheet('CADIDO');
 if(!sheet || !headers.slice(0,complete?6:5).every((name,i)=>sheet.getRow(1).getCell(i+1).text.trim()===name))
  throw invalid('La hoja CADIDO debe conservar los encabezados de la plantilla');
 if(sheet.rowCount>10001) throw invalid('Importa hasta 10,000 series por archivo');
 const entries=[];
 sheet.eachRow((row,index)=>{
  if(index===1) return;
  const cells=headers.map((_,i)=>row.getCell(i+1));
  if(cells.some(cell=>cell.formula)) throw invalid('Fila '+index+': usa valores, no fórmulas');
  entries.push({index,cells:cells.map(cell=>cell.text.trim())});
 });
 return validateRows(entries,complete);
}

export function readManualCadido(rows) {
 if(!Array.isArray(rows)||rows.length>10000)
  throw invalid('Captura hasta 10,000 series por edición');
 return validateRows(rows.map((row,index)=>({
  index:index+1,
  cells:[row?.code,row?.name,row?.section,row?.at,row?.ac,row?.documentaryValues].map(value=>String(value??'').trim()),
 })),true);
}

function validateRows(entries,complete) {
 const rows=[], seen=new Set();
 for(const {index,cells:[code,name,section,at,ac,rawValues]} of entries){
  if(!code&&!name&&!section&&!at&&!ac&&!rawValues) continue;
  const key=code.toUpperCase();
  if(!/^\d{1,2}[CS]\.\d{1,3}$/.test(key)||!name||name.length>300||!section||section.length>220)
   throw invalid('Fila '+index+': verifica el código, el nombre de la serie y la sección');
  if(seen.has(key)) throw invalid('Fila '+index+': código duplicado '+key);
  if(Boolean(at)!==Boolean(ac)||[at,ac].some(v=>v && (!/^\d{1,5}$/.test(v)||Number(v)>65535)))
   throw invalid('Fila '+index+': captura dos plazos enteros válidos o deja ambos vacíos');
  const documentaryValues=parseDocumentaryValues(rawValues);
  if(complete&&(!at||!ac||!documentaryValues?.length))throw invalid('Fila '+index+': indica ambas vigencias y valores documentales válidos');
  if(!documentaryValues)throw invalid('Fila '+index+': valores documentales inválidos');
  seen.add(key);
  rows.push({code:key,name,section,documentaryValues,at:at===''?null:Number(at),ac:ac===''?null:Number(ac)});
 }
 if(!rows.length) throw invalid('Agrega al menos una serie a la plantilla');
 return rows;
}
