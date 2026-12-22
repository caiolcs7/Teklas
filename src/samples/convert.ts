/** Escala de armazenamento: 0,9 deixa margem para o overshoot do Opus sem clipar. */
export const INT_SCALE = 0.9;

/** Float32 → Int16 (×0,9) com dither TPDF de 1 LSB. */
export function toInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const d = (Math.random() - Math.random()) / 32768;
    const v = Math.round((f[i] * INT_SCALE + d) * 32768);
    out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
  return out;
}

/** Emenda duas partes da cauda: `next` começa em `at` dentro de `prev`, crossfade linear de `ov` amostras. */
export function joinTail(prev: Int16Array, next: Int16Array, at: number, ov: number): Int16Array {
  const out = new Int16Array(at + next.length);
  out.set(prev.subarray(0, Math.min(at, prev.length)));
  for (let i = 0; i < next.length; i++) {
    const k = at + i;
    if (i < ov && k < prev.length) { const w = i / ov; out[k] = Math.round(prev[k] * (1 - w) + next[i] * w); }
    else out[k] = next[i];
  }
  return out;
}

/**
 * Costura o laço já decodificado: os 10 ms finais viram o trecho que antecede o início, então a volta é
 * exata mesmo com o ruído da compressão. a e b podem ser fracionários (contexto fora de 48 kHz).
 */
export function sealLoop(h: Int16Array, a: number, b: number): void {
  const n = 480, end = Math.ceil(b) + 4, len = b - a, src = h.slice(0, Math.min(h.length, Math.ceil(a) + 16));
  for (let i = Math.floor(b) - n; i < Math.min(h.length, end); i++) { const p = i - len, k = Math.floor(p), f = p - k, v = src[k] + ((src[k + 1] ?? 0) - src[k]) * f, w = Math.min(1, (i - Math.floor(b) + n) / (n - 8)); h[i] = Math.round(h[i] * (1 - w) + v * w); }
}
