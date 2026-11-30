// 產生「單一檔案版」的網站：一個 index.html 就包含全部的程式、樣式和資料
// 用法：npm run build:single → 產生 dist-single/index.html
//
// 做的事情：
// 1. 用 Vite 建置一次（程式不拆成好幾個檔、路徑用相對路徑）
// 2. 把建置出來的 JS、CSS 直接塞進 index.html
// 3. 把 trips.json、europe.geojson 用 <script type="application/json"> 嵌進去
//    （src/main.js 會先找嵌入的資料，找不到才去下載）
// 產生的檔案直接用瀏覽器打開就能用，也可以直接放上 GitHub Pages。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'dist-single');

await build({
  root,
  configFile: path.join(root, 'vite.config.js'),
  base: './',
  publicDir: false, // 資料改成嵌入，不用複製 public/ 裡的檔案
  logLevel: 'warn',
  build: {
    outDir,
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    chunkSizeWarningLimit: 5000,
    rolldownOptions: { output: { codeSplitting: false } }, // 全部程式合成一個檔
  },
});

const read = (p) => fs.readFileSync(p, 'utf8');
let html = read(path.join(outDir, 'index.html'));

// 嵌入的文字裡不能出現 </script>，不然瀏覽器會以為 script 在那裡結束
const safeScript = (code) => code.replace(/<\/script/gi, '<\\/script');
const safeJson = (text) => JSON.stringify(JSON.parse(text)).replace(/</g, '\\u003c');

// 1. JS
html = html.replace(/<script type="module" crossorigin src="\.\/(assets\/[^"]+\.js)"><\/script>/, (_, file) => {
  const js = read(path.join(outDir, file));
  return `<script type="module">\n${safeScript(js)}\n</script>`;
});
// 2. CSS
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/[^"]+\.css)">/, (_, file) => {
  return `<style>\n${read(path.join(outDir, file))}\n</style>`;
});
// 3. 資料
const data = ['trips.json', 'europe.geojson']
  .map((name) => {
    const text = read(path.join(root, 'public/data', name));
    return `<script type="application/json" data-file="${name}">${safeJson(text)}</script>`;
  })
  .join('\n');
html = html.replace('</head>', `${data}\n</head>`);

// 檢查：不應該再參照任何外部的 assets 檔案
const leftovers = html.match(/(?:src|href)="\.\/assets\/[^"]+"/g);
if (leftovers) {
  console.error(`✗ 還有沒嵌進去的檔案：${leftovers.join(', ')}`);
  process.exit(1);
}

// 只留下 index.html
fs.rmSync(path.join(outDir, 'assets'), { recursive: true, force: true });
fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log(`✓ 單一檔案版：dist-single/index.html（${(html.length / 1024 / 1024).toFixed(2)} MB）`);
