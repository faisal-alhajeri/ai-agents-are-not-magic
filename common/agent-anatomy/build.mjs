import { build } from 'esbuild';
import { rm } from 'node:fs/promises';

await rm(new URL('./dist', import.meta.url), { recursive: true, force: true });
await Promise.all([
  build({ entryPoints: ['src/index.ts'], bundle: true, format: 'esm', target: 'es2020', outfile: 'dist/index.js', sourcemap: true, legalComments: 'none' }),
  build({ entryPoints: ['src/index.ts'], bundle: true, format: 'iife', globalName: 'AgentAnatomy', target: 'es2020', outfile: 'dist/agent-anatomy.global.js', sourcemap: true, legalComments: 'none' }),
]);
