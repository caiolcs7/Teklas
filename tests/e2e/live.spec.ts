import { test, expect, type Page } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

const ready = async (page: Page) => {
  await fakeMidi(page); await page.goto('/');
  await expect(page.getByTestId('midi-status')).toBeVisible();
  if (await page.getByTestId('tap').isVisible()) await page.getByTestId('tap').click();
  await expect(page.getByTestId('progress')).toBeHidden({ timeout: 45_000 });
};
const spy = (page: Page) => page.addInitScript(() => { const W = window.AudioWorkletNode; window.AudioWorkletNode = class extends W { constructor(c: BaseAudioContext, n: string, o?: AudioWorkletNodeOptions) { super(c, n, o); const a = c.createAnalyser(); a.fftSize = 8192; this.connect(a); (window as unknown as { __a: AnalyserNode }).__a = a; } } as typeof AudioWorkletNode; });
const level = (page: Page) => page.evaluate(() => { const b = new Float32Array(8192); (window as unknown as { __a: AnalyserNode }).__a.getFloatTimeDomainData(b); return Math.max(...b.map(Math.abs)); });
const name = (page: Page) => page.getByTestId('preset-name');

test('repertório: montar, seguir pelas setas, reordenar e voltar igual ao reabrir', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Repertório', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar presets' }).click();
  for (const n of ['Suitcase Rhodes', 'Worship Piano', 'Warm Analog Pad']) await page.locator('.pre').filter({ hasText: n }).first().click();
  await expect(name(page)).toHaveText('Grand Live'); // montar não troca o som
  await page.getByRole('button', { name: 'Pronto' }).click();
  await page.locator('.row .play').first().click();
  await expect(name(page)).toHaveText('Suitcase Rhodes', { timeout: 15_000 });
  await expect(page.getByTestId('next-up')).toHaveText('1 de 3, a seguir Worship Piano');
  await page.getByRole('button', { name: 'Próximo preset' }).click();
  await expect(name(page)).toHaveText('Worship Piano', { timeout: 15_000 });
  await page.keyboard.press('ArrowRight');
  await expect(name(page)).toHaveText('Warm Analog Pad', { timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Próximo preset' })).toBeDisabled();
  await page.getByRole('button', { name: 'Subir Warm Analog Pad' }).click();
  await expect(page.getByTestId('next-up')).toHaveText('2 de 3, a seguir Worship Piano');
  await page.waitForTimeout(500); await page.reload();
  await expect(page.getByTestId('next-up')).toHaveText('2 de 3, a seguir Worship Piano');
});

test('favorito aparece no filtro', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Favorito', exact: true }).click();
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click();
  await expect(page.locator('.pre')).toHaveCount(1); await expect(page.locator('.pre')).toContainText('Grand Live');
});

test('Freeze segura o som depois de soltar as teclas e o pânico encerra', async ({ page }) => {
  await spy(page); await ready(page);
  await page.getByRole('button', { name: /^Warm Analog Pad/ }).click(); await expect(name(page)).toHaveText('Warm Analog Pad');
  for (const k of [48, 55, 64]) await send(page, 0x90, k, 100);
  await page.waitForTimeout(1500); await page.keyboard.press('f');
  await expect(page.getByRole('button', { name: 'Freeze' })).toHaveAttribute('aria-pressed', 'true');
  for (const k of [48, 55, 64]) await send(page, 0x80, k, 0);
  await page.waitForTimeout(6000); expect(await level(page)).toBeGreaterThan(0.02);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Freeze' })).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => level(page), { timeout: 5000 }).toBeLessThan(0.005);
});

test('console: arrastar Volume abaixa o som, a mudança fica gravada e o original volta com um toque', async ({ page }) => {
  await ready(page);
  const v = page.getByRole('region', { name: 'Ao vivo' }).getByRole('slider', { name: 'Volume' }), was = Number(await v.getAttribute('aria-valuenow')), b = (await v.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 60, { steps: 5 }); await page.mouse.up();
  const now = Number(await v.getAttribute('aria-valuenow')); expect(now).toBeLessThan(was - 0.1);
  await page.waitForTimeout(600); await page.reload();
  await expect(v).toHaveAttribute('aria-valuenow', `${now}`);
  await page.getByRole('button', { name: 'Voltar ao original' }).click();
  await expect(v).toHaveAttribute('aria-valuenow', `${was}`);
  await expect(page.getByRole('button', { name: 'Voltar ao original' })).toBeHidden();
});

