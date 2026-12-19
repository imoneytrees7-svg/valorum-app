import {useEffect,useState} from 'react';
import {Network} from '@capacitor/network';
export default function NativeStatus(){
 const [online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{let disposed=false;const listener=Network.addListener('networkStatusChange',s=>{if(!disposed){setOnline(s.connected);window.dispatchEvent(new Event(s.connected?'online':'offline'));}});void Network.getStatus().then(s=>{if(!disposed)setOnline(s.connected);});return()=>{disposed=true;void listener.then(h=>h.remove());};},[]);
 return online?null:<div className="mobile-connectivity" role="status">Sem conexão. Alterações ficam neste dispositivo até a sincronização.</div>;
}
