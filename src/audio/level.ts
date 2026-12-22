/**
 * Nível para compressores e limiter: o maior valor da janela (25 ms no limiter, 60 ms nos compressores). Seguir a onda de perto faria o ganho
 * tremer dentro de cada ciclo do grave, e isso soa como um drive baixinho; com a janela, o ganho fica parado
 * enquanto a nota está parada. Não atrasa o som.
 */
const B = 12;
export class Held {
  private r = new Float64Array(B); private i = 0; private n = 0; private len: number; private cur = 0; private past = 0;
  constructor(sr: number, secs = 0.025) { this.len = Math.round((sr * secs) / B); }
  tick(p: number): number {
    if (p > this.cur) this.cur = p;
    if (++this.n >= this.len) { this.n = 0; this.r[this.i] = this.cur; this.i = (this.i + 1) % B; this.cur = p; let m = 0; for (let k = 0; k < B; k++) if (this.r[k] > m) m = this.r[k]; this.past = m; }
    return this.cur > this.past ? this.cur : this.past;
  }
}
