import { Renderer } from './render.js';
import { normalizeText, buildPasteEvents, buildRecordedEvents, finalText, findHighlight, Player } from './timeline.js';
import { audioCtx, loadPack, scheduleKeys, stopAll, demo, masterBus } from './audio.js';
import { encoderPlan, exportWithEncoders, exportWithRecorder, recorderAvailable } from './exporter.js';
import { TypingRecorder } from './recorder.js';

const $ = (id) => document.getElementById(id);
const STORE = 'cihanlog.studio.v1';
const START = 0.8;

const DEFAULTS = {
  day: 1, account: 'cihan.log', docTitle: '', otherTabs: '', tabColor: '#c2e5ef', topColor: '#000000',
  font: 'Tinos', fontSize: 'm', sound: 'macbook', keyVol: 0.8, showTabs: true, showToolbar: true,
  total: 45, tail: 4, typos: 2, seed: 7, mode: 'paste', hl: '', autoDay: true,
  pasteText: '', rec: null, v: 2,
};

const SAMPLE = `Bugün fark ettim ki

Otobüste yanımda oturan çocuk camdaki buğuya bir ev çizdi. Bacası, kapısı, iki penceresi vardı. Sonra durağa gelmeden silip yenisini çizdi. Hiç acelesi yoktu.

Ben aynı yolculukta üç mesaja cevap yazdım, ikisini sildim. Ne çizdiğimi hatırlamıyorum.

Belki de mesele bitirmek değil, çizmeye devam etmek.`;

let S = loadState();
function loadState() {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; }
  catch (_) { s = { ...DEFAULTS }; }
  if (!s.v || s.v < 2) { s.sound = 'macbook'; s.v = 2; }   // switch older setups to the MacBook sound
  return s;
}
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (_) {} }

const cv = $('cv');
const R = new Renderer(cv);
let TL = null;
let scrubT = 0;
let playing = null;
let exporting = null;

// ---------- helpers ----------
const fmt = (n, d = 1) => Number(n).toFixed(d).replace('.', ',');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num4 = (n) => String(Math.max(0, Math.floor(+n || 0))).padStart(4, '0');
const tag = (n) => `#${num4(n)}`;

function tabs() {
  const active = S.docTitle.trim() || `${tag(S.day)} · ${S.account}`;
  let others;
  if (S.otherTabs.trim()) others = S.otherTabs.split('\n').map(s => s.trim()).filter(Boolean);
  else others = [S.day - 1, S.day - 2].filter(d => d > 0).map(d => `${tag(d)} · ${S.account}`);
  return { color: S.tabColor, active, others };
}

function frameOpts(t) {
  const hl = TL && TL.range ? { range: TL.range, progress: (t - (TL.end + 0.35)) / 0.6 } : null;
  return { font: S.font, size: S.fontSize, tabs: tabs(), highlight: hl, topColor: S.topColor, showTabs: !!S.showTabs, showToolbar: !!S.showToolbar };
}

function renderAt(t) {
  const st = TL ? TL.player.at(t) : { text: '', caret: 0, idle: t };
  R.draw(t, st, frameOpts(t));
}

function updateHint() {
  const n = parseInt((S.topColor || '#000000').replace('#', ''), 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  $('videoHint').classList.toggle('light', lum > 0.6);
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
  renderStatic();
}
let rebuildTimer = null;
function rebuildSoon() { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, 160); }

function renderStatic() {
  if (playing || exporting) return;
  R.lastT = null;
  renderAt(scrubT);
  updateTime(scrubT);
}
function updateTime(t) {
  const total = TL ? TL.total : 45;
  $('timeLbl').textContent = `${fmt(Math.min(t, total))} / ${total} sn`;
}

// ---------- preview ----------
async function startPreview() {
  if (playing || exporting) return;
  const c = audioCtx();
  c.resume();
  const pack = await loadPack(S.sound).catch(() => null);
  await c.resume();
  const master = masterBus(c.destination);
  const from = scrubT >= TL.total - 0.05 ? 0 : scrubT;
  const when0 = c.currentTime + 0.06 - from;
  const srcs = scheduleKeys(pack, TL.events, { when0, fromT: from, volume: +S.keyVol, dest: master.input });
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
  playing.master.disconnect();
  const t = audioCtx().currentTime - playing.when0;
  playing = null;
  $('playBtn').textContent = '▶';
  scrubT = ended ? 0 : clamp(t, 0, TL.total);
  $('scrub').value = scrubT;
  renderStatic();
}

