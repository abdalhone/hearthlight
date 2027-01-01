// Takes only the animations we use out of a .glb and throws away the rest.  node slim.mjs in.glb out.glb name,name,...
import fs from 'node:fs';
const [, , from, to, keep = ''] = process.argv;
const names = keep.split(',').filter(Boolean);
const b = fs.readFileSync(from);
const jl = b.readUInt32LE(12);
const j = JSON.parse(b.subarray(20, 20 + jl));
const bin = b.subarray(28 + jl);
const seen = new Set();
j.animations = (j.animations || []).filter((a) => {
  a.name = a.name.split('|').pop();
  return names.includes(a.name) && !seen.has(a.name) && seen.add(a.name);
});
if (!j.animations.length) delete j.animations;
const acc = [];
const useA = (i) => (i == null ? i : (acc.includes(i) || acc.push(i), acc.indexOf(i)));
for (const m of j.meshes) for (const p of m.primitives) {
  delete p.attributes.TEXCOORD_0;
  for (const k in p.attributes) p.attributes[k] = useA(p.attributes[k]);
  p.indices = useA(p.indices);
}
for (const s of j.skins || []) s.inverseBindMatrices = useA(s.inverseBindMatrices);
for (const a of j.animations || []) for (const s of a.samplers) (s.input = useA(s.input)), (s.output = useA(s.output));
j.accessors = acc.map((i) => j.accessors[i]);
const views = [];
const useV = (i) => (views.includes(i) || views.push(i), views.indexOf(i));
for (const a of j.accessors) if (a.bufferView != null) a.bufferView = useV(a.bufferView);
const parts = [];
let at = 0;
j.bufferViews = views.map((i) => {
  const v = j.bufferViews[i];
  const e = v.extensions?.EXT_meshopt_compression || v;
  parts.push(bin.subarray(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength), Buffer.alloc((4 - (e.byteLength % 4)) % 4));
  e.byteOffset = at;
  at += e.byteLength + ((4 - (e.byteLength % 4)) % 4);
  return v;
});
const own = j.bufferViews.some((v) => v.extensions) ? 0 : 0;
for (const v of j.bufferViews) if (v.extensions) v.extensions.EXT_meshopt_compression.buffer = own;
// (the unpacked buffer is only a size: the decoder fills it)
if (j.buffers.length > 1) for (const v of j.bufferViews) v.buffer = 1;
j.buffers[0].byteLength = at;
delete j.images; delete j.textures; delete j.samplers;
for (const m of j.materials || []) if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.baseColorTexture;
let js = Buffer.from(JSON.stringify(j));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
const h = Buffer.alloc(20);
h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + at, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
const h2 = Buffer.alloc(8);
h2.writeUInt32LE(at, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(to, Buffer.concat([h, js, h2, ...parts]));
console.log(to, (fs.statSync(from).size / 1024) | 0, '->', (fs.statSync(to).size / 1024) | 0, 'KB', seen.size, 'animations');
