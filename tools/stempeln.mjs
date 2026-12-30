// Hängt an jede Programmdatei einen Stempel aus ihrem Inhalt (…/rtc.js?v=3fa9c1). So mischt der Browser nach einem
// Update nie alte und neue Dateien. Vor jedem Hochladen ausführen: node tools/stempeln.mjs
import { createHash } from 'node:crypto'; import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), v = (f) => createHash('sha256').update(readFileSync(path.join(root, f))).digest('hex').slice(0, 8);
const walk = (d) => readdirSync(path.join(root, d)).flatMap((n) => { const f = `${d}/${n}`; return statSync(path.join(root, f)).isDirectory() ? walk(f) : f.endsWith('.js') ? [f] : []; });
const imports = { three: './vendor/three/three.module.js', 'three/addons/': './vendor/three/addons/', 'three/examples/jsm/': './vendor/three/addons/', n8ao: './vendor/n8ao/N8AO.js', postprocessing: './vendor/n8ao/postprocessing-stub.js' };
for (const f of walk('src').filter((x) => x !== 'src/main.js')) imports['./' + f] = `./${f}?v=${v(f)}`;
let h = readFileSync(path.join(root, 'index.html'), 'utf8');
h = h.replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">\n${JSON.stringify({ imports }, null, 1)}\n</script>`)
  .replace(/src="src\/main\.js[^"]*"/, `src="src/main.js?v=${v('src/main.js')}"`).replace(/href="css\/(\w+)\.css[^"]*"/g, (_, n) => `href="css/${n}.css?v=${v(`css/${n}.css`)}"`);
writeFileSync(path.join(root, 'index.html'), h); console.log(Object.keys(imports).length - 5, 'Dateien gestempelt');
