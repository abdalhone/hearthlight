// Small things over the canvas for the 3D camera (proto/DESIGN.md §5a.4): the lock-on marker over
// the locked foe, and a quiet hint to click the game to look around while the mouse is free.
// DOM only; it reads the rig and the input.
//
//   const v = createAimView(game, mount); v.render(realDt); v.dispose()

export function createAimView(game, mount) {
  if (typeof document === 'undefined' || !mount) return { render() {}, dispose() {} };
  const marker = document.createElement('div');
  marker.className = 'tw-lock';
  marker.hidden = true;
  marker.innerHTML = '<span></span>';
  const hint = document.createElement('div');
  hint.className = 'tw-look-hint';
  hint.textContent = 'Click the game to look around with the mouse';
  hint.hidden = true;
  hint.dataset.popClear = ''; // a person's words keep clear of it (ui/hud.js)
  mount.append(marker, hint);
  let shown = 0;
  return {
    render(realDt = 1 / 60) {
      const { rig, input, renderer } = game;
      const lock = rig.locked;
      const view = game.view?.of(lock);
      if (lock && view) {
        const top = view.topOf();
        const s = rig.toScreen({ x: top.x, y: top.y - 0.05, z: top.z }, renderer.width || mount.clientWidth, renderer.height || mount.clientHeight);
        marker.hidden = !s.visible;
        marker.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      } else marker.hidden = true;
      // the hint: the mouse can look but is free, the game runs, no card is up
      const look = input.look;
      const want = look?.wanted && look.supported && !look.locked && look.failed < 2 && !game.loop.paused && !(game.hud.panels?.().length > 0) && !game.rig.cutting;
      shown = want ? shown + realDt : 0;
      hint.hidden = !(shown > 1.2);
    },
    dispose() {
      marker.remove();
      hint.remove();
    },
  };
}
