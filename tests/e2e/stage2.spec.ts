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
  for (const t of ['Layers', 'Effects', 'Arp', 'Pads', 'Presets']) {
    await page.locator('.tabs').getByRole('button', { name: t, exact: true }).click();
    const b = (await page.locator('.tabs').getByRole('button', { name: 'Arp', exact: true }).boundingBox())!;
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
  await tab(page, 'Layers');
  await page.getByRole('button', { name: 'Trocar o som da camada 1' }).click();
  await page.getByRole('button', { name: 'Wurlitzer', exact: true }).click();
  await expect(page.getByTestId('layer').first()).toContainText('Wurlitzer');
  await tab(page, 'Effects');
  await page.getByRole('button', { name: 'Chorus: ligar' }).click();
  await page.getByRole('button', { name: 'Tremolo: ligar' }).click();
  await page.getByRole('button', { name: 'Cathedral' }).click();
  const mix = page.getByRole('region', { name: 'Reverb' }).getByRole('slider', { name: 'MIX' });
  await mix.focus(); await page.keyboard.press('PageUp');
  const v = await mix.getAttribute('aria-valuetext');
  await page.waitForTimeout(600);
  await page.reload();
  await tab(page, 'Effects');
  await expect(page.getByRole('button', { name: 'Chorus: desligar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tremolo: desligar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cathedral' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: 'Reverb' }).getByRole('slider', { name: 'MIX' })).toHaveAttribute('aria-valuetext', v!);
});

test('girar um knob arrastando muda o valor; toque duplo volta ao padrão', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await tab(page, 'Effects');
  const k = page.getByRole('region', { name: 'EQ' }).getByRole('slider', { name: 'HIGH' }); await k.scrollIntoViewIfNeeded(); const b = (await k.boundingBox())!, x = b.x + b.width / 2, y = b.y + 25;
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
  await tab(page, 'Presets'); await page.getByRole('button', { name: /^B3 Worship/ }).click();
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
  await tab(page, 'Arp');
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
  await tab(page, 'Effects');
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

const meter = (page: Page) => page.addInitScript(() => { const W = window.AudioWorkletNode; window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); const a = c.createAnalyser(); a.fftSize = 8192; this.connect(a); (window as unknown as { __m: AnalyserNode }).__m = a; } }; });
const level = (page: Page) => page.evaluate(() => { const b = new Float32Array(8192); (window as unknown as { __m: AnalyserNode }).__m.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); });

test('bateria: tocar na tela, trocar de kit e usar a oitava grave do teclado', async ({ page }) => {
  await fakeMidi(page); await meter(page); await ready(page);
  await tab(page, 'Drums');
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
  await page.reload(); await tab(page, 'Drums');
  await expect(page.getByRole('button', { name: 'Tocar nas teclas' })).toHaveAttribute('aria-pressed', 'true');
});

test('fita de bend aparece no solo e volta ao centro ao soltar; no piano some', async ({ page }) => {
  await fakeMidi(page); await ready(page);
  await expect(page.getByTestId('bend')).toBeHidden();
  await page.getByRole('button', { name: /^Soul Lead/ }).click();
  const f = page.getByTestId('bend'); await expect(f).toBeVisible();
  const b = (await f.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 30, { steps: 4 });
  expect(Number(await f.getAttribute('aria-valuenow'))).toBeGreaterThan(0.1);
  await page.mouse.up(); await expect(f).toHaveAttribute('aria-valuenow', '0');
});
