/// <reference lib="webworker" />
import { EngineCore, type EngineMsg } from './engine-core';
import { LoadGuard } from './load-guard';
import { staticSample } from '../samples/manifest';
import { defaultPreset } from '../core/preset';

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(o?: unknown); }

/** Aquece o código antes da primeira nota: em celular antigo, a compilação no meio do acorde causaria falha. */
function warmUp(): void {
  const c = new EngineCore(sampleRate, 16), d = new Int16Array(24000), l = new Float32Array(128), r = new Float32Array(128);
  for (let i = 0; i < d.length; i++) d[i] = (i * 7919) % 2000;
  c.message({ t: 'preset', p: defaultPreset() });
  c.message({ t: 'samples', instrument: 'salamander', s: [{ ...staticSample('w', 60, [d.subarray(0, 12000), d.subarray(0, 12000)], sampleRate), tailStart: 11000, totalFrames: 35000, tail: [d, d] }] });
  for (let i = 0; i < 300; i++) { if (i % 30 === 0) c.message({ t: 'midi', d: new Uint8Array([0x90, 50 + i / 30, 90]) }); c.process(l, r); }
}

class TeklasEngine extends AudioWorkletProcessor {
  private core: EngineCore;
  private sent = -1;
  private tick = 0;
  private guard: LoadGuard;
  private drops = 0;

  constructor(opts: { processorOptions?: { maxVoices?: number; tailBudget?: number } }) {
    super();
    warmUp();
    const o = opts.processorOptions ?? {};
    this.core = new EngineCore(sampleRate, o.maxVoices ?? 64, o.tailBudget);
    this.guard = new LoadGuard(o.maxVoices ?? 64);
    this.port.onmessage = (e: MessageEvent<EngineMsg>) => this.core.message(e.data);
  }

  process(_in: Float32Array[][], out: Float32Array[][]): boolean {
    const [l, r] = out[0];
    const t0 = Date.now();
    this.core.setTime(currentTime);
    this.core.process(l, r);
    for (const m of this.core.drain()) this.port.postMessage(m);
    // teclas acesas: no máximo a cada 3 blocos (~8 ms), só quando mudou
    if (++this.tick % 3 === 0 && this.core.notesVersion !== this.sent) {
      this.sent = this.core.notesVersion;
      this.port.postMessage({ t: 'notes', on: this.core.activeNotes() });
    }
    if (this.guard.tick(t0, Date.now(), (l.length / sampleRate) * 1000, this.core.activeVoices())) this.core.setVoiceLimit(this.guard.limit);
    if (this.guard.dropouts !== this.drops) { this.drops = this.guard.dropouts; this.port.postMessage({ t: 'dropout', n: this.drops }); }
    return true;
  }
}

registerProcessor('teklas-engine', TeklasEngine);
