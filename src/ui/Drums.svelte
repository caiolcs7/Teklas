<script lang="ts">
  /** Bateria na tela: 12 peças. Tocar mais embaixo na peça soa mais forte. */
  import { INSTRUMENTS } from '../core/instruments';
  let { kit, flash, onhit }: { kit: string; flash: { pad: number; v: number; n: number }; onhit: (pad: number, vel: number) => void } = $props();
  const KEYS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'], NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  /** desenho da peça vista de cima: pele, prato ou palmas */
  const kind = (n: string) => (/clap/i.test(n) ? 'palma' : /hat|ride|crash|swell|cymbal/i.test(n) ? 'prato' : /snare/i.test(n) ? 'caixa' : /stick|rim/i.test(n) ? 'aro' : /kick/i.test(n) ? 'bumbo' : 'tom');
  const names = $derived((INSTRUMENTS[kit]?.kit?.pads ?? []).map((n) => [n, kind(n)] as const));
  const els: HTMLElement[] = $state([]);
  // a batida acende na força do toque e apaga sozinha
  $effect(() => { if (flash.n) els[flash.pad]?.animate([{ opacity: 0.25 + flash.v * 0.6, transform: 'scale(.5)' }, { opacity: 0, transform: `scale(${1.6 + flash.v})` }], { duration: 340, easing: 'cubic-bezier(.2,.6,.4,1)' }); });
  function down(e: PointerEvent, i: number) { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onhit(i, Math.round(62 + 65 * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))); }
</script>

<div class="kit" role="group" aria-label="Peças da bateria">
  {#each names as [n, k], i (i)}
    <button type="button" class="tecla" onpointerdown={(e) => down(e, i)} onkeydown={(e) => { if (e.key === 'Enter' && !e.repeat) onhit(i, 105); }}><u bind:this={els[i]}></u><svg viewBox="0 0 100 100" aria-hidden="true">{#if k === 'palma'}<path d="M22 50v0M36 34v32M50 18v64M64 34v32M78 50v0" />{:else}<circle cx="50" cy="50" r="46" />{#if k === 'prato'}<circle cx="50" cy="50" r="35" /><circle cx="50" cy="50" r="24" /><circle cx="50" cy="50" r="12" class="f" />{:else}<circle cx="50" cy="50" r="38" />{#if k === 'caixa'}<path d="M16 42h68M13 50h74M16 58h68" />{:else if k === 'aro'}<path d="M8 78L88 26" class="g" />{:else if k === 'bumbo'}<circle cx="50" cy="50" r="11" class="f" />{/if}{/if}{/if}</svg><b>{n}</b><small>{NOTE[i]}<span>{KEYS[i]}</span></small></button>
  {/each}
</div>

<style>
  .kit { display: grid; grid-template-columns: repeat(var(--kc, 4), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: clamp(8px, 1.1vw, 14px); height: 100%; }
  button { --key: var(--well); --pan: var(--well); position: relative; overflow: hidden; border-radius: 16px; padding: 18px 20px; display: flex; flex-direction: column; justify-content: space-between; align-items: flex-start; text-align: left; touch-action: none; transition-duration: .07s; }
  /* a borracha do pad: um segundo contorno por dentro */
  button::before { content: ''; position: absolute; inset: 7px; border-radius: 10px; background: var(--paper); box-shadow: 0 0 0 1px var(--edge), 0 1px 3px var(--shade); } button:active:not(:disabled) { --face: var(--rose); }
  /* a batida abre um disco a partir do desenho, na força do toque */
  u { position: absolute; right: 9%; bottom: 11%; height: 52%; aspect-ratio: 1; border-radius: 50%; background: var(--red); opacity: 0; } b, small { position: relative; } b { font: 650 19px/1.15 var(--fd); } small { font-size: 14px; font-weight: 600; color: var(--mut); display: flex; gap: 10px; } span { font-weight: 500; }
  svg { position: absolute; right: 9%; bottom: 11%; height: 52%; max-width: 50%; } circle, path { fill: none; stroke: var(--traco); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linecap: round; } .f { fill: var(--traco); stroke: none; } .g { stroke: var(--mut); stroke-width: 4; }
  @media (pointer: coarse) { span { display: none; } }
  @media (max-width: 860px) { button { padding: 14px; border-radius: 13px; } button::before { inset: 5px; border-radius: 8px; } b { font-size: 14.5px; white-space: nowrap; } svg { height: 46%; } u { height: 46%; } }
  @media (max-height: 520px) { .kit { gap: 7px; } button { padding: 9px 13px; border-radius: 12px; } button::before { inset: 4px; border-radius: 8px; } b { font-size: 14.5px; white-space: nowrap; } small { font-size: 13px; } svg { height: 46%; } u { height: 46%; } }
</style>
