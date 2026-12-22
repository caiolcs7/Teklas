import type { ArpCfg } from '../core/types';
import { BEATS } from '../core/preset';

/** Arpejador com relógio de amostras: cada passo cai no frame exato, no andamento do preset. */
export class Arp {
  private held: { note: number; vel: number }[] = []; private down = new Set<number>(); private pos = 0; private next = 0; private step = 0; private on: { note: number; off: number }[] = []; private seed = 7;
  cfg: ArpCfg | null = null; private spb = 1;
  constructor(private sr: number, private play: (note: number, vel: number) => void, private stop: (note: number) => void) {}
  get active(): boolean { return !!this.cfg?.on; }
  get busy(): boolean { return this.held.length > 0 || this.on.length > 0; }
  set(c: ArpCfg, bpm: number): void { const was = this.active, hold = this.cfg?.hold; this.cfg = c; this.spb = (60 / bpm) * this.sr; if (was && !c.on) this.clear(); else if (hold && !c.hold) this.held = this.held.filter((h) => this.down.has(h.note)); }
  noteOn(note: number, vel: number): void { if (this.cfg!.hold && !this.down.size) this.held = []; if (!this.held.length) { this.next = this.pos; this.step = 0; } this.down.add(note); this.held = this.held.filter((h) => h.note !== note); this.held.push({ note, vel }); }
  noteOff(note: number): void { this.down.delete(note); if (!this.cfg?.hold) this.held = this.held.filter((h) => h.note !== note); }
  clear(): void { for (const o of this.on) this.stop(o.note); this.on = []; this.held = []; this.down.clear(); }
  /** amostras até o próximo evento, limitado a n */
  until(n: number): number { let d = n; if (this.held.length) d = Math.min(d, Math.ceil(this.next - this.pos)); for (const o of this.on) d = Math.min(d, Math.ceil(o.off - this.pos)); return Math.max(0, d); }
  advance(n: number): void { this.pos += n; }
  /** dispara o que vence agora */
  fire(): void {
    if (this.on.length) { const due = this.on.filter((o) => o.off <= this.pos); if (due.length) { this.on = this.on.filter((o) => o.off > this.pos); for (const o of due) this.stop(o.note); } }
    const c = this.cfg; if (!c || !this.held.length || this.next > this.pos) return;
    const len = BEATS[c.rate] * this.spb, sw = (this.step & 1 ? 1 - c.swing * 0.5 : 1 + c.swing * 0.5) * len, seq = this.sequence(c), k = this.step % seq.length;
    const now = c.mode === 'chord' ? this.held.map((h) => ({ note: h.note + 12 * (this.step % c.octaves), vel: h.vel })) : [seq[k]];
    for (const x of now) { const i = this.on.findIndex((o) => o.note === x.note); if (i >= 0) { this.stop(x.note); this.on.splice(i, 1); } this.play(x.note, x.vel); this.on.push({ note: x.note, off: this.pos + Math.max(0.05, c.gate) * sw * 0.98 }); }
    this.step++; this.next += sw;
  }
  private sequence(c: ArpCfg): { note: number; vel: number }[] {
    const base = c.mode === 'order' ? this.held : [...this.held].sort((a, b) => a.note - b.note), up: { note: number; vel: number }[] = []; for (let o = 0; o < c.octaves; o++) for (const h of base) up.push({ note: h.note + 12 * o, vel: h.vel });
    if (c.mode === 'down') return up.reverse(); if (c.mode === 'updown') return up.length > 2 ? up.concat(up.slice(1, -1).reverse()) : up; if (c.mode === 'random') { this.seed = (this.seed * 16807) % 2147483647; return [up[this.seed % up.length]]; } return up;
  }
}
