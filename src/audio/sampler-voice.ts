import type { SampleRef } from '../samples/manifest';

const S = 1 / 32768;
const SILENCE = 1e-4;

/** Uma voz de sampler: Hermite de 4 pontos, release exponencial, fade linear de 5 ms ao roubar. */
export class SamplerVoice {
  private s: SampleRef | null = null;
  private pos = 0;
  private inc = 1;
  private gL = 0;
  private gR = 0;
  private env = 1;
  private relCoef = 1; // multiplicador por amostra durante o release
  private fadeStep = 0; // > 0 durante o roubo
  private ctxRate = 48000;
  note = -1;

  start(s: SampleRef, note: number, gain: number, pan: number, ctxRate: number): void {
    this.s = s; this.note = note; this.ctxRate = ctxRate;
    this.pos = 0; this.env = 1; this.relCoef = 1; this.fadeStep = 0;
    this.inc = 2 ** ((note - s.root + (s.tune ?? 0) / 100) / 12) * (s.rate / ctxRate);
    // balance de potência constante: centro em ganho unitário, preserva a imagem estéreo
    this.gL = gain * (pan <= 0 ? 1 : Math.cos((pan * Math.PI) / 2));
    this.gR = gain * (pan >= 0 ? 1 : Math.cos((-pan * Math.PI) / 2));
  }

  get active(): boolean { return this.s !== null; }

  /** Release até -80 dB em `timeSec`. */
  release(timeSec: number): void {
    if (!this.s || this.fadeStep) return;
    this.relCoef = Math.exp(Math.log(SILENCE) / Math.max(0.01, timeSec) / this.ctxRate);
  }

  steal(): void {
    if (!this.s) return;
    this.fadeStep = this.env / (0.005 * this.ctxRate);
  }

  stop(): void { this.s = null; this.note = -1; }

  /** Soma a voz em outL/outR. Devolve false quando terminou. */
  render(outL: Float32Array, outR: Float32Array): boolean {
    const s = this.s;
    if (!s) return false;
    const [dl, dr] = s.data;
    const last = dl.length - 3;
    let { pos, env } = this;
    const { inc, gL, gR, relCoef, fadeStep } = this;
    for (let i = 0; i < outL.length; i++) {
      if (pos >= last || env <= (fadeStep ? 0 : SILENCE)) { this.stop(); return false; }
      const i0 = pos | 0, f = pos - i0;
      const im = i0 > 0 ? i0 - 1 : 0;
      outL[i] += herm(dl[im], dl[i0], dl[i0 + 1], dl[i0 + 2], f) * S * env * gL;
      outR[i] += herm(dr[im], dr[i0], dr[i0 + 1], dr[i0 + 2], f) * S * env * gR;
      pos += inc;
      if (fadeStep) env -= fadeStep; else env *= relCoef;
    }
    this.pos = pos; this.env = env;
    return true;
  }
}

function herm(xm: number, x0: number, x1: number, x2: number, t: number): number {
  const c1 = 0.5 * (x1 - xm);
  const c2 = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2;
  const c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1);
  return ((c3 * t + c2) * t + c1) * t + x0;
}
