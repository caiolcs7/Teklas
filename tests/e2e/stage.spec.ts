import { test, expect, type Page } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

/** cor do pixel no centro da tecla branca `note` (36–96) */
async function keyColor(page: Page, note: number) {
  return page.evaluate((note) => {
    const c = document.querySelector('[data-testid=keyboard]') as HTMLCanvasElement;
    const whites: number[] = [];
    for (let n = 36; n <= 96; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
    const i = whites.indexOf(note), ww = c.width / whites.length;
    const d = c.getContext('2d')!.getImageData(Math.round(i * ww + ww / 2), Math.round(c.height * 0.85), 1, 1).data;
    return [d[0], d[1], d[2]].join(',');
  }, note);
}
const ready = async (page: Page) => {
  await page.goto('/');
  await expect(page.getByTestId('midi-status')).toBeVisible();
  if (await page.getByTestId('tap').isVisible()) await page.getByTestId('tap').click();
  await expect(page.getByTestId('tap')).toBeHidden();
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 45_000 });
};

test('aviso de ativação some após o toque', async ({ page }) => {
  await fakeMidi(page);
  // simula a política de autoplay: o contexto nasce suspenso
  await page.addInitScript(() => {
    const C = window.AudioContext;
    window.AudioContext = class extends C { constructor(o?: AudioContextOptions) { super(o); void this.suspend(); } } as typeof AudioContext;
  });
  await page.goto('/');
  await expect(page.getByTestId('tap')).toBeVisible();
  await page.getByTestId('tap').click();
  await expect(page.getByTestId('tap')).toBeHidden();
});

test('teclado conectado aparece no status', async ({ page }) => {
  await fakeMidi(page);
  await page.goto('/');
  await expect(page.getByTestId('midi-status')).toHaveText('Digital Keyboard');
});

test('note-on acende a tecla e o pânico apaga', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  const before = await keyColor(page, 60);
  await send(page, 0x90, 60, 100);
  await expect.poll(() => keyColor(page, 60)).not.toBe(before);
  await page.keyboard.press('Space');
  await expect.poll(() => keyColor(page, 60)).toBe(before);
});

test('cabo removido silencia e status muda; reconecta sozinho', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  const before = await keyColor(page, 64);
  await send(page, 0x90, 64, 100);
  await expect.poll(() => keyColor(page, 64)).not.toBe(before);
  await page.evaluate(() => (window as unknown as { __midi: { unplug(): void } }).__midi.unplug());
  await expect(page.getByTestId('midi-status')).toHaveText('Conecte o teclado');
  await expect.poll(() => keyColor(page, 64)).toBe(before);
  await page.evaluate(() => (window as unknown as { __midi: { plug(): void } }).__midi.plug());
  await expect(page.getByTestId('midi-status')).toHaveText('Digital Keyboard');
});

test('definir divisão pela tecla cria duas zonas', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.locator('.tabs').getByRole('button', { name: 'Misturar', exact: true }).click();
  await page.getByTestId('split-learn').click();
  await send(page, 0x90, 59, 100); await send(page, 0x80, 59, 0);
  await expect(page.getByTestId('layer')).toHaveCount(2);
  await expect(page.getByText('C2 a A#3')).toBeVisible();
  await expect(page.getByText('B3 a C7')).toBeVisible();
});

test('recarregar restaura o último preset', async ({ page }) => {
  await fakeMidi(page);
  await ready(page);
  await page.getByRole('button', { name: 'Transpose mais' }).click();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole('group', { name: 'Transpose' }).locator('output')).toHaveText('+1');
});

for (const w of [360, 800, 1920]) {
  test(`sem rolagem horizontal em ${w}px`, async ({ page }) => {
    await fakeMidi(page);
    await page.setViewportSize({ width: w, height: w < 500 ? 740 : 900 });
    await page.goto('/');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
