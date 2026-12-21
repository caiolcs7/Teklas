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
    <div class="fill"></div>
    <div class="cap"><i></i></div>
  </div>
  <output>{fmt(shown)}</output>
</div>

<style>
  .fader { display: grid; justify-items: center; gap: 6px; height: 100%; grid-template-rows: 1fr auto; }
  .track { position: relative; width: 56px; height: 100%; min-height: var(--fader-min, 120px); border-radius: 14px; touch-action: none;
    background: linear-gradient(var(--night), var(--night)) center / 4px 100% no-repeat, var(--merlot-2);
    box-shadow: inset 0 0 0 1px var(--line); overflow: hidden; cursor: ns-resize; }
  .fill { position: absolute; inset: 0; background: linear-gradient(to top, color-mix(in oklab, var(--c) 55%, transparent), transparent);
    transform-origin: bottom; transform: scaleY(var(--v)); transition: transform .45s var(--spring); }
  .cap { position: absolute; left: 6px; right: 6px; bottom: 0; height: 26px; border-radius: 9px;
    background: linear-gradient(#fff2ee, #e9d3cd); box-shadow: 0 6px 14px rgba(0,0,0,.45), 0 0 0 1px rgba(0,0,0,.25);
    display: grid; place-items: center;
    transform: translateY(calc(var(--v) * (26px - 100cqh)));
    transition: transform .45s var(--spring); }
  .track { container-type: size; }
  .cap i { width: 60%; height: 3px; border-radius: 2px; background: var(--c); }
  .dragging .fill, .dragging .cap { transition: none; }
  output { font: 600 15px var(--ui); font-variant-numeric: tabular-nums; color: var(--dust); }
</style>
