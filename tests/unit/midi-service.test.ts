import { describe, it, expect } from 'vitest';
import { MidiService } from '../../src/midi/midi-service';
import { FakeAccess, FakeInput } from '../e2e/fake-midi';

const setup = async (pre?: FakeInput) => {
  const acc = new FakeAccess();
  if (pre) acc.add(pre);
  const data: number[][] = [], status: { connected: boolean; name: string | null }[] = [];
  let disc = 0;
  const svc = new MidiService(async () => acc as unknown as MIDIAccess);
  await svc.start((d) => data.push([...d]), (s) => status.push(s), () => disc++);
  return { acc, data, status, disc: () => disc };
};

describe('MidiService', () => {
  it('conecta entrada já presente', async () => {
    const k = new FakeInput('1', 'Digital Keyboard');
    const { data, status } = await setup(k);
    expect(status.at(-1)).toEqual({ connected: true, name: 'Digital Keyboard' });
    k.send(0x90, 60, 100);
    expect(data).toEqual([[0x90, 60, 100]]);
  });
  it('conecta entrada adicionada depois', async () => {
    const { acc, data, status } = await setup();
    expect(status.at(-1)?.connected).toBe(false);
    const k = new FakeInput('2', 'PSR-E353');
    acc.add(k); k.send(0x90, 61, 90);
    expect(status.at(-1)).toEqual({ connected: true, name: 'PSR-E353' });
    expect(data.length).toBe(1);
  });
  it('remoção dispara onDisconnect uma vez', async () => {
    const k = new FakeInput('1', 'PSR');
    const { acc, disc, status } = await setup(k);
    acc.remove('1');
    acc.onstatechange?.({ port: k }); // evento duplicado do navegador
    expect(disc()).toBe(1);
    expect(status.at(-1)?.connected).toBe(false);
  });
  it('sem permissão não lança', async () => {
    const st: { connected: boolean }[] = [];
    const svc = new MidiService(() => Promise.reject(new Error('negado')));
    await svc.start(() => {}, (s) => st.push(s), () => {});
    expect(st.at(-1)?.connected).toBe(false);
  });
  it('prefere o nome do teclado Yamaha', async () => {
    const acc = new FakeAccess();
    acc.add(new FakeInput('a', 'Midi Through'));
    acc.add(new FakeInput('b', 'Digital Keyboard'));
    const st: { name: string | null }[] = [];
    await new MidiService(async () => acc as unknown as MIDIAccess).start(() => {}, (s) => st.push(s), () => {});
    expect(st.at(-1)?.name).toBe('Digital Keyboard');
  });
});
