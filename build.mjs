// Builds the 3D Print Hub into dist/:
//   dist/index.html            <- src/hub/        (landing page)
//   dist/<tool>/index.html     <- src/<tool>/     (every folder with main.js + index.html)
// Each page is one self-contained file (three.js, manifold and its WASM inlined; works offline).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync, statSync } from 'node:fs';

async function buildPage(dir, outFile) {
  let html = readFileSync(`${dir}/index.html`, 'utf8');
  if (existsSync(`${dir}/main.js`)) {
    const out = await build({
      entryPoints: [`${dir}/main.js`],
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
    html = html.split('<script>/*APP*/</script>').join(`<script type="module">${js}</script>`);
  }
  const dest = `dist/${outFile}`;
  mkdirSync(dest.slice(0, dest.lastIndexOf('/')), { recursive: true });
  writeFileSync(dest, html);
  console.log(`${dest}  ${(html.length / 1024).toFixed(0)} KB`);
}

// Hub landing page (main.js optional).
if (existsSync('src/hub/index.html')) await buildPage('src/hub', 'index.html');

// Tools: any src/<tool>/ with main.js + index.html (hub excluded).
for (const name of readdirSync('src')) {
  const dir = `src/${name}`;
  if (name === 'hub' || !statSync(dir).isDirectory()) continue;
  if (!existsSync(`${dir}/main.js`) || !existsSync(`${dir}/index.html`)) {
    console.log(`skip ${dir} (needs main.js + index.html)`);
    continue;
  }
  await buildPage(dir, `${name}/index.html`);
}

// Static files (llms.txt, ...) are copied to dist/.
if (existsSync('public')) {
  for (const f of readdirSync('public')) {
    copyFileSync(`public/${f}`, `dist/${f}`);
    console.log(`dist/${f}`);
  }
}
