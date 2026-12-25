// Downloads the free source models (all by Kay Lousberg, CC0) and writes the small files this game bundles:
//   assets/props.glb   the furniture and kitchen pieces the floor uses, two small colour textures
//   assets/heads.json  four heads baked to the head bone, each vertex with its colour and palette cell
//   assets/anims.glb   the shared skeleton and the clips the game plays
//   node games/floor/scripts/assets.mjs     (never run by the build: the results are committed)
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { NodeIO, Document } from '@gltf-transform/core';
import { prune, resample, dedup, textureCompress, mergeDocuments, unpartition } from '@gltf-transform/functions';
import sharp from 'sharp';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets');
const CACHE = path.join(os.tmpdir(), 'floor-assets');
const RAW = 'https://raw.githubusercontent.com/KayKit-Game-Assets/';
const CHAR = `${RAW}KayKit-Character-Pack-Adventures-1.0/main/addons/kaykit_character_pack_adventures/Characters/gltf/`;
const FURN = `${RAW}KayKit-Furniture-Bits-1.0/main/addons/kaykit_furniture_bits/Assets/gltf/`;
const REST = `${RAW}KayKit-Restaurant-Bits-1.0/main/addons/kaykit_restaurant_bits/Assets/gltf/`;
const furniture = 'armchair armchair_pillows bed_single_A bed_single_B book_set book_single cabinet_medium cabinet_medium_decorated cabinet_small cactus_medium_A cactus_small_A cactus_small_B chair_A chair_B chair_C chair_stool couch_pillows lamp_standing lamp_table pictureframe_large_A pictureframe_large_B pictureframe_medium pictureframe_small_B pictureframe_standing_A pictureframe_standing_B rug_oval_A rug_oval_B rug_rectangle_A rug_rectangle_B rug_rectangle_stripes_A rug_rectangle_stripes_B shelf_A_big shelf_B_large_decorated shelf_B_small_decorated table_low table_medium table_medium_long table_small'.split(' ');
const restaurant = 'crate dishrack_plates fridge_A_decorated kitchencounter_sink kitchencounter_straight_A kitchencounter_straight_A_decorated kitchencounter_straight_B kitchentable_A_large oven stove_multi_decorated pot_A_stew bowl plate papertowel jar_A_medium jar_B_medium table_round_B'.split(' ');
const CLIPS = new Set('Idle Unarmed_Idle Walking_A Walking_C Running_A Interact PickUp Use_Item Cheer Sit_Chair_Idle Lie_Idle Lie_StandUp Death_A Hit_A'.split(' '));

