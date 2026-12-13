// The god in the village's talk (god game; DESIGN §44.8). What the god does becomes news
// in Hearthvale's own gossip (src/ai/social/rumors.js): the village table gains GOD_RUMORS,
// the people it happened to and those who saw it hear it first, and it spreads one listener
// at a time as all news does: villagers bring it up with each other and in what they say
// (their minds read the rumors they have heard). Hearing it moves faith a little, once for
// each piece of news (`credit`): talk is how a village comes to believe.
//
//   installGodGossip(god)   registers the kinds and listens (once)
//   credit(god)             faith for everyone who has heard god-news since last time

import { RUMOR_KINDS } from '../ai/social/rumors.js';

export const GOD_RUMORS = {
  god_gift: { text: '{v} says something old put a power in their hands, out of nowhere', you: '{v} says something gave them a power', valence: 0.1, severity: 0.6, about: 'village' },
  god_fought: { text: '{v} drove off a {beast} with a power nobody ever taught them', you: '{v} drove off a {beast} with a strange power', valence: 0.4, severity: 0.65, about: 'village' },
  god_follow: { text: '{v} walks up to the old stones in Whisperwood every afternoon now, to pray', you: '{v} prays at the old stones now', valence: 0.05, severity: 0.5, about: 'village' },
  god_voice: { text: '{v} swears the old stones in Whisperwood spoke to them', you: '{v} says the old stones spoke', valence: 0, severity: 0.55, about: 'village' },
  god_dream: { text: '{v} dreamed of the old stones and went up there to look', you: '{v} dreamed of the old stones', valence: 0, severity: 0.4, about: 'village' },
  god_taken: { text: 'whatever gave {v} that power took it back', you: 'it took back what it gave {v}', valence: -0.2, severity: 0.45, about: 'village' },
};
export const GOD_RUMOR_KINDS = Object.freeze(Object.keys(GOD_RUMORS));
export const HEARD_FAITH = 3; // faith from hearing one piece of god-news

for (const [k, v] of Object.entries(GOD_RUMORS)) if (!RUMOR_KINDS[k]) RUMOR_KINDS[k] = v;

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

function rumor(god, kind, id, { witnesses = [], beast = null } = {}) {
  const v = god.game.village;
  if (!v?.addRumor || !id) return null;
  return safe(() => v.addRumor(kind, { victim: id, beast, witnesses: [id, ...witnesses], saw: witnesses, source: id }));
}

export function installGodGossip(god) {
  if (god._gossip) return;
  god._gossip = { credited: {}, fought: {} };
  const g = god.game;
  const near = (e, r = 150) => (god.people() || []).filter((a) => a !== e && a.state !== 'sleep' && !a.dead && Math.hypot(a.x - e.x, a.y - e.y) <= r).map((a) => a.id);
  g.bus?.on('god_gift', (p) => {
    if (p?.kind !== 'give' && p?.kind !== 'change') return;
    const e = g.entities.get(p.id);
    if (e) rumor(god, 'god_gift', e.id, { witnesses: near(e) });
  });
  g.bus?.on('god_take', (p) => {
    if (p?.lost || p?.share) return;
    const e = g.entities.get(p?.id);
    if (e) rumor(god, 'god_taken', e.id, { witnesses: near(e) });
  });
  g.bus?.on('god_gift_used', (p) => {
    const e = g.entities.get(p?.id);
    const foe = g.entities.get(p?.target);
    if (!e || !foe?.species) return;
    const day = g.clock?.day ?? 1;
    if (god._gossip.fought[e.id] === day) return; // once a day each
    god._gossip.fought[e.id] = day;
    rumor(god, 'god_fought', e.id, { witnesses: near(e, 170), beast: String(foe.species).replace(/_/g, ' ') });
  });
  g.bus?.on('god_faith', (p) => {
    if (p?.stance === 'follower' && p?.was !== 'follower') rumor(god, 'god_follow', p.id, { witnesses: [] });
  });
  g.bus?.on('god_answer', (p) => {
    if (p?.lost || p?.from !== 'them') return;
    rumor(god, 'god_voice', p.id, { witnesses: [] });
  });
  g.bus?.on('god_dream_read', (p) => {
    if (p?.seek) rumor(god, 'god_dream', p.id, { witnesses: [] });
  });
}

// Faith for each grown person who has heard god-news, once for each piece.
export function credit(god) {
  const v = god.game.village;
  const list = v?.rumors?.list;
  if (!Array.isArray(list) || !god._gossip) return 0;
  let n = 0;
  for (const r of list) {
    if (!GOD_RUMORS[r.kind]) continue;
    for (const id of r.heardBy || []) {
      if (id === r.victim) continue;
      const key = `${r.id}:${id}`;
      if (god._gossip.credited[key]) continue;
      god._gossip.credited[key] = 1;
      const e = god.game.entities.get(id);
      if (!e || !god.faith.can(e)) continue;
      god.faith.add(e, HEARD_FAITH * (r.valence < 0 ? 0.5 : 1), 'heard');
      n++;
    }
  }
  return n;
}
