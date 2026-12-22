<script lang="ts">
  /** Pads contínuos: 12 tons. Tocar troca com crossfade; tocar no tom ativo encerra. */
  let { active, loading, fade, onkey }: { active: number | null; loading: number | null; fade: number; onkey: (k: number) => void } = $props();
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
</script>

<div class="pads" role="group" aria-label="Pads contínuos">
  {#each NAMES as n, k (k)}
    <button type="button" class={{ on: active === k, wait: loading === k }} aria-pressed={active === k} aria-label="Pad em {n}" style="--t:{fade}s" onclick={() => onkey(k)}><i></i><span>{n}</span></button>
  {/each}
</div>

<style>
  .pads { display: grid; grid-template-columns: repeat(var(--cols, 12), minmax(0, 1fr)); gap: 3px; height: 100%; }
  button { position: relative; overflow: hidden; border: 0; border-radius: 3px; background: var(--key); min-height: 52px; font: 800 clamp(20px, 2.2vw, 30px) var(--f); font-stretch: 100%; }
  button:nth-child(2), button:nth-child(4), button:nth-child(7), button:nth-child(9), button:nth-child(11) { background: var(--pan); color: var(--mut); }
  /* o preenchimento sobe no mesmo tempo do crossfade do som */
  i { position: absolute; inset: 0; background: var(--red); transform: translateY(101%); transition: transform var(--t) cubic-bezier(.4, 0, .3, 1); }
  .on i { transform: none; } .on { color: #fff !important; }
  .on span { animation: breathe 3.2s ease-in-out infinite; } .wait i { transform: translateY(88%); transition-duration: .2s; }
  span { position: relative; display: block; }
  button:active span { transform: scale(.92); }
  @keyframes breathe { 50% { transform: scale(1.09); } }
</style>
