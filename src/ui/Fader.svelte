<script lang="ts">
  /** Fader vertical: arrasto 1:1 com o dedo; mudanças externas assentam com mola (só transform). */
  let { value, label, color = 'var(--red)', onchange, fmt = (v: number) => `${Math.round(v * 100)}` }:
    { value: number; label: string; color?: string; onchange: (v: number) => void; fmt?: (v: number) => string } = $props();
  let track: HTMLDivElement;
  let dragging = $state(false);

  function fromPointer(e: PointerEvent) {
    const r = track.getBoundingClientRect();
    onchange(Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)));
  }
  function down(e: PointerEvent) {
    dragging = true;
    track.setPointerCapture(e.pointerId);
    fromPointer(e);
  }
  function key(e: KeyboardEvent) {
    const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.02 : 0;
    if (d) { e.preventDefault(); onchange(Math.min(1, Math.max(0, value + d))); }
  }
</script>

<div class="fader" style="--c:{color}; --v:{value}">
  <div bind:this={track} class={['track', { dragging }]} role="slider" tabindex="0" aria-label={label}
    aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(value * 100)}
    onpointerdown={down} onpointermove={(e) => dragging && fromPointer(e)}
    onpointerup={() => (dragging = false)} onpointercancel={() => (dragging = false)} onkeydown={key}>
    <div class="fill"></div>
    <div class="cap"><i></i></div>
  </div>
  <output>{fmt(value)}</output>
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
