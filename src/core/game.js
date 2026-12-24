import { EventBus } from './events.js';
import { RNG } from './rng.js';
import { Loop } from './loop.js';
import { GameClock } from './time.js';
import { loadSettings, saveSettings, loadApiKey, loadGoogleKey } from './settings.js';
import { Camera } from './camera.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { SaveManager } from './save.js';
import { Interactions } from './interact.js';
import { COMPANION_ID, TILE } from './constants.js';

// A companion this close when you lie down slept under your roof and wakes beside you.
const SLEEP_NEAR_TILES = 20;

import { Atlas } from '../art/atlas.js';
import { registerTileArt } from '../art/tiles_art.js';
import { registerPropArt } from '../art/props_art.js';
import { registerCharacterArt } from '../art/characters_art.js';
import { registerItemArt } from '../art/items_art.js';
import { registerFxArt } from '../art/fx_art.js';
import { registerBossArt } from '../art/bosses_art.js';

import { Renderer } from '../render/renderer.js';
import { Lighting } from '../render/lighting.js';
import { Particles } from '../render/particles.js';
import { Bubbles } from '../render/bubbles.js';
import { Weather } from '../render/weather.js';
import { installPixelFx } from '../render/pixel_fx_play.js';

import { generateWorld } from '../world/worldgen.js';
import { Pathfinder } from '../world/pathfind.js';

import { EntityManager } from '../entities/manager.js';
import { Player } from '../entities/player.js';
import { Companion } from '../entities/companion.js';
import { NPC } from '../entities/npc.js';
import { NPC_PROFILES } from '../entities/npc_data.js';
import { spawnCreature } from '../entities/monsters.js';
import { Spawner } from '../entities/spawner.js';
import { Combat } from '../entities/combat.js';
import { Magic } from '../magic/magic.js';
import { installProgression, saveProgression, loadProgression } from '../progression/index.js';

import { ActionRegistry } from '../ai/brain/actions.js';
import { PluginRegistry } from '../ai/plugins/registry.js';
import { BUILTIN_PLUGINS } from '../ai/plugins/index.js';
import { Brain } from '../ai/brain/brain.js';
import { VillageLife } from '../ai/village_life/village_life.js';

import { ClaudeRuntime } from '../platform/claude_runtime.js';
import { UI } from '../ui/ui.js';
import { StoryDirector } from '../story/director.js';
import { missionsPlugin, ensureMissions } from '../missions/plugin.js';
import { travelPlugin } from '../world/travel.js';
import { calendarPlugin } from '../world/calendar.js';
import { BossManager } from '../bosses/manager.js';
import { Survival } from '../survival/survival.js';
import { installDeathView } from '../ui/death_view.js';
import { Murder } from '../murder/murder.js';
import { MurderView } from '../ui/murder_view.js';
import { sleepBlocked, standUp } from '../world/rest.js';
import { provenancePlugin } from '../world/provenance.js';
import { installParty, holderOf, lyraDead } from './party.js';
import { God } from '../god/god.js';
import { installMarks } from '../god/marks.js';
import { GodView } from '../god/view.js';
// Round 14b plugin slots (DESIGN §33, F10): one file per workstream, registered in one loop.
import TALK from './plugins/talk.js';
import PARTY from './plugins/party.js';
import BLOOD from './plugins/blood.js';
import SOCIETY from './plugins/society.js';
import SOUL from './plugins/soul.js';
import POLISH from './plugins/polish.js';
import POWER from './plugins/power.js';

// Round 17: 2 (the level-up cards and the boss souls; a version-1 save owes its missed picks).
export const SAVE_VERSION = 2;

