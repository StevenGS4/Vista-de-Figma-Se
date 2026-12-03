import test from 'node:test';
import assert from 'node:assert/strict';
import { readTramiteDefaults, tramiteDefaults, validateTramiteDefaults } from '../src/tramite-defaults.js';

test('lee los valores institucionales iniciales y la configuración guardada',async()=>{
 const database=contenido=>({query:async()=>[contenido?[{contenido}]:[]]});
 assert.deepEqual(await readTramiteDefaults(database()),tramiteDefaults);
 const changes={archiveAddress:'Otro domicilio',initialSheetNumber:2};
 assert.deepEqual(await readTramiteDefaults(database(JSON.stringify(changes))),{...tramiteDefaults,...changes});
});
test('valida espacios, tamaños y número de hoja',()=>{
 assert.deepEqual(validateTramiteDefaults({...tramiteDefaults,archiveAddress:'  Calle nueva  ',initialSheetNumber:'2'}),
  {...tramiteDefaults,archiveAddress:'Calle nueva',initialSheetNumber:2});
 for(const invalid of [{fund:' '},{archiveAddress:'x'.repeat(351)},{initialSheetNumber:0},{initialSheetNumber:1.5}]){
  assert.throws(()=>validateTramiteDefaults({...tramiteDefaults,...invalid}),{status:400});
 }
});