// ---------- keep the screen on during long work (iPhone auto-lock can be 30 s) ----------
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
async function exportVideo() {
  if (exporting) return;
  if (!TL || !TL.events.length) { alert('Önce yazıyı ekleyin.'); return; }
  audioCtx().resume();                 // inside the tap, so iOS allows audio
  keepAwake(true);
  stopPreview();
  $('errBox').hidden = true;
  $('result').hidden = true;
  exporting = { cancel: false };
  setBusy(true);
  const pack = await loadPack(S.sound).catch(() => null);
  const job = {
    canvas: cv, draw: (t) => renderAt(t), total: TL.total, pack, events: TL.events, volume: +S.keyVol,
    onProgress: (p) => {
      $('progBar').style.width = `${clamp(p, 0, 1) * 100}%`;
      $('progLbl').textContent = `Hazırlanıyor… %${Math.round(clamp(p, 0, 1) * 100)}`;
    },
    isCancelled: () => !exporting || exporting.cancel,
  };
  R.lastT = null;
  TL.player.reset();

  let blob = null, note = '';
  const errors = [];
  try {
    const plan = await encoderPlan();
    if (plan) {
      $('progHint').textContent = 'Video kare kare oluşturuluyor.';
      try {
        blob = await exportWithEncoders(plan, job);
        if (blob && !plan.compatible) note = 'Bu tarayıcıda H.264 kodlayıcı yok; video VP9 olarak oluştu. iPhone ve Instagram için Safari\'de oluşturun.';
      } catch (e) {
        errors.push(`Hızlı yöntem: ${e && e.message ? e.message : e}`);
        blob = null;
      }
    }
    if (!blob && !job.isCancelled()) {
      if (!recorderAvailable()) throw new Error('Bu tarayıcı video oluşturmayı desteklemiyor. Safari\'nin ya da Chrome\'un güncel sürümünü kullanın.');
      $('progHint').textContent = 'Video gerçek zamanlı kaydediliyor. Bitene kadar ekranı kilitlemeyin ve uygulamadan çıkmayın.';
      R.lastT = null;
      TL.player.reset();
      blob = await exportWithRecorder(job);
      if (blob && !blob.type.includes('mp4')) note = 'Bu tarayıcı MP4 kaydedemedi, video WebM olarak oluştu. Instagram için Safari\'de oluşturun.';
    }
  } catch (e) {
    errors.push(e && e.message ? e.message : String(e));
    blob = null;
  }

  const cancelled = exporting && exporting.cancel;
  exporting = null;
  setBusy(false);
  keepAwake(false);
  scrubT = 0;
  renderStatic();
  if (cancelled) return;
  if (!blob) {
    $('errBox').hidden = false;
    $('errBox').textContent = 'Video oluşturulamadı.\n' + errors.join('\n') + '\n\nBu mesajın ekran görüntüsünü gönderirseniz sorunu bulabilirim.';
    return;
  }
  showResult(blob, note);
  if (S.autoDay) {
    S.day = (+S.day || 1) + 1;
    save();
    syncInputs();
    rebuild();
  }
}

let resultUrl = null;
function showResult(blob, note) {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = URL.createObjectURL(blob);
  const type = blob.type || 'video/mp4';
  const ext = type.includes('mp4') ? 'mp4' : 'webm';
  const name = `${(S.account || 'video').replace(/[^\w.-]+/g, '')}-${num4(S.day)}.${ext}`;
  const file = new File([blob], name, { type });
  $('resultVideo').src = resultUrl;
  $('dlLink').href = resultUrl;
  $('dlLink').download = name;
  let canShare = false;
  try { canShare = !!(navigator.canShare && navigator.canShare({ files: [file] })); } catch (_) {}
  $('shareBtn').hidden = !canShare;
  $('shareBtn').onclick = () => navigator.share({ files: [file] }).catch(() => {});
  $('fmtNote').hidden = !note;
  $('fmtNote').textContent = note;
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
  $('progHint').textContent = '';
}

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

