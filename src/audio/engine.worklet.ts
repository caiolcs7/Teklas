/// <reference lib="webworker" />
import { EngineCore, type EngineMsg } from './engine-core';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(o?: unknown); }

class LcaEngine extends AudioWorkletProcessor {
  private core: EngineCore;
  private tick = 0;
  private lastNotes = '';

  constructor(opts: { processorOptions?: { maxVoices?: number } }) {
    super();
    this.core = new EngineCore(sampleRate, opts.processorOptions?.maxVoices ?? 64);
    this.port.onmessage = (e: MessageEvent<EngineMsg>) => this.core.message(e.data);
  }

  process(_in: Float32Array[][], out: Float32Array[][]): boolean {
    const [l, r] = out[0];
    this.core.process(l, r ?? new Float32Array(l.length));
    if (++this.tick % 2 === 0) {
      const notes = this.core.activeNotes();
      const k = notes.join(',');
      if (k !== this.lastNotes) { this.lastNotes = k; this.port.postMessage({ t: 'notes', on: notes }); }
    }
    return true;
  }
}

registerProcessor('lca-engine', LcaEngine);
