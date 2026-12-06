// update.bat's work (run by it with Node): download the newest Hearthlight from GitHub
// (branch main) while the hero walks back and forth in the window, drawn from the game's own
// sprite (art/characters_humanoid.js, the 'player' preset look) in coloured half-blocks.
//
// GitHub is the main copy: afterwards this folder matches origin/main exactly, and game files
// deleted or changed here are put back (the edits are first kept aside in a git stash, and
// commits made only here in a backup/ branch). Files git does not track are left alone, and
// saves live in the browser, so nothing here touches them.
// No hero (not a real console, or the art failed to load): the same steps in plain text.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRANCH = 'main';
const out = process.stdout;
const ESC = '\x1b[';

// ------------------------------------------------------------------ running commands

function run(cmd, args, { shell = false } = {}) {
  return new Promise((resolve) => {
    let text = '';
    let stdout = '';
    let child;
    try {
      child = spawn(cmd, args, { cwd: ROOT, shell, windowsHide: true });
    } catch (e) {
      resolve({ code: -1, text: String(e?.message || e), out: '' });
      return;
    }
    child.stdout.on('data', (d) => {
      text += d;
      stdout += d;
    });
    child.stderr.on('data', (d) => (text += d));
    child.on('error', (e) => resolve({ code: -1, text: text + String(e?.message || e), out: stdout.trim() }));
    child.on('close', (code) => resolve({ code, text: text.trim(), out: stdout.trim() }));
  });
}
const git = (...args) => run('git', args);

// ------------------------------------------------------------------ the hero

