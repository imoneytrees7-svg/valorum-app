// Fluxos da chave de dados (D-009) ligados ao Supabase Auth. Rodada 2 de T-0011.
// O keyring fica em `user_metadata.valorum_keyring`; o estado da migração, cifrado com a
// DEK, em `user_metadata.valorum_e2ee_state`. A DEK aberta vai só para a memória, não
// extraível (`attachDataKey`). O cofre local guarda uma cópia do keyring já aberto, que o
// servidor não consegue alterar, e as marcas de código não confirmado e migração concluída.
import {createKeyring,openWithPassword,openWithSecret,rewrapPassword,rewrapRecovery,keyMatchesCheck,validateKeyring,sealMigrationState,openMigrationState,KeyringLocked,type Keyring,type KeySecret} from '../crypto/keyring';
import {isEncryptedDocument,decryptDocument} from '../crypto/docCrypto';
import {E2EE_SYNC} from '../crypto/e2eeConfig';
import {attachDataKey,dataKey,account,legacyAllowed,e2eeLocal,updateE2eeLocal,changeVaultPassword} from './vault';
import {validateNewPassword} from './passwordPolicy';
import type {DocumentLister,RemoteDocument} from '../offline/remoteDocuments';

export type AuthUser = {id: string; user_metadata?: Record<string, unknown> | null};
type AuthResult = {data: {user: AuthUser | null}; error: unknown};
/** Subconjunto do cliente Supabase usado aqui (permite testes sem rede). */
export type KeyringClient = {auth: {
  getUser(): Promise<AuthResult>;
  updateUser(attributes: {password?: string; data?: Record<string, unknown>}): Promise<AuthResult>;
}};
export type PasswordClient = {auth: KeyringClient['auth'] & {
  signInWithPassword(credentials: {email: string; password: string}): Promise<AuthResult>;
}};
export type KeyringOutcome = {status: 'opened'; recoveryUnconfirmed: boolean} | {status: 'created'; recoveryCode: string};
export {KeyringLocked};
/** A conta não tem keyring mas este aparelho tem cópia ('missing'), ou o keyring da conta abre outra DEK ('mismatch'). */
export class KeyringConflict extends Error {
  constructor(readonly reason: 'missing' | 'mismatch') {
    super(reason === 'missing'
      ? 'A chave de criptografia não foi encontrada na sua conta, mas este aparelho tem uma cópia dela. Nada foi alterado.'
      : 'A chave de criptografia da sua conta é diferente da que este aparelho conhece. Ela pode ter sido trocada. Nada foi sincronizado.');
  }
}

export const SAVE_ERROR = 'Não foi possível confirmar que a chave de criptografia foi salva na sua conta. Nenhum dado foi enviado à nuvem. Entre de novo: o app confere a chave e, se preciso, oferece um novo código de recuperação.';
export const ENCRYPTED_WITHOUT_KEY = 'A chave de criptografia da conta não foi encontrada, mas há dados cifrados na nuvem. Nada foi alterado; contate o suporte.';
export const LOCKED_FOR_CHANGE = 'A chave de criptografia da conta não abre com a senha atual. Isso acontece depois de uma redefinição de senha em que o código de recuperação não foi informado. Saia, entre de novo e informe o código de recuperação antes de trocar a senha.';
/** N1: textos da tela de bloqueio (KeyringBlockedPrompt). */
export const BLOCKED_ENCRYPTED = 'A chave de criptografia não foi encontrada na sua conta, mas há dados cifrados na nuvem. Nada foi alterado e nenhuma chave nova foi criada. Se você usa a Valorum em outro aparelho, entre por ele: o app oferece restaurar a chave na conta. Se não tiver outro aparelho, contate o suporte e tenha seu código de recuperação em mãos. Você pode tocar em "Continuar sem sincronizar" para usar o app só neste aparelho; nada vai para a nuvem até a chave ser resolvida.';
export const BLOCKED_UNVERIFIED = 'Não foi possível conferir os dados da sua conta na nuvem. Nada foi alterado e nenhuma chave foi criada. Confira a internet e toque em "Tentar de novo", ou em "Continuar sem sincronizar" para usar o app só neste aparelho; nada vai para a nuvem até a conferência dar certo.';
/**
 * N1: a conta não tem keyring e há documento cifrado na nuvem ('encrypted'), ou não foi possível
 * conferir a nuvem ('unverified'). Nada é criado; o login segue sem sincronização.
 */
