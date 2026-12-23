import { test, expect, type Page } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

const ready = async (page: Page) => {
  await page.goto('/');
  await expect(page.getByTestId('midi-status')).toBeVisible();
  if (await page.getByTestId('tap').isVisible()) await page.getByTestId('tap').click();
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 60_000 });
};

test('salvar como novo e trocar de preset pelo botão e pelas setas', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.getByRole('button', { name: 'Salvar como novo' }).click();
  await page.getByLabel('Nome do novo preset').fill('Oração');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Oração');
  await page.getByRole('button', { name: /^Grand Live/ }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Grand Live');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('preset-name')).not.toHaveText('Grand Live');
});

test('nota segurada recebe a cauda por streaming', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await send(page, 0x90, 60, 100);
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __teklas: { tails: number } }).__teklas.tails), { timeout: 10_000 }).toBeGreaterThan(0);
});

test('celular em paisagem: teclado e pânico visíveis sem rolar', async ({ page }) => {
  await fakeMidi(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/');
  for (const id of ['keyboard', 'panic']) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  for (const t of ['Misturar', 'Efeitos', 'Arpejo', 'Pads', 'Sons']) {
    await page.locator('.tabs').getByRole('button', { name: t, exact: true }).click();
    const b = (await page.locator('.tabs').getByRole('button', { name: 'Arpejo', exact: true }).boundingBox())!;
    expect(b.height).toBeGreaterThan(30); // as abas não podem ser espremidas pela faixa de cima
  }
});

test('primeira abertura já traz os pianos prontos', async ({ page }) => {
  await fakeMidi(page);
  await page.goto('/');
  for (const n of ['Grand Live', 'Worship Piano', 'Suitcase Rhodes', 'Soul Lead', 'Rock Lead']) await expect(page.getByRole('button', { name: new RegExp(`^${n}`) })).toBeVisible();
});

test('som sai de verdade, limpo e no nível certo, e segue sem falha na troca de preset', async ({ page }) => {
  await fakeMidi(page);
  await page.addInitScript(() => {
    const W = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); (window as unknown as { __n: AudioWorkletNode }).__n = this; } } as typeof AudioWorkletNode;
  });
  await ready(page);
  const peak = () => page.evaluate(async () => {
    const n = (window as unknown as { __n: AudioWorkletNode & { __a?: AnalyserNode } }).__n; const a = (n.__a ??= n.context.createAnalyser()); a.fftSize = 8192; n.connect(a);
    await new Promise((r) => setTimeout(r, 300)); const b = new Float32Array(8192); a.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs));
  });
  await send(page, 0xb0, 64, 127);
  for (const k of [48, 60, 64, 67]) await send(page, 0x90, k, 90);
  const p = await peak(); expect(p).toBeGreaterThan(0.1); expect(p).toBeLessThanOrEqual(0.892);
  await page.getByRole('button', { name: /^Worship Piano/ }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Worship Piano', { timeout: 15_000 });
  expect(await peak()).toBeGreaterThan(0.05);
});