// ---------- settings ----------
function syncInputs() {
  $('day').value = num4(S.day);
  $('brandName').textContent = S.account || 'cihan.log';
  $('account').value = S.account;
  $('docTitle').value = S.docTitle;
  $('docTitle').placeholder = `otomatik: ${tag(S.day)} · ${S.account}`;
  $('otherTabs').value = S.otherTabs;
  $('otherTabs').placeholder = 'otomatik: önceki iki kayıt';
  $('tabColor').value = S.tabColor;
  $('topColor').value = S.topColor;
  $('font').value = S.font;
  $('fontSize').value = S.fontSize;
  $('sound').value = S.sound;
  $('keyVol').value = S.keyVol;
  $('total').value = S.total;
  $('tail').value = S.tail;
  $('typos').value = S.typos;
  $('typosOut').textContent = S.typos;
  $('hlText').value = S.hl;
  $('autoDay').checked = !!S.autoDay;
  $('showTabs').checked = !!S.showTabs;
  $('showToolbar').checked = !!S.showToolbar;
  $('pasteText').value = S.pasteText;
  updateHint();
  setMode(S.mode, true);
}

function bind(id, key, { num = false, check = false, rebuildOn = true } = {}) {
  const el = $(id);
  const live = el.type === 'range' || el.tagName === 'TEXTAREA' || el.type === 'text' || el.type === 'color' || el.type === 'number';
  el.addEventListener(live ? 'input' : 'change', () => {
    if (el.type === 'number' && el.value === '') return;
    S[key] = check ? el.checked : num ? +el.value : el.value;
    save();
    if (id === 'typos') $('typosOut').textContent = el.value;
    if (id === 'account') { $('brandName').textContent = S.account || 'cihan.log'; $('docTitle').placeholder = `otomatik: ${tag(S.day)} · ${S.account}`; }
    if (id === 'topColor') updateHint();
    if (rebuildOn) rebuildSoon(); else renderStatic();
  });
}
bind('account', 'account', { rebuildOn: false });
bind('docTitle', 'docTitle', { rebuildOn: false });
bind('otherTabs', 'otherTabs', { rebuildOn: false });
bind('tabColor', 'tabColor', { rebuildOn: false });
bind('topColor', 'topColor', { rebuildOn: false });
bind('font', 'font', { rebuildOn: false });
bind('fontSize', 'fontSize', { rebuildOn: false });
bind('sound', 'sound', { rebuildOn: false });
bind('keyVol', 'keyVol', { num: true, rebuildOn: false });
bind('total', 'total', { num: true });
bind('tail', 'tail', { num: true });
bind('typos', 'typos', { num: true });
bind('hlText', 'hl');
bind('autoDay', 'autoDay', { check: true, rebuildOn: false });
bind('showTabs', 'showTabs', { check: true, rebuildOn: false });
bind('showToolbar', 'showToolbar', { check: true, rebuildOn: false });
bind('pasteText', 'pasteText');

// record number: digits only, shown as 0001
$('day').addEventListener('input', (e) => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 6);
  if (d !== e.target.value) e.target.value = d;
  if (d) { S.day = Math.max(1, parseInt(d, 10)); save(); $('docTitle').placeholder = `otomatik: ${tag(S.day)} · ${S.account}`; renderStatic(); }
});
$('day').addEventListener('blur', (e) => { e.target.value = num4(S.day); });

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

// ---------- start ----------
async function init() {
  syncInputs();
  const loads = ['Tinos', 'Arimo', 'Cousine'].map(f => document.fonts.load(`400 30px "${f}"`, 'Ağış'));
  loads.push(document.fonts.load('500 19px "Inter"', 'Ağış'), document.fonts.load('400 17px "Inter"', 'Normal'), document.fonts.load('700 19px "Arimo"', 'B'));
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
  encoderPlan,
  rebuild,
};
