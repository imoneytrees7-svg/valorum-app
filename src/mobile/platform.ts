import {Capacitor} from '@capacitor/core';
import {Browser} from '@capacitor/browser';
import {Filesystem,Directory,Encoding} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';
export async function openExternal(raw:string){const url=new URL(raw);if(url.protocol!=='https:')throw Error('Endereço não permitido.');if(Capacitor.isNativePlatform())await Browser.open({url:url.href});else window.open(url.href,'_blank','noopener,noreferrer');}
export async function exportJson(value:unknown,name:string){
 if(Capacitor.isNativePlatform()){
 const path='exports/'+name.replace(/[^a-zA-Z0-9._-]/g,'_');
 await Filesystem.writeFile({path,data:JSON.stringify(value,null,2),directory:Directory.Cache,encoding:Encoding.UTF8,recursive:true});
 try{const file=await Filesystem.getUri({path,directory:Directory.Cache});await Share.share({title:'Backup Valorum',files:[file.uri]});}finally{await Filesystem.deleteFile({path,directory:Directory.Cache}).catch(()=>{});}
 return;
 }
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
