// Just enough DOM for dom.js, the toasts, the Notices panel and the board (round 16: the
// screens tests and the merge's seam tests share it).
export function installFakeDom() {
  const saved = { document: globalThis.document, Node: globalThis.Node, requestAnimationFrame: globalThis.requestAnimationFrame };
  class FakeNode {}
  class El extends FakeNode {
    constructor(tag) {
      super();
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attrs = {};
      const style = {};
      style.setProperty = (k, v) => (style[k] = v);
      style.removeProperty = (k) => delete style[k];
      this.style = style;
      this.dataset = {};
      this.listeners = {};
      this.hidden = false;
      this._text = '';
      const set = new Set();
      this._cls = set;
      this.classList = { add: (...c) => c.forEach((x) => set.add(x)), remove: (...c) => c.forEach((x) => set.delete(x)), toggle: (c, on) => ((on ?? !set.has(c)) ? set.add(c) : set.delete(c)), contains: (c) => set.has(c) };
      this.offsetWidth = 100;
      this.offsetHeight = 20;
    }
    set className(v) {
      this._cls.clear();
      for (const c of String(v).split(/\s+/).filter(Boolean)) this._cls.add(c);
    }
    get className() {
      return [...this._cls].join(' ');
    }
    set textContent(v) {
      this.children = [];
      this._text = String(v);
    }
    get textContent() {
      return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
    }
    append(...cs) {
      for (const c of cs) {
        if (c && typeof c === 'object') c.parent = this;
        this.children.push(c);
      }
    }
    appendChild(c) {
      this.append(c);
      return c;
    }
    prepend(...cs) {
      this.children.unshift(...cs);
    }
    remove() {
      this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    }
    removeChild(c) {
      this.children.splice(this.children.indexOf(c), 1);
    }
    get firstChild() {
      return this.children[0] || null;
    }
    get childNodes() {
      return this.children;
    }
    setAttribute(k, v) {
      this.attrs[k] = v;
    }
    getAttribute(k) {
      return this.attrs[k] ?? null;
    }
    removeAttribute(k) {
      delete this.attrs[k];
    }
    addEventListener(k, fn) {
      (this.listeners[k] = this.listeners[k] || []).push(fn);
    }
    click() {
      for (const fn of this.listeners.click || []) fn({ target: this });
    }
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 };
    }
    all() {
      const out = [];
      const walk = (e) => {
        for (const c of e.children) {
          if (c && typeof c === 'object') {
            out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    }
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      return this.all().find((e) => (cls ? e.classList.contains(cls) : e.tagName === sel.toUpperCase())) || null;
    }
    querySelectorAll(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      return this.all().filter((e) => (cls ? e.classList.contains(cls) : e.tagName === sel.toUpperCase()));
    }
  }
  globalThis.Node = FakeNode;
  globalThis.document = { createElement: (t) => new El(t), getElementById: () => null, head: new El('head'), addEventListener() {}, createTreeWalker: () => ({ nextNode: () => null }), createRange: () => ({}) };
  globalThis.requestAnimationFrame = () => 0;
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  };
}

export const buttonsIn = (el, re) => el.all().filter((e) => e.tagName === 'BUTTON' && re.test(e.textContent));

export function fakeUi({ fallen = false, state = 'playing', w = 1280, hgt = 720, t = 1000 } = {}) {
  const g = { state, clock: { t }, player: { id: 'player', downed: fallen }, survival: { isFallen: () => fallen } };
  const ui = {
    game: g,
    inited: true,
    stack: [],
    opened: [],
    root: { clientWidth: w, clientHeight: hgt, getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: hgt }) },
    openModal(p) {
      this.stack.push(p);
      this.opened.push(p.id);
    },
    closeModal(p) {
      const i = this.stack.indexOf(p);
      if (i >= 0) this.stack.splice(i, 1);
    },
    top() {
      return this.stack[this.stack.length - 1] || null;
    },
  };
  g.ui = ui;
  return ui;
}
