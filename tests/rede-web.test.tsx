// T-0022 F1: na web, o aviso de conexão usa o plugin Network real (implementação web), que escuta online/offline da janela.
import {test} from 'node:test';
import assert from 'node:assert/strict';
const dom=(globalThis as any).__dom;
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {Capacitor}=await import('@capacitor/core');
const {default:NativeStatus}=await import('../src/mobile/NativeStatus');
const settle=async(check:()=>boolean,label:string)=>{for(let i=0;i<100;i++){if(check())return;await act(async()=>{await new Promise(r=>setTimeout(r,10));});}assert.fail('tempo esgotado: '+label);};

test('web: cair e voltar a internet atualiza o aviso, sem laço de eventos',async()=>{
 assert.equal(Capacitor.isNativePlatform(),false);
 let online=true;Object.defineProperty(window.navigator,'onLine',{get:()=>online,configurable:true});Object.defineProperty(navigator,'onLine',{get:()=>online,configurable:true});
 const seen:string[]=[],errors:string[]=[];
 const on=()=>seen.push('online'),off=()=>seen.push('offline');
 window.addEventListener('online',on);window.addEventListener('offline',off);
 dom.window.addEventListener('error',(e:any)=>{errors.push(e.message);e.preventDefault();});
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>{root.render(React.createElement(NativeStatus));});
 // Dá tempo de o plugin (carregado sob demanda) registrar os próprios eventos.
 await act(async()=>{await new Promise(r=>setTimeout(r,200));});
 const banner=()=>document.querySelector('.mobile-connectivity');
 assert.equal(banner(),null);
 online=false;await act(async()=>{window.dispatchEvent(new dom.window.Event('offline'));});
 await settle(()=>!!banner(),'aviso de sem conexão');
 online=true;await act(async()=>{window.dispatchEvent(new dom.window.Event('online'));});
 await settle(()=>!banner(),'aviso retirado');
 assert.deepEqual(seen,['offline','online'],'um evento por mudança');assert.deepEqual(errors,[]);
 await act(async()=>{root.unmount();});
});
