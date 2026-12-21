/** MIDIAccess falso para testes (Node e navegador via addInitScript). */
export class FakeInput {
  type = 'input' as const;
  state: 'connected' | 'disconnected' = 'connected';
  onmidimessage: ((e: { data: Uint8Array }) => void) | null = null;
  constructor(public id: string, public name: string) {}
  send(...b: number[]) { this.onmidimessage?.({ data: new Uint8Array(b) }); }
}
export class FakeAccess {
  inputs = new Map<string, FakeInput>();
  onstatechange: ((e: { port: FakeInput }) => void) | null = null;
  add(i: FakeInput) { this.inputs.set(i.id, i); i.state = 'connected'; this.onstatechange?.({ port: i }); }
  remove(id: string) {
    const i = this.inputs.get(id)!; this.inputs.delete(id); i.state = 'disconnected';
    this.onstatechange?.({ port: i });
  }
}
