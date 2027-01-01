const get = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(`devour:${k}`)) ?? d;
  } catch {
    return d;
  }
};
const set = (k, v) => {
  try {
    if (v == null) localStorage.removeItem(`devour:${k}`);
    else localStorage.setItem(`devour:${k}`, JSON.stringify(v));
  } catch {
    /* no storage here: the game still plays */
  }
};
export const store = { get, set };
