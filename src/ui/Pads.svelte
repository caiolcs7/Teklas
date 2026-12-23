<script lang="ts">
  /** Pads contínuos: doze quadrados, um por tom. Tocar troca com crossfade; tocar no tom ativo encerra. */
  let { active, loading, fade, onkey }: { active: number | null; loading: number | null; fade: number; onkey: (k: number) => void } = $props();
  const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], SAY = ['Dó', 'Dó sust.', 'Ré', 'Ré sust.', 'Mi', 'Fá', 'Fá sust.', 'Sol', 'Sol sust.', 'Lá', 'Lá sust.', 'Si'];
</script>

<div class="pads" role="group" aria-label="Pads contínuos">
  {#each NAMES as n, k (k)}
    <button type="button" class={['tecla', { ativo: active === k, carga: loading === k, sharp: n.length > 1 }]} aria-pressed={active === k} aria-label="Pad em {n}" style="--t:{fade}s" onclick={() => onkey(k)}>
      <u></u><svg class="anel" aria-hidden="true"><rect x="5" y="5" rx="11" pathLength="100" /></svg>
      <i><svg viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true"><path d="M0 20q25-30 50 0t50 0 50 0 50 0 50 0 50 0 50 0 50 0" /><path d="M0 20q12.500 18 25 0t25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0 25 0" /></svg></i>
      <b>{n}</b><small>{SAY[k]}</small>
    </button>
  {/each}
</div>

<style>
  .pads { display: grid; grid-template-columns: repeat(var(--pc, 4), minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); gap: clamp(8px, 1.1vw, 14px); height: 100%; container-type: size; }
  button { position: relative; overflow: hidden; border-radius: 16px; display: grid; grid-template-rows: auto 1fr; justify-items: start; padding: clamp(10px, 3cqh, 20px) clamp(12px, 2cqw, 22px); text-align: left; }
  .sharp { --key: var(--tile); }
  b { font: 700 clamp(24px, min(9cqh, 6.4cqw), 60px)/1 var(--fd); font-stretch: 115%; } small { align-self: end; font: 500 clamp(13px, min(3.4cqh, 2.2cqw), 18px)/1.1 var(--f); color: var(--mut); transition: color .16s; } .ativo small { color: inherit; } b, small { position: relative; }
  /* o que sai apaga no tempo do crossfade: a moldura vermelha some junto com o som */
  u { position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 0 0 3px var(--red); opacity: 0; transition: opacity var(--t) linear; } .ativo u { opacity: 1; transition-duration: 0s; }
  /* o que entra: um traço percorre a borda no mesmo tempo */
  .anel { position: absolute; inset: 0; width: 100%; height: 100%; } rect { width: calc(100% - 10px); height: calc(100% - 10px); fill: none; stroke: var(--paper); stroke-width: 2; stroke-dasharray: 100; stroke-dashoffset: 100; opacity: 0; }
  .ativo rect { opacity: .9; animation: traco var(--t) linear both; } @keyframes traco { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } }
  .carga rect { stroke: var(--red); opacity: 1; stroke-dasharray: 22 78; animation: volta 1s linear infinite; } @keyframes volta { to { stroke-dashoffset: 0; } }
  /* a onda corre enquanto o pad soa */
  i { position: absolute; left: 0; bottom: 27%; width: 200%; height: 28%; opacity: 0; transition: opacity .4s; } i svg { display: block; width: 100%; height: 100%; } path { fill: none; stroke: var(--paper); stroke-width: 2.5; vector-effect: non-scaling-stroke; } path + path { stroke-width: 1.5; opacity: .45; }
  .ativo i { opacity: .8; animation: onda 3.2s linear infinite; } @keyframes onda { to { transform: translateX(-50%); } }
  /* tela baixa: nota e nome na mesma linha */
  @container (max-height: 250px) { button { grid-template: 1fr / 1fr auto; align-items: center; padding: 0 12px; } small { align-self: center; font-size: 12.5px; } .sharp small { display: none; } i { bottom: 6px; height: 14px; } }
</style>
