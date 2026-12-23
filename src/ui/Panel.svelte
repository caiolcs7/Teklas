<script lang="ts">
  /** Lista de controles do painel. Cada um se arrasta até um fader do console; tocar põe no lugar escolhido. */
  import { flip } from 'svelte/animate';
  import { assign, autoPanel, PARAMS, paramName } from '../core/panel';
  import type { Preset } from '../core/types';
  import Icon from './Icon.svelte';
  import { drag } from './drag';
  let { preset, panel, slot, show, onchange, ondone }: { preset: Preset; panel: string[]; slot: number; show: (id: string) => string; onchange: (panel: string[], at: number) => void; ondone: () => void } = $props();
  const GROUPS = ['Volumes', 'Ambiente', 'Efeitos', 'Timbre'];
</script>

<section class="tune" aria-label="Controles do painel">
  <header>
    <div><h2>Monte o painel deste preset</h2><p>Arraste um controle até o fader que ele vai ocupar. Ou toque no fader e depois no controle.</p></div>
    <button type="button" onclick={() => onchange(autoPanel(preset), 0)}>Voltar ao padrão</button><button type="button" class="go" onclick={ondone}>Pronto</button>
  </header>
  {#each GROUPS as g (g)}
    <h3>{g}</h3>
    <div class="chips">{#each PARAMS.filter((x) => x.group === g && x.has(preset)) as x (x.id)}
      <button type="button" style="--k:{x.color}" aria-pressed={panel.includes(x.id)} animate:flip={{ duration: 200 }} {@attach drag(() => ({ id: x.id, group: 'slot', ondrop: (to) => onchange(assign(panel, +to, x.id), +to) }))} onclick={() => onchange(assign(panel, slot, x.id), slot)}><span class="grip" data-grip><Icon name="grip" /></span><b>{paramName(x, preset)}</b><em>{panel.includes(x.id) ? `${panel.indexOf(x.id) + 1}º` : show(x.id)}</em></button>{/each}</div>
  {/each}
</section>

<style>
  .tune { padding: 4px 2px 10px; display: grid; gap: 10px; align-content: start; } header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 2px; } header div { flex: 1 1 300px; } h2 { font: 700 20px/1.2 var(--f); } p { color: var(--mut); font-size: 15.5px; }
  header button { min-height: 46px; padding: 0 18px; border-radius: var(--r2); background: var(--key); font-weight: 650; } .go { background: var(--red) !important; } header button:active { transform: scale(.96); }
  h3 { font: 650 15px var(--f); color: var(--mut); margin-top: 4px; }
  .chips { display: grid; grid-template-columns: repeat(auto-fill, minmax(214px, 1fr)); gap: 8px; }
  .chips button { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; align-items: center; min-height: 50px; padding: 0 14px 0 0; border-radius: var(--r2); text-align: left; background: color-mix(in srgb, var(--k) 13%, var(--solid)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--k) 30%, transparent); touch-action: pan-y; cursor: grab; transition: transform .14s var(--ease), background .18s; } .chips button:active { transform: scale(.97); }
  .grip { height: 50px; display: grid; place-items: center; color: var(--k); touch-action: none; } b { font: 600 15.5px/1.15 var(--f); font-stretch: 88%; } em { font: 600 14px var(--f); font-variant-numeric: tabular-nums; color: var(--mut); padding-left: 8px; }
  .chips button[aria-pressed='true'] { background: var(--k); color: var(--dark); } .chips button[aria-pressed='true'] .grip, .chips button[aria-pressed='true'] em { color: var(--dark); } .chips button[aria-pressed='true'] em { font-weight: 800; }
  @media (max-width: 1000px) and (orientation: portrait) { .chips { grid-template-columns: 1fr 1fr; } .chips button { padding-right: 10px; grid-template-columns: 38px minmax(0, 1fr) auto; } b { font-size: 14px; font-stretch: 80%; } em { font-size: 13px; padding-left: 4px; } }
  @media (max-height: 520px) { .tune { gap: 6px; } h2 { font-size: 17px; } p { font-size: 13.5px; } header { flex-wrap: nowrap; } header div { flex: 1 1 0; } header button { min-height: 40px; padding: 0 12px; font-size: 14px; } .chips { grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); } .chips button, .grip { min-height: 44px; height: auto; } b { font-size: 14px; } }
</style>
