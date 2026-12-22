/** Biquad estéreo com coeficientes interpolados: mudar o timbre tocando não estala. */
export class Biquad {
  private c = new Float64Array([1, 0, 0, 0, 0]); private t = new Float64Array([1, 0, 0, 0, 0]);
  private l1 = 0; private l2 = 0; private r1 = 0; private r2 = 0;
  constructor(private sr: number, private kind: 'hp' | 'lp' | 'ls' | 'pk' | 'hs', private f: number, private q: number) {}
  private flat = true;
  set(gainDb: number, snap: boolean): void {
    if (this.kind !== 'hp' && this.kind !== 'lp' && gainDb === 0 && this.flat) return; // neutro e nunca usado: não gasta CPU
    this.flat = false;
    const w = (2 * Math.PI * this.f) / this.sr, cs = Math.cos(w), al = Math.sin(w) / (2 * this.q), A = 10 ** (gainDb / 40), sq = 2 * Math.sqrt(A) * al;
    let b0, b1, b2, a0, a1, a2;
    if (this.kind === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (this.kind === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
    else if (this.kind === 'pk') { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
    else {
      const k = this.kind === 'ls' ? 1 : -1;
      b0 = A * (A + 1 - k * (A - 1) * cs + sq); b1 = 2 * k * A * (A - 1 - k * (A + 1) * cs); b2 = A * (A + 1 - k * (A - 1) * cs - sq);
      a0 = A + 1 + k * (A - 1) * cs + sq; a1 = -2 * k * (A - 1 + k * (A + 1) * cs); a2 = A + 1 + k * (A - 1) * cs - sq;
    }
    this.t.set([b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]);
    if (snap) this.c.set(this.t);
  }
  /** aproxima os coeficientes do alvo amostra a amostra enquanto mudam; parado, usa o laço direto */
  run(l: Float32Array, r: Float32Array): void {
    if (this.flat) return;
    const { c, t } = this;
    let far = 0; for (let i = 0; i < 5; i++) far += Math.abs(t[i] - c[i]);
    let b0 = c[0], b1 = c[1], b2 = c[2], a1 = c[3], a2 = c[4];
    let { l1, l2, r1, r2 } = this;
    const mv = far > 1e-7, k = 1 / (0.03 * this.sr);
    if (!mv && far) c.set(t);
    for (let i = 0; i < l.length; i++) {
      if (mv) { b0 += (t[0] - b0) * k; b1 += (t[1] - b1) * k; b2 += (t[2] - b2) * k; a1 += (t[3] - a1) * k; a2 += (t[4] - a2) * k; }
      const x = l[i], y = b0 * x + l1; l1 = b1 * x - a1 * y + l2; l2 = b2 * x - a2 * y; l[i] = y;
      const u = r[i], v = b0 * u + r1; r1 = b1 * u - a1 * v + r2; r2 = b2 * u - a2 * v; r[i] = v;
    }
    if (mv) { c[0] = b0; c[1] = b1; c[2] = b2; c[3] = a1; c[4] = a2; }
    this.l1 = Math.abs(l1) < 1e-20 ? 0 : l1; this.l2 = Math.abs(l2) < 1e-20 ? 0 : l2; this.r1 = Math.abs(r1) < 1e-20 ? 0 : r1; this.r2 = Math.abs(r2) < 1e-20 ? 0 : r2;
  }
}
