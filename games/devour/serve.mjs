// Serves the built game to this computer only and opens it:  node games/devour/serve.mjs [port] [--open]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist/devour/index.html');
const port = Number(process.argv.find((a) => /^\d+$/.test(a))) || 41766;
const url = `http://127.0.0.1:${port}/dist/devour/`;
http
  .createServer(async (req, res) => {
    const p = req.url.split('?')[0];
    if (p !== '/' && p !== '/dist/devour/' && p !== '/dist/devour/index.html') return res.writeHead(404).end('not found');
    try {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(await readFile(file));
    } catch {
      res.end('The game is not built yet: run node games/devour/build.mjs');
    }
  })
  .on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. The game may already be open in another window.` : `The server could not start: ${err.message}`);
    process.exit(err.code === 'EADDRINUSE' ? 2 : 1);
  })
  .listen(port, '127.0.0.1', () => {
    console.log(`Devour is running at ${url}  (close this window to stop it)`);
    if (!process.argv.includes('--open')) return;
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  });
