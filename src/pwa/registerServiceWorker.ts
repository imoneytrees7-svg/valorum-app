// Produção (web 25/10): registra /sw.js no evento load. O app nativo (Capacitor) já
// embarca os arquivos e não registra service worker (ver MOBILE_README).
type Env={native:boolean;hasServiceWorker:boolean;addLoad:(fn:()=>void)=>void;register:(url:string)=>Promise<unknown>;warn:(message:string)=>void};
export function registerServiceWorker(env:Env):boolean{
 if(env.native||!env.hasServiceWorker)return false;
 env.addLoad(()=>{env.register('/sw.js').catch(()=>env.warn('Cache offline indisponível; mantenha o servidor local aberto.'));});
 return true;
}
