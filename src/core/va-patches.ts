/** Receitas do sintetizador. Tempos em s; cut em oitavas acima/abaixo de 1 kHz; det em cents; mono = solo com legato. */
export type VaPatch = {
  uni: number; det: number; width: number; pw: number; mix2: number; semi: number; fine: number; sq2?: boolean; sub: number; noise: number; sync?: boolean;
  cut: number; res: number; env: number; fa: number; fd: number; fs: number; track: number; velCut: number; poles: 2 | 4; drive: number;
  a: number; d: number; s: number; r: number; vib: number; vibRate: number; vibDelay: number; lfoCut: number; lfoRate: number; mono?: boolean; glide: number;
  /** solo: a nota entra por baixo e sobe até o tom (cents); boca aberta por formantes (0..1) */
  scoop: number; talk: number;
};
const base: VaPatch = { uni: 1, det: 0, width: 0, pw: 0, mix2: 0, semi: 0, fine: 0, sub: 0, noise: 0, cut: 1.5, res: 0.1, env: 1, fa: 0.002, fd: 0.4, fs: 0.4, track: 0.5, velCut: 0.6, poles: 4, drive: 1, a: 0.004, d: 0.6, s: 0.85, r: 0.25, vib: 0, vibRate: 5.4, vibDelay: 0.35, lfoCut: 0, lfoRate: 0.12, glide: 0, scoop: 0, talk: 0 };
const p = (o: Partial<VaPatch>): VaPatch => ({ ...base, ...o });
export const VA: Record<string, VaPatch> = {
  // solos: monofônicos, legato, vibrato que entra depois da nota
  // soul: pulso redondo com oitava de baixo, entra por baixo da nota; quanto mais forte o toque, mais abre
  'lead-gospel': p({ mono: true, glide: 0.34, pw: 0.05, mix2: 0.55, semi: -12, fine: 3, sub: 0.5, noise: 0.006, cut: 0.2, res: 0.3, env: 1.5, fa: 0.012, fd: 0.32, fs: 0.42, track: 0.75, velCut: 1.7, drive: 0.95, a: 0.007, vib: 24, vibRate: 5.7, vibDelay: 0.3, r: 0.14, scoop: 170 }),
  // fusion: três dentes de serra num ladder que estala e fecha, à moda dos monofônicos dos anos 70
  'lead-fusion': p({ mono: true, glide: 0.28, uni: 2, det: 6, width: 0.2, mix2: 0.8, semi: -12, fine: 5, cut: -0.05, res: 0.42, env: 2.7, fa: 0.004, fd: 0.24, fs: 0.36, track: 0.8, velCut: 1.5, drive: 1.3, a: 0.004, vib: 20, vibRate: 5.9, vibDelay: 0.28, r: 0.12, scoop: 110, sub: 0.45 }),
  // talk: a nota diz "uá", como num talkbox
  'lead-talk': p({ mono: true, glide: 0.36, uni: 1, mix2: 0.7, semi: 0, fine: 6, sub: 0.6, cut: 2.4, res: 0.05, env: 0.6, fa: 0.09, fd: 0.5, fs: 0.62, track: 0.4, velCut: 0.8, drive: 1.1, a: 0.008, vib: 26, vibRate: 5.5, vibDelay: 0.32, r: 0.14, scoop: 150, talk: 0.82 }),
  'lead-rock': p({ mono: true, glide: 0.3, uni: 3, det: 9, width: 0.35, mix2: 0.9, semi: 0, fine: 11, cut: 2.1, res: 0.18, env: 1.2, fd: 0.7, fs: 0.6, drive: 1.6, vib: 20, vibRate: 5.9, vibDelay: 0.25, r: 0.16, sub: 0.35 }),
  'lead-quadrada': p({ mono: true, glide: 0.38, pw: 0.12, mix2: 0.45, semi: 12, sq2: true, fine: 4, cut: 1.3, res: 0.12, env: 1, fd: 0.35, fs: 0.55, drive: 0.9, vib: 18, vibDelay: 0.28, r: 0.15, sub: 0.35 }),
  'lead-assobio': p({ mono: true, glide: 0.5, mix2: 0, sub: 0.3, pw: 0, cut: -0.4, res: 0.05, env: 0.35, track: 1, drive: 0.8, a: 0.03, vib: 24, vibRate: 5.2, vibDelay: 0.2, r: 0.2 }),
  'lead-super': p({ uni: 5, det: 19, width: 0.9, mix2: 0.45, semi: 12, fine: 0, cut: 2.6, res: 0.08, env: 1, fd: 0.6, fs: 0.6, r: 0.35, drive: 0.7, poles: 2, sub: 0.3 }),
  metais: p({ uni: 3, det: 9, width: 0.75, mix2: 0.5, fine: 5, cut: -0.2, res: 0.1, env: 3.1, fa: 0.045, fd: 0.7, fs: 0.62, velCut: 1.2, a: 0.012, r: 0.28, drive: 0.9, sub: 0.25 }),
  'cordas-analogicas': p({ uni: 3, det: 11, width: 0.95, mix2: 0.35, semi: 12, fine: -4, cut: 1.9, res: 0.05, env: 0.4, a: 0.22, r: 1.1, poles: 2, lfoCut: 0.2, vib: 3, drive: 0.6 }),
  'pad-analogico': p({ uni: 3, det: 12, width: 1, mix2: 0.6, semi: -12, fine: 3, sub: 0.25, noise: 0.012, cut: 1.15, res: 0.12, env: 0.9, fa: 1.4, fd: 3, fs: 0.65, a: 0.55, r: 2.4, lfoCut: 0.45, lfoRate: 0.09, drive: 0.6, velCut: 0.4 }),
  'pad-pwm': p({ uni: 2, det: 8, width: 1, pw: 1, mix2: 0.4, semi: 12, fine: 6, sub: 0.2, cut: 1, res: 0.08, env: 0.5, fa: 1, fd: 3, fs: 0.7, a: 0.45, r: 2.2, lfoCut: 0.3, poles: 2, drive: 0.6 }),
  pluck: p({ uni: 3, det: 12, width: 0.9, mix2: 0.4, semi: 12, cut: -0.4, res: 0.2, env: 4, fd: 0.32, fs: 0.02, d: 0.9, s: 0.05, r: 0.5, velCut: 1, drive: 0.7, sub: 0.2 }),
  'baixo-synth': p({ mono: true, glide: 0.18, uni: 1, mix2: 0.8, fine: 6, sub: 0.7, cut: -1.2, res: 0.2, env: 2.4, fd: 0.35, fs: 0.25, drive: 1.3, track: 0.35, r: 0.1 }),
};
