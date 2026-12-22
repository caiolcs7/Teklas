import type { Layer, LayerFx } from '../core/types';
import { INSTRUMENTS, type Eq } from '../core/instruments';
import { Biquad } from './biquad';
import { Bus } from './bus';
import { ModFx } from './modfx';
import { Resonance } from './resonance';

/**
 * Canal de uma camada: equalização própria do instrumento, drive, movimento e envios. Cada preset cria os
 * seus canais; ao trocar, os antigos seguem vivos até as notas terminarem, com o som que tinham.
 */
export class Strip {
  readonly L = new Float32Array(128); readonly R = new Float32Array(128);
  /** ganho que a voz aplica (unitário: o fader vem depois dos efeitos) */
  readonly unity = new Bus();
  readonly gain = new Bus();
  inst: string; rev = 0; echo = 0; attack = 0; bright = 0;
  private hp: Biquad; private body: Biquad; private mud: Biquad; private pres: Biquad; private air: Biquad;
  private mod: ModFx; private res: Resonance | null; private drive = 0; private driveT = 0; private dc = 0; private dcR = 0; private quiet = 0; asleep = true;
  /** recebeu som neste bloco (a voz pode terminar nele e ainda há o que processar) */
  fresh = false;

  constructor(private sr: number, l: Layer) {
    this.inst = l.instrument; const d = INSTRUMENTS[l.instrument];
    this.hp = new Biquad(sr, 'hp', 27, 0.707); this.body = new Biquad(sr, 'ls', 170, 0.707); this.mud = new Biquad(sr, 'pk', 310, 0.9); this.pres = new Biquad(sr, 'pk', 2800, 0.6); this.air = new Biquad(sr, 'hs', 5000, 0.707);
    this.mod = new ModFx(sr); this.res = d?.resonance ? new Resonance(sr) : null; this.set(l.fx, true);
  }
  set(f: LayerFx, snap = false): void {
    const e: Eq = INSTRUMENTS[this.inst]?.eq ?? { body: 0, mud: 0, pres: 0, air: 0 };
    this.hp.set(0, snap); this.body.set(e.body + f.body * 6, snap); this.mud.set(e.mud + Math.min(0, f.body) * 1.5, snap); this.pres.set(e.pres + f.bright * 3, snap); this.air.set(e.air + f.bright * 7, snap);
    this.mod.set(f.mod, f.depth, f.rate, snap); this.driveT = f.drive; this.rev = f.reverb; this.echo = f.echo; this.attack = f.attack; this.bright = f.bright; if (snap) this.drive = f.drive;
  }
  clear(): void { if (!this.asleep) { this.L.fill(0); this.R.fill(0); } }
  wake(): void { if (this.asleep) { this.asleep = false; this.L.fill(0); this.R.fill(0); } this.fresh = true; }
  /** roda os efeitos do canal; false quando está em silêncio (nada a somar) */
  process(active: boolean, pedal: boolean): boolean {
    if (this.asleep) { if (!active) return false; this.asleep = false; }
    const { L, R } = this;
    if (this.res) this.res.process(L, R, pedal);
    this.hp.run(L, R); this.body.run(L, R); this.mud.run(L, R); this.pres.run(L, R); this.air.run(L, R);
    if (this.drive > 0.001 || this.driveT > 0.001) { // válvula: assimétrica, com o nível compensado
      const k = (this.driveT - this.drive) * 0.05;
      for (let i = 0; i < L.length; i++) { this.drive += k / L.length * 8; const g = 1 + this.drive * 9, c = 1 / g ** 0.72, m = Math.min(1, this.drive * 5); for (let q = 0; q < 2; q++) { const b = q ? R : L, x = b[i], z = x * g + 0.18, y = (z / (1 + Math.abs(z)) - 0.15254) * c * 1.55; if (q) this.dcR += (y - this.dcR) * 0.0008; else this.dc += (y - this.dc) * 0.0008; b[i] = x + (y - (q ? this.dcR : this.dc) - x) * m; } }
    }
    this.mod.process(L, R);
    if (active) { this.quiet = 0; return true; }
    let pk = 0; for (let i = 0; i < L.length; i += 4) pk = Math.max(pk, Math.abs(L[i]) + Math.abs(R[i]));
    if (pk < 1e-6) { if (++this.quiet > 60) { this.asleep = true; this.quiet = 0; } } else this.quiet = 0;
    return true;
  }
}
