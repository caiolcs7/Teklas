import { describe, it, expect } from 'vitest';
import { EngineCore } from '../../src/audio/engine-core';
import { defaultPreset } from '../../src/core/preset';
import { staticSample, type SampleRef } from '../../src/samples/manifest';

const SR = 48000;
const dc = (): SampleRef[] => {
  const d = new Int16Array(SR * 4).fill(16384);
  return [staticSample('dc', 60, [d, d], SR)];
};
const u = (...b: number[]) => new Uint8Array(b);
const mk = () => {
  const e = new EngineCore(SR, 16, undefined, true);
  e.message({ t: 'preset', p: defaultPreset() });
  e.message({ t: 'samples', instrument: 'salamander', s: dc() });
  return e;
};
const blocks = (e: EngineCore, n: number) => {
  const L: number[] = [];
  for (let i = 0; i < n; i++) {
    const l = new Float32Array(128), r = new Float32Array(128);
    e.process(l, r); L.push(...l);
  }
  return L;
};
const maxDiff = (a: number[]) => a.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - a[i - 1])) : 0), 0);

describe('EngineCore', () => {
  it('note-on gera som', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(Math.max(...blocks(e, 2))).toBeGreaterThan(0.01);
    expect(e.activeNotes()).toEqual([60]);
  });
  it('pânico silencia rápido', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    e.message({ t: 'panic' });
    const L = blocks(e, 4);
    expect(Math.abs(L[L.length - 1])).toBe(0);
    expect(e.activeNotes()).toEqual([]);
    expect(maxDiff(L)).toBeLessThan(0.05);
  });
  it('troca de preset com pedal mantém as notas antigas sem corte', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    const p = defaultPreset(); p.layers[0].transpose = 5;
    e.message({ t: 'preset', p });
    const L = blocks(e, 10);
    expect(Math.min(...L.slice(-128))).toBeGreaterThan(0.01); // ainda soando pelo pedal
    expect(maxDiff(L)).toBeLessThan(0.05);
    e.message({ t: 'midi', d: u(0xb0, 64, 0) });
    const R = blocks(e, 600);
    expect(Math.abs(R[R.length - 1])).toBeLessThan(1e-3);
  });
  it('note-off após mudar transpose solta a nota certa', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 1);
    const p = defaultPreset(); p.globalTranspose = 2;
    e.message({ t: 'preset', p });
    e.message({ t: 'midi', d: u(0x90, 60, 0) });
    const R = blocks(e, 600);
    expect(Math.abs(R[R.length - 1])).toBeLessThan(1e-3);
  });
  it('CC 123 e CC 120 fazem pânico', () => {
    for (const cc of [120, 123]) {
      const e = mk();
      e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 1);
      e.message({ t: 'midi', d: u(0xb0, cc, 0) });
      const L = blocks(e, 4);
      expect(L[L.length - 1]).toBe(0);
    }
  });
  it('acorde acima da polifonia rouba sem clique', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 64; n++) { e.message({ t: 'midi', d: u(0x90, n, 30) }); blocks(e, 1); }
    // ganho total soma muitas vozes DC; mede a suavidade por voz
    const L = blocks(e, 10);
    expect(maxDiff(L)).toBeLessThan(0.05);
  });
});

describe('EngineCore samples', () => {
  it('append soma camadas ao instrumento', () => {
    const e = new EngineCore(SR, 4);
    e.message({ t: 'preset', p: defaultPreset() });
    const d = new Int16Array(10);
    e.message({ t: 'samples', instrument: 'salamander', s: [staticSample('a', 60, [d, d], SR)], append: true });
    e.message({ t: 'samples', instrument: 'salamander', s: [staticSample('b', 62, [d, d], SR)], append: true });
    expect(e.sampleCount('salamander')).toBe(2);
  });
});

