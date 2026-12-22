// Painel do administrador: botão "Excluir convite" só para convite ainda não aceito; pede confirmação; chama a função.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const g=globalThis as any;const dom=g.__dom;
g.fetch=async()=>{throw Error('rede não deve ser usada');};
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {supabase}=await import('../src/lib/supabaseClient');
const {default:AccountPanel}=await import('../src/auth/AccountPanel');
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms));

let accounts=[
 {user_id:'u-pend',email:'pendente@example.com',username:null,registration_source:'invitation',access_type:'invitation',enabled:true,created_at:'2026-12-20'},
 {user_id:'u-ativo',email:'ativo@example.com',username:'ativo',registration_source:'invitation',access_type:'invitation',enabled:true,created_at:'2026-12-10'},
 {user_id:'u-compra',email:'compra@example.com',username:null,registration_source:'purchase',access_type:'purchase',enabled:true,created_at:'2026-12-09'},
];
const calls:any[]=[];
const invoke=async(_n:string,{body}:{body:any})=>{calls.push(body);
 if(body.action==='list')return {data:{accounts,total:accounts.length},error:null};
 if(body.action==='requests')return {data:{requests:[]},error:null};
 if(body.action==='delete_invite'){const a=accounts.find(x=>x.user_id===body.user_id)!;accounts=accounts.filter(x=>x!==a);return {data:{deleted:true,email:a.email},error:null};}
 return {data:{error:'Operação inválida'},error:null};};
Object.defineProperty(supabase,'functions',{value:{invoke},configurable:true});

test('Excluir convite: só no convite pendente, com confirmação, e a lista atualiza',async()=>{
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>{root.render(<AccountPanel/>);});await act(async()=>{await pause(50);});
 const rows=()=>[...document.querySelectorAll('tbody tr')] as HTMLElement[];
 const btn=(email:string)=>rows().find(r=>r.textContent!.includes(email))?.querySelector('button');
 assert.equal(rows().length,3);
 assert.ok(btn('pendente@example.com'),'sem botão no convite pendente');
 assert.equal(btn('ativo@example.com'),null,'conta ativa não pode ter botão');
 assert.equal(btn('compra@example.com'),null,'cadastro de compra não pode ter botão');
 // Cancelar a confirmação não chama nada.
 let asked='';dom.window.confirm=(m:string)=>{asked=m;return false;};g.confirm=dom.window.confirm;
 await act(async()=>{btn('pendente@example.com')!.click();await pause(20);});
 assert.match(asked,/pendente@example\.com/);assert.ok(!calls.some(c=>c.action==='delete_invite'));
 g.confirm=dom.window.confirm=()=>true;
 await act(async()=>{btn('pendente@example.com')!.click();await pause(50);});
 assert.deepEqual(calls.find(c=>c.action==='delete_invite'),{action:'delete_invite',user_id:'u-pend'});
 assert.equal(rows().length,2);assert.ok(!document.body.textContent!.includes('pendente@example.com')||/excluído/.test(document.body.textContent!));
 assert.match(document.querySelector('[role=status]')!.textContent!,/Convite de pendente@example\.com excluído/);
 await act(async()=>{root.unmount();});
});
