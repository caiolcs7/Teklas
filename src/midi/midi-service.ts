/** blocked: o navegador negou (ou ainda não deu) a permissão de MIDI */
export type MidiStatus = { connected: boolean; name: string | null; blocked?: boolean };

const PREFERRED = /psr|digital keyboard|yamaha/i;

/** Web MIDI plug and play: conecta todas as entradas, reconecta via statechange, sem configuração. */
export class MidiService {
  private bound = new Set<string>();
  private names = new Map<string, string>();

  constructor(private access: () => Promise<MIDIAccess>) {}

  async start(
    onData: (d: Uint8Array, ts: number) => void,
    onStatus: (s: MidiStatus) => void,
    onDisconnect: () => void,
  ): Promise<void> {
    let acc: MIDIAccess;
    try { acc = await this.access(); } catch { onStatus({ connected: false, name: null, blocked: true }); return; }

    const status = () => {
      const all = [...this.names.values()];
      const name = all.find((n) => PREFERRED.test(n)) ?? all[0] ?? null;
      onStatus({ connected: all.length > 0, name });
    };
    const bind = (inp: MIDIInput) => {
      if (inp.state === 'disconnected' || this.bound.has(inp.id)) return;
      this.bound.add(inp.id);
      this.names.set(inp.id, inp.name ?? 'Teclado MIDI');
      inp.onmidimessage = (e) => { if (e.data) onData(e.data, e.timeStamp); };
    };

    acc.inputs.forEach(bind);
    acc.onstatechange = (e) => {
      const port = (e as MIDIConnectionEvent).port;
      if (!port || port.type !== 'input') return;
      if (port.state === 'connected') bind(port as MIDIInput);
      else if (this.bound.delete(port.id)) { this.names.delete(port.id); onDisconnect(); }
      status();
    };
    status();
  }
}

export const browserMidiAccess = () => navigator.requestMIDIAccess({ sysex: false });
