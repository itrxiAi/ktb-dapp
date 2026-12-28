/**
 * 构建后降级：Next.js 15 默认只面向现代浏览器，输出含 ?./??/私有字段等
 * 语法，老内核（如小米浏览器 Chrome/71）解析即崩。
 * 这里用 esbuild 把客户端 chunk 降级到 chrome64 可解析语法。
 *
 * 关键点：降级会改写内容，必须同时换文件名 hash（旧 chunk 被 CDN/浏览器
 * 按 immutable 缓存了一年，URL 不变就永远读到旧内容）。改名后对 .next
 * 内所有文本引用做全局替换，保持引用一致。
 */
import { transformSync } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const NEXT_DIR = path.join(process.cwd(), '.next');
const STATIC_DIR = path.join(NEXT_DIR, 'static');
const TARGET = 'chrome64';
const SKIP_DIRS = new Set(['cache']);
const TEXT_EXT = new Set(['.js', '.json', '.html', '.rsc', '.txt', '.mjs']);

/** 收集 .next 下所有文本文件（跳过 cache 和二进制） */
function collectTextFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      collectTextFiles(path.join(dir, entry.name), out);
    } else if (TEXT_EXT.has(path.extname(entry.name))) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

if (!fs.existsSync(STATIC_DIR)) {
  console.error('downlevel: .next/static 不存在，跳过');
  process.exit(0);
}

// 1. 降级所有 static JS，内容变化的重命名（换 hash）
const hashMap = new Map();
let scanned = 0;
let rewritten = 0;

function walkChunks(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkChunks(p);
      continue;
    }
    if (!entry.name.endsWith('.js')) continue;
    scanned++;
    const src = fs.readFileSync(p, 'utf8');
    const out = transformSync(src, {
      target: TARGET,
      minify: true,
      legalComments: 'none',
    }).code;
    if (out === src) continue;
    rewritten++;

    const m = entry.name.match(/^(.*[-.])([0-9a-f]{16})(\.js)$/);
    const newHash = crypto.createHash('sha256').update(out).digest('hex').slice(0, 16);
    let newName;
    if (m) {
      newName = `${m[1]}${newHash}${m[3]}`;
      if (m[2] !== newHash) hashMap.set(m[2], newHash);
    } else {
      // 固定名文件（_buildManifest.js 等）不能改名
      newName = entry.name;
    }
    fs.writeFileSync(path.join(dir, newName), out);
    if (newName !== entry.name) fs.unlinkSync(p);
  }
}

walkChunks(STATIC_DIR);

// 2. 全局替换旧 hash → 新 hash（清单、webpack runtime、RSC payload、预渲染 HTML）
let replacedFiles = 0;
if (hashMap.size) {
  for (const file of collectTextFiles(NEXT_DIR)) {
    let content = fs.readFileSync(file, 'utf8');
    let touched = false;
    for (const [oldHash, newHash] of hashMap) {
      if (content.includes(oldHash)) {
        content = content.split(oldHash).join(newHash);
        touched = true;
      }
    }
    if (touched) {
      fs.writeFileSync(file, content);
      replacedFiles++;
    }
  }
}

console.log(
  `downlevel: 扫描 ${scanned} 个 chunk，降级改写 ${rewritten} 个（target=${TARGET}），` +
    `改名 ${hashMap.size} 个，引用替换 ${replacedFiles} 个文件`
);
