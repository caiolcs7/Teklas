import { parseMidi, route } from '../core/router';
import { sfzVelGain } from '../core/velocity';
import type { Preset } from '../core/types';
import { pickSample, type SampleRef } from '../samples/manifest';
import { SamplerVoice } from './sampler-voice';
import { VoiceManager } from './voice-manager';
import { Limiter } from './limiter';

export type EngineMsg =
  | { t: 'midi'; d: Uint8Array }
  | { t: 'preset'; p: Preset }
  | { t: 'samples'; instrument: string; s: SampleRef[]; append?: boolean }
  | { t: 'panic' };

const VELTRACK = 0.73;
/** -6 dB de folga no master: acorde cheio com pedal não vive no limiter. */
const HEADROOM = 0.5;

/** Tempo de release do abafador: graves mais longos; acima de F6 (89) o piano não tem abafador. */
export function releaseFor(note: number): number {
  if (note >= 89) return 6;
  const t = Math.min(1, Math.max(0, (note - 21) / 67));
  return 0.6 - 0.3 * t;
}

export class EngineCore {
  private preset: Preset | null = null;
  private samples = new Map<string, SampleRef[]>();
  private vm: VoiceManager;
  private voices: SamplerVoice[];
  private fading: SamplerVoice[] = [];
  private spare: SamplerVoice[] = [];
  /** nota física → chaves de voz que ela abriu (sobrevive a troca de preset e transpose) */
  private held = new Map<number, string[]>();
  private clock = 0;
  private limiter: Limiter;
  /** muda só quando o conjunto de notas pressionadas muda */
  notesVersion = 0;
  readonly stats = { hardStops: 0 };

  constructor(private sampleRate: number, maxVoices: number) {
    this.vm = new VoiceManager(maxVoices);
    this.voices = Array.from({ length: maxVoices }, () => new SamplerVoice());
    // pool de fade pré-alocado: cobre um pânico com todas as vozes mais uma rajada de roubos
    for (let i = 0; i < maxVoices * 2; i++) this.spare.push(new SamplerVoice());
    this.limiter = new Limiter(sampleRate);
  }

  message(m: EngineMsg): void {
    if (m.t === 'preset') this.preset = m.p;
    else if (m.t === 'samples') this.samples.set(m.instrument, m.append ? [...(this.samples.get(m.instrument) ?? []), ...m.s] : m.s);
    else if (m.t === 'panic') this.panic();
    else this.midi(m.d);
  }

  sampleCount(instrument: string): number { return this.samples.get(instrument)?.length ?? 0; }

  activeNotes(): number[] { return [...this.held.keys()].sort((a, b) => a - b); }

  private midi(d: Uint8Array): void {
    const ev = parseMidi(d);
    if (!ev) return;
    if (ev.type === 'noteon') this.noteOn(ev.note, ev.vel);
    else if (ev.type === 'noteoff') this.noteOff(ev.note);
    else if (ev.type === 'cc') {
      if (ev.cc === 64) this.releaseVoices(this.vm.setSustain(ev.value >= 64));
      else if (ev.cc === 120 || ev.cc === 123) this.panic();
      else if (ev.cc === 121) this.releaseVoices(this.vm.setSustain(false));
    }
  }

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
      const r = this.vm.noteOn(key, this.clock++);
      this.releaseVoices(r.released);
      if (r.stolen !== null) this.toFade(r.stolen);
      const s = pickSample(set, t.note, t.velocity);
      const gain = sfzVelGain(t.velocity, VELTRACK) * layer.volume * p.masterVolume * HEADROOM;
      this.voices[r.voice].start(s, t.note, gain, layer.pan, this.sampleRate);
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
    for (const k of keys) this.releaseVoices(this.vm.noteOff(k));
  }

  private releaseVoices(vs: number[]): void {
    for (const v of vs) { const voice = this.voices[v]; voice.release(releaseFor(voice.note)); }
  }

  /** Move a voz roubada para um slot de fade e põe um objeto livre no lugar. */
  private toFade(v: number): void {
    const old = this.voices[v];
    if (!old.active) return;
    let fresh = this.spare.pop();
    if (!fresh) {
      // reserva: recicla a voz em fade mais adiantada (já quase em silêncio)
      fresh = this.fading.shift();
      if (!fresh) { old.stop(); this.stats.hardStops++; return; }
      fresh.stop(); this.stats.hardStops++;
    }
    old.steal();
    this.fading.push(old);
    this.voices[v] = fresh;
  }

  private panic(): void {
    this.held.clear();
    this.notesVersion++;
    for (const v of this.vm.allNotesOff()) this.toFade(v);
    for (let v = 0; v < this.voices.length; v++) { this.voices[v].stop(); this.vm.markFree(v); }
  }

  process(outL: Float32Array, outR: Float32Array): void {
    outL.fill(0); outR.fill(0);
    for (let v = 0; v < this.voices.length; v++) {
      const voice = this.voices[v];
      if (voice.active && !voice.render(outL, outR)) this.vm.markFree(v);
    }
    const fd = this.fading;
    for (let i = fd.length - 1; i >= 0; i--) {
      const f = fd[i];
      if (!f.render(outL, outR)) { fd[i] = fd[fd.length - 1]; fd.pop(); this.spare.push(f); }
    }
    this.limiter.process(outL, outR);
  }
}
