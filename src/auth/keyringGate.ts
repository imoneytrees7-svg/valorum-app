// Lógica dos botões da tela de bloqueio da chave (N1), fora do componente para poder ser testada
// sem renderizar o AccessGate inteiro. T-0018 (M-A, M-C).
import type {AuthUser} from './keyringFlow';

type UserReader = {auth: {getUser(): Promise<{data: {user: AuthUser | null}; error: unknown}>}};

export const RETRY_USER_ERROR = 'Não foi possível conferir sua conta agora. Nada foi alterado; confira a internet e tente de novo.';

/**
 * M-A: relê o usuário no serviço de login. O `user` guardado na tela pode ser antigo: outro aparelho
 * pode ter criado a chave da conta enquanto a tela estava aberta. Decidir pelo objeto antigo faria
 * este aparelho gravar outra chave por cima. Usuário diferente do esperado também é recusado.
 */
export async function readFreshUser(client: UserReader, expectedUserId: string): Promise<AuthUser> {
  let user: AuthUser | null;
  try { const r = await client.auth.getUser(); if (r.error) throw Error(); user = r.data.user; }
  catch { throw Error(RETRY_USER_ERROR); }
  if (!user || user.id !== expectedUserId) throw Error(RETRY_USER_ERROR);
  return user;
}

/**
 * "Tentar de novo": refaz a etapa de chave com o usuário relido. `step` devolve true quando a etapa
 * precisa de outra tela (por exemplo, o código de recuperação ou o bloqueio de novo); se devolver false,
 * a chave ficou pronta e o app é liberado (`finish`).
 */
export async function retryBlockedKeyStep(client: UserReader, expectedUserId: string, step: (user: AuthUser) => Promise<boolean>, finish: () => void): Promise<void> {
  const user = await readFreshUser(client, expectedUserId);
  if (!(await step(user))) finish();
}

/** "Continuar sem sincronizar": libera o app sem chave em memória. Não lê nem grava nada na conta. */
export function skipBlockedKeyStep(finish: () => void): void {
  finish();
}
