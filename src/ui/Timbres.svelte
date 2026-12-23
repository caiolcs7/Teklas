<script lang="ts">
  /** Passo 1 do criador: toque nos timbres para somar, até quatro. */
  import { isBlank } from '../core/draft';
  import { GROUPS, INSTRUMENTS } from '../core/instruments';
  import type { Preset } from '../core/types';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';

  let { preset, slice, loading, hits, ontoggle, ondrop }: { preset: Preset; slice: number; loading: string[]; hits: { n: number; v: number }[]; ontoggle: (id: string) => void; ondrop: (i: number) => void } = $props();
  const vazio = $derived(isBlank(preset)), on = $derived(vazio ? [] : preset.layers), full = $derived(on.length > 3);
  let fam = $state<(typeof GROUPS)[number] | 'all'>('all');
  const list = $derived(Object.entries(INSTRUMENTS).filter(([, x]) => fam === 'all' || x.group === fam));
  let box: HTMLElement;
  // a nota acende os sons que ela toca
  $effect(() => { hits.forEach((x, i) => { if (x.n) box?.querySelector(`[data-l="${i}"] u`)?.animate([{ opacity: x.v * 0.5 }, { opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.2,.8,.2,1)' }); }); });
</script>

<section class="tb" aria-label="Escolher os timbres">
  <div class="sl" bind:this={box} role="group" aria-label="Sons deste preset">
    {#each [0, 1, 2, 3] as i (i)}{const l = $derived(on[i])}
      {#if l}<div class="s" data-l={i}><u></u><i><Glyph group={INSTRUMENTS[l.instrument].group} play /></i><b>{INSTRUMENTS[l.instrument].name}</b><button type="button" aria-label="Tirar {INSTRUMENTS[l.instrument].name}" onclick={() => ondrop(i)}><Icon name="x" /></button></div>
      {:else}<div class={['s v', { prox: i === on.length }]}><span>{i === on.length ? (vazio ? 'Toque num timbre abaixo' : 'Some mais um, se quiser') : ''}</span></div>{/if}
    {/each}
  </div>
  <div class="fams" role="group" aria-label="Família">{#each ['all', ...GROUPS] as const as g (g)}<button type="button" class="tecla" aria-pressed={fam === g} onclick={() => (fam = g)}>{g === 'all' ? 'Todos' : g}</button>{/each}</div>
  <div class="gr">{#each list.slice(0, slice * 9) as [id, x] (id)}{const sel = $derived(on.some((l) => l.instrument === id))}
    <button type="button" class={['tecla', { wait: loading.includes(id) }]} aria-pressed={sel} disabled={full && !sel} onclick={() => ontoggle(id)}><i><Glyph group={x.group} /></i><span>{x.name}</span></button>
  {/each}</div>
</section>

<style>
  .tb { display: grid; gap: 14px; align-content: start; }
  .sl { position: sticky; top: 0; z-index: 2; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; padding-bottom: 6px; background: var(--bg); }
  .s { position: relative; overflow: hidden; display: grid; grid-template-columns: 40px minmax(0, 1fr) 44px; align-items: center; gap: 10px; min-height: 68px; padding-left: 14px; border-radius: var(--rk-l); background: var(--red); color: var(--paper); animation: in .22s var(--ease); } @keyframes in { from { transform: scale(.94); opacity: 0; } }
  .s u { position: absolute; inset: 0; background: var(--paper); opacity: 0; pointer-events: none; } .s > i { width: 40px; height: 40px; padding: 6px; } .s b { font: 650 17px/1.15 var(--fd); overflow-wrap: anywhere; } .s button { width: 44px; height: 44px; display: grid; place-items: center; border-radius: var(--rk); } .s button:active { background: var(--red-2); } .s button :global(svg) { width: 18px; height: 18px; }
  .s.v { display: grid; grid-template-columns: 1fr; padding: 0 12px; background: none; border: 1.5px dashed var(--edge); color: var(--mut); text-align: center; font-size: 15px; line-height: 1.2; animation: none; } .s.prox { border-color: var(--mut); color: var(--ink); font-weight: 600; }
  .fams { display: flex; flex-wrap: wrap; gap: 8px 7px; } .fams button { flex: none; min-height: 42px; padding: 0 15px; font-size: 15.5px; white-space: nowrap; --on: var(--wine); --ond: var(--ink); }
  .gr { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 10px; } .gr button { display: grid; grid-template-columns: 42px minmax(0, 1fr); align-items: center; gap: 12px; min-height: 60px; padding: 8px 12px 8px 9px; text-align: left; font: 650 16.5px/1.15 var(--fd); border-radius: var(--rk-l); } .gr i { width: 42px; height: 42px; padding: 9px; border-radius: var(--rk); background: var(--tile); color: var(--wine); } .gr [aria-pressed='true'] i { background: var(--paper); color: var(--red); }
  .wait { animation: wait .7s ease-in-out infinite alternate; } @keyframes wait { to { opacity: .45; } }
  @media (orientation: portrait) and (max-width: 1000px) { .sl { grid-template-columns: 1fr 1fr; gap: 7px; } .s { min-height: 54px; grid-template-columns: 30px minmax(0, 1fr) 40px; gap: 8px; padding-left: 10px; } .s > i { width: 30px; height: 30px; padding: 4px; } .s b { font-size: 15px; } .s button { width: 40px; } .v { font-size: 14px; } .v:not(.prox) { display: none; } .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .gr { grid-template-columns: 1fr 1fr; gap: 8px; } .gr button { grid-template-columns: 34px minmax(0, 1fr); gap: 9px; min-height: 54px; font-size: 15px; padding: 7px 8px; } .gr i { width: 34px; height: 34px; padding: 7px; } }
  @media (orientation: landscape) and (max-height: 520px) { .tb { gap: 9px; } .s { min-height: 48px; grid-template-columns: 26px minmax(0, 1fr) 40px; gap: 7px; padding-left: 9px; } .s > i { width: 26px; height: 26px; padding: 3px; } .s b { font-size: 14px; } .s button { width: 40px; } .v { font-size: 13px; } .fams { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .fams button { min-height: 38px; } .gr button { min-height: 48px; font-size: 15px; } .gr i { width: 32px; height: 32px; padding: 6px; } .gr button { grid-template-columns: 32px minmax(0, 1fr); } }
</style>
