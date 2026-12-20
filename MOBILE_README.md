# Valorum Mobile — projeto independente

Criado em 12/10/2026 a partir do código web. Não há symlinks, dependências file: para a web, ligação Vercel, deploy automático ou migrações de banco neste projeto. O aplicativo web original foi comparado por SHA-256: 130 arquivos permanecem idênticos.

## Estado desta entrega

Implementação inicial, não uma versão pronta para submissão às lojas. Build TypeScript/Vite e sincronização Capacitor concluídos. 35 testes automatizados passaram (cálculos, isolamento entre contas, cofre, sincronização, parcelas, rótulos dos cards e validação de links). npm audit --omit=dev não apontou vulnerabilidades conhecidas na execução realizada. Isso não substitui uma auditoria de segurança completa.

Projetos Android e iOS gerados com Capacitor 8.5.3, identificador proposto br.com.valorumdash.app. Dependências próprias e versões exatas no lockfile. Testes visuais Playwright preparados para 320/360/375/390/430 px, mas NÃO executados: o download do Chromium retornou arquivo inválido. Layout em dispositivos, teclado, VoiceOver/TalkBack, cold start e performance não estão certificados. Não foi gerado APK/AAB/IPA nem executado Xcode/Gradle: este ambiente não possui Xcode/Android SDK configurados.

## Implementado

- Navegação inferior Resumo/Meses/Projeções/Conta; projeções disponíveis no ambiente pessoal.
- Seletor de mês e ambiente. Botão Voltar Android retorna ao resumo e fecha o painel.
- Tabelas adaptadas para cards com rótulos derivados das colunas, preservando controles e cálculo.
- Layout vertical no smartphone, safe areas, viewport-fit=cover, altura dinâmica, controles de 48 px e campos de 16 px.
- Identidade marinho/dourado, ícones Android (incluindo adaptive) e iOS, splash gerados com a marca existente.
- Estado de rede nativo e aviso offline; dados continuam no cofre criptografado por senha.
- Exportação nativa via cache temporário e compartilhamento. Arquivo temporário removido após compartilhamento.
- Links HTTPS externos abrem navegador do sistema; nenhum acesso arbitrário HTTP liberado.
- CSP local no HTML, backup automático Android desativado e FileProvider limitado à pasta exports.
- Sem registro de service worker no app nativo (arquivos embarcados via dist). Na versão web, `src/main.tsx` registra `/sw.js` (gerado por `scripts/build-sw.mjs` ao fim de `npm run build`), como a produção web.
- Nenhum token de sessão é persistido. Não foi introduzido armazenamento de senha ou chave em Preferences.

## Banco e isolamento

O código está separado; a conta e seus dados continuam no MESMO Supabase da Valorum. Alterações feitas após login real no aplicativo são sincronizadas para a própria conta, inclusive a versão web. Não foi criado um segundo banco. Nenhuma tabela, política RLS, Edge Function, configuração Auth, domínio ou deployment web foi alterado nesta entrega. Para QA, usar conta sintética/projeto de homologação; não usar dados reais em testes automatizados.

## Integrações pendentes e comportamento atual

