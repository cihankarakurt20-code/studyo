import { Renderer } from './render.js';
import { fontSpec } from './layout.js';
import { normalizeText, buildPasteEvents, buildRecordedEvents, finalText, findHighlight, Player } from './timeline.js';
import { audioCtx, loadPack, scheduleKeys, stopAll, demo, masterBus, unlockAudio } from './audio.js';
import { encoderPlan, exportWithEncoders, exportWithRecorder, recorderAvailable } from './exporter.js';
import { TypingRecorder } from './recorder.js';

const $ = (id) => document.getElementById(id);
const STORE = 'cihanlog.studio.v1';
const START = 0.8;

const DEFAULTS = {
  day: 1, account: 'cihan.log', docTitle: '', otherTabs: '', tabColor: '#c2e5ef', topColor: '#000000',
  font: 'Tinos', fontPt: 13, sound: 'macbook', keyVolPct: 40, showTabs: true, showToolbar: true, corners: true, safeBottom: true, reelsGuide: false,
  total: 45, tail: 4, hold: 3, headLines: 2, typos: 2, seed: 7, mode: 'paste', hl: '', autoDay: true,
  pasteText: '', rec: null, v: 3,
};

const MONTHS = ['OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN', 'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'];
const sampleText = () => {
  const d = new Date();
  return `İSTANBUL, ${d.getDate()} ${MONTHS[d.getMonth()]}
${tag(S.day)} – Buğudaki ev

Otobüste yanımda oturan çocuk camdaki buğuya bir ev çizdi. Bacası, kapısı, iki penceresi vardı. Sonra durağa gelmeden silip yenisini çizdi. Hiç acelesi yoktu.

Ben aynı yolculukta üç mesaja cevap yazdım, ikisini sildim. Ne çizdiğimi hatırlamıyorum.

Belki de mesele bitirmek değil, çizmeye devam etmek.`;
};

let S = loadState();
function loadState() {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; }
  catch (_) { s = { ...DEFAULTS }; }
  if (!s.v || s.v < 2) s.sound = 'macbook';            // older setups: MacBook sound
  if (!s.v || s.v < 3) {                                 // older setups: point sizes, new volume scale
    s.fontPt = { s: 11, m: 13, l: 15 }[s.fontSize] || 13;
    s.keyVolPct = 40;
    s.corners = true;
    delete s.fontSize; delete s.keyVol;
  }
  s.v = 3;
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
// volume slider is 0–100 %, squared so the low end gets really quiet (5 % ≈ −46 dB)
const keyGain = () => 1.6 * Math.pow(clamp(+S.keyVolPct || 0, 0, 100) / 100, 2);

function tabs() {
  const active = S.docTitle.trim() || `${tag(S.day)} · ${S.account}`;
  let others;
  if (S.otherTabs.trim()) others = S.otherTabs.split('\n').map(s => s.trim()).filter(Boolean);
  else others = [S.day - 1, S.day - 2].filter(d => d > 0).map(d => `${tag(d)} · ${S.account}`);
  return { color: S.tabColor, active, others };
}