describe('EngineCore sem cortes secos', () => {
  const twoLayers = () => { const p = defaultPreset(); p.layers.push({ ...p.layers[0], id: 1 }); return p; };
  it('rajada de 20 roubos num bloco não corta voz seca', () => {
    const e = new EngineCore(SR, 16);
    e.message({ t: 'preset', p: twoLayers() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 48; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 2);
    for (let n = 60; n < 70; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 4);
    expect(e.stats.hardStops).toBe(0);
  });
  it('pânico com 64 vozes soando não corta seco', () => {
    const e = new EngineCore(SR, 64);
    e.message({ t: 'preset', p: twoLayers() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 36; n < 68; n++) e.message({ t: 'midi', d: u(0x90, n, 60) });
    blocks(e, 2);
    e.message({ t: 'panic' });
    blocks(e, 4);
    expect(e.stats.hardStops).toBe(0);
  });
  it('versão das notas só muda com note-on, note-off ou pânico', () => {
    const e = mk();
    const v0 = e.notesVersion;
    blocks(e, 3);
    expect(e.notesVersion).toBe(v0);
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(e.notesVersion).toBe(v0 + 1);
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    e.message({ t: 'panic' });
    expect(e.notesVersion).toBe(v0 + 3);
  });
  it('saída nunca passa do teto de -1 dBFS', () => {
    const e = new EngineCore(SR, 64);
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    for (let n = 50; n < 70; n++) e.message({ t: 'midi', d: u(0x90, n, 127) });
    const L = blocks(e, 20);
    expect(Math.max(...L.map(Math.abs))).toBeLessThanOrEqual(0.8913);
  });
});

describe('EngineCore palco', () => {
  const level = (e: EngineCore) => { const L = blocks(e, 1); return L[127]; };
  it('fader do mesmo preset muda nota soando, suave', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    const a = level(e); blocks(e, 2);
    const p = defaultPreset(); p.layers[0].volume = 0.4;
    e.message({ t: 'preset', p });
    const L = blocks(e, 40);
    expect(L.at(-1)! / a).toBeCloseTo(0.25, 2); // curva do fader: (0,4/0,8)²
    expect(maxDiff(L)).toBeLessThan(0.01);
  });
  it('trocar de preset não mexe nas notas que já soam', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    const a = level(e);
    const p = defaultPreset(); p.id = 'outro'; p.layers[0].volume = 0.2;
    e.message({ t: 'preset', p });
    blocks(e, 20);
    expect(level(e)).toBeCloseTo(a, 4);
  });
  it('troca de preset não gera trabalho pesado: < 2 ms', () => {
    const e = mk();
    for (let n = 40; n < 60; n++) e.message({ t: 'midi', d: u(0x90, n, 90) });
    const t0 = performance.now();
    for (let i = 0; i < 50; i++) { const p = defaultPreset(); p.id = `p${i}`; e.message({ t: 'preset', p }); }
    expect((performance.now() - t0) / 50).toBeLessThan(2);
  });
  it('pânico mantém o estado físico do pedal', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    e.message({ t: 'panic' });
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    blocks(e, 40);
    expect(level(e)).toBeGreaterThan(0.05);
  });
  it('som de soltura da tecla toca no note-off', () => {
    const e = mk();
    const d = new Int16Array(SR).fill(8000);
    e.message({ t: 'samples', instrument: 'salamander:rel', s: [staticSample('rel60', 60, [d, d], SR)] });
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    expect(e.stats.releaseHits).toBe(0);
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    blocks(e, 1);
    expect(e.stats.releaseHits).toBe(1);
  });
  it('pedido de cauda sai pela caixa de saída e a cauda chega', () => {
    const e = mk();
    const h = new Int16Array(4800).fill(16384);
    const s = { ...staticSample('h1', 60, [h, h], SR), headFrames: 4800, tailStart: 4320, totalFrames: 48000 };
    e.message({ t: 'samples', instrument: 'salamander', s: [s] });
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(e.drain()).toContainEqual({ t: 'need', id: 'h1' });
    const tl = new Int16Array(48000 - 4320).fill(16384);
    e.message({ t: 'tail', id: 'h1', data: [tl, tl] });
    const L = blocks(e, 100);
    expect(L.at(-1)!).toBeGreaterThan(0.05);
  });
  it('orçamento de caudas descarta a menos usada que não está tocando', () => {
    const e = new EngineCore(SR, 8, 10000);
    const mkS = (id: string, root: number) => { const h = new Int16Array(100); return { ...staticSample(id, root, [h, h], SR), headFrames: 100, tailStart: 90, totalFrames: 6000 }; };
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: [mkS('a', 40), mkS('b', 60)] });
    const t = () => { const x = new Int16Array(5910); return [x, x]; };
    e.message({ t: 'tail', id: 'a', data: t() });
    e.message({ t: 'tail', id: 'b', data: t() });
    expect(e.drain()).toContainEqual({ t: 'dropped', id: 'a' });
  });
  it('tempo preciso posiciona a nota dentro do bloco', () => {
    const e = mk();
    e.message({ t: 'timing', precise: true });
    // bloco começa em t=0; nota em t = 64 amostras; com +1 bloco de atraso cai no próximo bloco, frame 64
    e.message({ t: 'midi', d: u(0x90, 60, 100), at: 64 / SR });
    e.setTime(0); const b0 = blocks(e, 1);
    e.setTime(128 / SR); const b1 = blocks(e, 1);
    expect(Math.max(...b0.map(Math.abs))).toBe(0);
    expect(b1.findIndex((x) => Math.abs(x) > 0)).toBe(64);
  });
  it('sem tempo preciso a nota soa no bloco seguinte, no início', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100), at: 64 / SR });
    e.setTime(0);
    expect(blocks(e, 1).findIndex((x) => Math.abs(x) > 0)).toBe(0);
  });
});

