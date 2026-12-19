// Keyring da criptografia de ponta a ponta (D-009), versão 2 (T-0011 rodada 2).
//
// A chave de dados (DEK) é uma chave AES-256-GCM aleatória por usuário. Ela só
// sai do aparelho cifrada, em `user_metadata.valorum_keyring`, de duas formas
// independentes:
//   pw: cifrada por uma chave derivada da senha (PBKDF2-SHA256, 600 mil iterações);
//   rc: cifrada por uma chave derivada do código de recuperação.
// `check` é um valor de verificação cifrado com a própria DEK: permite conferir,
// sem exportar a chave, se a DEK em memória é a mesma do keyring da conta (I1/I2).
// A AAD amarra cada parte ao usuário e ao papel, para que um keyring de outra
// conta (ou a cópia `rc` no lugar da `pw`) não seja aceito.
//
// Em memória a DEK é sempre NÃO extraível. Só as funções que precisam re-cifrá-la
// (criar, trocar a senha, gerar novo código) abrem uma cópia extraível transitória
// a partir do próprio keyring, que não sai da função.
import {toBase64,fromBase64,base64Length,toBase32,normalizeBase32,fromBase32} from './encoding';

export const KEYRING_ITERATIONS = 600000;
export const KEYRING_VERSION = 2;
const SALT_BYTES = 16, IV_BYTES = 12, DEK_BYTES = 32, TAG_BYTES = 16;
const RECOVERY_BYTES = 15; // 120 bits
export const RECOVERY_LENGTH = 24; // 120 bits / 5 bits por símbolo Base32
const CHECK_TEXT = 'valorum-key-check';
const encoder = new TextEncoder();
const invalid = 'Chave de criptografia da conta em formato inválido. Nada foi alterado; contate o suporte.';
const invalidState = 'Estado de migração da criptografia em formato inválido ou adulterado. Nada foi sincronizado; contate o suporte.';

export type WrappedKey = {salt: string; iv: string; wrapped: string};
export type Sealed = {iv: string; ct: string};
export type Keyring = {v: 2; kdf: 'PBKDF2-SHA256'; iterations: number; pw: WrappedKey; rc: WrappedKey; check: Sealed};
export type MigrationState = {v: 1; iv: string; ct: string};
type Slot = 'pw' | 'rc';
export type KeySecret = {password: string} | {recoveryCode: string};
/** Senha ou código não abrem o keyring (ou o keyring foi adulterado). */
export class KeyringLocked extends Error {}

const aad = (userId: string, slot: Slot) => encoder.encode(`valorum-keyring:v1|${userId}|${slot}`);
const checkAad = (userId: string) => encoder.encode(`valorum-key-check:v1|${userId}`);
const stateAad = (userId: string) => encoder.encode(`valorum-keyring-state:v1|${userId}`);

