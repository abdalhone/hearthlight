// PEOPLE's story module (proto/DESIGN.md §13.4): the chapter's beats, the title card, the
// how-to, the hook and the end card. This is BASE's PLACEHOLDER: a title card and the one-screen
// how-to, so the card API and the pause they hold can be seen. PEOPLE replaces the body of this
// file (and adds files under proto/src/story/**) and keeps the API below.
//
//   install(game) -> story system:
//     update(dt, t)
//     beat                      the current beat id ('title', 'edge', 'path', 'clearing', 'hook',
//                               'reckoning', 'end')
//     go(beat)                  move the chapter on (emits story:beat)
//   Who spawns whom: the story asks FIGHT for foes (game.ai.spawn) and PEOPLE's own module for
//   people, at its beats. Events: story:beat, story:deed, chapter:start, chapter:end.
//   game.options.skipIntro (?skipintro in the address) and game.session > 1 (Play again)
//   skip the title and the how-to.

export const HOWTO = [
  { html: '<b>W A S D</b> walk &nbsp;·&nbsp; <b>mouse</b> aim' },
  {
    html: '<b>Left click</b> light swing (three in rhythm) &nbsp;·&nbsp; <b>Right click</b> heavy swing',
  },
  {
    html: '<b>Space</b> roll &nbsp;·&nbsp; <b>Shift</b> guard (a press just before a hit parries)',
  },
  {
    html: '<b>E</b> talk or pick up &nbsp;·&nbsp; <b>Enter</b> chat &nbsp;·&nbsp; <b>Esc</b> close or pause',
  },
  {
    html: '<b>L</b> the Ledger &nbsp;·&nbsp; <b>I</b> gear &nbsp;·&nbsp; <b>C</b> character',
  },
];

export function install(game) {
  const { bus, hud } = game;
  const api = {
    name: 'story',
    placeholder: true,
    beat: 'title',
    go(beat) {
      const from = api.beat;
      api.beat = beat;
      bus.emit('story:beat', { beat, from });
    },
    update() {},
    dispose() {},
  };
  const begin = () => {
    api.go('edge');
    bus.emit('chapter:start', { chapter: 1 });
  };
  const howto = () =>
    hud.card({
      id: 'howto',
      kicker: 'How to play',
      title: 'Keyboard and mouse',
      lines: HOWTO,
      buttons: [{ label: 'Begin', primary: true }],
      className: 'tw-card-howto',
      onClose: (why) => why !== 'reset' && begin(),
    });
  if (game.options.skipIntro || game.session > 1) begin();
  else {
    hud.card({
      id: 'title',
      kicker: 'Chapter One',
      title: 'Thornwood Edge',
      lines: ['Dusk at the edge of the village. Travellers have stopped coming back from the forest path.', '(The skeleton: the story comes with the PEOPLE module.)'],
      buttons: [{ label: 'Start', primary: true }],
      className: 'tw-card-chapter',
      onClose: (why) => why !== 'reset' && howto(),
    });
  }
  return api;
}