// The game: owns every system and runs them in a fixed order each step.
// Everything receives `game` and reaches other systems through it (see DESIGN.md).
export class Game {
  constructor(root) {
    this.root = root;
    this.settings = loadSettings();
    this.apiKey = loadApiKey();
    this.googleKey = loadGoogleKey(); // fix round 4: Google AI Studio (this browser only)
    this.bus = new EventBus();
    this.seed = 20261123;
    this.rng = new RNG(this.seed);
    this.time = 0; // real seconds since boot; drives animations
    this.state = 'boot'; // boot | title | playing | sleeping | cutscene (a story scene plays; the world is frozen)
    this.paused = false; // set by the UI while a pause/settings menu is open
    this.hitStop = 0; // seconds of frozen action after a heavy hit (combat sets it; world freezes, UI keeps running)
    this.timeScale = 1; // the world's pace (survival slows it for a beat when the player falls)
    this.flags = {}; // story flags: { journal_found: true, ... }

    root.innerHTML = '';
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game-canvas';
    this.uiRoot = document.createElement('div');
    this.uiRoot.id = 'ui-root';
    root.append(this.canvas, this.uiRoot);

    this.runtime = new ClaudeRuntime();
    this.clock = new GameClock(this);
    this.atlas = new Atlas();
    this.camera = new Camera(this);
    this.lighting = new Lighting(this);
    this.particles = new Particles(this);
    this.bubbles = new Bubbles(this);
    this.weather = new Weather(this);
    // pixelfx effects in the world buffer (DESIGN §30): hits, statuses, deaths, pickups, critters.
    this.pixelFx = installPixelFx(this);
    this.renderer = new Renderer(this, this.canvas);
    this.input = new Input(this);
    this.audio = new Audio(this);
    this.entities = new EntityManager(this);
    this.combat = new Combat(this);
    // The Weave (DESIGN §22): spells, statuses, mana and slots. Its look comes from
    // game.magicFx when the fx layer is present (src/magic/fx.js), else a plain fallback.
    this.magic = new Magic(this);
    // Stats, levels and points, gear and prices (DESIGN §25–26): game.stats,
    // game.progression, game.gear, game.prices.
    installProgression(this);
    this.interactions = new Interactions(this);
    this.actions = new ActionRegistry(this);
    this.plugins = new PluginRegistry(this);
    for (const p of BUILTIN_PLUGINS) this.plugins.register(p);
    this.plugins.register(missionsPlugin); // missions (DESIGN §22.3); saved with the plugins
    this.plugins.register(travelPlugin); // the wider world: map fog, places reached, bosses heard of (§32)
    this.plugins.register(calendarPlugin); // the year goes round: birthdays, everyone older (§32.10)
    this.plugins.register(provenancePlugin); // where the stranger's goods came from (§35.4): game.provenance
    // The round 14b workstreams register here, never by editing this file (DESIGN §33):
    // plugin objects now; installer functions at the end of buildWorld.
    this.slotInstallers = [];
    for (const p of [...TALK, ...PARTY, ...BLOOD, ...SOCIETY, ...SOUL, ...POLISH, ...POWER]) {
      if (typeof p === 'function') this.slotInstallers.push(p);
      else if (p) this.plugins.register(p);
    }
    ensureMissions(this); // game.missions
    this.brain = new Brain(this);
    this.save = new SaveManager(this);
    this.ui = new UI(this, this.uiRoot);
    this.story = new StoryDirector(this); // cutscenes, the prologue, story scenes, the Book of Halcyre
    this.bosses = new BossManager(this); // the five bosses, their arenas, fights and glyph-shards (§22.3)
    this.survival = new Survival(this); // falling, rescue, the sickroom, the kept flame, death (DESIGN §27)
    installDeathView(this); // its screens: the countdown ring, Call for help, the memorial
    // The god game (DESIGN §43): a new game is a god's; an old save stays the stranger's.
    this.god = new God(this);
    this.godView = null;

    // World pieces, created by buildWorld().
    this.map = null;
    this.objects = null;
    this.locations = null;
    this.pathfinder = null;
    this.spawner = null;
    this.spawns = null;
    this.player = null;
    this.companion = null;

    this.loop = new Loop(
      (dt) => this.update(dt),
      (alpha, frameDt) => this.render(alpha, frameDt),
    );
  }

  // Lyra the person (round 14b, DESIGN §34.1): never "whoever is your companion now",
  // which is game.party.holder. game.companion keeps meaning Lyra this round.
  get lyra() {
    return this.entities?.get?.(COMPANION_ID) || this.companion || null;
  }

