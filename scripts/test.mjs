import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
const names=['core','accounts','installments','forecast','health','mobile','e2ee','paridade'];
await build({entryPoints:names.map(n=>'tests/'+n+'.test.'+(n==='mobile'?'tsx':'ts')),bundle:true,jsx:'automatic',platform:'node',format:'esm',packages:'external',outdir:'.test-run',outExtension:{'.js':'.mjs'}});
const result=spawnSync(process.execPath,['--test',...names.map(n=>'.test-run/'+n+'.test.mjs')],{stdio:'inherit'});process.exitCode=result.status;
