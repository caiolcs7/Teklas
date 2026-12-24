import { describe, expect, it } from 'vitest';
import { BAR, build, STYLES } from '../../tools/psr-styles';

/** Leitor independente do gerador: percorre os bytes como o teclado faria. */
function read(b: Uint8Array) {
  const v = new DataView(b.buffer), str = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  let o = 0; const top: Record<string, [number, number]> = {};
  while (o < b.length) { const n = v.getUint32(o + 4); top[str(o, 4)] = [o + 8, n]; o += 8 + n; }
  const ev: { t: number; d: number[]; mark?: string }[] = []; let [p, len] = top.MTrk, t = 0; const end = p + len;
  const vl = () => { let n = 0, c; do { c = b[p++]; n = n << 7 | c & 127 } while (c & 128); return n };
  while (p < end) {
    t += vl(); const s = b[p];
    if (s === 0xff) { const k = b[p + 1]; p += 2; const n = vl(); ev.push({ t, d: [s, k], mark: k === 6 ? str(p, n) : undefined }); p += n }
    else { const n = (s & 0xf0) === 0xc0 ? 2 : 3; ev.push({ t, d: [...b.subarray(p, p + n)] }); p += n }
  }
  const cseg: { id: string; body: Uint8Array }[] = []; let q = top.CASM[0];
  const cs = q + 8 + v.getUint32(q + 4); q += 8;
  while (q < cs) { const n = v.getUint32(q + 4); cseg.push({ id: str(q, 4), body: b.subarray(q + 8, q + 8 + n) }); q += 8 + n }
  return { total: o, ev, cseg, casmEnd: cs };
}

describe.each(STYLES.map((s) => [s.file, s] as const))('ritmo do PSR %s', (_f, s) => {
  const b = build(s), r = read(b), marks = r.ev.filter((e) => e.mark);
  it('fecha todos os blocos e cabe no teclado', () => {
    expect(r.total).toBe(b.length); expect(r.casmEnd).toBe(b.length); expect(b.length).toBeLessThan(50_000);
    expect(r.ev.at(-1)!.d).toEqual([0xff, 0x2f]);
    for (const e of r.ev) for (const x of e.d.slice(1)) if (e.d[0] !== 0xff) expect(x).toBeLessThan(128);
  });
  it('tem os marcadores na ordem e no início do compasso', () => {
    expect(marks.slice(0, 3).map((m) => m.mark)).toEqual(['SFF1', 'SInt', 'Intro A']);
    expect(marks.map((m) => m.mark)).toEqual(expect.arrayContaining(['Main A', 'Main B', 'Ending A']));
    expect(marks[2].t).toBe(BAR); for (const m of marks) expect(m.t % BAR).toBe(0);
  });
  it('declara no CASM as mesmas seções e canais, com 27 bytes por canal', () => {
    expect(String.fromCharCode(...r.cseg[0].body).split(',')).toEqual(marks.slice(2).map((m) => m.mark));
    const tabs = r.cseg.slice(1); expect(tabs.every((c) => c.id === 'Ctab' && c.body.length === 27)).toBe(true);
    const used = new Set(r.ev.filter((e) => (e.d[0] & 0xf0) === 0x90).map((e) => e.d[0] & 15));
    expect(new Set(tabs.map((c) => c.body[0]))).toEqual(used); expect(Math.min(...used)).toBeGreaterThanOrEqual(8);
  });
  it('não deixa nota presa entre seções e sobra polifonia para a mão direita', () => {
    const cuts = marks.slice(3).map((m) => m.t), on = new Set<string>(); let peak = 0;
    for (const e of r.ev) {
      if (cuts[0] === e.t && e.mark) { expect([...on]).toEqual([]); cuts.shift(); }
      if ((e.d[0] & 0xf0) !== 0x90) continue;
      const k = `${e.d[0]}:${e.d[1]}`; if (e.d[2]) on.add(k); else on.delete(k); peak = Math.max(peak, on.size);
    }
    expect(on.size).toBe(0); expect(peak).toBeLessThanOrEqual(16);
  });
});
