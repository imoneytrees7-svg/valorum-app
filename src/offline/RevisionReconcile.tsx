import {useState} from 'react';
import type {Table} from './store';

/** Dados do aviso de revisão (vêm de RevisionRollback). */
export type RollbackInfo={table:Table;monthKey:string;rev:number;known:number;remoteUpdatedAt?:string};
const TABLE_LABEL:Record<Table,string>={months:'Mês pessoal',checklist_state:'Checklist do mês',biz_months:'Mês da empresa',biz_kpis:'Indicadores da empresa'};
const when=(iso?:string)=>{if(!iso)return 'não informada';const d=new Date(iso);return Number.isNaN(d.getTime())?'não informada':d.toLocaleString('pt-BR');};

/**
 * T-0018 (M-B): reconciliação de UM mês quando a nuvem devolve uma revisão menor que a já vista.
 * Padrão: manter a versão deste aparelho (nunca aceita o rollback). Aceitar a versão da nuvem exige
 * digitar o mês; o botão só habilita com o mês certo e a função de sincronização confere de novo.
 */
export function RevisionReconcilePrompt({rollback,localChangedAt,onKeep,onAccept}:{rollback:RollbackInfo;localChangedAt?:string;onKeep:()=>Promise<void>;onAccept:(typedMonth:string)=>Promise<void>}){
 const [typed,setTyped]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Não foi possível concluir.');}finally{setBusy(false);}};
 const matches=typed.trim()===rollback.monthKey;
 const titleId='revision-reconcile-'+rollback.table+'-'+rollback.monthKey;
 return <section role="region" aria-labelledby={titleId} className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
  <h3 id={titleId} className="text-sm font-semibold">A nuvem devolveu uma versão mais antiga de {rollback.monthKey}</h3>
  <p className="my-2">Este aparelho já tinha visto uma versão mais nova desse mês. Isso acontece quando o mês é apagado e criado de novo, mas também pode ser uma tentativa de voltar seus dados para uma versão anterior. A sincronização está pausada e nada foi sobrescrito.</p>
  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
   <dt>Registro</dt><dd>{TABLE_LABEL[rollback.table]} · {rollback.monthKey}</dd>
   <dt>Revisão na nuvem</dt><dd>{rollback.rev}</dd>
   <dt>Revisão já vista neste aparelho</dt><dd>{rollback.known}</dd>
   <dt>Data da versão da nuvem</dt><dd>{when(rollback.remoteUpdatedAt)} (informada pelo servidor; a criptografia não confere essa data)</dd>
   <dt>Última alteração neste aparelho</dt><dd>{when(localChangedAt)}</dd>
  </dl>
  <div className="mt-3">
   <button type="button" className="offline-btn" disabled={busy} onClick={()=>void run(onKeep)}>{busy?'Aguarde…':'Manter a versão deste aparelho (recomendado)'}</button>
   <p className="mt-1">Grava na nuvem a versão deste aparelho, cifrada, como uma revisão nova. A versão antiga da nuvem não é aceita.</p>
  </div>
  <details className="mt-3"><summary>Aceitar a versão da nuvem</summary>
   <p className="my-2" role="note"><strong>Atenção:</strong> o valor deste aparelho para {rollback.monthKey} será substituído pela versão da nuvem. A versão atual fica guardada no histórico deste aparelho. Só aceite se você sabe que esse mês foi apagado e criado de novo. Se alguém pediu que você aceite, desconfie: na dúvida, mantenha a versão deste aparelho.</p>
   <label>Para confirmar, digite o mês ({rollback.monthKey})<input value={typed} onChange={e=>setTyped(e.target.value)} disabled={busy} autoComplete="off" spellCheck={false} inputMode="numeric" placeholder={rollback.monthKey} aria-invalid={typed.length>=rollback.monthKey.length&&!matches}/></label>
   <button type="button" className="offline-btn" disabled={busy||!matches} onClick={()=>void run(()=>onAccept(typed))}>Aceitar a versão da nuvem</button>
  </details>
  {error&&<p role="alert" className="mt-2 text-rose-800">{error}</p>}
 </section>;
}
