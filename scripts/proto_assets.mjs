// Thornwood Edge's 3D characters (proto/DESIGN.md §5a): downloads the exact source files, checks
// them against the sha256 sums recorded here, and writes the optimised files the game bundles:
//
//   proto/assets/<body>.glb   one per body (Knight, Barbarian, Mage, Rogue, Rogue_Hooded):
//                             meshes and the shared rig, NO animations, the atlas at 256 px,
//                             quantised geometry (KHR_mesh_quantization)
//   proto/assets/anims.glb    ONE animation library for the shared rig (the clips the game plays,
//                             only the bones that deform, redundant keys removed)
//   proto/assets/cur.glb      the bramble cur: the glTF sample Fox (CC-BY 4.0), atlas at 128 px
//   proto/assets/MANIFEST.json  the sources' and the outputs' sha256 (tests check the files)
//   proto/assets/clips.json   what the game needs to know about each clip, measured here: its
//                             length, where the blade passes (an attack's hit frame), and how fast
//                             the feet carry a walk or a run (so the clip's speed follows the
//                             ground speed and the feet never slide)
//
//   node scripts/proto_assets.mjs [--cache <dir>] [--offline]
//
// Sources (all reachable on raw.githubusercontent.com): the KayKit Character Pack: Adventurers
// 1.0 by Kay Lousberg (CC0) and the Khronos glTF sample Fox (CC-BY 4.0: see proto/CREDITS.md).
// Never run by the game's build: the optimised files are committed.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, quantize, resample, dedup, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'proto/assets');

