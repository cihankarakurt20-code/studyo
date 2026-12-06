// Typing timelines. Both modes produce the same event list:
//   { t: seconds, k: 'i', p: position, s: inserted text }   insert
//   { t: seconds, k: 'd', p: position, n: length }          delete

export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lognorm(r, sigma) {
  // Box-Muller
  const u = Math.max(1e-9, r()), v = r();
  return Math.exp(sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v));
}

export function normalizeText(s) {
  return (s || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[  ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\s+$/, '');
}

// Turkish Q keyboard rows, for believable typos
const ROWS = ['qwertyuıopğü', 'asdfghjklşi', 'zxcvbnmöç'];
const NEIGHBORS = {};
for (const row of ROWS) {
  for (let i = 0; i < row.length; i++) {
    NEIGHBORS[row[i]] = [row[i - 1], row[i + 1]].filter(Boolean);
  }
}

function typoFor(ch, r) {
  const lower = ch.toLocaleLowerCase('tr');
  const n = NEIGHBORS[lower];
  if (!n || !n.length) return null;
  const w = n[Math.floor(r() * n.length)];
  return ch === lower ? w : w.toLocaleUpperCase('tr');
}

function pickTypos(text, count, r) {
  if (!count) return new Map();
  const words = [];
  const re = /\p{L}{5,}/gu;
  let m;
  while ((m = re.exec(text))) {
    if (m.index < 12) continue;
    words.push({ i: m.index, len: m[0].length });
  }
  const chosen = new Map();
  if (!words.length) return chosen;
  // spread picks across the text
  const n = Math.min(count, words.length);
  for (let k = 0; k < n; k++) {
    const lo = Math.floor((k / n) * words.length);
    const hi = Math.max(lo + 1, Math.floor(((k + 1) / n) * words.length));
    const wd = words[lo + Math.floor(r() * (hi - lo))];
    const at = wd.i + 1 + Math.floor(r() * (wd.len - 2));
    const wrong = typoFor(text[at], r);
    if (!wrong) continue;
    const extra = Math.min(Math.floor(r() * 3), wd.i + wd.len - at - 1);
    chosen.set(at, { wrong, extra });
  }
  return chosen;
}

function scaleEvents(raw, start, end) {
  // raw: [{d, ...event}] where d is a relative delay before the event
  const total = raw.reduce((a, e) => a + e.d, 0) || 1;
  const k = Math.max(0.001, end - start) / total;
  let t = start;
  return raw.map(({ d, ...e }) => { t += d * k; e.t = t; return e; });
}

export function buildPasteEvents(text, { seed = 1, typos = 2, start = 0.8, end = 41 } = {}) {
  const r = rng(seed);
  const raw = [];
  const typoAt = pickTypos(text, typos, r);
  let prev = '';
  let pos = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    let d = lognorm(r, 0.45);
    if (ch === ' ') d *= 1.15;
    if (prev === ',' || prev === ';') d += 2.2;
    if ((prev === '.' || prev === '?' || prev === '!' || prev === ':') && (ch === ' ' || ch === '\n')) d += 4.0;
    if (ch === '\n') d = prev === '\n' ? 1.6 : d + 6.5;
    if (prev === '\n' && ch !== '\n') d += 1.5;

    const ty = typoAt.get(i);
    if (ty) {
      raw.push({ d, k: 'i', p: pos, s: ty.wrong });
      let p2 = pos + 1;
      for (let x = 1; x <= ty.extra; x++) {
        raw.push({ d: lognorm(r, 0.3), k: 'i', p: p2, s: text[i + x] });
        p2++;
      }
      let first = true;
      for (let x = 0; x <= ty.extra; x++) {
        p2--;
        raw.push({ d: first ? 3.2 : 0.9, k: 'd', p: p2, n: 1 });
        first = false;
      }
      d = 1.1;
    }
    raw.push({ d, k: 'i', p: pos, s: ch });
    pos++;
    prev = ch;
  }
  return scaleEvents(raw, start, end);
}

// ops recorded in the editor: [{t (s), p, n, s}]
export function buildRecordedEvents(ops, { start = 0.8, end = 41, maxGap = 1.4 } = {}) {
  const atoms = [];
  for (const op of ops) {
    if (op.n > 0) atoms.push({ to: op.t, k: 'd', p: op.p, n: op.n });
    if (op.s) {
      const chars = Array.from(op.s);
      let p = op.p;
      chars.forEach((c, j) => {
        atoms.push({ to: op.t + (chars.length > 1 ? j * 0.035 : 0), k: 'i', p, s: c });
        p += c.length;
      });
    }
  }
  if (!atoms.length) return [];
  const raw = atoms.map((a, i) => {
    const g = i === 0 ? 0 : Math.max(0, a.to - atoms[i - 1].to);
    const { to, ...e } = a;
    return { d: Math.min(g, maxGap) + 0.0001, ...e };
  });
  return scaleEvents(raw, start, end);
}

export function finalText(events) {
  let t = '';
  for (const e of events) {
    if (e.k === 'i') t = t.slice(0, e.p) + e.s + t.slice(e.p);
    else t = t.slice(0, e.p) + t.slice(e.p + e.n);
  }
  return t;
}

export function findHighlight(text, needle) {
  const n = normalizeText(needle).trim();
  if (!n) return null;
  let i = text.indexOf(n);
  if (i < 0) i = text.toLocaleLowerCase('tr').indexOf(n.toLocaleLowerCase('tr'));
  return i < 0 ? null : [i, i + n.length];
}

// Steps through events as time moves forward; rewinds when time goes back.
export class Player {
  constructor(events) {
    this.ev = events;
    this.end = events.length ? events[events.length - 1].t : 0;
    this.reset();
  }
  reset() {
    this.i = 0;
    this.text = '';
    this.caret = 0;
    this.lastT = -1e9;
    this.cur = -1e9;
  }
  at(t) {
    if (t < this.cur) this.reset();
    const ev = this.ev;
    while (this.i < ev.length && ev[this.i].t <= t) {
      const e = ev[this.i];
      if (e.k === 'i') {
        this.text = this.text.slice(0, e.p) + e.s + this.text.slice(e.p);
        this.caret = e.p + e.s.length;
      } else {
        this.text = this.text.slice(0, e.p) + this.text.slice(e.p + e.n);
        this.caret = e.p;
      }
      this.lastT = e.t;
      this.i++;
    }
    this.cur = t;
    return { text: this.text, caret: this.caret, idle: t - this.lastT };
  }
}
