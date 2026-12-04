#!/usr/bin/env node
// The key test: ask Claude's real API with the player's own key the way three builds ask, and
// print what each one gets back, so a key that "does not work" is explained before anything
// in the game changes.
//
//   1. Each build's own key path: Version 12 (c484794), Antigravity's build (09f75ad) and this
//      build, each with its own providers.js, its own pinned library version and its own model
//      setting (Version 12's saved setting is tried on Antigravity's build too: a player who
//      changed any setting in Version 12 still has it).
//   2. The two request shapes sent straight to each of those models (a forced tool, as
//      Antigravity asks; a JSON-schema answer, as Version 12 and this build ask), so a refusal
//      can be pinned on the shape or on the model.
//   3. The Models API: which models this key may use, and what each says it takes.
//   4. Whether a page on the computer (play.bat's address) may call the API from a browser.
//
// Usage:  ANTHROPIC_API_KEY=... node scripts/key_probe.mjs [--out report.json]
// The key is read from the environment only. It is never printed, and every error text is
// scrubbed of it. About a dozen small requests (a few cents). Model ids are read at run time
// from each build's own settings and from the Models API; none is written in this file.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEY = String(process.env.ANTHROPIC_API_KEY || '').trim();
// A browser has no environment, so the game's library always talks to api.anthropic.com with
// the key alone. A cloud session may set a different base address or token for its own use:
// drop them here, so the key goes only to Anthropic's API, exactly as from the game.
for (const k of ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN']) delete process.env[k];
const OUT = (() => {
  const i = process.argv.indexOf('--out');
  return i > 0 ? process.argv[i + 1] : null;
})();
const API = 'https://api.anthropic.com';
const PAGE_ORIGIN = 'http://127.0.0.1:41763'; // play.bat (scripts/serve.mjs GAME_PORT)
const BUILDS = [
  { id: 'v12', label: 'Version 12', rev: 'c484794a23d84c2009bcefda7c268c3a63ef8d05' },
  { id: 'ag', label: "Antigravity's build", rev: '09f75ad859a842b0cccd4d6e4e0bd85376ffccbd' },
  { id: 'v13', label: 'Version 13 (this build)', rev: null },
];
const MESSAGES = ['Hi Lyra. How are you today?', 'Tell me about your father.'];

const scrub = (s) => {
  let t = String(s ?? '');
  if (KEY.length > 6) t = t.split(KEY).join('[key]');
  return t.replace(/sk-ant-[A-Za-z0-9_-]{4,}/g, '[key]');
};
const sh = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
const line = (s = '') => console.log(scrub(s));

if (!KEY) {
  console.log('No ANTHROPIC_API_KEY in the environment: nothing was sent.');
  process.exit(2);
}

// ------------------------------------------------------------------ the builds' code

function ensureRev(rev) {
  const has = () => {
    try {
      sh('git', ['cat-file', '-e', `${rev}^{commit}`]);
      return true;
    } catch {
      return false;
    }
  };
  if (has()) return;
  try {
    sh('git', ['fetch', '--no-tags', '--quiet', 'origin', rev]);
  } catch {
    sh('git', ['fetch', '--no-tags', '--quiet', '--unshallow', 'origin']);
  }
  if (!has()) throw new Error(`commit ${rev.slice(0, 7)} is not in this clone`);
}

function extract(rev, dir) {
  ensureRev(rev);
  sh('sh', ['-c', `git archive ${rev} src | tar -x -C '${dir}'`]);
  return dir;
}

const sdkVersionOf = (dir) => /@anthropic-ai\/sdk@([0-9][^/'"]*)/.exec(readFileSync(path.join(dir, 'src/ai/brain/providers.js'), 'utf8'))?.[1] || null;
const alias = (v) => `sdk_${String(v).replace(/\W/g, '_')}`;

function installSdks(versions, dir) {
  writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  sh('npm', ['install', '--no-audit', '--no-fund', '--silent', '--prefix', dir, ...versions.map((v) => `${alias(v)}@npm:@anthropic-ai/sdk@${v}`)]);
}

async function importSdk(dir, v) {
  const pkgDir = path.join(dir, 'node_modules', alias(v));
  const pkg = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'));
  const pick = (e) => (typeof e === 'string' ? e : e && (pick(e.import) || pick(e.default) || pick(e.node)));
  const entry = pick(pkg.exports?.['.']) || pkg.module || pkg.main || 'index.js';
  return import(pathToFileURL(path.join(pkgDir, entry)).href);
}

// ------------------------------------------------------------------ a real chat prompt

// The same small world the brain tests use: Lyra beside the player in Hearthvale, Bram nearby.
async function chatPrompt(srcRoot, message) {
  const imp = (p) => import(pathToFileURL(path.join(srcRoot, p)).href);
  const [{ EventBus }, { ActionRegistry }, { PluginRegistry }, { EntityManager }, { Inventory }, { LocationIndex }, { DEFAULT_SETTINGS }, { buildChatPrompt }] = await Promise.all([
    imp('src/core/events.js'), imp('src/ai/brain/actions.js'), imp('src/ai/plugins/registry.js'), imp('src/entities/manager.js'),
    imp('src/entities/items.js'), imp('src/world/locations.js'), imp('src/core/settings.js'), imp('src/ai/brain/prompt.js'),
  ]);
  const actor = (o) => ({ type: 'actor', faction: 'villager', hp: 30, maxHp: 30, level: 1, removed: false, dead: false, kind: 'human', isAlive() { return !this.dead; }, ...o });
  const rels = new Map([
    ['player', { id: 'player', name: 'Traveler', kind: 'human', affinity: 12, trust: 35, respect: 20, familiarity: 30, tags: [], notes: [], opinion: null }],
    ['bram', { id: 'bram', name: 'Bram Ironhand', kind: 'human', affinity: 25, trust: 40, respect: 30, familiarity: 20, tags: [], notes: [], opinion: null }],
  ]);
  const memories = [{ id: 'm1', text: "The traveler stood beside me when the wolves attacked on the King's Road.", importance: 9, day: 1, t: 10, emotion: 'trust', about: ['player'] }];
  const mind = {
    memories, emotions: { joy: 0.3, anger: 0, fear: 0 }, needs: { hunger: 0.8, energy: 0.6, social: 0.6, fun: 0.6, safety: 0.9 },
    goals: [{ id: 'g1', text: 'Find Maren', priority: 1, source: 'soul', done: false }], thoughts: [], diary: [], conversation: [], knowledge: [],
    memory: { consolidate() {} }, feel() {}, remember: (t) => ({ text: t }), recall: (q, o = {}) => memories.slice(0, o.limit || 6), addGoal() {}, addThought() {},
    mood: () => ({ label: 'content', valence: 0.2, arousal: 0.3, face: 'content' }), describeState: () => 'Content. Following the player through the village.',
    relationships: {
      get: (id) => rels.get(String(id).toLowerCase()) || null,
      ensure: (e) => rels.get(typeof e === 'string' ? e : e.id) || { id: e, affinity: 0, trust: 0, tags: [], notes: [] },
      all: () => [...rels.values()], adjust() {}, addNote() {}, setTag() {}, setOpinion() {},
      isFriend: (e) => e?.faction !== 'monster', isEnemy: () => false, bond: () => ({ level: 1, label: 'Acquaintance', score: 20 }),
    },
  };
  const bus = new EventBus();
  const game = {
    bus, time: 1000, state: 'playing', paused: false, flags: {}, apiKey: '', settings: { ...DEFAULT_SETTINGS },
    runtime: { hostPresent: false, sample: null, onChange() {}, disable() {} },
    clock: { t: 500, day: 2, hour: 14, phase: 'day', isNight: false, weather: { type: 'clear' }, timeString: () => '2:00 PM', fullString: () => 'Day 2, 2:00 PM' },
    ui: { chat: { messages: [], addMessage() {}, setThinking() {}, isOpen: () => true }, toast() {} },
    bubbles: { say() {}, icon() {}, clear() {}, thought() {} },
    setSetting(k, v) { this.settings[k] = v; },
  };
  game.entities = new EntityManager(game);
  game.actions = new ActionRegistry(game);
  game.plugins = new PluginRegistry(game);
  game.locations = new LocationIndex([
    { id: 'hearthvale', name: 'Hearthvale', kind: 'village', bounds: { x: 60, y: 40, w: 40, h: 40 }, description: 'A small valley village of lamplit cottages.' },
    { id: 'ember_kettle', name: 'The Ember Kettle', kind: 'building', bounds: { x: 70, y: 50, w: 6, h: 5 }, indoor: true, parent: 'hearthvale', description: 'Warm, loud, smells of stew.' },
  ]);
  for (const name of ['follow', 'stay', 'wait', 'goto', 'attack', 'give_item', 'emote', 'remember', 'set_goal', 'leave_player', 'promise']) {
    game.actions.register(name, { description: `does ${name}`, params: { target: 'who/where', value: 'what' }, run: () => ({ ok: true, message: '' }) });
  }
  game.player = game.entities.add(actor({ id: 'player', name: 'Traveler', faction: 'player', x: 72 * 16, y: 48 * 16, hp: 40, maxHp: 40, inventory: new Inventory({ coin: 15 }) }));
  game.companion = game.entities.add(actor({
    id: 'lyra', name: 'Lyra', faction: 'player', x: 73 * 16, y: 48 * 16, hp: 50, maxHp: 50, inventory: new Inventory({ potion: 1 }), mind,
    behavior: { directive: { type: 'follow' }, stance: 'defend', status: () => 'following you', currentTarget: null }, faceToward() {},
  }));
  game.entities.add(actor({ id: 'bram', name: 'Bram Ironhand', x: 74 * 16, y: 49 * 16, profile: { id: 'bram', role: 'blacksmith', personality: 'Gruff and kind.', voice: 'Short sentences.', facts: [] } }));
  game.plugins.installAll();
  const { rules, context } = buildChatPrompt(game, message);
  return { rules, task: context };
}

// ------------------------------------------------------------------ the checks

const err = (e) => ({
  ok: false,
  code: e?.code || null,
  status: e?.status ?? e?.error?.status ?? null,
  type: e?.error?.error?.type || e?.error?.type || e?.name || null,
  reason: scrub(e?.error?.error?.message || e?.error?.message || e?.message || String(e)).slice(0, 300),
});

async function timed(fn) {
  const t0 = Date.now();
  try {
    const value = await fn();
    return { ms: Date.now() - t0, ...value };
  } catch (e) {
    return { ms: Date.now() - t0, ...err(e) };
  }
}

async function main() {
  const work = mkdtempSync(path.join(tmpdir(), 'hl-key-probe-'));
  const report = { when: new Date().toISOString(), builds: [], shapes: [], models: null, browser: null };

  // The three builds' code and the library each pins.
  for (const b of BUILDS) {
    b.dir = b.rev ? extract(b.rev, mkdtempSync(path.join(work, `${b.id}-`))) : ROOT;
    b.sdk = sdkVersionOf(b.dir);
    b.settings = await import(pathToFileURL(path.join(b.dir, 'src/core/settings.js')).href);
  }
  const sdkDir = mkdtempSync(path.join(work, 'sdk-'));
  installSdks([...new Set(BUILDS.map((b) => b.sdk).filter(Boolean))], sdkDir);
  const loadSdk = (url) => importSdk(sdkDir, /@anthropic-ai\/sdk@([^/]+)/.exec(url)?.[1]);
  const v12Model = BUILDS[0].settings.DEFAULT_SETTINGS.apiModel;

  // 3. The Models API, with the newest library: what this key may use.
  const sdkNew = await importSdk(sdkDir, BUILDS[2].sdk);
  const Anthropic = sdkNew.default || sdkNew.Anthropic;
  const client = new Anthropic({ apiKey: KEY, baseURL: API, maxRetries: 0, timeout: 60_000 });
  report.models = await timed(async () => {
    const page = await client.models.list({ limit: 100 }, { headers: { 'anthropic-beta': 'server-side-fallback-2026-07-01' } });
    const list = (page?.data || []).map((m) => ({
      id: m.id,
      effortLow: m.capabilities?.effort?.low?.supported ?? null,
      structured: m.capabilities?.structured_outputs?.supported ?? null,
      fallbacks: Array.isArray(m.allowed_fallback_models) ? m.allowed_fallback_models.length : null,
    }));
    return { ok: true, count: list.length, list };
  });

  // 1. Each build's own key path, with a real chat prompt.
  const runs = [
    { build: BUILDS[0], model: v12Model, note: 'its own default' },
    { build: BUILDS[1], model: BUILDS[1].settings.DEFAULT_SETTINGS.apiModel, note: 'its own default (a fresh copy, as on your computer)' },
    { build: BUILDS[1], model: v12Model, note: "Version 12's saved setting" },
    { build: BUILDS[2], model: BUILDS[2].settings.AUTO_MODEL || 'auto', note: 'automatic' },
  ];
  for (const r of runs) {
    const { ApiKeyProvider } = await import(pathToFileURL(path.join(r.build.dir, 'src/ai/brain/providers.js')).href);
    const { RESPONSE_SCHEMA } = await import(pathToFileURL(path.join(r.build.dir, 'src/ai/brain/prompt.js')).href);
    const game = { apiKey: KEY, settings: { ...r.build.settings.DEFAULT_SETTINGS, apiModel: r.model }, runtime: { hostPresent: false } };
    const provider = new ApiKeyProvider(game, { loadSdk });
    for (const message of MESSAGES) {
      const { rules, task } = await chatPrompt(ROOT, message);
      const res = await timed(async () => {
        const out = await provider.complete({ rules, task, schema: RESPONSE_SCHEMA, maxTokens: 2048 });
        return { ok: true, say: String(out?.say ?? '').slice(0, 400), sayWords: String(out?.say ?? '').split(/\s+/).filter(Boolean).length };
      });
      report.builds.push({ build: r.build.label, sdk: r.build.sdk, setting: r.model, note: r.note, usedModel: provider._auto?.id || null, message, ...res });
    }
  }

  // 2. The two shapes, straight to each model a build would use.
  const autoPick = report.builds.find((x) => x.usedModel)?.usedModel || null;
  const models = [...new Set([v12Model, BUILDS[1].settings.DEFAULT_SETTINGS.apiModel, autoPick].filter(Boolean))];
  const { rules, task } = await chatPrompt(ROOT, MESSAGES[0]);
  const { RESPONSE_SCHEMA } = await import(pathToFileURL(path.join(ROOT, 'src/ai/brain/prompt.js')).href);
  for (const model of models) {
    report.shapes.push({ model, shape: 'forced tool (Antigravity)', ...(await timed(async () => {
      const resp = await client.messages.create({ model, max_tokens: 2048, system: rules, messages: [{ role: 'user', content: task }], tools: [{ name: 'reply', description: 'Structured reply', input_schema: RESPONSE_SCHEMA }], tool_choice: { type: 'tool', name: 'reply' } });
      return { ok: true, stop: resp.stop_reason, blocks: (resp.content || []).map((c) => c.type).join(',') };
    })) });
    report.shapes.push({ model, shape: 'JSON-schema answer (Version 12 / 13)', ...(await timed(async () => {
      const resp = await client.messages.create({ model, max_tokens: 2048, system: [{ type: 'text', text: rules, cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: task }], output_config: { format: { type: 'json_schema', schema: RESPONSE_SCHEMA } } });
      return { ok: true, stop: resp.stop_reason, blocks: (resp.content || []).map((c) => c.type).join(',') };
    })) });
  }

  // 4. A browser page on the computer asks first whether it may call the API (CORS).
  // The older library sends the key as x-api-key, the newer one as an Authorization header.
  const preflight = (hdrs) => timed(async () => {
    const res = await fetch(`${API}/v1/messages`, {
      method: 'OPTIONS',
      headers: { Origin: PAGE_ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': hdrs },
    });
    return { ok: res.ok, status: res.status, allowOrigin: res.headers.get('access-control-allow-origin'), allowHeaders: res.headers.get('access-control-allow-headers') };
  });
  report.browser = {
    xApiKey: await preflight('x-api-key,anthropic-version,content-type,anthropic-dangerous-direct-browser-access'),
    authorization: await preflight('authorization,anthropic-version,content-type,anthropic-dangerous-direct-browser-access,anthropic-beta'),
  };

  // The report.
  line('\n== 1. Each build, the way it asks (a real chat prompt) ==');
  for (const r of report.builds) {
    line(`${r.build} | library ${r.sdk} | model setting ${r.setting} (${r.note})${r.usedModel ? ` -> chose ${r.usedModel}` : ''}`);
    line(`   "${r.message}" -> ${r.ok ? `ANSWERED in ${(r.ms / 1000).toFixed(1)} s, ${r.sayWords} words: ${r.say}` : `FAILED in ${(r.ms / 1000).toFixed(1)} s: ${r.code || ''} ${r.status || ''} ${r.type || ''} — ${r.reason}`}`);
  }
  line('\n== 2. The two ways of asking, straight to each model ==');
  for (const s of report.shapes) line(`${s.model} | ${s.shape} -> ${s.ok ? `ok (${s.stop}; ${s.blocks}) in ${(s.ms / 1000).toFixed(1)} s` : `REFUSED ${s.status || ''} ${s.type || ''} — ${s.reason}`}`);
  line('\n== 3. Models this key may use ==');
  if (report.models.ok) for (const m of report.models.list) line(`${m.id} | low effort ${m.effortLow} | JSON-schema answers ${m.structured} | fallbacks listed ${m.fallbacks}`);
  else line(`could not list: ${report.models.status || ''} ${report.models.reason}`);
  line('\n== 4. A page on your computer (play.bat) ==');
  for (const [style, b] of Object.entries(report.browser)) {
    line(`key sent as ${style}: ${b.allowOrigin ? `allowed (origin ${b.allowOrigin}; headers ${b.allowHeaders})` : `not allowed or not answered: status ${b.status ?? ''} ${b.reason || ''}`}`);
  }
  if (OUT) {
    writeFileSync(OUT, scrub(JSON.stringify(report, null, 2)));
    line(`\nFull report: ${OUT}`);
  }
}

main().catch((e) => {
  console.error(scrub(e?.stack || e));
  process.exit(1);
});
