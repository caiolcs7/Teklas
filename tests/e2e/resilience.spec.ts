import { test, expect } from '@playwright/test';
import { fakeMidi } from './browser-midi';

test('contexto suspenso no meio do uso volta a pedir toque', async ({ page }) => {
  await fakeMidi(page);
  await page.addInitScript(() => {
    const C = window.AudioContext;
    window.AudioContext = class extends C { constructor(o?: AudioContextOptions) { super(o); (window as unknown as { __ctx: AudioContext }).__ctx = this; } } as typeof AudioContext;
  });
  await page.goto('/');
  await expect(page.getByTestId('midi-status')).toBeVisible();
  if (await page.getByTestId('tap').isVisible()) await page.getByTestId('tap').click();
  await expect(page.getByTestId('tap')).toBeHidden();
  await page.evaluate(() => (window as unknown as { __ctx: AudioContext }).__ctx.suspend());
  await expect(page.getByTestId('tap')).toBeVisible();
});

test('wake lock é pedido sem precisar de toque', async ({ page }) => {
  await fakeMidi(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      (window as unknown as { __wake: number }).__wake = ((window as unknown as { __wake?: number }).__wake ?? 0) + 1;
      return { release: async () => {} };
    } } });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __wake?: number }).__wake ?? 0)).toBeGreaterThan(0);
});

test('falha ao baixar o piano mostra erro e botão de nova tentativa', async ({ page }) => {
  await fakeMidi(page);
  await page.route('**/manifest.json', (r) => r.abort());
  await page.goto('/');
  await expect(page.getByText('Não foi possível carregar o piano')).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/manifest.json');
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 45_000 });
  await expect(page.getByText('Não foi possível carregar o piano')).toBeHidden();
});
