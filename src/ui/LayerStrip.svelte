<script lang="ts">
  /** Um som do preset: nome, volume e chave à vista; o resto fica em "Ajustes finos". */
  import { INSTRUMENTS } from '../core/instruments';
  import type { Layer } from '../core/types';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';
  import Stepper from './Stepper.svelte';

  let { layer, color, index, note, sides, hit, easy = false, onchange, onlive, onremove, onpick }:
    { layer: Layer; color: string; index: number; /** onde toca, ou o que está carregando */ note: string; /** lados do teclado, quando dividido */ sides: [string, string][]; hit: { n: number; v: number }; /** modo fácil: sem ajustes finos */ easy?: boolean;
      onchange: (l: Layer) => void; onlive: (vol: number, pan: number) => void; onremove?: () => void; onpick: () => void } = $props();
  const set = <K extends keyof Layer>(k: K, v: Layer[K]) => onchange({ ...layer, [k]: v });
  const name = $derived(INSTRUMENTS[layer.instrument]?.name), panText = (v: number) => (Math.abs(v) < 0.01 ? 'Centro' : v < 0 ? `E ${Math.round(-v * 100)}` : `D ${Math.round(v * 100)}`);
  let more = $state(false), flash: HTMLElement;
  // a nota acende o quadro do som, na força do toque
  $effect(() => { if (hit.n) flash?.animate([{ opacity: 0.2 + hit.v * 0.8 }, { opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
</script>

<section class={['ly', { off: !layer.enabled, first: index === 0 }]} style="--c:{color};--ct:{index % 4 < 2 ? 'var(--paper)' : 'var(--ink)'}" data-testid="layer" aria-label="Som {index + 1}">
  <header>
    <button type="button" class="tecla nm" onclick={onpick} aria-label="Trocar o som da camada {index + 1}"><i class="g"><u bind:this={flash}></u><Glyph group={INSTRUMENTS[layer.instrument]?.group ?? 'Pianos'} /></i><span><strong>{name}</strong><small>{note}</small></span><em>Trocar</em></button>
    <button type="button" class="chave" aria-pressed={layer.enabled} aria-label="Ligar camada {index + 1}" onclick={() => set('enabled', !layer.enabled)}><i></i></button>
  </header>
  <div class="vol"><Slab row pic="volume" name={false} label="Volume da camada {index + 1}" value={layer.volume} def={0.8} oninput={(v) => onlive(v, layer.pan)} onchange={(v) => set('volume', v)} /></div>
  {#if sides.length}<Seg label="Onde toca o som {index + 1}" options={sides} value={layer.zoneId === null ? '' : `${layer.zoneId}`} onchange={(v) => set('zoneId', v === '' ? null : +v)} />{/if}
  {#if !easy || onremove}<footer>{#if !easy}<button type="button" aria-expanded={more} onclick={() => (more = !more)}><Icon name={more ? 'up' : 'down'} />Ajustes finos</button>{/if}{#if onremove}<button type="button" onclick={onremove} aria-label="Remover {name}"><Icon name="x" />Remover</button>{/if}</footer>{/if}
  {#if more && !easy}<div class="ctl">
    <Stepper label="Oitava" value={layer.octave} min={-3} max={3} onchange={(v) => set('octave', v)} />
    <Stepper label="Semitons" value={layer.transpose} min={-12} max={12} onchange={(v) => set('transpose', v)} />
    <Slab row label="Lado da caixa" min={-1} max={1} def={0} fmt={panText} value={layer.pan} oninput={(v) => onlive(layer.volume, v)} onchange={(v) => set('pan', v)} />
    <div class="vel"><span>Toca com força de</span><input type="number" min="1" max="127" value={layer.velMin} aria-label="Velocity mínima" onchange={(e) => set('velMin', +e.currentTarget.value)} /><span>a</span><input type="number" min="1" max="127" value={layer.velMax} aria-label="Velocity máxima" onchange={(e) => set('velMax', +e.currentTarget.value)} /></div>
  </div>{/if}
</section>

<style>
  .ly { padding: 14px; display: grid; gap: 12px; align-content: start; border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); animation: enter .24s var(--ease); } @keyframes enter { from { transform: scale(.97); opacity: 0; } }
  .off .vol, .off .nm, .off .ctl { opacity: .5; } header { display: flex; align-items: center; gap: 6px; }
  .nm { flex: 1; display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; align-items: center; gap: 12px; text-align: left; min-height: 60px; padding: 7px 12px 7px 8px; }
  .g { width: 44px; height: 44px; padding: 10px; border-radius: var(--rs); position: relative; overflow: hidden; background: var(--c); color: var(--ct); } .g u { position: absolute; inset: 0; background: var(--paper); mix-blend-mode: soft-light; opacity: 0; } .g :global(svg) { position: relative; }
  .nm span { display: grid; } strong { font: 650 17.5px/1.15 var(--fd); overflow-wrap: anywhere; } small { color: var(--mut); font-size: 14.5px; font-weight: 500; } .nm em { font: 600 14.5px var(--f); color: var(--red-2); }
  .vol { height: 42px; }
  footer { display: flex; justify-content: space-between; } footer button { display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 8px; margin: 0 -8px; color: var(--mut); font-weight: 650; font-size: 15px; border-radius: var(--rk); } footer button:active { background: var(--well); } footer :global(svg) { width: 17px; height: 17px; }
  .ctl { display: grid; gap: 12px; padding-bottom: 8px; } .vel { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 15.5px; font-weight: 600; } .vel span:first-child { flex: 1; } .vel input { width: 58px; height: 44px; border: 0; border-radius: var(--rs); background: var(--key); box-shadow: inset 0 0 0 1px var(--edge); text-align: center; font-weight: 650; appearance: textfield; user-select: text; -webkit-user-select: text; } .vel input::-webkit-inner-spin-button { appearance: none; }
</style>
