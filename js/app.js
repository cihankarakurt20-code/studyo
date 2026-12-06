import { W, TOP } from './layout.js';
import { Renderer } from './render.js';
import { normalizeText, buildPasteEvents, buildRecordedEvents, finalText, findHighlight, Player } from './timeline.js';
import { audioCtx, loadPack, scheduleKeys, stopAll, demo, masterBus } from './audio.js';
import { TypingRecorder } from './recorder.js';

const $ = (id) => document.getElementById(id);
const STORE = 'cihanlog.studio.v1';
const START = 0.8;

const DEFAULTS = {
  day: 1, account: 'cihan.log', docTitle: '', otherTabs: '', tabColor: '#c2e5ef',
  font: 'Tinos', fontSize: 'm', sound: 'topre', keyVol: 0.7, vVol: 0.6,
  total: 45, tail: 4, typos: 2, seed: 7, mode: 'paste', hl: '', autoDay: true,
  pasteText: '', rec: null,
};

const SAMPLE = `Bugün fark ettim ki

Otobüste yanımda oturan çocuk camdaki buğuya bir ev çizdi. Bacası, kapısı, iki penceresi vardı. Sonra durağa gelmeden silip yenisini çizdi. Hiç acelesi yoktu.

Ben aynı yolculukta üç mesaja cevap yazdım, ikisini sildim. Ne çizdiğimi hatırlamıyorum.

Belki de mesele bitirmek değil, çizmeye devam etmek.`;

let S = loadState();
function loadState() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; }
  catch (_) { return { ...DEFAULTS }; }
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (_) {} }

const cv = $('cv');
const R = new Renderer(cv);
const V = { el: $('srcVideo'), url: null, ready: false, duration: 0, start: 0, zoom: 1, panX: 0, panY: 0 };
let TL = null;
let scrubT = 0;
let playing = null;
let exporting = null;
let videoNode = null, videoGain = null;

// ---------- helpers ----------
const fmt = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function tabs() {
  const active = S.docTitle.trim() || `Gün ${S.day} · ${S.account}`;
  let others;
  if (S.otherTabs.trim()) others = S.otherTabs.split('\n').map(s => s.trim()).filter(Boolean);
  else others = [S.day - 1, S.day - 2].filter(d => d > 0).map(d => `Gün ${d} · ${S.account}`);
  return { color: S.tabColor, active, others };
}

function frameOpts(t) {
  const hl = TL && TL.range ? { range: TL.range, progress: (t - (TL.end + 0.35)) / 0.6 } : null;
  return {
    font: S.font, size: S.fontSize, tabs: tabs(), highlight: hl,
    video: V.ready ? V.el : null, zoom: V.zoom, panX: V.panX, panY: V.panY,
  };
}

function renderAt(t) {
  const st = TL ? TL.player.at(t) : { text: '', caret: 0, idle: t };
  R.draw(t, st, frameOpts(t));
}

// ---------- timeline ----------
function rebuild() {
  const total = clamp(+S.total || 45, 10, 180);
  const tail = clamp(+S.tail || 4, 1, 15);
  const end = Math.max(START + 1, total - tail);
  let events = [];
  let chars = 0;
  if (S.mode === 'paste') {
    const txt = normalizeText(S.pasteText);
    chars = txt.length;
    if (txt) events = buildPasteEvents(txt, { seed: S.seed, typos: +S.typos, start: START, end });
  } else if (S.rec && S.rec.ops && S.rec.ops.length) {
    events = buildRecordedEvents(S.rec.ops, { start: START, end });
  }
  const fin = finalText(events);
  if (S.mode === 'record') chars = fin.length;
  const range = findHighlight(fin, S.hl);
  TL = { events, fin, range, total, end, player: new Player(events) };

  $('hlWarn').hidden = !(S.hl.trim() && !range);
  $('scrub').max = total;
  if (scrubT > total) scrubT = total;
  $('scrub').value = scrubT;

  const cps = chars / Math.max(0.1, end - START);
  let info = `Yazı ${fmt(START)} ile ${fmt(end)}. saniye arasında akar, sonra ${fmt(tail)} sn imleç yanıp söner.`;
  if (chars) info += ` Saniyede yaklaşık ${Math.round(cps)} harf.`;
  if (S.mode === 'record' && S.rec && S.rec.seconds) info += ` Kaydınız yaklaşık ${fmt(S.rec.seconds / (end - START))} kat hızlanacak.`;
  if (cps > 38) info += ' Bu çok hızlı olabilir: süreyi uzatın ya da metni kısaltın.';
  $('speedInfo').textContent = info;
  $('speedInfo').classList.toggle('warn', cps > 38);
  checkVideoLength();
  R.lastT = null;
  renderStatic();
}

