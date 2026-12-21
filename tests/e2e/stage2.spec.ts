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
  await page.getByRole('button', { name: 'Piano de palco' }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Piano de palco');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('preset-name')).not.toHaveText('Piano de palco');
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
});

test('primeira abertura já traz os pianos prontos', async ({ page }) => {
  await fakeMidi(page);
  await page.goto('/');
  for (const n of ['Piano de palco', 'Piano na igreja', 'Piano com banda', 'Piano de oração']) await expect(page.getByRole('button', { name: n })).toBeVisible();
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
  await page.getByRole('button', { name: 'Piano na igreja' }).click();
  expect(await peak()).toBeGreaterThan(0.05);
});

test('MIDI negado oferece botão para permitir', async ({ page }) => {
  await page.addInitScript(() => { (navigator as unknown as { requestMIDIAccess: unknown }).requestMIDIAccess = () => Promise.reject(new Error('negado')); });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Permitir o teclado MIDI' })).toBeVisible();
});
