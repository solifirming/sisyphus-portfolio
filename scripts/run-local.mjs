#!/usr/bin/env node
/**
 * 跨平台本地静态媒体开发/构建入口：
 * 设置 PUBLIC_USE_LOCAL_MEDIA=true 后调用本地 astro CLI。
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const astroBin = path.join(SITE_ROOT, 'node_modules', 'astro', 'bin', 'astro.mjs');
const cmdArgs = process.argv.slice(2);

const child = spawn(process.execPath, [astroBin, ...(cmdArgs.length ? cmdArgs : ['build'])], {
  cwd: SITE_ROOT,
  stdio: 'inherit',
  env: {
    ...process.env,
    PUBLIC_USE_LOCAL_MEDIA: 'true',
  },
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
