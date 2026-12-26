// Makes games/boss/assets from the free KayKit models (all CC0). Run by hand, only when the models
// change; the small results are committed.   npm i --no-save sharp && node games/boss/tools/assets.mjs [cacheDir]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import { NodeIO } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, quantize, resample, dedup, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '../assets');
const cache = process.argv[2] || path.join(os.tmpdir(), 'boss-assets');
const RAW = 'https://raw.githubusercontent.com/KayKit-Game-Assets';
const HEROES = `${RAW}/KayKit-Character-Pack-Adventures-1.0/main/addons/kaykit_character_pack_adventures/Characters/gltf`;
const SKEL = `${RAW}/KayKit-Character-Pack-Skeletons-1.0/main/addons/kaykit_character_pack_skeletons/Characters/gltf`;
const DUNGEON = `${RAW}/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf`;

const BODIES = { knight: 'Knight', barbarian: 'Barbarian', mage: 'Mage', rogue: 'Rogue', rogue_hooded: 'Rogue_Hooded' };
const HALL = ['floor_tile_large', 'floor_tile_large_rocks', 'wall', 'wall_arched', 'wall_doorway.glb', 'pillar_decorated', 'pillar', 'torch_mounted', 'banner_patternA_red', 'banner_shield_red', 'banner_triple_red', 'stairs_wide', 'coin_stack_large', 'coin_stack_medium', 'chest_gold.glb', 'candle_triple', 'rubble_half', 'sword_shield_gold', 'floor_tile_big_grate', 'wall_window_open', 'barrel_large', 'barrier', 'column'];
export const CLIPS = [
  'Idle', 'Idle_Combat', '2H_Melee_Idle', 'Walking_A', 'Walking_Backwards', 'Walking_D_Skeletons', 'Running_A', 'Running_B', 'Running_C', 'Running_Strafe_Left', 'Running_Strafe_Right',
  '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Stab', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spin',
  'Blocking', 'Block_Hit', 'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', 'Hit_A', 'Hit_B', 'Death_A', 'Death_B', 'Lie_Idle', 'Lie_StandUp', 'Cheer', 'Taunt', 'Taunt_Longer',
  'Jump_Start', 'Jump_Idle', 'Jump_Land', 'Spellcast_Shoot', 'Spellcast_Raise', 'Spellcast_Long', 'Spellcasting', '2H_Ranged_Shoot', '2H_Ranged_Aiming', 'Sit_Chair_Idle', 'Sit_Chair_StandUp', 'Death_C_Skeletons',
];
const CONTROL = /IK|control-/;
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);

async function get(url) {
  const f = path.join(cache, path.basename(url));
  if (existsSync(f)) return new Uint8Array(await readFile(f));
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = new Uint8Array(await r.arrayBuffer());
  await writeFile(f, b);
  return b;
}
const drop = (a, only) => {
  for (const c of a.listChannels()) {
    const n = c.getTargetNode();
    if (only && n && !CONTROL.test(n.getName())) continue;
    const s = c.getSampler();
    c.dispose();
    if (s && !s.listParents().some((p) => p.propertyType === 'AnimationChannel')) s.dispose();
  }
  if (!only) a.dispose();
};
const Q = { quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 };

await mkdir(cache, { recursive: true });
const report = [];
const save = async (name, doc) => {
  const b = await io.writeBinary(doc);
  await writeFile(path.join(OUT, name), b);
  report.push(`${name} ${(b.byteLength / 1024) | 0} KB`);
};
for (const [key, file] of [...Object.entries(BODIES), ['skeleton', 'Skeleton_Warrior'], ['bones', 'Skeleton_Minion'], ['bonemage', 'Skeleton_Mage']]) {
  const doc = await io.readBinary(await get(`${file.startsWith('Skeleton') ? SKEL : HEROES}/${file}.glb`));
  for (const a of doc.getRoot().listAnimations()) drop(a, false);
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'png', resize: [256, 256] }), dedup(), prune({ keepLeaves: true }), quantize(Q));
  await save(`${key}.glb`, doc);
}
{
  const doc = await io.readBinary(await get(`${SKEL}/Skeleton_Warrior.glb`));
  for (const a of doc.getRoot().listAnimations()) drop(a, CLIPS.includes(a.getName()));
  for (const n of doc.getRoot().listNodes()) {
    n.setMesh(null);
    n.setSkin(null);
  }
  for (const s of doc.getRoot().listSkins()) s.dispose();
  for (const m of doc.getRoot().listMeshes()) m.dispose();
  await doc.transform(resample({ tolerance: 3e-4 }), dedup(), prune({ keepLeaves: true }));
  await save('anims.glb', doc);
}
{
  // the hall's pieces share one colour atlas: keep it once, as its own picture
  const dir = {};
  for (const n of HALL) {
    const doc = await io.readBinary(await get(`${DUNGEON}/${n.endsWith('.glb') ? n : `${n}.gltf.glb`}`));
    const key = n.replace('.glb', '');
    if (!dir.atlas) {
      const png = await sharp(doc.getRoot().listTextures()[0].getImage()).resize(512, 512).png({ palette: true }).toBuffer();
      dir.atlas = 1;
      await writeFile(path.join(OUT, 'hall_atlas.png'), png);
      report.push(`hall_atlas.png ${(png.length / 1024) | 0} KB`);
    }
    for (const t of doc.getRoot().listTextures()) t.dispose();
    await doc.transform(dedup(), prune({ keepAttributes: true }), quantize(Q));
    await save(`hall_${key}.glb`, doc);
  }
}
await writeFile(path.join(OUT, 'KAYKIT_LICENSE.txt'), await (await fetch(`${RAW}/KayKit-Dungeon-Remastered-1.0/main/LICENSE.txt`)).text());
console.log(report.join('\n'));