describe('EngineCore revisão 2', () => {
  const headTail = (id: string, root: number) => { const h = new Int16Array(4800).fill(16384); return { ...staticSample(id, root, [h, h], SR), headFrames: 4800, tailStart: 4320, totalFrames: 48000 }; };
  it('falha de cauda libera novo pedido', () => {
    const e = mk();
    e.message({ t: 'samples', instrument: 'salamander', s: [headTail('h1', 60)], append: false });
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(e.drain()).toContainEqual({ t: 'need', id: 'h1' });
    e.message({ t: 'tailFailed', id: 'h1' });
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    expect(e.drain()).toContainEqual({ t: 'need', id: 'h1' });
  });
  it('reenviar samples substitui pelo id, sem duplicar', () => {
    const e = mk();
    e.message({ t: 'samples', instrument: 'salamander', s: dc(), append: true });
    e.message({ t: 'samples', instrument: 'salamander', s: dc(), append: true });
    expect(e.sampleCount('salamander')).toBe(1);
  });
  it('cauda repetida não conta duas vezes no orçamento', () => {
    const e = new EngineCore(SR, 8, 8000);
    e.message({ t: 'preset', p: defaultPreset() });
    const h = new Int16Array(100);
    e.message({ t: 'samples', instrument: 'salamander', s: [{ ...staticSample('a', 40, [h, h], SR), headFrames: 100, tailStart: 90, totalFrames: 6000 }] });
    const t = () => { const x = new Int16Array(5910); return [x, x]; };
    e.message({ t: 'tail', id: 'a', data: t() });
    e.message({ t: 'tail', id: 'a', data: t() });
    expect(e.drain().filter((m) => m.t === 'dropped')).toEqual([]);
  });
  it('bus aposentado não fica repetindo rampa (sem zumbido)', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 2);
    const p = defaultPreset(); p.layers[0].volume = 0.3;
    e.message({ t: 'preset', p }); blocks(e, 1);
    const q = defaultPreset(); q.id = 'outro';
    e.message({ t: 'preset', p: q });
    const L = blocks(e, 6).slice(128);
    expect(Math.max(...L) - Math.min(...L)).toBeLessThan(1e-4);
  });
  it('soltura depois da troca usa o instrumento da própria voz', () => {
    const e = mk();
    const d = new Int16Array(SR).fill(8000);
    e.message({ t: 'samples', instrument: 'salamander:rel', s: [staticSample('rel60', 60, [d, d], SR)] });
    e.message({ t: 'midi', d: u(0x90, 60, 100) }); blocks(e, 1);
    const q = defaultPreset(); q.id = 'outro'; q.layers[0].instrument = 'outro';
    e.message({ t: 'preset', p: q });
    e.message({ t: 'midi', d: u(0x80, 60, 0) });
    expect(e.stats.releaseHits).toBe(1);
  });
  it('soltar o pedal com 30 notas dispara no máximo 8 ruídos', () => {
    const e = new EngineCore(SR, 64);
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    const d = new Int16Array(SR).fill(8000);
    e.message({ t: 'samples', instrument: 'salamander:rel', s: [40, 50, 60, 70].map((r) => staticSample(`rel${r}`, r, [d, d], SR)) });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 70; n++) { e.message({ t: 'midi', d: u(0x90, n, 80) }); e.message({ t: 'midi', d: u(0x80, n, 0) }); }
    e.message({ t: 'midi', d: u(0xb0, 64, 0) });
    expect(e.stats.releaseHits).toBeLessThanOrEqual(8);
  });
  it('tempo preciso: horário absurdo toca logo; desligar esvazia a fila', () => {
    const e = mk();
    e.message({ t: 'timing', precise: true });
    e.message({ t: 'midi', d: u(0x90, 60, 100), at: 500 });
    e.setTime(0);
    expect(Math.max(...blocks(e, 2).map(Math.abs))).toBeGreaterThan(0);
    e.message({ t: 'midi', d: u(0x90, 62, 100), at: 0.004 });
    e.message({ t: 'timing', precise: false });
    expect(e.activeNotes()).toContain(62);
  });
  it('mensagem de ganho ao vivo muda o bus da camada', () => {
    const e = mk();
    e.message({ t: 'midi', d: u(0x90, 60, 100) });
    const a = blocks(e, 1)[127];
    e.message({ t: 'gain', layerId: 0, vol: 0.4, pan: 0 });
    const L = blocks(e, 40);
    expect(L.at(-1)! / a).toBeLessThan(0.6);
  });
});

