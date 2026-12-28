/**
 * 构建后降级：Next.js 15 默认只面向现代浏览器，输出含 ?./??/私有字段等
 * 语法，老内核（如小米浏览器 Chrome/71）解析即崩。
 * 这里用 esbuild 把客户端 chunk 原地降级到 chrome64 可解析语法。
 */
import { transformSync } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.cwd(), '.next', 'static');
const TARGET = 'chrome64';

let files = 0;
let changed = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.name.endsWith('.js')) {
      files++;
      const src = fs.readFileSync(p, 'utf8');
      const out = transformSync(src, {
        target: TARGET,
        minify: true,
        legalComments: 'none',
      }).code;
      if (out !== src) {
        fs.writeFileSync(p, out);
        changed++;
      }
    }
  }
}

if (!fs.existsSync(ROOT)) {
  console.error('downlevel: .next/static 不存在，跳过');
  process.exit(0);
}

walk(ROOT);
console.log(`downlevel: 扫描 ${files} 个 chunk，降级改写 ${changed} 个（target=${TARGET}）`);
