// Serves the built game to this computer only and opens it:  node games/floor/scripts/serve.mjs [port] [--open]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const page = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../dist/floor/index.html');
const port = Number(process.argv.find((a) => /^\d+$/.test(a))) || 41767;
const url = `http://127.0.0.1:${port}/`;
const server = http.createServer(async (req, res) => {
  if (new URL(req.url, url).pathname !== '/') { res.writeHead(404).end(); return; }
  try { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(await readFile(page)); } catch { res.end('Not built yet.'); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy: the game may already be open in another window.` : e.message); process.exit(2); });
server.listen(port, '127.0.0.1', () => {
  console.log(`The game is running at ${url}  (close this window to stop it)`);
  if (!process.argv.includes('--open')) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).on('error', () => {}).unref();
});
