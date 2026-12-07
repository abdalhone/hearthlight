// Pieces built in code and parented to a body's bones (proto/DESIGN.md §18.1): the goblin's big
// ears, long nose and eyes, its crude blade; the peddler's satchel; the hunter's crossbow on her
// back; the cur's thorns. Low-poly and flat-shaded like the world. Sizes are in the body's own
// units (a KayKit body stands ~2.2 units; the actor scales the whole model to its height).
//
//   buildExtras(kind, { THREE, bones, model, material, find }) -> { meshes, glint? }

import * as THREE from 'three';

const flat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

function earGeometry() {
  // a long leaf-shaped ear: a flattened cone, its tip up and out
  const g = new THREE.ConeGeometry(0.15, 0.62, 4, 1);
  g.scale(1, 1, 0.35);
  g.translate(0, 0.31, 0);
  return g;
}

export function buildExtras(kind, ctx) {
  const { bones, material } = ctx;
  const out = { meshes: [], glint: [], tip: null };
  const add = (bone, mesh) => {
    if (!bone) return null;
    bone.add(mesh);
    mesh.castShadow = false;
    out.meshes.push(mesh);
    return mesh;
  };
  if (kind === 'goblinHead') {
    const skin = flat('#7f9866');
    const head = bones.head;
    // the KayKit head is a big rounded block above the head bone (~0.55 to 1.0 up)
    for (const side of [1, -1]) {
      const ear = new THREE.Mesh(earGeometry(), skin);
      ear.position.set(side * 0.47, 0.62, -0.02);
      ear.rotation.set(0.15, side * 0.35, -side * 1.05);
      ear.name = side > 0 ? 'goblin-ear-l' : 'goblin-ear-r';
      add(head, ear);
    }
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.34, 4, 1), skin);
    nose.geometry.rotateX(Math.PI / 2);
    nose.position.set(0, 0.5, 0.55);
    nose.rotation.x = 0.35;
    nose.name = 'goblin-nose';
    add(head, nose);
    // eyes: two small glints that catch the light (red while it winds up: the glint)
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#f0c040', fog: true });
    for (const side of [1, -1]) {
      const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), eyeMat);
      eye.position.set(side * 0.17, 0.62, 0.5);
      eye.scale.set(1.4, 0.7, 0.6);
      eye.name = 'goblin-eye';
      add(head, eye);
    }
    out.glint.push({ material: eyeMat, base: new THREE.Color('#f0c040'), hot: new THREE.Color('#ff3a24') });
  } else if (kind === 'crudeBlade') {
    // a notched, rusted blade lashed to a stick (the knife's place in the right hand)
    const g = new THREE.Group();
    g.name = 'crude-blade';
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.52), flat('#6b5a4a'));
    blade.position.set(0, 0, 0.42);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 3, 1), flat('#6b5a4a'));
    tip.geometry.rotateX(Math.PI / 2);
    tip.position.set(0, 0, 0.76);
    const notch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.08), flat('#3a2e26'));
    notch.position.set(0, 0.06, 0.36);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.26, 5), flat('#4a3626'));
    grip.geometry.rotateX(Math.PI / 2);
    grip.position.set(0, 0, 0.06);
    g.add(blade, tip, notch, grip);
    const tipMark = new THREE.Object3D();
    tipMark.position.set(0, 0, 0.84);
    g.add(tipMark);
    out.tip = tipMark;
    const slot = bones.handslotr;
    if (slot) {
      // the pack's knife points along the slot's own +z: the blade does too
      const knife = ctx.find('Knife');
      if (knife) {
        g.position.copy(knife.position);
        g.quaternion.copy(knife.quaternion);
        knife.visible = false;
      }
      add(knife?.parent || slot, g);
      out.blade = blade;
      out.glint.push({ material: blade.material, base: new THREE.Color('#6b5a4a'), hot: new THREE.Color('#ff5a3c'), emissive: true });
      out.glint.push({ material: tip.material, base: new THREE.Color('#6b5a4a'), hot: new THREE.Color('#ff5a3c'), emissive: true });
    }
  } else if (kind === 'satchel') {
    const leather = flat('#6a4a2e');
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.18), leather);
    bag.position.set(0.44, -0.05, 0.12);
    bag.rotation.set(0, 0.25, 0.08);
    bag.name = 'satchel';
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.2), flat('#7d5836'));
    flap.position.set(0, 0.13, 0.01);
    bag.add(flap);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.03), flat('#c9a24a'));
    buckle.position.set(0, 0.06, 0.11);
    bag.add(buckle);
    add(bones.hips, bag);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.95, 0.05), leather);
    strap.position.set(0.05, 0.3, 0.33);
    strap.rotation.set(0.12, 0, 0.72);
    strap.name = 'satchel-strap';
    add(bones.chest, strap);
  } else if (kind === 'crossbowBack') {
    // the body's own crossbow, moved from the hand to the back
    const src = ctx.find('1H_Crossbow');
    if (src && bones.chest) {
      const bow = src.clone();
      bow.material = material;
      bow.visible = true;
      bow.position.set(0.05, 0.38, -0.42);
      bow.rotation.set(0.2, Math.PI, 0.9);
      bow.scale.setScalar(0.9);
      bow.name = 'crossbow-back';
      add(bones.chest, bow);
    }
  } else if (kind === 'thorns') {
    // dark thorns along the cur's back (bones in the fox's own units: ~80 tall)
    const thorn = flat('#2a2024');
    const geo = new THREE.ConeGeometry(2.2, 11, 4, 1);
    const spots = [
      ['b_Spine01_02', 0, 9, 0, -0.3],
      ['b_Spine02_03', 0, 10, -4, -0.1],
      ['b_Spine02_03', 0, 9, 8, 0.1],
      ['b_Neck_04', 0, 9, 0, 0.3],
      ['b_Hip_01', 0, 8, 0, -0.5],
      ['b_Tail01_012', 0, 6, 0, -0.9],
    ];
    for (const [b, x, y, z, rx] of spots) {
      const bone = ctx.boneByName(b);
      if (!bone) continue;
      for (const side of [-1, 1]) {
        const m = new THREE.Mesh(geo, thorn);
        m.position.set(x + side * 3.5, y, z);
        m.rotation.set(rx, 0, -side * 0.45);
        add(bone, m);
      }
    }
  }
  return out;
}
