<script lang="ts">
  /** Pads contínuos: 12 tons. Tocar troca com crossfade; tocar no tom ativo encerra. */
  let { active, loading, fade, onkey }: { active: number | null; loading: number | null; fade: number; onkey: (k: number) => void } = $props();
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
</script>

<div class="pads" role="group" aria-label="Pads contínuos">
  {#each NAMES as n, k (k)}
    <button type="button" class={{ on: active === k, wait: loading === k, sharp: n.length > 1 }} aria-pressed={active === k} aria-label="Pad em {n}" style="--t:{fade}s" onclick={() => onkey(k)}><i></i><span>{n}</span></button>
  {/each}
</div>

<style>
  .pads { display: grid; grid-template-columns: repeat(var(--cols, 4), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: 10px; height: 100%; }
  button { position: relative; overflow: hidden; border-radius: var(--r3); background: #ffffff14; box-shadow: inset 0 0 0 1px var(--line); font: 700 clamp(24px, 3.2vw, 44px)/1 var(--f); transition: transform .14s var(--ease), box-shadow .3s; }
  .sharp { background: #0000003d; color: var(--mut); }
  /* o preenchimento sobe no mesmo tempo do crossfade do som */
  i { position: absolute; inset: 0; background: var(--red); transform: translateY(101%); transition: transform var(--t) cubic-bezier(.4, 0, .3, 1); }
  .on i { transform: none; } .on { color: #fff; box-shadow: inset 0 0 0 1px #ffffff59; }
  .on span { animation: breathe 3.2s ease-in-out infinite; } .wait i { transform: translateY(88%); transition-duration: .2s; }
  span { position: relative; display: block; } button:active { transform: scale(.96); }
  @keyframes breathe { 50% { transform: scale(1.09); } }
</style>
