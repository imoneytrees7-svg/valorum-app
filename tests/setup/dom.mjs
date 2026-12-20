// Pré-carregado com --import antes do teste da casca (shell.test): o react-dom decide no carregamento
// se há DOM, então window/document precisam existir antes de qualquer import do React.
import 'fake-indexeddb/auto'; // antes de existir window, para registrar indexedDB em globalThis
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'https://www.valorumdash.com.br/'});
const g=globalThis;
g.window=dom.window;g.document=dom.window.document;g.IS_REACT_ACT_ENVIRONMENT=true;
for(const k of ['HTMLElement','HTMLInputElement','HTMLSelectElement','Element','Node','Event','KeyboardEvent','MouseEvent','HashChangeEvent','localStorage','sessionStorage','getComputedStyle'])g[k]=dom.window[k];
dom.window.Element.prototype.scrollIntoView=function(){};
g.__clipboard={text:''};
Object.defineProperty(g,'navigator',{value:{userAgent:'jsdom',onLine:false,locks:{request:async(...a)=>a.at(-1)()},clipboard:{writeText:async t=>{g.__clipboard.text=t;}}},configurable:true});
g.__dom=dom;
