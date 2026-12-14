// Talking to the great ones (god game, step 4; DESIGN §46.4). `god.bossTalk`.
//
// The author: "better communication with the bosses". When a follower faces a great one (or
// stands at its arena's edge), the god can speak to it through the same clean chat as at the
// shrine: one message, one answer, in its own character. Varek is a man with a grievance; the
// Mother of Slimes is not a person and answers in hunger; the Bone Warden guards something;
// the Thundercrown is a bell and only tolls. Some can be bargained with: the answer may OFFER a
// bargain (a truce, passage, leaving the village alone) and a price in might; the god accepts or
// lets it go, and the game decides what an accepted bargain does:
//
//   truce          the hunt goes home whole; it is not hunted for TRUCE_DAYS, and no raid comes
//                  from its land meanwhile
//   passage        they walk away unharmed (a truce of one day)
//   spare_village  no raid comes from its land for SPARE_DAYS (and the hunt goes home)
//
// Claude writes the answer (schema { say, mood, bargain, price }) when it is reachable; the
// game bounds it (only the bargains that great one can make, at least its price); offline, its
// own lines by what the words ask and their tone. Bus: god_boss_spoke, god_boss_answer,
// god_bargain { boss, kind, price, accepted }.

import { BOSSES } from '../bosses/defs.js';
import { REACT_LIMIT_MS } from './reactions.js';
import { tone } from './talk.js';
import { MAX_WORDS } from './talk.js';
import { shortName } from './names.js';