  async boot() {
    try {
      await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 2500))]);
    } catch {
      /* fonts are optional */
    }
    const steps = [
      ['tiles', () => registerTileArt(this.atlas, this.rng.fork(1))],
      ['props', () => registerPropArt(this.atlas, this.rng.fork(2))],
      ['characters', () => registerCharacterArt(this.atlas, this.rng.fork(3))],
      ['items', () => registerItemArt(this.atlas, this.rng.fork(4))],
      ['fx', () => registerFxArt(this.atlas, this.rng.fork(5))],
      ['bosses', () => registerBossArt(this.atlas)],
    ];
    for (const [name, fn] of steps) {
      try {
        fn();
      } catch (err) {
        console.error(`[boot] ${name} art failed`, err);
      }
    }
    try {
      await this.save.init();
    } catch (err) {
      console.error('[boot] save init failed', err);
    }
    this.brain.init();
    this.ui.init();
    this.state = 'title';
    this.ui.showTitle();
    this.loop.start();
    if (typeof window !== 'undefined') window.__game = this; // for debugging and automated tests
    // Round 17: the browser checks put foes down through this (the built game has no modules to import).
    this.debug = { spawn: (species, x, y, o = {}) => spawnCreature(this, species, x, y, o) };
    this.bus.emit('booted', {});
  }

  // Build the world, the player, Lyra, villagers and starting creatures.
  // A world is built once per page load; "quit to title" reloads the page.
  buildWorld() {
    const world = generateWorld(this, this.seed);
    this.map = world.map;
    this.objects = world.objects;
    this.locations = world.locations;
    this.spawns = world.spawns;
    this.pathfinder = new Pathfinder(this);

    this.player = this.entities.add(new Player(this, { ...world.spawns.player }));
    this.companion = this.entities.add(new Companion(this, { ...world.spawns.companion }));
    for (const n of world.spawns.npcs || []) {
      const profile = NPC_PROFILES.find((p) => p.id === n.id);
      if (profile) this.entities.add(new NPC(this, profile, { x: n.x, y: n.y }));
    }
    for (const c of world.spawns.creatures || []) {
      try {
        spawnCreature(this, c.species, c.x, c.y, c.opts || {});
      } catch (err) {
        console.error('[world] spawn failed', c, err);
      }
    }
    this.spawner = new Spawner(this, world.spawns.spawnZones || []);
    // Weaves draw through one layer entity: ground marks under everyone, spells over them.
    this.entities.add(this.magic.layer);
    this.bosses?.onWorldBuilt();
    this.plugins.installAll();
    // Errands, sightings, problems and the missing (DESIGN §28): after the village exists.
    try {
      this.villageLife = new VillageLife(this);
    } catch (err) {
      console.error('[world] village life failed to start', err);
      this.villageLife = null;
    }
    // Killing, witnesses, bodies and what the village can know (DESIGN §29).
    try {
      this.murder = new Murder(this);
      this.murder.view = new MurderView(this);
      this.entities.add(this.murder.layer);
    } catch (err) {
      console.error('[world] murder failed to start', err);
      this.murder = null;
    }
    // The companion role (DESIGN §34.1): after the people exist. Lyra holds it at a new game.
    try {
      installParty(this);
    } catch (err) {
      console.error('[world] the party failed to start', err);
    }
    for (const install of this.slotInstallers || []) {
      try {
        install(this);
      } catch (err) {
        console.error('[world] a plugin slot failed to install', err);
      }
    }
    this.camera.follow(this.player);
    this.camera.snap();
  }

  // opts.prologue: play the prologue first (the title's New game does; automated tests
  // calling newGame() directly start straight in play).
  // opts.god: the god's story (the title's New game since the god game, DESIGN §43): no
  // stranger, no prologue; the god wakes under the old shrine and looks down on the land.
  newGame(opts = {}) {
    if (this.map) {
      location.reload();
      return;
    }
    this.buildWorld();
    if (opts.god) {
      this.startGod({ loaded: false, opening: opts.opening !== false });
      return;
    }
    this.state = 'playing';
    this.bus.emit('game_start', { loaded: false });
    if (opts.prologue) this.story?.playPrologue({ world: true });
  }

  startGod({ loaded = false, opening = true } = {}) {
    this.god.begin({ loaded });
    installMarks(this);
    this.state = 'playing';
    try {
      if (!this.godView) this.godView = new GodView(this);
      this.godView.mount();
    } catch (err) {
      console.error('[game] the god view failed', err);
    }
    this.bus.emit('game_start', { loaded, god: true });
    if (!loaded && opening) this.godView?.playOpening();
    else this.god.openingSeen = true;
  }

  async continueGame() {
    const data = await this.save.load();
    if (!data) {
      this.newGame();
      return false;
    }
    if (this.map) {
      location.reload();
      return false;
    }
    this.buildWorld();
    try {
      this.deserialize(data);
    } catch (err) {
      console.error('[game] could not apply save', err);
      this.ui.toast('That save could not be fully loaded. Some progress may be missing.', 'warn');
    }
    if (data.mode === 'god') {
      this.startGod({ loaded: true });
      return true;
    }
    this.state = 'playing';
    this.camera.snap();
    this.bus.emit('game_start', { loaded: true });
    return true;
  }

  setSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    this.bus.emit('settings_changed', { key, value });
  }

  isBlockedTile(tx, ty, actor = null) {
    return this.map.isSolidTile(tx, ty, actor) || this.objects.isBlockingTile(tx, ty, actor);
  }

  // Sleep until morning (beds call this), at any hour, unless a fight is near (r13,
  // src/world/rest.js). Heals everyone, saves, lets Lyra reflect on the day.
  async sleep(bed = null) {
    if (this.state !== 'playing') return false;
    const why = sleepBlocked(this, this.player);
    if (why) {
      this.ui.toast(why, 'warn');
      return false;
    }
    standUp(this, this.player);
    this.state = 'sleeping';
    this.bus.emit('player_sleep', { bed });
    this.audio.play('sleep');
    await this.ui.fadeOut(1.2);
    this.clock.skipTo(7);
    // The morning's date settles before the sleep's save (round 13 x 14a): a birthday the
    // night carried you into is had now and saved as had, never lost on a reload nor had twice.
    try {
      this.calendar?.update?.();
    } catch (err) {
      console.error('[game] the calendar could not turn', err);
    }
    // Whoever walks with you (round 14b: the holder of the companion role, Lyra or anyone)
    // wakes beside you only if they came to bed with you; one far behind is not carried
    // across the world in the night: they slept where they were, or at home (leftover:
    // "waking teleports Lyra beside you").
    const mate = holderOf(this);
    const near = !!mate && !mate.removed && Math.hypot(mate.x - this.player.x, mate.y - this.player.y) <= SLEEP_NEAR_TILES * TILE;
    for (const a of new Set([this.player, this.companion, mate])) {
      if (!a || a.removed || (a !== this.player && lyraDead(this) && a === this.companion)) continue;
      if (a.dead && !a.downed) continue;
      a.hp = a.maxHp;
      a.downed = false;
      if (a.state === 'downed') a.setState('idle');
    }
    if (mate && bed && near) {
      mate.x = this.player.x + 14;
      mate.y = this.player.y + 4;
      mate.walker?.stop?.();
    } else if (mate && mate === this.companion && !near && !lyraDead(this)) {
      // Lyra far behind: she slept at home (her parents' chandlery, or her room).
      mate.comeHome?.();
    }
    let reflection = null;
    try {
      reflection = await this.brain.reflect('sleep');
    } catch (err) {
      console.error('[game] reflection failed', err);
    }
    this.bus.emit('player_wake', { day: this.clock.day, reflection });
    this.state = 'playing';
    await this.save.save('sleep');
    await this.ui.fadeIn(1.2);
    return true;
  }

  update(dt) {
    this.time += dt;
    this.input.update(dt);
    this.story?.update(dt);
    if (this.state === 'playing' && !this.paused && this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      this.camera.update(dt);
    } else if (this.state === 'playing' && !this.paused && this.god?.active && !this.god.living) {
      // The god's pace (DESIGN §43.2): paused, x1, x2 or x4 world steps a step.
      const n = this.god.stepsPerFrame();
      for (let i = 0; i < n; i++) this.worldStep(dt);
      if (n === 0) this.lighting.update(0);
      this.god.cam.update(dt);
      this.bubbles.update(dt);
      this.camera.update(dt);
      this.save.update(dt);
    } else if (this.state === 'playing' && !this.paused) {
      this.worldStep(dt);
      this.bubbles.update(dt);
      this.camera.update(dt);
      this.save.update(dt);
    } else if (this.state === 'title' || this.state === 'sleeping') {
      this.particles.update(dt);
      this.bubbles.update(dt);
    } else if (this.state === 'cutscene') {
      // The world is frozen under a scene; only its light, air and speech marks live on.
      this.lighting.update(dt);
      this.particles.update(dt);
      this.weather.update(dt);
      this.bubbles.update(dt);
    }
    this.audio.update(dt);
    this.ui.update(dt);
    this.godView?.update?.(dt);
    this.input.endFrame();
  }

  // One step of the world (the god's x2 and x4 run it more than once a frame).
  worldStep(dt) {
    {
      this.survival?.realtime(dt);
      const wdt = dt * (this.timeScale ?? 1); // the world's step (slowed for a beat when the player falls)
      this.clock.update(wdt);
      this.entities.update(wdt);
      this.objects.update(wdt);
      this.map.update(wdt);
      this.combat.update(wdt);
      this.survival?.update(wdt);
      this.magic.update(wdt);
      this.stats?.update(wdt);
      this.prices?.update(wdt);
      this.spawner.update(wdt);
      this.bosses?.update(wdt);
      this.plugins.update(wdt);
      this.villageLife?.update(wdt);
      this.murder?.update(wdt);
      this.brain.update(wdt);
      this.lighting.update(wdt);
      this.particles.update(wdt);
      this.pixelFx.update(wdt);
      this.pixelFx.director?.update(wdt);
      this.weather.update(wdt);
      if (this.god?.active) this.god.update(wdt);
    }
  }

  render(alpha, frameDt) {
    // A painted story panel covers the whole screen: no need to draw the world under it.
    if (!this.story?.coversScreen()) this.renderer.render(alpha, frameDt);
    this.story?.render();
  }

  serialize() {
    const npcs = {};
    for (const e of this.entities.all()) {
      if (e instanceof NPC) npcs[e.id] = e.serialize();
    }
    return {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      seed: this.seed,
      clock: this.clock.serialize(),
      flags: { ...this.flags },
      player: this.player?.serialize(),
      companion: this.companion?.serialize(),
      npcs,
      objects: this.objects?.serialize(),
      spawner: this.spawner?.serialize(),
      plugins: this.plugins.serialize(),
      brain: this.brain.serialize?.() ?? null,
      magic: this.magic?.serialize?.() ?? null,
      survival: this.survival?.serialize?.() ?? null,
      progression: saveProgression(this),
      villageLife: this.villageLife?.serialize?.() ?? null,
      murder: this.murder?.serialize?.() ?? null,
      party: this.party?.serialize?.() ?? null,
      // The god game (DESIGN §43): 'god' or 'stranger' (an old save has no mode: the stranger's).
      mode: this.god?.active ? 'god' : 'stranger',
      god: this.god?.active ? this.god.serialize() : null,
    };
  }

  deserialize(d) {
    if (!d) return;
    this.clock.deserialize(d.clock);
    this.flags = { ...(d.flags || {}) };
    this.objects?.deserialize(d.objects);
    this.player?.deserialize(d.player);
    loadProgression(this, d.progression);
    this.magic?.deserialize?.(d.magic);
    this.companion?.deserialize(d.companion);
    for (const [id, nd] of Object.entries(d.npcs || {})) this.entities.get(id)?.deserialize?.(nd);
    this.spawner?.deserialize(d.spawner);
    this.plugins.deserialize(d.plugins);
    // Round 17: a save from before the cards owes one pick for each level past the first.
    if (this.cards && (!d.plugins || d.plugins.cards === undefined || d.plugins.cards === null)) {
      try {
        this.cards.deserialize(null, { level: this.player?.level || 1 });
      } catch (err) {
        console.error('[game] the card picks could not be given', err);
      }
    }
    this.brain.deserialize?.(d.brain);
    this.survival?.deserialize?.(d.survival);
    try {
      this.villageLife?.deserialize?.(d.villageLife);
    } catch (err) {
      console.error('[game] village life could not be restored', err);
    }
    try {
      this.murder?.deserialize?.(d.murder);
    } catch (err) {
      console.error('[game] the dead could not be restored', err);
    }
    if (d.mode === 'god') {
      try {
        this.god.deserialize(d.god);
      } catch (err) {
        console.error('[game] the god could not be restored', err);
      }
    }
    // Last: who holds the companion role (an old save derives it from Lyra's companionship).
    try {
      this.party?.deserialize?.(d.party);
    } catch (err) {
      console.error('[game] the party could not be restored', err);
    }
  }
}
