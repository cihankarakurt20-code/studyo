// The editor's formatting toolbar, drawn on the canvas above the page.
// Generic icons drawn with simple paths; it runs off the right edge like a real narrow window.
import { W, TOOL_H } from './layout.js';

const INK = '#444746';
const PILL = '#EDF2FA';
const SEP = '#C4C7C5';

const FONT_LABEL = { Tinos: 'Times ...', Arimo: 'Arial', Cousine: 'Courier ...', Gelasio: 'Gelasio' };

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function line(c, pts) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.stroke();
}

function caret(c, x, cy) {
  c.beginPath();
  c.moveTo(x, cy - 2.5); c.lineTo(x + 9, cy - 2.5); c.lineTo(x + 4.5, cy + 2.5); c.closePath();
  c.fill();
  return 9;
}

function lines(c, x, cy, widths, gap = 5.5) {
  const top = cy - ((widths.length - 1) * gap) / 2;
  widths.forEach((w, i) => line(c, [x, top + i * gap, x + w, top + i * gap]));
}

// ---- icons: each draws at x (left) around center line cy and returns its width ----
const ICONS = {
  paint(c, x, cy) {
    rr(c, x, cy - 10, 15, 8, 2); c.stroke();
    line(c, [x + 15, cy - 6, x + 18, cy - 6, x + 18, cy + 0, x + 8, cy + 0, x + 8, cy + 3]);
    c.fillRect(x + 6, cy + 3, 4, 8);
    return 20;
  },
  minus(c, x, cy) { line(c, [x, cy, x + 13, cy]); return 13; },
  plus(c, x, cy) { line(c, [x, cy, x + 14, cy]); line(c, [x + 7, cy - 7, x + 7, cy + 7]); return 14; },
  highlight(c, x, cy) {
    c.save(); c.translate(x + 10, cy - 1); c.rotate(Math.PI / 4);
    rr(c, -3.5, -10, 7, 14, 1.5); c.stroke();
    line(c, [-3.5, 4, 0, 9, 3.5, 4]);
    c.restore();
    c.fillRect(x + 1, cy + 9, 6, 2);
    return 20;
  },
  link(c, x, cy) {
    rr(c, x, cy - 5.5, 12, 11, 5.5); c.stroke();
    rr(c, x + 10, cy - 5.5, 12, 11, 5.5); c.stroke();
    return 22;
  },
  comment(c, x, cy) {
    rr(c, x, cy - 10, 19, 16, 2.5); c.stroke();
    line(c, [x + 4, cy + 6, x + 4, cy + 10, x + 8, cy + 6]);
    line(c, [x + 9.5, cy - 6, x + 9.5, cy + 2]); line(c, [x + 5.5, cy - 2, x + 13.5, cy - 2]);
    return 19;
  },
  image(c, x, cy) {
    rr(c, x, cy - 9.5, 19, 19, 2.5); c.stroke();
    line(c, [x + 3, cy + 6, x + 8, cy, x + 11, cy + 3.5, x + 13.5, cy + 1, x + 16.5, cy + 6]);
    return 19;
  },
  alignLeft(c, x, cy) { lines(c, x, cy, [18, 12, 18, 12]); return 18; },
  lineSpacing(c, x, cy) {
    line(c, [x + 3.5, cy - 9, x + 3.5, cy + 9]);
    line(c, [x, cy - 5.5, x + 3.5, cy - 9, x + 7, cy - 5.5]);
    line(c, [x, cy + 5.5, x + 3.5, cy + 9, x + 7, cy + 5.5]);
    lines(c, x + 10, cy, [9, 9, 9], 6);
    return 19;
  },
  checklist(c, x, cy) {
    line(c, [x, cy - 5, x + 2.5, cy - 2.5, x + 6.5, cy - 7.5]);
    line(c, [x, cy + 5.5, x + 2.5, cy + 8, x + 6.5, cy + 3]);
    line(c, [x + 10, cy - 5, x + 19, cy - 5]); line(c, [x + 10, cy + 5.5, x + 19, cy + 5.5]);
    return 19;
  },
  bullets(c, x, cy) {
    [-6, 0, 6].forEach((d) => { c.beginPath(); c.arc(x + 2, cy + d, 1.8, 0, Math.PI * 2); c.fill(); });
    lines(c, x + 7, cy, [12, 12, 12], 6);
    return 19;
  },
  numbered(c, x, cy) {
    c.save();
    c.font = '600 7.5px "Inter", sans-serif';
    c.textBaseline = 'middle';
    ['1', '2', '3'].forEach((n, i) => c.fillText(n, x, cy - 6 + i * 6));
    c.restore();
    lines(c, x + 7, cy, [12, 12, 12], 6);
    return 19;
  },
  indent(c, x, cy) {
    lines(c, x, cy, [18, 10, 10, 18], 5);
    line(c, [x + 5, cy - 4, x + 1, cy, x + 5, cy + 4]);
    return 18;
  },
};

export function drawToolbar(c, y, { font, pt, bg }) {
  c.save();
  c.fillStyle = bg;
  c.fillRect(0, y, W, TOOL_H);
  const ph = 42, py = y + (TOOL_H - ph) / 2;
  c.fillStyle = PILL;
  rr(c, 14, py, W + 60, ph, ph / 2);
  c.fill();
  c.beginPath();
  c.rect(0, y, W, TOOL_H);
  c.clip();

  const cy = y + TOOL_H / 2;
  c.strokeStyle = INK;
  c.fillStyle = INK;
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.textBaseline = 'middle';
  let x = 34;

  const text = (s, f = '400 17px "Inter", sans-serif', pad = 0) => {
    c.font = f;
    c.fillText(s, x, cy + 1);
    x += c.measureText(s).width + pad;
  };
  const sep = () => { x += 12; c.fillStyle = SEP; c.fillRect(x, cy - 11, 1.5, 22); c.fillStyle = INK; x += 13; };
  const icon = (name, gap = 22) => { x += ICONS[name](c, x, cy) + gap; };
  const drop = (gap = 18) => { x += 7; x += caret(c, x, cy) + gap; };

  icon('paint', 22);
  text('100%'); drop(10);
  sep();
  text('Normal text'); drop(10);
  sep();
  text(FONT_LABEL[String(font).split(':')[0]] || 'Times ...'); drop(10);
  sep();
  icon('minus', 10);
  c.font = '400 17px "Inter", sans-serif';
  const label = String(+pt || 13).replace('.', ',');
  c.lineWidth = 1.4;
  rr(c, x, cy - 15, 36, 30, 5); c.stroke();
  c.lineWidth = 2;
  c.textAlign = 'center';
  c.fillText(label, x + 18, cy + 1);
  c.textAlign = 'left';
  x += 36 + 10;
  icon('plus', 4);
  sep();
  text('B', '700 19px "Arimo", sans-serif', 22);
  text('I', 'italic 400 21px "Tinos", serif', 20);
  const ux = x; text('U', '400 18px "Arimo", sans-serif', 20); c.fillRect(ux, cy + 10, 13, 1.8);
  const ax = x; text('A', '400 18px "Arimo", sans-serif', 18); c.fillStyle = '#000'; c.fillRect(ax - 2, cy + 10, 17, 3.5); c.fillStyle = INK;
  icon('highlight', 14);
  sep();
  icon('link', 20); icon('comment', 20); icon('image', 14);
  sep();
  icon('alignLeft', 0); drop(16);
  icon('lineSpacing', 18);
  icon('checklist', 0); drop(16);
  icon('bullets', 0); drop(16);
  icon('numbered', 0); drop(16);
  icon('indent', 18);
  c.restore();
}