let rebuildTimer = null;
function rebuildSoon() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 160); }

// ---------- static preview (scrubbing) ----------
let seekBusy = false, seekWant = null;
function seekVideo(t) {
  return new Promise((res) => {
    if (!V.ready) return res();
    const target = clamp(t, 0, Math.max(0, V.duration - 0.05));
    if (Math.abs(V.el.currentTime - target) < 0.02) return res();
    let done = false;
    const fin = () => { if (done) return; done = true; V.el.removeEventListener('seeked', fin); res(); };
    V.el.addEventListener('seeked', fin);
    setTimeout(fin, 1500);
    V.el.currentTime = target;
  });
}
async function syncVideoFrame() {
  if (!V.ready || playing || exporting) return;
  seekWant = V.start + scrubT;
  if (seekBusy) return;
  seekBusy = true;
  while (seekWant !== null) {
    const t = seekWant; seekWant = null;
    await seekVideo(t);
    if (!playing && !exporting) renderAt(scrubT);
  }
  seekBusy = false;
}
function renderStatic() {
  if (playing || exporting) return;
  renderAt(scrubT);
  updateTime(scrubT);
  syncVideoFrame();
}
function updateTime(t) {
  $('timeLbl').textContent = `${fmt(Math.min(t, TL ? TL.total : 45))} / ${TL ? TL.total : 45} sn`;
}

// ---------- audio graph for the video's own sound ----------
function ensureVideoGraph() {
  const c = audioCtx();
  if (!videoNode && V.el.src) {
    videoNode = c.createMediaElementSource(V.el);
    videoGain = c.createGain();
    videoNode.connect(videoGain);
  }
}
function routeVideo(dest) {
  if (!videoGain) return;
  try { videoGain.disconnect(); } catch (_) {}
  videoGain.gain.value = +S.vVol;
  if (dest) videoGain.connect(dest);
}
function primeMedia() {
  // called synchronously inside a tap so iOS allows sound later
  const c = audioCtx();
  c.resume();
  if (V.ready) {
    const p = V.el.play();
    if (p && p.then) p.then(() => { if (!playing && !exporting) V.el.pause(); }).catch(() => {});
  }
}

// ---------- preview playback ----------
async function startPreview() {
  if (playing || exporting) return;
  primeMedia();
  const c = audioCtx();
  await c.resume();
  ensureVideoGraph();
  const master = masterBus(c.destination);
  routeVideo(master.input);
  const pack = await loadPack(S.sound).catch(() => null);
  const from = scrubT >= TL.total - 0.05 ? 0 : scrubT;
  if (V.ready) { await seekVideo(V.start + from); }
  const when0 = c.currentTime + 0.06 - from;
  const srcs = scheduleKeys(pack, TL.events, { when0, fromT: from, volume: +S.keyVol, dest: master.input });
  if (V.ready) V.el.play().catch(() => {});
  playing = { when0, srcs, master };
  $('playBtn').textContent = '❚❚';
  R.lastT = null;
  const loop = () => {
    if (!playing) return;
    const t = c.currentTime - when0;
    if (t >= TL.total) { stopPreview(true); return; }
    renderAt(Math.max(0, t));
    $('scrub').value = t;
    updateTime(t);
    requestAnimationFrame(loop);
  };
  loop();
}
function stopPreview(ended) {
  if (!playing) return;
  stopAll(playing.srcs);
  routeVideo(null);
  playing.master.disconnect();
  const t = audioCtx().currentTime - playing.when0;
  playing = null;
  V.el.pause();
  $('playBtn').textContent = '▶';
  scrubT = ended ? 0 : clamp(t, 0, TL.total);
  $('scrub').value = scrubT;
  renderStatic();
}

// keep the screen on while recording (iPhone auto-lock can be 30 s)
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (_) {}
}

// ---------- export ----------
function pickMime() {
  const list = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  if (!window.MediaRecorder) return null;
  return list.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } }) || '';
}

