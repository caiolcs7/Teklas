/** Ganho estéreo de uma camada, suavizado por bloco: faders mexem em notas soando sem degrau. */
export class Bus {
  tgtL = 1; tgtR = 1;
  curL = 1; curR = 1;
  prevL = 1; prevR = 1;

  /** volume linear e pan (-1..1) com balance de potência constante (centro = ganho 1) */
  set(vol: number, pan: number): void {
    this.tgtL = vol * (pan <= 0 ? 1 : Math.cos((pan * Math.PI) / 2));
    this.tgtR = vol * (pan >= 0 ? 1 : Math.cos((-pan * Math.PI) / 2));
  }
  snap(): void { this.curL = this.prevL = this.tgtL; this.curR = this.prevR = this.tgtR; }
  /** avança um bloco; k = fração do caminho até o alvo */
  step(k: number): void {
    this.prevL = this.curL; this.prevR = this.curR;
    this.curL += (this.tgtL - this.curL) * k;
    this.curR += (this.tgtR - this.curR) * k;
  }
}
