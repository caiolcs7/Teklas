/**
 * Vigia o custo do áudio no próprio aparelho. Se passa de 60% do tempo disponível, ou se o som perde o
 * passo do relógio (falha audível), baixa o teto de vozes; com folga, devolve aos poucos.
 */
export class LoadGuard {
  limit: number; dropouts = 0; load = 0;
  private busy = 0; private audio = 0; private n = 0; private t0 = -1; private el = 0;
  private min = Infinity; private last = Infinity; private calm = 0; private prev = 0;
  constructor(private max: number) { this.limit = max; }

  /** início e fim do bloco em ms (relógio de 1 ms basta: a média dilui o arredondamento). true = teto mudou */
  tick(a: number, b: number, blockMs: number, active: number): boolean {
    if (this.t0 < 0) this.t0 = a;
    let drift = a - this.t0 - this.el;
    if (drift - this.prev > 1000) { this.t0 = a; this.el = 0; drift = 0; this.min = this.last = Infinity; this.busy = this.audio = this.n = 0; }
    this.prev = drift;
    if (drift < this.min) this.min = drift;
    this.el += blockMs; this.busy += b - a; this.audio += blockMs;
    if (++this.n < 375) return false;
    this.load = this.busy / this.audio;
    const slipped = this.last !== Infinity && this.min - this.last > 5;
    this.last = this.min; this.min = Infinity; this.busy = this.audio = this.n = 0;
    if (slipped) this.dropouts++;
    const before = this.limit;
    if (this.load > 0.6 || slipped) { this.limit = Math.max(12, Math.floor(Math.min(this.limit, Math.max(16, active)) * 0.75)); this.calm = 0; }
    else if (this.load < 0.35 && this.limit < this.max) { if (++this.calm >= 10) { this.limit = Math.min(this.max, this.limit + 4); this.calm = 6; } }
    else this.calm = 0;
    return this.limit !== before;
  }
}
