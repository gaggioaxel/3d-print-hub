// Builds dist/index.html: one self-contained file (works offline too) with
// three.js, the manifold engine and its WASM inlined.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  minify: true,
  write: false,
  loader: { '.wasm': 'binary' },
  external: ['module', 'fs', 'path', 'url', 'node:*'],
  logLevel: 'warning',
});
const js = out.outputFiles[0].text.replaceAll('</script', '<\\/script');
const html = readFileSync('src/index.html', 'utf8').split('<script>/*APP*/</script>').join(`<script type="module">${js}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB`);

// Static files (llms.txt, ...) are copied next to index.html.
if (existsSync('public')) {
  for (const f of readdirSync('public')) {
    copyFileSync(`public/${f}`, `dist/${f}`);
    console.log(`dist/${f}`);
  }
}
