export const tramiteDefaults = Object.freeze({
 administrativeUnit:'Oficina de Representación de SEMARNAT en Nayarit',
 fund:'Secretaría de Medio Ambiente y Recursos Naturales',
 archiveAddress:'Avenida Allende No. 110 Oriente, Colonia Centro, C.P. 63000, Tepic, Nayarit',
 initialSheetNumber:1,
});

export async function readTramiteDefaults(conn) {
 const [[row]]=await conn.query('SELECT contenido FROM configuracion_archivo_tramite WHERE id=1');
 return {...tramiteDefaults,...(typeof row?.contenido==='string'?JSON.parse(row.contenido):row?.contenido)};
}

export function validateTramiteDefaults(input) {
 const values={};
 for(const [key,limit] of Object.entries({administrativeUnit:220,fund:160,archiveAddress:350})){
  const value=typeof input?.[key]==='string'?input[key].trim():'';
  if(!value||value.length>limit)throw Object.assign(new Error('Completa los encabezados y el domicilio dentro del límite indicado'),{status:400});
  values[key]=value;
 }
 const initialSheetNumber=Number(input?.initialSheetNumber);
 if(!Number.isInteger(initialSheetNumber)||initialSheetNumber<1||initialSheetNumber>65535)
  throw Object.assign(new Error('La hoja inicial debe ser un entero entre 1 y 65535'),{status:400});
 return {...values,initialSheetNumber};
}