const KAYKIT = 'https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/main';
const CHARS = `${KAYKIT}/addons/kaykit_character_pack_adventures/Characters/gltf`;
export const SOURCES = Object.freeze({
  'Knight.glb': { url: `${CHARS}/Knight.glb`, sha256: '60428e3abc09ba83e595d256e3af8c5c976b46cdae599f0802fc82b4a3445168' },
  'Barbarian.glb': { url: `${CHARS}/Barbarian.glb`, sha256: 'cefc311a0e10c7858b6141f5ada7e33268727564fb8ac1347aab97d000669cc6' },
  'Mage.glb': { url: `${CHARS}/Mage.glb`, sha256: 'cf898585da33fab50c724d31605fb931eb2912e6d2280092141e98ca81ad507d' },
  'Rogue.glb': { url: `${CHARS}/Rogue.glb`, sha256: 'e825437cd4d2ee9c1960b517a74a69101e33eb409ae7fa8cedc7134a998fbb7d' },
  'Rogue_Hooded.glb': { url: `${CHARS}/Rogue_Hooded.glb`, sha256: '93e6e25213009952276d9cf34f5d96a243767334c66f280db0433ddfabb91545' },
  'LICENSE.txt': { url: `${KAYKIT}/LICENSE.txt`, sha256: 'ae322141814056dda0deea7540d74c41d87aee1da319977cd1bd84ee5a923629' },
  'Fox.glb': { url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/glTF-Binary/Fox.glb', sha256: 'd97044e701822bac5a62696459b27d7b375aada5de8574ed4362edbba94771f7' },
});

export const BODIES = Object.freeze(['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded']);

// The clips the game plays (render/actors3d/clips.js names them). Everything else is left out.
export const CLIPS = Object.freeze([
  'Idle',
  'Unarmed_Idle',
  '2H_Melee_Idle',
  'Walking_A',
  'Walking_B',
  'Walking_C',
  'Walking_Backwards',
  'Running_A',
  'Running_B',
  'Running_Strafe_Left',
  'Running_Strafe_Right',
  '1H_Melee_Attack_Chop',
  '1H_Melee_Attack_Slice_Diagonal',
  '1H_Melee_Attack_Slice_Horizontal',
  '1H_Melee_Attack_Stab',
  '2H_Melee_Attack_Chop',
  '2H_Melee_Attack_Slice',
  // round 4: the weapons' movesets (the greatsword's spin, the spear's thrust, the twin daggers)
  '2H_Melee_Attack_Spin',
  '2H_Melee_Attack_Spinning',
  '2H_Melee_Attack_Stab',
  'Dualwield_Melee_Attack_Chop',
  'Dualwield_Melee_Attack_Slice',
  'Dualwield_Melee_Attack_Stab',
  'Block_Attack',
  'Unarmed_Melee_Attack_Kick',
  'Block',
  'Blocking',
  'Block_Hit',
  'Dodge_Forward',
  'Dodge_Backward',
  'Dodge_Left',
  'Dodge_Right',
  'Hit_A',
  'Hit_B',
  'Death_A',
  'Death_B',
  'Interact',
  'PickUp',
  'Cheer',
  'Use_Item',
  'Throw',
  'Sit_Floor_Idle',
  'Jump_Land',
  'Spellcast_Shoot',
]);
// The rig's control bones (IK targets, foot rolls) drive nothing once the clips are baked.
const CONTROL_BONE = /IK|control-/;
// The attack clips whose blade path is measured (the hand that holds the weapon).
export const ATTACKS = Object.freeze([
  '1H_Melee_Attack_Chop',
  '1H_Melee_Attack_Slice_Diagonal',
  '1H_Melee_Attack_Slice_Horizontal',
  '1H_Melee_Attack_Stab',
  '2H_Melee_Attack_Chop',
  '2H_Melee_Attack_Slice',
  '2H_Melee_Attack_Spin',
  '2H_Melee_Attack_Spinning',
  '2H_Melee_Attack_Stab',
  'Dualwield_Melee_Attack_Chop',
  'Dualwield_Melee_Attack_Slice',
  'Dualwield_Melee_Attack_Stab',
  'Block_Attack',
  'Unarmed_Melee_Attack_Kick',
  'Throw',
  'Spellcast_Shoot',
]);
export const GAITS = Object.freeze(['Walking_A', 'Walking_B', 'Walking_C', 'Walking_Backwards', 'Running_A', 'Running_B', 'Running_Strafe_Left', 'Running_Strafe_Right']);

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

async function fetchChecked(name, cache, offline) {
  const src = SOURCES[name];
  const file = path.join(cache, name);
  let buf = existsSync(file) ? await readFile(file) : null;
  if (!buf || sha(buf) !== src.sha256) {
    if (offline) throw new Error(`${name}: not in the cache (${cache}) and --offline`);
    const res = await fetch(src.url);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status} from ${src.url}`);
    buf = Buffer.from(await res.arrayBuffer());
    await writeFile(file, buf);
  }
  const got = sha(buf);
  if (got !== src.sha256) throw new Error(`${name}: sha256 ${got}, expected ${src.sha256} (the source changed: look before you trust it)`);
  return buf;
}

async function shrinkTextures(doc, size) {
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'png', resize: [size, size] }));
}

function stripAnimations(doc) {
  for (const a of doc.getRoot().listAnimations()) {
    for (const c of a.listChannels()) c.dispose();
    for (const s of a.listSamplers()) s.dispose();
    a.dispose();
  }
}

async function optimiseBody(io, buf, name) {
  const doc = await io.readBinary(new Uint8Array(buf));
  stripAnimations(doc);
  await shrinkTextures(doc, 256);
  await doc.transform(dedup(), prune({ keepLeaves: true, keepAttributes: false }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }));
  return io.writeBinary(doc);
}

async function optimiseAnims(io, buf) {
  const doc = await io.readBinary(new Uint8Array(buf));
  const keep = new Set(CLIPS);
  for (const a of doc.getRoot().listAnimations()) {
    if (!keep.has(a.getName())) {
      for (const c of a.listChannels()) c.dispose();
      for (const s of a.listSamplers()) s.dispose();
      a.dispose();
      continue;
    }
    for (const c of a.listChannels()) {
      const n = c.getTargetNode();
      if (!n || CONTROL_BONE.test(n.getName())) {
        const s = c.getSampler();
        c.dispose();
        if (s && !s.listParents().some((p) => p.propertyType === 'AnimationChannel')) s.dispose();
      }
    }
  }
  // the library holds the rig only: no meshes, skins, materials or textures
  for (const n of doc.getRoot().listNodes()) {
    if (n.getMesh()) n.setMesh(null);
    if (n.getSkin()) n.setSkin(null);
  }
  for (const s of doc.getRoot().listSkins()) s.dispose();
  for (const m of doc.getRoot().listMeshes()) m.dispose();
  await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune({ keepLeaves: true }));
  return io.writeBinary(doc);
}

async function optimiseFox(io, buf) {
  const doc = await io.readBinary(new Uint8Array(buf));
  await shrinkTextures(doc, 128);
  await doc.transform(resample({ tolerance: 2e-4 }), dedup(), prune({ keepLeaves: true }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }));
  return io.writeBinary(doc);
}

// ---- measuring the clips (three.js in Node: the rig has no textures) ----
async function measure(animsGlb) {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const ab = animsGlb.buffer.slice(animsGlb.byteOffset, animsGlb.byteOffset + animsGlb.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  const rig = gltf.scene;
  const mixer = new THREE.AnimationMixer(rig);
  const bone = (n) => rig.getObjectByName(n);
  const hand = bone('handslotr');
  const handL = bone('handslotl');
  const toes = [bone('toesl'), bone('toesr')];
  const v = new THREE.Vector3();
  const out = {};
  const FPS = 240;
  for (const clip of gltf.animations) {
    const meta = { duration: +clip.duration.toFixed(4) };
    const act = mixer.clipAction(clip);
    act.play();
    const samples = [];
    const n = Math.max(2, Math.round(clip.duration * FPS));
    for (let i = 0; i <= n; i++) {
      const t = (clip.duration * i) / n;
      mixer.setTime(t);
      rig.updateMatrixWorld(true);
      samples.push({ t, hand: hand.getWorldPosition(v).clone(), handL: handL.getWorldPosition(v).clone(), toes: toes.map((f) => f.getWorldPosition(v).clone()) });
    }
    act.stop();
    mixer.uncacheClip(clip);
    if (ATTACKS.includes(clip.name)) {
      // the hit frame: where the weapon hand moves fastest (the blade passing through), measured
      // in the first 80 % of the clip (the tail is the return to guard)
      let best = 0;
      let bi = 1;
      for (let i = 1; i < samples.length * 0.8; i++) {
        const s = samples[i].hand.distanceTo(samples[i - 1].hand) * FPS;
        if (s > best) {
          best = s;
          bi = i;
        }
      }
      // the wind-up's top: the last moment before the hit where the hand is slow (the held pose)
      let top = 0;
      for (let i = bi; i > 0; i--) {
        const s = samples[i].hand.distanceTo(samples[i - 1].hand) * FPS;
        if (s < best * 0.2) {
          top = i;
          break;
        }
      }
      // the swing is over where the hand slows to a third of its top speed again
      let end = bi;
      for (let i = bi + 1; i < samples.length; i++) {
        const s = samples[i].hand.distanceTo(samples[i - 1].hand) * FPS;
        if (s < best * 0.33) {
          end = i;
          break;
        }
      }
      meta.hit = +samples[bi].t.toFixed(4);
      meta.top = +samples[top].t.toFixed(4);
      meta.swingEnd = +samples[end].t.toFixed(4);
      meta.handSpeed = +best.toFixed(2);
    }
    if (GAITS.includes(clip.name)) {
      // the ground speed the feet carry: while a foot is planted (its toes within 1.5 cm of their
      // lowest), how fast it moves along the ground; both feet, averaged. A run touches down only
      // briefly, so this is measured on a finer clock
      let sum = 0;
      let cnt = 0;
      for (let k = 0; k < 2; k++) {
        const minY = Math.min(...samples.map((s) => s.toes[k].y));
        for (let i = 1; i < samples.length; i++) {
          const a = samples[i - 1].toes[k];
          const b = samples[i].toes[k];
          if (a.y > minY + 0.015 || b.y > minY + 0.015) continue;
          sum += Math.hypot(b.x - a.x, b.z - a.z) / (samples[i].t - samples[i - 1].t);
          cnt++;
        }
      }
      meta.speed = +(sum / Math.max(1, cnt)).toFixed(3);
    }
    out[clip.name] = meta;
  }
  return out;
}

export async function buildAssets({ cache = path.join(os.tmpdir(), 'thornwood-assets'), offline = false } = {}) {
  await mkdir(cache, { recursive: true });
  await mkdir(OUT, { recursive: true });
  const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
  const sizes = {};
  const bufs = {};
  for (const name of Object.keys(SOURCES)) bufs[name] = await fetchChecked(name, cache, offline);
  await writeFile(path.join(OUT, 'KAYKIT_LICENSE.txt'), bufs['LICENSE.txt']);
  for (const b of BODIES) {
    const glb = await optimiseBody(io, bufs[`${b}.glb`], b);
    const file = `${b.toLowerCase()}.glb`;
    await writeFile(path.join(OUT, file), glb);
    sizes[file] = glb.byteLength;
  }
  const anims = await optimiseAnims(io, bufs['Knight.glb']);
  await writeFile(path.join(OUT, 'anims.glb'), anims);
  sizes['anims.glb'] = anims.byteLength;
  const fox = await optimiseFox(io, bufs['Fox.glb']);
  await writeFile(path.join(OUT, 'cur.glb'), fox);
  sizes['cur.glb'] = fox.byteLength;
  const clips = await measure(anims);
  await writeFile(path.join(OUT, 'clips.json'), JSON.stringify(clips, null, 1) + '\n');
  // what was written, so a test can tell the committed files are the ones this script made
  const manifest = { sources: Object.fromEntries(Object.entries(SOURCES).map(([k, v]) => [k, v.sha256])), outputs: {} };
  for (const f of [...Object.keys(sizes), 'clips.json', 'KAYKIT_LICENSE.txt']) manifest.outputs[f] = sha(await readFile(path.join(OUT, f)));
  await writeFile(path.join(OUT, 'MANIFEST.json'), JSON.stringify(manifest, null, 1) + '\n');
  return { sizes, clips };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--cache');
  const r = await buildAssets({ cache: i > 0 ? process.argv[i + 1] : undefined, offline: process.argv.includes('--offline') });
  let total = 0;
  for (const [f, n] of Object.entries(r.sizes)) {
    total += n;
    console.log(`${f.padEnd(18)} ${(n / 1024).toFixed(0).padStart(5)} KB`);
  }
  console.log(`${'total'.padEnd(18)} ${(total / 1024).toFixed(0).padStart(5)} KB; ${Object.keys(r.clips).length} clips measured`);
}
