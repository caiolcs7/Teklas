<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  /** Um efeito do rack. `move`: pode ser arrastado para mudar a ordem do sinal. */
  let { name, on = true, pulse = 0, ontoggle, act, move, children }: { /** texto do botão, quando o pedal sai do rack ao desligar */ act?: string; /** período do efeito em segundos: a luz pisca nele */ pulse?: number; name: string; on?: boolean; ontoggle?: (on: boolean) => void; move?: { id: string; to: (id: string) => void }; children: Snippet } = $props();
</script>

<section class={['p', { off: !on, move, comchave: ontoggle }]} aria-label={name} data-drop={move ? `fx:${move.id}` : undefined} {@attach drag(() => ({ id: move?.id ?? '', group: 'fx', off: !move, ondrop: (to) => move?.to(to) }))}>
  <header>{#if move}<span class="grip" data-grip title="Arraste para mudar a ordem"><Icon name="grip" /></span>{/if}<h3>{name}</h3>{#if on && pulse}<u style="animation-duration:{pulse.toFixed(3)}s"></u>{/if}
    {#if ontoggle}<button type="button" class="chave" data-nodrag aria-pressed={on} onclick={() => ontoggle(!on)} aria-label={act ?? `${name}: ${on ? 'desligar' : 'ligar'}`}><i></i></button>{/if}</header>
  <div class="b">{@render children()}</div>
</section>

<style>
  .p { height: 100%; border-radius: var(--rp); padding: 8px 14px 16px 16px; display: grid; align-content: start; gap: 8px; background: var(--key); box-shadow: inset 0 0 0 1px var(--edge), 0 1px 2px var(--shade); transition: background-color .2s; animation: enter .24s var(--ease); } @keyframes enter { from { transform: scale(.97); opacity: 0; } }
  .p.off { background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); --arc: var(--mut); } .off .b { opacity: .55; }
  header { min-height: 44px; display: flex; align-items: center; gap: 10px; } h3 { font: 700 18px var(--fd); } .move header { cursor: grab; } header .chave { margin-left: auto; }
  .grip { width: 30px; height: 44px; margin: 0 -8px 0 -10px; display: grid; place-items: center; touch-action: none; color: var(--mut); }
  u { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--red); animation: led 1s linear infinite; } @keyframes led { 0% { opacity: 1; } 60%, 100% { opacity: .2; } }
  .b { display: flex; flex-wrap: wrap; gap: 12px 4px; align-items: start; }
</style>
