function validateBackupPassword(password: string) {
  if (password.length < 12 || password.length > 128) throw Error('Use uma senha de backup de 12 a 128 caracteres.');
}
const ITERATIONS = 600000;
const MAX_BYTES = 30 * 1024 * 1024;
const encoder = new TextEncoder();
export type EncryptedBackup = {
  format: 'valorum-encrypted-backup'; version: 1; kdf: 'PBKDF2-SHA256';
  iterations: number; cipher: 'AES-256-GCM'; salt: string; iv: string; ciphertext: string;
};
function base64(bytes: Uint8Array) {
  let value = '';
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}
function bytes(value: string) {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4) throw Error('Backup criptografado inválido.');
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
async function derive(password: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:new Uint8Array(salt),iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const aad = encoder.encode('valorum-encrypted-backup:v1');
export function isEncryptedBackup(value: unknown): value is EncryptedBackup {
  return typeof value === 'object' && value !== null && 'format' in value && value.format === 'valorum-encrypted-backup';
}
export async function encryptBackup(value: unknown, password: string): Promise<EncryptedBackup> {
  validateBackupPassword(password);
  const plaintext = encoder.encode(JSON.stringify(value));
  if (plaintext.length > MAX_BYTES) throw Error('Backup maior que 30 MB.');
  const salt=crypto.getRandomValues(new Uint8Array(16)), iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},await derive(password,salt),plaintext);
  return {format:'valorum-encrypted-backup',version:1,kdf:'PBKDF2-SHA256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(data))};
}
export async function decryptBackup(value: unknown, password: string): Promise<unknown> {
  if (!isEncryptedBackup(value) || value.version!==1 || value.kdf!=='PBKDF2-SHA256' || value.iterations!==ITERATIONS || value.cipher!=='AES-256-GCM' || typeof value.salt!=='string' || typeof value.iv!=='string' || typeof value.ciphertext!=='string' || value.salt.length!==24 || value.iv.length!==16 || value.ciphertext.length>Math.ceil((MAX_BYTES+16)/3)*4) throw Error('Formato de backup criptografado inválido.');
  const salt=bytes(value.salt),iv=bytes(value.iv),ciphertext=bytes(value.ciphertext);
  if(salt.length!==16||iv.length!==12||ciphertext.length<16) throw Error('Backup criptografado inválido.');
  if(password.length>MAX_PASSWORD_LENGTH_FOR_IMPORT) throw Error('Senha de backup inválida.');
  try {
    const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad},await derive(password,salt),ciphertext);
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch { throw Error('Senha incorreta ou backup corrompido. Nenhum dado foi alterado.'); }
}
const MAX_PASSWORD_LENGTH_FOR_IMPORT = 128;
