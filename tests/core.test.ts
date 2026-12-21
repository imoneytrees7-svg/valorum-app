import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptRemote, allEntries, edit, allHistory, importBackup, validateBackup, validateImport, resolveConflict, markSynced, type Backup, type Row } from '../src/offline/store';
import { syncOne } from '../src/offline/sync';
import { computeSummary } from '../src/lib/calc';
import seed from './fixture';
const row=(value:number):Row=>({month_key:'teste',year:2025,label:'Teste',updated_at:'2026-09-01T00:00:00Z',data:{value}});
const fixture:Backup={schemaVersion:1,source:'https://example.supabase.co',tables:{months:[row(10)],checklist_state:[],biz_months:[],biz_kpis:[]}};
const current=async()=> (await allEntries()).find(e=>e.key==='months/teste')!;
Object.defineProperty(globalThis,'navigator',{value:{locks:{request:async(...args:any[])=>args.at(-1)()}},configurable:true});
const {unlock,readVault,attachDataKey}=await import('../src/auth/vault');
const {generateDataKey}=await import('../src/crypto/keyring');
const {supabase}=await import('../src/lib/supabaseClient');
const profile={user_id:'test-owner',email:'test@example.test',username:'test',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
await unlock(profile.email,'test-password',profile);
// E2EE (D-009): com a sincronização cifrada, o envio exige a chave de dados aberta em memória.
// Os registros simulados abaixo vêm em texto claro (formato legado): a janela de migração precisa estar aberta (C1).
attachDataKey(await generateDataKey(),profile.user_id,true);
supabase.auth.getSession=async()=>({data:{session:{access_token:'test-token',user:{id:profile.user_id}}},error:null}) as any;
await acceptRemote('months',row(10));
const response=(rows:Row[])=>Response.json(rows.map(r=>({payload:r,month_key:r.month_key,updated_at:r.updated_at})));
await test('preserva cálculos reais de setembro e parcelas informativas',()=>{
 const september=seed.tables.months.find(r=>r.month_key==='setembro')!;
 const s=computeSummary(september.data as never);
 assert.equal(s.rendaBruta,6600);assert.ok(Math.abs(s.totalSaidas-3721.11)<.001);assert.equal(s.totalParcelamentos,0);assert.equal(s.totalInvestido,3006);assert.ok(Math.abs(s.saldoLivre-2878.89)<.001);
});
await test('salva edição no IndexedDB e guarda a versão anterior',async()=>{
 await edit('months',row(20));assert.deepEqual((await current()).row.data,{value:20});assert.equal((await current()).dirty,true);assert.equal((await allHistory()).length,1);
 // An independent transaction reads committed bytes, rather than React state.
 const stored=(await readVault()).entries.find(e=>e.key==='months/teste')!;assert.equal((stored.row.data as any).value,20);
});
await test('falha de rede mantém alterações pendentes',async()=>{
 globalThis.fetch=async()=>{throw new TypeError('offline');};await assert.rejects(syncOne(await current()));assert.equal((await current()).dirty,true);
});
await test('mudança remota cria conflito sem sobrescrever',async()=>{
 let calls=0;globalThis.fetch=async()=>{calls++;return response([row(30)]);};await syncOne(await current());assert.equal(calls,1);assert.deepEqual((await current()).conflict?.data,{value:30});assert.deepEqual((await current()).row.data,{value:20});
});
await test('resolução explícita preserva histórico e baseline',async()=>{
 await resolveConflict('months/teste','remote');assert.deepEqual((await current()).row.data,{value:30});assert.equal((await current()).dirty,false);assert.equal((await allHistory()).length,2);
 await edit('months',row(40));
});
await test('PATCH condicional protege versão no servidor',async()=>{
 let condition='';globalThis.fetch=async(url,options)=>{if(options?.method==='PATCH'){condition=String(url);return response([{...row(40),updated_at:'2026-09-02T00:00:00Z'}]);}return response([row(30)]);};
 await syncOne(await current());assert.match(condition,/updated_at=eq\./);assert.equal((await current()).dirty,false);assert.deepEqual((await current()).row.data,{value:40});
});
await test('edição feita durante envio continua pendente',async()=>{
 await edit('months',row(50));let release:()=>void=()=>{};let started:()=>void=()=>{};const gate=new Promise<void>(r=>release=r);const start=new Promise<void>(r=>started=r);
 globalThis.fetch=async(_url,options)=>{if(options?.method==='PATCH'){started();await gate;return response([{...row(50),updated_at:'2026-09-03T00:00:00Z'}]);}return response([{...row(40),updated_at:'2026-09-02T00:00:00Z'}]);};
 const sending=syncOne(await current());await start;await edit('months',row(60));release();await sending;assert.deepEqual((await current()).row.data,{value:60});assert.deepEqual((await current()).base?.data,{value:50});assert.equal((await current()).dirty,true);
});
await test('zero linhas atualizadas não informa sucesso',async()=>{
 globalThis.fetch=async(_url,options)=>options?.method==='PATCH'?response([]):response([{...row(50),updated_at:'2026-09-03T00:00:00Z'}]);
 await syncOne(await current());assert.equal((await current()).dirty,true);assert.notEqual((await current()).conflict,undefined);
});
await test('backup inválido é rejeitado sem alterar registros',async()=>{
 const before=await allEntries();assert.throws(()=>validateBackup({schemaVersion:1,tables:{months:[]}}));assert.deepEqual(await allEntries(),before);
});
await test('importBackup valida cartões e investimentos do backup em qualquer caminho (T-0021)',async()=>{
 const before=await allEntries();
 const withMonth=(data:unknown)=>({...fixture,tables:{...fixture.tables,months:[{month_key:'2027-03',data}]}});
 const base={entradas:[],saidasFixos:[],saidasVariaveis:[],parcelamentos:[],investRF:[],investRV:[]};
 await assert.rejects(importBackup(withMonth({...base,creditCards:'x'}) as Backup),/Cartões inválidos/);
 await assert.rejects(importBackup(withMonth({...base,investmentCash:Number.NaN}) as Backup));
 assert.throws(()=>validateImport(withMonth({...base,creditCards:'x'})),/Cartões inválidos/);
 assert.deepEqual(await allEntries(),before,'nada gravado');
});
await test('restauração de backup mantém cópia anterior e fila pendente',async()=>{
 const backup={...fixture,tables:{...fixture.tables,months:[{month_key:'teste',data:{}}]}};const count=(await allHistory()).length;
 await importBackup(backup);assert.equal((await current()).dirty,true);assert.deepEqual((await current()).row.data,{});assert.equal((await allHistory()).length,count+1);
});

// T-0025: a tela ainda mostra a versão antiga quando a sincronização já guardou a de outro aparelho.
const at=async(month:string)=>(await allEntries()).find(e=>e.key==='months/'+month)!;
const cloud=(month:string,value:number):Row=>({...row(value),month_key:month});
await test('edição feita sobre versão antiga vira conflito, com as duas versões guardadas',async()=>{
 await acceptRemote('months',cloud('sinc',1));const seen=(await at('sinc')).received??0;
 await acceptRemote('months',cloud('sinc',2));
 await edit('months',cloud('sinc',9),seen);
 assert.deepEqual([(await at('sinc')).row.data,(await at('sinc')).conflict?.data],[{value:9},{value:2}]);
 // A tecla seguinte mantém o conflito, e nada é enviado enquanto ele existir.
 await edit('months',cloud('sinc',99),seen);assert.deepEqual((await at('sinc')).conflict?.data,{value:2});
 await resolveConflict('months/sinc','remote');assert.deepEqual((await at('sinc')).row.data,{value:2});
 await edit('months',cloud('sinc',5),seen);assert.deepEqual((await at('sinc')).conflict?.data,{value:2},'tela ainda antiga depois de resolver');
});
await test('aparelho novo: mês que chega durante a digitação não é sobrescrito',async()=>{
 await acceptRemote('months',cloud('novo',7));
 await edit('months',cloud('novo',1),0);
 assert.deepEqual((await at('novo')).conflict?.data,{value:7});
});
await test('sem falso conflito: tela em dia, nuvem repetida, conteúdo igual ou edição própria em envio',async()=>{
 await acceptRemote('months',cloud('ok',1));const seen=(await at('ok')).received;
 await acceptRemote('months',cloud('ok',1));assert.equal((await at('ok')).received,seen,'mesmo conteúdo não conta');
 await edit('months',cloud('ok',2),seen);assert.equal((await at('ok')).conflict,undefined);
 await markSynced(await at('ok'),cloud('ok',2));await edit('months',cloud('ok',3),seen);assert.equal((await at('ok')).conflict,undefined);
 await markSynced(await at('ok'),cloud('ok',3));await acceptRemote('months',cloud('ok',4));
 await edit('months',cloud('ok',4),seen);assert.equal((await at('ok')).conflict,undefined,'edição igual à nuvem');
});
await test('importar conta como troca; mês vazio na nuvem não gera conflito',async()=>{
 await acceptRemote('months',cloud('imp',1));const seen=(await at('imp')).received!;
 await importBackup({...fixture,tables:{...fixture.tables,months:[{...cloud('imp',2),data:{}}]}} as Backup);assert.equal((await at('imp')).received,seen+1);
 await acceptRemote('months',{...cloud('vazio',0),data:{}});await edit('months',cloud('vazio',3),0);assert.equal((await at('vazio')).conflict,undefined);
});
