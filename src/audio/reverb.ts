import type { ReverbCfg, SpaceType } from '../core/types';

/**
 * Reverb estéreo de 16 linhas (matriz de Hadamard): reflexões iniciais, 4 difusores por canal, abafamento
 * e corte de graves por linha e metade das linhas moduladas. Densidade alta: cauda lisa, sem som metálico.
 */
const LEN = [1049, 1193, 1361, 1543, 1721, 1877, 2017, 2203, 2377, 2551, 2719, 2887, 3049, 3217, 3389, 3557];
const DIFF = [[113, 173, 281, 419], [127, 191, 307, 397]];
const ER = [[0.0043, 0.0115, 0.0193, 0.0268, 0.0341, 0.0458, 0.0561], [0.0053, 0.0098, 0.0179, 0.0239, 0.0377, 0.0483, 0.0597]];
const ERG = [0.8, -0.62, 0.55, 0.46, -0.4, 0.33, 0.26];
type Room = { scale: number; er: number; hi: number; mod: number; t0: number; t1: number; shim: number; gain: number };
/** t0–t1: faixa do DECAY em segundos; hi: brilho natural (Hz) com DAMP no meio */
export const ROOMS: Record<SpaceType, Room> = {
  room: { scale: 0.34, er: 1, hi: 8500, mod: 2, t0: 0.2, t1: 1.4, shim: 0, gain: 1.1 },
  studio: { scale: 0.55, er: 0.7, hi: 9000, mod: 3, t0: 0.4, t1: 2.5, shim: 0, gain: 1 },
  hall: { scale: 1, er: 0.4, hi: 7500, mod: 7, t0: 0.9, t1: 6, shim: 0, gain: 1 },
  plate: { scale: 0.6, er: 0, hi: 14000, mod: 5, t0: 0.6, t1: 5, shim: 0, gain: 0.95 },
  church: { scale: 1.2, er: 0.35, hi: 6000, mod: 8, t0: 1.5, t1: 8, shim: 0, gain: 1 },
  cathedral: { scale: 1.5, er: 0.15, hi: 5200, mod: 11, t0: 3, t1: 16, shim: 0, gain: 0.95 },
  shimmer: { scale: 1.35, er: 0, hi: 10000, mod: 11, t0: 2.5, t1: 14, shim: 0.5, gain: 0.9 },
};
const TINY = 1e-18, L = 16;