export const TRUCE_DAYS = 3;
export const SPARE_DAYS = 7;
export const TALK_REACH = 160; // px past the arena's edge a follower must stand for the god to speak through them

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Who each one is, what it can bargain, and its own lines.
export const BOSS_MINDS = {
  varek: {
    nature: 'person',
    voice: "Varek Coll, called Varek One-Eye, 36, chief of the hill bandits: a hard, tired man with a grievance. Nineteen years ago Hearthvale's ward line turned him and his mother away in the Greywinter; a young watchman's spear took his eye on the wall; his mother died on the road. He tolls the roads to pay for relighting Brindlecombe's dead wardstone. He speaks plainly, bitterly, sometimes with dark humour. He bargains like a trader and never begs. He does not know what the voice is and does not trust it.",
    bargains: ['truce', 'spare_village', 'passage'],
    price: { truce: 15, spare_village: 30, passage: 5 },
    lines: {
      hello: ['A voice out of the air. Hearthvale has new friends, then.', 'You talk through that one like a puppet. Show your face.', 'I\'ve heard voices in the grey before. They wanted things too.'],
      harsh: ['Threats. Your village is good at those. It was good at them nineteen years ago.', 'Send your puppets, then. I have buried better.'],
      kind: ['Soft words. The ward line had soft words too, after it shut.', 'Kindness costs nothing. What will you pay?'],
      ask: ['Ask your watchmen about the wall in the Greywinter. Ask them whose eye it was.', 'Why? Because Hearthvale shut its door on children\'s mothers. That is why.'],
      truce: ['A truce has a price. Pay it, and your people walk home.', 'You want them to live? Then we trade, like honest folk.'],
      spare: ['Leave your village be? For a while. For a price.', 'My men eat too. Pay, and the hills stay quiet.'],
    },
  },
  greyjaw: {
    nature: 'beast',
    voice: 'Greyjaw, the alpha of the Whisperwood packs: a huge old wolf with a winter coat the wind is part of. Not a person: it thinks in hunger, territory, the pack and the dark. It answers in short, animal thoughts, never full human speech. It respects only strength. It will keep its packs off the village only if paid in strength (might).',
    bargains: ['spare_village', 'passage'],
    price: { spare_village: 35, passage: 10 },
    lines: {
      hello: ['…dark. cold. the pack is many. you are… a smell with no body.', '…meat walks into my wood. good.', '…you are old. older than the pack. still you are nothing to bite.'],
      harsh: ['…teeth. only teeth answer.', '…the pack hears. the pack is hungry.'],
      kind: ['…soft. soft things are eaten.', '…the wood does not know kind.'],
      ask: ['…the dark is mine. the walls are yours. for now.', '…why? hunger. always hunger.'],
      truce: ['…give strength. the pack keeps to the trees.', '…pay in strength, old thing. then the walls are quiet.'],
      spare: ['…give strength. the pack keeps to the trees.', '…strength. then the walls are quiet.'],
    },
  },
  mother_of_slimes: {
    nature: 'thing',
    voice: 'The Mother of Slimes: what the rain-pools grew. NOT a person and has no words: it answers only in sensations, hunger, warmth, wet, swelling, splitting; broken fragments, lowercase, no grammar. It cannot bargain or understand bargains.',
    bargains: [],
    price: {},
    lines: {
      hello: ['…warm… warm things… more…', '…wet… swell… split… more of us…', '…hungry… hungry… the pools are full…'],
      harsh: ['…hot… hot… sting… swell…', '…split… split… more…'],
      kind: ['…warm… warm… come closer… warm…', '…soft… soft…'],
      ask: ['…?… …hungry…', '…what… is… more…'],
      truce: ['…more… …more…', '…hungry…'],
      spare: ['…hungry…', '…the pools… are… full…'],
    },
  },
  lakes_hum: {
    nature: 'thing',
    voice: "The Lake's Hum: the voice under Mirror Lake, still water that swallows water. It answers in a low hum and few, slow, strange words, like a song half heard under water. It will let walkers pass the shore if they leave it its quiet (a passage, for a little might); it cannot leave the lake and never raids.",
    bargains: ['passage', 'truce'],
    price: { passage: 8, truce: 20 },
    lines: {
      hello: ['…mmmmm… the shore is loud today… mmmm…', '…another voice… above the water… mmmm…', '…deep… still… you are not still…'],
      harsh: ['…mmmm… the water closes over anger…', '…come down, then… come down and be still…'],
      kind: ['…mmmm… a soft voice… the water remembers soft voices…', '…sing, then… the lake likes singing…'],
      ask: ['…what is under? …still. only still…', '…who? …the water does not keep names…'],
      truce: ['…leave me my quiet… and walk the shore… mmmm…', '…give… and go… the water forgets…'],
      spare: ['…the lake does not go to your village… mmmm…'],
    },
  },
  bone_warden: {
    nature: 'guardian',
    voice: 'The Bone Warden: gravelight given a shield, bones walked by the cold blue light of the ruins. It guards the way below, to the lower halls and what waits there; it speaks in a dry, cold, formal voice, few words, always about the way below and what is owed. It lets the living go if they swear never to go below (a passage or a truce, for might). It never says what it guards plainly.',
    bargains: ['passage', 'truce'],
    price: { passage: 10, truce: 25 },
    lines: {
      hello: ['The way below is closed. Go back up into the light.', 'You are not of the light I serve. What are you?', 'Living things come here to be kept. Go.'],
      harsh: ['Threaten bones. Bones do not fear.', 'Then come. The way below has room.'],
      kind: ['Kindness does not open the way.', 'The light below does not hear kindness.'],
      ask: ['What I keep is owed. It will be paid back.', 'Below there is what lent the light. Do not ask its name.'],
      truce: ['Swear they will never go below, and pay, and they may go.', 'A vow and a price. Then the way stays shut, and they live.'],
      spare: ['I do not leave the way. The light does. Pay, and I keep it here.'],
    },
  },
  hollow_stag: {
    nature: 'thing',
    voice: 'The Hollow Stag: the hollow wind stood up on four legs in the Rime Hollow. It is not a person and not an animal; it answers in cold, wind, white silence, a few icy words. The wind cannot bargain.',
    bargains: [],
    price: {},
    lines: {
      hello: ['…the wind turns… white… white…', '…cold comes down off the Crownfells… cold stays…', '…hhhhhh…'],
      harsh: ['…the wind does not hear threats… it only takes the warmth…'],
      kind: ['…warm words… the wind takes those too…'],
      ask: ['…the hollow… is… empty…'],
      truce: ['…the wind does not stop…'],
      spare: ['…the wind does not stop…'],
    },
  },
  storm_echo: {
    nature: 'thing',
    voice: 'The Thundercrown: a Lanternwright storm-bell hanging in empty air on Bell Hill, ringing with nobody to ring it. It cannot speak at all: it answers only with tolls and the sound of thunder, written as sound (BONG… a long hum… the air crackles). It cannot bargain.',
    bargains: [],
    price: {},
    lines: {
      hello: ['BONG… …the air hums… …BONG.', '…a long note, then thunder somewhere close…', 'BONG. BONG. …the stones of the ring buzz…'],
      harsh: ['BONG! …lightning, close…'],
      kind: ['…a soft note… then BONG…'],
      ask: ['…BONG…'],
      truce: ['…BONG…'],
      spare: ['…BONG…'],
    },
  },
  iron_shepherd: {
    nature: 'guardian',
    voice: 'The Iron Shepherd: a forgesung iron figure taller than a door, walking a circle round a broken waystone at the Broken Fold, driving out whatever comes inside. It has never been a person. It speaks in very few heavy words about the fold, the stone and the circle. It lets walkers pass if they keep outside the circle (a passage, or a truce, for might).',
    bargains: ['passage', 'truce'],
    price: { passage: 10, truce: 25 },
    lines: {
      hello: ['THE FOLD. KEEP OUT OF THE FOLD.', 'THE STONE IS KEPT. WHAT ARE YOU.', 'OUTSIDE THE CIRCLE. STAY OUTSIDE.'],
      harsh: ['IRON DOES NOT BEND.', 'INSIDE THE CIRCLE, ALL IS DRIVEN OUT.'],
      kind: ['WORDS ARE NOT THE STONE.'],
      ask: ['THE STONE WAS LIT. IT IS KEPT. THAT IS ALL.'],
      truce: ['PAY. KEEP OUTSIDE. THEN GO.', 'OUTSIDE THE CIRCLE, FOR A PRICE. THEN THEY WALK.'],
      spare: ['THE FOLD IS ALL. THE VILLAGE IS NOTHING.'],
    },
  },
};

