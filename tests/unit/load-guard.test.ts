import { describe, it, expect } from 'vitest';
import { LoadGuard } from '../../src/audio/load-guard';

/** simula blocos de 2,667 ms com relógio de 1 ms (como Date.now no worklet) */
function sim(g: LoadGuard, secs: number, cost: number, st: { t: number }, slip = 0) {
  for (let i = 0; i < secs * 375; i++) { const a = st.t; g.tick(Math.floor(a), Math.floor(a + cost), 2.6667, g.limit); st.t += Math.max(2.6667, cost) + (slip && i % 375 === 0 ? slip : 0); }
}
describe('LoadGuard', () => {
  it('aparelho folgado mantém o teto', () => { const g = new LoadGuard(64); sim(g, 10, 0.4, { t: 1000 }); expect(g.limit).toBe(64); expect(g.dropouts).toBe(0); });
  it('sobrecarga baixa o teto em segundos e depois recupera', () => {
    const g = new LoadGuard(64), st = { t: 1000 }; sim(g, 4, 2.2, st); const low = g.limit; expect(low).toBeLessThan(40); expect(low).toBeGreaterThanOrEqual(12);
    sim(g, 60, 0.4, st); expect(g.limit).toBeGreaterThan(low);
  });
  it('conta falhas quando o áudio perde o passo do relógio', () => { const g = new LoadGuard(64); sim(g, 6, 0.4, { t: 1000 }, 20); expect(g.dropouts).toBeGreaterThanOrEqual(3); });
  it('pausa longa (contexto suspenso) não conta como falha', () => { const g = new LoadGuard(64), st = { t: 1000 }; sim(g, 3, 0.4, st); st.t += 30000; sim(g, 3, 0.4, st); expect(g.dropouts).toBe(0); });
});
