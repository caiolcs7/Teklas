import type { LayerFx } from '../core/types';
import { BEATS } from '../core/preset';
import { Held } from './level';
const TAU = 2 * Math.PI;

/** Base dos insertos: ligar, desligar e mudar o MIX deslizam em 20 ms, sem estalo. */
abstract class Insert {
  protected mix = 0; protected mixT = 0; protected w = 0; private wait = 0;
  constructor(protected sr: number, private fill = 0) {}
  protected set(on: boolean, mix: number, snap: boolean): void { if (on && this.mix === 0 && this.mixT === 0) this.wait = snap ? 0 : this.fill; this.mixT = on ? mix : 0; if (snap) this.mix = this.mixT; }
  process(L: Float32Array, R: Float32Array): void {
    if (this.mix === 0 && this.mixT === 0) return; const k = 1 / (0.02 * this.sr);
    for (let i = 0; i < L.length; i++) {
      const a = L[i], b = R[i]; this.tick(a, b); if (this.wait > 0) { this.wait--; continue; }
      if (this.mix !== this.mixT) this.mix = this.mix < this.mixT ? Math.min(this.mixT, this.mix + k) : Math.max(this.mixT, this.mix - k);
      const d = this.dry(this.mix); L[i] = a * d + this.x * this.mix; R[i] = b * d + this.y * this.mix;
    }
  }
  protected x = 0; protected y = 0;
  protected dry(m: number): number { return 1 - m; }
  protected abstract tick(a: number, b: number): void;
}
const rd = (b: Float32Array, p: number, M: number) => { const k = Math.floor(p), f = p - k; return b[k & M] * (1 - f) + b[(k + 1) & M] * f; };

