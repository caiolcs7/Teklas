<script lang="ts">
  /** Um som do preset: nome, volume e chave à vista; o resto fica em "Ajustes finos". */
  import { INSTRUMENTS } from '../core/instruments';
  import type { Layer } from '../core/types';
  import Glyph from './Glyph.svelte';
  import Icon from './Icon.svelte';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';
  import Stepper from './Stepper.svelte';

  let { layer, color, index, note, sides, hit, onchange, onlive, onremove, onpick }:
    { layer: Layer; color: string; index: number; /** onde toca, ou o que está carregando */ note: string; /** lados do teclado, quando dividido */ sides: [string, string][]; hit: { n: number; v: number };
      onchange: (l: Layer) => void; onlive: (vol: number, pan: number) => void; onremove?: () => void; onpick: () => void } = $props();
  const set = <K extends keyof Layer>(k: K, v: Layer[K]) => onchange({ ...layer, [k]: v });
  const name = $derived(INSTRUMENTS[layer.instrument]?.name), panText = (v: number) => (Math.abs(v) < 0.01 ? 'Centro' : v < 0 ? `E ${Math.round(-v * 100)}` : `D ${Math.round(v * 100)}`);
  let more = $state(false), flash: HTMLElement;
  // a nota acende o quadro do som, na força do toque
  $effect(() => { if (hit.n) flash?.animate([{ opacity: 0.2 + hit.v * 0.8 }, { opacity: 0 }], { duration: 700, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
</script>

<section class={['ly', { off: !layer.enabled }]} style="--c:{color}" data-testid="layer" aria-label="Som {index + 1}">
  <header>
    <button type="button" class="nm" onclick={onpick} aria-label="Trocar o som da camada {index + 1}"><i class="g"><u bind:this={flash}></u><Glyph group={INSTRUMENTS[layer.instrument]?.group ?? 'Pianos'} /></i><span><strong>{name}</strong><small>{note}</small></span><em>Trocar</em></button>
    <button type="button" class="sw" aria-pressed={layer.enabled} aria-label="Ligar camada {index + 1}" onclick={() => set('enabled', !layer.enabled)}><i></i></button>
  </header>
  <div class="vol"><span>Volume</span><Slab row name={false} label="Volume da camada {index + 1}" {color} value={layer.volume} def={0.8} oninput={(v) => onlive(v, layer.pan)} onchange={(v) => set('volume', v)} /></div>
  {#if sides.length}<Seg label="Onde toca o som {index + 1}" options={sides} value={layer.zoneId === null ? '' : `${layer.zoneId}`} onchange={(v) => set('zoneId', v === '' ? null : +v)} />{/if}
  <footer><button type="button" aria-expanded={more} onclick={() => (more = !more)}><Icon name={more ? 'up' : 'down'} />Ajustes finos</button>{#if onremove}<button type="button" onclick={onremove} aria-label="Remover {name}"><Icon name="x" />Remover</button>{/if}</footer>
  {#if more}<div class="ctl">
    <Stepper label="Oitava" value={layer.octave} min={-3} max={3} onchange={(v) => set('octave', v)} />
    <Stepper label="Semitons" value={layer.transpose} min={-12} max={12} onchange={(v) => set('transpose', v)} />
    <Slab row label="Lado da caixa" {color} min={-1} max={1} def={0} fmt={panText} value={layer.pan} oninput={(v) => onlive(layer.volume, v)} onchange={(v) => set('pan', v)} />
    <div class="vel"><span>Toca com força de</span><input type="number" min="1" max="127" value={layer.velMin} aria-label="Velocity mínima" onchange={(e) => set('velMin', +e.currentTarget.value)} /><span>a</span><input type="number" min="1" max="127" value={layer.velMax} aria-label="Velocity máxima" onchange={(e) => set('velMax', +e.currentTarget.value)} /></div>
  </div>{/if}
</section>

<style>
  .ly { padding: 12px 14px 8px; display: grid; gap: 10px; align-content: start; border-radius: var(--r3); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); --sel: var(--c); --seltx: var(--dark); animation: enter .26s var(--ease); } @keyframes enter { from { transform: scale(.95); opacity: 0; } }
  .off .vol, .off .nm, .off .ctl { opacity: .45; } header { display: flex; align-items: center; gap: 10px; }
  .nm { flex: 1; display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: 12px; text-align: left; border-radius: var(--r2); min-height: 52px; } .nm:active { background: var(--key); }
  .g { width: 48px; height: 48px; padding: 11px; border-radius: 14px; position: relative; overflow: hidden; background: color-mix(in srgb, var(--c) 26%, transparent); color: #fff; } .g u { position: absolute; inset: 0; background: var(--c); opacity: 0; } .g :global(svg) { position: relative; }
  .nm span { display: grid; } strong { font: 700 18px/1.2 var(--f); font-stretch: 84%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } small { color: var(--mut); font-size: 14px; } em { font: 600 14px var(--f); color: var(--mut); padding: 7px 12px; border-radius: 10px; background: var(--key); }
  .sw { width: 52px; height: 48px; display: grid; place-items: center end; } .sw i { width: 48px; height: 28px; border-radius: 14px; background: #ffffff2b; position: relative; transition: background .18s; } .sw i::after { content: ''; position: absolute; width: 22px; height: 22px; border-radius: 50%; top: 3px; left: 3px; background: #fff; transition: transform .22s var(--spring); } .sw[aria-pressed='true'] i { background: var(--red); } .sw[aria-pressed='true'] i::after { transform: translateX(20px); }
  .vol { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 14px; height: 40px; font-size: 15px; color: var(--mut); }
  footer { display: flex; justify-content: space-between; } footer button { display: flex; align-items: center; gap: 7px; min-height: 40px; padding: 0 8px; margin: 0 -8px; color: var(--mut); font-weight: 600; font-size: 14px; border-radius: 10px; } footer button:active { background: var(--key); } footer :global(svg) { width: 16px; height: 16px; }
  .ctl { display: grid; gap: 10px; padding-bottom: 8px; } .vel { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--mut); font-size: 15px; } .vel span:first-child { flex: 1; } .vel input { width: 58px; height: 42px; border: 0; border-radius: 12px; background: #00000040; text-align: center; font-weight: 600; appearance: textfield; user-select: text; -webkit-user-select: text; } .vel input::-webkit-inner-spin-button { appearance: none; }
</style>