async function loadHero() {
  if (!out.isTTY || process.env.NO_COLOR) return null;
  try {
    const H = await import('../src/art/characters_humanoid.js');
    const A = await import('../src/art/characters_appearance.js');
    const look = A.normalizeAppearance(A.PRESET_APPEARANCES.player || {});
    const paint = (anim, dir) => {
      const n = H.HUMANOID_ANIMS[anim]?.frames || 1;
      const frames = [];
      for (let f = 0; f < n; f++) {
        const sp = H.paintHumanoid(look, anim, dir, f);
        frames.push({ w: sp.w, h: sp.h, px: sp.render() });
      }
      return frames;
    };
    const sets = { right: paint('walk', 'right'), left: paint('walk', 'left'), idle: paint('idle', 'down'), cast: paint('cast', 'down') };
    // One crop for every frame, so the feet never jump.
    let x0 = 99, x1 = -1, y0 = 99, y1 = -1;
    for (const frames of Object.values(sets)) {
      for (const f of frames) {
        for (let y = 0; y < f.h; y++) {
          for (let x = 0; x < f.w; x++) {
            if (f.px[(y * f.w + x) * 4 + 3] < 40) continue;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
    }
    if (x1 < 0) return null;
    if ((y1 - y0 + 1) % 2) y0 = Math.max(0, y0 - 1); // two pixel rows per text line
    const w = x1 - x0 + 1;
    const rows = (y1 - y0 + 1) / 2;
    const toLines = (f) => {
      const at = (x, y) => {
        const i = ((y0 + y) * f.w + (x0 + x)) * 4;
        return f.px[i + 3] < 40 ? null : `${f.px[i]};${f.px[i + 1]};${f.px[i + 2]}`;
      };
      const lines = [];
      for (let r = 0; r < rows; r++) {
        let s = '';
        for (let x = 0; x < w; x++) {
          const top = at(x, r * 2);
          const bot = at(x, r * 2 + 1);
          if (top && bot) s += `${ESC}38;2;${top}m${ESC}48;2;${bot}m\u2580`;
          else if (top) s += `${ESC}38;2;${top}m${ESC}49m\u2580`;
          else if (bot) s += `${ESC}38;2;${bot}m${ESC}49m\u2584`;
          else s += `${ESC}0m `;
        }
        lines.push(s + `${ESC}0m`);
      }
      return lines;
    };
    const drawn = {};
    for (const [k, frames] of Object.entries(sets)) drawn[k] = frames.map(toLines);
    return { w, rows, frames: drawn };
  } catch {
    return null; // the art could not load: plain text it is
  }
}

// The stage: the hero's rows, a strip of grass, and one status line, redrawn in place.
function makeStage(hero) {
  const cols = Math.max(30, Math.min(out.columns || 80, 100) - 1);
  const height = hero.rows + 2;
  const SPIN = ['|', '/', '-', '\\'];
  const st = { x: 0, dir: 1, t: 0, mode: 'walk', label: '', timer: null, drawn: false };
  const grass = () => {
    let s = '';
    for (let i = 0; i < cols; i++) s += (i * 7 + 3) % 5 === 0 ? `${ESC}38;2;120;170;80m\u2591` : `${ESC}38;2;84;128;60m\u2581`;
    return s + `${ESC}0m`;
  };
  const ground = grass();
  const draw = () => {
    let frame;
    if (st.mode === 'walk') {
      const set = st.dir > 0 ? hero.frames.right : hero.frames.left;
      frame = set[st.t % set.length];
    } else {
      const set = st.mode === 'cast' ? hero.frames.cast : hero.frames.idle;
      frame = set[Math.floor(st.t / 3) % set.length];
    }
    let s = st.drawn ? `${ESC}${height}A` : '';
    const pad = ' '.repeat(Math.max(0, st.x));
    for (const line of frame) s += `\r${ESC}2K${pad}${line}\n`;
    s += `\r${ESC}2K${ground}\n`;
    const spin = st.mode === 'walk' ? `${SPIN[st.t % 4]} ` : '';
    s += `\r${ESC}2K ${spin}${st.label}\n`;
    out.write(s);
    st.drawn = true;
  };
  const tick = () => {
    st.t++;
    if (st.mode === 'walk') {
      st.x += st.dir;
      if (st.x >= cols - hero.w) st.dir = -1;
      if (st.x <= 0) st.dir = 1;
    }
    draw();
  };
  return {
    start() {
      out.write(`${ESC}?25l`); // hide the cursor while he walks
      draw();
      st.timer = setInterval(tick, 90);
    },
    say(label) {
      st.label = label;
    },
    async finish(mode, label) {
      st.mode = mode;
      st.label = label;
      st.t = 0;
      // A short beat standing (or casting) where he stopped, then the stage stays as it is.
      await new Promise((r) => setTimeout(r, mode === 'cast' ? 900 : 300));
      clearInterval(st.timer);
      st.timer = null;
      draw();
      out.write(`${ESC}?25h`);
    },
    stop() {
      if (st.timer) clearInterval(st.timer);
      out.write(`${ESC}0m${ESC}?25h`);
    },
  };
}

// ------------------------------------------------------------------ the update itself

async function update(say) {
  say('Checking that Git is here...');
  if ((await git('--version')).code !== 0) {
    return { ok: false, text: 'Git was not found on this computer. Install it from https://git-scm.com/ and try again.' };
  }
  const old = (await git('rev-parse', 'HEAD')).text;
  const oldLock = (await git('rev-parse', 'HEAD:package-lock.json')).text;

  say('Downloading the newest version from GitHub...');
  const fetched = await git('fetch', 'origin');
  if (fetched.code !== 0) return { ok: false, text: `Could not reach GitHub. Check your internet connection and try again.\n${fetched.text}` };

  // GitHub is the main copy: this folder ends up exactly like it. Game files changed or
  // deleted here are put back. Just in case, those edits are kept aside first (git stash),
  // and so are any commits made only here (a backup/ branch); nothing else needs them.
  say('Checking this folder against GitHub...');
  const changed = (await git('diff', '--name-only', 'HEAD')).out; // names only, no warnings
  const restored = changed ? changed.split('\n').map((l) => l.trim()).filter(Boolean) : [];
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '');
  if (restored.length) await git('stash', 'push', '-q', '-m', `update.bat kept these edits aside ${stamp}`);
  const onlyHere = Number((await git('rev-list', '--count', `origin/${BRANCH}..HEAD`)).text) || 0;
  if (onlyHere > 0) await git('branch', `backup/update-${stamp}`, 'HEAD');

  say('Putting the new version in place...');
  const sw = await git('switch', '-f', '-C', BRANCH, `origin/${BRANCH}`);
  if (sw.code !== 0) return { ok: false, text: `Could not put the new version in place:\n${sw.text}` };
  const now = (await git('rev-parse', 'HEAD')).text;
  const newLock = (await git('rev-parse', 'HEAD:package-lock.json')).text;
  const news = old === now ? '' : (await git('log', '--oneline', '--no-decorate', '-10', `${old}..${now}`)).text;

  // New build tools only when the project's list of them changed (or one is missing: three.js
  // came with the test game, play-thornwood.bat).
  const missing = ['esbuild', 'three'].some((m) => !existsSync(join(ROOT, 'node_modules', m, 'package.json')));
  if (oldLock !== newLock || missing) {
    say('The build tools changed: running npm install...');
    const npmCmd = existsSync(join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'npm.cmd')) ? `"${join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'npm.cmd')}"` : 'npm';
    const inst = await run(npmCmd, ['install', '--no-audit', '--no-fund'], { shell: true });
    if (inst.code !== 0) {
      return { ok: false, updated: old !== now, news, restored, text: `npm install failed. The code was updated; run update.bat again once your connection is back.\n${inst.text.split('\n').slice(-12).join('\n')}` };
    }
  }
  return { ok: true, updated: old !== now, news, restored };
}

function report(res) {
  const lines = [];
  if (res.restored?.length) {
    const list = res.restored.slice(0, 10).join(', ') + (res.restored.length > 10 ? `, and ${res.restored.length - 10} more` : '');
    const one = res.restored.length === 1;
    lines.push(`Put back ${res.restored.length} file${one ? ' that was' : 's that were'} missing or changed here: ${list}`, '');
  }
  if (res.ok && !res.updated && !res.restored?.length) lines.push('You already have the newest version.');
  else if (res.ok && !res.updated) lines.push('Your folder now matches GitHub.');
  if (res.updated) lines.push('Updated. What is new:', res.news);
  if (!res.ok) lines.push('', res.text);
  else lines.push('', 'Done. Run play.bat to play the new version (play-thornwood.bat for the test game).');
  return lines.join('\n');
}

async function main() {
  const hero = await loadHero();
  if (!hero) {
    const res = await update((msg) => console.log(msg));
    console.log('');
    console.log(report(res));
    process.exitCode = res.ok ? 0 : 1;
    return;
  }
  console.log('');
  const stage = makeStage(hero);
  const restore = () => {
    stage.stop();
    process.exit(130);
  };
  process.on('SIGINT', restore);
  stage.start();
  const t0 = Date.now();
  let res;
  try {
    res = await update((msg) => stage.say(msg));
  } catch (e) {
    res = { ok: false, text: `Something went wrong: ${e?.message || e}` };
  }
  // Even a quick update lets him take a few steps.
  const left = 3000 - (Date.now() - t0);
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  if (res.ok) await stage.finish(res.updated ? 'cast' : 'idle', res.updated ? 'Updated!' : 'Up to date.');
  else await stage.finish('idle', 'Stopped - see below.');
  process.off('SIGINT', restore);
  console.log('');
  console.log(report(res));
  process.exitCode = res.ok ? 0 : 1;
}

main();
