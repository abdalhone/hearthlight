// Thornwood Edge's dusk palette (proto/DESIGN.md §6): one small palette per place, warm light
// from the low sun and the lanterns, cool violet-blue in the shadows and the fog.

export const PAL = Object.freeze({
  // the sky and the air
  zenith: '#1a1c44',
  skyHigh: '#2f3570',
  skyMid: '#4b4d84',
  horizon: '#6f6a92',
  sunGlow: '#f08a52',
  sunPink: '#c8657a',
  // the fog per place (the far forest melts into it)
  fogEdge: '#5a5580',
  fogPath: '#3c4a6a',
  fogClearing: '#383f62',
  // light
  hemiSky: '#a3abe6',
  hemiGround: '#4a3a2a',
  sun: '#ffb26b',
  fire: '#ff8a3c',
  lantern: '#ffc070',
  // ground
  grass: '#55773f',
  grassDry: '#6c7a42',
  grassDark: '#3d5533',
  moss: '#4a6b3a',
  forestFloor: '#36472e',
  forestLeaf: '#4a3d2c',
  hill: '#3a4c35',
  dirt: '#7e5f41',
  dirtDark: '#654a33',
  dirtPale: '#937252',
  trampled: '#7a7050',
  ash: '#2b2522',
  // wood and stone
  wood: '#6b4e36',
  woodDark: '#4a3526',
  woodPale: '#8a6a4a',
  timber: '#3e2c22',
  stone: '#7a7684',
  stoneDark: '#5a5664',
  thatch: '#94713c',
  thatchDark: '#6f532c',
  slate: '#4b4d62',
  plaster: '#c9b48f',
  canvasRed: '#a84a36',
  canvasCream: '#d9c49a',
  window: '#ffcc74',
  windowDeep: '#ff9a45',
  // the forest
  trunk: '#57402f',
  trunkDark: '#3e2f26',
  leafA: '#3f6b3a',
  leafB: '#4d7b42',
  leafC: '#365c36',
  pineA: '#2b4d3e',
  pineB: '#335a46',
  thornBark: '#3f3036',
  thornLeaf: '#3c4632',
  bramble: '#4e2f35',
  brambleLight: '#6a4040',
  berry: '#c23a3e',
  bush: '#3f6438',
  bushLight: '#507a42',
  rock: '#6e6b7a',
  rockMoss: '#56664a',
  grassTip: '#7d9a52',
  grassBase: '#2f4a2c',
  capGlow: '#7ff2de',
  capStem: '#d8d2c0',
  ember: '#ffb050',
  moon: '#8090e0',
  litter: ['#8a5a2e', '#a0662e', '#6e4a2a', '#9a7a3a', '#7a3a2a'],
});

// Per place: fog colour and range, the light on the flat characters (globalTint), the camera's
// settle pose. WORLD blends between them as the player walks (index.js).
export const PLACES = Object.freeze({
  edge: { fog: PAL.fogEdge, near: 20, far: 82, hemi: 1.35, tint: [1.0, 0.93, 0.85], cam: { yaw: 0.2, pitch: 0.4, distance: 8.6 } },
  path: { fog: PAL.fogPath, near: 13, far: 60, hemi: 1.3, tint: [0.88, 0.91, 1.0], cam: { yaw: 0.16, pitch: 0.42, distance: 8.4 } },
  clearing: { fog: PAL.fogClearing, near: 16, far: 64, hemi: 1.75, tint: [0.93, 0.92, 0.98], cam: { yaw: 0.22, pitch: 0.47, distance: 9.4 } },
});
