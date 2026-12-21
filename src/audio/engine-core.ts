import { parseMidi, route } from '../core/router';
import { stageVelGain } from '../core/velocity';
import type { Preset } from '../core/types';
import { pickSample, type SampleRef } from '../samples/manifest';
import { SamplerVoice } from './sampler-voice';
import { VoiceManager } from './voice-manager';
import { Master } from './master';
import { Bus } from './bus';

export type EngineMsg =
  | { t: 'midi'; d: Uint8Array; at?: number }
  | { t: 'preset'; p: Preset }
  | { t: 'samples'; instrument: string; s: SampleRef[]; append?: boolean }
  | { t: 'tail'; id: string; data: Int16Array[] }
  | { t: 'tailFailed'; id: string }
  | { t: 'gain'; layerId: number; vol: number; pan: number }
  | { t: 'timing'; precise: boolean }
  | { t: 'ping'; id: number }
  | { t: 'mono'; on: boolean }
  | { t: 'panic' };

export type EngineOut =
  | { t: 'need'; id: string }
  | { t: 'dropped'; id: string }
  | { t: 'pong'; id: number };

/** nível de saída: toque normal perto de -17 LUFS (medido em tools/measure-mix.ts); compressor e limiter seguram os picos */
const HEADROOM = 2;
const RELEASE_LEVEL = 0.9;
const PEDAL_LEVEL = 0.45;
const FX_VOICES = 24;
/** máximo de ruídos de soltura num único evento (soltar o pedal com muitas notas) */
const MAX_NOISE_PER_EVENT = 8;
/** curva do fader: posição² (≈ -12 dB no meio), sensação de console */
const taper = (v: number) => v * v;

/** Tempo de release do abafador: graves mais longos; acima de F6 (89) o piano não tem abafador. */
export function releaseFor(note: number): number {
  if (note >= 89) return 6;
  const t = Math.min(1, Math.max(0, (note - 21) / 67));
  return 0.6 - 0.3 * t;
}

/**
 * Cor do timbre: como o nível é calibrado, dá para usar uma camada mais (ou menos) brilhante da própria
 * gravação sem mudar o volume. O pianíssimo quase não se desloca, para continuar macio.
 */
export function colorVel(vel: number, bright: number): number {
  return Math.max(1, Math.min(127, vel + (16 + bright * 22) * Math.min(1, vel / 50)));
}

export class EngineCore {
  private preset: Preset | null = null;
  private samples = new Map<string, SampleRef[]>();
  private byId = new Map<string, SampleRef>();
  private vm: VoiceManager;
  private voices: SamplerVoice[];
  private fading: SamplerVoice[] = [];
  private spare: SamplerVoice[] = [];
  private fx: SamplerVoice[] = [];
  private fxNext = 0;
  private fxBus = new Bus();
  /** ganho por camada do preset atual; um preset novo ganha buses novos e as notas antigas ficam nos seus */
  private buses = new Map<number, Bus>();
  private busK: number;
  private held = new Map<number, string[]>();
  private clock = 0;
  private master: Master;
  private levelOf = (v: number) => this.voices[v].level * (this.voices[v].bus?.curL ?? 0);
  private outbox: EngineOut[] = [];
  private outSpare: EngineOut[] = [];
  private need = (id: string) => this.outbox.push({ t: 'need', id });
  private lru = new Map<string, number>(); // id → frames
  private tailFrames = 0;
  private precise = false;
  private queue: { d: Uint8Array; at: number }[] = [];
  private blockTime = 0;
  private pedal = false;
  notesVersion = 0;
  readonly stats = { hardStops: 0, releaseHits: 0, pedalHits: 0, tailMiss: 0 };

