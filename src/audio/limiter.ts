const CEIL = 0.8912; // -1 dBFS

/** Limiter de pico estéreo linkado: ataque instantâneo (sem passar do teto), release exponencial de 80 ms. */
export class Limiter {
  private g = 1;
  private rel: number;
  constructor(sampleRate: number) { this.rel = 1 - Math.exp(-1 / (0.08 * sampleRate)); }

  process(l: Float32Array, r: Float32Array): void {
    let g = this.g;
    const rel = this.rel;
    for (let i = 0; i < l.length; i++) {
      const a = Math.abs(l[i]), b = Math.abs(r[i]);
      const peak = a > b ? a : b;
      const need = peak > CEIL ? CEIL / peak : 1;
      g = need < g ? need : g + (need - g) * rel;
      l[i] *= g; r[i] *= g;
    }
    this.g = g;
  }
}
