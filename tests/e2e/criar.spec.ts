import { expect, test, type Page } from '@playwright/test';
import { fakeMidi, send } from './browser-midi';

const ready = async (page: Page) => { await fakeMidi(page); await page.goto('/'); await expect(page.getByTestId('midi-status')).toBeVisible(); await page.mouse.click(4, 4); await expect(page.getByTestId('tap')).toBeHidden(); /* qualquer toque liga o som */ await expect(page.getByTestId('progress')).toBeHidden({ timeout: 60_000 }); };
const step = (page: Page, s: string) => page.getByRole('navigation', { name: 'Passos' }).getByRole('button', { name: `Passo ${s}` });
const sound = (page: Page, s: string) => page.getByRole('region', { name: 'Escolher os timbres' }).getByRole('button', { name: s, exact: true });
const slots = (page: Page) => page.getByRole('group', { name: 'Sons deste preset' });
/** presets gravados no aparelho */
const saved = (page: Page, name: string) => page.evaluate(async (n) => { const dbs = await indexedDB.databases(); for (const d of dbs) { const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(d.name!); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); for (const s of db.objectStoreNames) { const all = await new Promise<unknown[]>((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); }); const hit = all.find((x) => (x as { name?: string })?.name === n); if (hit) { db.close(); return hit as Record<string, never>; } } db.close(); } return null; }, name);
const start = async (page: Page) => { await page.getByRole('button', { name: /^Criar preset/ }).click(); await page.getByRole('button', { name: /^Do zero/ }).click(); };

test('do zero ao preset salvo: timbres, EQ, efeito, reverb, nome; e continua depois de reabrir', async ({ page }) => {
  await ready(page); await start(page);
  await expect(step(page, 'EQ')).toBeDisabled(); // sem som escolhido não há o que ajustar
  await sound(page, 'Synth Brass').click(); await sound(page, 'Analog Strings').click(); await expect(slots(page).getByRole('button')).toHaveCount(2);
  await step(page, 'EQ').click(); await page.getByRole('button', { name: 'Com banda' }).click();
  const dot = page.getByRole('slider', { name: 'Agudo de Synth Brass', exact: true }), b = (await dot.boundingBox())!; await page.mouse.move(b.x + 24, b.y + 24); await page.mouse.down(); await page.mouse.move(b.x + 44, b.y - 6, { steps: 4 }); await page.mouse.up();
  await step(page, 'Efeitos').click(); await page.getByRole('button', { name: 'Chorus: ligar' }).click();
  await step(page, 'Reverb').click(); await page.getByRole('button', { name: /^Cathedral/ }).click(); await page.getByRole('group', { name: 'Tempo do delay' }).getByRole('button', { name: '1/8.', exact: true }).click();
  await step(page, 'Salvar').click(); await page.getByLabel('Nome do preset').fill('Santa Ceia'); await page.getByRole('switch', { name: 'Guardar nos favoritos' }).check(); await page.getByRole('button', { name: 'Salvar preset' }).click();
  await expect(page.getByTestId('preset-name')).toHaveText('Santa Ceia');
  const p = (await saved(page, 'Santa Ceia')) as unknown as import('../../src/core/types').Preset; const [a, c] = p.layers;
  expect([a.instrument, c.instrument]).toEqual(['metais', 'cordas-analogicas']); expect(a.fx.eq).toMatchObject({ low: -3, cut: 120, midF: 2000 }); expect(a.fx.eq.high).toBeGreaterThan(3); expect(a.fx.eq.highF).toBeGreaterThan(5000); expect(c.fx.eq).toEqual({ low: 0, mid: 0, high: 0 });
  expect(a.fx.chorus.on).toBe(true); expect(p.reverb.type).toBe('cathedral'); expect(p.delay.time).toBe('1/8.'); expect(a.fx.delay).toBeGreaterThan(0);
  await page.reload(); await expect(page.getByTestId('preset-name')).toHaveText('Santa Ceia'); await page.getByRole('button', { name: 'Favoritos', exact: true }).click(); await expect(page.getByRole('button', { name: /^Santa Ceia/ })).toBeVisible(); await expect(page.getByRole('button', { name: /^Criar preset/ })).toHaveCount(0); // só em Todos e Meus
});

test('o rascunho já toca, sair não muda o preset nem perde o trabalho', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: /^Synth Brass/ }).click(); await start(page); await sound(page, 'Synth Bass').click(); await expect(slots(page).getByRole('button')).toHaveCount(1);
  await send(page, 0x90, 48, 110); await expect.poll(() => page.locator('.hero .vu canvas').evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some((x) => x > 0)), { timeout: 5000 }).toBe(true); await send(page, 0x80, 48, 0);
  await page.keyboard.press('ArrowRight'); await expect(slots(page)).toBeVisible(); // as setas não trocam de preset no meio da criação
  await page.getByRole('button', { name: 'Sair do criador' }).click(); await expect(page.getByTestId('preset-name')).toHaveText('Synth Brass'); expect(await saved(page, '')).toBeNull(); expect(((await saved(page, 'Synth Brass')) as unknown as { layers: { instrument: string }[] }).layers.map((l) => l.instrument)).toEqual(['metais']);
  await page.reload(); await page.getByRole('button', { name: /^Criar preset/ }).click(); await page.getByRole('button', { name: /^Continuar o que comecei/ }).click(); await expect(slots(page)).toContainText('Synth Bass');
});

