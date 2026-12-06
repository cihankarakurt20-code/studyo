// Keyboard sounds: real recordings (Mechvibes packs, MIT) cut into press/release clips.

export const PACKS = {
  topre: 'Derin (Topre)',
  brown: 'Dengeli (MX Brown)',
  blue: 'Tıkırtılı (MX Blue)',
};

let ctx = null;

export function audioCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'playback' });
  }
  return ctx;
}

function decode(c, buf) {
  return new Promise((res, rej) => {
    const p = c.decodeAudioData(buf, res, rej);
    if (p && p.then) p.then(res, rej);
  });
}

const cache = {};

export async function loadPack(name) {
  if (!name || name === 'off') return null;
  if (cache[name]) return cache[name];
  const c = audioCtx();
  const [buf, meta] = await Promise.all([
    fetch(`sounds/${name}.wav`).then(r => r.arrayBuffer()).then(b => decode(c, b)),
    fetch(`sounds/${name}.json`).then(r => r.json()),
  ]);
  cache[name] = { buf, meta };
  return cache[name];
}

function keyName(e, r, last) {
  if (e.k === 'd') return 'backspace';
  if (e.s === ' ') return 'space';
  if (e.s === '\n') return 'enter';
  let k;
  do { k = 'key' + Math.floor(r() * 10); } while (k === last && r() < 0.9);
  return k;
}

function play(c, pack, name, when, gain, rate, dest, list) {
  const m = pack.meta[name];
  if (!m) return;
  const src = c.createBufferSource();
  src.buffer = pack.buf;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g).connect(dest);
  src.start(Math.max(when, c.currentTime), m[0], m[1]);
  list.push(src);
}

// Schedule clicks for events with time >= fromT. `when0` is the audio-clock time that equals t = 0.
export function scheduleKeys(pack, events, { when0, fromT = 0, volume = 0.8, dest, seed = 7 }) {
  const c = audioCtx();
  const list = [];
  if (!pack || volume <= 0) return list;
  let a = seed >>> 0;
  const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  let lastT = -1, last = '';
  for (const e of events) {
    if (e.t < fromT) continue;
    if (e.t - lastT < 0.028) continue;     // too close to sound like separate presses
    const name = keyName(e, r, last);
    last = name;
    lastT = e.t;
    const when = when0 + e.t;
    const v = volume * (0.8 + r() * 0.35);
    const rate = 0.97 + r() * 0.06;
    play(c, pack, name + '.down', when, v, rate, dest, list);
    play(c, pack, name + '.up', when + 0.06 + r() * 0.05, v * 0.55, rate, dest, list);
  }
  return list;
}

// A gentle limiter in front of an output so stacked clicks never clip.
export function masterBus(out) {
  const c = audioCtx();
  const input = c.createGain();
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -8;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  input.connect(comp).connect(out);
  return { input, disconnect() { try { input.disconnect(); comp.disconnect(); } catch (_) {} } };
}

export function stopAll(list) {
  for (const s of list || []) { try { s.stop(); } catch (_) {} }
}

export async function demo(name, volume) {
  const pack = await loadPack(name);
  if (!pack) return;
  const c = audioCtx();
  await c.resume();
  const ev = [];
  let t = 0;
  const txt = 'merhaba dünya\n';
  for (const ch of txt) { t += 0.09 + Math.random() * 0.08; ev.push({ t, k: 'i', s: ch }); }
  ev.push({ t: t + 0.35, k: 'd' });
  scheduleKeys(pack, ev, { when0: c.currentTime + 0.05, volume, dest: c.destination });
}
