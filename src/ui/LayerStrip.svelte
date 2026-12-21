<script lang="ts">
  import type { Layer } from '../core/types';
  import Stepper from './Stepper.svelte';
  import Fader from './Fader.svelte';

  let { layer, color, index, zoneLabel, hit, onchange, onlive, onremove }:
    { layer: Layer; color: string; index: number; zoneLabel: string; hit: { n: number; v: number };
      onchange: (l: Layer) => void; onlive: (vol: number, pan: number) => void; onremove?: () => void } = $props();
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
    <div class="nm"><strong>Piano de cauda</strong><small>{zoneLabel}</small></div>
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
  .ly { position: relative; background: linear-gradient(160deg, color-mix(in oklab, var(--c) 9%, var(--merlot)), var(--merlot) 45%);
    border-radius: 22px; padding: 14px; display: grid; gap: 12px; box-shadow: inset 0 0 0 1px var(--line);
    transition: opacity .3s var(--out), transform .3s var(--out); }
  .ly::before { content: ''; position: absolute; inset: 0 22px auto; height: 3px; border-radius: 0 0 3px 3px; background: var(--c);
    box-shadow: 0 0 18px var(--c); }
  .off { opacity: .42; }
  header { display: flex; align-items: center; gap: 12px; }
  .pw { width: 56px; height: 56px; border-radius: 16px; border: 0; font: 700 20px var(--display);
    background: var(--merlot-2); color: var(--dust); box-shadow: inset 0 0 0 1px var(--line);
    transition: background .2s var(--out), color .2s var(--out), transform .15s var(--out); }
  .pw[aria-pressed='true'] { background: var(--c); color: var(--night); box-shadow: 0 0 22px color-mix(in oklab, var(--c) 55%, transparent); }
  .pw:active { transform: scale(.94); }
  .nm { display: grid; flex: 1; }
  .nm strong { font: 600 15px var(--display); letter-spacing: -.01em; }
  .nm small { color: var(--dust); font-size: 14px; }
  .x { width: 44px; height: 44px; border-radius: 12px; background: none; border: 0; box-shadow: inset 0 0 0 1px var(--line); color: var(--dust); font-size: 22px; }
  .body { display: grid; grid-template-columns: auto 1fr; gap: 14px; min-height: 230px; }
  .vol { display: flex; gap: 6px; }
  .meter { width: 8px; border-radius: 4px; background: var(--night); overflow: hidden; display: flex; align-items: flex-end; margin-bottom: 28px; }
  .meter div { width: 100%; height: 100%; transform-origin: bottom; transform: scaleY(0);
    background: linear-gradient(to top, var(--c), #fff 140%); }
  .ctl { display: grid; gap: 10px; align-content: start; }
  .pan, .vel { display: grid; align-items: center; gap: 8px; color: var(--dust); font-size: 14px; }
  .pan { grid-template-columns: 4.5em 1fr 3ch; }
  .pan output { color: var(--porcelain); text-align: right; font-variant-numeric: tabular-nums; }
  input[type='range'] { accent-color: var(--c); height: 44px; width: 100%; touch-action: pan-y; }
  .vel { grid-template-columns: 4.5em 1fr 1fr; }
  .vel input { height: 44px; background: var(--merlot-2); border: 0; box-shadow: inset 0 0 0 1px var(--line); border-radius: 12px;
    text-align: center; font-size: 16px; width: 100%; }
</style>
