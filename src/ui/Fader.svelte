<script lang="ts">
  /** Fader vertical: arrasto 1:1 com o dedo; mudanças externas assentam com mola (só transform). */
  /** `oninput` durante o arrasto (só áudio, leve); `onchange` ao soltar (grava o preset) */
  let { value, label, color = 'var(--red)', oninput, onchange, fmt = (v: number) => `${Math.round(v * 100)}` }:
    { value: number; label: string; color?: string; oninput?: (v: number) => void; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
  let track: HTMLDivElement;
  let dragging = $state(false);
  let live = $state<number | null>(null);
  let rect: DOMRect | null = null;
  let raf = 0;
  const shown = $derived(live ?? value);

  function fromPointer(e: PointerEvent) {
    const r = rect!;
    live = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (live !== null) oninput?.(live); });
  }
  function down(e: PointerEvent) {
    dragging = true;
    rect = track.getBoundingClientRect(); // uma leitura de layout por gesto
    track.setPointerCapture(e.pointerId);
    fromPointer(e);
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (live !== null) onchange(live);
    live = null;
  }
  function key(e: KeyboardEvent) {
    const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.02 : 0;
    if (d) { e.preventDefault(); onchange(Math.min(1, Math.max(0, value + d))); }
  }
</script>

<div class="fader" style="--c:{color}; --v:{shown}">
  <div bind:this={track} class={['track', { dragging }]} role="slider" tabindex="0" aria-label={label}
    aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(shown * 100)}
    onpointerdown={down} onpointermove={(e) => dragging && fromPointer(e)}
    onpointerup={up} onpointercancel={up} onkeydown={key}>
    <div class="fill"></div><div class="ticks"></div>
    <div class="cap"><i></i></div>
  </div>
  <output>{fmt(shown)}</output>
</div>

<style>
  .fader { display: grid; justify-items: center; gap: 6px; height: 100%; grid-template-rows: minmax(0, 1fr) auto; }
  .track { position: relative; width: 56px; height: 100%; min-height: var(--fader-min, 140px); touch-action: none; container-type: size; cursor: ns-resize; }
  .track::before { content: ''; position: absolute; left: 25px; width: 6px; top: 13px; bottom: 13px; background: var(--key); }
  .fill { position: absolute; left: 25px; width: 6px; top: 13px; bottom: 13px; background: var(--c); transform-origin: bottom; transform: scaleY(var(--v)); }
  .ticks { position: absolute; left: 6px; right: 6px; top: 13px; bottom: 13px; opacity: .8;
    background: linear-gradient(var(--line), var(--line)) 0 0 / 100% 1px no-repeat, linear-gradient(var(--line), var(--line)) 0 25% / 100% 1px no-repeat,
      linear-gradient(var(--line), var(--line)) 0 50% / 100% 1px no-repeat, linear-gradient(var(--line), var(--line)) 0 75% / 100% 1px no-repeat, linear-gradient(var(--line), var(--line)) 0 100% / 100% 1px no-repeat; }
  .cap { position: absolute; left: 4px; right: 4px; bottom: 0; height: 26px; background: var(--ink); border-radius: 2px; display: grid; align-items: center;
    transform: translateY(calc(var(--v) * (26px - 100cqh))); }
  .cap i { height: 4px; background: var(--c); }
  .fill, .cap { transition: transform .26s cubic-bezier(.3, 1.35, .6, 1); }
  .dragging .fill, .dragging .cap { transition: none; }
  output { font: 700 16px var(--f); font-variant-numeric: tabular-nums; color: var(--ink); }
</style>