describe('EngineCore musicalidade', () => {
  const env = (id: string, root: number, a: number) => { const d = new Int16Array(SR * 2).fill(a); return staticSample(id, root, [d, d], SR); };
  it('sem vozes livres, sacrifica a mais baixa e preserva o baixo sustentado', () => {
    const e = new EngineCore(SR, 3, undefined, true);
    e.message({ t: 'preset', p: defaultPreset() });
    e.message({ t: 'samples', instrument: 'salamander', s: [env('grave', 36, 16000), env('fraca', 60, 300), env('media', 72, 6000), env('nova', 84, 6000)] });
    e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (const n of [36, 60, 72]) { e.message({ t: 'midi', d: u(0x90, n, 100) }); e.message({ t: 'midi', d: u(0x80, n, 0) }); }
    const before = blocks(e, 40).at(-1)!;
    e.message({ t: 'midi', d: u(0x90, 84, 100) });
    const after = blocks(e, 40).at(-1)!;
    expect(after).toBeGreaterThan(before * 0.98); // o grave continua; só a fraca saiu
  });
  it('teto de vozes dinâmico limita sem corte seco', () => {
    const e = new EngineCore(SR, 32); e.message({ t: 'preset', p: defaultPreset() }); e.message({ t: 'samples', instrument: 'salamander', s: dc() });
    e.setVoiceLimit(8); e.message({ t: 'midi', d: u(0xb0, 64, 127) });
    for (let n = 40; n < 70; n++) e.message({ t: 'midi', d: u(0x90, n, 90) });
    blocks(e, 10); expect(e.activeVoices()).toBeLessThanOrEqual(8); expect(e.stats.hardStops).toBe(0);
  });
  it('calibração: ganho por canal e atraso entre microfones são aplicados', () => {
    const e = new EngineCore(SR, 4, undefined, true); e.message({ t: 'preset', p: defaultPreset() });
    const L = new Int16Array(4800), R = new Int16Array(4800); for (let i = 0; i < 4700; i++) { L[i] = Math.sin(i / 7) * 9000; R[i + 40] = Math.sin(i / 7) * 4500; }
    e.message({ t: 'samples', instrument: 'salamander', s: [{ ...staticSample('x', 60, [L, R], SR), gl: 1, gr: 2, lag: 40 }] });
    e.message({ t: 'midi', d: u(0x90, 60, 127) });
    const l = new Float32Array(128), r = new Float32Array(128); for (let i = 0; i < 5; i++) e.process(l, r);
    for (let i = 0; i < 128; i++) expect(r[i]).toBeCloseTo(l[i], 3);
  });
});
