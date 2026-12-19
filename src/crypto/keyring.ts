// Keyring da criptografia de ponta a ponta (D-009).
//
// A chave de dados (DEK) é uma chave AES-256-GCM aleatória por usuário. Ela só
// sai do aparelho cifrada, em `user_metadata.valorum_keyring`, de duas formas
// independentes:
//   pw: cifrada por uma chave derivada da senha (PBKDF2-SHA256, 600 mil iterações);
//   rc: cifrada por uma chave derivada do código de recuperação.
// A AAD amarra cada cópia ao usuário e ao tipo, para que um keyring de outra
// conta (ou a cópia `rc` no lugar da `pw`) não seja aceito.
import {toBase64,fromBase64,base64Length,toBase32,normalizeBase32,fromBase32} from './encoding';

export const KEYRING_ITERATIONS = 600000;
const SALT_BYTES = 16, IV_BYTES = 12, DEK_BYTES = 32, TAG_BYTES = 16;
const RECOVERY_BYTES = 15; // 120 bits
export const RECOVERY_LENGTH = 24; // 120 bits / 5 bits por símbolo Base32
const encoder = new TextEncoder();
const invalid = 'Chave de criptografia da conta em formato inválido. Nada foi alterado; contate o suporte.';

export type WrappedKey = {salt: string; iv: string; wrapped: string};
export type Keyring = {v: 1; kdf: 'PBKDF2-SHA256'; iterations: number; pw: WrappedKey; rc: WrappedKey};
type Slot = 'pw' | 'rc';
/** Senha ou código não abrem o keyring (ou o keyring foi adulterado). */
export class KeyringLocked extends Error {}

const aad = (userId: string, slot: Slot) => encoder.encode(`valorum-keyring:v1|${userId}|${slot}`);

function exactKeys(value: object, keys: string[]) {
  const own = Object.keys(value).sort(), want = [...keys].sort();
  return own.length === want.length && own.every((k, i) => k === want[i]);
}
function validateWrapped(value: unknown): asserts value is WrappedKey {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || !exactKeys(value, ['salt', 'iv', 'wrapped'])) throw Error(invalid);
  const w = value as Record<string, unknown>;
  if (typeof w.salt !== 'string' || w.salt.length !== base64Length(SALT_BYTES)) throw Error(invalid);
  if (typeof w.iv !== 'string' || w.iv.length !== base64Length(IV_BYTES)) throw Error(invalid);
  if (typeof w.wrapped !== 'string' || w.wrapped.length !== base64Length(DEK_BYTES + TAG_BYTES)) throw Error(invalid);
  if (fromBase64(w.salt, invalid).length !== SALT_BYTES || fromBase64(w.iv, invalid).length !== IV_BYTES || fromBase64(w.wrapped, invalid).length !== DEK_BYTES + TAG_BYTES) throw Error(invalid);
}
/** Validação estrita: versão, KDF, iterações, campos exatos e tamanhos decodificados. */
export function validateKeyring(value: unknown): asserts value is Keyring {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || !exactKeys(value, ['v', 'kdf', 'iterations', 'pw', 'rc'])) throw Error(invalid);
  const k = value as Record<string, unknown>;
  if (k.v !== 1 || k.kdf !== 'PBKDF2-SHA256' || k.iterations !== KEYRING_ITERATIONS) throw Error(invalid);
  validateWrapped(k.pw); validateWrapped(k.rc);
}

async function deriveWrappingKey(secret: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations: KEYRING_ITERATIONS, hash: 'SHA-256'}, material, {name: 'AES-GCM', length: 256}, false, ['wrapKey', 'unwrapKey']);
}
async function wrap(dataKey: CryptoKey, secret: string, userId: string, slot: Slot): Promise<WrappedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES)), iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const wrapped = await crypto.subtle.wrapKey('raw', dataKey, await deriveWrappingKey(secret, salt), {name: 'AES-GCM', iv, additionalData: aad(userId, slot)});
  return {salt: toBase64(salt), iv: toBase64(iv), wrapped: toBase64(new Uint8Array(wrapped))};
}
async function unwrap(slot: WrappedKey, secret: string, userId: string, kind: Slot): Promise<CryptoKey> {
  const salt = fromBase64(slot.salt, invalid), iv = fromBase64(slot.iv, invalid), wrapped = fromBase64(slot.wrapped, invalid);
  const key = await deriveWrappingKey(secret, salt);
  try {
    // A DEK fica extraível só em memória: é preciso re-cifrá-la na troca de senha.
    return await crypto.subtle.unwrapKey('raw', wrapped, key, {name: 'AES-GCM', iv, additionalData: aad(userId, kind)}, {name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
  } catch {
    throw new KeyringLocked(kind === 'pw' ? 'A senha não abre a chave de criptografia desta conta.' : 'Código de recuperação incorreto.');
  }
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

export async function generateDataKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt', 'decrypt']);
}
export async function createKeyring(userId: string, password: string, dataKey?: CryptoKey) {
  const key = dataKey ?? await generateDataKey();
  const recoveryCode = generateRecoveryCode();
  const keyring: Keyring = {v: 1, kdf: 'PBKDF2-SHA256', iterations: KEYRING_ITERATIONS, pw: await wrap(key, password, userId, 'pw'), rc: await wrap(key, normalizeRecoveryCode(recoveryCode), userId, 'rc')};
  return {keyring, dataKey: key, recoveryCode};
}
export async function openWithPassword(keyring: unknown, userId: string, password: string) {
  validateKeyring(keyring);
  return unwrap(keyring.pw, password, userId, 'pw');
}
export async function openWithRecoveryCode(keyring: unknown, userId: string, code: string) {
  validateKeyring(keyring);
  return unwrap(keyring.rc, normalizeRecoveryCode(code), userId, 'rc');
}
/** Nova cópia `pw` para a senha nova. A DEK e a cópia `rc` não mudam. */
export async function rewrapPassword(keyring: unknown, userId: string, dataKey: CryptoKey, newPassword: string): Promise<Keyring> {
  validateKeyring(keyring);
  return {...keyring, pw: await wrap(dataKey, newPassword, userId, 'pw')};
}
export async function sameDataKey(a: CryptoKey, b: CryptoKey) {
  const [x, y] = await Promise.all([crypto.subtle.exportKey('raw', a), crypto.subtle.exportKey('raw', b)]);
  const p = new Uint8Array(x), q = new Uint8Array(y);
  return p.length === q.length && p.every((v, i) => v === q[i]);
}
