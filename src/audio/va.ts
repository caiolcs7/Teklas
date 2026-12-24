import type { SynthCfg } from '../core/types';
import type { VaPatch } from '../core/va-patches';

/** Tabelas sem aliasing: uma por oitava, montadas uma vez. */
const N = 2048, SAW: Float32Array[] = [];
export function initTables(sr: number): void {
  if (SAW.length) return;
  for (let o = 0; o < 11; o++) { // tabela o: fundamental até 20·2^(o+1) Hz
    const H = Math.max(1, Math.min(700, Math.floor((sr * 0.45) / (20 * 2 ** (o + 1))))), t = new Float32Array(N + 1);
    for (let h = 1; h <= H; h++) { const a = (0.62 / h) * (h > H * 0.7 ? 1 - (h - H * 0.7) / (H * 0.3 + 1) : 1), c = Math.cos((2 * Math.PI * h) / N), s = Math.sin((2 * Math.PI * h) / N); let x = 0, y = 1; for (let i = 0; i < N; i++) { t[i] += a * x; const z = x * c + y * s; y = y * c - x * s; x = z; } }
    t[N] = t[0]; SAW.push(t);
  }
}
const tanh = (x: number) => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));
const TAU = 2 * Math.PI, MAXU = 7;
/** formantes: fechada, aberta, 1/Q e ganho */
const VOW = [330, 780, 2350], VOA = [780, 1250, 2650], VOQ = [0.16, 0.13, 0.09], VOG = [0.5, 0.42, 0.24];

/** Uma voz de síntese subtrativa: uníssono estéreo, segundo oscilador, sub, ruído e filtro ladder saturado. */
export class Va {
  /** aparelho modesto: menos osciladores por voz */
  static lite = false;
  private p: VaPatch | null = null; private c: SynthCfg | null = null;
  private ph = new Float64Array(MAXU * 2 + 1); private dt = new Float64Array(MAXU * 2 + 1);
  private freq = 0; private target = 0; private glideK = 1; private lp = new Float64Array(8);
  private a = 0; private aStage = 0; private f = 0; private fStage = 0; private t = 0; private lfo = 0; private drift = 0; private dph = 0; private vel = 1; private amp = 1; private seed = 1; private rel = 0; private cut = 0; private dcL = 0; private dcR = 0; private bend = 0; private bp = new Float64Array(6); private bg = new Float64Array(3);
  /** imprecisão de componente analógico, sorteada a cada nota: afinação de cada oscilador (cents), corte (oitavas) e ritmo da deriva */
  slop = 1; private off = new Float64Array(MAXU * 2); private cutOff = 0; private wander = 0.23;
  /** bend em cents, e o valor suavizado */
  pb = 0; private pbN = 0;
  constructor(private sr: number) {}

  start(p: VaPatch, c: SynthCfg, note: number, vel: number, gain: number, from: number | null): void {
    initTables(this.sr); this.p = p; this.c = c; this.vel = vel; this.amp = gain; this.t = 0; this.pbN = this.pb; this.a = this.f = 0; this.hang = 0; this.aStage = this.fStage = 0; this.rel = 0; this.lp.fill(0); this.dcL = this.dcR = 0; this.bp.fill(0); this.bend = -p.scoop * (0.35 + 0.65 * vel);
    for (let i = 0; i < this.ph.length; i++) { this.seed = (this.seed * 16807 + 7) % 2147483647; this.ph[i] = p.sync ? 0 : (this.seed / 2147483647) * N; }
    const rnd = () => { this.seed = (this.seed * 16807 + 7) % 2147483647; return (this.seed / 1073741823.5 - 1) * this.slop; }; for (let i = 0; i < this.off.length; i++) this.off[i] = rnd() * 2.4; this.cutOff = rnd() * 0.08; this.wander = 0.22 + rnd() * 0.1;
    this.lfo = this.ph[0] / N; this.dph = this.ph[1] / N;
    this.target = 440 * 2 ** ((note - 69) / 12); this.freq = p.scoop ? this.target : (from ?? this.target); this.setGlide(); this.cut = 0;
  }
  private setGlide(): void { const g = Math.min(1, this.p!.glide + this.c!.glide); this.glideK = g > 0.001 ? 1 - Math.exp(-1 / ((0.012 + g * g * 0.35) * (this.sr / 16))) : 1; }
  /** legato: muda de nota deslizando, sem reatacar */
  retune(note: number, c: SynthCfg): void { this.c = c; this.target = 440 * 2 ** ((note - 69) / 12); this.setGlide(); }
  get hz(): number { return this.freq; }
  /** solta a nota; `sec` alonga o release até sumir (-80 dB) nesse tempo, sem encurtar o do timbre */
  release(sec = 0): void { this.hang = sec / 2.03; if (this.aStage < 3) { this.aStage = 3; this.fStage = 3; } }
  private hang = 0;
  steal(): void { this.aStage = 4; }