test('Delay do console funciona mesmo num preset sem delay', async ({ page }) => {
  await ready(page);
  const d = page.getByRole('region', { name: 'Ao vivo' }).getByRole('slider', { name: 'Delay' });
  await expect(d).toHaveAttribute('aria-valuenow', '0'); await d.focus(); for (let i = 0; i < 4; i++) await page.keyboard.press('PageUp');
  await page.locator('.tabs').getByRole('button', { name: 'Efeitos' }).click();
  await expect(page.getByRole('region', { name: 'Delay' }).getByRole('slider', { name: 'Send' })).toHaveAttribute('aria-valuetext', '35%');
});

test('acorde na tela, com a transposição somada', async ({ page }) => {
  await ready(page);
  for (const k of [47, 50, 55]) await send(page, 0x90, k, 90);
  await expect(page.getByTestId('chord')).toHaveText('G/B');
  for (const k of [47, 50, 55]) await send(page, 0x80, k, 0);
  await page.getByRole('button', { name: 'Transpose mais' }).first().click(); await page.getByRole('button', { name: 'Transpose mais' }).first().click();
  for (const k of [48, 52, 55]) await send(page, 0x90, k, 90);
  await expect(page.getByTestId('chord')).toHaveText('D');
});

test('teclado da tela toca com o mouse', async ({ page }) => {
  await spy(page); await ready(page);
  const b = (await page.getByTestId('keyboard').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.85); await page.mouse.down();
  await expect.poll(() => level(page), { timeout: 5000 }).toBeGreaterThan(0.02);
  await page.mouse.up();
});

test('gravar gera um arquivo de áudio com som', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Gravar' }).click(); for (const k of [60, 64, 67]) await send(page, 0x90, k, 100);
  await page.waitForTimeout(2200); const d = page.waitForEvent('download'); await page.getByRole('button', { name: 'Parar a gravação' }).click();
  const f = await d; expect(f.suggestedFilename()).toMatch(/^Teklas .* Grand Live\.(m4a|webm)$/);
  let size = 0; for await (const c of await f.createReadStream()) size += c.length; expect(size).toBeGreaterThan(20_000);
});

test('backup: exportar, apagar tudo e importar traz os presets e o repertório de volta', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Salvar como novo' }).click(); await page.getByLabel('Nome do novo preset').fill('Minha oração'); await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('button', { name: 'Favorito', exact: true }).click(); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Ajustes' }).click(); const d = page.waitForEvent('download'); await page.getByRole('button', { name: 'Exportar backup' }).click(); const path = await (await d).path();
  await page.evaluate(async () => { localStorage.clear(); for (const x of await indexedDB.databases()) await new Promise((r) => { const q = indexedDB.deleteDatabase(x.name!); q.onsuccess = q.onerror = q.onblocked = r; }); });
  await page.reload(); await expect(page.getByRole('button', { name: /^Grand Live/ })).toBeVisible(); await expect(page.getByRole('button', { name: /^Minha oração/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajustes' }).click(); await page.locator('input[type=file]').setInputFiles(path);
  await page.getByRole('button', { name: 'Favoritos', exact: true }).click(); await expect(page.locator('.pre')).toContainText('Minha oração');
});

test('trocar um controle do painel: fica só naquele preset e volta ao recarregar', async ({ page }) => {
  await ready(page);
  const live = page.getByRole('region', { name: 'Ao vivo' });
  await live.getByRole('button', { name: 'Trocar controles' }).click();
  await page.getByRole('button', { name: /^2º controle/ }).click(); await page.getByRole('button', { name: /^Tremolo/ }).click(); await page.getByRole('button', { name: 'Pronto' }).click();
  const t = live.getByRole('slider', { name: 'Tremolo' }); await expect(t).toHaveAttribute('aria-valuenow', '0'); await expect(live.getByRole('slider', { name: 'Reverb' })).toHaveCount(0);
  await t.focus(); for (let i = 0; i < 5; i++) await page.keyboard.press('PageUp');
  await page.locator('.tabs').getByRole('button', { name: 'Efeitos' }).click(); await expect(page.getByRole('button', { name: 'Tremolo: desligar' })).toBeVisible();
  await page.waitForTimeout(600); await page.reload(); await expect(live.getByRole('slider', { name: 'Tremolo' })).toHaveAttribute('aria-valuetext', '50');
  await page.getByRole('button', { name: 'Próximo preset' }).click(); await expect(live.getByRole('slider', { name: 'Reverb' })).toBeVisible({ timeout: 15_000 });
});

test('Delay e Reverb ligam e desligam na aba Effects', async ({ page }) => {
  await ready(page); await page.locator('.tabs').getByRole('button', { name: 'Efeitos' }).click();
  await page.getByRole('button', { name: 'Reverb: desligar' }).click(); await expect(page.getByRole('region', { name: 'Ao vivo' }).getByRole('slider', { name: 'Reverb' })).toHaveAttribute('aria-valuenow', '0');
  await page.getByRole('button', { name: 'Ligar o Reverb' }).click(); await expect(page.getByRole('button', { name: 'Reverb: desligar' })).toBeVisible();
  await page.getByRole('button', { name: 'Delay: ligar' }).click(); await page.getByRole('button', { name: 'Desligar o Delay' }).click(); await expect(page.getByRole('button', { name: 'Delay: ligar' })).toBeVisible();
});

for (const [w, h] of [[1366, 768], [844, 390], [390, 844], [360, 640]]) test(`Pads e Drums em ${w}x${h}: sem teclado na tela e tudo ao alcance do dedo`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await ready(page);
  for (const t of ['Pads', 'Bateria']) {
    await page.locator('.tabs').getByRole('button', { name: t, exact: true }).click(); await expect(page.getByTestId('keyboard')).toHaveCount(0); await expect(page.getByRole('region', { name: 'Ao vivo' })).toHaveCount(0);
    const all = page.getByRole('button', { name: /^Pad em/ }).or(page.locator('.kit button')); await expect(all).toHaveCount(12);
    for (const b of await all.all()) { const r = (await b.boundingBox())!; expect(r.height).toBeGreaterThan(30); expect(r.width).toBeGreaterThan(44); expect(r.y + r.height).toBeLessThanOrEqual(h); expect(r.x + r.width).toBeLessThanOrEqual(w); }
  }
  await page.locator('.tabs').getByRole('button', { name: 'Sons' }).click(); const kb = page.getByTestId('keyboard'); if (h > w && h <= 700) await expect(kb).toBeHidden(); /* celular pequeno: o espaço fica para a lista de sons */ else await expect(kb).toBeVisible();
});

