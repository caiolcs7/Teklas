/**
 * Bend sem roda. As cinco teclas mais graves viram comando enquanto a mão direita sola:
 * C desce um tom, D sobe meio tom, E sobe um tom, C# e D# fazem vibrato.
 * Com a bateria nas teclas, o comando passa para a oitava de cima.
 */
const MAP: (number | 'vib')[] = [-2, 'vib', 1, 'vib', 2];
export const bendBase = (drums: boolean): number => (drums ? 48 : 36);
export function bendOf(note: number, drums: boolean): number | 'vib' | null { return MAP[note - bendBase(drums)] ?? null; }
/** mensagem MIDI de pitch bend para x de -1 a 1 */
export function bendMsg(x: number): Uint8Array { const v = Math.round(8192 + Math.max(-1, Math.min(1, x)) * 8191); return new Uint8Array([0xe0, v & 127, v >> 7]); }
/** mensagem MIDI de vibrato, de 0 a 1 */
export const vibMsg = (x: number): Uint8Array => new Uint8Array([0xb0, 1, Math.round(Math.max(0, Math.min(1, x)) * 127)]);

/** Botões da tela, da esquerda para a direita. */
export const PULLS = [-1, -0.5, 'vib', 0.5, 1] as const;
/**
 * Posição do dedo na faixa (0 a 1) para bend de -1 a 1. No miolo de cada botão a nota encosta e fica afinada;
 * escorregar de um para o outro passa por todas as alturas do meio, como puxar a corda.
 */
export function pullAt(f: number): { x: number; vib: boolean } {
  const n = PULLS.length, p = Math.max(0, Math.min(n - 1, f * n - 0.5)), i = Math.round(p), d = p - i, a = Math.abs(d), HOLD = 0.24;
  const s = a <= HOLD ? 0 : ((a - HOLD) / (0.5 - HOLD)) * 0.5;
  return { x: (i + Math.sign(d) * s - 2) / 2, vib: i === 2 && a <= HOLD + 0.1 };
}
