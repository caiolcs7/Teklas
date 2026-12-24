import { parseMidi, route } from '../core/router';
import { stageVelGain } from '../core/velocity';
import type { Preset } from '../core/types';
import { pickSample, type SampleRef } from '../samples/manifest';
import { SamplerVoice } from './sampler-voice';
import { VoiceManager } from './voice-manager';
import { Master } from './master';
import { Strip } from './strip';
import { Arp } from './arp';
import { Va } from './va';
import { VA } from '../core/va-patches';
import type { LayerFx } from '../core/types';
import { INSTRUMENTS, autoSustain, type Eq } from '../core/instruments';
import { defaultSynth } from '../core/preset';
import { bendOf } from '../core/bend';

export type EngineMsg =
  | { t: 'midi'; d: Uint8Array; at?: number }
  | { t: 'preset'; p: Preset }
  | { t: 'samples'; instrument: string; s: SampleRef[]; append?: boolean }
  | { t: 'unload'; instrument: string }
  | { t: 'forget'; instrument: string; id: string }
  | { t: 'tail'; id: string; data: Int16Array[] }
  | { t: 'tailFailed'; id: string }
  | { t: 'gain'; layerId: number; vol: number; pan: number }
  | { t: 'timing'; precise: boolean }
  | { t: 'ping'; id: number }
  | { t: 'mono'; on: boolean }
  /** pad contínuo: id do som (null = parar), volume, efeitos e tempo de troca em s */
  | { t: 'drone'; id: string | null; vol: number; fx: LayerFx; fade: number; prof?: Eq }
  /** bateria: kit, volume, efeitos e se a oitava mais grave do teclado toca as peças */
  | { t: 'drums'; inst: string; vol: number; fx: LayerFx; keys: boolean; /** volume de cada peça */ levels?: number[] }
  | { t: 'hit'; pad: number; vel: number }
  | { t: 'lite'; on: boolean }
  /** segura a cauda do reverb como um pad sem fim */
  | { t: 'freeze'; on: boolean }
  /** mixagem para tocar com banda */
  | { t: 'band'; on: boolean }
  | { t: 'autosus'; /** segundos; 0 desliga */ sec: number }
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
const HITS = 20;
/** chaves de notas do arpejador ficam acima das físicas */
const ARP = 1000;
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
export function colorVel(vel: number, bright: number, amount = 1): number {
  return Math.max(1, Math.min(127, vel + (16 + bright * 22) * amount * Math.min(1, vel / 50)));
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
  /** canais do preset atual; ao trocar de preset os antigos continuam (com seu som) até as notas acabarem */
  private strips = new Map<number, Strip>();
  private retired: Strip[] = [];
  private busK: number;
  private held = new Map<number, string[]>();
  private clock = 0;
  private master: Master;
  private levelOf = (v: number) => this.voices[v].level * ((this.voices[v].strip as Strip | null)?.gain.curL ?? 0);
  private outbox: EngineOut[] = [];
  private outSpare: EngineOut[] = [];
  private need = (id: string) => this.outbox.push({ t: 'need', id });
  private lru = new Map<string, number>(); // id → frames
  private tailFrames = 0;
  private precise = false;
  private queue: { d: Uint8Array; at: number }[] = [];
  private blockTime = 0;
  private pedal = false;
  private arp: Arp;
  private monos = new Map<string, Strip>();
  private uid = 0;
  private droneStrip: Strip | null = null; private droneId: string | null = null; private droneWait = false; private droneFade = 3; private drones: SamplerVoice[] = [];
  private hits: SamplerVoice[] = []; private drumStrip: Strip | null = null; private drumKeys = false; private drumLv: number[] = []; private turn = 0;
  private bendNow = 0; private bendPrev = 0; private bendFrom = 0; private bendTo = 0; private bendP = 1; private bendStep = 1; private bendKeys: { note: number; semi: number; secs: number }[] = []; private vibKeys = new Set<number>(); private vibWheel = 0; private vibAmt = 0; private vibPh = 0; private bendOut = 0; private bendPedal = false;
  private band = false; private frames = 0; private strumAt = -1e9; private strumN = 0;
  notesVersion = 0;
  readonly stats = { hardStops: 0, releaseHits: 0, pedalHits: 0, tailMiss: 0 };

  constructor(private sampleRate: number, maxVoices: number, private tailBudget = sampleRate * 60 * 15, private raw = false) {
    this.vm = new VoiceManager(maxVoices);
    this.voices = Array.from({ length: maxVoices }, () => new SamplerVoice());
    for (let i = 0; i < maxVoices * 2; i++) this.spare.push(new SamplerVoice());
    for (let i = 0; i < FX_VOICES; i++) this.fx.push(new SamplerVoice());
    for (let i = 0; i < HITS; i++) this.hits.push(new SamplerVoice());
    this.master = new Master(sampleRate);
    this.arp = new Arp(sampleRate, (n, v) => this.trigger(n + ARP, n, v, true), (n) => this.untrigger(n + ARP, true));
    this.busK = 1 - Math.exp(-128 / (0.015 * sampleRate));
  }

  message(m: EngineMsg): void {
    switch (m.t) {
      case 'preset': this.setPreset(m.p); break;
      case 'samples': this.addSamples(m.instrument, m.s, m.append); break;
      case 'forget': this.byId.delete(m.id); this.samples.set(m.instrument, (this.samples.get(m.instrument) ?? []).filter((x) => x.id !== m.id)); break;
      case 'unload': this.unload(m.instrument); break;
      case 'tail': this.addTail(m.id, m.data); break;
      case 'tailFailed': { const x = this.byId.get(m.id); if (x) x.tailPending = false; break; }
      case 'gain': { const c = this.strips.get(m.layerId); if (c) c.gain.set(this.gainOf(m.vol, c.inst), m.pan); break; }
      case 'timing':
        this.precise = m.precise;
        if (!m.precise) { const q = this.queue; this.queue = []; for (const e of q) this.midi(e.d); }
        break;
      case 'ping': this.outbox.push({ t: 'pong', id: m.id }); break;
      case 'lite': Va.lite = m.on; break;
      case 'mono': this.master.mono = m.on; break;
      case 'drone': this.setDrone(m.id, m.vol, m.fx, m.fade, m.prof); break;
      case 'drums': this.drumLv = m.levels ?? []; this.setDrums(m.inst, m.vol, m.fx, m.keys); break;
      case 'hit': if (this.drumStrip) this.hit(this.drumStrip, m.pad, m.vel); break;
      case 'freeze': this.master.freeze(m.on); break;
      case 'band': this.band = m.on; if (this.preset) this.setPreset(this.preset); break;
      case 'autosus': this.autoSus = m.sec; break;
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
  arpNotes(): number[] { return [...this.held.keys()].filter((k) => k >= ARP).map((k) => k - ARP).sort((a, b) => a - b); }
  activeNotes(): number[] { return [...new Set([...this.held.keys()].map((k) => (k >= ARP ? k - ARP : k)))].sort((a, b) => a - b); }

  private gainOf(vol: number, inst: string): number { return taper(vol) * (this.preset?.masterVolume ?? 1) * HEADROOM * (INSTRUMENTS[inst]?.gain ?? 1); }

  private retire(c: Strip): void { c.stack.length = 0; const g = c.gain; g.tgtL = g.prevL = g.curL; g.tgtR = g.prevR = g.curR; if (!c.asleep) this.retired.push(c); }

  private setPreset(p: Preset): void {
    const same = this.preset?.id === p.id, first = !this.preset;
    this.preset = p;
    for (const [id, c] of this.strips) { const l = p.layers.find((x) => x.id === id); if (!same || !l || l.instrument !== c.inst) { this.retire(c); this.strips.delete(id); } }
    for (const l of p.layers) {
      let c = this.strips.get(l.id); const fresh = !c;
      if (!c) { c = new Strip(this.sampleRate, l); this.strips.set(l.id, c); } c.band = this.band; c.set(l.fx, l.synth, fresh, p.bpm);
      c.gain.set(this.gainOf(l.volume, l.instrument), l.pan); if (fresh) c.gain.snap();
    }
    if (!same) { this.arp.clear(); this.bendKeys.length = 0; this.vibKeys.clear(); this.bendPedal = false; this.bendTarget(0, 0.05); }
    this.arp.set(p.arp, p.bpm);
    this.master.set(p, first);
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
    if (inst === 'drone') this.startDrone();
  }

  /** libera a memória de um instrumento fora de uso; vozes que ainda soam seguem com a sua referência */
  private unload(inst: string): void {
    for (const k of [inst, `${inst}:rel`, `${inst}:pedal`]) { for (const s of this.samples.get(k) ?? []) { this.byId.delete(s.id); const f = this.lru.get(s.id); if (f !== undefined) { this.lru.delete(s.id); this.tailFrames -= f; } } this.samples.delete(k); }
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
    else if (ev.type === 'bend') this.bendTarget(ev.value * 2, 0.008);
    else if (ev.type === 'cc') {
      if (ev.cc === 1) this.vibWheel = ev.value / 127;
      if (ev.cc === 64) this.sustain(ev.value >= 64);
      else if (ev.cc === 120 || ev.cc === 123) this.panic();
      else if (ev.cc === 121) this.sustain(false);
    }
  }

  /** leva o bend até `semi` em `secs`, com partida e chegada suaves como um dedo na corda */
  private bendTarget(semi: number, secs: number): void { if (semi === this.bendTo && this.bendP >= 1) return; this.bendFrom = this.bendNow; this.bendTo = semi; this.bendP = 0; this.bendStep = 128 / (secs * this.sampleRate); }
  private moveBend(): void {
    this.bendPrev = this.bendOut;
    if (this.bendP < 1) { this.bendP = Math.min(1, this.bendP + this.bendStep); const q = this.bendP; this.bendNow = this.bendFrom + (this.bendTo - this.bendFrom) * q * q * (3 - 2 * q); }
    const want = Math.max(this.vibWheel, this.vibKeys.size ? 1 : 0); this.vibAmt += (want - this.vibAmt) * 0.025; if (this.vibAmt < 1e-3 && !want) this.vibAmt = 0;
    this.vibPh = this.vibAmt ? this.vibPh + (128 * 5.7) / this.sampleRate : 0; this.bendOut = this.bendNow + (this.vibAmt ? 0.38 * this.vibAmt * Math.sin(2 * Math.PI * this.vibPh) : 0);
  }
  /** tecla de comando do bend; true = a nota não toca */
  private bendKey(phys: number, vel: number): boolean {
    if (!this.preset!.bend.keys) return false; const b = bendOf(phys, this.drumKeys); if (b === null) return false;
    if (b === 'vib') this.vibKeys.add(phys);
    // toque fraco sobe devagar, toque forte sobe na hora
    else { const secs = 0.32 - 0.27 * (vel / 127); this.bendKeys.push({ note: phys, semi: b, secs }); this.bendTarget(b, secs); }
    this.held.set(phys, []); this.notesVersion++; return true;
  }
  private bendOff(phys: number): void {
    this.vibKeys.delete(phys); const i = this.bendKeys.findIndex((x) => x.note === phys); if (i < 0) return; this.bendKeys.splice(i, 1);
    const top = this.bendKeys[this.bendKeys.length - 1]; this.bendTarget(top ? top.semi : this.bendPedal ? 2 : 0, 0.09);
  }

  private setDrums(inst: string, vol: number, fx: LayerFx, keys: boolean): void {
    this.drumKeys = keys; if (this.drumStrip && this.drumStrip.inst !== inst) { this.retire(this.drumStrip); this.drumStrip = null; }
    const y = defaultSynth(), fresh = !this.drumStrip, c = (this.drumStrip ??= new Strip(this.sampleRate, { instrument: inst, fx, synth: y })); c.own = true; c.set(fx, y); c.gain.set(taper(vol) * HEADROOM * (INSTRUMENTS[inst]?.gain ?? 1), 0); if (fresh) c.gain.snap();
  }
  /** toca uma peça do kit: soa até o fim; o prato fechado abafa o aberto */
  private hit(strip: Strip, pad: number, vel: number): void {
    const set = this.samples.get(strip.inst), def = INSTRUMENTS[strip.inst]; if (!set?.length || !def?.kit) return; const [shut, open] = def.kit.hat;
    if (pad === shut) for (const v of this.hits) if (v.active && v.strip === strip && v.layerId === open) v.release(0.09);
    let k = this.hits.findIndex((v) => !v.active); if (k < 0) { k = 0; for (let i = 1; i < HITS; i++) if (this.hits[i].level < this.hits[k].level) k = i; const f = this.takeFade(this.hits[k]); if (f) this.hits[k] = f; }
    const v = this.hits[k], s = pickSample(set, 36 + pad, vel, ++this.turn); v.start(s, s.root, stageVelGain(vel, def.dyn) * (strip === this.drumStrip ? this.drumLv[pad] ?? 1 : 1), strip.unity, this.sampleRate); v.strip = strip; v.inst = strip.inst; v.layerId = pad;
  }

  private sustain(on: boolean): void {
    if (this.preset?.bend.pedal && [...this.strips.values()].some((c) => c.bends)) { this.bendPedal = on; const top = this.bendKeys[this.bendKeys.length - 1]; this.bendTarget(on ? 2 : top ? top.semi : 0, on ? 0.14 : 0.1); return; }
    if (on !== this.pedal) for (const c of this.strips.values()) if (this.samples.has(`${c.inst}:pedal`)) { this.fxHit(`${c.inst}:pedal`, on ? 'D' : 'U', PEDAL_LEVEL, c); break; }
    this.pedal = on;
    this.releaseVoices(this.vm.setSustain(on), true);
  }

  private noteOn(phys: number, vel: number): void {
    const p = this.preset; if (!p) return; if (!this.held.size && !this.pedal) for (const c of this.strips.values()) c.downbeat();
    if (this.drumKeys && phys >= 36 && phys < 48) { if (this.drumStrip) this.hit(this.drumStrip, phys - 36, vel); this.held.set(phys, []); this.notesVersion++; return; }
    if (this.bendKey(phys, vel)) return;
    if (!p.arp.on) { this.trigger(phys, phys, vel); return; }
    this.trigger(phys, phys, vel, false); // camadas fora do arpejador tocam normalmente
    if (route(p, phys, vel).some((t) => p.layers.find((l) => l.id === t.layerId)!.arp)) this.arp.noteOn(phys, vel);
  }
  private noteOff(phys: number): void { this.bendOff(phys); this.arp.noteOff(phys); this.untrigger(phys, false, this.autoSus); }
  /** sustain automático, para tocar sem pedal; só na nota solta com a mão: pedal e arpejador abafam como sempre */
  private autoSus = 0;

  /** abre as vozes de uma nota; `slot` identifica quem a soltou depois (tecla ou arpejador) */
  private trigger(slot: number, note: number, vel: number, arp?: boolean): void {
    const p = this.preset!; if (this.held.has(slot)) this.untrigger(slot, slot >= ARP);
    const keys: string[] = [];
    for (const t of route(p, note, vel, arp)) {
      const layer = p.layers.find((l) => l.id === t.layerId)!, strip = this.strips.get(layer.id)!, def = INSTRUMENTS[layer.instrument], patch = VA[layer.instrument];
      if (this.autoSus) for (const v of this.voices) if (v.ringing && v.note === t.note && v.layerId === layer.id) v.release(0.3); // a mesma nota de novo: a cauda anterior sai, senão as repetições se somam
      if (patch?.mono) { keys.push(this.monoOn(strip, layer.id, layer.instrument, slot, t.note, t.velocity)); continue; }
      if (def?.kit) { this.hit(strip, note % 12, t.velocity); continue; }
      const set = this.samples.get(layer.instrument); if (!patch && !set?.length) continue;
      const key = `${t.layerId}:${t.note}:${slot}`, v = this.open(key, strip, layer.id, layer.instrument, t.velocity);
      if (patch) v.startVa(patch, strip.synth, t.note, t.velocity / 127, stageVelGain(t.velocity, def.dyn), this.sampleRate, null);
      else {
        const cv = colorVel(t.velocity, layer.fx.eq.high / 12, def?.color ?? 1), s = pickSample(set!, t.note, cv, ++this.turn); v.start(s, t.note, stageVelGain(t.velocity, def?.dyn ?? 24), strip.unity, this.sampleRate, this.need);
        if (def?.strum && !arp) { if (this.frames - this.strumAt > this.sampleRate * 0.03) { this.strumN = 0; this.strumAt = this.frames; } else this.strumN = Math.min(5, this.strumN + 1); v.wait = Math.round(this.strumN * def.strum * this.sampleRate); }
        if (layer.synth.attack) v.setAttack(layer.synth.attack);
        const span = s.velHigh - s.velLow; if (def?.dyn && span > 12) v.setSoft(Math.max(0, 1 - (cv - s.velLow) / span) * Math.min(0.28, span / 180));
        if (s.tail) { const f = this.lru.get(s.id)!; this.lru.delete(s.id); this.lru.set(s.id, f); }
      }
      this.dress(v, strip, layer.id, layer.instrument, t.velocity); keys.push(key);
    }
    if (!keys.length && arp === true) return;
    this.held.set(slot, keys); this.notesVersion++;
  }
  private open(key: string, _s: Strip, _l: number, _i: string, _v: number): SamplerVoice { const r = this.vm.noteOn(key, this.clock++, this.levelOf); this.releaseVoices(r.released, false); if (r.stolen !== null) this.toFade(r.stolen); return this.voices[r.voice]; }
  private dress(v: SamplerVoice, strip: Strip, layerId: number, inst: string, vel: number): void { v.strip = strip; v.vel = vel; v.layerId = layerId; v.inst = inst; }

  /** solo monofônico: a nota nova toma a voz (legato com glide); soltar volta para a anterior ainda presa */
  private monoOn(strip: Strip, layerId: number, inst: string, slot: number, note: number, vel: number): string {
    const key = (strip.monoKey ||= `mono:${++this.uid}`), patch = VA[inst]; this.monos.set(key, strip); const y = strip.synth, i = this.vm.find(key), legato = strip.stack.length > 0 && i >= 0; strip.stack.push({ phys: slot, note });
    if (legato) { this.vm.hold(i); this.voices[i].retune(note, y); return key; }
    const from = i >= 0 ? this.voices[i].hz : null, v = this.open(key, strip, layerId, inst, vel); v.startVa(patch, y, note, vel / 127, stageVelGain(vel, INSTRUMENTS[inst].dyn), this.sampleRate, from); this.dress(v, strip, layerId, inst, vel); return key;
  }
  private untrigger(slot: number, force = false, hang = 0): void {
    const keys = this.held.get(slot); if (!keys) return; this.held.delete(slot); this.notesVersion++;
    for (const k of keys) {
      const strip = this.monos.get(k);
      if (strip) { const j = strip.stack.findIndex((x) => x.phys === slot), top = j === strip.stack.length - 1; if (j >= 0) strip.stack.splice(j, 1); if (strip.stack.length) { const i = this.vm.find(k); if (top && i >= 0) this.voices[i].retune(strip.stack[strip.stack.length - 1].note, strip.synth); continue; } }
      this.releaseVoices(this.vm.noteOff(k, force), true, hang);
    }
  }

  private setDrone(id: string | null, vol: number, fx: LayerFx, fade: number, prof?: Eq): void {
    const synth = { cutoff: 0, reso: 0, attack: 0, release: 0.5, glide: 0, vibrato: 0 }, c = (this.droneStrip ??= new Strip(this.sampleRate, { instrument: 'drone', fx, synth })); c.own = true; c.prof = prof ?? null; c.set(fx, synth); c.gain.set(taper(vol) * HEADROOM * 0.6, 0); this.droneFade = fade;
    if (id === this.droneId) return; this.droneId = id; for (const v of this.drones) if (v.active) v.fadeOut(id ? fade * 1.25 : fade); this.droneWait = !!id; this.startDrone();
  }
  /** começa quando a gravação chega; até lá o pad anterior já está saindo devagar */
  private startDrone(): void {
    if (!this.droneWait || !this.droneId) return; const s = this.byId.get(this.droneId); if (!s) return; this.droneWait = false;
    let v = this.drones.find((x) => !x.active); if (!v) { if (this.drones.length < 6) { v = new SamplerVoice(); this.drones.push(v); } else { v = this.drones.reduce((a, b) => (b.level < a.level ? b : a)); v.stop(); } }
    v.start(s, s.root, 1, this.droneStrip!.unity, this.sampleRate); v.setAttack(this.droneFade); v.strip = this.droneStrip; v.inst = 'drone';
  }

  /** abafa as vozes; `noise` dispara o som de soltura (o abafador caindo), limitado por evento */
  private releaseVoices(vs: number[], noise: boolean, sus = 0): void {
    let k = 0;
    const scale = vs.length > 1 ? 1 / Math.sqrt(vs.length) : 1;
    for (const v of vs) {
      const voice = this.voices[v];
      if (!voice.active) continue;
      const hang = sus && autoSustain(voice.inst, voice.note, sus);
      if (noise && !hang && voice.s && voice.strip && voice.note < 89 && k < MAX_NOISE_PER_EVENT) {
        k++;
        this.fxHit(`${voice.inst}:rel`, voice.note, RELEASE_LEVEL * scale * (voice.vel / 127) ** 2, voice.strip as Strip);
      }
      const rel = INSTRUMENTS[voice.inst]?.release ?? 'piano';
      voice.release(rel === 'piano' ? releaseFor(voice.note) : rel * 2.2, hang);
    }
  }

  /** voz de efeito (soltura, pedal): `which` é nota (soltura) ou 'D'/'U' (pedal) */
  private fxHit(inst: string, which: number | 'D' | 'U', gain: number, strip: Strip): void {
    const set = this.samples.get(inst);
    if (!set?.length || gain <= 0) return;
    let s: SampleRef | undefined;
    if (typeof which === 'number') { s = pickSample(set, which, 64); if (Math.abs(s.root - which) > 1) return; }
    else { const c = set.filter((x) => x.id.startsWith(`pedal${which}`)); s = c[this.clock++ % Math.max(1, c.length)]; }
    if (!s) return;
    const v = this.fx[this.fxNext];
    if (v.active) { this.fx[this.fxNext] = this.takeFade(v) ?? v; }
    const fresh = this.fx[this.fxNext];
    fresh.start(s, s.root, gain, strip.unity, this.sampleRate);
    fresh.strip = strip;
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
    this.arp.clear();
    for (const c of this.monos.values()) c.stack.length = 0;
    for (const v of this.drones) if (v.active) v.fadeOut(0.15);
    this.droneId = null; this.droneWait = false; this.master.freeze(false, 0.1);
    for (const v of this.hits) if (v.active) v.fadeOut(0.02);
    this.bendKeys.length = 0; this.vibKeys.clear(); this.vibWheel = 0; this.bendPedal = false; this.bendTarget(0, 0.02);
    this.queue.length = 0;
    this.notesVersion++;
    for (const v of this.vm.allNotesOff()) this.toFade(v);
    for (let v = 0; v < this.voices.length; v++) { this.voices[v].stop(); this.vm.markFree(v); }
    for (let i = 0; i < FX_VOICES; i++) if (this.fx[i].active) { const f = this.takeFade(this.fx[i]); if (f) this.fx[i] = f; }
  }

  process(outL: Float32Array, outR: Float32Array): void {
    outL.fill(0); outR.fill(0); this.moveBend(); this.frames += outL.length;
    if (this.drumStrip) { this.drumStrip.gain.step(this.busK); this.drumStrip.clear(); }
    for (const c of this.strips.values()) { c.gain.step(this.busK); c.clear(); }
    for (const c of this.retired) c.clear();
    if (this.droneStrip) { this.droneStrip.gain.step(this.busK); this.droneStrip.clear(); }
    const n = outL.length;
    if (!this.queue.length) { this.renderAll(0, n); }
    else {
      // tempo preciso: cada evento no seu frame, com 1 bloco de atraso fixo
      let from = 0;
      this.queue.sort((a, b) => a.at - b.at);
      while (this.queue.length) {
        let f = Math.round((this.queue[0].at + n / this.sampleRate - this.blockTime) * this.sampleRate);
        if (f > 2 * n) f = from; // horário fora da realidade: toca agora em vez de segurar
        else if (f >= n) break;
        const at = Math.max(from, Math.min(n, f));
        if (at > from) { this.renderAll(from, at); from = at; }
        this.midi(this.queue.shift()!.d);
      }
      if (from < n) this.renderAll(from, n);
    }
    this.mix(outL, outR);
  }

  /** efeitos de cada canal, fader e envios; raw: só as vozes (medições e testes) */
  private mix(outL: Float32Array, outR: Float32Array): void {
    const m = this.master; m.revL.fill(0); m.revR.fill(0); m.roomL.fill(0); m.roomR.fill(0); m.echL.fill(0); m.echR.fill(0);
    for (const c of this.strips.values()) this.mixStrip(c, outL, outR);
    for (let i = this.retired.length - 1; i >= 0; i--) { this.mixStrip(this.retired[i], outL, outR); if (this.retired[i].asleep) { this.retired[i] = this.retired[this.retired.length - 1]; this.retired.pop(); } }
    if (this.droneStrip) this.mixStrip(this.droneStrip, outL, outR);
    if (this.drumStrip) this.mixStrip(this.drumStrip, outL, outR);
    if (!this.raw) m.process(outL, outR);
  }
  private mixStrip(c: Strip, outL: Float32Array, outR: Float32Array): void {
    let active = false;
    for (const v of this.voices) if (v.strip === c) { active = true; break; }
    if (!active) for (const v of this.fading) if (v.strip === c) { active = true; break; }
    if (!active) for (const v of this.drones) if (v.active && v.strip === c) { active = true; break; }
    if (!active) for (const v of this.hits) if (v.active && v.strip === c) { active = true; break; }
    if (!active) for (const v of this.fx) if (v.strip === c) { active = true; break; }
    if (this.raw) c.asleep = false; else if (!c.process(active || c.fresh, this.pedal)) return;
    c.fresh = false;
    const { L, R, gain: g, rev, echo } = c, m = this.master, n = outL.length, own = c.own, wL = own ? m.roomL : m.revL, wR = own ? m.roomR : m.revR;
    for (let i = 0; i < n; i++) {
      const t = i / n, a = L[i] * (g.prevL + (g.curL - g.prevL) * t), b = R[i] * (g.prevR + (g.curR - g.prevR) * t);
      outL[i] += a; outR[i] += b; wL[i] += a * rev; wR[i] += b * rev; m.echL[i] += a * echo; m.echR[i] += b * echo;
    }
  }

  private play(v: SamplerVoice, from: number, to: number): boolean { const c = v.strip as Strip | null; if (!c) { v.stop(); return false; } c.wake(); if (c.bends) { v.bendA = this.bendPrev; v.bendB = this.bendOut; } else v.bendA = v.bendB = 0; return v.render(c.L, c.R, from, to); }

  private renderAll(from: number, to: number): void {
    if (!this.arp.active && !this.arp.busy) { this.arp.advance(to - from); this.renderVoices(from, to); return; }
    while (from < to) { this.arp.fire(); const d = Math.max(1, this.arp.until(to - from)); this.renderVoices(from, from + d); this.arp.advance(d); from += d; }
  }
  private renderVoices(from: number, to: number): void {
    for (const v of this.drones) if (v.active) this.play(v, from, to);
    for (let v = 0; v < this.voices.length; v++) {
      const voice = this.voices[v];
      if (voice.active && !this.play(voice, from, to)) {
        if (voice.tailMiss) this.stats.tailMiss++;
        this.vm.markFree(v);
      }
    }
    for (const v of this.hits) if (v.active) this.play(v, from, to);
    for (const v of this.fx) if (v.active) this.play(v, from, to);
    const fd = this.fading;
    for (let i = fd.length - 1; i >= 0; i--) {
      const f = fd[i];
      if (!this.play(f, from, to)) { fd[i] = fd[fd.length - 1]; fd.pop(); this.spare.push(f); }
    }
  }
}
