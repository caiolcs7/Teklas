import type { Layer, LayerFx, SynthCfg } from '../core/types';
import { INSTRUMENTS } from '../core/instruments';
import { Biquad } from './biquad';
import { Bus } from './bus';
import { Chorus, Comp, Drive, Phaser, Rotary, Tremolo } from './modfx';
import { Resonance } from './resonance';

/**
 * Canal de uma camada: EQ do instrumento e do usuário, insertos (cada um liga e desliga) e envios. Cada
 * preset cria os seus canais; ao trocar, os antigos seguem até as notas terminarem, com o som que tinham.
 */
export class Strip {
  readonly L = new Float32Array(128); readonly R = new Float32Array(128);
  readonly unity = new Bus(); readonly gain = new Bus();
  inst: string; rev = 0; echo = 0; synth: SynthCfg; fx: LayerFx;
  /** solo: notas presas, da mais antiga à mais nova */
  readonly stack: { phys: number; note: number }[] = []; monoKey = '';
  private eq: Biquad[]; private mid: Biquad; private drive: Drive | null = null; private comp: Comp | null = null; private chorus: Chorus | null = null; private phaser: Phaser | null = null; private trem: Tremolo | null = null; private rot: Rotary | null = null;
  private cab: Biquad[] = []; private res: Resonance | null; private quiet = 0; asleep = true; fresh = false;

  constructor(private sr: number, l: Pick<Layer, 'instrument' | 'fx' | 'synth'>) {
    this.inst = l.instrument; this.fx = l.fx; this.synth = { ...l.synth }; const Q = 0.707;
    this.eq = [new Biquad(sr, 'hp', 27, Q), new Biquad(sr, 'ls', 180, Q), new Biquad(sr, 'pk', 320, 0.9), new Biquad(sr, 'pk', 2800, 0.6), new Biquad(sr, 'hs', 5000, Q)]; this.mid = new Biquad(sr, 'pk', 900, 0.7);
    // caixa de guitarra (alto-falante de 12"): sem ela o drive soa como zumbido
    if (INSTRUMENTS[l.instrument]?.cab) { this.cab = [new Biquad(sr, 'hp', 85, 0.9), new Biquad(sr, 'pk', 130, 1), new Biquad(sr, 'pk', 2700, 1.1), new Biquad(sr, 'lp', 5200, 0.9), new Biquad(sr, 'lp', 6200, 0.6)]; [0, 2, 4.5, 0, 0].forEach((g, i) => this.cab[i].set(g, true)); }
    this.res = INSTRUMENTS[l.instrument]?.resonance ? new Resonance(sr) : null; this.set(l.fx, l.synth, true);
  }
  set(f: LayerFx, y: SynthCfg, snap = false): void {
    this.fx = f; Object.assign(this.synth, y); // mesmo objeto: as vozes soando acompanham os botões
    this.rev = f.reverb; this.echo = f.delay; const e = INSTRUMENTS[this.inst]?.eq ?? { body: 0, mud: 0, pres: 0, air: 0 }, { sr } = this, g = [0, e.body + f.eq.low, e.mud, e.pres, e.air + f.eq.high]; this.eq.forEach((b, i) => b.set(g[i], snap)); this.mid.set(f.eq.mid, snap);
    // insertos são criados quando ligados pela primeira vez: desligado não ocupa memória nem CPU
    if (f.drive.on || this.drive) (this.drive ??= new Drive(sr)).cfg(f.drive, snap); if (f.comp.on || this.comp) (this.comp ??= new Comp(sr)).cfg(f.comp, snap); if (f.chorus.on || this.chorus) (this.chorus ??= new Chorus(sr)).cfg(f.chorus, snap);
    if (f.phaser.on || this.phaser) (this.phaser ??= new Phaser(sr)).cfg(f.phaser, snap); if (f.tremolo.on || this.trem) (this.trem ??= new Tremolo(sr)).cfg(f.tremolo, snap); if (f.rotary.on || this.rot) (this.rot ??= new Rotary(sr)).cfg(f.rotary, snap);
  }
  clear(): void { if (!this.asleep) { this.L.fill(0); this.R.fill(0); } }
  wake(): void { if (this.asleep) { this.asleep = false; this.L.fill(0); this.R.fill(0); } this.fresh = true; }
  /** roda os efeitos; false quando está em silêncio (nada a somar) */
  process(active: boolean, pedal: boolean): boolean {
    if (this.asleep) { if (!active) return false; this.asleep = false; }
    const { L, R } = this; this.res?.process(L, R, pedal); for (const b of this.eq) b.run(L, R); this.mid.run(L, R);
    this.comp?.process(L, R); this.drive?.process(L, R); for (const b of this.cab) b.run(L, R); this.phaser?.process(L, R); this.chorus?.process(L, R); this.trem?.process(L, R); this.rot?.process(L, R);
    if (active) { this.quiet = 0; return true; }
    let pk = 0; for (let i = 0; i < L.length; i += 4) pk = Math.max(pk, Math.abs(L[i]) + Math.abs(R[i]));
    if (pk < 1e-6) { if (++this.quiet > 60) { this.asleep = true; this.quiet = 0; } } else this.quiet = 0; return true;
  }
}