async function exportVideo() {
  if (exporting) return;
  if (!TL || !TL.events.length) { alert('Önce yazıyı ekleyin.'); return; }
  if (!window.MediaRecorder || !cv.captureStream) { alert('Bu tarayıcı video kaydını desteklemiyor. Safari ya da Chrome\'un güncel sürümünü kullanın.'); return; }
  primeMedia();
  keepAwake(true);
  stopPreview();
  const c = audioCtx();
  await c.resume();
  ensureVideoGraph();
  const pack = await loadPack(S.sound).catch(() => null);

  const dest = c.createMediaStreamDestination();
  const master = masterBus(dest);
  const bus = master.input;
  const mon = c.createGain();       // silent path keeps the graph running everywhere
  mon.gain.value = 0;
  bus.connect(mon).connect(c.destination);
  routeVideo(bus);

  const mime = pickMime();
  const vStream = cv.captureStream(30);
  const stream = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const opts = { videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 192_000 };
  if (mime) opts.mimeType = mime;
  let rec;
  try { rec = new MediaRecorder(stream, opts); }
  catch (_) { rec = new MediaRecorder(stream); }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => { rec.onstop = res; });

  setBusy(true);
  $('result').hidden = true;
  if (V.ready) await seekVideo(V.start);
  R.lastT = null;
  TL.player.reset();
  renderAt(0);

  rec.start(1000);
  const when0 = c.currentTime + 0.12;
  const srcs = scheduleKeys(pack, TL.events, { when0, volume: +S.keyVol, dest: bus });
  exporting = { cancel: false, srcs };
  if (V.ready) setTimeout(() => V.el.play().catch(() => {}), 110);

  await new Promise((res) => {
    const frame = () => {
      const t = c.currentTime - when0;
      if (exporting.cancel || t >= TL.total) return res();
      renderAt(Math.max(0, t));
      $('progBar').style.width = `${clamp(t / TL.total, 0, 1) * 100}%`;
      $('progLbl').textContent = `Kaydediliyor… ${fmt(Math.max(0, t))} / ${TL.total} sn`;
      requestAnimationFrame(frame);
    };
    frame();
  });
  renderAt(TL.total);
  await sleep(120);
  rec.stop();
  await stopped;
  V.el.pause();
  stopAll(srcs);
  vStream.getTracks().forEach(t => t.stop());
  routeVideo(null);
  master.disconnect();
  try { mon.disconnect(); } catch (_) {}
  const cancelled = exporting.cancel;
  exporting = null;
  keepAwake(false);
  setBusy(false);
  scrubT = 0;
  renderStatic();
  if (cancelled) return;

  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  const blob = new Blob(chunks, { type });
  showResult(blob, type, ext);
  if (S.autoDay) {
    S.day = (+S.day || 1) + 1;
    save();
    syncInputs();
    rebuild();
  }
}

let resultUrl = null;
function showResult(blob, type, ext) {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = URL.createObjectURL(blob);
  const name = `${(S.account || 'video').replace(/[^\w.-]+/g, '')}-gun-${S.day}.${ext}`;
  const file = new File([blob], name, { type });
  $('resultVideo').src = resultUrl;
  $('dlLink').href = resultUrl;
  $('dlLink').download = name;
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  $('shareBtn').hidden = !canShare;
  $('shareBtn').onclick = () => navigator.share({ files: [file] }).catch(() => {});
  $('fmtNote').hidden = ext === 'mp4';
  $('fmtNote').textContent = 'Bu tarayıcı MP4 kaydedemedi, video WebM olarak oluştu. Instagram için Safari\'de oluşturmanız daha güvenli.';
  $('result').hidden = false;
  $('result').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function setBusy(b) {
  $('progress').hidden = !b;
  $('exportBtn').disabled = b;
  $('playBtn').disabled = b;
  $('scrub').disabled = b;
  $('progBar').style.width = '0%';
  $('progLbl').textContent = 'Hazırlanıyor…';
}

// ---------- video input ----------
function checkVideoLength() {
  const w = $('videoWarn');
  if (!V.ready || !TL) { w.hidden = true; return; }
  const left = V.duration - V.start;
  if (left < TL.total - 0.1) {
    w.hidden = false;
    w.textContent = `Seçilen yerden sonra video ${fmt(left)} sn sürüyor; ${TL.total} sn'lik videonun son kısmında görüntü son karede durur.`;
  } else w.hidden = true;
}

$('videoFile').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  if (V.url) URL.revokeObjectURL(V.url);
  V.url = URL.createObjectURL(f);
  V.ready = false;
  V.start = 0; V.zoom = 1; V.panX = 0; V.panY = 0;
  $('vZoom').value = 1;
  V.el.src = V.url;
  V.el.load();
});
V.el.addEventListener('loadedmetadata', () => {
  V.duration = V.el.duration || 0;
  $('vStart').max = Math.max(0, V.duration - 1).toFixed(1);
  $('vStart').value = 0;
  $('vStartOut').textContent = '0,0 sn';
  $('videoInfo').textContent = `Video ${fmt(V.duration)} sn. Kadrajı kaydırmak için önizlemenin üst kısmını sürükleyin.`;
});
V.el.addEventListener('loadeddata', () => {
  V.ready = true;
  $('videoHint').hidden = true;
  checkVideoLength();
  renderStatic();
});
V.el.addEventListener('error', () => {
  $('videoWarn').hidden = false;
  $('videoWarn').textContent = 'Bu video açılamadı. Telefonla çekilmiş bir MP4/MOV deneyin.';
});
$('vStart').addEventListener('input', (e) => {
  V.start = +e.target.value;
  $('vStartOut').textContent = `${fmt(V.start)} sn`;
  checkVideoLength();
  renderStatic();
});
$('vZoom').addEventListener('input', (e) => { V.zoom = +e.target.value; renderStatic(); });

