import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {encryptBackup,decryptBackup} from '../src/offline/backupCrypto';
import {validateNewPassword} from '../src/auth/passwordPolicy';
import {unlock,readVault,mutateVault,changeVaultPassword,relinkVault} from '../src/auth/vault';
import {corsHeaders,readBody} from '../server/valorum-invitations/security';
const locks=new Map<string,Promise<unknown>>();
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:(name:string,fn:()=>Promise<unknown>)=>{const next=(locks.get(name)??Promise.resolve()).then(fn);locks.set(name,next.catch(()=>{}));return next;}}},configurable:true});
const profile={user_id:'security-test',email:'security@example.test',username:'security',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
await test('backup criptografado faz round-trip, não expõe dados e rejeita adulteração',async()=>{
 const data={ownerId:profile.user_id,financialSecret:'not-plaintext',values:[1,2,3]};
 const encrypted=await encryptBackup(data,'a-long-backup-password');
 assert.ok(!JSON.stringify(encrypted).includes('not-plaintext'));
 assert.deepEqual(await decryptBackup(encrypted,'a-long-backup-password'),data);
 await assert.rejects(decryptBackup(encrypted,'wrong-password'));
 await assert.rejects(decryptBackup({...encrypted,ciphertext:(encrypted.ciphertext[0]==='A'?'B':'A')+encrypted.ciphertext.slice(1)},'a-long-backup-password'));
 await assert.rejects(decryptBackup({...encrypted,iterations:999999999},'a-long-backup-password'));
 assert.throws(()=>validateNewPassword('12345'));
 for (const length of [6,7,8]) assert.doesNotThrow(()=>validateNewPassword('a'.repeat(length)));
 assert.throws(()=>validateNewPassword('123456789'));
});
await test('rotação preserva dados e histórico, senha antiga deixa de desbloquear',async()=>{
 await unlock(profile.email,'old-password',profile);
 await mutateVault(s=>{s.initialized=true;s.legacyImported=true;});
 await changeVaultPassword('newpass8',async()=>{});
 await assert.rejects(unlock(profile.email,'old-password'));
 await unlock(profile.email,'newpass8');
 assert.equal((await readVault()).initialized,true);
});
await test('falha ambígua no servidor preserva ambas as cópias e bloqueia escrita offline',async()=>{
 await assert.rejects(changeVaultPassword('nextpas8',async()=>{throw Error('lost response');}));
 await assert.rejects(unlock(profile.email,'newpass8'));
 await assert.rejects(mutateVault(s=>{s.initialized=false;}));
 await unlock(profile.email,'nextpas8',profile);
 assert.equal((await readVault()).initialized,true);
 // Simulate definite remote rejection: a verified login with the old password resolves it.
 await assert.rejects(changeVaultPassword('reject88',async()=>{throw Error('rejected');}));
 await unlock(profile.email,'nextpas8',profile);
 assert.equal((await readVault()).legacyImported,true);
});
await test('recuperação em outro dispositivo preserva cofre e rejeita outra conta',async()=>{
 await assert.rejects(relinkVault(profile.email,'nextpas8','remote88',{...profile,user_id:'other'}));
 await relinkVault(profile.email,'nextpas8','remote88',profile);
 await unlock(profile.email,'remote88');
 assert.equal((await readVault()).initialized,true);
});
await test('CORS não aceita origem arbitrária; parsing limita corpo antes de consumir memória',async()=>{
 assert.equal(corsHeaders('https://evil.example'),null);
 assert.equal(corsHeaders('null'),null);
 assert.equal(corsHeaders('https://www.valorumdash.com.br')?.['Access-Control-Allow-Origin'],'https://www.valorumdash.com.br');
 assert.equal(corsHeaders('http://localhost:4173')?.['Access-Control-Allow-Origin'],'http://localhost:4173');
 const request=(body:string)=>new Request('https://example.test',{method:'POST',headers:{'content-type':'application/json'},body});
 assert.deepEqual(await readBody(request('{"action":"list"}')),{action:'list'});
 await assert.rejects(readBody(request('[]')));
 await assert.rejects(readBody(request(JSON.stringify({large:'a'.repeat(9000)}))));
});
