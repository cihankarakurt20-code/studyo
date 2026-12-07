// Text layout for the document page drawn on canvas.
// Lines wrap at spaces like a word processor; trailing spaces hang at the line end.

export const W = 1080;
export const H = 1920;
export const TOP = 736;          // top video area height
export const TABS_H = 56;        // tab strip height
export const TOOL_H = 60;         // editor toolbar band height
export const PAGE_TOP = TOP + TABS_H;
export const TEXT_LEFT = 108;
export const TEXT_W = 820;
export const PAD_TOP = 34;
export const PAD_BOTTOM = 70;
export const SAFE_BOTTOM = 430;   // keeps the typing line above the Reels caption, username and audio line

export const CORNER = 38;        // length of the corner marks

// Font size in points, as in a word processor. 13 pt matches the reference look (29.6 px on the 1080 px frame).
export const PX_PER_PT = 29.6 / 13;
export const pxForPt = (pt) => Math.max(6, Math.min(40, +pt || 13)) * PX_PER_PT;

// Font choices: "Family" or "Family:weight"
export const FONTS = {
  'Tinos': 'Times',
  'Arimo': 'Arial',
  'Cousine': 'Daktilo',
  'Gelasio': 'Georgia (Gelasio)',
  'Gelasio:600': 'Georgia koyu (Gelasio)',
};
export function fontSpec(v) {
  const [family, w] = String(v || 'Tinos').split(':');
  return { family, weight: w ? +w : 400 };
}

export class Layouter {
  constructor(ctx) {
    this.ctx = ctx;
    this.cache = new Map();
    this.font = '';
  }

  setFont(font) {
    if (font !== this.font) {
      this.font = font;
      this.cache.clear();
    }
    this.ctx.font = font;
  }

  w(s) {
    if (!s) return 0;
    let v = this.cache.get(s);
    if (v === undefined) {
      v = this.ctx.measureText(s).width;
      if (this.cache.size > 30000) this.cache.clear();
      this.cache.set(s, v);
    }
    return v;
  }

  // Returns [{start, end}] — end is exclusive and never includes '\n'.
  layout(text, maxW) {
    const lines = [];
    let s = 0;
    for (;;) {
      let nl = text.indexOf('\n', s);
      if (nl < 0) nl = text.length;
      this.wrapPara(text, s, nl, maxW, lines);
      if (nl >= text.length) break;
      s = nl + 1;
    }
    return lines;
  }

  wrapPara(text, s, e, maxW, lines) {
    if (s === e) { lines.push({ start: s, end: e }); return; }
    let lineStart = s;
    let x = 0;
    let i = s;
    while (i < e) {
      let j = i;
      while (j < e && text[j] !== ' ') j++;          // word [i, j)
      let k = j;
      while (k < e && text[k] === ' ') k++;          // spaces [j, k)
      const ww = this.w(text.slice(i, j));
      if (x > 0 && x + ww > maxW) {
        lines.push({ start: lineStart, end: i });
        lineStart = i;
        x = 0;
      }
      if (ww > maxW) {
        // a single word longer than the line: break it by characters
        let a = i;
        while (a < j) {
          let b = a + 1;
          while (b < j && x + this.w(text.slice(a, b + 1)) <= maxW) b++;
          if (b < j) {
            lines.push({ start: lineStart, end: b });
            lineStart = b;
            x = 0;
          } else {
            x += this.w(text.slice(a, j));
          }
          a = b;
        }
      } else {
        x += ww;
      }
      x += this.w(text.slice(j, k));
      i = k;
    }
    lines.push({ start: lineStart, end: e });
  }

  // Index of the line that holds character position idx (the caret goes to the later line at a soft wrap).
  lineOf(lines, idx) {
    let lo = 0, hi = lines.length - 1, ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lines[mid].start <= idx) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }
}
