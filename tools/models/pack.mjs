// Verdichtet GLB-Dateien mit meshoptimizer (EXT_meshopt_compression), damit der Download klein bleibt.
// node tools/models/pack.mjs <ein.glb> <aus.glb>   (sucht meshoptimizer in $MESHOPT oder im Scratchpad)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.MESHOPT || '/tmp/claude-0/s/203821187260/scratchpad/models/npm/node_modules/meshoptimizer';
const { MeshoptEncoder } = await import(pathToFileURL(path.join(dir, 'meshopt_encoder.js')).href);
await MeshoptEncoder.ready;

export function pack(input, output) {
  const buf = fs.readFileSync(input);
  const jl = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + jl).toString());
  const bin = buf.subarray(20 + jl + 8);
  const get = (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const o = v.byteOffset + (a.byteOffset || 0), len = a.count * n * T.BYTES_PER_ELEMENT;
    return { data: new T(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + len)), n, count: a.count, acc: a };
  };
  const chunks = [], views = [], accs = []; let size = 0, fallback = 0;
  const pushRaw = (u8) => { while (size % 4) { chunks.push(Buffer.alloc(1)); size++; } const o = size; chunks.push(Buffer.from(u8)); size += u8.length; return o; };
  const comp = (u8, count, stride, mode, filter) => {
    const enc = MeshoptEncoder.encodeGltfBuffer(u8, count, stride, mode, 0), o = pushRaw(enc);
    const fo = fallback; fallback += count * stride; while (fallback % 4) fallback++;
    const e = { buffer: 0, byteOffset: o, byteLength: enc.length, byteStride: stride, count, mode };
    if (filter && filter !== 'NONE') e.filter = filter;
    const v = { buffer: 1, byteOffset: fo, byteLength: count * stride, extensions: { EXT_meshopt_compression: e } };
    if (mode === 'ATTRIBUTES') { v.byteStride = stride; v.target = 34962; } else v.target = 34963;
    views.push(v); return views.length - 1;
  };
  const bytes = (t) => new Uint8Array(t.buffer, t.byteOffset, t.byteLength);
  for (const m of j.meshes || []) for (const p of m.primitives) {
    // Reihenfolge der Dreiecke und Punkte für die Grafikkarte ordnen
    const src = get(p.indices), idx = new Uint32Array(src.data), nv = get(p.attributes.POSITION).count;
    const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, true);
    const re = (a) => { const o = new a.data.constructor(unique * a.n); for (let i = 0; i < nv; i++) { const k = remap[i]; if (k !== 0xffffffff) for (let c = 0; c < a.n; c++) o[k * a.n + c] = a.data[i * a.n + c]; } return o; };
    const at = {};
    for (const [name, ai] of Object.entries(p.attributes)) {
      const a = get(ai), d = re(a), acc = { count: unique };
      if (name === 'POSITION') {
        // Fließkommazahlen mit verkürzter Genauigkeit (etwa 1/100 mm bei Waffen)
        const e = MeshoptEncoder.encodeFilterExp(d, unique, 12, 15, 'SharedVector');
        acc.bufferView = comp(e, unique, 12, 'ATTRIBUTES', 'EXPONENTIAL'); acc.componentType = 5126; acc.type = 'VEC3'; acc.min = a.acc.min; acc.max = a.acc.max;
      } else if (name === 'NORMAL' || name === 'TANGENT') {
        const f = new Float32Array(unique * 4);
        for (let i = 0; i < unique; i++) { f[i * 4] = d[i * a.n]; f[i * 4 + 1] = d[i * a.n + 1]; f[i * 4 + 2] = d[i * a.n + 2]; f[i * 4 + 3] = a.n === 4 ? d[i * 4 + 3] : 0; }
        const e = MeshoptEncoder.encodeFilterOct(f, unique, 8, 11);
        acc.bufferView = comp(e, unique, 8, 'ATTRIBUTES', 'OCTAHEDRAL'); acc.componentType = 5122; acc.normalized = true; acc.type = name === 'NORMAL' ? 'VEC3' : 'VEC4';
      } else if (name.startsWith('TEXCOORD')) {
        const q = new Uint16Array(unique * 2); for (let i = 0; i < unique * 2; i++) q[i] = Math.round(Math.min(1, Math.max(0, d[i])) * 65535);
        acc.bufferView = comp(bytes(q), unique, 4, 'ATTRIBUTES'); acc.componentType = 5123; acc.normalized = true; acc.type = 'VEC2';
      } else if (name.startsWith('WEIGHTS')) {
        const q = new Uint8Array(unique * 4);
        for (let i = 0; i < unique; i++) { let s = 0, big = 0; for (let c = 0; c < 4; c++) { q[i * 4 + c] = Math.round(d[i * 4 + c] * 255); s += q[i * 4 + c]; if (q[i * 4 + c] > q[i * 4 + big]) big = c; } q[i * 4 + big] += 255 - s; }
        acc.bufferView = comp(q, unique, 4, 'ATTRIBUTES'); acc.componentType = 5121; acc.normalized = true; acc.type = 'VEC4';
      } else { acc.bufferView = comp(bytes(d), unique, a.n * d.BYTES_PER_ELEMENT, 'ATTRIBUTES'); acc.componentType = a.acc.componentType; acc.type = a.acc.type; }
      accs.push(acc); at[name] = accs.length - 1;
    }
    const small = unique <= 65535, out = small ? new Uint16Array(idx) : idx;
    accs.push({ bufferView: comp(bytes(out), out.length, small ? 2 : 4, 'TRIANGLES'), componentType: small ? 5123 : 5125, count: out.length, type: 'SCALAR' });
    p.attributes = at; p.indices = accs.length - 1;
  }
  for (const s of j.skins || []) if (s.inverseBindMatrices !== undefined) {
    const a = get(s.inverseBindMatrices), o = pushRaw(bytes(a.data));
    views.push({ buffer: 0, byteOffset: o, byteLength: a.data.byteLength }); accs.push({ bufferView: views.length - 1, componentType: 5126, count: a.count, type: 'MAT4' }); s.inverseBindMatrices = accs.length - 1;
  }
  j.bufferViews = views; j.accessors = accs;
  j.buffers = [{ byteLength: size }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  j.extensionsUsed = ['EXT_meshopt_compression', 'KHR_mesh_quantization']; j.extensionsRequired = j.extensionsUsed;
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
  let b = Buffer.concat(chunks); b = Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const h = Buffer.alloc(20); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + js.length + 8 + b.length, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(b.length, 0); h2.writeUInt32LE(0x004e4942, 4);
  fs.writeFileSync(output, Buffer.concat([h, js, h2, b]));
  return [buf.length, h.length + js.length + 8 + b.length];
}

if (process.argv[2]) {
  const [a, b] = pack(process.argv[2], process.argv[3]);
  console.log(`${path.basename(process.argv[3])}: ${(a / 1024).toFixed(0)} KB -> ${(b / 1024).toFixed(0)} KB`);
}