  constructor(private sampleRate: number, maxVoices: number, private tailBudget = sampleRate * 60 * 15, private raw = false) {
    this.vm = new VoiceManager(maxVoices);
    this.voices = Array.from({ length: maxVoices }, () => new SamplerVoice());
    for (let i = 0; i < maxVoices * 2; i++) this.spare.push(new SamplerVoice());
    for (let i = 0; i < FX_VOICES; i++) this.fx.push(new SamplerVoice());
    this.master = new Master(sampleRate);
    this.busK = 1 - Math.exp(-128 / (0.015 * sampleRate));
  }

  message(m: EngineMsg): void {
    switch (m.t) {
      case 'preset': this.setPreset(m.p); break;
      case 'samples': this.addSamples(m.instrument, m.s, m.append); break;
      case 'tail': this.addTail(m.id, m.data); break;
      case 'tailFailed': { const x = this.byId.get(m.id); if (x) x.tailPending = false; break; }
      case 'gain': { const p = this.preset; this.buses.get(m.layerId)?.set(taper(m.vol) * (p?.masterVolume ?? 1) * HEADROOM, m.pan); break; }
      case 'timing':
        this.precise = m.precise;
        if (!m.precise) { const q = this.queue; this.queue = []; for (const e of q) this.midi(e.d); }
        break;
      case 'ping': this.outbox.push({ t: 'pong', id: m.id }); break;
      case 'mono': this.master.mono = m.on; break;
      case 'panic': this.panic(); break;
      case 'midi':
        if (this.precise && m.at !== undefined) this.queue.push({ d: m.d, at: m.at });
        else this.midi(m.d);
    }
  }

  /** início do próximo bloco em segundos de AudioContext (o worklet passa currentTime) */
  setTime(t: number): void { this.blockTime = t; }
  /** mensagens para a thread principal; troca de buffer sem alocar */
  drain(): EngineOut[] {
    const o = this.outbox;
    this.outSpare.length = 0;
    this.outbox = this.outSpare;
    this.outSpare = o;
    return o;
  }
  /** teto de vozes do momento (proteção contra falhas em aparelho lento) */
  setVoiceLimit(n: number): void { this.vm.limit = Math.max(8, Math.min(this.voices.length, n)); }
  get voiceLimit(): number { return this.vm.limit; }
  get idle(): boolean { return this.master.asleep; }
  sampleCount(instrument: string): number { return this.samples.get(instrument)?.length ?? 0; }
  activeVoices(): number { let n = 0; for (const v of this.voices) if (v.active) n++; return n; }
  activeNotes(): number[] { return [...this.held.keys()].sort((a, b) => a - b); }

  private setPreset(p: Preset): void {
    const same = this.preset?.id === p.id;
    if (!same) {
      // buses antigos congelam no valor atual: notas antigas não mudam nem "zumbem"
      for (const b of this.buses.values()) { b.tgtL = b.prevL = b.curL; b.tgtR = b.prevR = b.curR; }
      this.buses = new Map();
    }
    for (const l of p.layers) {
      let b = this.buses.get(l.id);
      const fresh = !b;
      if (!b) { b = new Bus(); this.buses.set(l.id, b); }
      b.set(taper(l.volume) * p.masterVolume * HEADROOM, l.pan);
      if (fresh) b.snap();
    }
    const firstFx = !this.preset;
    this.master.setTone(p.tone, firstFx);
    this.fxBus.set(p.masterVolume * HEADROOM, 0);
    if (firstFx) this.fxBus.snap();
    this.preset = p;
  }

  /** substitui pelo id: reenviar (nova tentativa de carga) não duplica nem separa objetos */
  private addSamples(inst: string, s: SampleRef[], append?: boolean): void {
    const cur = append ? (this.samples.get(inst) ?? []) : [];
    const ids = new Map(cur.map((x, i) => [x.id, i]));
    const out = cur.slice();
    for (const x of s) {
      const i = ids.get(x.id);
      if (i === undefined) { ids.set(x.id, out.length); out.push(x); } else out[i] = x;
      this.byId.set(x.id, x);
    }
    this.samples.set(inst, out);
  }

