// AAC details the MP4 file needs, independent of how the browser hands them over.
//
// An MP4 audio track must carry the 2-byte AudioSpecificConfig of the stream.
// Safari 26-27 gives a whole ES_Descriptor instead (WebKit bug 302253); written
// into the file as is, the audio track cannot be decoded and the video is silent.

const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// AudioSpecificConfig for AAC-LC at this sample rate and channel count.
export function defaultAsc(sampleRate, channels) {
  const fi = RATES.indexOf(sampleRate);
  if (fi < 0) throw new Error(`AAC: desteklenmeyen örnekleme hızı ${sampleRate}`);
  // 5 bits object type (2 = LC), 4 bits frequency index, 4 bits channel config, 3 bits zero
  const bits = (2 << 11) | (fi << 7) | (channels << 3);
  return new Uint8Array([bits >> 8, bits & 0xff]);
}

function bytes(d) {
  if (!d) return null;
  if (d instanceof Uint8Array) return d;
  if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
  if (d instanceof ArrayBuffer) return new Uint8Array(d);
  return null;
}

// A plausible AudioSpecificConfig: AAC-LC, a known rate, 1-8 channels.
function isAsc(b, sampleRate) {
  if (!b || b.length < 2 || b.length > 5) return false;
  const ot = b[0] >> 3;
  const fi = ((b[0] & 7) << 1) | (b[1] >> 7);
  const ch = (b[1] >> 3) & 15;
  return ot === 2 && RATES[fi] === sampleRate && ch >= 1 && ch <= 8;
}

// MPEG-4 descriptors: tag byte, then a length of up to 4 bytes (7 bits each).
function readDescriptor(b, i) {
  if (i >= b.length) return null;
  const tag = b[i++];
  let len = 0;
  for (let k = 0; k < 4 && i < b.length; k++) {
    const x = b[i++];
    len = (len << 7) | (x & 0x7f);
    if (!(x & 0x80)) break;
  }
  if (i + len > b.length) return null;
  return { tag, start: i, end: i + len };
}

// Find the DecSpecificInfo (tag 5) inside ES_Descriptor (3) / DecoderConfigDescriptor (4).
function fromEsDescriptor(b) {
  const es = readDescriptor(b, 0);
  if (!es || es.tag !== 3) return null;
  let i = es.start + 2;                     // ES_ID
  const flags = b[i++];
  if (flags & 0x80) i += 2;                 // dependsOn_ES_ID
  if (flags & 0x40) i += 1 + b[i];          // URL
  if (flags & 0x20) i += 2;                 // OCR_ES_ID
  while (i < es.end) {
    const d = readDescriptor(b, i);
    if (!d) return null;
    if (d.tag === 4) {
      let j = d.start + 13;                 // objectType, streamType, buffer size, bitrates
      while (j < d.end) {
        const s = readDescriptor(b, j);
        if (!s) return null;
        if (s.tag === 5) return b.slice(s.start, s.end);
        j = s.end;
      }
    }
    i = d.end;
  }
  return null;
}

// The description to write into the MP4 for this stream.
export function aacDescription(desc, sampleRate, channels) {
  const b = bytes(desc);
  if (isAsc(b, sampleRate)) return b.slice();
  const inner = b && fromEsDescriptor(b);
  if (isAsc(inner, sampleRate)) return inner;
  return defaultAsc(sampleRate, channels);
}

// MP4 wants raw AAC frames; drop an ADTS header if the encoder added one.
export function stripAdts(data) {
  if (data.length > 9 && data[0] === 0xff && (data[1] & 0xf6) === 0xf0) {
    return data.subarray((data[1] & 1) ? 7 : 9);
  }
  return data;
}