export class KeyringBlocked extends Error {
  constructor(readonly reason: 'encrypted' | 'unverified') {
    super(reason === 'encrypted' ? ENCRYPTED_WITHOUT_KEY : BLOCKED_UNVERIFIED);
  }
}
const MISMATCH_MEMORY ='A chave de criptografia deste aparelho difere da chave da conta. Nada foi alterado. Saia e entre de novo antes de continuar.';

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
  return !!x && x.pw?.wrapped === b.pw.wrapped && x.rc?.wrapped === b.rc.wrapped && x.pw?.salt === b.pw.salt && x.rc?.salt === b.rc.salt && x.check?.ct === b.check.ct;
};
/** Estado da migração na abertura: ausente ou inválido conta como fechado (a sincronização confere de novo e para com erro se estiver adulterado). */
async function migrationOpen(key: CryptoKey, user: AuthUser) {
  try { return await openMigrationState(key, user.id, user.user_metadata?.valorum_e2ee_state); } catch { return false; }
}
/** Verdadeiro se todos os documentos cifrados da conta abrem com `key`. */
export async function allDocumentsOpen(key: CryptoKey, userId: string, docs: RemoteDocument[]) {
  for (const doc of docs) {
    if (!isEncryptedDocument(doc.payload)) continue;
    try { await decryptDocument(key, userId, doc.kind, doc.month_key, doc.payload); } catch { return false; }
  }
  return true;
}
/** Confere a DEK aberta contra a cópia local (C2), libera em memória e atualiza a cópia local. */
async function commitOpened(user: AuthUser, keyring: Keyring, key: CryptoKey) {
  const local = await e2eeLocal();
  if (local.keyring && !(await keyMatchesCheck(key, user.id, local.keyring))) throw new KeyringConflict('mismatch');
  attachDataKey(key, user.id, await migrationOpen(key, user));
  await updateE2eeLocal(l => ({...l, keyring}));
}
async function fetchUser(client: KeyringClient, userId: string, message: string) {
  let fresh: AuthResult;
  try { fresh = await client.auth.getUser(); } catch { throw Error(message); }
  if (fresh.error || !fresh.data.user || fresh.data.user.id !== userId) throw Error(message);
  return fresh.data.user;
}
async function confirmStored(client: KeyringClient, userId: string, keyring: Keyring, message = SAVE_ERROR) {
  const user = await fetchUser(client, userId, message);
  return {user, same: sameKeyring(user.user_metadata?.valorum_keyring, keyring)};
}
async function save(client: KeyringClient, data: Record<string, unknown>, message = SAVE_ERROR) {
  let saved: AuthResult;
  try { saved = await client.auth.updateUser({data}); } catch { throw Error(message); }
  if (saved.error) throw Error(message);
}

/**
 * Login online: abre o keyring com a senha ou, na primeira vez, cria um (DEK + código
 * de recuperação) antes de qualquer sincronização.
 * - KeyringLocked: a senha não abre (ex.: senha redefinida por e-mail) — a interface pede o código.
 * - KeyringConflict: keyring ausente com cópia local, ou keyring que abre outra DEK — nada é criado.
 * - KeyringBlocked: keyring ausente e há documento cifrado na nuvem ('encrypted') ou a consulta falhou ('unverified') — nada é criado.
 */
