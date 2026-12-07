// Draws one frame: top video, tab strip, document page with text, caret and highlight.
import { W, H, TOP, TABS_H, TOOL_H, TEXT_LEFT, TEXT_W, PAD_TOP, PAD_BOTTOM, SAFE_BOTTOM, CORNER, fontSpec, pxForPt, Layouter } from './layout.js';
import { drawToolbar } from './toolbar.js';

const PAGE_BG = '#FDFAFE';
const INK = '#111111';
const HIGHLIGHT = '#FFE94D';

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.lay = new Layouter(this.ctx);
    this.scroll = 0;
    this.lastT = null;
  }

  draw(t, st, o) {
    const c = this.ctx;
    const showTabs = o.showTabs !== false, showTool = o.showToolbar !== false;
    const toolY = TOP + (showTabs ? TABS_H : 0);
    const pageTop = toolY + (showTool ? TOOL_H : 0);
    c.save();
    c.fillStyle = PAGE_BG;
    c.fillRect(0, pageTop, W, H - pageTop);
    this.drawPage(t, st, o, pageTop);
    c.restore();
    if (showTool) drawToolbar(c, toolY, { font: o.font, pt: o.pt, bg: PAGE_BG });
    if (showTabs) this.drawTabs(o.tabs);
    this.drawTop(o);
  }

  // ---------- page ----------
  drawPage(t, st, o, PAGE_TOP) {
    const c = this.ctx;
    const px = pxForPt(o.pt);
    const lh = Math.round(px * 1.35);
    const { family, weight } = fontSpec(o.font);
    const font = `${weight} ${px}px "${family}", serif`;
    const padTop = PAD_TOP + (o.corners ? CORNER + 8 : 0);
    const padBottom = o.safeBottom ? SAFE_BOTTOM : PAD_BOTTOM;
    this.lay.setFont(font);
    const text = st.text;
    const lines = this.lay.layout(text, TEXT_W);
    const li = this.lay.lineOf(lines, st.caret);

    // keep the caret line in view, like the editor scrolling while typing
    const visible = H - PAGE_TOP - padTop - padBottom;
    const caretBottom = (li + 1) * lh;
    const target = Math.max(0, caretBottom + lh - visible);
    if (this.lastT === null || t < this.lastT || t - this.lastT > 0.3) this.scroll = target;
    else this.scroll += (target - this.scroll) * Math.min(1, (t - this.lastT) * 7);
    this.lastT = t;

    c.save();
    c.beginPath();
    c.rect(0, PAGE_TOP, W, H - PAGE_TOP);
    c.clip();
    c.translate(0, PAGE_TOP + padTop - this.scroll);

    const boxTop = (i) => i * lh + (lh - px * 1.22) / 2;
    const base = (i) => i * lh + lh / 2 + px * 0.34;

    // L-shaped text-boundary marks at the top corners of the text area (they scroll with the page)
    if (o.corners) {
      const y0 = boxTop(0) - 6;
      const xl = TEXT_LEFT - 4, xr = TEXT_LEFT + TEXT_W + 4;
      c.strokeStyle = '#B7B5BA';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(xl, y0 - CORNER); c.lineTo(xl, y0); c.lineTo(xl - CORNER, y0);
      c.moveTo(xr, y0 - CORNER); c.lineTo(xr, y0); c.lineTo(xr + CORNER, y0);
      c.stroke();
    }

    // highlight (drawn behind text)
    if (o.highlight && o.highlight.progress > 0) {
      const [a, b0] = o.highlight.range;
      const b = a + Math.round((b0 - a) * Math.min(1, o.highlight.progress));
      c.fillStyle = HIGHLIGHT;
      lines.forEach((ln, i) => {
        const s = Math.max(a, ln.start), e = Math.min(b, ln.end);
        if (e <= s) return;
        const x1 = TEXT_LEFT + this.lay.w(text.slice(ln.start, s));
        let seg = text.slice(s, e);
        if (e === ln.end) seg = seg.replace(/ +$/, '');
        const x2 = x1 + this.lay.w(seg);
        c.fillRect(x1 - 1, boxTop(i), x2 - x1 + 2, px * 1.22);
      });
    }

    c.fillStyle = INK;
    c.textBaseline = 'alphabetic';
    c.font = font;
    const first = Math.max(0, Math.floor(this.scroll / lh) - 1);
    const last = Math.min(lines.length - 1, Math.ceil((this.scroll + visible + padBottom + padTop) / lh) + 1);
    for (let i = first; i <= last; i++) {
      const ln = lines[i];
      if (ln.end > ln.start) c.fillText(text.slice(ln.start, ln.end), TEXT_LEFT, base(i));
    }

    // caret: solid while typing, blinks when idle
    const blinkOn = st.idle < 0.5 || Math.floor((st.idle - 0.5) / 0.53) % 2 === 0;
    if (o.caret !== false && blinkOn) {
      const ln = lines[li];
      const x = TEXT_LEFT + this.lay.w(text.slice(ln.start, Math.min(st.caret, ln.end)));
      c.fillStyle = '#000';
      c.fillRect(Math.round(x), boxTop(li), 2, px * 1.22);
    }
    c.restore();
  }

  // ---------- tab strip ----------
  drawTabs(tabs) {
    const c = this.ctx;
    const y = TOP;
    c.fillStyle = tabs.color || '#c2e5ef';
    c.fillRect(0, y, W, TABS_H);

    const aw = 440;
    const ax = W - aw - 64;
    const ink = shade(tabs.color || '#c2e5ef');

    // inactive tabs to the left of the active one; the farthest gets cut by the edge
    let x = ax;
    (tabs.others || []).slice(0, 3).forEach((title) => {
      const tw = 300;
      x -= tw;
      this.tab(x, y, tw, title, false, tabs.color, ink);
      c.fillStyle = ink.sep;
      c.fillRect(x - 1, y + 15, 2, 26);
    });
    this.tab(ax, y, aw, tabs.active, true, tabs.color, ink);

    // new tab "+"
    c.strokeStyle = ink.text;
    c.lineWidth = 2.2;
    const px = ax + aw + 32, py = y + TABS_H / 2 + 2;
    c.beginPath();
    c.moveTo(px - 9, py); c.lineTo(px + 9, py);
    c.moveTo(px, py - 9); c.lineTo(px, py + 9);
    c.stroke();
  }

  tab(x, y, w, title, active, stripColor, ink) {
    const c = this.ctx;
    if (active) {
      const r = 14, top = y + 6, bot = y + TABS_H;
      c.fillStyle = PAGE_BG;
      c.beginPath();
      c.moveTo(x - r, bot);
      c.quadraticCurveTo(x, bot, x, bot - r);
      c.lineTo(x, top + r);
      c.quadraticCurveTo(x, top, x + r, top);
      c.lineTo(x + w - r, top);
      c.quadraticCurveTo(x + w, top, x + w, top + r);
      c.lineTo(x + w, bot - r);
      c.quadraticCurveTo(x + w, bot, x + w + r, bot);
      c.closePath();
      c.fill();
    }
    const cy = y + TABS_H / 2 + (active ? 3 : 0);
    docIcon(c, x + 18, cy - 12);
    // title with a fade at the end, like a browser tab
    const tx = x + 52, maxW = w - 52 - 46;
    c.save();
    c.beginPath();
    c.rect(tx, y, maxW, TABS_H);
    c.clip();
    c.font = '500 19px "Inter", system-ui, sans-serif';
    c.fillStyle = active ? '#1f1f1f' : ink.text;
    c.textBaseline = 'middle';
    c.fillText(title || '', tx, cy + 1);
    const tw = c.measureText(title || '').width;
    if (tw > maxW) {
      const bg = active ? PAGE_BG : stripColor;
      const g = c.createLinearGradient(tx + maxW - 40, 0, tx + maxW, 0);
      g.addColorStop(0, hexA(bg, 0));
      g.addColorStop(1, hexA(bg, 1));
      c.fillStyle = g;
      c.fillRect(tx + maxW - 40, y, 40, TABS_H);
    }
    c.restore();
    // close ×
    const cx = x + w - 26;
    c.strokeStyle = active ? '#444' : ink.text;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(cx - 6.5, cy - 6.5); c.lineTo(cx + 6.5, cy + 6.5);
    c.moveTo(cx + 6.5, cy - 6.5); c.lineTo(cx - 6.5, cy + 6.5);
    c.stroke();
  }

  // ---------- top area: left empty for the video added later in Edits ----------
  drawTop(o) {
    const c = this.ctx;
    c.fillStyle = o.topColor || '#000000';
    c.fillRect(0, 0, W, TOP);
  }
}

function docIcon(c, x, y) {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#3b7de9';
  c.beginPath();
  c.moveTo(3, 0); c.lineTo(14, 0); c.lineTo(20, 6); c.lineTo(20, 24); c.lineTo(3, 24); c.closePath();
  c.fill();
  c.fillStyle = '#a9c6f7';
  c.beginPath(); c.moveTo(14, 0); c.lineTo(20, 6); c.lineTo(14, 6); c.closePath(); c.fill();
  c.fillStyle = '#fff';
  c.fillRect(7, 11, 9, 1.8); c.fillRect(7, 14.6, 9, 1.8); c.fillRect(7, 18.2, 6, 1.8);
  c.restore();
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// readable text and separator colors for any strip color
function shade(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(x => x + x).join('') : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.55
    ? { text: `rgb(${r * 0.18 | 0},${g * 0.2 | 0},${b * 0.22 | 0})`, sep: `rgba(0,0,0,0.18)` }
    : { text: '#f1f1f1', sep: 'rgba(255,255,255,0.25)' };
}
