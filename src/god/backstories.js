// Who they are, for the god (god game, step 5; DESIGN §47.2). Every grown person in the
// village has a backstory with good and bad in it, and needs and wants that bear on an old
// power that gives and takes. The canon is docs/LORE.md §6 (people); this file keeps to it and
// adds only what the god game needs: how each one leans (`bent`), what they need and want from
// a power like this, the good and the bad in them, and whom they trust enough to tell a secret.
//
//   BACKSTORIES[id]  { line, need, want, good, bad, bent: { desperate, devout, proud, afraid,
//                      ambitious, curious } (0..1 each), trusts: [ids], lean }
//   backstoryOf(id)  the record, or null (children have none: they are never drawn in)
//   bentOf(id, k)    one lean, 0 when unknown
//
// `lean` is the one word the card shows ("desperate", "devout", "proud", "afraid", "ambitious").
// `trusts` are grown people only: a child is never told a dangerous secret by this game.

export const BENTS = Object.freeze(['desperate', 'devout', 'proud', 'afraid', 'ambitious', 'curious']);

const b = (desperate, devout, proud, afraid, ambitious, curious) => Object.freeze({ desperate, devout, proud, afraid, ambitious, curious });

export const BACKSTORIES = Object.freeze({
  bram: {
    lean: 'devout',
    line: 'Thirty years at the Ironhand forge; Hanna six years dead, and two cups still set out each morning.',
    need: 'To feel Hanna is somewhere, not nowhere.',
    want: 'For the fire he keeps to mean something more than iron.',
    good: 'Loyal past sense; mends what is broken and will not be paid.',
    bad: 'Stubborn; keeps silent when one word would save a great deal.',
    bent: b(0.35, 0.7, 0.4, 0.1, 0.1, 0.3),
    trusts: ['tilly', 'hobb', 'aveline'],
  },
  elda: {
    lean: 'afraid',
    line: 'Keeper of the Ember Kettle; a lantern in the top window every night for Tam, nine years of letters and then none.',
    need: 'Word of Tam, alive or dead.',
    want: 'A full table, and nobody else leaving.',
    good: 'Generous to a fault; never let slip a secret that mattered.',
    bad: 'Fear makes her hide things that are not hers to hide (Maren\'s letter).',
    bent: b(0.5, 0.3, 0.2, 0.5, 0.1, 0.6),
    trusts: ['wenna', 'mira', 'garrick'],
  },
  rowan: {
    lean: 'ambitious',
    line: 'Captain of the watch eleven years; lost Davin and Edric this spring on a road he chose.',
    need: 'Enough strength that nobody else dies on his watch.',
    want: 'The village safe by his own hand, owing nothing to anyone.',
    good: 'Duty to the bone; leaves the guardhouse door unbarred for whoever needs it.',
    bad: 'Carries everything alone; struck a boy blind on the ward line and lied about it.',
    bent: b(0.35, 0.2, 0.6, 0.25, 0.55, 0.3),
    trusts: ['wys', 'mira', 'alder', 'bram'],
  },
  mira: {
    lean: 'afraid',
    line: 'The valley\'s herbalist; leaves herb bundles at the guardhouse door and hides from crowds.',
    need: 'Courage, once.',
    want: 'Rowan; and the sick in the valley well.',
    good: 'Endless patience with growing things and the sick.',
    bad: 'Hides when it matters most.',
    bent: b(0.3, 0.3, 0.25, 0.5, 0.1, 0.6),
    trusts: ['elda', 'rowan', 'aveline'],
  },
  tobias: {
    lean: 'desperate',
    line: 'Farmer of Reed Farm; June gone "on a visit", and he is buying the old ferry-house from Corran a copper at a time.',
    need: 'June home.',
    want: 'The harvest to hold, the debt paid, and one turnip ribbon.',
    good: 'Honest; once faced a boar with a fence-rail and its tusk in his leg.',
    bad: 'Frets himself into bargains he should not make; would trade almost anything for June.',
    bent: b(0.8, 0.3, 0.1, 0.6, 0.1, 0.3),
    trusts: ['corran', 'elda', 'hess'],
  },
  aveline: {
    lean: 'devout',
    line: 'Keeper of the Chapel of the Hearth; listens more than anyone, keeps secrets that weigh more each year.',
    need: 'To know what this power is before her people give it anything.',
    want: 'Her people to choose their own roads, and the Hearth\'s flames kept.',
    good: 'Calm, watchful, quietly strong; sat with Bram the night Hanna died.',
    bad: 'Keeps what she knows (Maren\'s words, Ewan Vale) when telling would free someone.',
    bent: b(0.1, 0.8, 0.3, 0.2, 0.1, 0.7),
    trusts: ['wenna', 'bram', 'hobb', 'petra'],
  },
  garrick: {
    lean: 'ambitious',
    line: 'Merchant of Gale\'s Goods; pays Varek\'s toll in secret, the men who killed his nephew Edric.',
    need: 'One safe road.',
    want: 'Trade, and a power that keeps his cart whole without a purse at the boundary stone.',
    good: 'Never haggles with a widow; rounds every price down for a child.',
    bad: 'Buys his safety from killers and keeps paying.',
    bent: b(0.6, 0.1, 0.4, 0.4, 0.6, 0.5),
    trusts: ['elda', 'hobb'],
  },
  hobb: {
    lean: 'devout',
    line: 'Chandler and lamplighter forty-one years; still believes he miscounted in the Greywinter.',
    need: 'To be forgiven for a number he cannot trust.',
    want: 'To see Lyra live by her own light, and the sea once.',
    good: 'Never late for a lamp in forty-one years.',
    bad: 'Blames himself so long that others let him.',
    bent: b(0.3, 0.7, 0.1, 0.2, 0.1, 0.4),
    trusts: ['wenna', 'corran', 'alder', 'bram'],
  },
  wenna: {
    lean: 'proud',
    line: 'Beekeeper and songkeeper; three small graves, and on the ninth Brightfall night she asked something past the hem.',
    need: 'Lyra safe when she and Hobb are gone.',
    want: 'The old songs remembered, every verse of them.',
    good: 'Sharp, funny, has sung half the valley\'s children to sleep.',
    bad: 'Too proud to say she is afraid; overcharges Elda out of pride.',
    bent: b(0.35, 0.5, 0.6, 0.3, 0.1, 0.5),
    trusts: ['petra', 'hobb', 'corran', 'aveline'],
  },
  hess: {
    lean: 'ambitious',
    line: 'Huntress and wardrunner; goes where no one goes, and wants Varek One-Eye dead by her own hand.',
    need: 'To stop blaming Rowan for the morning she did not come.',
    want: 'Strength enough to kill Varek, from anywhere it comes.',
    good: 'Says the true thing; patient in the forest.',
    bad: 'Takes what helps her hunt and asks nothing about its price.',
    bent: b(0.45, 0.1, 0.6, 0.1, 0.7, 0.8),
    trusts: ['sabeth', 'tobias'],
  },
  sabeth: {
    lean: 'desperate',
    line: 'Dyer and seamstress, in from Brindlecombe in the Greywinter; her brother is Varek Coll, alive.',
    need: 'Her brother kept alive.',
    want: 'A family she does not have to lose.',
    good: 'Warm, practical, never wastes a thread.',
    bad: 'Hides a bandit chief\'s name from everyone who loves her.',
    bent: b(0.6, 0.2, 0.3, 0.4, 0.2, 0.3),
    trusts: ['hess', 'hobb', 'wenna'],
  },
  alder: {
    lean: 'afraid',
    line: 'Reeve of the Hearthmoot; read "fourteen" to the Moot in the Greywinter because his father told him to.',
    need: 'The ward through the winter.',
    want: 'Order, procedure, and nothing in the valley he cannot put in the Moot\'s book.',
    good: 'Decent underneath; sat three nights with Tilly\'s burned hand.',
    bad: 'Afraid of getting it wrong, so he lets others carry his lies.',
    bent: b(0.3, 0.2, 0.6, 0.6, 0.4, 0.2),
    trusts: ['petra', 'hobb', 'rowan'],
  },
  petra: {
    lean: 'afraid',
    line: 'Retired midwife, the eldest; sat with nearly every dying soul in Hearthvale, and pinched out the candles that leaned to Lyra.',
    need: 'To be right, loudly, once more.',
    want: 'To outlive Wenna Ambrel, out of spite.',
    good: 'Fearless at a deathbed.',
    bad: 'Rude; will not ask her son the question she is afraid of.',
    bent: b(0.1, 0.1, 0.5, 0.5, 0.0, 0.7),
    trusts: ['wenna', 'alder', 'aveline'],
  },
  tilly: {
    lean: 'ambitious',
    line: 'Bram\'s apprentice, seventeen; the best young hands in the valley, and she has read his poems.',
    need: 'A blade Bram calls good without a "hmph" first.',
    want: 'To be the best at everything she touches, fairly or not.',
    good: 'Goes quiet and careful the moment someone is hurt.',
    bad: 'Tactless, competitive; cheated at the hammer-throw.',
    bent: b(0.1, 0.2, 0.6, 0.1, 0.65, 0.6),
    trusts: ['bram', 'wys', 'alder'],
  },
  corran: {
    lean: 'afraid',
    line: 'Fisherman of Mirror Lake; pulled Pip out the night the ferry went down, and hums to the lake.',
    need: 'To hear Pip laugh on the dock, once.',
    want: 'Things that sleep left sleeping.',
    good: 'Easygoing; tells Wenna she is wrong to her face.',
    bad: 'Superstitious enough to see a curse in every kindness.',
    bent: b(0.3, 0.3, 0.2, 0.7, 0.0, 0.4),
    trusts: ['wenna', 'hobb', 'tobias'],
  },
  wys: {
    lean: 'ambitious',
    line: 'Watchman, twenty; froze when the wolves came through the hem, and Rowan said he held the line.',
    need: 'To be the watchman Rowan says he is.',
    want: 'Lyra to look at him once, and a strength nobody can doubt.',
    good: 'First to the ward line every time the whistle blows.',
    bad: 'Jealous and sulky; hides nothing well.',
    bent: b(0.3, 0.1, 0.4, 0.6, 0.6, 0.4),
    trusts: ['rowan', 'tilly'],
  },
  lyra: {
    lean: 'curious',
    line: 'Maren\'s apprentice, twenty-four; knows what making light costs, and lives for herself.',
    need: 'To know whose power this is before she trusts it.',
    want: 'Her own road, and Maren found.',
    good: 'Asks good questions; keeps her word.',
    bad: 'Trusts slowly and tells less than she knows.',
    bent: b(0.2, 0.0, 0.4, 0.3, 0.2, 0.9),
    trusts: ['hobb', 'wenna', 'bram', 'elda'],
  },
});

export function backstoryOf(id) {
  return BACKSTORIES[typeof id === 'string' ? id : id?.id] || null;
}

export function bentOf(id, k) {
  return backstoryOf(id)?.bent?.[k] ?? 0;
}

export const LEAN_WORDS = Object.freeze({
  desperate: 'Desperate',
  devout: 'Devout',
  proud: 'Proud',
  afraid: 'Afraid',
  ambitious: 'Ambitious',
  curious: 'Curious',
});
