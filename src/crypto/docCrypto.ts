// Cifragem dos documentos sincronizados com `valorum_documents` (D-009).
// Formato do `payload` no servidor: {"valorum_e2ee":1,"iv":"<b64>","ct":"<b64>"}.
// AAD = "valorum-doc:v1|<user_id>|<kind>|<month_key>": um documento copiado para
// outro mês, outro tipo ou outra conta deixa de abrir.
import {toBase64,fromBase64,base64Length} from './encoding';

export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const IV_BYTES = 12, TAG_BYTES = 16;
const encoder = new TextEncoder();
export type EncryptedDocument = {valorum_e2ee: 1; iv: string; ct: string};

const aad = (userId: string, kind: string, monthKey: string) => {
  if (!userId || !kind || !monthKey) throw Error('Documento sem usuário, tipo ou mês; sincronização interrompida.');
  return encoder.encode(`valorum-doc:v1|${userId}|${kind}|${monthKey}`);
};
/** Verdadeiro quando o payload traz o marcador de cifragem (mesmo que malformado). */
export function isEncryptedDocument(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && 'valorum_e2ee' in value;
}
export async function encryptDocument(dataKey: CryptoKey, userId: string, kind: string, monthKey: string, value: unknown): Promise<EncryptedDocument> {
  const plaintext = encoder.encode(JSON.stringify(value));
  if (plaintext.length > MAX_DOCUMENT_BYTES) throw Error('Documento maior que 5 MB; sincronização interrompida.');
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: aad(userId, kind, monthKey)}, dataKey, plaintext);
  return {valorum_e2ee: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct))};
}
export async function decryptDocument(dataKey: CryptoKey, userId: string, kind: string, monthKey: string, value: unknown): Promise<unknown> {
  const where = `${kind}/${monthKey}`;
  const bad = `Registro cifrado da nuvem em formato inválido (${where}). Sincronização interrompida; nada foi sobrescrito.`;
  if (!isEncryptedDocument(value)) throw Error(bad);
  const d = value as Record<string, unknown>;
  if (Object.keys(d).sort().join() !== 'ct,iv,valorum_e2ee' || d.valorum_e2ee !== 1 || typeof d.iv !== 'string' || d.iv.length !== base64Length(IV_BYTES) || typeof d.ct !== 'string' || d.ct.length > base64Length(MAX_DOCUMENT_BYTES + TAG_BYTES)) throw Error(bad);
  const iv = fromBase64(d.iv, bad), ct = fromBase64(d.ct, bad);
  if (iv.length !== IV_BYTES || ct.length < TAG_BYTES) throw Error(bad);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({name: 'AES-GCM', iv, additionalData: aad(userId, kind, monthKey)}, dataKey, ct);
  } catch {
    throw Error(`Não foi possível decifrar um registro da nuvem (${where}). Ele pode ter sido alterado ou pertencer a outra chave. Sincronização interrompida; nada foi sobrescrito.`);
  }
  // M4: conteúdo que decifra mas não é JSON válido vira a mesma mensagem padronizada.
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(plaintext)); }
  catch { throw Error(`Registro cifrado da nuvem com conteúdo inválido (${where}). Sincronização interrompida; nada foi sobrescrito.`); }
}
