import type { SampleRef } from '../samples/manifest';
import type { Bus } from './bus';
import { INT_SCALE } from '../samples/convert';

const S = 1 / (32768 * INT_SCALE);
const SILENCE = 1e-4;

/**
 * Voz de sampler: Hermite de 4 pontos, cabeça + cauda em streaming com crossfade,
 * ganho da camada por Bus (suavizado), release exponencial e fade linear de 5 ms ao roubar.
 */
export class SamplerVoice {
  s: SampleRef | null = null;
  private pos = 0;
  private inc = 1;
  private g = 1;
  bus: Bus | null = null;
  inst = '';
  private env = 1;
  private relCoef = 1;
  private fadeStep = 0;
  private ctxRate = 48000;
  note = -1;
  vel = 0;
  layerId = -1;
  tailMiss = false;

  start(s: SampleRef, note: number, gain: number, bus: Bus, ctxRate: number, need?: (id: string) => void): void {
    if (this.s) this.stop();
    s.users = (s.users ?? 0) + 1;
    this.s = s; this.note = note; this.ctxRate = ctxRate; this.bus = bus; this.g = gain;
    this.pos = 0; this.env = 1; this.relCoef = 1; this.fadeStep = 0; this.tailMiss = false;
    this.inc = 2 ** ((note - s.root + (s.tune ?? 0) / 100) / 12) * (s.rate / ctxRate);
    if (s.totalFrames > s.headFrames && !s.tail && !s.tailPending) { s.tailPending = true; need?.(s.id); }
  }

  get active(): boolean { return this.s !== null; }

  /** Release até -80 dB em `timeSec`. */
  release(timeSec: number): void {
    if (!this.s || this.fadeStep) return;
    this.relCoef = Math.exp(Math.log(SILENCE) / Math.max(0.01, timeSec) / this.ctxRate);
  }

  steal(): void { if (this.s) this.fadeStep = this.env / (0.005 * this.ctxRate); }

  stop(): void {
    if (this.s) this.s.users = Math.max(0, (this.s.users ?? 1) - 1);
    this.s = null; this.note = -1; this.bus = null;
  }

  /** Soma a voz em out[from..to). Devolve false quando terminou. */
  render(outL: Float32Array, outR: Float32Array, from = 0, to = outL.length): boolean {
    const s = this.s;
    if (!s) return false;
    const bus = this.bus!;
    const n = outL.length;
    const g = this.g;
    const [hl, hr] = s.head;
    const tail = s.tail;
    const tl = tail ? tail[0] : null, tr = tail ? tail[1] : null;
    const hf = s.headFrames, ts = s.tailStart, ov = hf - ts;
    // até onde há áudio agora: cabeça, cauda parcial (primeiros segundos) ou cauda completa
    const avail = tail ? Math.min(s.totalFrames, ts + tl!.length) : hf;
    const end = avail - 3;
    const fadeAt = avail < s.totalFrames ? avail - Math.max(1, ov) : Infinity;
    let { pos, env, fadeStep } = this;
    const { inc, relCoef } = this;
    for (let i = from; i < to; i++) {
      if (pos >= end || env <= (fadeStep ? 0 : SILENCE)) { this.stop(); return false; }
      // falta áudio adiante (cauda ainda não chegou): some suavemente no que resta
      if (!fadeStep && pos >= fadeAt) { fadeStep = (env * inc) / Math.max(1, avail - pos); this.tailMiss = true; }
      const i0 = pos | 0, f = pos - i0;
      let a0, a1, a2, a3, b0, b1, b2, b3;
      if (i0 + 2 < ts || !tl) {
        const im = i0 > 0 ? i0 - 1 : 0;
        a0 = hl[im]; a1 = hl[i0]; a2 = hl[i0 + 1]; a3 = hl[i0 + 2];
        b0 = hr[im]; b1 = hr[i0]; b2 = hr[i0 + 1]; b3 = hr[i0 + 2];
      } else if (i0 - 1 >= hf) {
        const j = i0 - ts;
        a0 = tl[j - 1]; a1 = tl[j]; a2 = tl[j + 1]; a3 = tl[j + 2];
        b0 = tr![j - 1]; b1 = tr![j]; b2 = tr![j + 1]; b3 = tr![j + 2];
      } else {
        a0 = at(hl, tl, i0 - 1, hf, ts, ov); a1 = at(hl, tl, i0, hf, ts, ov);
        a2 = at(hl, tl, i0 + 1, hf, ts, ov); a3 = at(hl, tl, i0 + 2, hf, ts, ov);
        b0 = at(hr, tr!, i0 - 1, hf, ts, ov); b1 = at(hr, tr!, i0, hf, ts, ov);
        b2 = at(hr, tr!, i0 + 1, hf, ts, ov); b3 = at(hr, tr!, i0 + 2, hf, ts, ov);
      }
      const t = i / n;
      const e = S * env * g;
      outL[i] += herm(a0, a1, a2, a3, f) * e * (bus.prevL + (bus.curL - bus.prevL) * t);
      outR[i] += herm(b0, b1, b2, b3, f) * e * (bus.prevR + (bus.curR - bus.prevR) * t);
      pos += inc;
      if (fadeStep) env -= fadeStep; else env *= relCoef;
    }
    this.pos = pos; this.env = env; this.fadeStep = fadeStep;
    return true;
  }
}

/** amostra i na linha do tempo completa: cabeça, crossfade, cauda */
function at(h: Int16Array, t: Int16Array, i: number, hf: number, ts: number, ov: number): number {
  if (i < ts) return i < 0 ? h[0] : h[i];
  const j = i - ts;
  const tv = j < t.length ? t[j] : 0;
  if (i >= hf) return tv;
  const w = (i - ts) / ov;
  return h[i] * (1 - w) + tv * w;
}

function herm(xm: number, x0: number, x1: number, x2: number, t: number): number {
  const c1 = 0.5 * (x1 - xm);
  const c2 = xm - 2.5 * x0 + 2 * x1 - 0.5 * x2;
  const c3 = 0.5 * (x2 - xm) + 1.5 * (x0 - x1);
  return ((c3 * t + c2) * t + c1) * t + x0;
}
