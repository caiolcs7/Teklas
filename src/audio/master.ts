import type { Tone } from '../core/types';
import { Limiter } from './limiter';
import { Reverb } from './reverb';

/** Biquad estéreo com coeficientes interpolados: mudar o timbre tocando não estala. */
class Biquad {
  private c = new Float64Array([1, 0, 0, 0, 0]); private t = new Float64Array([1, 0, 0, 0, 0]);
  private l1 = 0; private l2 = 0; private r1 = 0; private r2 = 0;
  constructor(private sr: number, private kind: 'hp' | 'ls' | 'pk' | 'hs', private f: number, private q: number) {}
  set(gainDb: number, snap: boolean): void {
    const w = (2 * Math.PI * this.f) / this.sr, cs = Math.cos(w), al = Math.sin(w) / (2 * this.q), A = 10 ** (gainDb / 40), sq = 2 * Math.sqrt(A) * al;
    let b0, b1, b2, a0, a1, a2;
    if (this.kind === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (this.kind === 'pk') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    else {
      const k = this.kind === 'ls' ? 1 : -1;
      b0 = A * (A + 1 - k * (A - 1) * cs + sq); b1 = 2 * k * A * (A - 1 - k * (A + 1) * cs); b2 = A * (A + 1 - k * (A - 1) * cs - sq);
      a0 = A + 1 + k * (A - 1) * cs + sq; a1 = -2 * k * (A - 1 + k * (A + 1) * cs); a2 = A + 1 + k * (A - 1) * cs - sq;
    }
    this.t.set([b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]);
    if (snap) this.c.set(this.t);
  }
  /** aproxima os coeficientes do alvo amostra a amostra enquanto mudam; parado, usa o laço direto */
  run(l: Float32Array, r: Float32Array): void {
    const { c, t } = this;
    let far = 0; for (let i = 0; i < 5; i++) far += Math.abs(t[i] - c[i]);
    let b0 = c[0], b1 = c[1], b2 = c[2], a1 = c[3], a2 = c[4];
    let { l1, l2, r1, r2 } = this;
    const mv = far > 1e-7, k = 1 / (0.03 * this.sr);
    if (!mv && far) c.set(t);
    for (let i = 0; i < l.length; i++) {
      if (mv) { b0 += (t[0] - b0) * k; b1 += (t[1] - b1) * k; b2 += (t[2] - b2) * k; a1 += (t[3] - a1) * k; a2 += (t[4] - a2) * k; }
      const x = l[i], y = b0 * x + l1; l1 = b1 * x - a1 * y + l2; l2 = b2 * x - a2 * y; l[i] = y;
      const u = r[i], v = b0 * u + r1; r1 = b1 * u - a1 * v + r2; r2 = b2 * u - a2 * v; r[i] = v;
    }
    if (mv) { c[0] = b0; c[1] = b1; c[2] = b2; c[3] = a1; c[4] = a2; }
    this.l1 = Math.abs(l1) < 1e-20 ? 0 : l1; this.l2 = Math.abs(l2) < 1e-20 ? 0 : l2; this.r1 = Math.abs(r1) < 1e-20 ? 0 : r1; this.r2 = Math.abs(r2) < 1e-20 ? 0 : r2;
  }
}

/** Master do piano: equalização, cola (compressor suave), ambiência e limiter. Sem look-ahead: atraso zero. */
export class Master {
  mono = false;
  asleep = true;
  private hp: Biquad; private body: Biquad; private mud: Biquad; private pres: Biquad; private air: Biquad;
  private rev: Reverb; private lim: Limiter;
  private wet = 0; private wetT = 0; private comp = 0; private compT = 0; private env = 0; private quiet = 0;
  private atk: number; private rel: number;

  constructor(private sr: number) {
    this.hp = new Biquad(sr, 'hp', 27, 0.707); this.body = new Biquad(sr, 'ls', 170, 0.707); this.mud = new Biquad(sr, 'pk', 310, 0.9);
    this.pres = new Biquad(sr, 'pk', 2800, 0.6); this.air = new Biquad(sr, 'hs', 5000, 0.707);
    this.rev = new Reverb(sr); this.lim = new Limiter(sr);
    this.atk = 1 - Math.exp(-1 / (0.012 * sr)); this.rel = 1 - Math.exp(-1 / (0.18 * sr));
  }

  setTone(t: Tone, snap = false): void {
    this.hp.set(0, snap);
    this.body.set(t.body * 5, snap);
    this.mud.set(MUD_DB + Math.min(0, t.body) * 1.5, snap);
    this.pres.set(PRES_DB + t.bright * 3, snap);
    this.air.set(AIR_DB + t.bright * 5, snap);
    this.wetT = t.room ** 1.5 * 0.9; this.compT = t.comp;
    this.rev.set(t.size);
    if (snap) { this.wet = this.wetT; this.comp = this.compT; }
  }

  process(l: Float32Array, r: Float32Array): void {
    const n = l.length;
    let peak = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(l[i]) + Math.abs(r[i]); if (a > peak) peak = a; }
    if (this.asleep) { if (peak === 0) return; this.asleep = false; }
    this.hp.run(l, r); this.body.run(l, r); this.mud.run(l, r); this.pres.run(l, r); this.air.run(l, r);
    const c0 = this.comp; this.comp += (this.compT - this.comp) * 0.05; const dc = (this.comp - c0) / n;
    const w0 = this.wet; this.wet += (this.wetT - this.wet) * 0.05; const dw = (this.wet - w0) / n;
    // compressor 2:1 estéreo ligado, joelho largo, com compensação: aproxima o fraco do forte sem achatar o ataque
    let c = c0, env = this.env, tail = 0, w = w0;
    const rev = this.rev, mono = this.mono;
    for (let i = 0; i < n; i++) {
      let a = l[i], b = r[i];
      const p = a * a + b * b; env += (p - env) * (p > env ? this.atk : this.rel);
      c += dc; const g = (1 + c * MAKEUP) / Math.sqrt(1 + env * c * COMP_K);
      a *= g; b *= g;
      rev.tick(a, b); w += dw;
      a += rev.outL * w; b += rev.outR * w;
      const q = Math.abs(rev.outL) + Math.abs(rev.outR); if (q > tail) tail = q;
      if (mono) a = b = (a + b) * 0.5;
      l[i] = a; r[i] = b;
    }
    this.env = env < 1e-20 ? 0 : env;
    this.lim.process(l, r);
    // silêncio por 0,5 s: dorme (sem gasto de bateria)
    if (peak < 1e-6 && tail < 1e-5) { this.quiet += n; if (this.quiet > this.sr / 2) { this.asleep = true; this.quiet = 0; this.rev.clear(); } } else this.quiet = 0;
  }
}

// Ajuste de fábrica, definido a partir das medições (tools/measure-mix.ts)
const MUD_DB = -2.5, PRES_DB = 2.5, AIR_DB = 8, MAKEUP = 0.35, COMP_K = 10;
