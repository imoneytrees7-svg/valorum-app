import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
const names=['core','accounts','installments','forecast','health','mobile','e2ee','paridade','patrimonio','cards'];
// Suítes em jsdom: rodam com o DOM pré-carregado (tests/setup/dom.mjs), porque o react-dom decide no carregamento
// se há DOM e o esbuild sobe os imports externos (react-dom) para o topo do bundle, antes do código do teste.
// shell: integração da casca; accessgate: telas de bloqueio/reconciliação (cria o próprio JSDOM por cima).
const dom=['shell','accessgate'];
const tsx=new Set(['mobile','shell','accessgate']);
await build({entryPoints:[...names,...dom].map(n=>'tests/'+n+'.test.'+(tsx.has(n)?'tsx':'ts')),bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',outdir:'.test-run',outExtension:{'.js':'.mjs'}});
const result=spawnSync(process.execPath,['--test',...names.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
const shell=spawnSync(process.execPath,['--import','./tests/setup/dom.mjs','--test',...dom.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
process.exitCode=result.status||shell.status;
