export const LOW = 36, HIGH = 96;
const BLACK = new Set([1, 3, 6, 8, 10]);
export const isBlack = (n: number) => BLACK.has(n % 12);

export type KeyRect = { note: number; x: number; y: number; w: number; h: number; black: boolean };

/** Geometria das 61 teclas (36–96) numa largura w e altura h. */
export function keyRects(w: number, h: number): KeyRect[] {
  const whites = [];
  for (let n = LOW; n <= HIGH; n++) if (!isBlack(n)) whites.push(n);
  const ww = w / whites.length;
  const out: KeyRect[] = [];
  whites.forEach((n, i) => out.push({ note: n, x: i * ww, y: 0, w: ww, h, black: false }));
  for (let n = LOW; n <= HIGH; n++) {
    if (!isBlack(n)) continue;
    const left = out.find((k) => k.note === n - 1)!;
    out.push({ note: n, x: left.x + ww * 0.68, y: 0, w: ww * 0.64, h: h * 0.62, black: true });
  }
  return out;
}