export async function establishKeyring(client: KeyringClient, listDocs: DocumentLister, user: AuthUser, password: string): Promise<KeyringOutcome> {
  const existing = readKeyring(user);
  if (existing) {
    await commitOpened(user, existing, await openWithPassword(existing, user.id, password));
    return {status: 'opened', recoveryUnconfirmed: !!(await e2eeLocal()).recoveryUnconfirmed};
  }
  const local = await e2eeLocal();
  if (local.keyring) throw new KeyringConflict('missing');
  // C2: nunca criar uma DEK nova se a conta já tem qualquer documento cifrado. Falha de rede também bloqueia.
  // N1: os dois casos lançam KeyringBlocked, que o login trata sem impedir o uso local.
  let docs: RemoteDocument[];
  try { docs = await listDocs(user.id); } catch { throw new KeyringBlocked('unverified'); }
  if (docs.some(d => isEncryptedDocument(d.payload))) throw new KeyringBlocked('encrypted');
  const created = await createKeyring(user.id, password);
  const state = await sealMigrationState(created.dataKey, user.id, true);
  // I3: a marca "código não confirmado" e a cópia local vêm ANTES de gravar na conta. Se a resposta
  // se perder ou o app fechar na tela do código, o próximo login oferece gerar um novo código.
  await updateE2eeLocal(l => ({...l, keyring: created.keyring, recoveryUnconfirmed: true}));
  await save(client, {valorum_keyring: created.keyring, valorum_e2ee_state: state});
  // Confere o que ficou no servidor: outro aparelho pode ter criado um keyring ao mesmo tempo.
  const fresh = await confirmStored(client, user.id, created.keyring);
  if (!fresh.same) {
    const stored = readKeyring(fresh.user);
    if (!stored) throw Error(SAVE_ERROR);
    const key = await openWithPassword(stored, user.id, password);
    attachDataKey(key, user.id, await migrationOpen(key, fresh.user));
    // O código mostrado é o do outro aparelho; este aparelho não tem código a confirmar.
    await updateE2eeLocal(l => ({...l, keyring: stored, recoveryUnconfirmed: false}));
    return {status: 'opened', recoveryUnconfirmed: false};
  }
  attachDataKey(created.dataKey, user.id, true);
  return {status: 'created', recoveryCode: created.recoveryCode};
}

/**
 * Depois de uma redefinição de senha: abre a DEK com o código de recuperação (ou com a
 * senha anterior, se a pessoa a informou) e grava uma nova cópia `pw` com a senha nova.
 * Os documentos não são re-cifrados.
 */
export async function repairKeyring(client: KeyringClient, user: AuthUser, secret: KeySecret, newPassword: string) {
  const existing = readKeyring(user);
  if (!existing) throw Error('Esta conta ainda não tem chave de criptografia; entre normalmente para criá-la.');
  const key = await openWithSecret(existing, user.id, secret);
  const local = await e2eeLocal();
  if (local.keyring && !(await keyMatchesCheck(key, user.id, local.keyring))) throw new KeyringConflict('mismatch');
  const keyring = await rewrapPassword(existing, user.id, secret, newPassword);
  await save(client, {valorum_keyring: keyring});
  attachDataKey(key, user.id, await migrationOpen(key, user));
  await updateE2eeLocal(l => ({...l, keyring}));
}

/**
 * Troca de senha: prepara o keyring re-cifrado para ir no MESMO updateUser da senha.
 * `user` deve ser o usuário recém-autenticado com a senha atual (metadados frescos).
 * Retorna undefined se a conta ainda não tem keyring (será criado no próximo login).
 */
export async function prepareKeyringForPasswordChange(user: AuthUser, currentPassword: string, newPassword: string) {
  const existing = readKeyring(user);
  if (!existing) return undefined;
  let keyring: Keyring;
  try { keyring = await rewrapPassword(existing, user.id, {password: currentPassword}, newPassword); }
  catch (error) { if (error instanceof KeyringLocked) throw Error(LOCKED_FOR_CHANGE); throw error; }
  const memory = dataKey();
  // I2: comparação pelo `check`, sem exportar a chave.
  if (memory && !(await keyMatchesCheck(memory, user.id, existing))) throw Error(MISMATCH_MEMORY);
  return {keyring, dataKey: memory ? undefined : await openWithPassword(existing, user.id, currentPassword)};
}