/** Chorus estéreo de 4 vozes (fases em quadratura). RATE 0,1–4 Hz. */
export class Chorus extends Insert {
  private l = new Float32Array(4096); private r = new Float32Array(4096); private p = 0; private rate = 1; private depth = 0.5;
  constructor(sr: number) { super(sr, sr * 0.03); }
  cfg(c: LayerFx['chorus'], snap: boolean): void { this.rate = 0.1 * 40 ** c.rate; this.depth = c.depth; this.set(c.on, c.mix, snap); }
  protected override dry(m: number): number { return 1 - m * 0.45; }
  protected tick(a: number, b: number): void {
    const M = 4095, { l, r, w, sr } = this; l[w & M] = a; r[w & M] = b; this.p += (TAU * this.rate) / sr; if (this.p > TAU) this.p -= TAU;
    const e = sr * 0.0032 * this.depth, c = sr * 0.0095, s = Math.sin(this.p), t = Math.cos(this.p);
    this.x = (rd(l, w - c - e * s, M) + rd(r, w - c * 1.37 + e * t, M)) * 0.72; this.y = (rd(r, w - c * 1.16 + e * s, M) + rd(l, w - c * 1.6 - e * t, M)) * 0.72; this.w++;
  }
}
/** Phaser de 6 estágios. RATE 0,05–5 Hz, com FEEDBACK. */
export class Phaser extends Insert {
  private z = new Float64Array(12); private p = 0; private rate = 0.3; private depth = 0.6; private fb = 0.4; private fL = 0; private fR = 0; private k0 = 0; private k1 = 0;
  cfg(c: LayerFx['phaser'], snap: boolean): void { this.rate = 0.05 * 100 ** c.rate; this.depth = c.depth; this.fb = c.feedback * 0.85; this.set(c.on, c.mix, snap); }
  protected override dry(m: number): number { return 1 - m * 0.5; }
  protected tick(a: number, b: number): void {
    if ((this.w++ & 7) === 0) { this.p += (TAU * this.rate * 8) / this.sr; if (this.p > TAU) this.p -= TAU; const g = (q: number) => { const t = Math.tan((Math.PI * 260 * 14 ** (0.5 + 0.5 * this.depth * Math.sin(q))) / this.sr); return (t - 1) / (t + 1); }; this.k0 = g(this.p); this.k1 = g(this.p + 1.1); }
    const run = (x: number, o: number, k: number) => { for (let j = 0; j < 6; j++) { const y = k * x + this.z[o + j]; this.z[o + j] = x - k * y; x = y; } return x; };
    this.fL = run(a + this.fL * this.fb, 0, this.k0) + 1e-20; this.fR = run(b + this.fR * this.fb, 6, this.k1) + 1e-20; this.x = (this.fL + a) * 0.5; this.y = (this.fR + b) * 0.5;
  }
}
/** Tremolo. SPREAD leva do volume (mono) ao auto-pan (estéreo). RATE 0,5–12 Hz. */
export class Tremolo extends Insert {
  private p = 0; private rate = 5; private depth = 0.5; private spread = 0;
  cfg(c: LayerFx['tremolo'], snap: boolean): void { this.rate = 0.5 * 24 ** c.rate; this.depth = c.depth; this.spread = c.spread; this.set(c.on, 1, snap); }
  protected tick(a: number, b: number): void { this.p += (TAU * this.rate) / this.sr; if (this.p > TAU) this.p -= TAU; const d = this.depth * 0.5; this.x = a * (1 - d + d * Math.sin(this.p)) * (1 + d * 0.5); this.y = b * (1 - d + d * Math.sin(this.p + Math.PI * this.spread)) * (1 + d * 0.5); }
}
/** Caixa giratória: corneta e tambor com inércias próprias; a aceleração faz parte do som. */
export class Rotary extends Insert {
  private h = new Float32Array(2048); private d = new Float32Array(2048); private p = 0; private q = 0; private horn = 0.8; private drum = 0.7; private lo = 0; private lo2 = 0; private fast = false;
  constructor(sr: number) { super(sr, sr * 0.02); }
  cfg(c: LayerFx['rotary'], snap: boolean): void { this.fast = c.fast; if (snap) { this.horn = c.fast ? 6.7 : 0.8; this.drum = c.fast ? 5.8 : 0.7; } this.set(c.on, c.mix, snap); }
  protected tick(a: number, b: number): void {
    const M = 2047, { sr, h, d, w, fast } = this; this.horn += (((fast ? 6.7 : 0.8) - this.horn) * (fast ? 1.1 : 0.7)) / sr; this.drum += (((fast ? 5.8 : 0.7) - this.drum) * (fast ? 0.35 : 0.25)) / sr;
    this.p += (TAU * this.horn) / sr; if (this.p > TAU) this.p -= TAU; this.q += (TAU * this.drum) / sr; if (this.q > TAU) this.q -= TAU;
    const m = (a + b) * 0.5; this.lo += (m - this.lo) * 0.1; this.lo2 += (this.lo - this.lo2) * 0.1; d[w & M] = this.lo2; h[w & M] = m - this.lo2;
    const e = sr * 0.0005, c = sr * 0.0011, x = Math.cos(this.p), y = Math.cos(this.p + 2), u = Math.cos(-this.q), v = Math.cos(1.6 - this.q), r1 = rd(h, w - sr * 0.0057 + e * y, M) * 0.25, r2 = rd(h, w - sr * 0.0071 + e * x, M) * 0.25;
    this.x = rd(h, w - c - e * (1 - x), M) * (0.72 + 0.4 * x) * 1.2 + r1 + rd(d, w - c - e * 0.6 * (1 - u), M) * (1 + 0.24 * u); this.y = rd(h, w - c - e * (1 - y), M) * (0.72 + 0.4 * y) * 1.2 + r2 + rd(d, w - c - e * 0.6 * (1 - v), M) * (1 + 0.24 * v); this.w++;
  }
}
/** Meia-banda IIR de duas fases: sobe e desce a taxa sem atraso audível. */
class Half {
  private z: Float64Array; private o: Float64Array; e = 0; d = 0;
  constructor(private a: number[], private b: number[]) { const n = (a.length + b.length) * 2; this.z = new Float64Array(n); this.o = new Float64Array(n); }
  private path(x: number, c: number[], at: number): number { const { z, o } = this; for (let k = 0; k < c.length; k++) { const j = at + k, y = c[k] * (x - o[j]) + z[j]; z[j] = x; o[j] = y; x = y; } return x; }
  up(x: number): void { this.e = this.path(x, this.a, 0); this.d = this.path(x, this.b, this.a.length); }
  down(e: number, d: number): number { const n = this.a.length + this.b.length; return 0.5 * (this.path(d, this.a, n) + this.path(e, this.b, n + this.a.length)); }
}
const HA = [0.07711507983241622, 0.4820706250610472, 0.7968204713315797, 0.9412514277740471], HB = [0.2659685265210946, 0.6651041532634957, 0.8841015085506159, 0.9820054141886075];
const QA = [0.12073211751675449, 0.6632020224193995], QB = [0.3903621872345006, 0.890786832653497];
const BIAS = 0.16, REST = BIAS / Math.sqrt(1 + BIAS * BIAS);
/** Drive: válvula que fica limpa no toque fraco e satura aos poucos no forte. Trabalha a 4x a taxa: sem aspereza digital. */
export class Drive extends Insert {
  private g = 1; private c = 1; private tone = 0.3; private hx = 0; private hy = 0; private t = new Float64Array(4); private dx = 0; private dy = 0; private hk: number;
  private l1 = new Half(HA, HB); private l2 = new Half(QA, QB); private r1 = new Half(HA, HB); private r2 = new Half(QA, QB);
  constructor(sr: number) { super(sr); this.hk = 1 - Math.exp((-TAU * 90) / sr); }
  cfg(c: LayerFx['drive'], snap: boolean): void { this.g = 1.2 * 50 ** c.drive; this.c = 1.5 / this.g ** 0.66; this.tone = 1 - Math.exp((-TAU * 1400 * 8 ** c.tone) / this.sr); this.set(c.on, c.mix, snap); }
  private sh(x: number): number { x = x * this.g + BIAS; return x / Math.sqrt(1 + x * x) - REST; }
  private over(x: number, a: Half, b: Half): number { a.up(x); const p = a.e, q = a.d; b.up(p); const u = b.down(this.sh(b.e), this.sh(b.d)); b.up(q); return a.down(u, b.down(this.sh(b.e), this.sh(b.d))); }
  protected tick(a: number, b: number): void {
    // o grave entra um pouco mais limpo que o resto: não embola
    this.hx += (a - this.hx) * this.hk; this.hy += (b - this.hy) * this.hk; let x = this.over(a - this.hx * 0.5, this.l1, this.l2) * this.c, y = this.over(b - this.hy * 0.5, this.r1, this.r2) * this.c;
    this.dx += (x - this.dx) * 0.0015; this.dy += (y - this.dy) * 0.0015; x -= this.dx; y -= this.dy; const { t, tone: k } = this; t[0] += (x - t[0]) * k; t[1] += (t[0] - t[1]) * k; t[2] += (y - t[2]) * k; t[3] += (t[2] - t[3]) * k; this.x = t[1]; this.y = t[3];
  }
}
/** Compressor do canal: um botão, do discreto ao colado. */
export class Comp extends Insert {
  private e = 0; private e2 = 0; private k = 0; private m = 1; private at: number; private rt: number; private held: Held;
  constructor(sr: number) { super(sr); this.held = new Held(sr, 0.06); this.at = 1 - Math.exp(-1 / (0.015 * sr)); this.rt = 1 - Math.exp(-1 / (0.5 * sr)); }
  cfg(c: LayerFx['comp'], snap: boolean): void { this.k = 4 + c.amount * 55; this.m = 1 + c.amount * 1.7; this.set(c.on, 1, snap); }
  protected tick(a: number, b: number): void { const p = this.held.tick(a * a + b * b); this.e += (p - this.e) * (p > this.e ? this.at : this.rt) + 1e-24; this.e2 += (this.e - this.e2) * this.at; const g = this.m / Math.sqrt(1 + this.e2 * this.k); this.x = a * g; this.y = b * g; }
}
/** Auto-Wah: filtro ressonante que abre com a força do toque. SENS = quanto abre, PEAK = ressonância. */
export class Wah extends Insert {
  private e = 0; private sens = 0.5; private k = 0.4; private a1 = 0; private a2 = 0; private a3 = 0; private z = new Float64Array(4); private atk: number; private rel: number;
  constructor(sr: number) { super(sr); this.atk = 1 - Math.exp(-1 / (0.006 * sr)); this.rel = 1 - Math.exp(-1 / (0.16 * sr)); }
  cfg(c: LayerFx['wah'], snap: boolean): void { this.sens = c.sens; this.k = 1 / (1.2 * 5 ** c.peak); this.set(c.on, c.mix, snap); }
  protected tick(a: number, b: number): void {
    const p = Math.max(Math.abs(a), Math.abs(b)); this.e += (p - this.e) * (p > this.e ? this.atk : this.rel); const { z, k } = this;
    if ((this.w++ & 7) === 0) { const v = Math.min(1, this.e * (1.5 + 9 * this.sens)), g = Math.tan((Math.PI * 330 * 2 ** (3.1 * v ** 0.7 * (0.35 + 0.65 * this.sens))) / this.sr); this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
    const run = (x: number, o: number) => { const v3 = x - z[o + 1], v1 = this.a1 * z[o] + this.a2 * v3, v2 = z[o + 1] + this.a2 * z[o] + this.a3 * v3; z[o] = 2 * v1 - z[o] + 1e-20; z[o + 1] = 2 * v2 - z[o + 1]; return v1 * (0.55 + k) + v2 * 0.55; };
    this.x = run(a, 0) * 1.5; this.y = run(b, 2) * 1.5;
  }
}
/** Tape: WOW balança a afinação devagar, AGE arredonda o agudo e engorda o grave. Não satura; o atraso é de 1 a 2 ms. */
export class Tape extends Insert {
  private l = new Float32Array(1024); private r = new Float32Array(1024); private p = 0; private q = 0; private wow = 0.4; private lo = 0.1; private bump = 0; private k = 0.8; private t = new Float64Array(6);
  constructor(sr: number) { super(sr, sr * 0.005); this.lo = 1 - Math.exp((-TAU * 120) / sr); }
  cfg(c: LayerFx['tape'], snap: boolean): void { this.wow = c.wow; this.bump = 0.35 * c.age; this.k = 1 - Math.exp((-TAU * 19000 * 0.22 ** c.age) / this.sr); this.set(c.on, 1, snap); }
  protected tick(a: number, b: number): void {
    const M = 1023, { l, r, w, sr, t, k, bump } = this; l[w & M] = a; r[w & M] = b; this.p += (TAU * 0.63) / sr; if (this.p > TAU) this.p -= TAU; this.q += (TAU * 6.1) / sr; if (this.q > TAU) this.q -= TAU;
    const d = sr * 0.00085 * this.wow, f = sr * 0.00003 * this.wow, s = Math.sin(this.q) * f, c = 2 + d + f; let x = rd(l, w - c - d * Math.sin(this.p) - s, M), y = rd(r, w - c - d * Math.sin(this.p + 0.5) - s, M);
    t[0] += (x - t[0]) * this.lo; t[1] += (y - t[1]) * this.lo; x += t[0] * bump; y += t[1] * bump; t[2] += (x - t[2]) * k; t[3] += (t[2] - t[3]) * k; t[4] += (y - t[4]) * k; t[5] += (t[4] - t[5]) * k; this.x = t[3]; this.y = t[5]; this.w++;
  }
}
/** Pump: volume que respira no tempo da música. A batida começa no primeiro acorde tocado depois do silêncio. */
export class Pump extends Insert {
  private p = 1; private step = 0; private amt = 0.6; private g = 1; private kg: number;
  constructor(sr: number) { super(sr); this.kg = 1 - Math.exp(-1 / (0.004 * sr)); }
  cfg(c: LayerFx['pump'], bpm: number, snap: boolean): void { this.amt = c.amount; this.step = bpm / (60 * BEATS[c.rate] * this.sr); this.set(c.on, 1, snap); }
  private free = false;
  /** o acorde marca o tempo 1 e entra inteiro; a primeira queda vem na batida seguinte */
  restart(): void { this.p = 0; this.free = true; }
  protected tick(a: number, b: number): void {
    this.p += this.step; if (this.p >= 1) { this.p -= 1; this.free = false; } const d = this.free ? 0 : Math.max(0, 1 - this.p / 0.8), t = 1 - this.amt * 0.95 * d * d * (3 - 2 * d); this.g += (t - this.g) * this.kg; const g = this.g * (1 + 0.3 * this.amt); this.x = a * g; this.y = b * g;
  }
}
