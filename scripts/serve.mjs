// Minimal static file server for development, tests and play.bat.
//   node scripts/serve.mjs [port] [--open]
//     -> http://127.0.0.1:5173/       (source, ES modules; `npm run dev`)
//        http://127.0.0.1:5173/dist/  (the built single file)
//   play.bat runs it on the game's own port (GAME_PORT) with --open, after a build.
//   play-thornwood.bat runs it on the test game's port (PROTO_PORT) with --open
//   --page=dist/proto/ (Thornwood Edge, built by scripts/build_proto.mjs).
//
// Round 16 (DESIGN §41.4, scan #36, #37): it listens on this computer only (127.0.0.1),
// never the home network; it serves no hidden file or folder (a path part starting with a
// dot: .git, .env…); a path must stay inside the game's folder (a sibling folder whose
// name merely starts the same, like "hearthlight-main.zip", is outside). A busy port says
// so in plain words and exits with code 2 instead of a stack trace.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEV_PORT = 5173;
// The port only this game uses (play.bat): saved games, settings and an API key are kept
// by the browser per address, so a port other projects do not use keeps them apart.
export const GAME_PORT = 41763;
// Thornwood Edge, the 2.5D test game (proto/): its own port, so its storage never meets
// Hearthlight's saves, and both can run at once.
export const PROTO_PORT = 41764;
export const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
};

// The file a URL path names inside `base`, or null when it must not be served: outside the
// folder, or through a hidden part (a name starting with a dot). Pure (unit-tested).
export function resolveServed(base, urlPath) {
  let p;
  try {
    p = decodeURIComponent(String(urlPath || '/'));
  } catch {
    return null;
  }
  if (p.includes('\0')) return null;
  if (p.endsWith('/')) p += 'index.html';
  // Hidden parts are refused before and after normalising (".git", "/.env", "a/../.git").
  const parts = p.split(/[\\/]+/).filter(Boolean);
  if (parts.some((s) => s.startsWith('.') && s !== '..')) return null;
  const file = path.join(base, p);
  if (file !== base && !file.startsWith(base + path.sep)) return null;
  const rel = path.relative(base, file);
  if (rel.split(path.sep).some((s) => s.startsWith('.'))) return null;
  return file;
}

export function startServer(port = DEV_PORT, host = HOST) {
  const server = http.createServer(async (req, res) => {
    const file = resolveServed(root, new URL(req.url, 'http://x').pathname);
    if (!file) {
      res.writeHead(403, { 'content-type': 'text/plain' }).end('not served');
      return;
    }
    try {
      const s = await stat(file);
      if (!s.isFile()) throw new Error('not a file');
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(await readFile(file));
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve(server);
    });
  });
}

// The old address (round 16 verify, DESIGN §41.5): a game played at http://localhost:5173
// (Antigravity's play.bat, `npm run dev`) is kept by the browser there. While play.bat runs,
// that address serves one page only, move-save.html, which the game's title opens to bring the
// game over (src/core/old_address.js). Busy (npm run dev of this game serves the same page;
// another project gets no say): it quietly does nothing. It gives the port back a minute after
// it has served the page, or after ten minutes, so `npm run dev` can have 5173 again.
export function startMoveServer(port = DEV_PORT, host = HOST, { lifeMs = 10 * 60 * 1000, afterServeMs = 60 * 1000 } = {}) {
  const page = path.join(root, 'move-save.html');
  let timer = null;
  const closeIn = (ms) => {
    clearTimeout(timer);
    timer = setTimeout(() => server.close(), ms);
    timer.unref?.();
  };
  const server = http.createServer(async (req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (req.method !== 'GET' || p !== '/move-save.html') {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      return;
    }
    try {
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
      res.end(await readFile(page));
      closeIn(afterServeMs);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    }
  });
  return new Promise((resolve) => {
    server.once('error', () => resolve(null));
    server.listen(port, host, () => {
      closeIn(lifeMs);
      resolve(server);
    });
  });
}

// Open the page in the default browser (play.bat's --open), once the server is up.
function openBrowser(url) {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).unref();
    else if (process.platform === 'darwin') spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  } catch {
    console.log(`Open ${url} in your browser.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const open = args.includes('--open');
  const port = Number(args.find((a) => /^\d+$/.test(a))) || DEV_PORT;
  // --page=dist/proto/ : the page --open shows (default: Hearthlight's dist/). Only a plain
  // path inside the game's folder is taken.
  const pageArg = (args.find((a) => a.startsWith('--page=')) || '').slice(7);
  const page = /^[a-z0-9_\-/]*$/i.test(pageArg) && !pageArg.startsWith('/') ? pageArg : '';
  const name = port === PROTO_PORT || page.startsWith('dist/proto') ? 'Thornwood Edge' : 'Hearthlight';
  try {
    await startServer(port);
  } catch (err) {
    if (err?.code === 'EADDRINUSE') {
      console.error(`\nPort ${port} is already in use on this computer.`);
      console.error(port === GAME_PORT || port === PROTO_PORT ? `${port === PROTO_PORT ? 'Thornwood Edge' : 'Hearthlight'} may already be open in another window: close that window first, or use the game already open in your browser.` : 'Another server (perhaps npm run dev, or another project) is using it. Close it, or give another port: node scripts/serve.mjs 5174');
      process.exit(2);
    }
    console.error(`\nThe game server could not start: ${err?.message || err}`);
    process.exit(1);
  }
  const url = `http://${HOST}:${port}/`;
  const shown = page || 'dist/';
  console.log(open ? `${name} is running at ${url}${shown}  (close this window to stop it)` : `Hearthlight dev server: ${url}  (built: ${url}dist/)  — this computer only`);
  if (open) {
    // The old-address helper is Hearthlight's alone (its saves at localhost:5173).
    if (port !== DEV_PORT && name === 'Hearthlight') await startMoveServer(DEV_PORT);
    openBrowser(`${url}${shown}`);
  }
}
