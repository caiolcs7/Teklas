import type { Preset } from '../core/types';
import type { SampleRef } from '../samples/manifest';
import workletUrl from './engine.worklet.ts?worker&url';

/** Wrapper na thread principal: só repassa mensagens ao worklet. */
export class AudioEngine {
  private notesCb: (n: number[]) => void = () => {};

  private constructor(readonly ctx: AudioContext, private node: AudioWorkletNode) {
    node.port.onmessage = (e) => { if (e.data?.t === 'notes') this.notesCb(e.data.on); };
  }

  static async create(): Promise<AudioEngine> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(workletUrl);
    const maxVoices = (navigator.hardwareConcurrency ?? 8) <= 4 ? 32 : 64;
    const node = new AudioWorkletNode(ctx, 'lca-engine', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { maxVoices },
    });
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -1; lim.knee.value = 0; lim.ratio.value = 20;
    lim.attack.value = 0.001; lim.release.value = 0.1;
    node.connect(lim).connect(ctx.destination);
    return new AudioEngine(ctx, node);
  }

  get suspended(): boolean { return this.ctx.state !== 'running'; }
  resume(): Promise<void> { return this.ctx.resume(); }
  sendMidi(d: Uint8Array): void { this.node.port.postMessage({ t: 'midi', d }); }
  setPreset(p: Preset): void { this.node.port.postMessage({ t: 'preset', p }); }
  loadSamples(instrument: string, s: SampleRef[], append = true): void {
    this.node.port.postMessage({ t: 'samples', instrument, s, append }, s.flatMap((x) => x.data.map((d) => d.buffer)));
  }
  panic(): void { this.node.port.postMessage({ t: 'panic' }); }
  latencyMs(): number { return ((this.ctx.baseLatency ?? 0) + (this.ctx.outputLatency ?? 0)) * 1000; }
  onNotes(cb: (n: number[]) => void): void { this.notesCb = cb; }
}
