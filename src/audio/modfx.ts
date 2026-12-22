import type { ModType } from '../core/types';
const TAU = 2 * Math.PI, SZ = 4096, MK = SZ - 1;

/** Efeito de movimento da camada: chorus, phaser, tremolo estéreo ou caixa giratória (Leslie). */
export class ModFx {
  private l = new Float32Array(SZ); private r = new Float32Array(SZ); private w = 0; private p = 0; private q = 0;
  private ap = new Float64Array(12); private fL = 0; private fR = 0; private lo = 0; private horn = 0.8; private drum = 0.7; private mix = 0; private wait = 0;
  type: ModType = 'off'; private next: ModType = 'off'; private depth = 0.5; private rate = 0.4;
  constructor(private sr: number) {}
  set(type: ModType, depth: number, rate: number, snap: boolean): void { this.next = type; this.depth = depth; this.rate = rate; if (snap) { this.type = type; this.mix = type === 'off' ? 0 : 1; } }
  /** leitura interpolada da linha, d em amostras */
  private rd(b: Float32Array, d: number): number { const x = this.w - d, k = Math.floor(x), f = x - k; return b[k & MK] * (1 - f) + b[(k + 1) & MK] * f; }

  process(L: Float32Array, R: Float32Array): void {
    if (this.type === 'off' && this.next === 'off') return;
    const { sr, depth, rate, l, r } = this, n = L.length, dm = 1 / (0.02 * sr);
    for (let i = 0; i < n; i++) {
      // trocar de efeito: some e volta em 20 ms cada, sem degrau
      if (this.type !== this.next) { this.mix -= dm; if (this.mix <= 0) { this.mix = 0; this.type = this.next; this.ap.fill(0); this.fL = this.fR = this.lo = 0; this.wait = sr * 0.02; } } else if (this.wait > 0) this.wait--; /* enche as linhas de atraso antes de abrir */ else if (this.mix < 1 && this.type !== 'off') this.mix = Math.min(1, this.mix + dm);
      const a = L[i], b = R[i]; l[this.w] = a; r[this.w] = b; let x = a, y = b;
      if (this.type === 'chorus') {
        this.p += (TAU * (0.15 + rate * 1.6)) / sr; if (this.p > TAU) this.p -= TAU; const e = sr * 0.0035 * depth, c = sr * 0.0085, s = Math.sin(this.p), t = Math.cos(this.p);
        const u = this.rd(l, c + e * s), v = this.rd(r, c * 1.25 - e * s), z = this.rd(r, c * 1.1 + e * t), o = this.rd(l, c * 1.35 - e * t);
        x = a * 0.8 + (u + z * 0.7) * 0.45 - v * 0.12; y = b * 0.8 + (v + o * 0.7) * 0.45 - u * 0.12;
      } else if (this.type === 'phaser') {
        this.p += (TAU * (0.08 + rate * 1.8)) / sr; if (this.p > TAU) this.p -= TAU;
        for (let c = 0; c < 2; c++) { const f = 300 * 9 ** (0.5 + 0.5 * Math.sin(this.p + c * 0.9)), g = Math.tan((Math.PI * f) / sr), k = (g - 1) / (g + 1); let v = (c ? b : a) + (c ? this.fR : this.fL) * 0.45 * depth; for (let j = 0; j < 6; j++) { const q = c * 6 + j, o = k * v + this.ap[q]; this.ap[q] = v - k * o; v = o; } if (c) { this.fR = v; y = b * (1 - 0.45 * depth) + v * 0.55 * depth; } else { this.fL = v; x = a * (1 - 0.45 * depth) + v * 0.55 * depth; } }
      } else if (this.type === 'tremolo') {
        this.p += (TAU * (0.8 + rate * 7)) / sr; if (this.p > TAU) this.p -= TAU; const s = Math.sin(this.p) * depth * 0.75; x = a * (1 + s) * 0.85; y = b * (1 - s) * 0.85;
      } else if (this.type === 'rotary') {
        // corneta e tambor com inércias diferentes: a aceleração é parte do som
        const fast = rate >= 0.5; this.horn += ((fast ? 6.7 : 0.8) - this.horn) * (fast ? 1.1 : 0.7) / sr; this.drum += ((fast ? 5.8 : 0.7) - this.drum) * (fast ? 0.35 : 0.25) / sr;
        this.p += (TAU * this.horn) / sr; if (this.p > TAU) this.p -= TAU; this.q -= (TAU * this.drum) / sr; if (this.q < -TAU) this.q += TAU;
        const m = (a + b) * 0.5; this.lo += (m - this.lo) * 0.095; l[this.w] = m - this.lo; r[this.w] = this.lo;
        const e = sr * 0.00055 * depth, c = sr * 0.0012, h1 = Math.cos(this.p), h2 = Math.cos(this.p + 1.9), u = 0.42 * depth;
        const d1 = this.rd(r, c + e * 0.6 * Math.cos(this.q)) * (1 + 0.28 * depth * Math.cos(this.q)), d2 = this.rd(r, c + e * 0.6 * Math.cos(this.q + 1.6)) * (1 + 0.28 * depth * Math.cos(this.q + 1.6));
        const refl = this.rd(l, sr * 0.0061 - e * h2) * 0.22;
        x = this.rd(l, c + e * (1 - h1)) * (1 - u + u * h1) * 1.25 + refl + d1; y = this.rd(l, c + e * (1 - h2)) * (1 - u + u * h2) * 1.25 - refl + d2;
      }
      L[i] = a + (x - a) * this.mix; R[i] = b + (y - b) * this.mix; this.w = (this.w + 1) & MK;
    }
  }
}
