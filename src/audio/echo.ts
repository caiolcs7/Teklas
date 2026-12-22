/** Eco estéreo pingue-pongue com repetições que escurecem; mudar o tempo desliza sem estalo. */
export class Echo {
  outL = 0; outR = 0;
  private l: Float32Array; private r: Float32Array; private w = 0; private mask = 131071; private t = 0; private tT = 0; private old = 0; private xf = 1; private fb = 0.35; private a = 0; private b = 0; private ha = 0; private hb = 0; private k: number;
  constructor(private sr: number) { this.l = new Float32Array(131072); this.r = new Float32Array(131072); this.k = 1 - Math.exp((-2 * Math.PI * 3400) / sr); this.set(0.4, 0.35); this.t = this.old = this.tT; }
  set(secs: number, feedback: number, tone = 0.5): void { this.k = 1 - Math.exp((-2 * Math.PI * 1100 * 10 ** tone) / this.sr); this.tT = Math.max(64, Math.min(131000, Math.round(secs * this.sr))); this.fb = Math.min(0.85, feedback); }
  tick(l: number, r: number): void {
    const { mask: m, w } = this; if (this.xf >= 1 && this.t !== this.tT) { this.old = this.t; this.t = this.tT; this.xf = 0; }
    let x = this.l[(w - this.t) & m], y = this.r[(w - this.t) & m];
    if (this.xf < 1) { this.xf = Math.min(1, this.xf + 0.0004); x = x * this.xf + this.l[(w - this.old) & m] * (1 - this.xf); y = y * this.xf + this.r[(w - this.old) & m] * (1 - this.xf); }
    this.a += (x - this.a) * this.k; this.b += (y - this.b) * this.k; this.ha += (this.a - this.ha) * 0.025; this.hb += (this.b - this.hb) * 0.025; x = this.a - this.ha; y = this.b - this.hb;
    this.l[w] = (l + r) * 0.5 + y * this.fb + 1e-18; this.r[w] = x * 0.95 + 1e-18; // esquerda, direita, esquerda…
    this.outL = x; this.outR = y; this.w = (w + 1) & m;
  }
}
