// Records typing in a textarea as a list of edits with timestamps.
// Each op: { t: seconds since the first keystroke, p: position, n: deleted chars, s: inserted text }

export class TypingRecorder {
  constructor(textarea, onTick) {
    this.ta = textarea;
    this.onTick = onTick || (() => {});
    this.active = false;
    this.ta.addEventListener('input', () => this.onInput());
  }

  start() {
    this.ops = [];
    this.prev = '';
    this.t0 = null;
    this.ta.value = '';
    this.active = true;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.onTick(this.elapsed()), 250);
    setTimeout(() => this.ta.focus(), 50);
  }

  elapsed() {
    return this.t0 === null ? 0 : (performance.now() - this.t0) / 1000;
  }

  stop() {
    this.active = false;
    clearInterval(this.timer);
    return { ops: this.ops, text: this.ta.value, seconds: this.elapsed() };
  }

  onInput() {
    if (!this.active) return;
    const now = performance.now();
    if (this.t0 === null) this.t0 = now;
    const t = (now - this.t0) / 1000;
    const prev = this.prev;
    const v = this.ta.value;
    const caret = this.ta.selectionEnd;
    const diff = v.length - prev.length;
    let op = null;

    // try to read the edit from the caret position first (stable with repeated letters)
    if (diff > 0) {
      const p = caret - diff;
      if (p >= 0 && v.slice(0, p) === prev.slice(0, p) && v.slice(caret) === prev.slice(p)) {
        op = { t, p, n: 0, s: v.slice(p, caret) };
      }
    } else if (diff < 0) {
      const p = caret, n = -diff;
      if (prev.slice(0, p) === v.slice(0, p) && prev.slice(p + n) === v.slice(p)) {
        op = { t, p, n, s: '' };
      }
    }
    if (!op) {
      let a = 0;
      const max = Math.min(prev.length, v.length);
      while (a < max && prev[a] === v[a]) a++;
      let b = 0;
      while (b < max - a && prev[prev.length - 1 - b] === v[v.length - 1 - b]) b++;
      op = { t, p: a, n: prev.length - a - b, s: v.slice(a, v.length - b) };
    }
    if (op.n || op.s) this.ops.push(op);
    this.prev = v;
  }
}
