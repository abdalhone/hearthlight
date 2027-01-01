// Fingers. Left side of the screen: a stick where your thumb lands. Anywhere else: turn the view.
// The attack cards are the buttons: tap to strike, hold and let go early to fake, exactly like the keys.
const R = 52; // how far the stick goes
export function createTouch({ canvas, playing, hold, letGo, turn, tap }) {
  const stick = document.querySelector('#stick');
  const knob = stick.firstElementChild;
  const t = { on: false, x: 0, y: 0, drop };
  let walk = null; // { id, x, y }
  const looks = new Map(); // finger -> where it was
  function enable() {
    if (t.on) return;
    t.on = true;
    document.body.classList.add('touch');
  }
  const coarse = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  if (coarse) enable();
  addEventListener('pointerdown', (e) => e.pointerType === 'touch' && enable(), true);

  function drop() {
    walk = null;
    looks.clear();
    t.x = t.y = 0;
    stick.hidden = true;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || !playing()) return;
    if (!walk && e.clientX < innerWidth * 0.45) {
      walk = { id: e.pointerId, x: e.clientX, y: e.clientY };
      stick.hidden = false;
      stick.style.left = `${e.clientX}px`;
      stick.style.top = `${e.clientY}px`;
      knob.style.transform = '';
    } else looks.set(e.pointerId, [e.clientX, e.clientY]);
  });
  // a finger on an attack button may slide: it turns the view too
  document.querySelector('#arms').addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.arm');
    if (!b || !playing()) return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    looks.set(e.pointerId, [e.clientX, e.clientY, b.dataset.id, e.timeStamp]);
    hold[b.dataset.id] = 1;
  });
  for (const b of document.querySelectorAll('#pads button'))
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (playing()) tap(b.dataset.tap);
    });
  addEventListener('pointermove', (e) => {
    if (walk?.id === e.pointerId) {
      let dx = e.clientX - walk.x;
      let dy = e.clientY - walk.y;
      const d = Math.hypot(dx, dy);
      const k = Math.min(1, d / R);
      if (d > 0) {
        dx *= k / d;
        dy *= k / d;
      }
      t.x = k < 0.18 ? 0 : dx;
      t.y = k < 0.18 ? 0 : -dy;
      knob.style.transform = `translate(${dx * R}px,${dy * R}px)`;
      return;
    }
    const l = looks.get(e.pointerId);
    if (!l) return;
    turn(e.clientX - l[0], e.clientY - l[1]);
    l[0] = e.clientX;
    l[1] = e.clientY;
  });
  const end = (e) => {
    if (walk?.id === e.pointerId) {
      walk = null;
      t.x = t.y = 0;
      stick.hidden = true;
    }
    const l = looks.get(e.pointerId);
    // (by the finger's own clock: on a slow telephone a short tap must not turn into a fake)
    if (l?.[2]) letGo(l[2], e.type === 'pointerup' && e.timeStamp - l[3] < 220);
    looks.delete(e.pointerId);
  };
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
  // no zooming or text menus under the fingers
  for (const n of ['gesturestart', 'dblclick', 'selectstart']) document.addEventListener(n, (e) => e.preventDefault());
  return t;
}
