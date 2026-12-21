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
