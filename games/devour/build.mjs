// Puts the game in one file:  node games/devour/build.mjs
//   dist/devour/index.html      play-devour.bat serves it at http://127.0.0.1:41766/dist/devour/
//   dist/devour/artifact.html   the same page (for a claude.ai artifact)
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.join(root, 'dist/devour');
const three = path.join(root, 'node_modules/three');
const license = (await readFile(path.join(three, 'LICENSE'), 'utf8')).replace(/\*\//g, '* /').trim();
const js = (
  await build({
    entryPoints: [path.join(here, 'src/main.js')], bundle: true, format: 'iife', target: ['es2020'], minify: !process.argv.includes('--no-minify'),
    write: false, legalComments: 'none', charset: 'utf8', logLevel: 'warning', banner: { js: `/*! Devour. Includes three.js (MIT):\n${license}\n*/` },
  })
).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await readFile(path.join(here, 'styles/devour.css'), 'utf8');
const body = await readFile(path.join(here, 'index.body.html'), 'utf8');
const assets = {};
for (const f of (await readdir(path.join(here, 'assets'))).sort()) if (/\.(glb|png)$/.test(f)) assets[f.replace(/\.\w+$/, '')] = (await readFile(path.join(here, 'assets', f))).toString('base64');
const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Devour</title>
<meta name="claude:search" content="A small 3D browser game for computer and telephone. You are a creature with no power but one: to devour. Every enemy you eat gives you its power; you level up, get more slots for skills, and eat the rulers of five lands.">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#120a1e">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:wght@500;700;800&family=Grenze+Gotisch:wght@500;700&display=swap">
<style>
${css}
</style>
</head>
<body>
${body}
<script>window.__DEVOUR_ASSETS__=${JSON.stringify(assets)};</script>
<script>
${js}
</script>
</body>
</html>
`;
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'index.html'), page);
await writeFile(path.join(out, 'artifact.html'), page);
console.log(`built dist/devour/index.html (${(Buffer.byteLength(page) / 1024 / 1024).toFixed(1)} MB)`);
