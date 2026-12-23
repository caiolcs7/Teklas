<script lang="ts">
  /** Passo 6 do criador: nome, últimos ajustes e onde guardar. */
  import { nameFor } from '../core/draft';
  import { flatEq } from '../core/eq';
  import { INSTRUMENTS } from '../core/instruments';
  import { sendOn } from '../core/panel';
  import type { FxKey, Preset, VelocityCurve } from '../core/types';
  import Glyph from './Glyph.svelte';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';
  import Stepper from './Stepper.svelte';

  let { preset, name = $bindable(), fav = $bindable(), set = $bindable(), fxNames, rooms, curves, onsave, oninput, onchange }: { preset: Preset; name: string; fav: boolean; set: boolean; fxNames: Record<FxKey, string>; rooms: readonly (readonly [string, string])[]; curves: readonly (readonly [VelocityCurve, string])[]; onsave: () => void; oninput: (p: Preset) => void; onchange: (p: Preset) => void } = $props();
  const p = () => $state.snapshot(preset) as Preset;
  const fx = $derived([...new Set(preset.layers.flatMap((l) => (Object.keys(fxNames) as FxKey[]).filter((k) => l.fx[k].on)))].map((k) => fxNames[k]));
  const rows = $derived([['EQ', preset.layers.every((l) => flatEq(l.fx.eq)) ? 'Neutro' : 'Ajustado'], ['Efeitos', fx.length ? fx.join(', ') : 'Nenhum'], ['Reverb', sendOn(preset, 'reverb') ? (rooms.find(([k]) => k === preset.reverb.type)?.[1] ?? '') : 'Sem reverb'], ['Delay', sendOn(preset, 'delay') ? (preset.delay.time === 'slap' ? 'Slap' : preset.delay.time.replace('t', 'T')) : 'Sem delay'], ['Arpejo', preset.arp.on ? 'Ligado' : 'Desligado']] as const);
</script>

<section class="sv" aria-label="Salvar o preset">
  <div class="c">
    <form onsubmit={(e) => { e.preventDefault(); onsave(); }}><label for="nome-preset">Nome do preset</label><input id="nome-preset" bind:value={name} maxlength="40" placeholder={nameFor(preset)} autocomplete="off" enterkeyhint="done" /></form>
    <ul>{#each preset.layers as l (l.id)}<li><i><Glyph group={INSTRUMENTS[l.instrument].group} /></i><b>{INSTRUMENTS[l.instrument].name}</b><span>{Math.round(l.volume * 100)}</span></li>{/each}</ul>
    <dl>{#each rows as [k, v] (k)}<div><dt>{k}</dt><dd>{v}</dd></div>{/each}</dl>
  </div>
  <div class="c">
    <div class="s">
      <Slab row label="Volume" value={preset.masterVolume} def={0.9} oninput={(masterVolume) => oninput({ ...p(), masterVolume })} onchange={(masterVolume) => onchange({ ...p(), masterVolume })} />
      <Slab row label="Tone" min={-1} max={1} value={preset.tone} def={0} fmt={(v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`} oninput={(tone) => oninput({ ...p(), tone })} onchange={(tone) => onchange({ ...p(), tone })} />
    </div>
    <Stepper label="Transpose" value={preset.globalTranspose} min={-12} max={12} onchange={(globalTranspose) => onchange({ ...p(), globalTranspose })} />
    <div class="f"><span>Força do toque</span><Seg label="Força do toque" options={curves} value={preset.velocityCurve} onchange={(velocityCurve) => onchange({ ...p(), velocityCurve })} /></div>
    <label class="tg"><span>Guardar nos favoritos</span><input type="checkbox" role="switch" aria-label="Guardar nos favoritos" bind:checked={fav} /></label>
    <label class="tg"><span>Colocar no fim do repertório</span><input type="checkbox" role="switch" aria-label="Colocar no fim do repertório" bind:checked={set} /></label>
  </div>
</section>

<style>
  .sv { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; } .c { display: grid; gap: 14px; padding: 18px; border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); }
  form { display: grid; gap: 7px; } form label, .f span { font-weight: 650; font-size: 16px; } form input { width: 100%; height: 58px; border: 0; border-radius: var(--rk-l); padding: 0 16px; background: var(--paper); box-shadow: inset 0 0 0 1.5px var(--mut); color: var(--ink); font: 700 23px/1.2 var(--fd); user-select: text; -webkit-user-select: text; } form input::placeholder { color: var(--mut); font-weight: 500; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; } li { display: grid; grid-template-columns: 38px minmax(0, 1fr) auto; align-items: center; gap: 12px; } li i { width: 38px; height: 38px; padding: 8px; border-radius: var(--rs); background: var(--tile); color: var(--wine); } li b { font: 650 17px/1.2 var(--fd); } li span { font-weight: 650; font-variant-numeric: tabular-nums; color: var(--mut); }
  dl { margin: 0; display: grid; } dl div { display: flex; justify-content: space-between; gap: 16px; padding: 9px 0; border-top: 1px solid var(--line); font-size: 16px; } dt { color: var(--mut); } dd { margin: 0; font-weight: 650; text-align: right; }
  .s { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 48px; gap: 6px 24px; } .f { display: grid; gap: 8px; } .tg { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-height: 48px; font-weight: 650; font-size: 16.5px; cursor: pointer; }
  @media (orientation: portrait) and (max-width: 1000px) { .sv { grid-template-columns: minmax(0, 1fr); gap: 12px; } .c { padding: 14px; } }
</style>
