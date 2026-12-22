import type { SpaceType } from '../core/types';

/**
 * Reverb estéreo: reflexões iniciais, difusores por canal e rede de 8 atrasos (matriz de Hadamard) com
 * abafamento, corte de graves e modulação por linha. Cada ambiente é um conjunto próprio de parâmetros.
 */
const LEN = [1123, 1381, 1669, 1913, 2239, 2473, 2797, 3163];
const DIFF = [[131, 191, 317, 463], [149, 211, 293, 431]];
const ER = [[0.0043, 0.0215, 0.0225, 0.0268, 0.0298, 0.0458], [0.0053, 0.0118, 0.0239, 0.0321, 0.0377, 0.0483]];
const ERG = [0.84, 0.5, 0.49, 0.38, 0.35, 0.27];
const TINY = 1e-18;

type Room = { scale: number; pre: number; er: number; hi: number; lo: number; mod: number; t0: number; t1: number; diff: number; shim: number; gain: number };
/** scale: tamanho; pre: pré-atraso (s); er: reflexões; hi/lo: cortes (Hz); t0–t1: faixa do decaimento (s) */
export const ROOMS: Record<SpaceType, Room> = {
  estudio: { scale: 0.42, pre: 0.003, er: 0.9, hi: 6500, lo: 180, mod: 2, t0: 0.25, t1: 1, diff: 0.6, shim: 0, gain: 1.15 },
  sala: { scale: 0.7, pre: 0.01, er: 0.6, hi: 6000, lo: 160, mod: 4, t0: 0.6, t1: 2.2, diff: 0.65, shim: 0, gain: 1 },
  teatro: { scale: 1, pre: 0.022, er: 0.35, hi: 5200, lo: 170, mod: 6, t0: 1.2, t1: 4, diff: 0.7, shim: 0, gain: 0.95 },
  placa: { scale: 0.62, pre: 0.001, er: 0, hi: 10500, lo: 260, mod: 5, t0: 0.8, t1: 4, diff: 0.75, shim: 0, gain: 0.9 },
  igreja: { scale: 1.25, pre: 0.032, er: 0.3, hi: 4300, lo: 190, mod: 7, t0: 1.8, t1: 6, diff: 0.7, shim: 0, gain: 0.95 },
  catedral: { scale: 1.6, pre: 0.045, er: 0.15, hi: 3600, lo: 220, mod: 9, t0: 4, t1: 12, diff: 0.75, shim: 0, gain: 0.9 },
  celeste: { scale: 1.4, pre: 0.03, er: 0, hi: 7500, lo: 300, mod: 9, t0: 3, t1: 11, diff: 0.75, shim: 0.55, gain: 0.85 },
};

export class Reverb {
  outL = 0; outR = 0;
  private d: Float32Array[]; private n = new Int32Array(8); private w = 0; private mask: number;
  private g = new Float64Array(8); private gT = new Float64Array(8); private lp = new Float64Array(8); private hp = new Float64Array(8); private x = new Float64Array(8);
  private a: Float32Array[]; private an: number[]; private pl: Float32Array; private pr: Float32Array; private e: Int32Array[]; private preN = 0;
  private ph = 0; private m = new Float64Array(4); private kh = 0; private kl = 0; private r: Room;
  private sh: Float32Array; private sp = 0; private shLp = 0;

  constructor(private sr: number, readonly type: SpaceType) {
    const k = sr / 48000, size = k > 1.3 ? 16384 : 8192, r = (this.r = ROOMS[type]); this.mask = size - 1;
    LEN.forEach((v, i) => (this.n[i] = Math.round(v * k * r.scale)));
    this.an = DIFF.flat().map((v) => Math.round(v * k)); this.d = LEN.map(() => new Float32Array(size)); this.a = this.an.map(() => new Float32Array(size));
    this.pl = new Float32Array(size); this.pr = new Float32Array(size); this.sh = new Float32Array(size);
    this.preN = Math.round(r.pre * sr); this.e = ER.map((c) => Int32Array.from(c, (t) => Math.round(t * sr * Math.min(1.3, r.scale + 0.25))));
    this.kh = 1 - Math.exp((-2 * Math.PI * r.hi) / sr); this.kl = 1 - Math.exp((-2 * Math.PI * r.lo) / sr); this.set(0.5); this.g.set(this.gT);
  }
  /** decaimento 0..1 dentro da faixa do ambiente */
  set(decay: number): void { const { t0, t1 } = this.r, t60 = t0 * (t1 / t0) ** decay; for (let i = 0; i < 8; i++) this.gT[i] = 10 ** ((-3 * this.n[i]) / (t60 * this.sr)) / Math.SQRT2 / 2; }

