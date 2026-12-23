<script lang="ts">
  /** Lista de controles do painel. Cada um se arrasta até um fader do console; tocar põe no lugar escolhido. */
  import { flip } from 'svelte/animate';
  import { assign, autoPanel, PARAMS, paramName } from '../core/panel';
  import type { Preset } from '../core/types';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  let { slice = 99, preset, panel, slot, show, onchange, ondone }: { /** quantos grupos já podem aparecer */ slice?: number; preset: Preset; panel: string[]; slot: number; show: (id: string) => string; onchange: (panel: string[], at: number) => void; ondone: () => void } = $props();
  const GROUPS = ['Volumes', 'Ambiente', 'Efeitos', 'Timbre'];
</script>

<section class="tune" aria-label="Controles do painel">
  <header>
    <div><h2>Monte o painel deste preset</h2><p>Arraste um controle até o fader que ele vai ocupar. Ou toque no fader e depois no controle.</p></div>
    <button type="button" class="tecla" onclick={() => onchange(autoPanel(preset), 0)}>Voltar ao padrão</button><button type="button" class="tecla cheia" onclick={ondone}>Pronto</button>
  </header>
  {#each GROUPS.slice(0, slice) as g (g)}
    <h3>{g}</h3>
    <div class="chips">{#each PARAMS.filter((x) => x.group === g && x.has(preset)) as x (x.id)}
      <button type="button" class="tecla" aria-pressed={panel.includes(x.id)} animate:flip={{ duration: 200 }} {@attach drag(() => ({ id: x.id, group: 'slot', ondrop: (to) => onchange(assign(panel, +to, x.id), +to) }))} onclick={() => onchange(assign(panel, slot, x.id), slot)}><span class="grip" data-grip><Icon name="grip" /></span><b>{paramName(x, preset)}</b><em>{panel.includes(x.id) ? `${panel.indexOf(x.id) + 1}º` : show(x.id)}</em></button>{/each}</div>
  {/each}
</section>

<style>
  .tune { padding: 4px 2px 10px; display: grid; gap: 12px; align-content: start; } header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 2px; } header div { flex: 1 1 300px; } h2 { font: 700 22px/1.2 var(--fd); } p { font-size: 16px; color: var(--mut); }
  header button { min-height: 46px; padding: 0 18px; }
  [aria-pressed='true'] .grip { color: inherit; }
  h3 { font: 700 16px var(--f); margin-top: 4px; }
  .chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(214px, 1fr)); gap: 12px 8px; padding-bottom: 4px; }
  .chips button { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; min-height: 52px; padding: 0 14px 0 0; text-align: left; touch-action: pan-y; cursor: grab; }
  .grip { align-self: stretch; display: grid; place-items: center; touch-action: none; color: var(--mut); } b { font: 650 16px/1.15 var(--f); } em { font: 700 14.5px var(--fd); font-variant-numeric: tabular-nums; padding-left: 8px; }
  @media (max-width: 1000px) and (orientation: portrait) { .chips { grid-template-columns: 1fr 1fr; } .chips button { padding-right: 8px; grid-template-columns: 36px minmax(0, 1fr) auto; } .grip { margin-right: 8px; } b { font-size: 14.5px; } em { font-size: 13px; padding-left: 4px; } }
  @media (max-height: 520px) { .tune { gap: 8px; } h2 { font-size: 18px; } p { font-size: 14px; } header { flex-wrap: nowrap; } header div { flex: 1 1 0; } header button { min-height: 40px; padding: 0 12px; } .chips { grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); } .chips button { min-height: 44px; } b { font-size: 14.5px; } }
</style>
