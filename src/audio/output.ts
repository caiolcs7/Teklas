/** por onde o som sai: interface ou caixa, ou o cabo P2 na entrada AUX do teclado */
export type Out = 'line' | 'aux';
/** nível do cabo na tela (0 a 1) para ganho: 100% fica 3 dB abaixo do inteiro (o corte de grave pode crescer o pico), cada 25% a menos tira 6 dB */
export const auxGain = (v: number): number => 10 ** ((-3 - 24 * (1 - Math.min(1, Math.max(0, v)))) / 20);
export const AUX_DEF = 0.75;
/** abaixo disso as caixas de um teclado portátil não falam, só distorcem */
export const AUX_LOWCUT = 65;

/**
 * Atraso da nota até sair, em ms, pelo relógio da própria saída: onde o motor está escrevendo menos o que está soando agora.
 * Somar baseLatency e outputLatency contava o bloco duas vezes. Sem relógio confiável, vale a estimativa do navegador.
 */
export function heardMs(c: { currentTime: number; outputLatency?: number; baseLatency?: number; getOutputTimestamp?: () => AudioTimestamp }, now: number): number {
  const t = c.getOutputTimestamp?.(), guess = Math.max(c.outputLatency ?? 0, c.baseLatency ?? 0) * 1000;
  if (!t?.performanceTime || t.contextTime === undefined) return guess;
  const d = (c.currentTime - t.contextTime) * 1000 - (now - t.performanceTime);
  return d > 0 && d < 1000 ? d : guess;
}

/** Último trecho antes da placa de som. No modo normal o motor vai direto; no cabo passam um corte de grave e um volume, sem atraso. */
export class Output {
  private cut: BiquadFilterNode; private vol: GainNode; private mode: Out | null = null;
  constructor(private ctx: BaseAudioContext, private src: AudioNode) {
    this.cut = ctx.createBiquadFilter(); this.cut.type = 'highpass'; this.cut.frequency.value = AUX_LOWCUT; this.cut.Q.value = -3; // em dB: sem ressalto no corte
    this.vol = ctx.createGain(); this.cut.connect(this.vol).connect(ctx.destination); this.set('line', 1);
  }
  set(mode: Out, level: number): void {
    this.vol.gain.setTargetAtTime(auxGain(level), this.ctx.currentTime, 0.015);
    if (mode === this.mode) return;
    if (this.mode) this.src.disconnect(this.mode === 'aux' ? this.cut : this.ctx.destination);
    this.src.connect(mode === 'aux' ? this.cut : this.ctx.destination); this.mode = mode;
  }
}