/** arrasta com o mouse do centro (ou da alça) de um elemento até o centro de outro */
async function dragTo(page: Page, from: ReturnType<Page['locator']>, to: ReturnType<Page['locator']>) {
  const a = (await from.boundingBox())!, b = (await to.boundingBox())!; await page.mouse.move(a.x + 16, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(a.x + 30, a.y + a.height / 2 + 4, { steps: 3 }); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
}

test('arrastar um controle até o fader, e um fader sobre o outro', async ({ page }) => {
  await ready(page); const live = page.getByRole('region', { name: 'Ao vivo' }); await live.getByRole('button', { name: 'Trocar controles' }).click();
  await dragTo(page, page.getByRole('button', { name: /^Tremolo/ }), live.getByRole('button', { name: /^3º controle/ })); await expect(live.getByRole('button', { name: '3º controle: Tremolo' })).toBeVisible();
  await dragTo(page, live.getByRole('button', { name: /^4º controle/ }), live.getByRole('button', { name: /^1º controle/ })); await expect(live.getByRole('button', { name: '1º controle: Volume' })).toBeVisible(); await expect(live.getByRole('button', { name: '4º controle: Tone' })).toBeVisible();
  await expect(page.locator('.ghost')).toHaveCount(0); await page.getByRole('button', { name: 'Pronto' }).click(); expect(await live.getByRole('slider').evaluateAll((x) => x.map((e) => e.getAttribute('aria-label')))).toEqual(['Volume', 'Reverb', 'Tremolo', 'Tone']);
});

test('arrastar um efeito muda a ordem do sinal, não liga nem desliga, e fica gravado', async ({ page }) => {
  await ready(page); const fx = () => page.locator('.tabs').getByRole('button', { name: 'Efeitos' }).click(), names = () => page.locator('.chain button').evaluateAll((x) => x.map((e) => e.textContent!.trim())); await fx();
  await dragTo(page, page.getByRole('button', { name: 'Tremolo: ligar' }), page.getByRole('button', { name: 'Auto-Wah: ligar' }));
  await expect.poll(async () => (await names()).slice(0, 3)).toEqual(['Compressor', 'Tremolo', 'Auto-Wah']); await expect(page.getByRole('button', { name: 'Tremolo: ligar' })).toBeVisible();
  await page.waitForTimeout(600); await page.reload(); await fx(); expect((await names()).slice(0, 3)).toEqual(['Compressor', 'Tremolo', 'Auto-Wah']);
  await page.getByRole('button', { name: 'Voltar à ordem original' }).click(); await expect.poll(async () => (await names()).slice(0, 3)).toEqual(['Compressor', 'Auto-Wah', 'Drive']);
});

test('Layers: somar, dividir, arrastar a divisa e juntar de novo', async ({ page }) => {
  await ready(page); await page.locator('.tabs').getByRole('button', { name: 'Misturar' }).click();
  await page.getByRole('group', { name: 'Somar um som' }).getByRole('button', { name: 'String Section' }).click(); await expect(page.getByTestId('layer')).toHaveCount(2, { timeout: 15_000 });
  await page.getByRole('button', { name: /^Divididos/ }).click(); const cut = page.getByRole('slider', { name: 'Divisa do teclado' }); await expect(cut).toHaveAttribute('aria-valuetext', 'C4');
  const b = (await cut.boundingBox())!; await page.mouse.move(b.x + b.width / 2, b.y + b.height - 10); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 - 120, b.y + b.height - 10, { steps: 6 }); await page.mouse.up();
  const n = Number(await cut.getAttribute('aria-valuenow')); expect(n).toBeLessThan(58); expect(n).toBeGreaterThan(44); await expect(page.getByTestId('layer').first()).toContainText(`${await cut.getAttribute('aria-valuetext')} a C7`);
  await page.getByRole('button', { name: /^Juntos/ }).click(); await expect(cut).toHaveCount(0); await expect(page.getByTestId('layer')).toHaveCount(2);
  await page.getByRole('button', { name: /^Divididos/ }).click(); await page.getByRole('button', { name: /^Remover/ }).last().click(); await expect(page.getByTestId('layer')).toContainText('Teclado inteiro');
});

