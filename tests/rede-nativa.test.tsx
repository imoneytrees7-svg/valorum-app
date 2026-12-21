// T-0022 F1: no aplicativo nativo, a mudança de rede do plugin chega ao aviso e ao App (useOffline).
// Plataforma e plugin nativos simulados em tests/setup/nativo.mjs (pré-carregado).
import {test} from 'node:test';
import assert from 'node:assert/strict';
const rede=(globalThis as any).__rede as {ouvintes:()=>number;mudar:(connected:boolean)=>void};
const React=await import('react');
const act=React.act;
const {createRoot}=await import('react-dom/client');
const {Capacitor}=await import('@capacitor/core');
const {unlock}=await import('../src/auth/vault');
const {useOffline}=await import('../src/offline/useOffline');
const {default:NativeStatus}=await import('../src/mobile/NativeStatus');
const profile={user_id:'native-user',email:'native@example.test',username:'ana',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'};
await unlock(profile.email,'senha-1',profile);
localStorage.setItem('valorum-auto-'+profile.user_id,'false');
const settle=async(check:()=>boolean,label:string)=>{for(let i=0;i<100;i++){if(check())return;await act(async()=>{await new Promise(r=>setTimeout(r,10));});}assert.fail('tempo esgotado: '+label);};
function Probe(){const {online}=useOffline();return <><NativeStatus/><p id="probe">{online?'com rede':'sem rede'}</p></>;}

test('nativo: a mudança de rede do plugin chega ao aviso e ao useOffline',async()=>{
 assert.equal(Capacitor.isNativePlatform(),true);
 const root=createRoot(document.getElementById('root')!);
 await act(async()=>{root.render(<Probe/>);});
 await settle(()=>rede.ouvintes()===1,'ouvinte registrado');
 const probe=()=>document.getElementById('probe')!.textContent;
 assert.equal(probe(),'com rede');
 await act(async()=>{rede.mudar(false);});
 await settle(()=>probe()==='sem rede'&&!!document.querySelector('.mobile-connectivity'),'sem rede no app e no aviso');
 await act(async()=>{rede.mudar(true);});
 await settle(()=>probe()==='com rede'&&!document.querySelector('.mobile-connectivity'),'rede de volta');
 await act(async()=>{root.unmount();});
});
