<script lang="ts">
  /** Escolha dos quatro controles do painel. Fica gravada no preset. */
  import { assign, autoPanel, PARAM, PARAMS, paramName } from '../core/panel';
  import type { Preset } from '../core/types';
  let { preset, panel, slot, show, onslot, onchange, ondone }: { preset: Preset; panel: string[]; slot: number; show: (id: string) => string; onslot: (i: number) => void; onchange: (panel: string[]) => void; ondone: () => void } = $props();
  const GROUPS = ['Volumes', 'Ambiente', 'Timbre', 'Efeitos'];
  const NTH = ['1º', '2º', '3º', '4º'];
</script>

<section class="tune" aria-label="Controles do painel">
  <header>
    <p>Escolha o lugar e depois o controle que vai ficar nele. Vale só para o preset <b>{preset.name}</b>.</p>
    <button type="button" onclick={() => onchange(autoPanel(preset))}>Voltar ao padrão</button><button type="button" class="go" onclick={ondone}>Pronto</button>
  </header>
  <div class="slots" role="group" aria-label="Lugar no painel">
    {#each panel as id, i (i)}<button type="button" aria-pressed={i === slot} style="--k:{PARAM[id].color}" onclick={() => onslot(i)}><small>{NTH[i]} controle</small><b>{PARAM[id].label}</b></button>{/each}
  </div>
  <div class="all">
    {#each GROUPS as g (g)}
      <div><h2>{g}</h2>{#each PARAMS.filter((x) => x.group === g && x.has(preset)) as x (x.id)}<button type="button" style="--k:{x.color}" aria-pressed={panel[slot] === x.id} class={{ used: panel.includes(x.id) }} onclick={() => onchange(assign(panel, slot, x.id))}><i></i><span>{paramName(x, preset)}</span><em>{show(x.id)}</em></button>{/each}</div>
    {/each}
  </div>
</section>

<style>
  .tune { padding: 14px; display: grid; gap: 14px; align-content: start; } header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; } p { margin: 0; flex: 1 1 260px; color: var(--mut); font-size: 17px; } p b { color: var(--ink); }
  header button { min-height: 48px; padding: 0 18px; border: 0; border-radius: 3px; background: var(--key); font-weight: 700; } .go { background: var(--ink) !important; color: var(--bg); } header button:active { background: var(--red) !important; color: #fff; }
  .slots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; position: sticky; top: 0; z-index: 1; background: var(--bg); }
  .slots button { position: relative; isolation: isolate; overflow: hidden; min-height: 66px; border: 0; background: var(--key); display: grid; align-content: center; gap: 3px; text-align: left; padding: 0 12px 6px; transition: color .16s; } .slots small { font-size: 13px; color: inherit; opacity: .8; } .slots b { font: 800 19px/1 var(--f); font-stretch: 80%; overflow: hidden; text-overflow: ellipsis; }
  .slots button::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--k); transform: scaleY(.08); transform-origin: bottom; transition: transform .24s cubic-bezier(.2, .8, .2, 1); } .slots button[aria-pressed='true'] { color: #0f1b1c; } .slots button[aria-pressed='true']::before { transform: none; }
  .all { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 16px 12px; } .all > div { display: grid; gap: 3px; align-content: start; } h2 { margin: 0 0 4px; font: 700 18px/1.2 var(--f); }
  .all button { display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; align-items: center; gap: 10px; min-height: 46px; padding: 0 12px; border: 0; background: var(--key); text-align: left; font-weight: 600; font-size: 16px; line-height: 1.1; } .all i { width: 10px; height: 10px; background: var(--k); } em { font: 600 14px var(--f); font-stretch: 82%; font-variant-numeric: tabular-nums; color: var(--mut); }
  .all .used { box-shadow: inset 0 0 0 2px var(--k); } .all button[aria-pressed='true'] { background: var(--k); color: #0f1b1c; } .all button[aria-pressed='true'] i { background: #0f1b1c; } .all button[aria-pressed='true'] em { color: #0f1b1c; }
  @media (max-width: 860px) and (orientation: portrait) { .all { grid-template-columns: 1fr 1fr; gap: 14px 6px; } .all button { padding: 0 8px; font-size: 14.5px; gap: 7px; } .slots button { padding: 0 8px 6px; } .slots b { font-size: 15px; } .slots small { font-size: 12px; } }
  @media (max-height: 520px) { .tune { padding: 8px; gap: 8px; } .slots button { min-height: 46px; } p { font-size: 15px; } header button { min-height: 40px; } }
</style>