function exactKeys(value: object, keys: string[]) {
  const own = Object.keys(value).sort(), want = [...keys].sort();
  return own.length === want.length && own.every((k, i) => k === want[i]);
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
function validateWrapped(value: unknown): asserts value is WrappedKey {
  if (!isObject(value) || !exactKeys(value, ['salt', 'iv', 'wrapped'])) throw Error(invalid);
  if (typeof value.salt !== 'string' || value.salt.length !== base64Length(SALT_BYTES)) throw Error(invalid);
  if (typeof value.iv !== 'string' || value.iv.length !== base64Length(IV_BYTES)) throw Error(invalid);
  if (typeof value.wrapped !== 'string' || value.wrapped.length !== base64Length(DEK_BYTES + TAG_BYTES)) throw Error(invalid);
  if (fromBase64(value.salt, invalid).length !== SALT_BYTES || fromBase64(value.iv, invalid).length !== IV_BYTES || fromBase64(value.wrapped, invalid).length !== DEK_BYTES + TAG_BYTES) throw Error(invalid);
}
function validateSealed(value: unknown, bytes: number, message: string, keys = ['iv', 'ct']): asserts value is Sealed {
  if (!isObject(value) || !exactKeys(value, keys)) throw Error(message);
  if (typeof value.iv !== 'string' || value.iv.length !== base64Length(IV_BYTES) || fromBase64(value.iv, message).length !== IV_BYTES) throw Error(message);
  if (typeof value.ct !== 'string' || value.ct.length !== base64Length(bytes + TAG_BYTES) || fromBase64(value.ct, message).length !== bytes + TAG_BYTES) throw Error(message);
}
/** Validação estrita: versão, KDF, iterações, campos exatos e tamanhos decodificados. */
export function validateKeyring(value: unknown): asserts value is Keyring {
  if (!isObject(value) || !exactKeys(value, ['v', 'kdf', 'iterations', 'pw', 'rc', 'check'])) throw Error(invalid);
  if (value.v !== KEYRING_VERSION || value.kdf !== 'PBKDF2-SHA256' || value.iterations !== KEYRING_ITERATIONS) throw Error(invalid);
  validateWrapped(value.pw); validateWrapped(value.rc);
  validateSealed(value.check, CHECK_TEXT.length, invalid);
}

async function deriveWrappingKey(secret: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations: KEYRING_ITERATIONS, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, ['wrapKey', 'unwrapKey']);
}
async function wrap(extractableKey: CryptoKey, secret: string, userId: string, slot: Slot): Promise<WrappedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES)), iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const wrapped = await crypto.subtle.wrapKey('raw', extractableKey, await deriveWrappingKey(secret, salt), {name: 'AES-GCM', iv, additionalData: aad(userId, slot)});
  return {salt: toBase64(salt), iv: toBase64(iv), wrapped: toBase64(new Uint8Array(wrapped))};
}
async function unwrap(slot: WrappedKey, secret: string, userId: string, kind: Slot, extractable: boolean): Promise<CryptoKey> {
  const salt = fromBase64(slot.salt, invalid), iv = fromBase64(slot.iv, invalid), wrapped = fromBase64(slot.wrapped, invalid);
  const key = await deriveWrappingKey(secret, salt);
  try {
    return await crypto.subtle.unwrapKey('raw', wrapped, key, {name: 'AES-GCM', iv, additionalData: aad(userId, kind)}, {name: 'AES-GCM', length: 256}, extractable, ['encrypt', 'decrypt']);
  } catch {
    throw new KeyringLocked(kind === 'pw' ? 'A senha não abre a chave de criptografia desta conta.' : 'Código de recuperação incorreto.');
  }
}
async function sealCheck(dataKey: CryptoKey, userId: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: checkAad(userId)}, dataKey, encoder.encode(CHECK_TEXT));
  return {iv: toBase64(iv), ct: toBase64(new Uint8Array(ct))};
}
/** Verdadeiro se `dataKey` abre o valor de verificação do keyring (mesma DEK, mesma conta). */
export async function keyMatchesCheck(dataKey: CryptoKey, userId: string, keyring: unknown): Promise<boolean> {
  validateKeyring(keyring);
  try {
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromBase64(keyring.check.iv, invalid), additionalData: checkAad(userId)}, dataKey, fromBase64(keyring.check.ct, invalid));
    return new TextDecoder().decode(plain) === CHECK_TEXT;
  } catch { return false; }
}
/** Cópia não extraível da DEK, para guardar em memória. */
async function toMemoryKey(extractableKey: CryptoKey) {
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', extractableKey));
  try { return await crypto.subtle.importKey('raw', raw, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']); }
  finally { raw.fill(0); }
}

/** Formata 24 símbolos em grupos de 4: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX. */
export function formatRecoveryCode(code: string) {
  return normalizeBase32(code).match(/.{1,4}/g)?.join('-') ?? '';
}
export function generateRecoveryCode() {
  return formatRecoveryCode(toBase32(crypto.getRandomValues(new Uint8Array(RECOVERY_BYTES))));
}
/** Normaliza e valida o código digitado; o texto normalizado é o segredo do PBKDF2. */
export function normalizeRecoveryCode(input: string) {
  const code = normalizeBase32(input);
  if (code.length !== RECOVERY_LENGTH) throw new KeyringLocked('O código de recuperação tem 24 caracteres (6 grupos de 4).');
  if (fromBase32(code, 'Código de recuperação com caracteres inválidos.').length !== RECOVERY_BYTES) throw new KeyringLocked('Código de recuperação inválido.');
  return code;
}

/** Nova DEK. Padrão: não extraível (uso em memória e testes). */
export async function generateDataKey(extractable = false): Promise<CryptoKey> {
  return crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, extractable, ['encrypt', 'decrypt']);
}
/** Cria DEK + keyring + código. A DEK devolvida é não extraível. */
export async function createKeyring(userId: string, password: string) {
  const transient = await generateDataKey(true);
  const recoveryCode = generateRecoveryCode();
  const keyring: Keyring = {v: 2, kdf: 'PBKDF2-SHA256', iterations: KEYRING_ITERATIONS, pw: await wrap(transient, password, userId, 'pw'), rc: await wrap(transient, normalizeRecoveryCode(recoveryCode), userId, 'rc'), check: await sealCheck(transient, userId)};
  return {keyring, dataKey: await toMemoryKey(transient), recoveryCode};
}
async function openSlot(keyring: unknown, userId: string, secret: KeySecret, extractable: boolean) {
  validateKeyring(keyring);
  const key = 'password' in secret ? await unwrap(keyring.pw, secret.password, userId, 'pw', extractable) : await unwrap(keyring.rc, normalizeRecoveryCode(secret.recoveryCode), userId, 'rc', extractable);
  // Cópia aberta mas que não confere com o check: keyring montado com peças de chaves diferentes.
  if (!(await keyMatchesCheck(key, userId, keyring))) throw Error(invalid);
  return key;
}
/** Abre a DEK (não extraível) com a senha. */
export async function openWithPassword(keyring: unknown, userId: string, password: string) {
  return openSlot(keyring, userId, {password}, false);
}
/** Abre a DEK (não extraível) com o código de recuperação. */
export async function openWithRecoveryCode(keyring: unknown, userId: string, code: string) {
  return openSlot(keyring, userId, {recoveryCode: code}, false);
}
/** Abre a DEK (não extraível) com senha ou código. */
export async function openWithSecret(keyring: unknown, userId: string, secret: KeySecret) {
  return openSlot(keyring, userId, secret, false);
}
/** Nova cópia `pw` para a senha nova, abrindo a DEK com `secret`. A DEK, o `check` e a cópia `rc` não mudam. */
export async function rewrapPassword(keyring: unknown, userId: string, secret: KeySecret, newPassword: string): Promise<Keyring> {
  const transient = await openSlot(keyring, userId, secret, true);
  const k = keyring as Keyring;
  return {...k, pw: await wrap(transient, newPassword, userId, 'pw')};
}
/** Novo código de recuperação (nova cópia `rc`), abrindo a DEK com a senha. */
export async function rewrapRecovery(keyring: unknown, userId: string, password: string) {
  const transient = await openSlot(keyring, userId, {password}, true);
  const recoveryCode = generateRecoveryCode();
  const k = keyring as Keyring;
  return {keyring: {...k, rc: await wrap(transient, normalizeRecoveryCode(recoveryCode), userId, 'rc')} as Keyring, recoveryCode};
}

// ---- Estado da migração (janela em que texto claro é aceito), cifrado com a DEK ----
// Fica em `user_metadata.valorum_e2ee_state`, separado do keyring, para que gravá-lo
// não sobrescreva uma troca de senha feita em outro aparelho.
const STATE_BYTES = ['{"legacy_allowed":true}'.length, '{"legacy_allowed":false}'.length];
export async function sealMigrationState(dataKey: CryptoKey, userId: string, legacyAllowed: boolean): Promise<MigrationState> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: stateAad(userId)}, dataKey, encoder.encode(JSON.stringify({legacy_allowed: legacyAllowed})));
  return {v: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct))};
}
/**
 * Lê o estado da migração. Ausente = janela fechada (texto claro recusado).
 * Presente mas inválido ou que não abre com a DEK = erro explícito.
 */
export async function openMigrationState(dataKey: CryptoKey, userId: string, value: unknown): Promise<boolean> {
  if (value === undefined || value === null) return false;
  if (!isObject(value) || value.v !== 1 || typeof value.ct !== 'string') throw Error(invalidState);
  const size = fromBase64(value.ct, invalidState).length - TAG_BYTES;
  if (!STATE_BYTES.includes(size)) throw Error(invalidState);
  validateSealed(value, size, invalidState, ['v', 'iv', 'ct']);
  let parsed: unknown;
  try {
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: fromBase64(value.iv, invalidState), additionalData: stateAad(userId)}, dataKey, fromBase64(value.ct, invalidState));
    parsed = JSON.parse(new TextDecoder().decode(plain));
  } catch { throw Error(invalidState); }
  if (!isObject(parsed) || !exactKeys(parsed, ['legacy_allowed']) || typeof parsed.legacy_allowed !== 'boolean') throw Error(invalidState);
  return parsed.legacy_allowed;
}
