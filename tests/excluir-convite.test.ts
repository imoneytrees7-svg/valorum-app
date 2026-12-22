import {test} from 'node:test';
import assert from 'node:assert/strict';
import {excluirConvite} from '../server/valorum-invitations/excluir';

const ADMIN='00000000-0000-4000-8000-000000000001';
const PEND='00000000-0000-4000-8000-0000000000a1';
type Row=Record<string,unknown>;
// Banco simulado: só o que a exclusão usa (select/eq/maybeSingle, contagem, delete, insert; login do Supabase).
function fake(opts:{fk?:boolean;deleteFails?:boolean;signedIn?:boolean;docs?:number;noLogin?:boolean;profile?:Partial<Row>}={}){
 const t:Record<string,Row[]>={
  valorum_profiles:[{user_id:ADMIN,email:'admin@example.com',role:'admin',registration_source:'admin',username:'adm',enabled:true},
   {user_id:PEND,email:'convidado@example.com',role:'member',registration_source:'invitation',access_type:'invitation',username:null,enabled:true,invited_by:ADMIN,...opts.profile}],
  valorum_invitation_delivery:[{email:'convidado@example.com',state:'sent'},{email:'outro@example.com',state:'sent'}],
  valorum_documents:Array.from({length:opts.docs??0},()=>({user_id:PEND})),
 };
 const users=new Map<string,Row>([[ADMIN,{id:ADMIN,last_sign_in_at:'2026-12-01'}]]);
 if(!opts.noLogin)users.set(PEND,{id:PEND,last_sign_in_at:opts.signedIn?'2026-12-20':null});
 const q=(name:string)=>{const f:[string,unknown][]=[];let mode='select',head=false;
  const rows=()=>t[name].filter(r=>f.every(([k,v])=>r[k]===v));
  const b={select(_c?:string,o?:{head?:boolean}){head=!!o?.head;return b;},eq(k:string,v:unknown){f.push([k,v]);return b;},delete(){mode='delete';return b;},
   insert(row:Row){t[name].push({...row});return Promise.resolve({error:null});},
   maybeSingle(){const r=rows();return Promise.resolve({data:r[0]??null,error:null});},
   then(res:(v:unknown)=>void){if(mode==='delete'){t[name]=t[name].filter(r=>!f.every(([k,v])=>r[k]===v));return res({error:null});}const r=rows();res(head?{count:r.length,error:null}:{data:r,error:null});}};
  return b;};
 const server={from:q,auth:{admin:{
  getUserById:async(id:string)=>users.has(id)?{data:{user:users.get(id)},error:null}:{data:{user:null},error:{status:404,message:'User not found'}},
  deleteUser:async(id:string)=>{if(opts.deleteFails||(opts.fk&&t.valorum_profiles.some(r=>r.user_id===id)))return {error:{message:'Database error deleting user'}};users.delete(id);return {error:null};}}}};
 return {server,t,users};
}

test('exclui convite pendente: login, cadastro e controle de envio; o resto fica',async()=>{
 const {server,t,users}=fake();
 const r=await excluirConvite(server,ADMIN,PEND);
 assert.equal(r.status,200);assert.equal(r.body.email,'convidado@example.com');
 assert.ok(!users.has(PEND));assert.ok(!t.valorum_profiles.some(p=>p.user_id===PEND));
 assert.deepEqual(t.valorum_invitation_delivery.map(d=>d.email),['outro@example.com']);
 assert.ok(users.has(ADMIN)&&t.valorum_profiles.some(p=>p.user_id===ADMIN));
});
test('recusa e não apaga nada: conta ativada, compra, administrador, a própria conta, quem já entrou, quem tem lançamentos',async()=>{
 const casos:[Parameters<typeof fake>[0],string,RegExp][]=[
  [{profile:{username:'fulano'}},PEND,/ainda não foram aceitos/],
  [{profile:{registration_source:'purchase'}},PEND,/ainda não foram aceitos/],
  [{profile:{role:'admin'}},PEND,/ainda não foram aceitos/],
  [{},ADMIN,/própria conta/],
  [{signedIn:true},PEND,/já entrou/],
  [{docs:2},PEND,/lançamentos/],
 ];
 for(const [o,alvo,msg] of casos){const {server,t,users}=fake(o);const antes=JSON.stringify([t,[...users]]);
  const r=await excluirConvite(server,ADMIN,alvo);assert.equal(r.status,409,String(msg));assert.match(String(r.body.error),msg);
  assert.equal(JSON.stringify([t,[...users]]),antes,'apagou algo em '+msg);}
});
test('identificador inválido ou inexistente',async()=>{
 const {server}=fake();
 assert.equal((await excluirConvite(server,ADMIN,'1 or 1=1')).status,400);
 assert.equal((await excluirConvite(server,ADMIN,undefined)).status,400);
 assert.equal((await excluirConvite(server,ADMIN,'00000000-0000-4000-8000-0000000000ff')).status,404);
});
test('cadastro que impede a exclusão do login: tira o cadastro e conclui',async()=>{
 const {server,t,users}=fake({fk:true});
 assert.equal((await excluirConvite(server,ADMIN,PEND)).status,200);
 assert.ok(!users.has(PEND)&&!t.valorum_profiles.some(p=>p.user_id===PEND));
});
test('login não pode ser excluído: devolve o cadastro e avisa que nada foi apagado',async()=>{
 const {server,t,users}=fake({deleteFails:true});
 const r=await excluirConvite(server,ADMIN,PEND);
 assert.equal(r.status,500);assert.match(String(r.body.error),/Nada foi apagado/);
 assert.ok(users.has(PEND));const p=t.valorum_profiles.find(x=>x.user_id===PEND)!;assert.equal(p.invited_by,ADMIN);assert.equal(p.registration_source,'invitation');
 assert.equal(t.valorum_invitation_delivery.length,2);
});
test('nova tentativa depois de falha parcial (login já excluído) termina a limpeza',async()=>{
 const {server,t}=fake({noLogin:true});
 assert.equal((await excluirConvite(server,ADMIN,PEND)).status,200);
 assert.ok(!t.valorum_profiles.some(p=>p.user_id===PEND));
});
