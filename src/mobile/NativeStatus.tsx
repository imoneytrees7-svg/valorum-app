import {useEffect,useState} from 'react';
import {Capacitor} from '@capacitor/core';
import {Network} from '@capacitor/network';
export default function NativeStatus(){
 const [online,setOnline]=useState(navigator.onLine);
 // T-0022 F1: só no aplicativo nativo o aviso do plugin é repassado à janela (useOffline escuta online/offline).
 // Na web o plugin já escuta esses eventos da janela: repassar criaria recursão infinita.
 useEffect(()=>{let disposed=false;const listener=Network.addListener('networkStatusChange',s=>{if(!disposed){setOnline(s.connected);if(Capacitor.isNativePlatform())window.dispatchEvent(new Event(s.connected?'online':'offline'));}});void Network.getStatus().then(s=>{if(!disposed)setOnline(s.connected);});return()=>{disposed=true;void listener.then(h=>h.remove());};},[]);
 return online?null:<div className="mobile-connectivity" role="status">Sem conexão. Alterações ficam neste dispositivo até a sincronização.</div>;
}
