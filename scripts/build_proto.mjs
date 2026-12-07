// Bundles Thornwood Edge, the 2.5D test game (proto/), into single-file pages, the way
// scripts/build.mjs bundles Hearthlight (which this never touches):
//   dist/proto/index.html     the standalone page (play-thornwood.bat serves it at
//                             http://127.0.0.1:41764/dist/proto/)
//   dist/proto/artifact.html  the same game as page content for a claude.ai Artifact
// three.js is bundled from node_modules (the exact version in package.json); nothing is
// fetched at run time except the two Google fonts (the game falls back to system fonts).
//   node scripts/build_proto.mjs [--no-minify]
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Pixelify+Sans:wght@400..700&display=swap';
const TITLE = 'Thornwood Edge';

// The CSS order: BASE's two sheets first, then every builder's sheet by name.
export const FIRST_SHEETS = ['base.css', 'hud.css'];
export async function sheetOrder(dir = path.join(root, 'proto/styles')) {
  const all = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.css'));
  return [...FIRST_SHEETS.filter((f) => all.includes(f)), ...all.filter((f) => !FIRST_SHEETS.includes(f)).sort()];
}

// Hearthlight's modules that the test game imports (the art painters, the chat's providers) are
// pure: nothing in them needs to run unless something it exports is used. Telling esbuild so lets
// it leave out what the chat's providers only reach through Hearthlight's own brain (its
// villagers' data and lines, ~220 KB), with no change to any Hearthlight file.
export const hearthlightPure = {
  name: 'hearthlight-pure',
  setup(b) {
    const srcDir = path.join(root, 'src') + path.sep;
    b.onResolve({ filter: /\.js$/ }, async (args) => {
      if (args.pluginData?.pure || !args.importer) return undefined;
      const r = await b.resolve(args.path, { kind: args.kind, resolveDir: args.resolveDir, importer: args.importer, pluginData: { pure: true } });
      if (r.errors.length || !r.path.startsWith(srcDir)) return undefined;
      return { ...r, sideEffects: false };
    });
  },
};

// The 3D characters (proto/assets, made by scripts/proto_assets.mjs): put in the page as base64 in
// a script before the game's (window.__THORNWOOD_ASSETS__), so the game's modules never import a
// binary file (they stay importable in Node). Without them the game draws billboards.
export const ASSET_FILES = Object.freeze({ knight: 'knight.glb', barbarian: 'barbarian.glb', mage: 'mage.glb', rogue: 'rogue.glb', rogue_hooded: 'rogue_hooded.glb', anims: 'anims.glb', cur: 'cur.glb' });
export async function assetScript(dir = path.join(root, 'proto/assets')) {
  const obj = {};
  for (const [k, f] of Object.entries(ASSET_FILES)) {
    try {
      obj[k] = (await readFile(path.join(dir, f))).toString('base64');
    } catch {
      return { html: '', bytes: 0 };
    }
  }
  const json = JSON.stringify(obj);
  return { html: `<script>window.__THORNWOOD_ASSETS__=${json};</script>`, bytes: json.length };
}

export async function buildProto({ minify = true, out = path.join(root, 'dist/proto') } = {}) {
  const threePkg = JSON.parse(await readFile(path.join(root, 'node_modules/three/package.json'), 'utf8'));
  const threeLicense = (await readFile(path.join(root, 'node_modules/three/LICENSE'), 'utf8')).trim().replace(/\*\//g, '* /');
  const banner = `/*! Thornwood Edge, a Hearthlight test game. It includes three.js ${threePkg.version} (MIT):
${threeLicense}
*/`;

  const result = await build({
    entryPoints: [path.join(root, 'proto/src/main.js')],
    bundle: true,
    format: 'iife',
    target: ['es2020'],
    minify,
    write: false,
    legalComments: 'none',
    banner: { js: banner },
    logLevel: 'warning',
    charset: 'utf8',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [hearthlightPure],
  });
  const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const sheets = await sheetOrder();
  const css = (await Promise.all(sheets.map((f) => readFile(path.join(root, 'proto/styles', f), 'utf8')))).join('\n').replace(/<\/style/gi, '<\\/style');

  const head = `<title>${TITLE}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<style>
${css}
</style>`;
  const assets = await assetScript();
  const body = `<div id="thornwood"></div>
${assets.html}
<script>
${js}
</script>`;

  const artifact = `${head}\n${body}\n`;
  const standalone = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#131232">
${head}
</head>
<body>
${body}
</body>
</html>
`;

  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, 'index.html'), standalone);
  await writeFile(path.join(out, 'artifact.html'), artifact);
  return { standalone, artifact, three: threePkg.version, sheets, assetBytes: assets.bytes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = await buildProto({ minify: !process.argv.includes('--no-minify') });
  const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
  console.log(`built dist/proto/index.html (${kb(r.standalone)}) and dist/proto/artifact.html (${kb(r.artifact)}), three.js ${r.three}; 3D models ${(r.assetBytes / 1024).toFixed(0)} KB`);
}