/** Troca de senha completa (usada por PasswordPanel): reautentica, re-cifra a cópia `pw` e envia tudo num único updateUser. */
export async function changeAccountPassword(client: PasswordClient, current: string, next: string) {
  validateNewPassword(next);
  const profile = account();
  const signed = await client.auth.signInWithPassword({email: profile.email, password: current});
  if (signed.error || !signed.data.user || signed.data.user.id !== profile.user_id) throw Error('Não foi possível confirmar sua senha atual.');
  // E2EE (D-009): a chave de dados é re-cifrada com a senha nova e vai no MESMO updateUser da senha.
  // Os documentos na nuvem não são re-cifrados.
  const prepared = E2EE_SYNC ? await prepareKeyringForPasswordChange(signed.data.user, current, next) : undefined;
  await changeVaultPassword(next, async () => {
    const result = await client.auth.updateUser(prepared ? {password: next, data: {valorum_keyring: prepared.keyring}} : {password: next});
    if (result.error) throw result.error;
  });
  if (prepared) {
    if (prepared.dataKey) attachDataKey(prepared.dataKey, profile.user_id, legacyAllowed());
    await updateE2eeLocal(l => ({...l, keyring: prepared.keyring}));
  }
}

/** I3: gera um novo código de recuperação (nova cópia `rc`). A marca só sai com `confirmRecoveryCode()`. */
export async function regenerateRecoveryCode(client: KeyringClient, password: string) {
  const userId = account().user_id, memory = dataKey();
  if (!memory) throw Error('A chave de criptografia não está aberta neste aparelho. Entre de novo com internet.');
  const existing = readKeyring(await fetchUser(client, userId, 'Não foi possível ler a chave da sua conta. Nada foi alterado; tente novamente.'));
  if (!existing) throw new KeyringConflict('missing');
  if (!(await keyMatchesCheck(memory, userId, existing))) throw Error(MISMATCH_MEMORY);
  const {keyring, recoveryCode} = await rewrapRecovery(existing, userId, password);
  const failed = 'Não foi possível confirmar o novo código na sua conta. Ele não vale ainda; tente gerar de novo.';
  await updateE2eeLocal(l => ({...l, recoveryUnconfirmed: true}));
  await save(client, {valorum_keyring: keyring}, failed);
  if (!(await confirmStored(client, userId, keyring, failed)).same) throw Error(failed);
  await updateE2eeLocal(l => ({...l, keyring}));
  return recoveryCode;
}
/** A pessoa confirmou que guardou o código (digitou os 4 últimos caracteres). */
export async function confirmRecoveryCode() {
  await updateE2eeLocal(l => ({...l, recoveryUnconfirmed: false}));
}

/**
 * C2: restaura na conta a cópia do keyring guardada neste aparelho (só com confirmação da pessoa).
 * Recusa se algum documento cifrado da nuvem não abrir com essa chave.
 */
