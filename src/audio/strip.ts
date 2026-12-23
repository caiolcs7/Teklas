import type { FxKey, Layer, LayerFx, SynthCfg } from '../core/types';
import { CHAIN } from '../core/preset';
import { canBend, INSTRUMENTS, type Eq } from '../core/instruments';
import { EQ0, eqVal } from '../core/eq';
import { Biquad } from './biquad';
import { Bus } from './bus';
import { Chorus, Comp, Drive, Phaser, Pump, Rotary, Tape, Tremolo, Wah } from './modfx';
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
  private cab: Biquad[] = []; private pre: Biquad[] = []; readonly bends: boolean; private res: Resonance | null; private quiet = 0; asleep = true; fresh = false;

  constructor(private sr: number, l: Pick<Layer, 'instrument' | 'fx' | 'synth'>) {
    this.inst = l.instrument; this.bends = canBend(l.instrument); this.fx = l.fx; this.synth = { ...l.synth }; const Q = 0.707;
    this.eq = [new Biquad(sr, 'hp', 27, Q), new Biquad(sr, 'ls', 180, Q), new Biquad(sr, 'pk', 320, 0.9), new Biquad(sr, 'pk', 2800, 0.6), new Biquad(sr, 'hs', 5000, Q)]; this.mid = new Biquad(sr, 'pk', 900, 0.7);
    // amplificador: antes do drive, grave enxuto e médio-agudo à frente (é o que faz a corda "falar"); depois, o alto-falante de 12"
    if (INSTRUMENTS[l.instrument]?.cab) {
      const mk = (x: [ConstructorParameters<typeof Biquad>[1], number, number, number][]) => x.map(([k, f, q, g]) => { const b = new Biquad(sr, k, f, q); b.set(g, true); return b; });
      this.pre = mk([['hp', 95, 0.7, 0], ['pk', 700, 0.7, 3], ['hs', 1700, 0.7, 6]]);
      this.cab = mk([['hp', 82, 0.9, 0], ['pk', 140, 0.9, 4], ['pk', 420, 0.9, -1.5], ['pk', 2300, 0.9, 2.5], ['pk', 3900, 1.2, -4], ['lp', 4900, 0.9, 0], ['lp', 7200, 0.6, 0]]);
    }
    this.res = INSTRUMENTS[l.instrument]?.resonance ? new Resonance(sr) : null; this.set(l.fx, l.synth, true);
  }
  private wah: Wah | null = null; private tape: Tape | null = null; private pump: Pump | null = null; private low: Biquad | null = null;
  /** EQ do usuário fora das frequências padrão: filtros próprios, criados só quando usados */
  private uLow: Biquad | null = null; private uHigh: Biquad | null = null; private top: Biquad | null = null;
  /** tocar com banda: abre espaço para baixo e bumbo e traz o teclado para a frente (baixos ficam inteiros) */
  band = false;
  /** primeiro acorde depois do silêncio: é o tempo 1 do Pump */
  downbeat(): void { this.pump?.restart(); }
  /** perfil fixo no lugar do EQ do instrumento (pads contínuos: lugar na mixagem) */
  prof: Eq | null = null;
  /** pads contínuos e bateria: usam a sala própria, não o reverb do preset */
  own = false;
  private seq: readonly FxKey[] = CHAIN; private next: readonly FxKey[] | null = null; private rise = false;
  set(f: LayerFx, y: SynthCfg, snap = false, bpm = 72): void {
    const o = f.order ?? CHAIN; if (snap || this.asleep) { this.seq = o; this.next = null; } else if (o.some((k, i) => k !== this.seq[i])) this.next = o; else this.next = null;
    this.fx = f; const band = this.band && !INSTRUMENTS[this.inst]?.low; if (band || this.low) (this.low ??= new Biquad(this.sr, 'ls', 130, 0.7)).set(band ? -8 : 0, false); Object.assign(this.synth, y); // mesmo objeto: as vozes soando acompanham os botões
    this.rev = f.reverb; this.echo = f.delay; const e = this.prof ?? INSTRUMENTS[this.inst]?.eq ?? { body: 0, mud: 0, pres: 0, air: 0 }, { sr } = this, q = f.eq, ownLow = eqVal(q, 'lowF') !== EQ0.lowF, ownHigh = eqVal(q, 'highF') !== EQ0.highF, g = [0, e.body + (ownLow ? 0 : q.low), e.mud - (band ? 2.5 : 0), e.pres + (band ? 1.5 : 0), e.air + (ownHigh ? 0 : q.high)];
    this.eq[0].tune(Math.max(27, eqVal(q, 'cut'))); this.eq.forEach((b, i) => b.set(g[i], snap)); this.mid.tune(eqVal(q, 'midF'), eqVal(q, 'q')).set(q.mid, snap);
    if (ownLow || this.uLow) (this.uLow ??= new Biquad(sr, 'ls', 180, 0.707)).tune(eqVal(q, 'lowF')).set(ownLow ? q.low : 0, snap); if (ownHigh || this.uHigh) (this.uHigh ??= new Biquad(sr, 'hs', 5000, 0.707)).tune(eqVal(q, 'highF')).set(ownHigh ? q.high : 0, snap);
    if (eqVal(q, 'top') < EQ0.top || this.top) (this.top ??= new Biquad(sr, 'lp', EQ0.top, 0.707)).tune(Math.min(eqVal(q, 'top'), sr * 0.45)).set(0, snap);
    // insertos são criados quando ligados pela primeira vez: desligado não ocupa memória nem CPU
    if (f.drive.on || this.drive) (this.drive ??= new Drive(sr)).cfg(f.drive, snap); if (f.comp.on || this.comp) (this.comp ??= new Comp(sr)).cfg(f.comp, snap); if (f.chorus.on || this.chorus) (this.chorus ??= new Chorus(sr)).cfg(f.chorus, snap);
    if (f.phaser.on || this.phaser) (this.phaser ??= new Phaser(sr)).cfg(f.phaser, snap); if (f.tremolo.on || this.trem) (this.trem ??= new Tremolo(sr)).cfg(f.tremolo, snap); if (f.rotary.on || this.rot) (this.rot ??= new Rotary(sr)).cfg(f.rotary, snap);
    if (f.wah.on || this.wah) (this.wah ??= new Wah(sr)).cfg(f.wah, snap); if (f.tape.on || this.tape) (this.tape ??= new Tape(sr)).cfg(f.tape, snap); if (f.pump.on || this.pump) (this.pump ??= new Pump(sr)).cfg(f.pump, bpm, snap);
  }
  clear(): void { if (!this.asleep) { this.L.fill(0); this.R.fill(0); } }
  wake(): void { if (this.asleep) { this.asleep = false; this.L.fill(0); this.R.fill(0); } this.fresh = true; }
  /** roda os efeitos; false quando está em silêncio (nada a somar) */
  process(active: boolean, pedal: boolean): boolean {
    if (this.asleep) { if (!active) return false; this.asleep = false; }
    const { L, R } = this; this.res?.process(L, R, pedal); for (const b of this.eq) b.run(L, R); this.mid.run(L, R); this.low?.run(L, R); this.uLow?.run(L, R); this.uHigh?.run(L, R); this.top?.run(L, R);
for (const k of this.seq) {
      if (k === 'drive') { for (const b of this.pre) b.run(L, R); this.drive?.process(L, R); for (const b of this.cab) b.run(L, R); }
      else (k === 'comp' ? this.comp : k === 'wah' ? this.wah : k === 'phaser' ? this.phaser : k === 'chorus' ? this.chorus : k === 'tape' ? this.tape : k === 'tremolo' ? this.trem : k === 'rotary' ? this.rot : this.pump)?.process(L, R);
    }
    // ordem nova: um bloco descendo, troca, um bloco subindo (3 ms cada), sem estalo
    if (this.next || this.rise) { const n = L.length, up = this.rise; for (let i = 0; i < n; i++) { const g = up ? i / n : 1 - i / n; L[i] *= g; R[i] *= g; } this.rise = false; if (!up && this.next) { this.seq = this.next; this.next = null; this.rise = true; } }
    if (active) { this.quiet = 0; return true; }
    let pk = 0; for (let i = 0; i < L.length; i += 4) pk = Math.max(pk, Math.abs(L[i]) + Math.abs(R[i]));
    if (pk < 1e-6) { if (++this.quiet > 60) { this.asleep = true; this.quiet = 0; } } else this.quiet = 0; return true;
  }
}