test('desfazer, comparar segurando e o limite de quatro sons', async ({ page }) => {
  await ready(page); await start(page); const undo = page.getByRole('button', { name: 'Desfazer' }); await expect(undo).toBeDisabled();
  for (const s of ['Synth Brass', 'Analog Strings', 'Synth Bass', 'Supersaw']) await sound(page, s).click(); await expect(slots(page).getByRole('button')).toHaveCount(4); await expect(sound(page, 'PWM Pad')).toBeDisabled();
  await undo.click(); await expect(slots(page).getByRole('button')).toHaveCount(3); await expect(sound(page, 'PWM Pad')).toBeEnabled();
  await step(page, 'EQ').click(); await page.getByRole('button', { name: 'Telefone' }).click(); const hold = page.getByRole('button', { name: /^Segure/ }), b = (await hold.boundingBox())!; await page.mouse.move(b.x + 20, b.y + 20); await page.mouse.down(); await expect(hold).toHaveClass(/\bon\b/); await page.mouse.up(); await expect(hold).not.toHaveClass(/\bon\b/); await expect(page.getByRole('button', { name: 'Telefone' })).toHaveAttribute('aria-pressed', 'true');
  await undo.click(); await expect(page.getByRole('button', { name: 'Neutro' })).toHaveAttribute('aria-pressed', 'true');
});

test('editar um preset seu muda ele mesmo; partir de um pronto não mexe no original', async ({ page }) => {
  await ready(page); await page.getByRole('button', { name: /^Synth Brass/ }).click(); await page.getByRole('button', { name: /^Criar preset/ }).click(); await page.getByRole('button', { name: /^A partir de Synth Brass/ }).click();
  await sound(page, 'Supersaw').click(); await step(page, 'Salvar').click(); await page.getByLabel('Nome do preset').fill('Abertura'); await page.getByRole('button', { name: 'Salvar preset' }).click(); await expect(page.getByTestId('preset-name')).toHaveText('Abertura');
  const id = ((await saved(page, 'Abertura')) as unknown as { id: string }).id; await page.getByRole('button', { name: 'Editar Abertura' }).click(); await expect(slots(page).getByRole('button')).toHaveCount(2); await slots(page).getByRole('button', { name: 'Tirar Supersaw' }).click();
  await step(page, 'Salvar').click(); await expect(page.getByLabel('Nome do preset')).toHaveValue('Abertura'); await page.getByRole('button', { name: 'Salvar mudanças' }).click(); await expect(page.getByTestId('preset-name')).toHaveText('Abertura');
  const p = (await saved(page, 'Abertura')) as unknown as { id: string; layers: unknown[] }; expect(p.id).toBe(id); expect(p.layers).toHaveLength(1); await expect(page.getByRole('button', { name: /^Abertura/ })).toHaveCount(1);
  expect(((await saved(page, 'Synth Brass')) as unknown as { layers: unknown[] }).layers).toHaveLength(1);
  await page.getByRole('button', { name: 'Ajustes' }).click(); await page.getByRole('button', { name: 'Excluir o preset Abertura' }).click(); await page.getByRole('button', { name: 'Toque de novo para excluir Abertura' }).click();
  await expect(page.getByRole('button', { name: 'Meus', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: /^Grand Live/ })).toBeVisible(); // volta para Todos
});

test('com o primeiro timbre ainda baixando, a ordem dos toques é a ordem dos sons', async ({ page }) => {
  await page.route('**/samples/rhodes/**', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await ready(page); await start(page); await sound(page, 'Rhodes').click(); await sound(page, 'Analog Strings').click(); await sound(page, 'Synth Bass').click();
  await expect(slots(page).getByRole('button')).toHaveCount(3, { timeout: 20_000 }); await expect(slots(page).getByRole('button').first()).toHaveAccessibleName('Tirar Rhodes'); await expect(slots(page).getByRole('button').last()).toHaveAccessibleName('Tirar Synth Bass');
});

test('todos os passos cabem na tela em seis tamanhos', async ({ page }) => {
  await ready(page); await start(page); for (const s of ['Synth Brass', 'Analog Strings', 'PWM Pad']) await sound(page, s).click();
  for (const [w, h] of [[1920, 1080], [1366, 650], [1024, 768], [390, 760], [360, 640], [844, 340]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const s of ['Sons', 'Mistura', 'EQ', 'Efeitos', 'Reverb', 'Salvar']) {
      await step(page, s).click(); await page.waitForTimeout(260);
      const bad = await page.evaluate(() => { const out: string[] = [], m = document.querySelector('.main')!; if (m.scrollWidth > m.clientWidth + 1) out.push('tela mais larga'); if (m.clientHeight < 150) out.push(`área de ${m.clientHeight}`); for (const e of document.querySelectorAll('.passo button, .tabs button')) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`fora: ${e.textContent}`); if (e.scrollWidth > e.clientWidth + 1) out.push(`cortado: ${e.textContent}`); } return out; });
      expect(bad, `${w}x${h} ${s}`).toEqual([]);
    }
  }
});
