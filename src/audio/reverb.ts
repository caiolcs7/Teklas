/**
 * Ambiência de sala/igreja: pré-atraso, 4 difusores e rede de 8 atrasos (matriz de Householder) com
 * abafamento de agudos e modulação lenta. Roda amostra a amostra, sem alocar e sem atrasar o som direto.
 */
const LEN = [1423, 1609, 1861, 2053, 2311, 2551, 2797, 3061]; // primos, 30–64 ms a 48 kHz
const DIFF = [142, 107, 379, 277];
const TINY = 1e-18; // evita números denormais, que travam a CPU na cauda

export class Reverb {
  outL = 0; outR = 0;
  private d: Float32Array[]; private n: number[]; private w = 0; private mask: number;
  private g = new Float64Array(8); private gT = new Float64Array(8); private lp = new Float64Array(8); private damp = 0.3;
  private a: Float32Array[]; private an: number[];
  private pre: Float32Array; private preN = 0; private preOld = 0; private preTarget = 0; private xf = 1;
  private ph = 0; private inc: number; private modA = 0; private modB = 0;
  private hp = 0; private x = new Float64Array(8);

  constructor(private sr: number) {
    const k = sr / 48000; const size = 8192 * (k > 1.3 ? 2 : 1);
    this.mask = size - 1;
    this.n = LEN.map((x) => Math.round(x * k)); this.an = DIFF.map((x) => Math.round(x * k));
    this.d = LEN.map(() => new Float32Array(size)); this.a = DIFF.map(() => new Float32Array(size));
    this.pre = new Float32Array(size);
    this.inc = (2 * Math.PI * 0.6) / sr;
    this.set(0.5); this.preN = this.preOld = this.preTarget; this.g.set(this.gT);
  }

  /** 0 = estúdio pequeno (0,9 s), 0,5 = sala (≈2 s), 1 = igreja (≈3,8 s) */
  set(size: number): void {
    const t60 = 0.9 * (3.8 / 0.9) ** size;
    for (let i = 0; i < 8; i++) this.gT[i] = 10 ** ((-3 * this.n[i]) / (t60 * this.sr));
    this.damp = 0.42 - 0.12 * size;
    this.preTarget = Math.round((0.008 + 0.022 * size) * this.sr);
  }

  clear(): void { for (const b of [...this.d, ...this.a, this.pre]) b.fill(0); this.lp.fill(0); this.hp = 0; this.outL = this.outR = 0; }

  tick(l: number, r: number): void {
    const { mask: m, w, d, n, x, lp, g, damp, a, an } = this;
    this.pre[w] = (l + r) * 0.5 + TINY;
    if ((w & 63) === 0) {
      // tamanho novo: ganhos deslizam e o pré-atraso troca por crossfade de 40 ms
      for (let i = 0; i < 8; i++) g[i] += (this.gT[i] - g[i]) * 0.02;
      if (this.xf >= 1 && this.preN !== this.preTarget) { this.preOld = this.preN; this.preN = this.preTarget; this.xf = 0; }
      this.ph += this.inc * 64; this.modA = Math.sin(this.ph) * 7 + 8; this.modB = Math.cos(this.ph * 0.83) * 7 + 8;
    }
    let s = this.pre[(w - this.preN) & m];
    if (this.xf < 1) { this.xf = Math.min(1, this.xf + 0.0005); s = s * this.xf + this.pre[(w - this.preOld) & m] * (1 - this.xf); }
    // corta graves da ambiência: não embola a mão esquerda
    this.hp += (s - this.hp) * 0.024; s -= this.hp;
    for (let i = 0; i < 4; i++) {
      const b = a[i], z = b[(w - an[i]) & m], c = i < 2 ? 0.7 : 0.6, v = s - z * c;
      b[w] = v; s = z + v * c;
    }
    let sum = 0;
    for (let i = 0; i < 8; i++) {
      let y: number; const b = d[i];
      if (i === 1 || i === 6) { // leitura modulada (interpolada) em duas linhas: cauda viva, sem som metálico
        const t = n[i] + (i === 1 ? this.modA : this.modB), k = t | 0, f = t - k;
        y = b[(w - k) & m] * (1 - f) + b[(w - k - 1) & m] * f;
      } else y = b[(w - n[i]) & m];
      lp[i] += (y - lp[i]) * (1 - damp);
      x[i] = lp[i] * g[i]; sum += x[i];
    }
    sum *= 0.25;
    for (let i = 0; i < 8; i++) d[i][w] = x[i] - sum + (i & 1 ? -s : s) * 0.5;
    this.outL = (x[0] - x[2] + x[4] - x[6] + x[1] * 0.4 - x[5] * 0.4) * 0.55;
    this.outR = (x[1] - x[3] + x[5] - x[7] + x[2] * 0.4 - x[4] * 0.4) * 0.55;
    this.w = (w + 1) & m;
  }
}