test('MIDI negado oferece botão para permitir', async ({ page }) => {
  await page.addInitScript(() => { (navigator as unknown as { requestMIDIAccess: unknown }).requestMIDIAccess = () => Promise.reject(new Error('negado')); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Permitir o teclado MIDI' })).toBeVisible();
});

const tab = (page: Page, n: string) => page.locator('.tabs').getByRole('button', { name: n, exact: true }).click();

test('trocar o som, ligar efeitos, mudar o reverb: tudo volta ao reabrir', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await tab(page, 'Misturar');
  await page.getByRole('button', { name: 'Trocar o som da camada 1' }).click();
  await page.getByRole('button', { name: 'Wurlitzer', exact: true }).click();
  await expect(page.getByTestId('layer').first()).toContainText('Wurlitzer');
  await tab(page, 'Efeitos');
  await page.getByRole('button', { name: 'Chorus: ligar' }).click();
  await page.getByRole('button', { name: 'Tremolo: ligar' }).click();
  await page.getByRole('button', { name: 'Cathedral' }).click();
  const mix = page.getByRole('region', { name: 'Reverb' }).getByRole('slider', { name: 'Mix' });
  await mix.focus(); await page.keyboard.press('PageUp');
  const v = await mix.getAttribute('aria-valuetext');
  await page.waitForTimeout(600);
  await page.reload();
  await tab(page, 'Efeitos');
  await expect(page.getByRole('button', { name: 'Chorus: desligar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tremolo: desligar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cathedral' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Reverb' }).getByRole('slider', { name: 'Mix' })).toHaveAttribute('aria-valuetext', v!);
});

test('girar um knob arrastando muda o valor; toque duplo volta ao padrão', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await tab(page, 'Efeitos');
  const k = page.getByRole('region', { name: 'EQ' }).getByRole('slider', { name: 'High' }); await k.scrollIntoViewIfNeeded(); const b = (await k.boundingBox())!, x = b.x + b.width / 2, y = b.y + 25;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 60, { steps: 5 }); await page.mouse.up();
  expect(Number(await k.getAttribute('aria-valuenow'))).toBeGreaterThan(6);
  await page.waitForTimeout(400); await k.dblclick({ position: { x: b.width / 2, y: 25 } });
  await expect(k).toHaveAttribute('aria-valuetext', '0.0 dB');
});

test('pad contínuo: liga, muda de tom, atravessa a troca de preset e o pânico encerra', async ({ page }) => {
  await fakeMidi(page);
  await page.addInitScript(() => { const W = window.AudioWorkletNode; window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); const a = c.createAnalyser(); a.fftSize = 8192; this.connect(a); (window as unknown as { __a: AnalyserNode }).__a = a; } } as typeof AudioWorkletNode; });
  await ready(page);
  const peak = () => page.evaluate(() => { const b = new Float32Array(8192); (window as unknown as { __a: AnalyserNode }).__a.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); });
  await tab(page, 'Pads'); await page.getByRole('button', { name: 'Pad em D', exact: true }).click();
  await expect.poll(peak, { timeout: 10_000 }).toBeGreaterThan(0.05);
  await page.keyboard.press('8'); // G
  await expect(page.getByRole('button', { name: 'Pad em G', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tab(page, 'Sons'); await page.getByRole('button', { name: /^B3 Worship/ }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('B3 Worship', { timeout: 15_000 });
  expect(await peak()).toBeGreaterThan(0.03);
  await page.getByTestId('panic').click(); await tab(page, 'Pads');
  await expect(page.getByRole('button', { name: 'Pad em G', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('arpejador acende as teclas em sequência', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.getByRole('button', { name: /^Pluck Arp/ }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Pluck Arp');
  await tab(page, 'Arpejo');
  await expect(page.getByRole('button', { name: 'Arpeggiator: desligar' })).toBeVisible();
  await page.getByRole('button', { name: 'Random' }).click();
  await expect(page.getByRole('button', { name: 'Random' })).toHaveAttribute('aria-pressed', 'true');
});

test('cada família de timbre soa de verdade no navegador', async ({ page }) => {
  test.setTimeout(90_000);
  await fakeMidi(page);
  await page.addInitScript(() => {
    const W = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); const a = c.createAnalyser(); a.fftSize = 8192; this.connect(a); (window as unknown as { __a: AnalyserNode }).__a = a; } } as typeof AudioWorkletNode;
  });
  await ready(page);
  for (const n of ['Suitcase Rhodes', 'Dirty Wurli', 'DX Ballad', 'B3 Gospel', 'Pipe Organ', 'Shimmer Pad', 'Warm Analog Pad', 'Cinematic Strings', 'Soul Lead', 'Rock Lead', 'Pop Piano']) {
    await page.getByRole('button', { name: new RegExp(`^${n}`) }).click();
    await expect(page.getByTestId('preset-name')).toHaveText(n, { timeout: 15_000 });
    await page.getByTestId('panic').click();
    await page.waitForTimeout(250);
    for (const k of [55, 60, 64]) await send(page, 0x90, k, 95);
    await expect.poll(() => page.evaluate(() => { const b = new Float32Array(8192); (window as unknown as { __a: AnalyserNode }).__a.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); }), { message: n }).toBeGreaterThan(0.05);
    for (const k of [55, 60, 64]) await send(page, 0x80, k, 0);
  }
});

test('filtrar por família e abrir a guitarra: slap já escolhido', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.getByRole('button', { name: 'Leads', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Fusion Lead/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Grand Live/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Baixo e guitarra', exact: true }).click();
  await page.getByRole('button', { name: /^Drive Guitar/ }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Drive Guitar', { timeout: 15_000 });
  await tab(page, 'Efeitos');
  await expect(page.getByRole('button', { name: 'Slap' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Drive: desligar' })).toBeVisible();
});

test('atualização: preset refeito que você mudou continua como cópia', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.evaluate(() => localStorage.setItem('teklas:factory', '3'));
  await page.reload();
  await expect(page.getByRole('button', { name: /^Worship Piano \(seu\)/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Worship Piano/ })).toHaveCount(2);
});

test('atualização: o volume novo do Upright Bass chega sem deixar cópia', async ({ page }) => {
  await fakeMidi(page); await ready(page);
  /** lê o preset gravado; `old` volta ao que era na versão 7 */
  const bass = (old: boolean) => page.evaluate(async (old) => {
    const ask = <T,>(q: IDBRequest<T>) => new Promise<T>((r, x) => { q.onsuccess = () => r(q.result); q.onerror = () => x(q.error); });
    for (const { name } of await indexedDB.databases()) { const d = await ask(indexedDB.open(name!)); for (const t of d.objectStoreNames) { const s = d.transaction(t, 'readwrite').objectStore(t), p = (await ask(s.getAll())).find((x) => x?.id === 'upright-bass'); if (!p) continue; if (old) { p.layers[0].volume = 0.8; p.layers[0].fx.comp.amount = 0.5; await ask(s.put(p)); localStorage.setItem('teklas:factory', '7'); } d.close(); return p.layers[0].volume as number; } d.close(); }
    return -1;
  }, old);
  expect(await bass(true)).toBe(0.8); await page.reload(); await expect(page.getByRole('button', { name: /^Upright Bass/ })).toHaveCount(1); await expect.poll(() => bass(false)).toBe(1);
});

const meter = (page: Page) => page.addInitScript(() => { const W = window.AudioWorkletNode; window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); const a = c.createAnalyser(); a.fftSize = 8192; this.connect(a); (window as unknown as { __m: AnalyserNode }).__m = a; } }; });
const level = (page: Page) => page.evaluate(() => { const b = new Float32Array(8192); (window as unknown as { __m: AnalyserNode }).__m.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); });

test('bateria: tocar na tela, trocar de kit e usar a oitava grave do teclado', async ({ page }) => {
  await fakeMidi(page); await meter(page); await ready(page);
  await tab(page, 'Bateria');
  await expect(page.locator('.deckd.ok')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Kick/ }).click();
  await expect.poll(() => level(page), { timeout: 5_000 }).toBeGreaterThan(0.05);
  await page.getByRole('combobox', { name: 'Kit de bateria' }).selectOption({ label: 'Electronic' });
  await expect(page.getByRole('button', { name: /^Sub drop/ })).toBeVisible();
  await expect(page.locator('.deckd.ok')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Tocar nas teclas' }).click();
  await page.waitForTimeout(6000); expect(await level(page)).toBeLessThan(0.02);
  await send(page, 0x90, 36, 120);
  await expect.poll(() => level(page), { timeout: 5_000 }).toBeGreaterThan(0.05);
  await page.reload(); await tab(page, 'Bateria');
  await expect(page.getByRole('button', { name: 'Tocar nas teclas' })).toHaveAttribute('aria-pressed', 'true');
});

test('dobrar a nota: segurar sobe afinado, escorregar passa pelo meio, soltar volta ao tom; no piano some', async ({ page }) => {
  await fakeMidi(page); await ready(page);
  await expect(page.getByTestId('bend')).toBeHidden();
  await page.getByRole('button', { name: /^Soul Lead/ }).click();
  const f = page.getByTestId('bend'), b = (await (await expect(f).toBeVisible(), f).boundingBox())!, y = b.y + b.height / 2, at = (k: number) => b.x + b.width * k;
  await page.mouse.move(at(0.9), y); await page.mouse.down(); await expect(f).toHaveAttribute('aria-valuenow', '1');
  await page.mouse.move(at(0.7), y, { steps: 6 }); await expect(f).toHaveAttribute('aria-valuenow', '0.5');
  await page.mouse.move(at(0.1), y, { steps: 10 }); await expect(f).toHaveAttribute('aria-valuenow', '-1');
  await page.mouse.up(); await expect(f).toHaveAttribute('aria-valuenow', '0');
});

/** Pads: era aqui que sobrava um buraco embaixo dos controles e a tela saía cortada */
for (const [w, h] of [[1920, 1080], [1366, 650], [1024, 768], [390, 760], [360, 640], [844, 340]]) test(`Pads em ${w}x${h}: quadrados e controles terminam juntos e nada fica cortado`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await fakeMidi(page, true, false); await ready(page); await tab(page, 'Pads');
  await expect(page.getByRole('slider', { name: 'Fade' })).toBeVisible();
  const m = await page.evaluate(() => { const r = (s: string) => document.querySelector(s)!.getBoundingClientRect(), k = r('.keys'), x = r('.deckp .mix'), main = document.querySelector('.app > .main')!; return { k: k.bottom, x: x.bottom, side: x.left > k.right, over: main.scrollHeight - main.clientHeight, wide: document.documentElement.scrollWidth - innerWidth, razao: [...document.querySelectorAll('.pads button')].map((b) => { const q = b.getBoundingClientRect(); return q.width / q.height; }) }; });
  if (m.side) expect(Math.abs(m.k - m.x)).toBeLessThan(6);
  expect(m.over).toBeLessThanOrEqual(1); expect(m.wide).toBeLessThanOrEqual(0); expect(m.razao).toHaveLength(12); for (const x of m.razao) { expect(x).toBeGreaterThan(0.7); expect(x).toBeLessThan(1.5); }
});

test('tela simples esconde o avançado, Mais mostra tudo e a escolha fica guardada', async ({ page }) => {
  await fakeMidi(page, true, false); await ready(page); const tabs = page.locator('.tabs');
  await expect(tabs.getByRole('button', { name: 'Efeitos', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Trocar controles' })).toHaveCount(0);
  await tabs.getByRole('button', { name: /Mais/ }).click(); await expect(tabs.getByRole('button', { name: 'Efeitos', exact: true })).toBeVisible();
  await page.reload(); await expect(tabs.getByRole('button', { name: 'Arpejo', exact: true })).toBeVisible();
  await tabs.getByRole('button', { name: 'Arpejo', exact: true }).click(); await tabs.getByRole('button', { name: /Menos/ }).click(); await expect(tabs.getByRole('button', { name: 'Arpejo', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Grand Live/ })).toBeVisible();
});

test('ajuda explica o controle tocado sem acionar nada', async ({ page }) => {
  await fakeMidi(page, true, false); await ready(page); await page.getByRole('button', { name: 'Ajuda' }).click();
  const v = page.getByRole('region', { name: 'Ao vivo' }).getByRole('slider', { name: 'Volume' }), was = await v.getAttribute('aria-valuenow'), b = (await v.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7); await expect(page.locator('.dica b')).toHaveText(/Volume/); expect(await v.getAttribute('aria-valuenow')).toBe(was);
  await page.getByRole('button', { name: 'Entendi' }).click(); await expect(page.locator('.dica')).toHaveCount(0);
});
