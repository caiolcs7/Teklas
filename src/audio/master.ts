import type { DelayCfg, ReverbCfg } from '../core/types';
import { delaySecs } from '../core/preset';
import { Biquad } from './biquad';
import { Echo } from './echo';
import { Held } from './level';
import { Limiter } from './limiter';
import { Reverb } from './reverb';

export type MasterCfg = { reverb: ReverbCfg; delay: DelayCfg; bpm: number; comp: number; tone: number };
const ROOM = 0.6; // volume da sala de pads e bateria
const MAKEUP = 0.35, COMP_K = 6; // definidos por medição (tools/measure-mix.ts)

/** Soma das camadas: cola (compressor suave), eco, ambiente e limiter. Sem look-ahead: atraso zero. */
export class Master {
  mono = false; asleep = true;
  /** envios das camadas para o bloco atual */
  readonly revL = new Float32Array(128); readonly revR = new Float32Array(128); readonly echL = new Float32Array(128); readonly echR = new Float32Array(128);
  /** envio dos pads contínuos e da bateria: sala própria, que não depende do reverb do preset */
  readonly roomL = new Float32Array(128); readonly roomR = new Float32Array(128);
  private room: Reverb; private roomN = 0;
  private rev: Reverb; private old: Reverb | null = null; private oldN = 0; private echo: Echo; private lim: Limiter; private held: Held;
  private wet = 0; private wetT = 0; private ew = 0; private ewT = 0; private comp = 0; private compT = 0; private env = 0; private env2 = 0; private k2: number; private quiet = 0; private atk: number; private rel: number;
  private tl: Biquad; private th: Biquad;
  /** Freeze: a cauda do reverb vira um pad sem fim; o que se toca por cima usa um reverb novo */
  private ice: Reverb | null = null; private iceG = 0; private iceT = 0; private iceK = 0; private arm = 0; private revE = 0; private last: ReverbCfg | null = null; private drift = 0;
  constructor(private sr: number) {
    this.tl = new Biquad(sr, 'ls', 260, 0.6); this.th = new Biquad(sr, 'hs', 2600, 0.6);
    this.room = new Reverb(sr, 'hall'); this.room.set({ type: 'hall', decay: 0.5, predelay: 0.1, damp: 0.4, lowcut: 0.4, mix: 1 });
    this.rev = new Reverb(sr, 'hall'); this.echo = new Echo(sr); this.lim = new Limiter(sr); this.held = new Held(sr, 0.06);
    this.atk = 1 - Math.exp(-1 / (0.02 * sr)); this.k2 = 1 - Math.exp(-1 / (0.015 * sr)); this.rel = 1 - Math.exp(-1 / (0.6 * sr));
  }
  set(c: MasterCfg, snap = false): void {
    // ambiente novo: o anterior termina de soar por baixo, sem corte
    if (c.reverb.type !== this.rev.type) { if (!this.asleep) { this.old = this.rev; this.oldN = this.sr * 6; } this.rev = new Reverb(this.sr, c.reverb.type); }
    this.last = c.reverb; this.tl.set(c.tone * -4, snap); this.th.set(c.tone * 6, snap); this.rev.set(c.reverb); this.echo.set(delaySecs(c.delay.time, c.bpm), c.delay.feedback * 0.9, c.delay.tone);
    this.wetT = c.reverb.on === false ? 0 : c.reverb.mix ** 1.3 * 1.25; this.ewT = c.delay.on === false ? 0 : c.delay.mix; this.compT = c.comp;
    if (snap) { this.wet = this.wetT; this.ew = this.ewT; this.comp = this.compT; }
  }
  freeze(on: boolean, fade = 1.2): void {
    this.iceK = 1 / (fade * this.sr); if (!on) { this.arm = 0; this.iceT = 0; return; }
    if (this.arm || (this.ice && this.iceT > 0)) return; this.arm = 1; if (this.revE > 2e-5) this.capture();
  }
  private capture(): void {
    if (this.ice) { this.old = this.ice; this.oldN = this.sr; } this.arm = 0; this.ice = this.rev; this.ice.freeze(); this.rev = new Reverb(this.sr, this.ice.type); if (this.last) this.rev.set(this.last);
    this.iceG = this.wet; this.iceT = Math.max(0.3, Math.min(8, 0.05 / Math.sqrt(this.revE / 2 + 1e-12))); this.iceK = Math.abs(this.iceT - this.iceG) / (0.8 * this.sr) + 1e-9;
  }
  get frozen(): boolean { return this.arm > 0 || (this.ice !== null && this.iceT > 0); }
  process(l: Float32Array, r: Float32Array): void {
    const n = l.length; if (this.arm && this.revE > 2e-5 && (this.arm += n) > this.sr * 0.6) this.capture(); const { revL, revR, echL, echR, roomL, roomR, room, rev, echo, mono, old, ice } = this, feed = this.arm ? 0.5 : 0; let peak = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(l[i]) + Math.abs(r[i]); if (a > peak) peak = a; }
    if (this.asleep) { if (peak === 0) return; this.asleep = false; }
    // a sala só trabalha com pad ou bateria soando, e até a cauda acabar
    for (let i = 0; i < n; i += 4) if (roomL[i] || roomR[i]) { this.roomN = this.sr * 6; break; } const hall = this.roomN > 0; if (hall) this.roomN -= n;
    this.tl.run(l, r); this.th.run(l, r); let { wet, ew, comp, env, env2, revE, iceG } = this, tail = 0; this.drift += (n * 0.4) / this.sr; const dl = 1 + 0.12 * Math.sin(this.drift), dr = 1 + 0.12 * Math.sin(this.drift * 0.77 + 2); const { k2 } = this; const k = 1 / (0.05 * this.sr);
    for (let i = 0; i < n; i++) {
      wet += (this.wetT - wet) * k; ew += (this.ewT - ew) * k; comp += (this.compT - comp) * k;
      let a = l[i], b = r[i]; const p = this.held.tick(a * a + b * b); env += (p - env) * (p > env ? this.atk : this.rel); env2 += (env - env2) * k2; const g = (1 + comp * MAKEUP) / Math.sqrt(1 + env2 * comp * COMP_K); a *= g; b *= g;
      echo.tick(echL[i] * g, echR[i] * g); const eL = echo.outL * ew, eR = echo.outR * ew;
      rev.tick(revL[i] * g + eL * 0.3 + a * feed, revR[i] * g + eR * 0.3 + b * feed); let wL = rev.outL, wR = rev.outR; revE += (wL * wL + wR * wR - revE) * 2e-4;
      if (old) { old.tick(0, 0); const f = Math.min(1, this.oldN / (this.sr * 2)); wL += old.outL * f; wR += old.outR * f; if (this.oldN > 0) this.oldN--; }
      if (ice) { ice.tick(0, 0); const d = this.iceT - iceG, s = this.iceK; iceG = Math.abs(d) <= s ? this.iceT : iceG + (d > 0 ? s : -s); a += ice.outL * iceG * dl; b += ice.outR * iceG * dr; if (iceG > 1e-4) tail = 1; }
      if (hall) { room.tick(roomL[i] * g, roomR[i] * g); a += room.outL * ROOM; b += room.outR * ROOM; }
      a += wL * wet + eL; b += wR * wet + eR; const q = Math.abs(wL) + Math.abs(wR) + Math.abs(eL) + Math.abs(eR) + (hall ? Math.abs(room.outL) + Math.abs(room.outR) : 0); if (q > tail) tail = q;
      if (mono) a = b = (a + b) * 0.5; l[i] = a; r[i] = b;
    }
    if (old && this.oldN <= 0) this.old = null; this.iceG = iceG; this.revE = revE < 1e-20 ? 0 : revE; if (ice && this.iceT === 0 && iceG === 0) this.ice = null;
    this.wet = wet; this.ew = ew; this.comp = comp; this.env = env < 1e-20 ? 0 : env; this.env2 = env2 < 1e-20 ? 0 : env2; this.lim.process(l, r);
    if (peak < 1e-6 && tail < 1e-5) { this.quiet += n; if (this.quiet > this.sr * 2) { this.asleep = true; this.quiet = 0; } } else this.quiet = 0;
  }
}
