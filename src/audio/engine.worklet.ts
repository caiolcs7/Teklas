/// <reference lib="webworker" />
import { EngineCore, type EngineMsg } from './engine-core';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(o?: unknown); }

class LcaEngine extends AudioWorkletProcessor {
  private core: EngineCore;
  private sent = -1;

  constructor(opts: { processorOptions?: { maxVoices?: number } }) {
    super();
    this.core = new EngineCore(sampleRate, opts.processorOptions?.maxVoices ?? 64);
    this.port.onmessage = (e: MessageEvent<EngineMsg>) => this.core.message(e.data);
  }

  process(_in: Float32Array[][], out: Float32Array[][]): boolean {
    const [l, r] = out[0];
    this.core.process(l, r);
    if (this.core.notesVersion !== this.sent) {
      this.sent = this.core.notesVersion;
      this.port.postMessage({ t: 'notes', on: this.core.activeNotes() });
    }
    return true;
  }
}

registerProcessor('lca-engine', LcaEngine);
