<script module lang="ts">
  /** peles, madeira e palmas, pratos e efeitos: três cores, para achar sem ler */
  export const HUE = ['#e3a83b', '#edf1ec', '#f26a66', '#f3b6ae', '#e3a83b', '#e3a83b', '#e3a83b', '#a7ccd6', '#a7ccd6', '#a7ccd6', '#a7ccd6', '#8fc9ae'];
</script>

<script lang="ts">
  /** Bateria na tela: 12 peças. Tocar mais embaixo na peça soa mais forte. */
  import { INSTRUMENTS } from '../core/instruments';
  let { kit, flash, onhit }: { kit: string; flash: { pad: number; v: number; n: number }; onhit: (pad: number, vel: number) => void } = $props();
  const KEYS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'], NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const names = $derived(INSTRUMENTS[kit]?.kit?.pads ?? []);
  const els: HTMLElement[] = $state([]);
  // a batida acende na força do toque e apaga sozinha
  $effect(() => { if (flash.n) els[flash.pad]?.animate([{ opacity: 0.25 + flash.v * 0.75, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,.6,.4,1)' }); });
  function down(e: PointerEvent, i: number) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onhit(i, Math.round(62 + 65 * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))); }
</script>

<div class="kit" role="group" aria-label="Peças da bateria">
  {#each names as n, i (i)}
    <button type="button" style="--h:{HUE[i]}" onpointerdown={(e) => down(e, i)} onkeydown={(e) => { if (e.key === 'Enter' && !e.repeat) onhit(i, 105); }}><u bind:this={els[i]}></u><b>{n}</b><small>{NOTE[i]}<span>{KEYS[i]}</span></small></button>
  {/each}
</div>

<style>
  .kit { display: grid; grid-template-columns: repeat(var(--kc, 4), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 4px; height: 100%; }
  button { position: relative; overflow: hidden; border: 0; border-radius: 3px; background: var(--key); padding: 10px 12px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; text-align: left; touch-action: none; user-select: none; -webkit-user-select: none; }
  button::before { content: ''; position: absolute; inset: 0; background: var(--h); opacity: .3; } button::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 6px; background: var(--h); }
  u { position: absolute; inset: 0; background: var(--h); opacity: 0; } b, small { position: relative; } b { font: 700 19px/1.05 var(--f); font-stretch: 82%; }
  button:active b { transform: translateY(1px); } small { color: #c9d4d1; font-size: 13.5px; font-weight: 600; display: flex; gap: 10px; padding-bottom: 3px; } span { opacity: .7; }
  @media (pointer: coarse) { span { display: none; } }
  @media (max-height: 520px) { button { padding: 6px 9px; } b { font-size: 16px; } }
</style>
