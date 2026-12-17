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
import { WARNINGS } from './warnings.js';
import { isMinor } from '../core/people.js';

export const GOD_RUMORS = {
  god_gift: { text: '{v} says something old put a power in their hands, out of nowhere', you: '{v} says something gave them a power', valence: 0.1, severity: 0.6, about: 'village' },
  god_fought: { text: '{v} drove off a {beast} with a power nobody ever taught them', you: '{v} drove off a {beast} with a strange power', valence: 0.4, severity: 0.65, about: 'village' },
  god_follow: { text: '{v} walks up to the old stones in Whisperwood every afternoon now, to pray', you: '{v} prays at the old stones now', valence: 0.05, severity: 0.5, about: 'village' },
  god_voice: { text: '{v} swears the old stones in Whisperwood spoke to them', you: '{v} says the old stones spoke', valence: 0, severity: 0.55, about: 'village' },
  god_called: { text: '{v} swears the old stones called them by name, and would not go up', you: '{v} says the stones called them', valence: -0.05, severity: 0.5, about: 'village' },
  god_dream: { text: '{v} dreamed of the old stones and went up there to look', you: '{v} dreamed of the old stones', valence: 0, severity: 0.4, about: 'village' },
  god_taken: { text: 'whatever gave {v} that power took it back', you: 'it took back what it gave {v}', valence: -0.2, severity: 0.45, about: 'village' },
  // Step 3 (DESIGN §45): signs, answered prayers, miracles. `fear` news frightens a little too.
  god_sign_statue: { text: '{v} swears a stone statue turned and looked right at them', you: '{v} saw a statue move', valence: 0, severity: 0.55, about: 'village', fear: 1 },
  god_sign_candles: { text: '{v} found candles burning at the old stones with nobody there', you: '{v} saw candles lit at the stones', valence: 0.1, severity: 0.45, about: 'village' },
  god_sign_wind: { text: '{v} felt a wind in the old clearing when nothing else stirred', you: '{v} felt a strange wind', valence: 0, severity: 0.3, about: 'village' },
  god_sign_crows: { text: 'crows circled over {v} like a cloud; old folk say that means a death', you: 'crows circled over {v}', valence: -0.2, severity: 0.55, about: 'village', fear: 2 },
  god_sign_light: { text: '{v} saw a pillar of light over the old stones in the night', you: '{v} saw a light in the wood', valence: 0.1, severity: 0.6, about: 'village' },
  god_sign_mend: { text: "{v}'s wounds closed by themselves, nobody near", you: "{v}'s wounds closed by themselves", valence: 0.4, severity: 0.6, about: 'village' },
  god_sign_fields: { text: 'the fields stood greener overnight; {v} saw it first', you: '{v} says the fields are blessed', valence: 0.3, severity: 0.5, about: 'village' },
  god_sign_door: { text: "someone burned a mark like the old stones' on {v}'s door in the night", you: "a mark was burned on {v}'s door", valence: -0.2, severity: 0.6, about: 'village', fear: 2 },
  god_sign_bolt: { text: '{v} saw lightning strike out of a clear sky', you: '{v} saw a bolt out of a clear sky', valence: -0.1, severity: 0.65, about: 'village', fear: 2 },
  god_sign_well: { text: '{v} says the dead well by the old stones runs with water again', you: '{v} saw the dead well running', valence: 0.3, severity: 0.7, about: 'village' },
  god_answered: { text: '{v} left an offering at the old stones and asked, and it came true', you: '{v} says the stones answered', valence: 0.4, severity: 0.65, about: 'village' },
  // Step 4 (DESIGN §46): the hunts, the bargains, the great raids.
  god_hunt_out: { text: '{v} took down their gear and set out to face {beast}, for the old stones', you: '{v} went after {beast}', valence: 0.1, severity: 0.7, about: 'village' },
  god_hunt_won: { text: '{v} killed {beast} with the power from the old stones', you: '{v} killed {beast}', valence: 0.5, severity: 0.85, about: 'village' },
  god_hunt_fled: { text: '{v} came running back from {beast}, bleeding', you: '{v} ran from {beast}', valence: -0.2, severity: 0.55, about: 'village', fear: 1 },
  god_hunt_dead: { text: '{v} went to face {beast} for the thing in the stones, and died there', you: '{v} died fighting {beast}', valence: -0.6, severity: 0.9, about: 'village', fear: 3 },
  god_truce: { text: '{v} says {beast} spoke, and the old stones made a bargain with it', you: '{beast} made a bargain', valence: 0.2, severity: 0.7, about: 'village', fear: 1 },
  god_raid_saved: { text: '{v} stood against the raiders with a power out of nowhere and saved people', you: '{v} saved people from the raiders', valence: 0.5, severity: 0.75, about: 'village' },
  god_raid_hurt: { text: "{v}'s strange power hurt one of our own in the raid", you: "{v}'s power hurt one of us", valence: -0.4, severity: 0.7, about: 'village', fear: 2 },
  god_raid_took: { text: 'the raiders took what they came for and nobody stood; {v} saw it', you: 'the raiders took what they wanted', valence: -0.3, severity: 0.6, about: 'village', fear: 1 },
  // Step 10 (DESIGN §53.5): a dream told aloud, an offering the stones kept.
  god_dream_told: { text: '{v} told everyone of a dream the stones sent them', you: '{v} told of a dream from the stones', valence: 0.05, severity: 0.5, about: 'village' },
  god_offering_kept: { text: '{v} left an offering at the old stones, and the old stones took their offering', you: 'the stones took what {v} left', valence: 0.15, severity: 0.55, about: 'village', fear: 1 },
  god_miracle: { text: '{v} used a power nobody has ever seen, a light with no name in any book', you: '{v} used a power no one has seen', valence: 0.2, severity: 0.75, about: 'village', fear: 1 },
  // Step 5 (DESIGN §47): the warnings (built from WARNINGS below), a betrayal, the burning.
  god_betrayed: { text: '{v} went up to the old stones in the night to break them, and was beaten off', you: '{v} tried to break the old stones', valence: -0.5, severity: 0.9, about: 'village', fear: 3, faith: -2, adultsOnly: true },
  god_shrine_burned: { text: '{v} led the village up the Crown path and they broke and burned the old stones', you: 'the old stones were burned', valence: -0.3, severity: 0.95, about: 'village', fear: -2, faith: -3, adultsOnly: true },
  god_burn_failed: { text: '{v} led a crowd with torches to the old stones, and they lost their nerve and came home', you: 'the crowd came home from the stones', valence: -0.2, severity: 0.8, about: 'village', fear: 2, faith: 1, adultsOnly: true },
};
// Each hidden warning is news of its own: it frightens, and it costs a little faith.
for (const [id, W] of Object.entries(WARNINGS)) GOD_RUMORS[`god_warn_${id}`] = { text: W.rumor.text, you: W.rumor.you, valence: -0.6, severity: 0.75 + 0.05 * W.weight, about: 'village', fear: 2 + 2 * W.weight, faith: -(1 + W.weight), warn: id, adultsOnly: true };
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
  // Step 5: news of what the god is (the warnings, a betrayal, the burning) is never passed to
  // a child by this game (`adultsOnly`).
  if (GOD_RUMORS[kind]?.adultsOnly) witnesses = witnesses.filter((w) => {
    const e = god.game.entities?.get?.(w);
    return !(e && isMinor(god.game, e));
  });
  return safe(() => v.addRumor(kind, { victim: id, beast, witnesses: [id, ...witnesses], saw: witnesses, source: id }));
}

export function installGodGossip(god) {
  if (god._gossip) return;
  god._gossip = { credited: {}, fought: {} };
  god.gossip = (kind, id, o = {}) => rumor(god, kind, id, o);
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
      const def = GOD_RUMORS[r.kind];
      // Step 5: news with its own faith (a warning heard costs faith) uses it.
      god.faith.add(e, Number.isFinite(def.faith) ? def.faith : HEARD_FAITH * (r.valence < 0 ? 0.5 : 1), 'heard');
      if (def.fear) god.faith.addFear?.(e, def.fear);
      if (def.warn) god.warnings?.heard?.(id, def.warn);
      // Wenna, hearing news of the god, may remember the old verse.
      if (id === 'wenna') god.warnings?.remember?.(e, 0.2);
      n++;
    }
  }
  return n;
}
