// Pads a partir de instrumentos reais: congela o espectro de uma gravação e o refaz com fases aleatórias
// (método "paulstretch"). O resultado mantém a cor do instrumento sem ataque nem repetição audível.
import { SR, type St } from './audio';
import { fft } from '../tools/lib';
let sd = 9; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
/** estica `x` (trecho a..b em s) para `secs`, transpondo por `ratio`; win em amostras (potência de 2) */
export function stretch(x: St, a: number, b: number, secs: number, ratio = 1, win = 32768): St {
  const hop = win / 4, n = Math.ceil(secs * SR), out: St = [new Float32Array(n + win), new Float32Array(n + win)], w = Float32Array.from({ length: win }, (_, i) => (1 - (2 * i / win - 1) ** 2) ** 1.25), frames = Math.ceil(n / hop) + 4;
  let ref = 0; // nível constante: a queda natural da nota não vira onda de volume
  for (let f = 0; f < frames; f++) {
    let nrm = 0;
    // vai e volta no trecho: evolui sempre, sem salto
    const u = f / frames, tri = u < 0.5 ? 2 * u : 2 - 2 * u, at = (a + (b - a) * tri) * SR;
    for (let c = 0; c < 2; c++) { const re = new Float64Array(win), im = new Float64Array(win), s = x[c]; for (let i = 0; i < win; i++) { const p = at + (i - win / 2) * ratio, k = Math.floor(p), t = p - k; if (k >= 0 && k + 1 < s.length) re[i] = (s[k] * (1 - t) + s[k + 1] * t) * w[i]; }
      fft(re, im); for (let i = 1; i < win / 2; i++) { const m = Math.hypot(re[i], im[i]), p = rnd() * 2 * Math.PI; re[i] = m * Math.cos(p); im[i] = m * Math.sin(p); re[win - i] = re[i]; im[win - i] = -im[i]; } if (!c) { let q = 0; for (let i = 1; i < win / 2; i++) q += re[i] * re[i] + im[i] * im[i]; q = Math.sqrt(q); if (!ref) ref = q; nrm = (ref / (q + 1e-9)) ** 0.9; } re[0] = im[0] = re[win / 2] = im[win / 2] = 0;
      for (let i = 0; i < win; i++) im[i] = -im[i]; fft(re, im); const o = (f - 2) * hop; for (let i = 0; i < win; i++) { const j = o + i; if (j >= 0 && j < out[c].length) out[c][j] += (re[i] / win) * w[i] * nrm; } }
  }
  return [out[0].slice(0, n), out[1].slice(0, n)];
}
