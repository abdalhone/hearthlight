// What makes every night odd: weird powers of the heroes, of the night, and of you. They change by chance.
// (names and words only; sim.js gives them their rules, view.js their looks)
import { createRng } from './rng.js';

// size, hp, speed, push (how far they fly when hit), gold: how many times the normal
export const QUIRKS = {
  giant: { name: 'Giant', text: 'very big and slow, but worth double gold', color: '#d9b08a', size: 1.55, hp: 1.7, speed: 0.8, push: 0.45, gold: 2 },
  tiny: { name: 'Tiny', text: 'very small, quick and weak', color: '#ffffff', size: 0.52, hp: 0.6, speed: 1.35, push: 1.8 },
  bouncy: { name: 'Bouncy', text: 'bounces like a ball when you hit', color: '#ff8fd0', push: 2 },
  ghost: { name: 'Ghost', text: 'fades now and then, and nothing can hit it while it does', color: '#a9d8ff', hp: 0.8 },
  bomb: { name: 'Bomb', text: 'blows up when it dies: kill it among its friends', color: '#ff6a4a' },
  split: { name: 'Double', text: 'dies, and two tiny ones jump out', color: '#9dff8a' },
  head: { name: 'Big Head', text: 'a slam on that head hurts far more', color: '#ffe0b0', head: 2.3 },
  dizzy: { name: 'Dizzy', text: 'walks in curves and often hits a friend', color: '#c9a0ff' },
  blink: { name: 'Blink', text: 'pops up behind you', color: '#6ff0ff', hp: 0.85 },
  golden: { name: 'Golden', text: 'worth four times the gold, and runs away at the first scratch', color: '#ffcf3a', speed: 1.1, gold: 4 },
  puffer: { name: 'Puffer', text: 'swells with every hit, then flies off like a balloon', color: '#ffb46a', hp: 1.25 },
  chicken: { name: 'Chicken', text: 'runs from you whenever you lift your sword', color: '#fff39a', speed: 1.15 },
};
export const QUIRK_IDS = Object.keys(QUIRKS);

// what the whole night is like. all: every hero has this one
export const TWISTS = {
  quiet: { name: 'Quiet night', text: 'nothing odd in the air' },
  moon: { name: 'Light as feathers', text: 'whoever you hit flies high and far' },
  ice: { name: 'Ice floor', text: 'whoever you hit slides across the hall' },
  heads: { name: 'Night of big heads', text: 'slam them', all: 'head' },
  rush: { name: 'Too much coffee', text: 'they run faster, and so do you' },
  bombs: { name: 'Night of bombs', text: 'everyone blows up when they die', all: 'bomb' },
  storm: { name: 'Wild magic', text: 'somebody changes every few seconds' },
  rain: { name: 'Gold rain', text: 'half as much gold again for everyone you kill' },
  small: { name: 'Night of the small', text: 'everyone is tiny', all: 'tiny' },
  giants: { name: 'Night of giants', text: 'only half of them come, but look at them', all: 'giant' },
  beer: { name: 'Free beer', text: 'everyone is dizzy', all: 'dizzy' },
  ears: { name: 'They did not listen', text: 'they know only half of what they were told' },
};
const TWIST_IDS = Object.keys(TWISTS);

// your own, another one every half minute
export const POWERS = {
  big: { name: 'Giant king', text: 'you reach further, but walk slower' },
  small: { name: 'Pocket king', text: 'you run, and your attacks are ready sooner' },
  bowl: { name: 'Bowling', text: 'whoever you throw knocks the others over' },
  thunder: { name: 'Thunder', text: 'every kill throws lightning at the next one' },
  echo: { name: 'Echo', text: 'every blow lands again a moment later' },
  magnet: { name: 'Magnet', text: 'lifting your sword pulls them to you' },
  frost: { name: 'Cold feet', text: 'whoever stands near you is slow' },
  hungry: { name: 'Hungry', text: 'every kill heals you three times as much' },
  belly: { name: 'Rubber belly', text: 'whoever hits you up close bounces off' },
  midas: { name: 'Golden sword', text: 'every kill is worth half as much gold again' },
};
export const POWER_IDS = Object.keys(POWERS);

// The twist of a night is fixed by the run, so the build screen can tell it before. No twist comes twice
// until all have come; the first night is always a quiet one.
export function twistOf(run, night = run.night) {
  if (night < 2) return 'quiet';
  const n = night - 2;
  const rng = createRng((run.seed + Math.floor(n / TWIST_IDS.length) * 977) ^ 0x3c6e);
  const bag = [...TWIST_IDS];
  for (let i = bag.length - 1; i > 0; i--) {
    const k = rng.int(i + 1);
    [bag[i], bag[k]] = [bag[k], bag[i]];
  }
  return bag[n % bag.length];
}
