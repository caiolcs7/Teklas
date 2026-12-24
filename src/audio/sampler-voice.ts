import type { SampleRef } from '../samples/manifest';
import type { Bus } from './bus';
import { Va } from './va';
import type { VaPatch } from '../core/va-patches';
import type { SynthCfg } from '../core/types';
import { INT_SCALE } from '../samples/convert';

const S = 1 / (32768 * INT_SCALE);
const SILENCE = 1e-4;
/** em quantos segundos a correção de sustentação chega ao valor cheio */
const SUS = 0.8;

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
  /** canal da camada, dona desta voz */
  strip: { L: Float32Array; R: Float32Array } | null = null;
  private att = 1; private attStep = 0; private lpK = 1; private zL = 0; private zR = 0; private mixLp = 0; private shelf = 1; private sg = 1; private sk = 1; private sn = 0;
  private env = 1;
  private relCoef = 1;
  private fadeStep = 0;
  private ctxRate = 48000;
  note = -1;
  vel = 0;
  layerId = -1;
  tailMiss = false;
  /** pico recente da voz (0..1), para roubar a mais baixa */
  level = 0;
  private oL = 0; private oR = 0; private cL = 1; private cR = 1;

  /** bend no início e no fim do bloco, em semitons */
  bendA = 0; bendB = 0;
  /** espera antes de soar, em amostras (palhetada) */
  wait = 0;
  start(s: SampleRef, note: number, gain: number, bus: Bus, ctxRate: number, need?: (id: string) => void): void {
    if (this.s) this.stop();
    s.users = (s.users ?? 0) + 1;
    this.wait = 0; this.s = s; this.note = note; this.ctxRate = ctxRate; this.bus = bus; this.g = gain;
    this.att = 1; this.attStep = 0; this.zL = this.zR = 0; this.mixLp = 0; this.shelf = 1;
    if (s.hs) { this.shelf = 10 ** (s.hs / 20); this.setSoft(0); }
    this.sg = 1; this.sn = s.su ? Math.round(SUS * ctxRate) : 0; this.sk = s.su ? 10 ** (s.su / 20 / this.sn) : 1;
    this.pos = s.on ?? 0; if (s.on) this.setAttack(s.loop ? 0.012 : 0.0015); this.env = 1; this.relCoef = 1; this.fadeStep = 0; this.tailMiss = false; this.level = gain;
    const lag = Math.round(((s.lag ?? 0) * s.rate) / 48000);
    this.oL = Math.max(0, -lag); this.oR = Math.max(0, lag); this.cL = s.gl ?? 1; this.cR = s.gr ?? 1;
    this.inc = 2 ** ((note - s.root + (s.tune ?? 0) / 100) / 12) * (s.rate / ctxRate);
    if (s.totalFrames > s.headFrames && !s.tail && !s.tailPending) { s.tailPending = true; need?.(s.id); }
  }

  /** ataque suave em segundos (pads) */
  setAttack(sec: number): void { if (sec > 0.001) { this.att = 0; this.attStep = 1 / (sec * this.ctxRate); } }
  /** escurece a voz (0..1): dentro de uma camada gravada, o toque mais fraco soa mais macio, sem degrau */
  setSoft(x: number): void { this.mixLp = 1 - (1 - x) * this.shelf; this.lpK = 1 - Math.exp((-2 * Math.PI * Math.min(9000, 700 + 440 * 2 ** ((this.note - 69) / 12) * 2.5)) / this.ctxRate); }

  /** síntese em tempo real no lugar da gravação */
  private va: Va | null = null; vaOn = false;
  startVa(p: VaPatch, c: SynthCfg, note: number, vel: number, gain: number, ctxRate: number, from: number | null): void {
    if (this.active) this.stop();
    this.wait = 0; this.va ??= new Va(ctxRate); this.vaOn = true; this.note = note; this.ctxRate = ctxRate; this.level = gain; this.tailMiss = false; this.va.start(p, c, note, vel, gain, from);
  }
  retune(note: number, c: SynthCfg): void { this.note = note; this.va?.retune(note, c); }
  get hz(): number | null { return this.vaOn ? this.va!.hz : null; }
  /** some em linha reta em `sec` segundos (troca dos pads contínuos) */
  fadeOut(sec: number): void { if (this.s) this.fadeStep = Math.max(1e-9, this.env) / (sec * this.ctxRate); }

  get active(): boolean { return this.s !== null || this.vaOn; }

  /** nota solta que ainda soa pelo sustain automático */
  ringing = false;
  /** Release até -80 dB em `timeSec`; `hang` é o sustain automático, que só alonga. */
  release(timeSec: number, hang = 0): void {
    this.ringing = hang > 0; if (this.vaOn) { this.va!.release(hang); return; }
    if (!this.s || this.fadeStep) return;
    this.relCoef = Math.exp(Math.log(SILENCE) / Math.max(0.01, timeSec, hang) / this.ctxRate);
  }

  steal(): void { if (this.vaOn) this.va!.steal(); else if (this.s) this.fadeStep = this.env / (0.005 * this.ctxRate); }

  stop(): void {
    if (this.s) this.s.users = Math.max(0, (this.s.users ?? 1) - 1);
    this.ringing = false; this.vaOn = false; this.s = null; this.note = -1; this.bus = null; this.strip = null;
  }

  /** Soma a voz em out[from..to). Devolve false quando terminou. */
  render(outL: Float32Array, outR: Float32Array, from = 0, to = outL.length): boolean {
    if (this.wait > 0) { const k = Math.min(this.wait, to - from); this.wait -= k; from += k; if (from >= to) return true; }
    if (this.vaOn) { this.va!.pb = this.bendB * 100; const pk = this.va!.render(outL, outR, from, to); if (pk < 0) { this.stop(); return false; } this.level += (pk - this.level) * (pk > this.level ? 1 : 0.1); return true; }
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
    const { oL, oR } = this, om = oL + oR;
    const lp = s.loop, l1 = lp ? lp[1] : Infinity, ll = lp ? lp[1] - lp[0] : 0;
    const end = lp ? Infinity : avail - 3 - om;
    const fadeAt = avail < s.totalFrames ? avail - om - Math.max(1, ov) : Infinity;
    let { pos, env, fadeStep } = this;
    const { inc, relCoef } = this, i0b = this.bendA || this.bendB ? inc * 2 ** (this.bendA / 12) : inc, i1b = this.bendB ? inc * 2 ** (this.bendB / 12) : inc;
    const { cL, cR, mixLp, lpK, attStep, sk } = this; let { zL, zR, att, sg, sn } = this, pk = 0;
    for (let i = from; i < to; i++) {
      if (pos >= end || env <= (fadeStep ? 0 : SILENCE)) { this.stop(); return false; }
      // falta áudio adiante (cauda ainda não chegou): some suavemente no que resta
      if (!fadeStep && pos >= fadeAt) { fadeStep = (env * inc) / Math.max(1, avail - om - pos); this.tailMiss = true; }
      if (pos >= l1) pos -= ll;
      const i0 = pos | 0, f = pos - i0;
      let a0, a1, a2, a3, b0, b1, b2, b3;
      const l0 = i0 + oL, r0 = i0 + oR;
      if (i0 + om + 2 < ts || !tl) {
        a0 = hl[l0 > 0 ? l0 - 1 : 0]; a1 = hl[l0]; a2 = hl[l0 + 1]; a3 = hl[l0 + 2];
        b0 = hr[r0 > 0 ? r0 - 1 : 0]; b1 = hr[r0]; b2 = hr[r0 + 1]; b3 = hr[r0 + 2];
      } else if (i0 - 1 >= hf) {
        const j = l0 - ts, k = r0 - ts;
        a0 = tl[j - 1]; a1 = tl[j]; a2 = tl[j + 1]; a3 = tl[j + 2];
        b0 = tr![k - 1]; b1 = tr![k]; b2 = tr![k + 1]; b3 = tr![k + 2];
      } else {
        a0 = at(hl, tl, l0 - 1, hf, ts, ov); a1 = at(hl, tl, l0, hf, ts, ov);
        a2 = at(hl, tl, l0 + 1, hf, ts, ov); a3 = at(hl, tl, l0 + 2, hf, ts, ov);
        b0 = at(hr, tr!, r0 - 1, hf, ts, ov); b1 = at(hr, tr!, r0, hf, ts, ov);
        b2 = at(hr, tr!, r0 + 1, hf, ts, ov); b3 = at(hr, tr!, r0 + 2, hf, ts, ov);
      }
      const t = i / n;
      if (sn > 0) { sn--; sg *= sk; }
      const e = S * env * g * sg;
      let yl = herm(a0, a1, a2, a3, f) * e * cL, yr = herm(b0, b1, b2, b3, f) * e * cR;
      if (mixLp) { zL += (yl - zL) * lpK; zR += (yr - zR) * lpK; yl += (zL - yl) * mixLp; yr += (zR - yr) * mixLp; }
      if (att < 1) { const q = att * att * (3 - 2 * att); yl *= q; yr *= q; att += attStep; }
      if (yl > pk) pk = yl; else if (-yl > pk) pk = -yl;
      outL[i] += yl * (bus.prevL + (bus.curL - bus.prevL) * t);
      outR[i] += yr * (bus.prevR + (bus.curR - bus.prevR) * t);
      pos += i0b + (i1b - i0b) * t;
      if (fadeStep) env -= fadeStep; else env *= relCoef;
    }
    this.level += (pk - this.level) * (pk > this.level ? 1 : 0.1);
    this.zL = Math.abs(zL) < 1e-20 ? 0 : zL; this.zR = Math.abs(zR) < 1e-20 ? 0 : zR; this.att = att; this.sg = sg; this.sn = sn;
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
