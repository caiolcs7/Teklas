/** Float32 → Int16 com dither TPDF de 1 LSB. */
export function toInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) {
    const d = (Math.random() - Math.random()) / 32768;
    const v = Math.round((f[i] + d) * 32768);
    out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
  return out;
}
