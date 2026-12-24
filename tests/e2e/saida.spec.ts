import { expect, test, type Page } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

/** mede o que chega de fato à placa de som: tudo o que se liga à saída vai também para um medidor */
const tapOut = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __ear?: AnalyserNode }, P = AudioNode.prototype, on = P.connect as (...a: unknown[]) => unknown, off = P.disconnect as (...a: unknown[]) => void;
  P.connect = function (this: AudioNode, ...a: unknown[]) { if (a[0] instanceof AudioDestinationNode) { if (!w.__ear) { w.__ear = this.context.createAnalyser(); w.__ear.fftSize = 32768; } on.call(this, w.__ear); } return on.apply(this, a); } as typeof P.connect;
  P.disconnect = function (this: AudioNode, ...a: unknown[]) { if (a[0] instanceof AudioDestinationNode && w.__ear) off.call(this, w.__ear); off.apply(this, a); } as typeof P.disconnect;
});
/** pico dos últimos 0,7 s */
const peak = (page: Page) => page.evaluate(async () => { await new Promise((r) => setTimeout(r, 400)); const b = new Float32Array(32768); (window as unknown as { __ear: AnalyserNode }).__ear.getFloatTimeDomainData(b); return b.reduce((p, x) => Math.max(p, Math.abs(x)), 0); });
const ready = async (page: Page) => { await fakeMidi(page); await tapOut(page); await page.goto('/'); await expect(page.getByTestId('midi-status')).toBeVisible(); await page.mouse.click(4, 4); await expect(page.getByTestId('tap')).toBeHidden(); await expect(page.getByTestId('progress')).toBeHidden({ timeout: 60_000 }); };
const chord = async (page: Page) => { for (const n of [48, 60, 64, 67]) await send(page, 0x90, n, 112); const p = await peak(page); for (const n of [48, 60, 64, 67]) await send(page, 0x80, n, 0); await page.waitForTimeout(1500); return p; };

test('cabo no teclado: sai mais baixo, continua soando, e a escolha fica guardada', async ({ page }) => {
  await ready(page); const full = await chord(page); expect(full).toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Ajustes' }).click(); await page.getByRole('button', { name: 'Cabo no teclado' }).click(); await page.waitForTimeout(200);
  const cable = await chord(page), db = 20 * Math.log10(cable / full); expect(db).toBeLessThan(-6); expect(db).toBeGreaterThan(-13);
  await page.getByRole('button', { name: 'Tocar um acorde forte' }).click(); await expect(page.getByRole('button', { name: 'Parar' })).toBeVisible();
  await page.reload(); await page.getByRole('button', { name: 'Ajustes' }).click(); await expect(page.getByRole('button', { name: 'Cabo no teclado' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Interface ou caixa' }).click(); await expect(page.getByText('Tocar um acorde forte')).toHaveCount(0);
});

test('sustain automático: pelo botão do painel, a nota solta continua um pouco; a escolha e a duração ficam guardadas', async ({ page }) => {
  await ready(page); const b = page.getByRole('button', { name: 'Sustain', exact: true });
  const left = async () => { for (const n of [60, 64, 67]) await send(page, 0x90, n, 100); await page.waitForTimeout(500); for (const n of [60, 64, 67]) await send(page, 0x80, n, 0); await page.waitForTimeout(400); const p = await page.evaluate(() => { const b = new Float32Array(32768); (window as unknown as { __ear: AnalyserNode }).__ear.getFloatTimeDomainData(b); return b.slice(-4096).reduce((q, x) => Math.max(q, Math.abs(x)), 0); }); await page.waitForTimeout(2500); return p; };
  const off = await left(); await b.click(); await expect(b).toHaveAttribute('aria-pressed', 'true'); expect(await left()).toBeGreaterThan(off * 1.6);
  await page.getByRole('button', { name: 'Ajustes' }).click(); await page.getByRole('button', { name: 'Longo' }).click(); await page.reload();
  await expect(b).toHaveAttribute('aria-pressed', 'true'); await page.getByRole('button', { name: 'Ajustes' }).click(); await expect(page.getByRole('button', { name: 'Longo' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('switch', { name: 'Sustain automático' }).uncheck(); await expect(b).toHaveAttribute('aria-pressed', 'false');
});

test('atraso: mostra o número real e avisa que a mudança vale ao reabrir', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: 'Ajustes' }).click(); await expect(page.getByTestId('atraso')).toContainText(/Atraso agora: [\d,]+ ms\. [\d,]+ do aplicativo, [\d,]+ do bloco do driver, [\d,]+ do sistema/);
  await page.getByRole('switch', { name: 'Atraso mínimo' }).uncheck(); await page.getByRole('button', { name: /^Reabrir agora/ }).click();
  await page.getByRole('button', { name: 'Ajustes' }).click(); await expect(page.getByRole('switch', { name: 'Atraso mínimo' })).not.toBeChecked(); await expect(page.getByRole('button', { name: /^Reabrir agora/ })).toHaveCount(0);
});

test.describe('no Windows', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36' });
  test('com blocos grandes, ensina a diminuir o atraso; cabe em tela larga e estreita', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(AudioContext.prototype, 'baseLatency', { get: () => 0.01 }));
    await ready(page); await page.getByRole('button', { name: 'Ajustes' }).click(); await page.getByRole('button', { name: 'Cabo no teclado' }).click(); await page.getByText('Como diminuir o atraso no Windows').click(); await expect(page.getByText('Dispositivo de High Definition Audio')).toBeVisible();
    for (const [width, height] of [[1920, 1080], [360, 640]]) { await page.setViewportSize({ width, height }); await page.waitForTimeout(200); expect(await page.evaluate(() => { const m = document.querySelector('.main')!; return m.scrollWidth - m.clientWidth; })).toBeLessThanOrEqual(1); await page.screenshot({ path: `work/s-${width}.png`, fullPage: true }); }
  });
});
