import type { Page } from '@playwright/test';
/** Injeta um MIDIAccess falso: window.__midi.send(...bytes), __midi.unplug(), __midi.plug(). */
/** `full`: tela com todos os recursos (o app abre na tela simples) */
export async function fakeMidi(page: Page, connected = true, full = true) {
  if (full) await page.addInitScript(() => { if (!localStorage.getItem('teklas:settings')) localStorage.setItem('teklas:settings', '{"full":true}'); });
  await page.addInitScript((connected) => {
    const listeners: ((e: unknown) => void)[] = [];
    const input = { id: 'psr', name: 'Digital Keyboard', type: 'input', state: 'connected', onmidimessage: null as null | ((e: unknown) => void) };
    const inputs = new Map<string, typeof input>();
    if (connected) inputs.set('psr', input);
    const access = { inputs, outputs: new Map(), set onstatechange(f: (e: unknown) => void) { listeners.push(f); }, get onstatechange() { return listeners[0]; } };
    (navigator as unknown as { requestMIDIAccess: () => Promise<unknown> }).requestMIDIAccess = async () => access;
    (window as unknown as { __midi: unknown }).__midi = {
      send: (...b: number[]) => input.onmidimessage?.({ data: new Uint8Array(b) }),
      unplug: () => { inputs.delete('psr'); input.state = 'disconnected'; listeners.forEach((f) => f({ port: input })); },
      plug: () => { inputs.set('psr', input); input.state = 'connected'; listeners.forEach((f) => f({ port: input })); },
    };
  }, connected);
}
export const send = (page: Page, ...b: number[]) => page.evaluate((b) => (window as unknown as { __midi: { send: (...x: number[]) => void } }).__midi.send(...b), b);
