import type { LayerFx, Preset } from '../core/types';
import type { Eq } from '../core/instruments';
import type { SampleRef, Quality } from '../samples/manifest';
import { heardMs, Output, type Out } from './output';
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
  private pings = new Map<number, number>(); private ear: AnalyserNode; private wave = new Float32Array(1024);
  private rec: { m: MediaRecorder; out: MediaStreamAudioDestinationNode; parts: Blob[] } | null = null;
  private pingId = 0;

  private out: Output;

  private constructor(readonly ctx: AudioContext, private node: AudioWorkletNode) {
    this.out = new Output(ctx, node);
    this.ear = ctx.createAnalyser(); this.ear.fftSize = 1024; node.connect(this.ear); // ramo paralelo: não acrescenta atraso à saída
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
  drums(inst: string, vol: number, fx: LayerFx, keys: boolean, levels: number[]): void { this.node.port.postMessage({ t: 'drums', inst, vol, fx, keys, levels }); }
  hit(pad: number, vel: number): void { this.node.port.postMessage({ t: 'hit', pad, vel }); }
  /** interface ou cabo na entrada AUX do teclado; a gravação sai antes disso, sempre inteira */
  setOut(mode: Out, level: number): void { this.out.set(mode, level); }
  setMono(on: boolean): void { this.node.port.postMessage({ t: 'mono', on }); }
  freeze(on: boolean): void { this.node.port.postMessage({ t: 'freeze', on }); }
  /** sustain automático: segundos até a nota solta sumir; 0 desliga */
  setAutoSustain(sec: number): void { this.node.port.postMessage({ t: 'autosus', sec }); }
  setBand(on: boolean): void { this.node.port.postMessage({ t: 'band', on }); }
  /** pico atual da saída, 0 a 1 */
  level(): number { this.ear.getFloatTimeDomainData(this.wave); let p = 0; for (const x of this.wave) { const a = Math.abs(x); if (a > p) p = a; } return p; }
  private fft: AnalyserNode | null = null;
  /** espectro da saída em dB, para o fundo do EQ; devolve quantos Hz vale cada casa */
  spectrum(out: Float32Array<ArrayBuffer>): number { if (!this.fft) { this.fft = this.ctx.createAnalyser(); this.fft.fftSize = 4096; this.fft.smoothingTimeConstant = 0.7; this.node.connect(this.fft); } this.fft.getFloatFrequencyData(out); return this.ctx.sampleRate / 4096; }
  /** grava a saída num ramo paralelo, sem mexer no caminho do som */
  startRec(): void {
    if (this.rec) return;
    const out = this.ctx.createMediaStreamDestination(), type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
    this.node.connect(out); const m = new MediaRecorder(out.stream, { mimeType: type, audioBitsPerSecond: 256_000 }), parts: Blob[] = [];
    m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; m.start(1000); this.rec = { m, out, parts };
  }
  stopRec(): Promise<Blob | null> {
    const r = this.rec; this.rec = null; if (!r) return Promise.resolve(null);
    return new Promise((res) => { r.m.onstop = () => { this.node.disconnect(r.out); res(r.parts.length ? new Blob(r.parts, { type: r.m.mimeType }) : null); }; r.m.stop(); });
  }
  panic(): void { this.node.port.postMessage({ t: 'panic' }); }
  /** tamanho do bloco que o driver de som aceitou */
  blockMs(): number { return (this.ctx.baseLatency ?? 0) * 1000; }
  private heard = 0;
  /** do motor até o alto-falante, já com a espera pelo próximo bloco; média móvel, porque cada leitura varia até um bloco */
  outputMs(): number { if (this.suspended) return 0; const s = heardMs(this.ctx, performance.now()); return (this.heard = this.heard ? this.heard * 0.8 + s * 0.2 : s); }
  onNotes(cb: (n: number[]) => void): void { this.notesCb = cb; }
}
