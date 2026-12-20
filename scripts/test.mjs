import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
const names=['core','accounts','installments','forecast','health','mobile','e2ee','paridade','patrimonio'];
// shell: integração da casca em jsdom; roda em processo próprio com o DOM pré-carregado (tests/setup/dom.mjs).
const dom=['shell'];
await build({entryPoints:[...names,...dom].map(n=>'tests/'+n+'.test.'+(n==='mobile'||n==='shell'?'tsx':'ts')),bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',outdir:'.test-run',outExtension:{'.js':'.mjs'}});
const result=spawnSync(process.execPath,['--test',...names.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
const shell=spawnSync(process.execPath,['--import','./tests/setup/dom.mjs','--test',...dom.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});
process.exitCode=result.status||shell.status;