// drag the top area to move the frame
let drag = null;
cv.addEventListener('pointerdown', (e) => {
  const r = cv.getBoundingClientRect();
  const y = (e.clientY - r.top) / r.height * 1920;
  if (y > TOP || !V.ready) return;
  drag = { x: e.clientX, y: e.clientY, scale: W / r.width };
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => {
  if (!drag || !R.videoRect) return;
  const dx = (e.clientX - drag.x) * drag.scale;
  const dy = (e.clientY - drag.y) * drag.scale;
  drag.x = e.clientX; drag.y = e.clientY;
  const { dw, dh } = R.videoRect;
  if (dw > W) V.panX = clamp(V.panX + (2 * dx) / (dw - W), -1, 1);
  if (dh > TOP) V.panY = clamp(V.panY + (2 * dy) / (dh - TOP), -1, 1);
  if (!playing && !exporting) renderAt(scrubT);
});
const endDrag = () => { drag = null; };
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);
cv.addEventListener('wheel', (e) => {
  if (!V.ready) return;
  const r = cv.getBoundingClientRect();
  if ((e.clientY - r.top) / r.height * 1920 > TOP) return;
  e.preventDefault();
  V.zoom = clamp(V.zoom * (e.deltaY > 0 ? 0.96 : 1.04), 1, 3);
  $('vZoom').value = V.zoom;
  renderStatic();
}, { passive: false });

