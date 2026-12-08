// Two ways to turn the canvas into an MP4:
//  1. Encoders (WebCodecs): frame by frame, faster than real time, steady 30 fps. Preferred.
//  2. MediaRecorder: records the canvas in real time. Used when the encoders are missing.
import { Muxer, ArrayBufferTarget } from './vendor/mp4-muxer.mjs';
import { audioCtx, renderKeys, scheduleKeys, masterBus, stopAll } from './audio.js';
import { aacDescription, stripAdts } from './aac.js';

const FPS = 30;
const W = 1080, H = 1920;
const SR = 48000;

const VIDEO_CANDIDATES = [
  { codec: 'avc1.640028', mux: 'avc' },
  { codec: 'avc1.4d0028', mux: 'avc' },
  { codec: 'avc1.42e028', mux: 'avc' },
];
const AUDIO_CANDIDATES = [{ codec: 'mp4a.40.2', mux: 'aac' }];
// Only for desktop browsers without H.264/AAC encoders (e.g. open-source Chromium).
const FALLBACK_PAIR = { v: { codec: 'vp09.00.40.08', mux: 'vp9' }, a: { codec: 'opus', mux: 'opus' } };

function vcfg(c) {
  return { codec: c.codec, width: W, height: H, bitrate: 10_000_000, framerate: FPS, ...(c.mux === 'avc' ? { avc: { format: 'avc' } } : {}) };
}
function acfg(c) {
  return { codec: c.codec, sampleRate: SR, numberOfChannels: 2, bitrate: 192_000, ...(c.mux === 'aac' ? { aac: { format: 'aac' } } : {}) };
}

async function firstSupported(list, Enc, cfg) {
  for (const c of list) {
    try { const r = await Enc.isConfigSupported(cfg(c)); if (r && r.supported) return c; } catch (_) {}
  }
  return null;
}

export async function encoderPlan() {
  if (!(window.VideoEncoder && window.AudioEncoder && window.VideoFrame && window.AudioData && (window.OfflineAudioContext || window.webkitOfflineAudioContext))) return null;
  const v = await firstSupported(VIDEO_CANDIDATES, VideoEncoder, vcfg);
  const a = await firstSupported(AUDIO_CANDIDATES, AudioEncoder, acfg);
  if (v && a) return { v, a, compatible: true };
  const fv = await firstSupported([FALLBACK_PAIR.v], VideoEncoder, vcfg);
  const fa = await firstSupported([FALLBACK_PAIR.a], AudioEncoder, acfg);
  if (fv && fa) return { v: fv, a: fa, compatible: false };
  return null;
}

const tick = () => new Promise(r => setTimeout(r, 0));

export async function exportWithEncoders(plan, { canvas, draw, total, pack, events, volume, onProgress, isCancelled }) {
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: plan.v.mux, width: W, height: H, frameRate: FPS },
    audio: { codec: plan.a.mux, numberOfChannels: 2, sampleRate: SR },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });
  let failure = null;

  // ---- video ----
  const venc = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { failure = e; },
  });
  venc.configure(vcfg(plan.v));
  const n = Math.round(total * FPS);
  for (let i = 0; i < n; i++) {
    if (failure) throw failure;
    if (isCancelled()) { try { venc.close(); } catch (_) {} return null; }
    draw(i / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    while (venc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 4));
    if (i % 6 === 0) { onProgress(0.9 * (i / n)); await tick(); }
  }
  await venc.flush();
  venc.close();
  if (failure) throw failure;

  // ---- audio ----
  onProgress(0.92);
  const buf = await renderKeys(pack, events, { duration: total, volume, sampleRate: SR });
  let audioBytes = 0, tsShift = null;
  const aenc = new AudioEncoder({
    output: (chunk, meta) => {
      if (plan.a.mux !== 'aac') { muxer.addAudioChunk(chunk, meta); audioBytes += chunk.byteLength; return; }
      // Safari's AAC encoder describes the stream in a form MP4 players can't read (see aac.js).
      let data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      data = stripAdts(data);
      if (meta && meta.decoderConfig) {
        meta = { decoderConfig: { ...meta.decoderConfig, codec: plan.a.codec, sampleRate: SR, numberOfChannels: 2,
          description: aacDescription(meta.decoderConfig.description, SR, 2) } };
      }
      if (tsShift === null) tsShift = Math.max(0, -chunk.timestamp);   // some encoders start before 0 (priming)
      muxer.addAudioChunkRaw(data, chunk.type, chunk.timestamp + tsShift, chunk.duration ?? Math.round((1024 * 1e6) / SR), meta);
      audioBytes += data.byteLength;
    },
    error: (e) => { failure = e; },
  });
  aenc.configure(acfg(plan.a));
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  const step = 4800;
  for (let off = 0; off < buf.length; off += step) {
    const m = Math.min(step, buf.length - off);
    const data = new Float32Array(m * 2);
    data.set(L.subarray(off, off + m), 0);
    data.set(R.subarray(off, off + m), m);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round((off * 1e6) / SR), data });
    aenc.encode(ad);
    ad.close();
    if (failure) throw failure;
  }
  await aenc.flush();
  aenc.close();
  if (failure) throw failure;
  if (!audioBytes) throw new Error('Ses kodlanamadı.');

  muxer.finalize();
  onProgress(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

// ---------- real-time fallback ----------
function pickMime() {
  const list = [
    'video/mp4;codecs=avc1.640028,mp4a.40.2',
    'video/mp4;codecs=avc1.4d0028,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  if (!window.MediaRecorder) return null;
  return list.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } }) || '';
}

export function recorderAvailable() {
  return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
}

export async function exportWithRecorder({ canvas, draw, total, pack, events, volume, onProgress, isCancelled }) {
  const c = audioCtx();
  await c.resume();
  const dest = c.createMediaStreamDestination();
  const master = masterBus(dest);
  const mon = c.createGain();          // silent path keeps the audio graph running everywhere
  mon.gain.value = 0;
  master.input.connect(mon).connect(c.destination);

  const mime = pickMime();
  const vStream = canvas.captureStream(FPS);
  const stream = new MediaStream([...vStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const opts = { videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 192_000 };
  if (mime) opts.mimeType = mime;
  let rec;
  try { rec = new MediaRecorder(stream, opts); } catch (_) { rec = new MediaRecorder(stream); }
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => { rec.onstop = res; });

  draw(0);
  rec.start(1000);
  const when0 = c.currentTime + 0.12;
  const srcs = scheduleKeys(pack, events, { when0, volume, dest: master.input });
  await new Promise((res) => {
    const frame = () => {
      const t = c.currentTime - when0;
      if (isCancelled() || t >= total) return res();
      draw(Math.max(0, t));
      onProgress(Math.max(0, t) / total);
      requestAnimationFrame(frame);
    };
    frame();
  });
  draw(total);
  await new Promise(r => setTimeout(r, 120));
  rec.stop();
  await stopped;
  stopAll(srcs);
  vStream.getTracks().forEach(t => t.stop());
  master.disconnect();
  try { mon.disconnect(); } catch (_) {}
  if (isCancelled()) return null;
  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  const blob = new Blob(chunks, { type });
  if (!blob.size) throw new Error('Kayıt boş çıktı.');
  return blob;
}
