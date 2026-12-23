// T-0046: intro do painel — uma vez por sessão, nunca com "reduzir movimento", pula com tecla ou toque.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const g=globalThis as any;const dom=g.__dom;
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {default:IntroPainel,deveMostrarIntro,INTRO_CHAVE}=await import('../src/components/shell/IntroPainel');

const mm=(reduz:boolean)=>(q:string)=>({matches:reduz&&q.includes('reduce')});
const st=(v:string|null)=>({getItem:(k:string)=>k===INTRO_CHAVE?v:null});

test('mostra na primeira entrada da sessão, sem preferência de movimento reduzido',()=>{
 assert.equal(deveMostrarIntro({storage:st(null),matchMedia:mm(false)}),true);
});
test('não repete na mesma sessão',()=>{
 assert.equal(deveMostrarIntro({storage:st('1'),matchMedia:mm(false)}),false);
});
test('não mostra com reduzir movimento',()=>{
 assert.equal(deveMostrarIntro({storage:st(null),matchMedia:mm(true)}),false);
});
test('sem matchMedia ou sem armazenamento (ou se der erro), não mostra',()=>{
 assert.equal(deveMostrarIntro({storage:st(null),matchMedia:null}),false);
 assert.equal(deveMostrarIntro({storage:null,matchMedia:mm(false)}),false);
 assert.equal(deveMostrarIntro({storage:{getItem:()=>{throw Error('bloqueado');}},matchMedia:mm(false)}),false);
});

test('marca a sessão, é decorativa, pula com tecla e com toque, e limpa a classe da cascata',async()=>{
 sessionStorage.clear();
 const box=document.createElement('div');document.body.append(box);
 const root=createRoot(box);
 let fim=0;
 await act(async()=>root.render(<IntroPainel onFim={()=>{fim++;}}/>));
 assert.equal(sessionStorage.getItem(INTRO_CHAVE),'1');
 const el=box.querySelector('.v-intro')!;
 assert.equal(el.getAttribute('aria-hidden'),'true');
 assert.equal(el.textContent,'VALORUMCONTROLE FINANCEIRO','só a marca e "Controle financeiro"');
 assert.doesNotMatch(el.textContent||'',/sincroniz/i,'não pode dizer que sincroniza');
 assert.ok(document.documentElement.classList.contains('v-intro-on'));
 await act(async()=>{window.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape'}));});
 assert.equal(fim,1);
 await act(async()=>{el.dispatchEvent(new dom.window.Event('pointerdown',{bubbles:true}));});
 assert.equal(fim,1,'pointerdown sozinho não pula');
 await act(async()=>{el.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));});
 assert.equal(fim,2);
 await act(async()=>root.unmount());
 assert.ok(!document.documentElement.classList.contains('v-intro-on'),'pulou antes do fim: classe sai na hora');
 box.remove();
});
