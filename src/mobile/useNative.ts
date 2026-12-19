import {useEffect,useRef} from 'react';
import {Capacitor} from '@capacitor/core';
import {App} from '@capacitor/app';
import {Keyboard} from '@capacitor/keyboard';
import {openExternal} from './platform';
export function invitationFromUrl(raw:string):string{
 try{const url=new URL(raw);if(url.origin!=='https://www.valorumdash.com.br'||url.pathname!=='/')return '';const code=new URLSearchParams(url.hash.slice(1)).get('invite')||'';return /^[a-f0-9]{32,256}$/i.test(code)?code:'';}catch{return '';}
}
export default function useNative(onInvite:(code:string)=>void){
 const callback=useRef(onInvite);callback.current=onInvite;
 useEffect(()=>{
  if(!Capacitor.isNativePlatform())return;
  let active=true;
  const receive=(url:string)=>{const code=invitationFromUrl(url);if(active&&code)callback.current(code);};
  const handles=[App.addListener('appUrlOpen',({url})=>receive(url)),App.addListener('backButton',()=>window.dispatchEvent(new Event('valorum:back'))),Keyboard.addListener('keyboardWillShow',()=>document.body.classList.add('keyboard-open')),Keyboard.addListener('keyboardWillHide',()=>document.body.classList.remove('keyboard-open'))];
  void App.getLaunchUrl().then(r=>{if(r)receive(r.url);});
  const links=(e:MouseEvent)=>{const link=(e.target as Element).closest?.('a[href]') as HTMLAnchorElement|null;if(link?.href.startsWith('https:')){e.preventDefault();void openExternal(link.href).catch(()=>{});}};
  document.addEventListener('click',links);
  return()=>{active=false;document.removeEventListener('click',links);void Promise.all(handles).then(h=>h.forEach(x=>void x.remove()));};
 // The callback only uses React state setters; register native listeners once.
 },[]);
}
