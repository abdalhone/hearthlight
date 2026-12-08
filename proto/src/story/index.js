// PEOPLE's story module (proto/DESIGN.md §13): the chapter's beats, the title card, the how-to,
// the quest line, the sealed note (the hook), the reckoning and the end card.
//
//   install(game) -> story system:
//     update(dt, t)
//     beat                      'title' | 'edge' | 'path' | 'clearing' | 'hook' | 'reckoning' | 'end'
//     go(beat)                  move the chapter on (emits story:beat)
//     quest() -> string         what the quest line says now
//     ending -> null | 'peddler-fled' | 'peddler-down' | 'fallen'
//     note() -> { x, z } | null where the sealed note lies (until read)
//   The beats:
//     title     the title card, then the one-screen how-to (skipped by ?skipintro and Play again)
//     edge      dusk at the village edge: the three people; the hunter speaks of missing
//               travellers, the peddler gives a draught and a map
//     path      the forest path: the hunter goes to watch its mouth; bramble curs (game.ai.spawn)
//     clearing  the learning goblin (game.ai.spawn('goblin')); it may flee and come back
//     hook      beaten or caught, it drops a wax-sealed note with the peddler's mark (E reads it)
//     reckoning back at the edge: the peddler slips away or strikes; the bandit keeps or breaks
//               his truce; the hunter stands where her heart is
//     end       the chapter-end card with an open question, and Play again (game.restart)
//   Events: story:beat, story:deed ('hook'), item:pickup ('sealed-note'), chapter:start, chapter:end.

export const HOWTO = [
  { html: '<b>W A S D</b> walk, keep going to run &nbsp;·&nbsp; <b>mouse</b> look around (click the game first)' },
  { html: '<b>Q</b> or <b>middle click</b> lock on a foe &nbsp;·&nbsp; <b>Tab</b> the next foe' },
  {
    html: '<b>Left click</b> light swing (three in rhythm) &nbsp;·&nbsp; <b>Right click</b> heavy swing',
  },
  {
    html: '<b>Space</b> roll &nbsp;·&nbsp; <b>Shift</b> guard (a press just before a hit parries)',
  },
  {
    html: '<b>E</b> talk or pick up &nbsp;·&nbsp; <b>Enter</b> chat (type anything) &nbsp;·&nbsp; <b>Esc</b> close or pause',
  },
  {
    html: '<b>I</b> gear &nbsp;·&nbsp; <b>C</b> character &nbsp;·&nbsp; <b>O</b> settings &nbsp;·&nbsp; <b>M</b> sound on or off',
  },
];

export const BEATS = Object.freeze(['title', 'edge', 'path', 'clearing', 'hook', 'reckoning', 'end']);

export const QUESTS = Object.freeze({
  title: '',
  edge: 'Dusk at the village edge. Speak with the people here, then take the forest path north.',
  path: 'Follow the forest path north. Something has been at the snare line.',
  clearing: 'Something waits in the clearing.',
  fled: 'It got away. It will be back, and it will know you.',
  dropped: 'It dropped something. Pick it up (E).',
  hook: 'Go back to the village edge.',
  reckoning: 'The peddler is packing his cart.',
  end: 'The chapter is over. Esc, then Play again, to begin anew.',
});

// The chapter's open question (our own).
export const OPEN_QUESTION = 'The seal was pressed by two hands: a coin, and a thorn. Ambrose was the coin. Who is the thorn?';

const RETURN_AFTER = 45; // s of game time: if the goblin fled and FIGHT has not brought it back

