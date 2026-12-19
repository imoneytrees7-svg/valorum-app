import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
await build({entryPoints:['tests/accounts.test.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outdir:'.test-run',outExtension:{'.js':'.mjs'}});
process.exitCode=spawnSync(process.execPath,['--test','.test-run/accounts.test.mjs'],{stdio:'inherit'}).status;
