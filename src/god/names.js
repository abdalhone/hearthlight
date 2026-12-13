// A person's name as the god speaks it: their own name, not their title ("Aveline", not
// "Sister"; "Rowan", not "Captain").
const TITLES = new Set(['captain', 'sister', 'brother', 'reeve', 'old', 'mother', 'father']);

export function shortName(e) {
  const words = String(e?.name || e?.id || 'someone').split(' ');
  return (TITLES.has(words[0].toLowerCase()) && words[1] ? words[1] : words[0]).replace(/"/g, '');
}
