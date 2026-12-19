import {useEffect,useState} from 'react';
import {LayoutDashboard,Calendar,BarChart3,Settings} from 'lucide-react';
import type {MonthRecord} from '../lib/types';
import type {BizMonthRecord} from '../lib/bizTypes';
type Env='pessoal'|'empresarial';
type Props={env:Env;onEnvChange:(e:Env)=>void;months:MonthRecord[];bizMonths:BizMonthRecord[];activeView:string;onSelect:(v:string)=>void};
export default function Sidebar({env,onEnvChange,months,bizMonths,activeView,onSelect}:Props){
 const [panel,setPanel]=useState<'months'|'settings'|null>(null);
 useEffect(()=>{const back=()=>{setPanel(null);onSelect(env==='pessoal'?'dashboard':'biz_dashboard');window.scrollTo({top:0});};window.addEventListener('valorum:back',back);return()=>window.removeEventListener('valorum:back',back);},[env,onSelect]);
 const home=env==='pessoal'?'dashboard':'biz_dashboard';
 const choose=(v:string)=>{onSelect(v);setPanel(null);window.scrollTo({top:0});};
 return <>
 {panel&&<section className="mobile-menu" aria-label={panel==='months'?'Escolher mês':'Configurações de navegação'}>
 <button onClick={()=>setPanel(null)}>Fechar</button>
 {panel==='months'?<label>Mês<select value={activeView} onChange={e=>choose(e.target.value)}><option value={home}>Selecione um mês</option>{(env==='pessoal'?months:bizMonths).map(m=><option key={m.month_key} value={env==='pessoal'?m.month_key:`biz_${m.month_key}`}>{m.label} de {m.year}</option>)}</select></label>:<><label>Ambiente<select value={env} onChange={e=>onEnvChange(e.target.value as Env)}><option value="pessoal">Pessoal</option><option value="empresarial">Empresarial</option></select></label><p>Segurança e bloqueio da conta estão no início da tela.</p><button onClick={()=>{setPanel(null);document.querySelector('.account-bar')?.scrollIntoView();}}>Ir para minha conta</button></>}
 </section>}
 <nav className="mobile-nav" aria-label="Navegação principal">
 <button aria-current={activeView===home?'page':undefined} onClick={()=>choose(home)}><LayoutDashboard size={20}/>Resumo</button>
 <button aria-expanded={panel==='months'} onClick={()=>{setPanel(panel==='months'?null:'months');window.scrollTo({top:0});}}><Calendar size={20}/>Meses</button>
 <button disabled={env!=='pessoal'} aria-current={activeView==='audit'?'page':undefined} onClick={()=>choose('audit')}><BarChart3 size={20}/>Projeções</button>
 <button aria-expanded={panel==='settings'} onClick={()=>{setPanel(panel==='settings'?null:'settings');window.scrollTo({top:0});}}><Settings size={20}/>Conta</button>
 </nav></>;
}
