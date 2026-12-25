// What is kept in this browser: the run (between nights), the record, achievements, settings.
const get = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(`boss:${k}`)) ?? d;
  } catch {
    return d;
  }
};
const set = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(`boss:${k}`);
    else localStorage.setItem(`boss:${k}`, JSON.stringify(v));
  } catch {
    /* no storage here: the game still plays */
  }
};
export const store = { get, set };

export const DEEDS = Object.freeze([
  ['three', 'Three in one blow', 'Kill three heroes with one strike.'],
  ['nobody', 'Nobody left alive', 'Kill a party of four or more; nobody gets out.'],
  ['fool3', 'Fooled three with one fake', 'Let go early and see three of them fall for it.'],
  ['door', 'At the very door', 'Kill a hero who runs, a few steps from the door.'],
  ['wise', 'They knew, and it did not help', 'Kill with an attack that hero knew by heart (85%).'],
  ['clean', 'Hardly a scratch', 'End a night of four or more with 90% of your health.'],
  ['trick', 'Old bones, new trick', 'Change an attack they know at least 70%.'],
  ['all', 'Every weapon', 'Own all five attacks.'],
  ['n5', 'Five nights', 'Get through night 5.'],
  ['n10', 'Ten nights', 'Get through night 10.'],
  ['n20', 'Twenty nights', 'Get through night 20.'],
  ['k100', 'A hundred heroes', 'Kill 100 heroes, over all your lives.'],
]);
