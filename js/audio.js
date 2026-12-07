// Keyboard sounds: real recordings cut into press/release clips (see sounds/README.md).

export const PACKS = {
  macbook: 'MacBook',
  apple: 'Apple klavye (makas)',
  topre: 'Mekanik: Derin (Topre)',
  brown: 'Mekanik: Dengeli (MX Brown)',
  blue: 'Mekanik: Tıkırtılı (MX Blue)',
};

let ctx = null;

export function audioCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
  }
  return ctx;
}

function decode(c, buf) {
  return new Promise((res, rej) => {
    const p = c.decodeAudioData(buf, res, rej);
    if (p && p.then) p.then(res, rej);
  });
}

// iPhone: Web Audio follows the ring/silent switch unless the page says it plays media.
let silentEl = null;
function silentWavUrl() {
  const n = 4000, sr = 8000;                       // 0.5 s of silence
  const b = new ArrayBuffer(44 + n);
  const v = new DataView(b);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(b, 44).fill(128);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
// Call synchronously inside a tap (play, Dinle, export).
export function unlockAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback';
  } catch (_) {}
  const c = audioCtx();
  try { c.resume(); } catch (_) {}
  if (!navigator.audioSession && !silentEl) {
    // older iOS: a playing (silent) media element moves the page to the media category
    silentEl = new Audio(silentWavUrl());
    silentEl.loop = true;
    silentEl.setAttribute('playsinline', '');
    const p = silentEl.play();
    if (p && p.catch) p.catch(() => {});
  }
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

// Schedule clicks for events with time >= fromT. `when0` is the context time that equals t = 0.
export function scheduleKeys(pack, events, { when0, fromT = 0, volume = 0.8, dest, seed = 7, c = audioCtx() }) {
  const list = [];
  if (!pack || volume <= 0) return list;
  let a = seed >>> 0;
  const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  let lastT = -1, last = '';
  for (const e of events) {
    if (e.t < fromT || e.q) continue;        // q: text already on the page, no key press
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
export function masterBus(out, c = audioCtx()) {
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

// Render the whole keyboard track faster than real time (for the encoder export).
export async function renderKeys(pack, events, { duration, volume = 0.8, sampleRate = 48000 }) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const length = Math.ceil(duration * sampleRate);
  const oc = new OAC(2, length, sampleRate);
  if (pack && volume > 0) {
    const bus = masterBus(oc.destination, oc);
    scheduleKeys(pack, events, { when0: 0, volume, dest: bus.input, c: oc });
  }
  return await new Promise((res, rej) => {
    oc.oncomplete = (ev) => res(ev.renderedBuffer);
    const p = oc.startRendering();
    if (p && p.then) p.then(res, rej);
  });
}

export function stopAll(list) {
  for (const s of list || []) { try { s.stop(); } catch (_) {} }
}

export async function demo(name, volume) {
  unlockAudio();
  const pack = await loadPack(name);
  if (!pack) return;
  const c = audioCtx();
  await c.resume();
  const ev = [];
  let t = 0;
  for (const ch of 'merhaba dünya\n') { t += 0.09 + Math.random() * 0.08; ev.push({ t, k: 'i', s: ch }); }
  ev.push({ t: t + 0.35, k: 'd' });
  const bus = masterBus(c.destination);
  scheduleKeys(pack, ev, { when0: c.currentTime + 0.05, volume, dest: bus.input });
}
