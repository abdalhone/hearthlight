// Bundles the game into one page:  dist/floor/index.html (play-floor.bat serves it)
//   node games/floor/scripts/build.mjs
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(here, '../..');
const TITLE = 'Not Myself';
const license = (await readFile(path.join(root, 'node_modules/three/LICENSE'), 'utf8')).trim().replace(/\*\//g, '* /');
const r = await build({ entryPoints: [path.join(here, 'src/main.js')], bundle: true, format: 'iife', target: ['es2022'], minify: true, write: false, legalComments: 'none', charset: 'utf8', logLevel: 'warning', banner: { js: `/*! ${TITLE} (working title). Includes three.js (MIT):\n${license}\n*/` } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(here, 'src/style.css'), 'utf8');
const b64 = async (f) => (await readFile(path.join(here, 'assets', f))).toString('base64');
const assets = `{"props":"${await b64('props.glb')}","anims":"${await b64('anims.glb')}","heads":${await readFile(path.join(here, 'assets/heads.json'), 'utf8')}}`;
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<meta name="claude:search" content="A small 3D browser game, working title Not Myself. You are a dark force hiding inside one of five neighbours on an apartment floor: search their room, do their chores, type your own answers to their questions, and survive the evening vote. A social deduction and stealth game with colourful low-poly people, seen from above.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Patrick+Hand&family=Rubik:wght@500;600;700&display=swap">
<style>
${css}
</style>
</head>
<body>
<div id="floor-game"></div>
<script>window.__FLOOR_ASSETS__=${assets};</script>
<script>
${js}
</script>
</body>
</html>
`;
const out = path.join(root, 'dist/floor');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'index.html'), page);
console.log(`built dist/floor/index.html (${(Buffer.byteLength(page) / 1024 / 1024).toFixed(2)} MB)`);