  private addTail(id: string, data: Int16Array[]): void {
    const s = this.byId.get(id);
    if (!s) return;
    s.tail = data; s.tailPending = false;
    const frames = data[0].length;
    const prev = this.lru.get(id);
    if (prev !== undefined) this.tailFrames -= prev;
    this.lru.delete(id); this.lru.set(id, frames); this.tailFrames += frames;
    if (this.tailFrames <= this.tailBudget) return;
    for (const [k, f] of this.lru) {
      if (this.tailFrames <= this.tailBudget) break;
      const x = this.byId.get(k)!;
      if (k === id || (x.users ?? 0) > 0) continue;
      x.tail = null; x.tailPending = false; this.lru.delete(k); this.tailFrames -= f;
      this.outbox.push({ t: 'dropped', id: k });
    }
  }

  private midi(d: Uint8Array): void {
    const ev = parseMidi(d);
    if (!ev) return;
    if (ev.type === 'noteon') this.noteOn(ev.note, ev.vel);
    else if (ev.type === 'noteoff') this.noteOff(ev.note);
    else if (ev.type === 'cc') {
      if (ev.cc === 64) this.sustain(ev.value >= 64);
      else if (ev.cc === 120 || ev.cc === 123) this.panic();
      else if (ev.cc === 121) this.sustain(false);
    }
  }

  private sustain(on: boolean): void {
    if (on !== this.pedal) this.fxHit(`${this.instrumentOf(0)}:pedal`, on ? 'D' : 'U', PEDAL_LEVEL);
    this.pedal = on;
    this.releaseVoices(this.vm.setSustain(on), true);
  }

  private instrumentOf(layerIdx: number): string { return this.preset?.layers[layerIdx]?.instrument ?? 'salamander'; }

  private noteOn(phys: number, vel: number): void {
    const p = this.preset;
    if (!p) return;
    if (this.held.has(phys)) this.noteOff(phys);
    const keys: string[] = [];
    for (const t of route(p, phys, vel)) {
      const layer = p.layers.find((l) => l.id === t.layerId)!;
      const set = this.samples.get(layer.instrument);
      if (!set?.length) continue;
      const key = `${t.layerId}:${t.note}:${phys}`;
      const r = this.vm.noteOn(key, this.clock++, this.levelOf);
      this.releaseVoices(r.released, false);
      if (r.stolen !== null) this.toFade(r.stolen);
      const s = pickSample(set, t.note, colorVel(t.velocity, p.tone.bright));
      const v = this.voices[r.voice];
      v.start(s, t.note, stageVelGain(t.velocity), this.buses.get(layer.id)!, this.sampleRate, this.need);
      v.vel = t.velocity; v.layerId = layer.id; v.inst = layer.instrument;
      if (s.tail) { const f = this.lru.get(s.id)!; this.lru.delete(s.id); this.lru.set(s.id, f); }
      keys.push(key);
    }
    this.held.set(phys, keys);
    this.notesVersion++;
  }

  private noteOff(phys: number): void {
    const keys = this.held.get(phys);
    if (!keys) return;
    this.held.delete(phys);
    this.notesVersion++;
    for (const k of keys) this.releaseVoices(this.vm.noteOff(k), true);
  }

  /** abafa as vozes; `noise` dispara o som de soltura (o abafador caindo), limitado por evento */
  private releaseVoices(vs: number[], noise: boolean): void {
    let k = 0;
    const scale = vs.length > 1 ? 1 / Math.sqrt(vs.length) : 1;
    for (const v of vs) {
      const voice = this.voices[v];
      if (!voice.s) continue;
      if (noise && voice.note < 89 && k < MAX_NOISE_PER_EVENT) {
        k++;
        this.fxHit(`${voice.inst}:rel`, voice.note, RELEASE_LEVEL * scale * (voice.vel / 127) ** 2, voice.bus ?? undefined);
      }
      voice.release(releaseFor(voice.note));
    }
  }

