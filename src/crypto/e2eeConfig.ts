// Chave central da criptografia de ponta a ponta (E2EE) da sincronização.
//
// true  = os documentos enviados a `valorum_documents` saem do aparelho cifrados
//         (AES-256-GCM com a chave de dados do usuário) e a conta recebe um
//         keyring em `user_metadata.valorum_keyring`.
// false = comportamento antigo (payload em JSON legível). A leitura de
//         documentos cifrados continua funcionando se a chave estiver carregada.
//
// ATENÇÃO — COMPATIBILIDADE: a versão web em produção (build de 25/10/2026) e o
// app mobile 1.3.0 NÃO conseguem ler documentos cifrados. Eles tratariam o
// envelope {"valorum_e2ee":1,...} como dados vazios ou inválidos. Ativar esta
// versão para usuários reais exige substituir as duas versões ao mesmo tempo
// (ver OPERACAO/.../04_PRODUCAO/E2EE_SINCRONIZACAO.md e a decisão D-009).
export const E2EE_SYNC = true;
