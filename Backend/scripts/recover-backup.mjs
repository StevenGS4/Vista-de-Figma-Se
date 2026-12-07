// Uso fuera de producción. No se conecta a MySQL ni ejecuta SQL.
import {resolve,dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {unlink} from 'node:fs/promises';
import {backupKey,verifyBackup,publishFile,readBackupHeader} from '../src/backup-format.js';

let temp;
try{
 const [mode,source,target,...rest]=process.argv.slice(2);
 if(rest.length||!source||!['verify','extract'].includes(mode)||(mode==='extract'&&!target)||(mode==='verify'&&target))throw Error('Uso: node scripts/recover-backup.mjs verify copia.smbak | extract copia.smbak destino.sql');
 const key=backupKey(process.env.SEMARNAT_BACKUP_KEY);
 const file=resolve(source),meta=await readBackupHeader(file);
 if(mode==='extract'){
  const final=resolve(target);
  if(final===file)throw Error('El destino no puede ser el respaldo original');
  temp=join(dirname(final),'.semarnat-'+randomUUID()+'.sql.partial');
  const result=await verifyBackup(file,key,temp);
  await publishFile(temp,final);temp=null;
  console.log(JSON.stringify({...result,database:meta.header.database,output:final,notice:'SQL extraído y autenticado; no se ha restaurado ninguna base de datos.'},null,2));
 }else console.log(JSON.stringify({...await verifyBackup(file,key),database:meta.header.database,notice:'Integridad criptográfica comprobada; falta una prueba real de restauración.'},null,2));
}catch(e){console.error('Recuperación:',e.message);process.exitCode=1;}
finally{if(temp)await unlink(temp).catch(()=>{});}
