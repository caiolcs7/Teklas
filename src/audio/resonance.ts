/**
 * Ressonância simpática: 12 cordas graves "soltas" que vibram com o que se toca enquanto o pedal está
 * pressionado (e se calam quando ele sobe), como no piano acústico.
 */
export class Resonance {
  private d: Float32Array[] = []; private n: number[] = []; private f = new Float64Array(12); private w = 0; private g = 0; private lvl = 0; private pk = 0;
  constructor(sr: number) { for (let i = 0; i < 12; i++) { const p = sr / (440 * 2 ** ((36 + i - 69) / 12)) - 0.5; this.n.push(p); this.d.push(new Float32Array(1024 * (sr > 60000 ? 4 : 1))); } }
  process(L: Float32Array, R: Float32Array, pedal: boolean): void {
    const { d, n, f } = this, M = d[0].length - 1; if (!pedal && this.pk < 1e-6) { this.pk = 0; this.g = 0; return; } let pk = 0;
    for (let i = 0; i < L.length; i++) {
      this.g += ((pedal ? 0.9965 : 0.9) - this.g) * 0.002; this.lvl += ((pedal ? 1 : 0) - this.lvl) * 0.0008; const x = (L[i] + R[i]) * 0.012 * this.lvl + 1e-18; let a = 0, b = 0;
      for (let k = 0; k < 12; k++) { const p = this.w - n[k], q = Math.floor(p), t = p - q, y = d[k][q & M] * (1 - t) + d[k][(q + 1) & M] * t; f[k] += (y - f[k]) * 0.55; d[k][this.w & M] = x + f[k] * this.g; if (k & 1) a += y; else b += y; }
      this.w++; L[i] += a + b * 0.4; R[i] += b + a * 0.4; const q = Math.abs(a) + Math.abs(b); if (q > pk) pk = q;
    }
    this.pk = pk;
  }
}
