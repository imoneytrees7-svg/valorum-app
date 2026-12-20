import {Capacitor} from '@capacitor/core';
export const PUBLIC_SITE='https://www.valorumdash.com.br';
// Produção (web 25/10) usa location.origin no e-mail de confirmação do cadastro.
// No app nativo a origem é a do WebView (ex.: https://localhost), que não serve como
// destino do link; por isso o domínio público continua sendo usado ali.
export function signupRedirectFor(origin:string,native:boolean):string{
 if(native)return PUBLIC_SITE;
 return /^https?:\/\/[^/]+$/i.test(origin)?origin:PUBLIC_SITE;
}
export function signupRedirect():string{return signupRedirectFor(location.origin,Capacitor.isNativePlatform());}
