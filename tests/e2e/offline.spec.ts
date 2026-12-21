import { test, expect } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

test('abre offline depois da primeira carga e toca', async ({ page, context }) => {
  await fakeMidi(page);
  await page.goto('/');
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 45_000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('preset-name')).toBeVisible();
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 45_000 });
  if (await page.getByTestId('tap').isVisible()) await page.getByTestId('tap').click();
  await send(page, 0x90, 60, 100);
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-testid=keyboard]') !== null)).toBe(true);
  const lit = await page.evaluate(() => new Promise<boolean>((res) => setTimeout(() => {
    const c = document.querySelector('[data-testid=keyboard]') as HTMLCanvasElement;
    const whites: number[] = []; for (let n = 36; n <= 96; n++) if (![1, 3, 6, 8, 10].includes(n % 12)) whites.push(n);
    const ww = c.width / whites.length, i = whites.indexOf(60);
    const d = c.getContext('2d')!.getImageData(Math.round(i * ww + ww / 2), Math.round(c.height * 0.85), 1, 1).data;
    res(!(d[0] > 220 && d[1] > 220 && d[2] > 210));
  }, 300)));
  expect(lit).toBe(true);
});

test('manifest instalável', async ({ page }) => {
  await page.goto('/');
  const href = await page.getAttribute('link[rel=manifest]', 'href');
  const m = await (await page.request.get(href!)).json();
  expect(m.display).toBe('standalone');
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
});
