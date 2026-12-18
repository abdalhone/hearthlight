// How big a person is drawn, by their life stage (fix round 3; DESIGN §56.2; the author:
// "children do not look like children"). Pure rules and a small cache on the entity.
//
// The character sprites are painted in a 32x32 frame whose builds differ only a little in
// height (a grown body 23 px from crown to sole, Pip's 'child' build 17, the step-9 'tiny' build
// 18: a baby drawn nearly as tall as its mother). Here each person gets a scale so the drawn
// height follows their age, whatever the build:
//
//   baby   0–1    a swaddled bundle, in arms or in a cradle (drawn by drawBaby, never a sprite)
//   small  2–4    about half a grown height (0.40–0.46)
//   child  5–12   0.48 at five to 0.64 at twelve, slighter (the 'child' build); a little
//                 smaller than life so a child reads as one at the god's distance
//   youth  13–15  0.78 to 0.90, near grown
//   grown  16+    1
//
//   heightFor(age)            the drawn height as a share of a grown body's
//   scaleFor(age, build)      the sprite scale that gives it (the build's own height counted)
//   paceFor(age)              a walking pace by size (a small child toddles)
//   bodyOf(game, e)           { scale, stage, pace, head } for today (cached per day on e)
//   headHeight(e)             px from the feet to just over the head (bubbles, labels, rings)
//   midHeight(e)              px from the feet to the middle of the body (hover, clicks)
//   drawBaby(ctx, x, y, e, opts)  the bundle: feet point (x, y) is the bottom of the blanket

import { ageOf } from '../core/people.js';

export const GROWN_HEIGHT = 23; // px, crown to sole, of the 'normal' build
// Each build's height in its 32x32 frame (characters_humanoid.js geometry: footY - headTop).
export const BUILD_HEIGHT = Object.freeze({ normal: 23, slim: 23, stout: 23, big: 25, child: 17, lanky: 26, tall: 25, broad: 23, small: 20, tiny: 18, teen: 21 });

export function stageOfAge(age) {
  if (!Number.isFinite(age)) return 'grown';
  if (age < 2) return 'baby';
  if (age < 5) return 'small';
  if (age < 13) return 'child';
  if (age < 16) return 'youth';
  return 'grown';
}

export function heightFor(age) {
  if (!Number.isFinite(age) || age >= 16) return 1;
  if (age < 2) return 0.3 + age * 0.04; // 0.30, 0.34
  if (age < 5) return 0.4 + (age - 2) * 0.03; // 0.40, 0.43, 0.46: about half
  if (age < 13) return 0.48 + ((age - 5) / 7) * 0.16; // 0.48 .. 0.64
  return 0.78 + (age - 13) * 0.06; // 0.78, 0.84, 0.90
}

export function scaleFor(age, build = 'normal') {
  const h = BUILD_HEIGHT[build] || GROWN_HEIGHT;
  return Math.min(1, (heightFor(age) * GROWN_HEIGHT) / h);
}

export function paceFor(age) {
  if (!Number.isFinite(age) || age >= 13) return 1;
  if (age < 2) return 0; // a baby does not walk: carried, or laid in the cradle
  if (age < 5) return 0.7;
  return 0.82 + ((age - 5) / 8) * 0.18;
}

// A person's body today. Only people (a profile, not a creature) are sized; the player and
// anyone of unknown age are grown.
export function bodyOf(game, e) {
  if (!e?.profile || e.species || e.type !== 'actor') return null;
  const day = game?.clock?.day ?? 0;
  const c = e._body;
  if (c && c.day === day && c.key === e.spriteKey) return c;
  let age = null;
  try {
    age = ageOf(game, e);
  } catch {
    age = null;
  }
  if (!Number.isFinite(age)) age = Number.isFinite(e.profile.age) ? e.profile.age : null;
  const build = e.profile.appearance?.build || 'normal';
  const stage = stageOfAge(age);
  const scale = stage === 'grown' ? 1 : scaleFor(age, build);
  const height = heightFor(age);
  const out = { day, key: e.spriteKey, age, stage, scale, height, pace: paceFor(age), head: Math.max(9, Math.round(4 + 22 * height)), mid: Math.max(3, Math.round(9 * height)) };
  e._body = out;
  e.bodyScale = scale;
  e.bodyStage = stage;
  e.sizePace = out.pace;
  return out;
}

export function headHeight(e) {
  const s = e?._body;
  return s && s.stage !== 'grown' ? s.head : 26;
}

export function midHeight(e) {
  const s = e?._body;
  return s && s.stage !== 'grown' ? s.mid : 9;
}

// A baby: a swaddled bundle (a cream swaddle with a band of the family's cloth, a round face, a tuft
// of hair), lying (asleep, in a cradle or a bed) or upright in someone's arms. 10 px long lying, 8 tall.
const SKIN = { fair: '#f3d6c2', light: '#e8bf9e', tan: '#c99468', brown: '#9a6a44', deep: '#6b4429' };
const HAIR = { brown: '#5a3a22', black: '#231a18', blonde: '#d8b45a', auburn: '#8a3a1e', ginger: '#c0622a', grey: '#9a9aa0', white: '#e8e8ec' };
const CLOTH = { green: '#6f9a5a', blue: '#6a86b8', brown: '#8a6a4a', red: '#b85a50', cream: '#e8dcbc' };

export function drawBaby(ctx, x, y, e, opts = {}) {
  const a = e?.profile?.appearance || {};
  const skin = SKIN[a.skin] || SKIN.light;
  const hair = HAIR[a.hair] || HAIR.brown;
  const cloth = CLOTH[a.top] || '#e8dcbc';
  const px = (dx, dy, w, h, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(x + dx), Math.round(y + dy), w, h);
  };
  const prev = ctx.globalAlpha;
  if (opts.alpha != null) ctx.globalAlpha = prev * opts.alpha;
  const swaddle = '#f1e8d4'; // a cream swaddle reads against any clothes, any floor
  const shade = '#cdbf9f';
  if (opts.lying) {
    // Lying along the cradle: head at the top, the swaddle below, the family's colour as a band.
    px(-3, -10, 7, 10, '#2a2030'); // outline
    px(-2, -9, 5, 9, swaddle);
    px(2, -9, 1, 9, shade);
    px(-2, -4, 5, 1, cloth); // the band
    px(-1, -9, 3, 3, skin); // the face
    px(-1, -10, 3, 1, hair);
    px(-1, -8, 1, 1, '#2a2030'); // closed eyes
    px(1, -8, 1, 1, '#2a2030');
  } else {
    // Upright in arms: a bundle with a face peeping out.
    px(-3, -8, 7, 8, '#2a2030');
    px(-2, -7, 5, 7, swaddle);
    px(2, -7, 1, 7, shade);
    px(-2, -3, 5, 1, cloth);
    px(-1, -7, 3, 3, skin);
    px(-1, -8, 3, 1, hair);
    px(-1, -6, 1, 1, '#2a2030');
    px(1, -6, 1, 1, '#2a2030');
  }
  ctx.globalAlpha = prev;
}