// ---------- typing recorder ----------
const recorder = new TypingRecorder($('recArea'), (sec) => {
  const n = $('recArea').value.length;
  $('recTime').textContent = sec > 0 ? `Kayıt ${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')} · ${n} karakter` : 'Yazmaya başlayınca kayıt başlar';
});
$('recStart').addEventListener('click', () => {
  $('recArea').style.fontFamily = `"${S.font}", serif`;
  $('recOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
  keepAwake(true);
  recorder.start();
});
function closeRecorder() {
  $('recOverlay').hidden = true;
  document.body.style.overflow = '';
  keepAwake(false);
}
$('recCancel').addEventListener('click', () => { recorder.stop(); closeRecorder(); });
$('recDone').addEventListener('click', () => {
  const r = recorder.stop();
  closeRecorder();
  if (!r.ops.length) return;
  S.rec = { ops: r.ops, text: r.text, seconds: r.seconds };
  save();
  renderRecSummary();
  rebuild();
});
function renderRecSummary() {
  const box = $('recSummary');
  if (!S.rec || !S.rec.ops.length) { box.hidden = true; $('recStart').textContent = 'Yazmaya başla'; return; }
  const dels = S.rec.ops.reduce((a, o) => a + (o.n ? 1 : 0), 0);
  const sec = S.rec.seconds || 0;
  box.hidden = false;
  box.innerHTML = '';
  const p = document.createElement('div');
  p.textContent = `Kayıt: ${Math.floor(sec / 60)} dk ${Math.round(sec % 60)} sn · ${S.rec.text.length} karakter · ${dels} silme`;
  const pre = document.createElement('div');
  pre.className = 'preview';
  pre.textContent = S.rec.text;
  box.append(p, pre);
  $('recStart').textContent = 'Yeniden kaydet';
}

// ---------- settings binding ----------
function syncInputs() {
  $('day').value = S.day;
  $('brandName').textContent = S.account || 'cihan.log';
  $('account').value = S.account;
  $('docTitle').value = S.docTitle;
  $('docTitle').placeholder = `otomatik: Gün ${S.day} · ${S.account}`;
  $('otherTabs').value = S.otherTabs;
  $('otherTabs').placeholder = 'otomatik: önceki iki gün';
  $('tabColor').value = S.tabColor;
  $('font').value = S.font;
  $('fontSize').value = S.fontSize;
  $('sound').value = S.sound;
  $('keyVol').value = S.keyVol;
  $('vVol').value = S.vVol;
  $('total').value = S.total;
  $('tail').value = S.tail;
  $('typos').value = S.typos;
  $('typosOut').textContent = S.typos;
  $('hlText').value = S.hl;
  $('autoDay').checked = !!S.autoDay;
  $('pasteText').value = S.pasteText;
  setMode(S.mode, true);
}

function bind(id, key, { num = false, check = false, rebuildOn = true } = {}) {
  const el = $(id);
  const ev = (el.type === 'range' || el.tagName === 'TEXTAREA' || el.type === 'text' || !el.type || el.type === 'color') ? 'input' : 'change';
  el.addEventListener(ev, () => {
    S[key] = check ? el.checked : num ? +el.value : el.value;
    save();
    if (id === 'typos') $('typosOut').textContent = el.value;
    if (id === 'account' || id === 'day') { $('brandName').textContent = S.account || 'cihan.log'; $('docTitle').placeholder = `otomatik: Gün ${S.day} · ${S.account}`; }
    if (rebuildOn) rebuildSoon(); else renderStatic();
  });
  if (el.type === 'number') el.addEventListener('input', () => { if (el.value !== '') { S[key] = +el.value; save(); rebuildSoon(); } });
}
bind('day', 'day', { num: true });
bind('account', 'account', { rebuildOn: false });
bind('docTitle', 'docTitle', { rebuildOn: false });
bind('otherTabs', 'otherTabs', { rebuildOn: false });
bind('tabColor', 'tabColor', { rebuildOn: false });
bind('font', 'font', { rebuildOn: false });
bind('fontSize', 'fontSize', { rebuildOn: false });
bind('sound', 'sound', { rebuildOn: false });
bind('keyVol', 'keyVol', { num: true, rebuildOn: false });
bind('vVol', 'vVol', { num: true, rebuildOn: false });
bind('total', 'total', { num: true });
bind('tail', 'tail', { num: true });
bind('typos', 'typos', { num: true });
bind('hlText', 'hl');
bind('autoDay', 'autoDay', { check: true, rebuildOn: false });
bind('pasteText', 'pasteText');

function setMode(m, quiet) {
  S.mode = m;
  document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('pastePane').hidden = m !== 'paste';
  $('recordPane').hidden = m !== 'record';
  renderRecSummary();
  if (!quiet) { save(); rebuild(); }
}
document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

$('reshuffle').addEventListener('click', () => { S.seed = (Math.random() * 1e9) | 0; save(); rebuild(); });
$('sample').addEventListener('click', () => { S.pasteText = SAMPLE; $('pasteText').value = SAMPLE; save(); rebuild(); });
$('soundTest').addEventListener('click', () => { audioCtx().resume(); demo(S.sound, +S.keyVol); });
$('playBtn').addEventListener('click', () => (playing ? stopPreview() : startPreview()));
$('scrub').addEventListener('input', (e) => { if (playing) stopPreview(); scrubT = +e.target.value; renderStatic(); });
$('exportBtn').addEventListener('click', exportVideo);
$('cancelBtn').addEventListener('click', () => { if (exporting) exporting.cancel = true; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && exporting) $('progLbl').textContent = 'Uygulamadan çıkıldı, kayıt bozulmuş olabilir.';
});

// ---------- start ----------
async function init() {
  syncInputs();
  const loads = ['Tinos', 'Arimo', 'Cousine'].map(f => document.fonts.load(`400 30px "${f}"`, 'Ağış'));
  loads.push(document.fonts.load('500 19px "Inter"', 'Ağış'));
  try { await Promise.all(loads); } catch (_) {}
  rebuild();
  loadPack(S.sound).catch(() => {});
}
init();

// hooks for automated checks
window.__studio = {
  renderAt: (t) => { R.lastT = null; TL.player.reset(); renderAt(t); },
  get state() { return S; },
  get timeline() { return TL; },
  rebuild,
};
