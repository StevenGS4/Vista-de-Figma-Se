import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {backupKey,encryptBackup,readBackupHeader,verifyBackup,publishFile} from '../src/backup-format.js';

test('respaldo autenticado, extracción y rechazo de alteraciones',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'backup-test-'));
 const key=randomBytes(32),sql=Buffer.from('CREATE TABLE test (id INT);\nINSERT INTO test VALUES (1);\n'.repeat(5000));
 const metadata={id:randomUUID(),createdAt:new Date().toISOString(),database:'test_database',origin:'test'};
 const file=join(dir,'copy.smbak'),output=join(dir,'temp.sql');
 try{
  assert.deepEqual(backupKey(key.toString('base64')),key);assert.throws(()=>backupKey('bad'));
  await encryptBackup(Readable.from([sql]),file,metadata,key);const original=await readFile(file);assert(!original.includes(sql.subarray(0,50)));
  assert.equal((await readBackupHeader(file)).header.id,metadata.id);
  const report=await verifyBackup(file,key,output);assert.deepEqual(await readFile(output),sql);assert.equal(report.plainBytes,sql.length);
  assert.equal(report.sha256,createHash('sha256').update(original).digest('hex'));
  await assert.rejects(verifyBackup(file,randomBytes(32)));
  const bad=Buffer.from(original);bad[bad.length-20]^=1;const corrupt=join(dir,'bad.smbak');await writeFile(corrupt,bad);await assert.rejects(verifyBackup(corrupt,key));
  const changed=Buffer.from(original);const loc=changed.indexOf(Buffer.from('test_database'));changed[loc]=0x78;await writeFile(corrupt,changed);await assert.rejects(verifyBackup(corrupt,key));
  await writeFile(corrupt,original.subarray(0,original.length-10));await assert.rejects(verifyBackup(corrupt,key));
  await assert.rejects(encryptBackup(Readable.from([sql]),join(dir,'too-large'),metadata,key,{maxBytes:100}));
  await assert.rejects(encryptBackup(Readable.from([]),join(dir,'empty'),metadata,key));
  const final=join(dir,'final.sql');await writeFile(final,'protected');await assert.rejects(publishFile(output,final));assert.equal(await readFile(final,'utf8'),'protected');
  await publishFile(output,join(dir,'recovered.sql'));assert.deepEqual(await readFile(join(dir,'recovered.sql')),sql);await assert.rejects(stat(output));
 }finally{await rm(dir,{recursive:true,force:true})}
});
