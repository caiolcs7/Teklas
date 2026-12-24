import { afterEach, describe, expect, it, vi } from 'vitest';
import { DropWatch } from '../../src/audio/drop-watch';
import { AUX_DEF, auxGain, heardMs } from '../../src/audio/output';
import { loadSettings } from '../../src/ui/settings';

describe('saída pelo cabo', () => {
  it('nunca passa do inteiro e o padrão deixa folga para a entrada AUX', () => {
    expect(20 * Math.log10(auxGain(1))).toBeCloseTo(-3); expect(20 * Math.log10(auxGain(AUX_DEF))).toBeCloseTo(-9); expect(auxGain(9)).toBe(auxGain(1)); expect(auxGain(-1)).toBeGreaterThan(0);
  });
});

describe('atraso medido', () => {
  const c = (contextTime: number, performanceTime: number) => ({ currentTime: 10, baseLatency: 0.01, outputLatency: 0.03, getOutputTimestamp: () => ({ contextTime, performanceTime }) });
  it('é a distância entre o que o motor escreve e o que soa agora, sem contar o bloco duas vezes', () => {
    expect(heardMs(c(9.96, 5000), 5005)).toBeCloseTo(35); expect(heardMs(c(9.96, 5000), 5000)).toBeCloseTo(40);
  });
  it('sem relógio confiável usa a estimativa do navegador', () => { expect(heardMs(c(0, 0), 5000)).toBeCloseTo(30); expect(heardMs(c(10.5, 5000), 5000)).toBeCloseTo(30); expect(heardMs({ currentTime: 1, baseLatency: 0.01 }, 5)).toBeCloseTo(10); });
});

describe('troca para o buffer seguro', () => {
  it('ignora falhas ao abrir e falhas soltas; troca com três em um minuto', () => {
    const w = new DropWatch(); expect([1, 2, 3, 4].map((t) => w.add(t))).toEqual([false, false, false, false]);
    w.ready(1000); expect([1500, 2000, 3000, 5000].some((t) => w.add(t))).toBe(false);
    expect([10_000, 80_000, 150_000, 220_000].some((t) => w.add(t))).toBe(false);
    expect([300_000, 310_000, 320_000].map((t) => w.add(t))).toEqual([false, false, true]);
  });
});

describe('ajustes gravados antes da correção', () => {
  afterEach(() => vi.unstubAllGlobals());
  const has = (o: object) => vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(o) });
  it('volta ao atraso mínimo uma vez e depois respeita a escolha', () => {
    has({ lowLatency: false, band: true }); expect(loadSettings()).toMatchObject({ lowLatency: true, band: true, out: 'line', rev: 1 });
    has({ lowLatency: false, rev: 1 }); expect(loadSettings().lowLatency).toBe(false);
  });
});
