<script lang="ts">
  import type { Layer } from '../core/types';
  import Stepper from './Stepper.svelte';

  let { layer, color, index, zoneLabel, onchange, onremove }:
    { layer: Layer; color: string; index: number; zoneLabel: string; onchange: (l: Layer) => void; onremove?: () => void } = $props();
  const set = <K extends keyof Layer>(k: K, v: Layer[K]) => onchange({ ...layer, [k]: v });
</script>

<section class={["ly", { off: !layer.enabled }]} style="--c:{color}" data-testid="layer">
  <header>
    <button type="button" class="pw" aria-pressed={layer.enabled} onclick={() => set('enabled', !layer.enabled)}>
      <span class="led"></span>{index + 1}
    </button>
    <div class="nm"><strong>Piano de cauda</strong><small>{zoneLabel}</small></div>
    {#if onremove}<button type="button" class="x" aria-label="Remover camada" onclick={onremove}>×</button>{/if}
  </header>
  <label class="fd">
    <span>Volume</span>
    <input type="range" min="0" max="1" step="0.01" value={layer.volume}
      oninput={(e) => set('volume', +e.currentTarget.value)} />
    <output>{Math.round(layer.volume * 100)}</output>
  </label>
  <Stepper label="Oitava" value={layer.octave} min={-3} max={3} onchange={(v) => set('octave', v)} />
  <Stepper label="Transpor" value={layer.transpose} min={-12} max={12} onchange={(v) => set('transpose', v)} />
  <label class="fd">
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
</section>

<style>
  .ly { background: var(--panel2); border: 1px solid var(--line); border-top: 3px solid var(--c); border-radius: 12px;
    padding: 12px; display: grid; gap: 10px; container-type: inline-size; transition: opacity .2s; }
  .off { opacity: .45; }
  header { display: flex; align-items: center; gap: 10px; }
  .pw { min-width: 56px; height: 56px; border-radius: 10px; background: var(--key); border: 1px solid var(--line);
    color: var(--ink); font: 600 20px var(--display); display: flex; align-items: center; justify-content: center; gap: 8px; }
  .led { width: 10px; height: 10px; border-radius: 50%; background: #333; }
  [aria-pressed='true'] .led { background: var(--c); box-shadow: 0 0 10px var(--c); }
  .nm { display: grid; flex: 1; } .nm strong { font: 600 17px var(--display); } .nm small { color: var(--muted); }
  .x { width: 44px; height: 44px; background: none; border: 1px solid var(--line); border-radius: 8px; color: var(--muted); font-size: 22px; }
  .fd { display: grid; grid-template-columns: 1fr 3fr 4ch; align-items: center; gap: 8px; color: var(--muted); font-size: 13px; }
  .fd output { color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; font-size: 15px; }
  input[type='range'] { accent-color: var(--c); height: 44px; width: 100%; touch-action: pan-y; }
  .vel { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; align-items: center; color: var(--muted); font-size: 13px; }
  .vel input { height: 44px; background: var(--key); color: var(--ink); border: 1px solid var(--line); border-radius: 8px;
    text-align: center; font-size: 16px; width: 100%; }
</style>
