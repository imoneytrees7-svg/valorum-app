// Lista todos os documentos da conta em `valorum_documents` (todos os tipos), sem decifrar.
// Usado antes de criar ou restaurar uma chave (C2): se houver qualquer documento cifrado,
// uma chave nova não pode ser criada. Falha de rede lança erro (e bloqueia a criação).
import {supabase,source,apiKey} from '../lib/supabaseClient';

export type RemoteDocument = {kind: string; month_key: string; payload: unknown};
export type DocumentLister = (userId: string) => Promise<RemoteDocument[]>;

const failed = 'Não foi possível conferir os dados da sua conta na nuvem. Nada foi alterado; tente novamente com internet.';

export const listRemoteDocuments: DocumentLister = async userId => {
  const {data: {session}} = await supabase.auth.getSession();
  if (!session || session.user.id !== userId) throw Error('Entre novamente com internet. Nada foi alterado.');
  const out: RemoteDocument[] = [];
  for (let offset = 0; ; offset += 500) {
    const params = new URLSearchParams({user_id: 'eq.' + userId, select: 'kind,month_key,payload', order: 'kind.asc,month_key.asc', limit: '500', offset: String(offset)});
    let rows: unknown;
    try {
      const response = await fetch(`${source}/rest/v1/valorum_documents?${params}`, {headers: {apikey: apiKey, Authorization: `Bearer ${session.access_token}`}, signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw Error(String(response.status));
      rows = await response.json();
    } catch { throw Error(failed); }
    if (!Array.isArray(rows)) throw Error(failed);
    for (const r of rows as RemoteDocument[]) {
      if (typeof r?.kind !== 'string' || typeof r.month_key !== 'string') throw Error(failed);
      out.push({kind: r.kind, month_key: r.month_key, payload: r.payload});
    }
    if (rows.length < 500) return out;
  }
};
