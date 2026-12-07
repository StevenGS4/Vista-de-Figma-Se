import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {createReadStream,createWriteStream} from 'node:fs';
import {open,stat,unlink,link} from 'node:fs/promises';
import {Transform,Writable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGzip,createGunzip} from 'node:zlib';

const magic=Buffer.from('SMBACK1\n');
const maxHeader=8192;
export const backupId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function backupKey(value){
 if(typeof value!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(value))throw Error('Se requiere una clave base64 de 32 bytes');
 const key=Buffer.from(value,'base64');
 if(key.length!==32)throw Error('Clave inválida');
 return key;
}
export async function readBackupHeader(file){
 const fd=await open(file,'r');
 try{
  const info=await fd.stat(),prefix=Buffer.alloc(12);
  if(!info.isFile()||info.size<29||(await fd.read(prefix,0,12,0)).bytesRead!==12||!prefix.subarray(0,8).equals(magic))throw Error('Formato de respaldo no reconocido');
  const length=prefix.readUInt32BE(8);
  if(length<1||length>maxHeader||info.size<=12+length+16)throw Error('Encabezado inválido');
  const raw=Buffer.alloc(length);
  if((await fd.read(raw,0,length,12)).bytesRead!==length)throw Error('Encabezado incompleto');
  const header=JSON.parse(raw.toString('utf8'));
  if(header.format!==1||!backupId.test(header.id)||header.scope!=='mysql'||typeof header.database!=='string'||!Number.isFinite(Date.parse(header.createdAt))||typeof header.iv!=='string'||Buffer.from(header.iv,'base64').length!==12)throw Error('Metadatos inválidos');
  const tag=Buffer.alloc(16);
  if((await fd.read(tag,0,16,info.size-16)).bytesRead!==16)throw Error('Etiqueta de autenticación incompleta');
  return {header,aad:Buffer.concat([prefix,raw]),tag,start:12+length,end:info.size-17,size:info.size};
 }finally{await fd.close();}
}
export async function encryptBackup(input,file,metadata,key,{maxBytes=1024**3,checkSpace=async()=>{}}={}){
 const iv=randomBytes(12),header={...metadata,format:1,scope:'mysql',iv:iv.toString('base64')};
 const raw=Buffer.from(JSON.stringify(header)),prefix=Buffer.alloc(12);
 if(raw.length>maxHeader)throw Error('Metadatos demasiado grandes');
 magic.copy(prefix);prefix.writeUInt32BE(raw.length,8);
 const aad=Buffer.concat([prefix,raw]),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(aad);
 let bytes=aad.length+16,lastCheck=0,plain=0;
 const countPlain=new Transform({transform(chunk,_enc,cb){plain+=chunk.length;cb(null,chunk)}});
 const limit=new Transform({transform(chunk,_enc,cb){bytes+=chunk.length;if(bytes>maxBytes)return cb(Error('Respaldo excede el límite de tamaño'));if(bytes-lastCheck>=16*1024**2){lastCheck=bytes;checkSpace().then(()=>cb(null,chunk),cb)}else cb(null,chunk)}});
 const fd=await open(file,'wx',0o600);
 try{await fd.writeFile(aad);await fd.sync();}finally{await fd.close();}
 await pipeline(input,countPlain,createGzip({level:3}),cipher,limit,createWriteStream(file,{flags:'a',mode:0o600}));
 if(!plain)throw Error('El respaldo SQL está vacío');
 const end=await open(file,'a');
 try{await end.writeFile(cipher.getAuthTag());await end.sync();}finally{await end.close();}
 return {bytes,plain};
}
// No publica SQL sin autenticar. El destino temporal debe estar en almacenamiento privado.
export async function verifyBackup(file,key,output){
 const meta=await readBackupHeader(file),decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(meta.header.iv,'base64'));
 decipher.setAAD(meta.aad);decipher.setAuthTag(meta.tag);
 let plain=0;
 const meter=new Transform({transform(chunk,_enc,cb){plain+=chunk.length;cb(null,chunk)}});
 const sink=output?createWriteStream(output,{flags:'wx',mode:0o600}):new Writable({write(_chunk,_enc,cb){cb()}});
 await pipeline(createReadStream(file,{start:meta.start,end:meta.end}),decipher,createGunzip(),meter,sink);
 if(!plain)throw Error('Contenido SQL vacío');
 const hash=createHash('sha256');
 for await(const chunk of createReadStream(file))hash.update(chunk);
 return {id:meta.header.id,bytes:meta.size,plainBytes:plain,sha256:hash.digest('hex'),verifiedAt:new Date().toISOString()};
}
export async function publishFile(temp,final){
 // Un enlace duro publica el archivo completo sin sobrescribir una copia existente.
 await link(temp,final);await unlink(temp);
}
