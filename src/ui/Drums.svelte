<script module lang="ts">
  /** bumbo, caixa e palmas, tons, pratos e efeitos: cinco cores, para achar sem ler */
  export const HUE = ['#f0434e', '#ff7f50', '#ff7f50', '#ff7f50', '#6f8df0', '#6f8df0', '#6f8df0', '#f2b632', '#f2b632', '#f2b632', '#f2b632', '#4fb98a'];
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
  .kit { display: grid; grid-template-columns: repeat(var(--kc, 4), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 10px; height: 100%; }
  button { position: relative; overflow: hidden; border-radius: var(--r3); background: color-mix(in srgb, var(--h) 44%, #1c0c15); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--h) 80%, transparent); padding: 14px 16px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; text-align: left; touch-action: none; transition: transform .1s var(--ease); }
  button:active { transform: scale(.97); }
  u { position: absolute; inset: 0; background: var(--h); opacity: 0; } b, small { position: relative; } b { font: 650 18px/1.1 var(--f); font-stretch: 90%; } small { color: #fff; font-size: 13px; font-weight: 600; display: flex; gap: 10px; } span { opacity: .92; font-weight: 500; }
  @media (pointer: coarse) { span { display: none; } }
  @media (max-width: 860px) { .kit { gap: 7px; } button { padding: 10px 11px; border-radius: 16px; } b { font-size: 16px; } }
  @media (max-height: 520px) { button { padding: 7px 10px; } b { font-size: 15px; } }
</style>
