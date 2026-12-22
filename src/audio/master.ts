import type { DelayCfg, ReverbCfg } from '../core/types';
import { delaySecs } from '../core/preset';
import { Echo } from './echo';
import { Held } from './level';
import { Limiter } from './limiter';
import { Reverb } from './reverb';

export type MasterCfg = { reverb: ReverbCfg; delay: DelayCfg; bpm: number; comp: number };
const MAKEUP = 0.35, COMP_K = 6; // definidos por medição (tools/measure-mix.ts)

/** Soma das camadas: cola (compressor suave), eco, ambiente e limiter. Sem look-ahead: atraso zero. */
export class Master {
  mono = false; asleep = true;
  /** envios das camadas para o bloco atual */
  readonly revL = new Float32Array(128); readonly revR = new Float32Array(128); readonly echL = new Float32Array(128); readonly echR = new Float32Array(128);
  private rev: Reverb; private old: Reverb | null = null; private oldN = 0; private echo: Echo; private lim: Limiter; private held: Held;
  private wet = 0; private wetT = 0; private ew = 0; private ewT = 0; private comp = 0; private compT = 0; private env = 0; private env2 = 0; private k2: number; private quiet = 0; private atk: number; private rel: number;
  constructor(private sr: number) {
    this.rev = new Reverb(sr, 'hall'); this.echo = new Echo(sr); this.lim = new Limiter(sr); this.held = new Held(sr, 0.06);
    this.atk = 1 - Math.exp(-1 / (0.02 * sr)); this.k2 = 1 - Math.exp(-1 / (0.015 * sr)); this.rel = 1 - Math.exp(-1 / (0.6 * sr));
  }
  set(c: MasterCfg, snap = false): void {
    // ambiente novo: o anterior termina de soar por baixo, sem corte
    if (c.reverb.type !== this.rev.type) { if (!this.asleep) { this.old = this.rev; this.oldN = this.sr * 6; } this.rev = new Reverb(this.sr, c.reverb.type); }
    this.rev.set(c.reverb); this.echo.set(delaySecs(c.delay.time, c.bpm), c.delay.feedback * 0.9, c.delay.tone);
    this.wetT = c.reverb.mix ** 1.3 * 1.25; this.ewT = c.delay.mix; this.compT = c.comp;
    if (snap) { this.wet = this.wetT; this.ew = this.ewT; this.comp = this.compT; }
  }
  process(l: Float32Array, r: Float32Array): void {
    const n = l.length, { revL, revR, echL, echR, rev, echo, mono, old } = this; let peak = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(l[i]) + Math.abs(r[i]); if (a > peak) peak = a; }
    if (this.asleep) { if (peak === 0) return; this.asleep = false; }
    let { wet, ew, comp, env, env2 } = this, tail = 0; const { k2 } = this; const k = 1 / (0.05 * this.sr);
    for (let i = 0; i < n; i++) {
      wet += (this.wetT - wet) * k; ew += (this.ewT - ew) * k; comp += (this.compT - comp) * k;
      let a = l[i], b = r[i]; const p = this.held.tick(a * a + b * b); env += (p - env) * (p > env ? this.atk : this.rel); env2 += (env - env2) * k2; const g = (1 + comp * MAKEUP) / Math.sqrt(1 + env2 * comp * COMP_K); a *= g; b *= g;
      echo.tick(echL[i] * g, echR[i] * g); const eL = echo.outL * ew, eR = echo.outR * ew;
      rev.tick(revL[i] * g + eL * 0.3, revR[i] * g + eR * 0.3); let wL = rev.outL, wR = rev.outR;
      if (old) { old.tick(0, 0); const f = Math.min(1, this.oldN / (this.sr * 2)); wL += old.outL * f; wR += old.outR * f; if (this.oldN > 0) this.oldN--; }
      a += wL * wet + eL; b += wR * wet + eR; const q = Math.abs(wL) + Math.abs(wR) + Math.abs(eL) + Math.abs(eR); if (q > tail) tail = q;
      if (mono) a = b = (a + b) * 0.5; l[i] = a; r[i] = b;
    }
    if (old && this.oldN <= 0) this.old = null;
    this.wet = wet; this.ew = ew; this.comp = comp; this.env = env < 1e-20 ? 0 : env; this.env2 = env2 < 1e-20 ? 0 : env2; this.lim.process(l, r);
    if (peak < 1e-6 && tail < 1e-5) { this.quiet += n; if (this.quiet > this.sr * 2) { this.asleep = true; this.quiet = 0; } } else this.quiet = 0;
  }
}