export class Reverb {
  outL = 0; outR = 0;
  private d: Float32Array[]; private n = new Int32Array(L); private w = 0; private mask: number; private g = new Float64Array(L); private gT = new Float64Array(L); private lp = new Float64Array(L); private hp = new Float64Array(L); private x = new Float64Array(L); private m = new Float64Array(L);
  private a: Float32Array[]; private an: number[]; private pl: Float32Array; private pr: Float32Array; private pm: number; private e: Int32Array[]; private pre = 0; private preO = 0; private preT = 0; private xf = 1; private ph = 0; private kh = 0.5; private khT = 0.5; private kl = 0.02; private klT = 0.02;
  private sh: Float32Array; private sp = 0; private s1 = 0; private s2 = 0; private r: Room;
  private live = 1; private ice = false;
  /** congela a cauda: as linhas passam a circular sem perda, sem filtro e sem modulação */
  freeze(): void { this.ice = true; this.gT.fill(0.25); this.khT = 1; this.klT = 1 - Math.exp((-2 * Math.PI * 1) / this.sr); }
  constructor(private sr: number, readonly type: SpaceType) {
    const k = sr / 48000, size = k > 1.3 ? 16384 : 8192, r = (this.r = ROOMS[type]); this.mask = size - 1; LEN.forEach((v, i) => (this.n[i] = Math.round(v * k * r.scale)));
    this.an = DIFF.flat().map((v) => Math.round(v * k)); this.d = LEN.map(() => new Float32Array(size)); this.a = this.an.map(() => new Float32Array(1024 * (k > 1.3 ? 4 : 1))); this.pl = new Float32Array(size * 4); this.pr = new Float32Array(size * 4); this.pm = size * 4 - 1; this.sh = new Float32Array(size);
    this.e = ER.map((c) => Int32Array.from(c, (t) => Math.round(t * sr * Math.min(1.4, r.scale + 0.2))));
    this.set({ type, decay: 0.5, predelay: 0.1, damp: 0.5, lowcut: 0.3, mix: 1 }); this.g.set(this.gT); this.kh = this.khT; this.kl = this.klT; this.pre = this.preO = this.preT;
  }
  /** DECAY em segundos para o valor do botão */
  static seconds(type: SpaceType, decay: number): number { const { t0, t1 } = ROOMS[type]; return t0 * (t1 / t0) ** decay; }
  set(c: ReverbCfg): void {
    const t60 = Reverb.seconds(this.type, c.decay), hz = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / this.sr); for (let i = 0; i < L; i++) this.gT[i] = 10 ** ((-3 * this.n[i]) / (t60 * this.sr)) / 4;
    this.khT = hz(Math.min(18000, this.r.hi * 6 ** (0.5 - c.damp))); this.klT = hz(40 * 16 ** c.lowcut); this.preT = Math.round((0.001 + 0.2 * c.predelay) * this.sr);
  }
  tick(l: number, r: number): void {
    const { mask: M, w, d, n, x, lp, hp, g, a, an, m, pm } = this, c = this.r;
    if ((w & 31) === 0) { this.ph += (2 * Math.PI * 32) / this.sr; if (this.ice) { this.live *= 0.98; for (let i = 0; i < L; i += 2) m[i] += (Math.round(m[i]) - m[i]) * 0.02; } else for (let i = 0; i < L; i += 2) m[i] = c.mod * (1 + Math.sin(this.ph * (0.31 + i * 0.057) + i * 1.3)) + 1; for (let i = 0; i < L; i++) g[i] += (this.gT[i] - g[i]) * 0.01; this.kh += (this.khT - this.kh) * 0.01; this.kl += (this.klT - this.kl) * 0.01; if (this.xf >= 1 && this.pre !== this.preT) { this.preO = this.pre; this.pre = this.preT; this.xf = 0; } }
    this.pl[w & pm] = l + TINY; this.pr[w & pm] = r + TINY; const p0 = w - this.pre; let sl = this.pl[p0 & pm], sr = this.pr[p0 & pm];
    if (this.xf < 1) { this.xf = Math.min(1, this.xf + 0.0005); const q = w - this.preO; sl = sl * this.xf + this.pl[q & pm] * (1 - this.xf); sr = sr * this.xf + this.pr[q & pm] * (1 - this.xf); }
    let eL = 0, eR = 0; if (c.er) { const q = this.e[0], z = this.e[1]; for (let i = 0; i < 7; i++) { eL += ERG[i] * this.pl[(p0 - q[i]) & pm]; eR += ERG[i] * this.pr[(p0 - z[i]) & pm]; } }
    if (c.shim) { const W = 4800, p = this.sp, q = (p + W / 2) % W, u = 0.5 - 0.5 * Math.cos((2 * Math.PI * p) / W), v = this.sh[(w - (W - p) - 2) & M] * u + this.sh[(w - (W - q) - 2) & M] * (1 - u); this.sp = (p + 1) % W; this.s1 += (v - this.s1) * 0.5; this.s2 += (this.s1 - this.s2) * 0.03; const o = (this.s1 - this.s2) * c.shim * this.live; sl += o; sr += o; }
    for (let i = 0; i < 4; i++) { const b = a[i], q = b.length - 1, z = b[(w - an[i]) & q], v = sl - z * 0.68; b[w & q] = v; sl = z + v * 0.68; }
    for (let i = 4; i < 8; i++) { const b = a[i], q = b.length - 1, z = b[(w - an[i]) & q], v = sr - z * 0.68; b[w & q] = v; sr = z + v * 0.68; }
    let oL = 0, oR = 0; const kh = this.kh, kl = this.kl;
    for (let i = 0; i < L; i++) {
      const b = d[i]; let y: number; if (i & 1) y = b[(w - n[i]) & M]; else { const t = n[i] + m[i], k = t | 0, f = t - k; y = b[(w - k) & M] * (1 - f) + b[(w - k - 1) & M] * f; }
      lp[i] += (y - lp[i]) * kh; hp[i] += (lp[i] - hp[i]) * kl; const o = lp[i] - hp[i]; x[i] = o * g[i]; const tap = b[(w - ((n[i] * 0.37) | 0)) & M];
      if (i & 1) { oR += i & 2 ? -o : o; oL += i & 4 ? -tap : tap; } else { oL += i & 2 ? -o : o; oR += i & 4 ? tap : -tap; }
    }
    for (let s = 1; s < L; s <<= 1) for (let i = 0; i < L; i++) if (!(i & s)) { const p = x[i], q = x[i + s]; x[i] = p + q; x[i + s] = p - q; }
    for (let i = 0; i < L; i++) d[i][w & M] = x[i] + (i & 1 ? sr : sl) * (i & 2 ? -0.25 : 0.25);
    if (c.shim) this.sh[w & M] = (oL + oR) * 0.2;
    this.outL = (oL * 0.42 + eL * c.er * 0.5) * c.gain; this.outR = (oR * 0.42 + eR * c.er * 0.5) * c.gain; this.w = w + 1;
  }
}
