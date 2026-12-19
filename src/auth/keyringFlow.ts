// Fluxos da chave de dados (D-009) ligados ao Supabase Auth.
// O keyring fica em `user_metadata.valorum_keyring`. A DEK aberta vai só para a
// memória, no contexto do cofre (`attachDataKey`).
import {createKeyring,openWithPassword,openWithRecoveryCode,rewrapPassword,sameDataKey,validateKeyring,KeyringLocked,type Keyring} from '../crypto/keyring';
import {attachDataKey,dataKey} from './vault';

export type AuthUser = {id: string; user_metadata?: Record<string, unknown> | null};
type AuthResult = {data: {user: AuthUser | null}; error: unknown};
/** Subconjunto do cliente Supabase usado aqui (permite testes sem rede). */
export type KeyringClient = {auth: {
  getUser(): Promise<AuthResult>;
  updateUser(attributes: {password?: string; data?: Record<string, unknown>}): Promise<AuthResult>;
}};
export type KeyringOutcome = {status: 'opened'} | {status: 'created'; recoveryCode: string};
export {KeyringLocked};

const saveError = 'Não foi possível salvar a chave de criptografia na sua conta. Nada foi sincronizado; tente novamente.';
/** Keyring gravado na conta, ou undefined se a conta ainda não tem um. Formato inválido lança erro (nunca é substituído). */
export function readKeyring(user: AuthUser): Keyring | undefined {
  const value = user.user_metadata?.valorum_keyring;
  if (value === undefined || value === null) return undefined;
  validateKeyring(value);
  return value;
}
const sameKeyring = (a: unknown, b: Keyring) => {
  // O servidor guarda user_metadata em jsonb, que pode reordenar as chaves; compara os campos.
  const x = a as Keyring | undefined;
  return !!x && x.pw?.wrapped === b.pw.wrapped && x.rc?.wrapped === b.rc.wrapped && x.pw?.salt === b.pw.salt && x.rc?.salt === b.rc.salt;
};

/**
 * Login online: abre o keyring com a senha ou, na primeira vez, cria um (DEK + código
 * de recuperação) antes de qualquer sincronização. Lança KeyringLocked se a senha
 * não abre o keyring (ex.: senha redefinida por e-mail) — a interface pede o código.
 */
export async function establishKeyring(client: KeyringClient, user: AuthUser, password: string): Promise<KeyringOutcome> {
  const existing = readKeyring(user);
  if (existing) { attachDataKey(await openWithPassword(existing, user.id, password), user.id); return {status: 'opened'}; }
  const created = await createKeyring(user.id, password);
  const saved = await client.auth.updateUser({data: {valorum_keyring: created.keyring}});
  if (saved.error) throw Error(saveError);
  // Confere o que ficou no servidor: outro aparelho pode ter criado um keyring ao mesmo tempo.
  const fresh = await client.auth.getUser();
  if (fresh.error || !fresh.data.user || fresh.data.user.id !== user.id) throw Error(saveError);
  const stored = fresh.data.user.user_metadata?.valorum_keyring;
  if (!sameKeyring(stored, created.keyring)) {
    attachDataKey(await openWithPassword(stored, user.id, password), user.id);
    return {status: 'opened'};
  }
  attachDataKey(created.dataKey, user.id);
  return {status: 'created', recoveryCode: created.recoveryCode};
}

/**
 * Depois de uma redefinição de senha: abre a DEK com o código de recuperação (ou com a
 * senha anterior, se a pessoa a informou) e grava uma nova cópia `pw` com a senha nova.
 * Os documentos não são re-cifrados.
 */
export async function repairKeyring(client: KeyringClient, user: AuthUser, secret: {recoveryCode: string} | {oldPassword: string}, newPassword: string) {
  const existing = readKeyring(user);
  if (!existing) throw Error('Esta conta ainda não tem chave de criptografia; entre normalmente para criá-la.');
  const key = 'recoveryCode' in secret ? await openWithRecoveryCode(existing, user.id, secret.recoveryCode) : await openWithPassword(existing, user.id, secret.oldPassword);
  const keyring = await rewrapPassword(existing, user.id, key, newPassword);
  const saved = await client.auth.updateUser({data: {valorum_keyring: keyring}});
  if (saved.error) throw Error(saveError);
  attachDataKey(key, user.id);
}

/**
 * Troca de senha: prepara o keyring re-cifrado para ir no MESMO updateUser da senha.
 * `user` deve ser o usuário recém-autenticado com a senha atual (metadados frescos).
 * Retorna undefined se a conta ainda não tem keyring (será criado no próximo login).
 */
export async function prepareKeyringForPasswordChange(user: AuthUser, currentPassword: string, newPassword: string) {
  const existing = readKeyring(user);
  if (!existing) return undefined;
  let key: CryptoKey;
  try { key = await openWithPassword(existing, user.id, currentPassword); }
  catch (error) {
    if (error instanceof KeyringLocked) throw Error('A chave de criptografia da conta não abre com a senha atual. Saia e entre de novo para atualizá-la antes de trocar a senha.');
    throw error;
  }
  const memory = dataKey();
  if (memory && !(await sameDataKey(memory, key))) throw Error('A chave de criptografia deste aparelho difere da conta. Saia e entre de novo antes de trocar a senha.');
  return {keyring: await rewrapPassword(existing, user.id, key, newPassword), dataKey: key};
}
