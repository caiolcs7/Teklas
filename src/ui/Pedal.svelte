<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  /** Um efeito do rack. `move`: pode ser arrastado para mudar a ordem do sinal. */
  let { name, color, on = true, pulse = 0, ontoggle, act, move, children }: { /** texto do botão, quando o pedal sai do rack ao desligar */ act?: string; /** período do efeito em segundos: a luz pisca nele */ pulse?: number; name: string; color: string; on?: boolean; ontoggle?: (on: boolean) => void; move?: { id: string; to: (id: string) => void }; children: Snippet } = $props();
</script>

<section class={['p', { off: !on, move }]} style="--k:{color}" aria-label={name} data-drop={move ? `fx:${move.id}` : undefined} {@attach drag(() => ({ id: move?.id ?? '', group: 'fx', off: !move, ondrop: (to) => move?.to(to) }))}>
  <header>{#if move}<span class="grip" data-grip title="Arraste para mudar a ordem"><Icon name="grip" /></span>{/if}<h3>{name}</h3>{#if on && pulse}<u style="animation-duration:{pulse.toFixed(3)}s"></u>{/if}
    {#if ontoggle}<button type="button" class="sw" data-nodrag aria-pressed={on} onclick={() => ontoggle(!on)} aria-label={act ?? `${name}: ${on ? 'desligar' : 'ligar'}`}><i></i></button>{/if}</header>
  <div class="b">{@render children()}</div>
</section>

<style>
  .p { border-radius: var(--r3); padding: 6px 14px 14px; display: grid; align-content: start; gap: 6px; background: color-mix(in srgb, var(--k) 13%, var(--solid)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--k) 34%, transparent); --arc: var(--k); --sel: var(--k); --seltx: var(--dark); transition: background .2s, box-shadow .2s; }
  .p { animation: enter .26s var(--ease); } @keyframes enter { from { transform: scale(.94); opacity: 0; } }
  .p.off { background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); --arc: var(--mut); --sel: var(--mut); } .off .b { opacity: .55; }
  header { min-height: 44px; display: flex; align-items: center; gap: 10px; } h3 { font: 700 17px var(--f); } .move header { cursor: grab; }
  .grip { width: 34px; height: 44px; margin: 0 -8px 0 -10px; display: grid; place-items: center; color: var(--mut); touch-action: none; }
  u { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--k); animation: led 1s linear infinite; } @keyframes led { 0% { opacity: 1; transform: none; } 60%, 100% { opacity: .2; transform: scale(.6); } }
  .sw { margin-left: auto; width: 54px; height: 44px; display: grid; place-items: center end; } i { width: 48px; height: 28px; border-radius: 14px; background: #ffffff2b; position: relative; transition: background .18s; } i::after { content: ''; position: absolute; width: 22px; height: 22px; border-radius: 50%; top: 3px; left: 3px; background: #fff; transition: transform .22s var(--spring); } .p:not(.off) i { background: var(--k); } .p:not(.off) i::after { transform: translateX(20px); }
  .b { display: flex; flex-wrap: wrap; gap: 10px 4px; align-items: start; }
</style>
