import { Held } from './level';
const CEIL = 0.8912; // -1 dBFS

/** Limiter de pico estéreo linkado: ataque instantâneo (sem passar do teto e sem atraso), solta devagar e só depois de 25 ms. */
export class Limiter {
  private g = 1; private rel: number; private held: Held;
  constructor(sampleRate: number) { this.rel = 1 - Math.exp(-1 / (0.2 * sampleRate)); this.held = new Held(sampleRate); }
  process(l: Float32Array, r: Float32Array): void {
    let g = this.g; const rel = this.rel;
    for (let i = 0; i < l.length; i++) {
      const a = Math.abs(l[i]), b = Math.abs(r[i]), peak = this.held.tick(a > b ? a : b), need = peak > CEIL ? CEIL / peak : 1;
      g = need < g ? need : g + (need - g) * rel; l[i] *= g; r[i] *= g;
    }
    this.g = g;
  }
}
