export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 8;
export function validateNewPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error('Use uma senha de 6 a 8 caracteres.');
  }
}
