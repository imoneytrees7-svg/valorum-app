// Ponte nativa Android simulada, pré-carregada antes de @capacitor/core (a plataforma é decidida no carregamento).
// Só o plugin Network existe; globalThis.__rede muda a conexão como o sistema faria.
import './dom.mjs';
let connected=true;const listeners=new Map();let id=0;
Object.defineProperty(navigator,'onLine',{get:()=>connected,configurable:true});
globalThis.androidBridge={};
globalThis.Capacitor={
 PluginHeaders:[{name:'Network',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'callback'},{name:'getStatus',rtype:'promise'}]}],
 nativePromise:async()=>({connected,connectionType:'wifi'}),
 nativeCallback:(_plugin,method,options,callback)=>{if(method==='addListener'){listeners.set(String(++id),callback);return String(id);}listeners.delete(options.callbackId);return options.callbackId;},
};
globalThis.__rede={ouvintes:()=>listeners.size,mudar:value=>{connected=value;for(const fn of listeners.values())fn({connected:value,connectionType:value?'wifi':'none'});}};