  /** voz de efeito (soltura, pedal): `which` é nota (soltura) ou 'D'/'U' (pedal) */
  private fxHit(inst: string, which: number | 'D' | 'U', gain: number, bus?: Bus): void {
    const set = this.samples.get(inst);
    if (!set?.length || gain <= 0) return;
    let s: SampleRef | undefined;
    if (typeof which === 'number') { s = pickSample(set, which, 64); if (Math.abs(s.root - which) > 1) return; }
    else { const c = set.filter((x) => x.id.startsWith(`pedal${which}`)); s = c[this.clock++ % Math.max(1, c.length)]; }
    if (!s) return;
    const v = this.fx[this.fxNext];
    if (v.active) { this.fx[this.fxNext] = this.takeFade(v) ?? v; }
    const fresh = this.fx[this.fxNext];
    fresh.start(s, s.root, gain, bus ?? this.fxBus, this.sampleRate);
    this.fxNext = (this.fxNext + 1) % FX_VOICES;
    if (typeof which === 'number') this.stats.releaseHits++; else this.stats.pedalHits++;
  }

  /** manda `old` para o fade e devolve um objeto livre para o lugar dele */
  private takeFade(old: SamplerVoice): SamplerVoice | null {
    let fresh = this.spare.pop();
    if (!fresh) {
      fresh = this.fading.shift();
      if (!fresh) { old.stop(); this.stats.hardStops++; return null; }
      fresh.stop(); this.stats.hardStops++;
    }
    old.steal();
    this.fading.push(old);
    return fresh;
  }

  private toFade(v: number): void {
    const old = this.voices[v];
    if (!old.active) return;
    const fresh = this.takeFade(old);
    if (fresh) this.voices[v] = fresh;
  }

  private panic(): void {
    this.held.clear();
    this.queue.length = 0;
    this.notesVersion++;
    for (const v of this.vm.allNotesOff()) this.toFade(v);
    for (let v = 0; v < this.voices.length; v++) { this.voices[v].stop(); this.vm.markFree(v); }
    for (let i = 0; i < FX_VOICES; i++) if (this.fx[i].active) { const f = this.takeFade(this.fx[i]); if (f) this.fx[i] = f; }
  }

  process(outL: Float32Array, outR: Float32Array): void {
    outL.fill(0); outR.fill(0);
    for (const b of this.buses.values()) b.step(this.busK);
    this.fxBus.step(this.busK);
    const n = outL.length;
    if (!this.queue.length) { this.renderAll(outL, outR, 0, n); }
    else {
      // tempo preciso: cada evento no seu frame, com 1 bloco de atraso fixo
      let from = 0;
      this.queue.sort((a, b) => a.at - b.at);
      while (this.queue.length) {
        let f = Math.round((this.queue[0].at + n / this.sampleRate - this.blockTime) * this.sampleRate);
        if (f > 2 * n) f = from; // horário fora da realidade: toca agora em vez de segurar
        else if (f >= n) break;
        const at = Math.max(from, Math.min(n, f));
        if (at > from) { this.renderAll(outL, outR, from, at); from = at; }
        this.midi(this.queue.shift()!.d);
      }
      if (from < n) this.renderAll(outL, outR, from, n);
    }
    if (!this.raw) this.master.process(outL, outR); // raw: só as vozes (medições e testes)
  }

  private renderAll(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    for (let v = 0; v < this.voices.length; v++) {
      const voice = this.voices[v];
      if (voice.active && !voice.render(outL, outR, from, to)) {
        if (voice.tailMiss) this.stats.tailMiss++;
        this.vm.markFree(v);
      }
    }
    for (const v of this.fx) if (v.active) v.render(outL, outR, from, to);
    const fd = this.fading;
    for (let i = fd.length - 1; i >= 0; i--) {
      const f = fd[i];
      if (!f.render(outL, outR, from, to)) { fd[i] = fd[fd.length - 1]; fd.pop(); this.spare.push(f); }
    }
  }
}