const ASKS = {
  truce: /\b(truce|peace|let them (go|live|be)|spare them|stop|leave them|bargain|deal|trade|price|what do you want)\b/i,
  spare: /\b(village|hearthvale|raid|raids|leave (us|the village)|walls|farms)\b/i,
  passage: /\b(pass|passage|let them through|walk away|go home|leave unharmed)\b/i,
};

// What the words ask for: 'spare_village' | 'truce' | 'passage' | null.
export function askedFor(text) {
  const t = String(text || '');
  if (ASKS.spare.test(t) && (ASKS.truce.test(t) || /\b(leave|spare|alone|never)\b/i.test(t))) return 'spare_village';
  if (ASKS.passage.test(t)) return 'passage';
  if (ASKS.truce.test(t)) return 'truce';
  return null;
}

// Offline: its own line by the words; a bargain offered when one is asked for and it can make it.
export function offlineBossAnswer(id, text) {
  const M = BOSS_MINDS[id];
  if (!M) return { say: '…', mood: 'cold', bargain: 'none', price: 0 };
  const want = askedFor(text);
  const t = tone(text);
  if (want && M.bargains.includes(want)) return { say: pick(want === 'spare_village' ? M.lines.spare : M.lines.truce), mood: 'calm', bargain: want, price: M.price[want] || 0 };
  if (want && !M.bargains.length) return { say: pick(M.lines.truce), mood: 'hungry', bargain: 'none', price: 0 };
  if (want && M.bargains.length) {
    // It cannot make that one: it names what it would.
    const alt = M.bargains[0];
    return { say: pick(alt === 'spare_village' ? M.lines.spare : M.lines.truce), mood: 'calm', bargain: alt, price: M.price[alt] || 0 };
  }
  const list = t.kind < 0 ? M.lines.harsh : t.kind > 0 ? M.lines.kind : t.ask ? M.lines.ask : M.lines.hello;
  return { say: pick(list), mood: t.kind < 0 ? 'angry' : 'cold', bargain: 'none', price: 0 };
}