function frameOpts(t) {
  const hl = TL && TL.range ? { range: TL.range, progress: (t - (TL.end + 0.35)) / 0.6 } : null;
  return { font: S.font, pt: +S.fontPt || 13, tabs: tabs(), highlight: hl, topColor: S.topColor, showTabs: !!S.showTabs, showToolbar: !!S.showToolbar, corners: !!S.corners, safeBottom: !!S.safeBottom };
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
  const headLines = clamp(Math.floor(+S.headLines || 0), 0, 9);
  const start = clamp(+S.hold || 0, START, end - 1);
  let events = [];
  let chars = 0;
  if (S.mode === 'paste') {
    const txt = normalizeText(S.pasteText);
    chars = txt.length;
    if (txt) events = buildPasteEvents(txt, { seed: S.seed, typos: +S.typos, start, end, headLines });
  } else if (S.rec && S.rec.ops && S.rec.ops.length) {
    events = buildRecordedEvents(S.rec.ops, { start, end, headLines });
  }
  const fin = finalText(events);
  if (S.mode === 'record') chars = fin.length;
  const range = findHighlight(fin, S.hl);
  TL = { events, fin, range, total, end, player: new Player(events) };

  $('hlWarn').hidden = !(S.hl.trim() && !range);
  $('scrub').max = total;
  if (scrubT > total) scrubT = total;
  $('scrub').value = scrubT;

  const opening = events.length && events[0].q ? events[0].s : '';
  const typed = Math.max(0, chars - opening.length);
  const cps = typed / Math.max(0.1, end - start);
  let info = opening
    ? `İlk ${headLines} satır baştan sayfada durur ve ${fmt(start)} sn sabit kalır. Metin ${fmt(start)} ile ${fmt(end)}. saniye arasında yazılır, sonra ${fmt(tail)} sn imleç yanıp söner.`
    : `Yazı ${fmt(start)} ile ${fmt(end)}. saniye arasında akar, sonra ${fmt(tail)} sn imleç yanıp söner.`;
  if (headLines && !opening && chars) info += ` Metinde ${headLines + 1} satırdan az olduğu için baştan sabit duran satır yok.`;
  if (typed) info += ` Saniyede yaklaşık ${Math.round(cps)} harf.`;
  if (S.mode === 'record' && S.rec && S.rec.seconds) info += ` Kaydınız yaklaşık ${fmt(S.rec.seconds / (end - start))} kat hızlanacak.`;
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
  unlockAudio();                       // inside the tap: lets sound play with the silent switch on
  const c = audioCtx();
  const pack = await loadPack(S.sound).catch(() => null);
  await c.resume();
  const master = masterBus(c.destination);
  const from = scrubT >= TL.total - 0.05 ? 0 : scrubT;
  const when0 = c.currentTime + 0.06 - from;
  const srcs = scheduleKeys(pack, TL.events, { when0, fromT: from, volume: keyGain(), dest: master.input });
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
    canvas: cv, draw: (t) => renderAt(t), total: TL.total, pack, events: TL.events, volume: keyGain(),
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
  const fs = fontSpec(S.font);
  $('recArea').style.fontFamily = `"${fs.family}", serif`;
  $('recArea').style.fontWeight = fs.weight;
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
  $('fontPt').value = S.fontPt;
  $('sound').value = S.sound;
  $('keyVolPct').value = S.keyVolPct;
  $('keyVolOut').textContent = `%${S.keyVolPct}`;
  $('total').value = S.total;
  $('tail').value = S.tail;
  $('hold').value = S.hold;
  $('headLines').value = S.headLines;
  $('typos').value = S.typos;
  $('typosOut').textContent = S.typos;
  $('hlText').value = S.hl;
  $('autoDay').checked = !!S.autoDay;
  $('showTabs').checked = !!S.showTabs;
  $('showToolbar').checked = !!S.showToolbar;
  $('corners').checked = !!S.corners;
  $('safeBottom').checked = !!S.safeBottom;
  applyGuide();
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
    if (id === 'keyVolPct') $('keyVolOut').textContent = `%${el.value}`;
    if (id === 'account') { $('brandName').textContent = S.account || 'cihan.log'; $('docTitle').placeholder = `otomatik: ${tag(S.day)} · ${S.account}`; applyGuide(); }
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
bind('fontPt', 'fontPt', { num: true, rebuildOn: false });
bind('sound', 'sound', { rebuildOn: false });
bind('keyVolPct', 'keyVolPct', { num: true, rebuildOn: false });
bind('total', 'total', { num: true });
bind('tail', 'tail', { num: true });
bind('hold', 'hold', { num: true });
bind('headLines', 'headLines', { num: true });
bind('typos', 'typos', { num: true });
bind('hlText', 'hl');
bind('autoDay', 'autoDay', { check: true, rebuildOn: false });
bind('showTabs', 'showTabs', { check: true, rebuildOn: false });
bind('showToolbar', 'showToolbar', { check: true, rebuildOn: false });
bind('corners', 'corners', { check: true, rebuildOn: false });
bind('safeBottom', 'safeBottom', { check: true, rebuildOn: false });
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
$('sample').addEventListener('click', () => { S.pasteText = sampleText(); $('pasteText').value = S.pasteText; save(); rebuild(); });
$('soundTest').addEventListener('click', () => { unlockAudio(); demo(S.sound, keyGain()); });
$('playBtn').addEventListener('click', () => (playing ? stopPreview() : startPreview()));
$('scrub').addEventListener('input', (e) => { if (playing) stopPreview(); scrubT = +e.target.value; renderStatic(); });
$('exportBtn').addEventListener('click', exportVideo);
$('cancelBtn').addEventListener('click', () => { if (exporting) exporting.cancel = true; });

// ---------- Reels guide and full-screen preview ----------
function applyGuide() {
  const wrap = document.querySelector('.canvas-wrap');
  wrap.classList.toggle('reels', !!S.reelsGuide);
  $('guideBtn').classList.toggle('on', !!S.reelsGuide);
  const name = S.account || 'cihan.log';
  $('guideUser').textContent = name;
  // place "Takip et" right after the username
  try {
    const w = $('guideUser').getComputedTextLength();
    if (w) { $('guideFollow').setAttribute('x', 138 + w + 26); $('guideFollowTxt').setAttribute('x', 138 + w + 26 + 25); }
  } catch (_) {}
}
$('guideBtn').addEventListener('click', () => { S.reelsGuide = !S.reelsGuide; save(); applyGuide(); });

let fsOpen = false;
function openFs() {
  if (fsOpen) return;
  fsOpen = true;
  const inner = $('fsInner');
  inner.append(document.querySelector('.canvas-wrap'), document.querySelector('.transport'));
  $('fsOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
  $('fsBtn').textContent = '✕';
  $('fsBtn').title = 'Tam ekrandan çık';
  const el = $('fsOverlay');
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req && window.matchMedia('(pointer: fine)').matches) { try { const p = req.call(el); if (p && p.catch) p.catch(() => {}); } catch (_) {} }
  applyGuide();
}
function closeFs() {
  if (!fsOpen) return;
  fsOpen = false;
  const stage = document.querySelector('.stage');
  stage.append(document.querySelector('.canvas-wrap'), document.querySelector('.transport'));
  $('fsOverlay').hidden = true;
  document.body.style.overflow = '';
  $('fsBtn').textContent = '⤢';
  $('fsBtn').title = 'Tam ekran';
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) { try { (d.exitFullscreen || d.webkitExitFullscreen).call(d); } catch (_) {} }
}
$('fsBtn').addEventListener('click', () => (fsOpen ? closeFs() : openFs()));
document.addEventListener('keydown', (e) => {
  if (!fsOpen) return;
  if (e.key === 'Escape') closeFs();
  if (e.key === ' ') { e.preventDefault(); playing ? stopPreview() : startPreview(); }
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && fsOpen) closeFs(); });

// ---------- start ----------
async function init() {
  syncInputs();
  const loads = ['Tinos', 'Arimo', 'Cousine', 'Gelasio'].map(f => document.fonts.load(`400 30px "${f}"`, 'Ağış015'));
  loads.push(document.fonts.load('600 30px "Gelasio"', 'Ağış015'));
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