test('Pads e Drums cada um na sua aba; o pad para de qualquer tela', async ({ page }) => {
  await ready(page); const tab = (n: string) => page.locator('.tabs').getByRole('button', { name: n, exact: true }).click();
  await expect(page.getByRole('button', { name: /^Pad em/ })).toHaveCount(0); await tab('Pads'); await expect(page.locator('.kit')).toHaveCount(0); await page.getByRole('button', { name: 'Pad em E', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pad em E', exact: true })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 }); await tab('Bateria'); await expect(page.getByRole('button', { name: /^Pad em/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Parar o pad em E' }).click(); await tab('Pads'); await expect(page.getByRole('button', { name: 'Pad em E', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('celular em pé: arrastar o efeito com o dedo pela alça', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), page = await c.newPage(); await ready(page); await page.locator('.tabs').getByRole('button', { name: 'Efeitos' }).tap();
  const s = await c.newCDPSession(page), a = (await page.getByRole('button', { name: 'Drive: ligar' }).locator('.grip').boundingBox())!, b = (await page.getByRole('button', { name: 'Compressor: ligar' }).boundingBox())!, pt = (x: number, y: number) => [{ x, y }], x0 = a.x + a.width / 2, y0 = a.y + a.height / 2, x1 = b.x + b.width / 2, y1 = b.y + b.height / 2;
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) }); for (let i = 1; i <= 8; i++) await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8) }); await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.locator('.chain button').first().textContent()).toContain('Drive'); await expect(page.getByRole('button', { name: 'Drive: ligar' })).toBeVisible(); await c.close();
});

test('repertório comprido: arrastar a música até a borda rola a lista', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await c.newPage(); await ready(page);
  await page.evaluate(() => { const b = [...document.querySelectorAll('.fams button')].find((x) => x.textContent!.includes('Repertório')) as HTMLElement; b.click(); });
  await page.getByRole('button', { name: 'Adicionar presets' }).click(); for (const n of ['Grand Live', 'Worship Piano', 'Ambient Piano', 'Pop Piano', 'Concert C5', 'Felt Upright', 'Concert B', 'Dirty Wurli']) await page.locator('.pre').filter({ hasText: n }).first().click();
  await page.getByRole('button', { name: 'Pronto' }).click(); const rows = page.locator('[data-drop^="set:"]'); await expect(rows).toHaveCount(8); await page.locator('.main').evaluate((m) => (m.scrollTop = 0));
  const g = (await rows.first().locator('[data-grip]').boundingBox())!, m = (await page.locator('.main').boundingBox())!; await page.mouse.move(g.x + 8, g.y + 8); await page.mouse.down(); await page.mouse.move(g.x + 20, g.y + 30, { steps: 3 }); await page.mouse.move(g.x + 60, m.y + m.height - 12, { steps: 5 }); await page.waitForTimeout(1500); await page.mouse.up();
  await expect(rows.first()).not.toContainText('Grand Live'); await expect(rows.last()).toContainText('Grand Live'); await c.close();
});
