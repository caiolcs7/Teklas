import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { loadManifest } from '../../src/samples/sample-loader';

const good = { version: 'v1', instrument: 'salamander', credit: 'c', sets: { alta: [], leve: [] } };
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });

describe('loadManifest', () => {
  it('rede ok devolve e guarda', async () => {
    expect((await loadManifest('m1', async () => json(good))).version).toBe('v1');
  });
  it('portal cativo (HTML 200) usa a cópia guardada', async () => {
    await loadManifest('m2', async () => json(good));
    const m = await loadManifest('m2', async () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } }));
    expect(m.version).toBe('v1');
  });
  it('sem rede usa a cópia guardada', async () => {
    await loadManifest('m3', async () => json(good));
    expect((await loadManifest('m3', () => Promise.reject(new TypeError('offline')))).version).toBe('v1');
  });
  it('rede lenta cai na cópia guardada após o limite', async () => {
    await loadManifest('m4', async () => json(good));
    const t0 = Date.now();
    const m = await loadManifest('m4', () => new Promise(() => {}), 200);
    expect(m.version).toBe('v1');
    expect(Date.now() - t0).toBeLessThan(1000);
  });
  it('sem rede e sem cópia lança erro claro', async () => {
    await expect(loadManifest('m5', () => Promise.reject(new TypeError('offline')))).rejects.toThrow(/piano/);
  });
});
