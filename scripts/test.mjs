import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
const names=['core','empresarial','analise-anual','entitlements','extrato-exportar','accounts','installments','forecast','health','mobile','e2ee','paridade','patrimonio','planner','cards','excluir-convite'];
// Suítes em jsdom: rodam com o DOM pré-carregado (tests/setup/dom.mjs), porque o react-dom decide no carregamento
// se há DOM e o esbuild sobe os imports externos (react-dom) para o topo do bundle, antes do código do teste.
// rede-web: aviso de conexão na web. rede-nativa roda à parte, com a ponte nativa simulada (tests/setup/nativo.mjs).
// shell: integração da casca; accessgate: telas de bloqueio/reconciliação (cria o próprio JSDOM por cima).
const dom=['shell','accessgate','rede-web','correcoes','painel-convites'];
const native=['rede-nativa'];
const tsx=new Set(['mobile',...dom,...native]);
await build({entryPoints:[...names,...dom,...native].map(n=>'tests/'+n+'.test.'+(tsx.has(n)?'tsx':'ts')),bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',outdir:'.test-run',outExtension:{'.js':'.mjs'}});
const result=spawnSync(process.execPath,['--test',...names.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
const shell=spawnSync(process.execPath,['--import','./tests/setup/dom.mjs','--test',...dom.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
const app=spawnSync(process.execPath,['--import','./tests/setup/nativo.mjs','--test',...native.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
process.exitCode=result.status||shell.status||app.status;