export function install(game) {
  const { bus, hud } = game;
  const world = game.world;
  const areas = world?.areas || {};
  const spawns = world?.spawns || {};
  const now = () => game.loop?.time ?? 0;
  const offs = [];

  let questEl = null;
  try {
    questEl = hud.slot('quest');
  } catch {
    questEl = null;
  }
  const dom = typeof document !== 'undefined' && !!questEl && questEl.nodeType === 1;

  const state = {
    rats: [],
    ratsCleared: false,
    goblin: null,
    goblinBeaten: false,
    escapedAt: null,
    note: null, // { x, z, mesh }
    noteRead: false,
    drank: false,
    endAt: null,
    ending: null,
    questKey: '',
    playerDown: false,
  };

  const api = {
    name: 'story',
    beat: 'title',
    ending: null,
    go(beat) {
      if (!BEATS.includes(beat) || beat === api.beat) return;
      const from = api.beat;
      api.beat = beat;
      bus.emit('story:beat', { beat, from });
      enter(beat);
    },
    quest: () => QUESTS[state.questKey] || '',
    note: () => (state.note ? { x: state.note.x, z: state.note.z } : null),
    update(dt) {
      const p = game.player;
      if (!p || api.beat === 'title') return;
      const area = areaOf(p.pos);
      if (api.beat === 'edge') {
        if (area === 'path' || area === 'clearing' || p.pos.z > edgeLimit()) api.go('path');
      } else if (api.beat === 'path') {
        checkRats();
        if (area === 'clearing' || p.pos.z > clearingStart()) api.go('clearing');
      } else if (api.beat === 'clearing') {
        checkRats();
        if (state.escapedAt != null && !state.goblin && now() > state.escapedAt + RETURN_AFTER) bringBack();
        drinkDraught(p);
      } else if (api.beat === 'hook') {
        checkRats();
        if ((state.noteRead || game.people?.facts?.().noteRead) && (area === 'edge' || p.pos.z < edgeLimit() - 1)) api.go('reckoning');
      } else if (api.beat === 'reckoning' && !state.playerDown) {
        // The end comes 2.5 s after the peddler and the bandit are settled, and only while they
        // still are: one who turns on you in that breath (a truce broken) holds it back. The
        // ending is read as it stands when the chapter ends.
        const s = game.people?.settled?.() || { peddler: 'gone', bandit: 'gone' };
        const peddlerDone = s.peddler === 'gone' || s.peddler === 'down';
        const banditDone = s.bandit !== 'fighting' && s.hunter !== 'fighting'; // no one still fighting you
        if (!peddlerDone || !banditDone) state.endAt = null;
        else {
          if (state.endAt == null) state.endAt = now() + 2.5;
          state.ending = s.peddler === 'down' ? 'peddler-down' : 'peddler-fled';
        }
      }
      if (state.note && !state.noteRead) offerNote();
      if (state.endAt != null && now() >= state.endAt && api.beat !== 'end') endChapter(state.ending);
    },
    render(alpha, realDt) {
      if (state.note?.mesh) {
        state.note.t = (state.note.t || 0) + (realDt || 0.016);
        const k = 0.5 + 0.5 * Math.sin(state.note.t * 3);
        state.note.glow.material.opacity = 0.25 + 0.35 * k;
        state.note.mesh.position.y = 0.06 + 0.03 * k;
      }
    },
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
      removeNote();
    },
  };

  // ---- places ----
  function areaOf(pos) {
    try {
      return world?.areaAt?.(pos) || null;
    } catch {
      return null;
    }
  }
  const edgeLimit = () => (areas.edge ? areas.edge.z + areas.edge.r : 11);
  const clearingStart = () => (areas.clearing ? areas.clearing.z - areas.clearing.r * 0.75 : 30);

  // ---- the quest line ----
  function quest(key) {
    state.questKey = key;
    if (!dom) return;
    const text = QUESTS[key] || '';
    if (!text) {
      questEl.innerHTML = '';
      questEl.classList.remove('tw-on');
      return;
    }
    questEl.innerHTML = `<div class="tw-quest"><div class="tw-quest-kicker">Now</div><div class="tw-quest-text"></div></div>`;
    questEl.querySelector('.tw-quest-text').textContent = text;
    questEl.classList.add('tw-on');
  }

  // ---- beats ----
  function enter(beat) {
    if (beat === 'edge') quest('edge');
    else if (beat === 'path') {
      quest('path');
      game.people?.notice?.('path');
      spawnRats();
    } else if (beat === 'clearing') {
      quest('clearing');
      spawnGoblin();
    } else if (beat === 'hook') quest('hook');
    else if (beat === 'reckoning') {
      quest('reckoning');
      game.people?.notice?.('reckoning');
    } else if (beat === 'end') quest('end');
  }

  function spawnRats() {
    if (state.rats.length || !game.ai?.spawn) return;
    const list = Array.isArray(spawns.rats) && spawns.rats.length ? spawns.rats : [{ x: -3, z: 28 }, { x: 3, z: 31 }, { x: 0, z: 33 }];
    for (const at of list) {
      try {
        const r = game.ai.spawn('bramble', at); // FIGHT's Bramble Curs (the dark forest dogs)
        if (r) state.rats.push(r);
      } catch (err) {
        console.error('[story] spawn rat', err);
      }
    }
  }
  function checkRats() {
    if (state.ratsCleared || !state.rats.length) return;
    if (state.rats.every((r) => !r.alive || r.removed)) {
      state.ratsCleared = true;
      game.people?.notice?.('rats-cleared');
      hud.toast('The snare line is clear.', { tone: 'reward' });
    }
  }
  function spawnGoblin() {
    if (state.goblin || !game.ai?.spawn) return;
    const at = spawns.goblin || { x: 0, z: 42, facing: Math.PI };
    try {
      state.goblin = game.ai.spawn('goblin', at, { name: 'Thornwood Goblin' }) || null;
    } catch (err) {
      console.error('[story] spawn goblin', err);
    }
  }
  function bringBack() {
    const p = game.player;
    // it walks back in from the forest's edge (WORLD's goblinReturn), else near you
    let at = spawns.goblinReturn ? { ...spawns.goblinReturn } : { x: p.pos.x + 6, z: p.pos.z + 8, facing: Math.PI };
    if (world?.nearestWalkable) at = { ...world.nearestWalkable(at.x, at.z, 0.5), facing: at.facing ?? Math.PI };
    state.escapedAt = null;
    try {
      state.goblin = game.ai.spawn('goblin', at, { name: 'Thornwood Goblin', returning: true }) || null;
    } catch (err) {
      console.error('[story] bring the goblin back', err);
    }
  }
  const isGoblin = (e) => !!e && (e === state.goblin || e.data?.ai?.kind === 'goblin' || /goblin/i.test(e.name || ''));

  function drinkDraught(p) {
    if (state.drank || !game.people?.facts?.().draught || !p.alive || p.hp > p.hpMax * 0.3) return;
    state.drank = true;
    hud.toast('You drink the peddler’s draught. It tastes of nothing at all.', { tone: 'warn', ms: 3600 });
  }

  // ---- the hook: the sealed note ----
  // The note falls from the goblin's belt a stride toward you (apart from its body, so E reads
  // the note there and spares the goblin by its body). WORLD draws it (addProp 'note': the glint,
  // the hook's framing); a plain mesh only when there is no such world.
  function dropNote(at) {
    if (state.note || state.noteRead) return;
    const p = game.player;
    let x = at.x;
    let z = at.z;
    if (p) {
      const dx = p.pos.x - at.x;
      const dz = p.pos.z - at.z;
      const d = Math.hypot(dx, dz);
      const k = d > 0.3 ? Math.min(1.4, Math.max(0.9, d * 0.6)) / d : 0;
      x += dx * k;
      z += dz * k;
    }
    if (world?.nearestWalkable) ({ x, z } = world.nearestWalkable(x, z, 0.3));
    state.note = { x, z };
    if (world?.addProp) {
      state.note.prop = world.addProp('note', { x, z, facing: 0.4 });
      quest('dropped');
      return;
    }
    at = { x, z };
    const T = game.three?.THREE;
    if (T && game.three.scene) {
      const g = new T.Group();
      const paper = new T.Mesh(new T.PlaneGeometry(0.42, 0.3), new T.MeshBasicMaterial({ color: 0xe8dcc0, side: T.DoubleSide }));
      paper.rotation.x = -Math.PI / 2;
      paper.rotation.z = 0.4;
      const seal = new T.Mesh(new T.CircleGeometry(0.07, 10), new T.MeshBasicMaterial({ color: 0x9a1f24 }));
      seal.rotation.x = -Math.PI / 2;
      seal.position.y = 0.005;
      const glow = new T.Mesh(new T.RingGeometry(0.32, 0.55, 20), new T.MeshBasicMaterial({ color: 0xffd38a, transparent: true, opacity: 0.4, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = -0.03;
      g.add(paper, seal, glow);
      g.position.set(at.x, 0.06 + (world?.groundAt?.(at.x, at.z) || 0), at.z);
      g.name = 'story:note';
      game.three.scene.add(g);
      state.note.mesh = g;
      state.note.glow = glow;
    }
    quest('dropped');
  }
  function removeNote() {
    state.note?.prop?.remove?.();
    const m = state.note?.mesh;
    if (m) {
      m.parent?.remove(m);
      m.traverse?.((o) => {
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
    }
    state.note = null;
  }
  function offerNote() {
    const n = state.note;
    game.interact.offer({ id: 'story:note', at: { x: n.x, z: n.z }, label: 'Read the sealed note', priority: 3, range: 2.2, use: () => readNote() });
  }
  async function readNote() {
    if (!state.note || state.noteRead) return;
    const at = { x: state.note.x, y: 0, z: state.note.z };
    state.noteRead = true;
    // the hook's cut-in: WORLD's, framing the note where it lies (one cut-in system)
    const shot = world?.shot ? world.shot('hook', { pos: at }) : game.cutin?.({ target: at, duration: 1.2, distance: 7.5, pitch: 0.72, letterbox: true });
    game.people?.notice?.('note-read');
    bus.emit('item:pickup', { item: 'sealed-note' });
    bus.emit('story:deed', { kind: 'hook', at: now() });
    try {
      await shot;
    } catch {
      /* a cut-in is a nicety */
    }
    if (game.story !== api) return; // a restart came first
    removeNote();
    const gave = !!game.people?.facts?.().draught;
    hud.card({
      id: 'hook',
      kicker: 'A wax-sealed note',
      title: 'The coin and the thorn',
      className: 'tw-card-hook',
      lines: [
        gave ? 'The seal is a coin pierced by a thorn. You have seen it today: pressed into the cork of the draught the peddler gave you.' : 'The seal is a coin pierced by a thorn. You have seen it today: stamped on every bottle on the peddler’s cart.',
        { html: '<span class="tw-note-text">“Three more by the new moon. Send them to the camp. Leave nothing they carry that can be traced.”</span>' },
        'Under the words, the same mark, pressed hard.',
      ],
      buttons: [{ label: 'Back to the village edge', primary: true }],
      onClose: (why) => {
        if (why !== 'reset') api.go('hook');
      },
    });
  }

  // ---- the end ----
  function endChapter(ending = 'peddler-fled') {
    if (api.beat === 'end') return;
    state.ending = ending;
    api.ending = ending;
    api.go('end');
    game.people?.notice?.('end');
    bus.emit('chapter:end', { chapter: 1, ending });
    const s = game.people?.settled?.() || {};
    const lines = [];
    if (ending === 'fallen') lines.push('The forest keeps you, as it kept the others.');
    else if (ending === 'peddler-down') lines.push('Ambrose Tull lies beside his cart. Among the bottles: more notes, the same seal.');
    else lines.push('Ambrose Tull’s cart rattles off into the dark, toward the south road. He did not look back.');
    if (ending !== 'fallen') {
      if (s.bandit === 'down') lines.push('Corvin Slate will not collect the rest of his price.');
      else if (s.bandit === 'gone' || s.bandit === 'leaving') lines.push('Corvin Slate was gone before the lamps were lit.');
      else lines.push('Corvin Slate leans on the fence again, watching you.');
      if (s.hunterWith) lines.push('Isolde Varrow stays at your side. "Tomorrow we follow the cart."');
      else if (s.hunter === 'here') lines.push('Isolde Varrow watched it all, and said nothing.');
    }
    lines.push({ html: `<span class="tw-end-question">${OPEN_QUESTION}</span>` });
    hud.card({
      id: 'end',
      kicker: 'End of Chapter One',
      title: ending === 'fallen' ? 'Thornwood keeps its own' : 'The cart and the clearing',
      className: 'tw-card-chapter tw-card-end',
      lines,
      buttons: [
        { label: 'Play again', primary: true, onClick: () => setTimeout(() => game.restart?.(), 0) },
        { label: 'Stay a while' },
      ],
    });
  }

  // ---- what the fight tells the story ----
  offs.push(
    bus.on('combat:down', ({ entity }) => {
      if (!entity) return;
      if (entity === game.player && api.beat !== 'end' && api.beat !== 'title') {
        // FIGHT owns the fall when it is there: its "You fell" card (Get up, or Play again); the
        // chapter ends with the forest keeping you only where no such card is
        if (game.combat && !game.combat.placeholder && typeof game.combat.retry === 'function') return;
        state.playerDown = true;
        state.endAt = now() + 2.0;
        state.ending = 'fallen';
        return;
      }
      if (isGoblin(entity) && !state.goblinBeaten) {
        state.goblinBeaten = true;
        game.people?.notice?.('goblin-beaten');
        dropNote(entity.pos);
      }
    }),
  );
  offs.push(
    bus.on('combat:spare', ({ entity }) => {
      // caught and let go: it drops the note as it scrambles off
      if (isGoblin(entity) && !state.note && !state.noteRead) dropNote(entity.pos);
    }),
  );
  offs.push(
    bus.on('foe:escaped', ({ foe }) => {
      if (!isGoblin(foe) || state.goblinBeaten) return;
      state.goblin = null;
      state.escapedAt = now();
      quest('fled');
    }),
  );
  offs.push(
    bus.on('foe:return', ({ foe }) => {
      if (!foe || state.goblinBeaten) return;
      state.goblin = foe;
      state.escapedAt = null;
      quest('clearing');
    }),
  );

  // ---- the title and the how-to ----
  const begin = () => {
    api.go('edge');
    bus.emit('chapter:start', { chapter: 1 });
  };
  const howto = () =>
    hud.card({
      id: 'howto',
      kicker: 'How to play',
      title: 'Keyboard and mouse',
      lines: [...HOWTO, { html: '<span class="tw-muted">Talk to anyone: walk up, press E or Enter, and type what you like. They choose for themselves.</span>' }],
      buttons: [{ label: 'Begin', primary: true }],
      className: 'tw-card-howto',
      onClose: (why) => why !== 'reset' && begin(),
    });
  if (game.options?.skipIntro || game.session > 1) begin();
  else {
    hud.card({
      id: 'title',
      kicker: 'Chapter One',
      title: 'Thornwood Edge',
      lines: ['Dusk at the edge of a village. Three people wait by the last fence before the forest.', 'Travellers have stopped coming back from the forest path.'],
      buttons: [{ label: 'Start', primary: true }],
      className: 'tw-card-chapter tw-card-title',
      onClose: (why) => why !== 'reset' && howto(),
    });
  }
  return api;
}
