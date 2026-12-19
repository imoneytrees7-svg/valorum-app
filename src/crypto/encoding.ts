// Codificações usadas pela criptografia de ponta a ponta.
// Base64 padrão (com preenchimento) e Base32 Crockford para o código de recuperação.
export function toBase64(bytes: Uint8Array): string {
  let value = '';
  for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(value);
}
/** Decodifica Base64 estrito. Lança erro com `message` se o texto não for Base64 válido. */
export function fromBase64(value: unknown, message: string): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4) throw Error(message);
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
/** Tamanho, em caracteres Base64 com preenchimento, de `n` bytes. */
export const base64Length = (n: number) => Math.ceil(n / 3) * 4;

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function toBase32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += CROCKFORD[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += CROCKFORD[(value << (5 - bits)) & 31];
  return out;
}
/**
 * Normaliza o que a pessoa digitou: ignora espaços e hífens, aceita minúsculas
 * e troca I/L por 1 e O por 0 (regra Crockford). Retorna só os 32 símbolos válidos.
 */
export function normalizeBase32(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}
export function fromBase32(input: string, message: string): Uint8Array<ArrayBuffer> {
  const text = normalizeBase32(input);
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const char of text) {
    const index = CROCKFORD.indexOf(char);
    if (index < 0) throw Error(message);
    value = (value << 5) | index; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    value &= (1 << bits) - 1;
  }
  return Uint8Array.from(out);
}
