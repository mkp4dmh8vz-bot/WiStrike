// Holt die Symbole aus der Testseite (?show=icon) und legt sie als PNG ab. Danach macht icons.py daraus WebP und Silhouetten.
// tools/heavy.sh node tools/models/icons.mjs <ordner>
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright'), root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), out = process.argv[2], port = 21000 + Math.floor(Math.random() * 9000);
fs.mkdirSync(out, { recursive: true }); const srv = spawn(process.execPath, [path.join(root, 'tools/serve.mjs'), port], { stdio: 'pipe' }); await new Promise((r) => srv.stdout.once('data', r));
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await br.newPage({ viewport: { width: 1152, height: 480 } }); pg.on('pageerror', (e) => console.log(e.message));
await pg.goto(`http://localhost:${port}/dev/models.html?show=icon&alpha=1`); await pg.waitForFunction('window.__ready === true', null, { timeout: 180000 });
const m = await pg.evaluate('window.__icons || {}'); for (const [k, v] of Object.entries(m)) fs.writeFileSync(path.join(out, k + '.png'), Buffer.from(v.split(',')[1], 'base64')); console.log(Object.keys(m).length, 'Symbole'); await br.close(); srv.kill();