  tick(l: number, r: number): void {
    const { mask: m, w, d, n, x, lp, hp, g, a, an, kh, kl } = this, c = this.r;
    if ((w & 31) === 0) { this.ph += (2 * Math.PI * 32) / this.sr; for (let i = 0; i < 4; i++) this.m[i] = c.mod * (1 + Math.sin(this.ph * (0.37 + i * 0.21) + i * 1.7)) + 1; for (let i = 0; i < 8; i++) g[i] += (this.gT[i] - g[i]) * 0.01; }
    this.pl[w] = l + TINY; this.pr[w] = r + TINY;
    let eL = 0, eR = 0; const p0 = w - this.preN;
    if (c.er) { const q = this.e[0], z = this.e[1]; for (let i = 0; i < 6; i++) { eL += ERG[i] * this.pl[(p0 - q[i]) & m]; eR += ERG[i] * this.pr[(p0 - z[i]) & m]; } }
    let sl = this.pl[p0 & m], sr = this.pr[p0 & m];
    if (c.shim) { // oitava acima realimentada: duas cabeças de leitura em velocidade dupla, com crossfade
      const W = 4096, p = this.sp, q = (p + W / 2) % W, u = 0.5 - 0.5 * Math.cos((2 * Math.PI * p) / W);
      const v = this.sh[(w - (W - p) - 2) & m] * u + this.sh[(w - (W - q) - 2) & m] * (1 - u); this.sp = (p + 1) % W; this.shLp += (v - this.shLp) * 0.45; sl += this.shLp * c.shim; sr += this.shLp * c.shim;
    }
    for (let i = 0; i < 4; i++) { const b = a[i], z = b[(w - an[i]) & m], v = sl - z * c.diff; b[w] = v; sl = z + v * c.diff; }
    for (let i = 4; i < 8; i++) { const b = a[i], z = b[(w - an[i]) & m], v = sr - z * c.diff; b[w] = v; sr = z + v * c.diff; }
    let oL = 0, oR = 0;
    for (let i = 0; i < 8; i++) {
      const b = d[i]; let y: number;
      if (i & 1) { const t = n[i] + this.m[i >> 1], k = t | 0, f = t - k; y = b[(w - k) & m] * (1 - f) + b[(w - k - 1) & m] * f; } else y = b[(w - n[i]) & m];
      lp[i] += (y - lp[i]) * kh; hp[i] += (lp[i] - hp[i]) * kl; const o = lp[i] - hp[i]; x[i] = o * g[i] * 2;
      const tap = b[(w - ((n[i] * 0.41) | 0)) & m]; // segunda tomada em cada linha: cauda mais densa
      if (i & 1) { oR += i & 2 ? -o : o; oL += i & 4 ? -tap * 0.5 : tap * 0.5; } else { oL += i & 2 ? -o : o; oR += i & 4 ? tap * 0.5 : -tap * 0.5; }
    }
    for (let s = 1; s < 8; s <<= 1) for (let i = 0; i < 8; i++) if (!(i & s)) { const p = x[i], q = x[i + s]; x[i] = p + q; x[i + s] = p - q; }
    for (let i = 0; i < 8; i++) d[i][w] = x[i] * 0.5 + (i & 1 ? sr : sl) * (i & 2 ? -0.35 : 0.35);
    if (c.shim) this.sh[w] = (oL + oR) * 0.3;
    this.outL = (oL * 0.62 + eL * c.er * 0.6) * c.gain; this.outR = (oR * 0.62 + eR * c.er * 0.6) * c.gain; this.w = (w + 1) & m;
  }
}
