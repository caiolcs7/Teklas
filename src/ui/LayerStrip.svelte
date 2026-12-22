<script lang="ts">
  import { INSTRUMENTS } from '../core/instruments';
  import type { Layer } from '../core/types';
  import Stepper from './Stepper.svelte';
  import Fader from './Fader.svelte';

  let { layer, color, index, zoneLabel, hit, onchange, onlive, onremove, onpick }:
    { layer: Layer; color: string; index: number; zoneLabel: string; hit: { n: number; v: number };
      onchange: (l: Layer) => void; onlive: (vol: number, pan: number) => void; onremove?: () => void; onpick: () => void } = $props();
  const set = <K extends keyof Layer>(k: K, v: Layer[K]) => onchange({ ...layer, [k]: v });
  let meter: HTMLDivElement;
  let anim: Animation | null = null;

  // medidor de velocity: sobe na hora e cai com a curva do som (só transform, no compositor)
  $effect(() => {
    if (!hit.n || !meter) return;
    anim?.cancel();
    anim = meter.animate([{ transform: `scaleY(${hit.v})`, opacity: 1 }, { transform: 'scaleY(0)', opacity: 0.6 }],
      { duration: 900, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
</script>

<section class={['ly', { off: !layer.enabled }]} style="--c:{color}" data-testid="layer">
  <header>
    <button type="button" class="pw" aria-pressed={layer.enabled} aria-label="Ligar camada {index + 1}"
      onclick={() => set('enabled', !layer.enabled)}>{index + 1}</button>
    <button type="button" class="nm" onclick={onpick} aria-label="Trocar o som da camada {index + 1}"><strong>{INSTRUMENTS[layer.instrument]?.name}</strong><small>{zoneLabel}</small></button>
    {#if onremove}<button type="button" class="x" aria-label="Remover camada" onclick={onremove}>×</button>{/if}
  </header>
  <div class="body">
    <div class="vol">
      <Fader value={layer.volume} label="Volume da camada {index + 1}" {color}
        oninput={(v) => onlive(v, layer.pan)} onchange={(v) => set('volume', v)} />
      <div class="meter" aria-hidden="true"><div bind:this={meter}></div></div>
    </div>
    <div class="ctl">
      <Stepper label="Oitava" value={layer.octave} min={-3} max={3} onchange={(v) => set('octave', v)} />
      <Stepper label="Transpor" value={layer.transpose} min={-12} max={12} onchange={(v) => set('transpose', v)} />
      <label class="pan">
        <span>Pan</span>
        <input type="range" min="-1" max="1" step="0.05" value={layer.pan}
          oninput={(e) => set('pan', +e.currentTarget.value)} ondblclick={() => set('pan', 0)} />
        <output>{layer.pan === 0 ? 'C' : layer.pan < 0 ? `E${Math.round(-layer.pan * 100)}` : `D${Math.round(layer.pan * 100)}`}</output>
      </label>
      <div class="vel">
        <span>Velocity</span>
        <input type="number" min="1" max="127" value={layer.velMin} aria-label="Velocity mínima"
          onchange={(e) => set('velMin', +e.currentTarget.value)} />
        <input type="number" min="1" max="127" value={layer.velMax} aria-label="Velocity máxima"
          onchange={(e) => set('velMax', +e.currentTarget.value)} />
      </div>
    </div>
  </div>
</section>

<style>
  .ly { padding: 0 18px; display: grid; gap: 14px; grid-template-rows: auto minmax(0, 1fr); border-right: 1px solid var(--line); }
  .off .body, .off .nm { opacity: .4; }
  header { display: flex; align-items: stretch; gap: 12px; }
  .pw { width: 56px; height: 56px; border: 2px solid var(--line); border-radius: 3px; font: 800 26px var(--f); background: none; color: var(--mut); }
  .pw[aria-pressed='true'] { background: var(--c); border-color: var(--c); color: #0f1b1c; }
  .nm { display: grid; flex: 1; align-content: center; text-align: left; background: none; border: 0; padding: 0; }
  .nm strong { text-decoration: underline; text-decoration-color: var(--line); text-underline-offset: 5px; }
  .nm:active strong { text-decoration-color: var(--c); }
  .nm strong { font: 700 19px/1.15 var(--f); }
  .nm small { color: var(--mut); font-size: 15px; }
  .x { width: 56px; background: none; border: 0; color: var(--mut); font-size: 26px; }
  .body { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 18px; }
  .vol { display: flex; gap: 8px; min-height: var(--fader-min, 180px); }
  /* medidor em segmentos, como num console: a grade fica por cima e só a barra se move */
  .meter { width: 12px; position: relative; overflow: hidden; background: var(--key); margin-bottom: 28px; }
  .meter::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(var(--bg) 0 2px, transparent 2px 8px); }
  .meter div { height: 100%; transform-origin: bottom; transform: scaleY(0); background: var(--c); }
  .ctl { display: grid; gap: 10px; align-content: start; }
  .pan, .vel { display: grid; align-items: center; gap: 8px; color: var(--mut); font-size: 15px; }
  .pan { grid-template-columns: 4.6em minmax(0, 1fr) 3.4ch; }
  .pan output { color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; }
  input[type='range'] { appearance: none; background: none; height: 44px; width: 100%; margin: 0; touch-action: pan-y; }
  input[type='range']::-webkit-slider-runnable-track { height: 6px; background: var(--key); }
  input[type='range']::-webkit-slider-thumb { appearance: none; width: 14px; height: 30px; margin-top: -12px; border-radius: 2px; background: var(--ink); }
  .vel { grid-template-columns: 4.6em minmax(0, 1fr) minmax(0, 1fr); }
  .vel input { height: 44px; background: var(--key); border: 0; border-radius: 3px; text-align: center; font-size: 17px; width: 100%; appearance: textfield; }
  .vel input::-webkit-inner-spin-button { appearance: none; }
</style>