export class BossTalk {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.talks = {}; // boss id -> [{ from: 'god'|'boss', text, t, by?, offer? }]
    this.offers = {}; // boss id -> { kind, price, t } (an offer the god has not answered)
    this.busy = {}; // boss id -> true while an answer is coming
  }

  // The followers who stand where it can hear (an edge or a fight, or within TALK_REACH).
  through(id) {
    const g = this.game;
    const H = this.god.hunts;
    const h = H?.active?.().find((x) => x.boss === id && (x.phase === 'edge' || x.phase === 'fight'));
    if (h) {
      const e = H.members(h).find((m) => !m.dead && !h.fled.includes(m.id));
      if (e) return e;
    }
    const a = H?.arena?.(id);
    if (!a) return null;
    return this.god.people().find((p) => !p.dead && !p.downed && this.god.faith.of(p.id).stance === 'follower' && this.god.giftOf(p) && Math.hypot(p.x - a.x, p.y - a.y) <= a.r + TALK_REACH) || null;
  }

  canTalk(id) {
    if (!BOSS_MINDS[id] || !BOSSES[id]) return { ok: false, reason: 'no_boss' };
    if (this.game.bosses?.status?.(id) === 'defeated') return { ok: false, reason: 'beaten' };
    const b = this.game.bosses?.get?.(id);
    if (!b || b.removed) return { ok: false, reason: 'not_there' };
    if (!this.through(id)) return { ok: false, reason: 'nobody_there' };
    if (this.busy[id]) return { ok: false, reason: 'busy' };
    return { ok: true };
  }

  async claude(id, words) {
    const provider = this.game.brain?.providers?.current?.() || null;
    if (!provider) return null;
    const M = BOSS_MINDS[id];
    const def = BOSSES[id];
    const hist = (this.talks[id] || []).slice(-6).map((x) => `${x.from === 'god' ? 'The voice' : def.name}: ${x.text}`).join('\n');
    const rules = 'You play one great one (a boss) in the world of Halcyre, a village game, answering a voice that speaks to it through a villager standing at its lair (the voice is an old power from the stones; you do not know its name). Answer only with JSON. Stay wholly in character. One to three short sentences. You may offer a bargain only of the kinds listed; "none" if you offer nothing.';
    const allowed = M.bargains.length ? M.bargains.join(', ') : 'none (it cannot bargain)';
    const task = [`You are: ${M.voice}`, hist ? `Said before:\n${hist}` : '', `The voice now says: "${words}"`, `Bargains you can offer: ${allowed}. If you offer one, name a price in the voice's strength (might) from ${Math.min(...Object.values(M.price), 99) || 0} to 60.`].filter(Boolean).join('\n');
    const schema = { type: 'object', properties: { say: { type: 'string' }, mood: { type: 'string', enum: ['calm', 'angry', 'amused', 'hungry', 'cold'] }, bargain: { type: 'string', enum: ['none', 'truce', 'spare_village', 'passage'] }, price: { type: 'integer' } }, required: ['say', 'mood', 'bargain', 'price'], additionalProperties: false };
    try {
      const call = provider.complete({ rules, task, schema, tier: 'quick' });
      const raw = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), REACT_LIMIT_MS))]);
      const r = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const say = String(r?.say || '').trim().slice(0, 300);
      if (!say) return null;
      return { say, mood: String(r.mood || 'cold'), bargain: String(r.bargain || 'none'), price: Number(r.price) || 0 };
    } catch {
      return null;
    }
  }

  // The god speaks. -> { ok, say, offer?, by }
  async speak(id, text) {
    const words = String(text || '').trim().slice(0, MAX_WORDS);
    if (!words) return { ok: false, reason: 'empty' };
    const can = this.canTalk(id);
    if (!can.ok) return can;
    const g = this.game;
    const via = this.through(id);
    this.busy[id] = true;
    const list = (this.talks[id] = this.talks[id] || []);
    list.push({ from: 'god', text: words, t: g.clock?.t ?? 0, via: via?.id || null });
    g.bus?.emit('god_boss_spoke', { boss: id, text: words, via: via?.id || null });
    let r = null;
    let by = 'offline';
    try {
      r = await this.claude(id, words);
      if (r) by = 'claude';
    } finally {
      this.busy[id] = false;
    }
    if (!r) r = offlineBossAnswer(id, words);
    // The game bounds it: only its own bargains, at least its price.
    const M = BOSS_MINDS[id];
    let offer = null;
    if (r.bargain && r.bargain !== 'none' && M.bargains.includes(r.bargain)) {
      const min = M.price[r.bargain] || 0;
      offer = { kind: r.bargain, price: Math.max(min, Math.min(60, Math.round(r.price || 0))), t: g.clock?.t ?? 0 };
      this.offers[id] = offer;
    }
    const ans = { from: 'boss', text: r.say, mood: r.mood, by, t: g.clock?.t ?? 0, offer };
    list.push(ans);
    if (list.length > 30) list.splice(0, list.length - 30);
    // It speaks aloud, where it stands: the follower hears it.
    try {
      const b = g.bosses?.get?.(id);
      if (b) g.bubbles?.say?.(b, r.say, { kind: 'say' });
    } catch {
      /* cosmetic */
    }
    if (via) this.god.minds?.think?.(via, { kind: 'boss_talk', feeling: 'fear', offline: { thought: `${BOSSES[id].name} answered the voice. Through me.`, say: '' }, quiet: true });
    g.bus?.emit('god_boss_answer', { boss: id, text: r.say, by, offer });
    return { ok: true, say: r.say, offer, by };
  }

  // The god takes the offer (or lets it go). The game decides what it does.
  answer(id, accept) {
    const offer = this.offers[id];
    if (!offer) return { ok: false, reason: 'no_offer' };
    const g = this.game;
    delete this.offers[id];
    if (!accept) {
      (this.talks[id] = this.talks[id] || []).push({ from: 'god', text: '(You let the bargain go.)', t: g.clock?.t ?? 0 });
      g.bus?.emit('god_bargain', { boss: id, kind: offer.kind, price: offer.price, accepted: false });
      return { ok: true, accepted: false };
    }
    const L = this.god.levels;
    if (offer.price > 0 && !L?.canSpend?.(offer.price)) {
      this.offers[id] = offer; // it waits while you gather might
      return { ok: false, reason: 'might', need: offer.price };
    }
    if (offer.price > 0) L.spend(offer.price);
    const day = g.clock?.day ?? 1;
    const H = this.god.hunts;
    const days = offer.kind === 'spare_village' ? SPARE_DAYS : offer.kind === 'passage' ? 1 : TRUCE_DAYS;
    H.truces[id] = { until: day + days - 1, kind: offer.kind, spare: offer.kind !== 'passage', since: day };
    // The hunt goes home whole.
    const h = H.active().find((x) => x.boss === id && (x.phase === 'edge' || x.phase === 'fight' || x.phase === 'travel'));
    if (h) {
      h.truce = offer.kind;
      if (h.phase === 'fight') {
        for (const e of H.members(h)) {
          if (h.fled.includes(e.id)) continue;
          h.fled.push(e.id);
          try {
            e.endFight?.(e.fightTarget);
          } catch {
            /* they walk away */
          }
        }
        try {
          if (g.bosses?.active?.hunt === h) g.bosses.lose('truce');
        } catch {
          /* it goes home */
        }
        H.home(h, 'truce', null);
      } else if (h.phase !== 'edge') H.home(h, 'truce', null);
    }
    const what = offer.kind === 'spare_village' ? 'leaves the village alone' : offer.kind === 'passage' ? 'lets your people walk away' : 'keeps a truce';
    const text = `${BOSSES[id].name} ${what} (${days} day${days === 1 ? '' : 's'})${offer.price ? `, for ${offer.price} might` : ''}.`;
    (this.talks[id] = this.talks[id] || []).push({ from: 'god', text: `(You accepted: ${text})`, t: g.clock?.t ?? 0 });
    this.god.log.push({ t: g.clock?.t ?? 0, day, id: h?.leader || null, text, kind: 'bargain' });
    try {
      g.ui?.toast?.(text, 'good');
    } catch {
      /* cosmetic */
    }
    const via = this.through(id) || (h && H.members(h)[0]);
    if (via) {
      try {
        this.god.gossip?.('god_truce', via.id, { beast: BOSSES[id].name });
      } catch {
        /* news is optional */
      }
    }
    g.bus?.emit('god_bargain', { boss: id, kind: offer.kind, price: offer.price, accepted: true, until: H.truces[id].until });
    return { ok: true, accepted: true, kind: offer.kind, until: H.truces[id].until };
  }

  // A raid from its land is held back by a bargain still in force.
  spares(id) {
    const t = this.god.hunts?.truces?.[id];
    return !!t && t.spare && t.until >= (this.game.clock?.day ?? 1);
  }

  serialize() {
    return { talks: Object.fromEntries(Object.entries(this.talks).map(([k, v]) => [k, v.slice(-16)])), offers: { ...this.offers } };
  }

  deserialize(d) {
    this.talks = {};
    this.offers = {};
    if (!d || typeof d !== 'object') return;
    for (const [k, v] of Object.entries(d.talks || {})) if (BOSS_MINDS[k] && Array.isArray(v)) this.talks[k] = v.slice(-16);
    for (const [k, v] of Object.entries(d.offers || {})) if (BOSS_MINDS[k] && v?.kind && BOSS_MINDS[k].bargains.includes(v.kind)) this.offers[k] = { kind: v.kind, price: Math.max(BOSS_MINDS[k].price[v.kind] || 0, Number(v.price) || 0), t: v.t || 0 };
  }
}

export { shortName };
