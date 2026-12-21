/// <reference lib="webworker" />
import { EngineCore, type EngineMsg } from './engine-core';

declare const sampleRate: number;
declare const currentTime: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(o?: unknown); }

class TeklasEngine extends AudioWorkletProcessor {
  private core: EngineCore;
  private sent = -1;

  constructor(opts: { processorOptions?: { maxVoices?: number; tailBudget?: number } }) {
    super();
    const o = opts.processorOptions ?? {};
    this.core = new EngineCore(sampleRate, o.maxVoices ?? 64, o.tailBudget);
    this.port.onmessage = (e: MessageEvent<EngineMsg>) => this.core.message(e.data);
  }

  process(_in: Float32Array[][], out: Float32Array[][]): boolean {
    const [l, r] = out[0];
    this.core.setTime(currentTime);
    this.core.process(l, r);
    for (const m of this.core.drain()) this.port.postMessage(m);
    if (this.core.notesVersion !== this.sent) {
      this.sent = this.core.notesVersion;
      this.port.postMessage({ t: 'notes', on: this.core.activeNotes() });
    }
    return true;
  }
}

registerProcessor('teklas-engine', TeklasEngine);
