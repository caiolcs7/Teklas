import type { LayerFx, Preset } from '../core/types';
import type { Eq } from '../core/instruments';
import type { SampleRef, Quality } from '../samples/manifest';
import workletUrl from './engine.worklet.ts?worker&url';

export type EngineOptions = { lowLatency: boolean; quality: Quality };

/** Wrapper na thread principal: só repassa mensagens ao worklet. */
export class AudioEngine {
  private notesCb: (n: number[]) => void = () => {};
  /** falhas de áudio percebidas no aparelho (total da sessão) */
  dropoutCb: (n: number) => void = () => {};
  needCb: (id: string) => void = () => {};
  /** tempo de ida do MIDI até o worklet processar (ms), média móvel */
  midiMs = 0;
  private pings = new Map<number, number>();
  private pingId = 0;

  private constructor(readonly ctx: AudioContext, private node: AudioWorkletNode) {
    node.port.onmessage = (e) => {
      const m = e.data;
      if (m.t === 'notes') this.notesCb(m.on);
      else if (m.t === 'dropout') this.dropoutCb(m.n);
      else if (m.t === 'need') this.needCb(m.id);
      else if (m.t === 'pong') {
        const t0 = this.pings.get(m.id);
        this.pings.delete(m.id);
        // ida ≈ metade da volta; a volta inclui esperar o próximo bloco
        if (t0 !== undefined) { const one = (performance.now() - t0) / 2; this.midiMs = this.midiMs ? this.midiMs * 0.8 + one * 0.2 : one; }
      }
    };
  }

  static async create(o: EngineOptions): Promise<AudioEngine> {
    // latencyHint 0 pede o menor buffer que o aparelho aceita
    const ctx = new AudioContext({ latencyHint: o.lowLatency ? 0 : 'interactive' });
    await ctx.audioWorklet.addModule(workletUrl);
    // ponto de partida; o LoadGuard ajusta pelo custo medido no aparelho
    const maxVoices = o.quality === 'leve' ? 48 : 96;
    // orçamento de caudas na memória: ~160 MB (alta) ou ~64 MB (leve) em Int16 estéreo
    const tailBudget = ((o.quality === 'alta' ? 160 : 64) * 1024 * 1024) / 4;
    const node = new AudioWorkletNode(ctx, 'teklas-engine', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { maxVoices, tailBudget },
    });
    node.connect(ctx.destination);
    if (o.quality === 'leve') node.port.postMessage({ t: 'lite', on: true });
    const e = new AudioEngine(ctx, node);
    setInterval(() => e.ping(), 2000);
    return e;
  }

  private ping(): void {
    if (this.suspended) return;
    const id = ++this.pingId;
    this.pings.set(id, performance.now());
    this.node.port.postMessage({ t: 'ping', id });
  }

  get suspended(): boolean { return this.ctx.state !== 'running'; }
  resume(): Promise<void> { return this.ctx.resume(); }

  /** `ts`: horário do evento MIDI (performance.now) para o modo de tempo preciso */
  sendMidi(d: Uint8Array, ts?: number): void {
    let at: number | undefined;
    if (ts !== undefined && this.precise && !this.suspended) {
      const o = this.ctx.getOutputTimestamp();
      // relógio de saída → relógio de render; só usa se o resultado for plausível (±20 ms do agora)
      if (o.performanceTime && o.contextTime !== undefined) {
        const t = o.contextTime + (ts - o.performanceTime) / 1000 + (this.ctx.outputLatency ?? 0);
        if (Math.abs(t - this.ctx.currentTime) < 0.02) at = t;
      }
    }
    this.node.port.postMessage({ t: 'midi', d, at });
  }
  private precise = false;
  setPrecise(on: boolean): void { this.precise = on; this.node.port.postMessage({ t: 'timing', precise: on }); }
  setPreset(p: Preset): void { this.node.port.postMessage({ t: 'preset', p }); }
  loadSamples(instrument: string, s: SampleRef[], append = true): void {
    this.node.port.postMessage({ t: 'samples', instrument, s, append }, [...new Set(s.flatMap((x) => x.head.map((d) => d.buffer)))]);
  }
  unload(instrument: string): void { this.node.port.postMessage({ t: 'unload', instrument }); }
  sendTail(id: string, data: Int16Array[]): void { this.node.port.postMessage({ t: 'tail', id, data }, [...new Set(data.map((d) => d.buffer))]); }
  tailFailed(id: string): void { this.node.port.postMessage({ t: 'tailFailed', id }); }
  /** volume e pan ao vivo, sem passar pelo preset (arrastar fader) */
  gain(layerId: number, vol: number, pan: number): void { this.node.port.postMessage({ t: 'gain', layerId, vol, pan }); }
  forget(instrument: string, id: string): void { this.node.port.postMessage({ t: 'forget', instrument, id }); }
  drone(id: string | null, vol: number, fx: LayerFx, fade: number, prof?: Eq): void { this.node.port.postMessage({ t: 'drone', id, vol, fx, fade, prof }); }
  drums(inst: string, vol: number, fx: LayerFx, keys: boolean): void { this.node.port.postMessage({ t: 'drums', inst, vol, fx, keys }); }
  hit(pad: number, vel: number): void { this.node.port.postMessage({ t: 'hit', pad, vel }); }
  setMono(on: boolean): void { this.node.port.postMessage({ t: 'mono', on }); }
  panic(): void { this.node.port.postMessage({ t: 'panic' }); }
  outputMs(): number { return ((this.ctx.baseLatency ?? 0) + (this.ctx.outputLatency ?? 0)) * 1000; }
  onNotes(cb: (n: number[]) => void): void { this.notesCb = cb; }
}