export async function restoreLocalKeyring(client: KeyringClient, listDocs: DocumentLister, user: AuthUser, password: string, recoveryCode?: string) {
  const local = await e2eeLocal();
  if (!local.keyring) throw Error('Este aparelho não tem cópia da chave de criptografia.');
  const secret: KeySecret = recoveryCode ? {recoveryCode} : {password};
  const key = await openWithSecret(local.keyring, user.id, secret);
  const docs = await listDocs(user.id);
  if (!(await allDocumentsOpen(key, user.id, docs))) throw Error('A cópia da chave deste aparelho não abre todos os dados cifrados da nuvem. Nada foi alterado; contate o suporte.');
  const keyring = recoveryCode ? await rewrapPassword(local.keyring, user.id, secret, password) : local.keyring;
  // Estado da migração: mantém o da conta se abrir com esta chave; senão grava um novo a partir da marca local.
  const data: Record<string, unknown> = {valorum_keyring: keyring};
  const stateValue = user.user_metadata?.valorum_e2ee_state;
  let legacy: boolean | undefined;
  if (stateValue !== undefined && stateValue !== null) { try { legacy = await openMigrationState(key, user.id, stateValue); } catch { legacy = undefined; } }
  if (legacy === undefined) {
    // N2: se a nuvem já tem documento cifrado e nenhum em texto claro, a migração da conta acabou:
    // grava a janela FECHADA, mesmo que este aparelho nunca tenha concluído uma sincronização.
    const migratedInCloud = docs.some(d => isEncryptedDocument(d.payload)) && !docs.some(d => !isEncryptedDocument(d.payload));
    legacy = !migratedInCloud && !local.migrationDone;
    data.valorum_e2ee_state = await sealMigrationState(key, user.id, legacy);
  }
  await save(client, data);
  if (!(await confirmStored(client, user.id, keyring)).same) throw Error(SAVE_ERROR);
  attachDataKey(key, user.id, legacy);
  await updateE2eeLocal(l => ({...l, keyring}));
}

/**
 * C2: passa a usar a chave atual da conta no lugar da cópia deste aparelho (só com confirmação).
 * Recusa se algum documento cifrado da nuvem não abrir com a chave da conta.
 */
export async function adoptServerKeyring(listDocs: DocumentLister, user: AuthUser, password: string) {
  const existing = readKeyring(user);
  if (!existing) throw new KeyringConflict('missing');
  const key = await openWithPassword(existing, user.id, password);
  if (!(await allDocumentsOpen(key, user.id, await listDocs(user.id)))) throw Error('A chave atual da conta não abre todos os dados cifrados da nuvem. Nada foi alterado; contate o suporte.');
  attachDataKey(key, user.id, await migrationOpen(key, user));
  await updateE2eeLocal(l => ({...l, keyring: existing}));
}

export type LoginKeyOutcome = {kind: 'ready'} | {kind: 'show'; code: string} | {kind: 'ask'} | {kind: 'unconfirmed'} | {kind: 'restore'; reason: 'missing' | 'mismatch'} | {kind: 'blocked'; reason: 'encrypted' | 'unverified'; message: string};
/** Etapa de chave no login (usada por AccessGate). Decide qual tela mostrar antes de liberar o app. */
export async function resolveKeyringAtLogin(client: KeyringClient, listDocs: DocumentLister, user: AuthUser, password: string, oldPassword?: string): Promise<LoginKeyOutcome> {
  if (!E2EE_SYNC) return {kind: 'ready'};
  try {
    const outcome = await establishKeyring(client, listDocs, user, password);
    if (outcome.status === 'created') return {kind: 'show', code: outcome.recoveryCode};
    return outcome.recoveryUnconfirmed ? {kind: 'unconfirmed'} : {kind: 'ready'};
  } catch (error) {
    if (error instanceof KeyringConflict) return {kind: 'restore', reason: error.reason};
    // N1: a tela oferece "Continuar sem sincronizar" (app liberado sem chave; nada vai para a nuvem) e "Tentar de novo".
    if (error instanceof KeyringBlocked) return {kind: 'blocked', reason: error.reason, message: error.reason === 'encrypted' ? BLOCKED_ENCRYPTED : BLOCKED_UNVERIFIED};
    if (!(error instanceof KeyringLocked)) throw error;
    if (oldPassword) {
      try { await repairKeyring(client, user, {password: oldPassword}, password); return (await e2eeLocal()).recoveryUnconfirmed ? {kind: 'unconfirmed'} : {kind: 'ready'}; }
      catch (e) { if (e instanceof KeyringConflict) return {kind: 'restore', reason: e.reason}; if (!(e instanceof KeyringLocked)) throw e; }
    }
    return {kind: 'ask'};
  }
}
