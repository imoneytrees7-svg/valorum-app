import {defaultDataForMonth} from '../src/lib/types';
const data=defaultDataForMonth('setembro',true);
data.entradas=[{id:'salary',item:'Salário',real:4500,previsto:0},{id:'one-off',item:'FGTS',real:2100,previsto:0}];
data.saidasFixos=[{id:'fixed',item:'Despesa fixa de teste',real:1900.11,previsto:1900.11}];
data.saidasVariaveis=[{id:'variable',item:'Despesa variável de teste',real:1821,previsto:1821}];
data.investRF=[{id:'assets',item:'Carteira de teste',real:3006,previsto:0}];
data.investRV=[];
data.parcelamentos=[{id:'installment',item:'Informativo de teste',real:0,previsto:100}];
export default {schemaVersion:1,source:'test',tables:{months:[{id:'test-month',month_key:'setembro',label:'Setembro',year:2026,active:true,data}],checklist_state:[],biz_months:[],biz_kpis:[]}};