async function get(url) {
  const f = path.join(CACHE, url.slice(RAW.length).replace(/\//g, '_'));
  if (existsSync(f)) return readFile(f);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = Buffer.from(await r.arrayBuffer());
  await writeFile(f, b);
  return b;
}
const io = new NodeIO();
async function gltf(base, name) {
  const json = JSON.parse((await get(`${base}${name}.gltf`)).toString());
  const resources = {};
  for (const u of [...(json.buffers || []), ...(json.images || [])]) if (u.uri && !u.uri.startsWith('data:')) resources[u.uri] = new Uint8Array(await get(base + u.uri));
  return io.readJSON({ json, resources });
}

await mkdir(CACHE, { recursive: true });
await mkdir(OUT, { recursive: true });

// ---- furniture ----
const all = new Document();
const scene = all.createScene('props');
for (const [base, names, tag] of [[FURN, furniture, ''], [REST, restaurant, 'k_']])
  for (const n of names) {
    const d = await gltf(base, n);
    const map = mergeDocuments(all, d);
    const src = d.getRoot().listScenes()[0];
    const holder = all.createNode(tag + n);
    for (const c of src.listChildren()) holder.addChild(map.get(c));
    map.get(src).dispose();
    scene.addChild(holder);
  }
all.getRoot().setDefaultScene(scene);
await all.transform(dedup(), textureCompress({ encoder: sharp, targetFormat: 'png', resize: [256, 256] }), prune(), unpartition());
const props = await io.writeBinary(all);
await writeFile(path.join(OUT, 'props.glb'), props);

// ---- heads ----
// The pack's faces frown. Each eyebrow (a small hair-coloured island above an eye) is turned a little, so they look calm.
function softenBrows(h) {
  const n = h.k.length;
  const up = Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const same = new Map();
  for (let i = 0; i < n; i++) {
    const key = h.p.slice(i * 3, i * 3 + 3).map((v) => v.toFixed(3)).join();
    if (same.has(key)) up[find(i)] = find(same.get(key));
    else same.set(key, i);
  }
  for (let t = 0; t < h.i.length; t += 3) { up[find(h.i[t])] = find(h.i[t + 1]); up[find(h.i[t + 1])] = find(h.i[t + 2]); }
  const isl = {};
  for (let i = 0; i < n; i++) (isl[find(i)] ||= []).push(i);
  for (const v of Object.values(isl)) {
    if (!v.every((i) => h.k[i] === 1)) continue;
    const c = [0, 1, 2].map((a) => [Math.min(...v.map((i) => h.p[i * 3 + a])), Math.max(...v.map((i) => h.p[i * 3 + a]))]);
    const mid = c.map(([a, b]) => (a + b) / 2);
    if (c[0][1] - c[0][0] > 0.34 || c[1][1] - c[1][0] > 0.25 || mid[2] < 0.3 || mid[1] < 0.42 || Math.abs(mid[0]) < 0.08) continue;
    const a = -Math.sign(mid[0]) * 0.34;
    for (const i of v) {
      const [x, y] = [h.p[i * 3] - mid[0], h.p[i * 3 + 1] - mid[1]];
      h.p[i * 3] = +(mid[0] + x * Math.cos(a) - y * Math.sin(a)).toFixed(4);
      h.p[i * 3 + 1] = +(mid[1] + 0.012 + x * Math.sin(a) + y * Math.cos(a)).toFixed(4);
    }
    console.log('  brow turned', v.length);
  }
}
const heads = {};
for (const [key, file, mesh] of [['short', 'Knight', 'Knight_Head'], ['bald', 'Barbarian', 'Barbarian_Head'], ['bun', 'Mage', 'Mage_Head'], ['long', 'Rogue', 'Rogue_Head']]) {
  const d = await io.readBinary(new Uint8Array(await get(`${CHAR}${file}.glb`)));
  const node = d.getRoot().listNodes().find((n) => n.getName() === mesh);
  const bone = d.getRoot().listNodes().find((n) => n.getName() === 'head').getWorldTranslation();
  const h = { p: [], n: [], c: [], k: [], i: [] };
  for (const pr of node.getMesh().listPrimitives()) {
    const img = pr.getMaterial().getBaseColorTexture().getImage();
    const { data, info } = await sharp(Buffer.from(img)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const base = h.p.length / 3;
    const [P, N, T] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((a) => pr.getAttribute(a));
    for (let i = 0; i < P.getCount(); i++) {
      const p = P.getElement(i, []);
      h.p.push(...p.map((v, a) => +(v - bone[a]).toFixed(4)));
      h.n.push(...N.getElement(i, []).map((v) => +v.toFixed(3)));
      const [u, v] = T.getElement(i, []);
      const x = Math.min(info.width - 1, Math.floor(u * info.width));
      const y = Math.min(info.height - 1, Math.floor(v * info.height));
      const o = (y * info.width + x) * info.channels;
      h.c.push(data[o], data[o + 1], data[o + 2]);
      h.k.push(Math.floor(u * 8) + Math.floor(v * 4) * 8);
    }
    for (const i of pr.getIndices().getArray()) h.i.push(base + i);
  }
  softenBrows(h);
  heads[key] = h;
}
const js = JSON.stringify(heads);
await writeFile(path.join(OUT, 'heads.json'), js);

// ---- skeleton and clips ----
const an = await io.readBinary(new Uint8Array(await get(`${CHAR}Knight.glb`)));
for (const a of an.getRoot().listAnimations()) {
  const keep = CLIPS.has(a.getName());
  for (const c of a.listChannels()) {
    const n = c.getTargetNode();
    if (keep && n && !/IK|control-/.test(n.getName())) continue;
    const s = c.getSampler();
    c.dispose();
    if (s && !s.listParents().some((p) => p.propertyType === 'AnimationChannel')) s.dispose();
  }
  if (!keep) a.dispose();
}
for (const n of an.getRoot().listNodes()) if (n.getMesh()) n.dispose();
for (const s of an.getRoot().listSkins()) s.dispose();
for (const m of an.getRoot().listMeshes()) m.dispose();
await an.transform(resample({ tolerance: 5e-4 }), dedup(), prune({ keepLeaves: true }));
const anims = await io.writeBinary(an);
await writeFile(path.join(OUT, 'anims.glb'), anims);
console.log(`props ${(props.length / 1024) | 0} KB, heads ${(js.length / 1024) | 0} KB, anims ${(anims.length / 1024) | 0} KB`);
for (const [k, h] of Object.entries(heads)) {
  const m = {};
  h.k.forEach((c, i) => (m[c] ||= { n: 0, rgb: h.c.slice(i * 3, i * 3 + 3).join(',') }).n++);
  console.log(k, JSON.stringify(m));
}
