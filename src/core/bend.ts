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