  /** soma em out[from..to); devolve o pico, ou -1 quando terminou */
  render(L: Float32Array, R: Float32Array, from: number, to: number): number {
    const p = this.p!, c = this.c!, { sr, ph, dt, lp } = this, u = Va.lite ? Math.min(2, p.uni) : p.uni, w = N / sr; let pk = 0;
    const at = 1 / (Math.max(0.002, p.a + c.attack) * sr), dk = 1 - Math.exp(-1 / (p.d * sr * 0.4)), rk = 1 - Math.exp(-1 / (Math.max(0.03, this.hang, p.r * (0.25 + c.release * 1.5)) * sr * 0.22)), fa = 1 / (Math.max(0.001, p.fa) * sr), fd = 1 - Math.exp(-1 / (p.fd * sr * 0.4)), sk = 1 / (0.005 * sr);
    const ug = 0.9 / Math.sqrt(u), res = Math.min(3.9, (p.res + c.reso) * 4), poles = p.poles === 2 ? 2 : 4, dr = p.drive, comp = 1 / (0.55 + dr * 0.45), noise = p.noise, bk = Math.exp(-16 / (0.045 * sr)), bp = this.bp, bg = this.bg, talk = p.talk;
    let g = this.cut, dg = 0, table = SAW[0], table2 = SAW[0], subInc = 0;
    for (let i = from; i < to; i++) {
      if ((i & 15) === 0 || i === from) { // controle a cada 16 amostras, com rampa no corte
        this.freq += (this.target - this.freq) * this.glideK; this.t += 16 / sr; this.lfo += (p.vibRate * 16) / sr; this.dph += (this.wander * 16) / sr; this.pbN += (this.pb - this.pbN) * 0.12; this.bend *= bk; if (this.bend > -0.05) this.bend = 0;
        const vib = Math.min(1, Math.max(0, this.t - p.vibDelay) / 0.5) * (p.vib + c.vibrato * 45) * Math.sin(TAU * this.lfo), hz = this.freq * 2 ** ((vib + this.pbN + this.bend + 1.6 * Math.sin(TAU * this.dph)) / 1200);
        const f2 = hz * 2 ** (p.semi / 12); table = SAW[Math.max(0, Math.min(10, Math.ceil(Math.log2(hz / 20)) - 0))]; table2 = SAW[Math.max(0, Math.min(10, Math.ceil(Math.log2(f2 / 20))))];
        for (let k = 0; k < u; k++) { const x = u > 1 ? (2 * k) / (u - 1) - 1 : 0; dt[k] = hz * 2 ** ((Math.sign(x) * Math.abs(x) ** 1.2 * p.det + this.off[k]) / 1200) * w; dt[MAXU + k] = f2 * 2 ** ((p.fine - Math.sign(x) * Math.abs(x) ** 1.2 * p.det * 0.8 + this.off[MAXU + k]) / 1200) * w; }
        subInc = hz * 0.5 * w;
        const slow = p.lfoCut * Math.sin(TAU * this.lfo * (p.lfoRate / p.vibRate)), oct = p.cut + this.cutOff + c.cutoff * 4 + p.env * this.f * (0.55 + 0.45 * this.vel) + p.velCut * (this.vel - 0.7) * 2 + ((Math.log2(hz / 261.6)) * p.track) + slow + vib * p.scoop * 6e-5, fc = Math.min(sr * 0.42, 1000 * 2 ** oct), tg = Math.tan((Math.PI * Math.max(25, fc)) / sr);
        if (talk) { const m = Math.min(1, this.f * (0.5 + 0.6 * this.vel) + c.cutoff * 0.5 + vib * 0.003); for (let k = 0; k < 3; k++) bg[k] = Math.tan((Math.PI * Math.max(hz * (k + 1), VOW[k] * (VOA[k] / VOW[k]) ** Math.max(0, m))) / sr); } // no agudo a boca abre junto com a nota, como faz um cantor
        if (g === 0) g = tg; dg = (tg - g) / 16;
      }
      g += dg;
      // envelopes
      if (this.aStage === 0) { this.a += at; if (this.a >= 1) { this.a = 1; this.aStage = 1; } } else if (this.aStage === 1) this.a += (p.s - this.a) * dk; else if (this.aStage === 3) { this.a -= this.a * rk; if (this.a < 1.5e-3) { this.cut = 0; return -1; } } else { this.a -= sk; if (this.a <= 0) { this.cut = 0; return -1; } }
      if (this.fStage === 0) { this.f += fa; if (this.f >= 1) { this.f = 1; this.fStage = 1; } } else if (this.fStage === 1) this.f += (p.fs - this.f) * fd; else this.f -= this.f * rk * 0.6;
      let l = 0, r = 0;
      for (let k = 0; k < u; k++) {
        let q = ph[k], j = q | 0; let v = table[j] + (table[j + 1] - table[j]) * (q - j);
        if (p.pw) { let z = q + N * (0.5 + 0.32 * p.pw * Math.sin(TAU * this.lfo * 0.13 + k)); if (z >= N) z -= N; const m = z | 0; v -= table[m] + (table[m + 1] - table[m]) * (z - m); }
        q += dt[k]; ph[k] = q >= N ? q - N : q;
        if (p.mix2) { q = ph[MAXU + k]; j = q | 0; let v2 = table2[j] + (table2[j + 1] - table2[j]) * (q - j); if (p.sq2) { let z = q + N / 2; if (z >= N) z -= N; const m = z | 0; v2 -= table2[m] + (table2[m + 1] - table2[m]) * (z - m); } v += v2 * p.mix2; q += dt[MAXU + k]; ph[MAXU + k] = q >= N ? q - N : q; }
        const pan = u > 1 ? ((k & 1 ? 1 : -1) * (0.35 + (0.65 * k) / u)) * p.width : 0; l += v * (1 - pan); r += v * (1 + pan);
      }
      l *= ug; r *= ug;
      if (p.sub) { let q = ph[MAXU * 2] + subInc; if (q >= N) q -= N; ph[MAXU * 2] = q; const s = p.sub * Math.sin((TAU * q) / N); l += s; r += s; }
      if (noise) { this.seed = (this.seed * 16807) % 2147483647; const s = (this.seed / 1073741823.5 - 1) * noise; l += s; r -= s * 0.6; }
      // ladder TPT com saturação na entrada e na realimentação
      const G = g / (1 + g), G4 = G * G * G * G, A = 1 / (1 + g);
      for (let q = 0; q < 2; q++) {
        const b = q * 4, S = A * (G * G * G * lp[b] + G * G * lp[b + 1] + G * lp[b + 2] + lp[b + 3]); let x = (q ? r : l) * dr * (1 + res * 0.3); x = tanh((x - res * tanh(S)) / (1 + res * G4)); let y = x, two = 0;
        for (let k = 0; k < 4; k++) { const v = (y - lp[b + k]) * G; y = v + lp[b + k]; lp[b + k] = y + v; if (k === 1) two = y; }
        if (q) r = poles === 2 ? two : y; else l = poles === 2 ? two : y;
      }
      if (talk) { // três formantes em paralelo (SVF passa-banda), de "u" para "a"
        const x = (l + r) * 0.5; let v = x * 0.12; for (let k = 0; k < 3; k++) { const w = bg[k], q = VOQ[k], h = (x - (q + w) * bp[k * 2] - bp[k * 2 + 1]) / (1 + w * (w + q)), b = w * h + bp[k * 2], z = w * b + bp[k * 2 + 1]; bp[k * 2] = w * h + b; bp[k * 2 + 1] = w * b + z; v += b * VOG[k]; }
        l += (v - l) * talk; r += (v - r) * talk;
      }
      const e = this.a * this.amp * comp; l *= e; r *= e; this.dcL += (l - this.dcL) * 0.001; this.dcR += (r - this.dcR) * 0.001; l -= this.dcL; r -= this.dcR;
      L[i] += l; R[i] += r; const m = l < 0 ? -l : l; if (m > pk) pk = m;
    }
    this.cut = g; for (let k = 0; k < 8; k++) if (Math.abs(lp[k]) < 1e-18) lp[k] = 0;
    return pk;
  }
}