1. Recuperação de senha no container abre o site Valorum no navegador do sistema. Lá o usuário escolhe Esqueci minha senha. Não prometemos recuperação OTP dentro do container nesta versão, pois o CORS atual da função não permite as origens nativas. Alterar essa função requer revisão separada. A mesma decisão vale para administração/convites: o botão administrativo nativo abre o site.
2. Cadastro usa o redirect HTTPS já existente; confirmação ocorre no navegador e o usuário volta manualmente para fazer login. Aceite por código privado permanece disponível no aplicativo.
3. Handler de appUrlOpen/getLaunchUrl preparado com allowlist estrita para convites. Universal Links/App Links NÃO ativados: precisam dos IDs de assinatura, associação do domínio, entitlement e intent-filter. Nenhum arquivo .well-known foi publicado no site.
4. Cofre do navegador não migra automaticamente para a WebView. Primeiro login baixa dados sincronizados; transferir dados não sincronizados com backup protegido. Esquecer a senha antiga pode impedir recuperação de dados locais ainda não sincronizados.
5. Não foi implementada autenticação biométrica, push, câmera ou galeria; permissões para esses recursos não foram solicitadas.
6. Chaves permanecem em memória. Se for adotada persistência de sessão/biometria, usar Keychain/Keystore com revisão específica; nunca Preferences/localStorage para segredos.
7. Exclusão de conta, política de privacidade, ficha Data Safety/App Privacy e conta para revisão ainda precisam ser concluídas. Sem isso, não submeter às lojas.
8. Revisar PrivacyInfo.xcprivacy conforme o uso efetivo dos plugins (incluindo filesystem), retenção e APIs declaradas, antes de archive.
9. Dependências de desenvolvimento do gerador de assets emitiram avisos de depreciação (tar/glob/uuid). O audit citado cobre apenas produção; revisar toolchain antes de CI/release.
10. Cálculos e fluxo financeiro foram preservados. O bundle principal ainda tem cerca de 550 kB minificado; carregamento sob demanda e medição em aparelho são trabalho posterior.

## Desenvolvimento

Requer Node 22+.

```bash
npm ci
npm run dev
npm test
npm run build
npm run mobile:sync
```

Não executar esses comandos na pasta web-dashboard. Não copiar node_modules, dist ou configurações móveis de volta para o projeto web.

Teste visual (após instalar Chromium):

```bash
npx playwright install chromium
npm run test:mobile
```

O harness usa conta e registros sintéticos, bloqueia acesso Supabase nos testes e não entra no dist. Testar adicionalmente login, convites, conta, histórico, conflito, importação de arquivo, orientação horizontal e texto ampliado; a ausência total de overflow ainda depende dessa validação.

## Android

Android Studio compatível com Capacitor 8, SDK 36, JDK fornecido pelo Android Studio. Configurar o SDK localmente (não versionar local.properties).

```bash
npm ci
npm run mobile:sync
npm run mobile:android
cd android
./gradlew assembleDebug
```

APK de teste: android/app/build/outputs/apk/debug/app-debug.apk.

Para release, configurar em ambiente seguro VALORUM_UPLOAD_STORE (caminho do keystore), VALORUM_UPLOAD_STORE_PASSWORD, VALORUM_UPLOAD_ALIAS e VALORUM_UPLOAD_KEY_PASSWORD. O build.gradle usa essas variáveis apenas quando todas existem. Nunca versionar keystore ou senhas. Sem elas, o release não terá a assinatura de distribuição configurada.

```bash
cd android
./gradlew bundleRelease
```

AAB: android/app/build/outputs/bundle/release/app-release.aab. Validar a assinatura e cadastrar Play App Signing antes do envio. A configuração de assinatura foi preparada, não testada com credenciais reais.

## iOS

Executar num Mac com Xcode 26+ e conta Apple Developer:

```bash
npm ci
npm run mobile:sync
npm run mobile:ios
```

No Xcode, selecionar a equipe em Signing & Capabilities e confirmar o bundle identifier. Usar Product > Archive > Distribute App para TestFlight/App Store. Não foram inventados certificados nem Team IDs. O projeto utiliza Swift Package Manager.

## Critérios de liberação

- Zero overflow e controles acessíveis em todos os módulos, em aparelhos reais.
- Fluxos login/offline/sincronização/backup/recuperação testados sem perda de dados.
- Revisão de privacidade, exclusão de conta e links associados.
- Assinatura Android/iOS válida e IDs definitivos confirmados.
- TestFlight e faixa interna Google Play antes de produção.
- Revisão do modelo de cobrança e políticas vigentes das lojas antes da comercialização.

Fontes técnicas: https://capacitorjs.com/docs/getting-started/environment-setup ; https://capacitorjs.com/docs/guides/splash-screens-and-icons ; https://developer.apple.com/app-store/review/guidelines/ ; https://support.google.com/googleplay/android-developer/answer/13327111
