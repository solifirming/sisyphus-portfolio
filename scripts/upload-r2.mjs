#!/usr/bin/env node
/**
 * 零外部依赖 Cloudflare R2 增量批量同步脚本（AWS Signature V4 + Node 内置 fetch/crypto）
 * 用法：
 *   node scripts/upload-r2.mjs             # 读取 .env 并增量上传 public/media/ 至 R2
 *   node scripts/upload-r2.mjs --dry-run   # 仅扫描本地媒体清单与目标映射，不发网络请求
 *   node scripts/upload-r2.mjs --force     # 忽略远程 ETag 强制覆盖上传
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..');
const MEDIA_ROOT = path.join(SITE_ROOT, 'public', 'media');
const ENV_FILE = path.join(SITE_ROOT, '.env');

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run');
const FORCE = args.has('--force');

const MIME_MAP = {
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function loadDotEnv(raw) {
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function walkFiles(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function md5Hex(buf) {
  return crypto.createHash('md5').update(buf).digest('hex');
}

function hmac(key, msg) {
  return crypto.createHmac('sha256', key).update(msg).digest();
}

function encodeS3Path(key) {
  return key
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function signRequest({ method, host, canonicalUri, payloadHash, accessKeyId, secretAccessKey, now }) {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = iso;
  const dateStamp = iso.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(Buffer.from(canonicalRequest, 'utf8')),
  ].join('\n');

  const kDate = hmac(Buffer.from(`AWS4${secretAccessKey}`, 'utf8'), dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

async function headObject(cfg, key) {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeS3Path(key)}`;
  const payloadHash = sha256Hex(Buffer.alloc(0));
  const { amzDate, authorization } = signRequest({
    method: 'HEAD',
    host,
    canonicalUri,
    payloadHash,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    now: new Date(),
  });

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: 'HEAD',
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`HEAD ${key} failed with HTTP ${res.status}`);
  }
  return (res.headers.get('etag') || '').replace(/"/g, '').toLowerCase();
}

async function putObject(cfg, key, buf, contentType) {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeURIComponent(cfg.bucket)}/${encodeS3Path(key)}`;
  const payloadHash = sha256Hex(buf);
  const { amzDate, authorization } = signRequest({
    method: 'PUT',
    host,
    canonicalUri,
    payloadHash,
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    now: new Date(),
  });

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
    body: buf,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`PUT ${key} failed (${res.status}): ${errText.slice(0, 180)}`);
  }
}

async function withRetry(fn, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < retries) {
        await new Promise((r) => setTimeout(r, 400 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

async function main() {
  try {
    const rawEnv = await fs.readFile(ENV_FILE, 'utf8');
    loadDotEnv(rawEnv);
  } catch {
    // .env 不存在时允许从系统环境变量读取或走 --dry-run
  }

  const assetsOrigin = (process.env.PUBLIC_ASSETS_ORIGIN || 'https://assets.srzf.asia').replace(/\/+$/, '');
  const cfg = {
    accountId: process.env.R2_ACCOUNT_ID || '',
    bucket: process.env.R2_BUCKET || '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
  };

  if (!DRY_RUN) {
    const missing = Object.entries({
      R2_ACCOUNT_ID: cfg.accountId,
      R2_BUCKET: cfg.bucket,
      R2_ACCESS_KEY_ID: cfg.accessKeyId,
      R2_SECRET_ACCESS_KEY: cfg.secretAccessKey,
    })
      .filter(([, v]) => !v || v.startsWith('your_'))
      .map(([k]) => k);

    if (missing.length) {
      console.error(`缺少 R2 凭据环境变量: ${missing.join(', ')}`);
      console.error('请复制 .env.example 为 .env 并填入真实凭据后再执行 npm run upload:r2');
      process.exit(1);
    }
  }

  const files = (await walkFiles(MEDIA_ROOT)).sort();
  if (!files.length) {
    console.log('未在 public/media/ 下找到任何媒体文件。');
    return;
  }

  let totalBytes = 0;
  const tasks = files.map((file) => {
    const relPosix = path.relative(MEDIA_ROOT, file).split(path.sep).join('/');
    const key = `media/${relPosix}`;
    const ext = path.extname(file).toLowerCase();
    const mime = MIME_MAP[ext] || 'application/octet-stream';
    return { file, key, mime };
  });

  for (const t of tasks) {
    const st = await fs.stat(t.file);
    t.size = st.size;
    totalBytes += st.size;
  }

  console.log(
    `${DRY_RUN ? '[DRY-RUN] ' : ''}扫描到 ${tasks.length} 个媒体文件，总计 ${(totalBytes / 1024 / 1024).toFixed(2)} MB，目标域: ${assetsOrigin}`
  );

  if (DRY_RUN) {
    for (const t of tasks) {
      console.log(`  - ${t.key} (${t.mime}, ${(t.size / 1024).toFixed(1)} KB) -> ${assetsOrigin}/${t.key}`);
    }
    console.log(`[DRY-RUN] 核对完成，示例地址: ${assetsOrigin}/${tasks[0].key}`);
    return;
  }

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  let cursor = 0;
  const CONCURRENCY = 4;

  async function worker() {
    while (cursor < tasks.length) {
      const idx = cursor++;
      const item = tasks[idx];
      try {
        const buf = await fs.readFile(item.file);
        const localMd5 = md5Hex(buf);
        if (!FORCE) {
          const remoteEtag = await withRetry(() => headObject(cfg, item.key));
          if (remoteEtag && remoteEtag === localMd5) {
            skipped += 1;
            continue;
          }
        }
        await withRetry(() => putObject(cfg, item.key, buf, item.mime));
        uploaded += 1;
        console.log(`[UPLOAD] ${item.key} (${(item.size / 1024).toFixed(1)} KB)`);
      } catch (err) {
        failed += 1;
        console.error(`[FAIL] ${item.key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tasks.length) }, () => worker()));

  console.log(
    `R2 同步结束：总计 ${tasks.length} 个文件 | 新传/更新 ${uploaded} | 跳过一致 ${skipped} | 失败 ${failed}`
  );
  if (tasks.length > 0) {
    console.log(`线上抽检地址: ${assetsOrigin}/${tasks[0].key}`);
  }
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
