<script lang="ts">
  /** Passo 5 do criador: sala e eco, com o desenho do que cada um faz ao longo do tempo. */
  import type { Snippet } from 'svelte';
  import { Reverb } from '../audio/reverb';
  import { INSTRUMENTS } from '../core/instruments';
  import { sendOn, setSend } from '../core/panel';
  import { delaySecs } from '../core/preset';
  import type { DelayCfg, DelayTime, Preset, ReverbCfg, SpaceType } from '../core/types';
  import Seg from './Seg.svelte';
  import Slab from './Slab.svelte';

  let { preset, slice, delays, tempo, oninput, onchange }: { preset: Preset; slice: number; delays: readonly (readonly [DelayTime, string])[]; tempo: Snippet; oninput: (p: Preset) => void; onchange: (p: Preset) => void } = $props();
  const SALAS: [SpaceType, string, string][] = [['room', 'Room', 'Sala pequena, bem natural'], ['studio', 'Studio', 'Curto e limpo'], ['hall', 'Hall', 'Salão de concerto'], ['plate', 'Plate', 'Brilhante, clássico de voz e piano'], ['church', 'Church', 'Igreja, com corpo'], ['cathedral', 'Cathedral', 'Cauda muito longa'], ['shimmer', 'Shimmer', 'A cauda sobe uma oitava']];
  const p = () => $state.snapshot(preset) as Preset, r = $derived(preset.reverb), d = $derived(preset.delay), on = $derived(sendOn(preset, 'reverb')), eco = $derived(sendOn(preset, 'delay'));
  const rev = (o: Partial<ReverbCfg>): Preset => ({ ...p(), reverb: { ...p().reverb, ...o } }), del = (o: Partial<DelayCfg>): Preset => ({ ...p(), delay: { ...p().delay, ...o } });
  const send = (k: 'reverb' | 'delay', i: number, v: number): Preset => { const q = p(); q.layers[i].fx[k] = v; return v > 0 ? { ...q, [k]: { ...q[k], on: true } } : q; };
  const sala = (type: SpaceType) => onchange(setSend({ ...p(), reverb: { ...p().reverb, type } }, 'reverb', true)), tempoDe = (time: DelayTime | 'off') => onchange(time === 'off' ? setSend(p(), 'delay', false) : setSend({ ...p(), delay: { ...p().delay, time } }, 'delay', true));
  const secs = $derived(Reverb.seconds(r.type, r.decay)), one = (v: number) => v.toFixed(1).replace('.', ','), pct = (v: number) => `${Math.round(v * 100)}%`, hz = (v: number) => `${Math.round(40 * 16 ** v)} Hz`;
  const N = 60, SPAN = 6; // segundos de largura do desenho
  const cauda = $derived(Array.from({ length: N }, (_, i) => { const t = (i / N) * SPAN - r.predelay * 0.2; return !on || t < 0 ? 0 : 10 ** ((-1.5 * t) / secs) * (0.35 + 0.65 * r.mix); }));
  const passo = $derived(delaySecs(d.time, preset.bpm)), ecos = $derived(eco ? Array.from({ length: 14 }, (_, i) => ({ t: passo * (i + 1), a: Math.max(0.03, d.mix) * d.feedback ** i })).filter((x) => x.t < SPAN && x.a > 0.02) : []);
</script>

{#snippet sl(label: string, v: number, def: number, f: (v: number) => string, make: (v: number) => Preset)}<Slab row {label} value={v} {def} fmt={f} oninput={(x) => oninput(make(x))} onchange={(x) => onchange(make(x))} />{/snippet}
{#snippet doses(k: 'reverb' | 'delay', nome: string)}
  {#if preset.layers.length > 1}<h3>Quanto {nome} em cada som</h3>{/if}
  <div class="d">{#each preset.layers as l, i (l.id)}{@render sl(preset.layers.length > 1 ? INSTRUMENTS[l.instrument].name : 'Send', l.fx[k], k === 'reverb' ? 0.4 : 0, pct, (v) => send(k, i, v))}{/each}</div>
{/snippet}

<section class="am" aria-label="Reverb e delay">
  <div class="card">
    <header><h2>Reverb</h2><p>{on ? `A cauda dura ${one(secs)} s` : 'Desligado'}</p></header>
    <div class={['t', { off: !on }]} aria-hidden="true">{#each cauda as a, i (i)}<i style="transform:scaleY({a.toFixed(3)})"></i>{/each}</div>
    <div class="q" role="group" aria-label="Tipo de reverb">
      <button type="button" class="tecla" aria-pressed={!on} onclick={() => onchange(setSend(p(), 'reverb', false))}><b>Sem reverb</b><small>Som seco</small></button>
      {#each SALAS as [k, n, s] (k)}<button type="button" class="tecla" aria-pressed={on && r.type === k} onclick={() => sala(k)}><b>{n}</b><small>{s}</small></button>{/each}
    </div>
    {#if slice > 1 && on}<div class="d">
      {@render sl('Mix', r.mix, 0.6, pct, (mix) => rev({ mix }))}{@render sl('Decay', r.decay, 0.45, (v) => `${one(Reverb.seconds(r.type, v))} s`, (decay) => rev({ decay }))}{@render sl('Pre-delay', r.predelay, 0.1, (v) => `${Math.round(1 + v * 200)} ms`, (predelay) => rev({ predelay }))}
      {@render sl('Damp', r.damp, 0.45, pct, (damp) => rev({ damp }))}{@render sl('Low cut', r.lowcut, 0.4, hz, (lowcut) => rev({ lowcut }))}</div>
      {@render doses('reverb', 'reverb')}{/if}
  </div>
  <div class="card">
    <header><h2>Delay</h2><p>{eco ? `Repete a cada ${Math.round(passo * 1000)} ms` : 'Desligado'}</p></header>
    <div class={['t e', { off: !eco }]} aria-hidden="true"><i style="transform:scaleY(1);left:0"></i>{#each ecos as x, i (i)}<i style="left:{(x.t / SPAN) * 100}%;transform:scaleY({x.a.toFixed(3)})"></i>{/each}</div>
    <Seg label="Tempo do delay" options={[['off', 'Sem delay'], ...delays] as (readonly [DelayTime | 'off', string])[]} value={eco ? d.time : 'off'} onchange={tempoDe} />
    {#if slice > 2 && eco}<div class="d">
      {@render sl('Mix', d.mix, 0.6, pct, (mix) => del({ mix }))}{@render sl('Feedback', d.feedback, 0.35, pct, (feedback) => del({ feedback }))}{@render sl('Tone', d.tone, 0.5, pct, (tone) => del({ tone }))}</div>
      {@render doses('delay', 'delay')}{@render tempo()}{/if}
  </div>
</section>

<style>
  .am { display: grid; grid-template-columns: 1.25fr 1fr; gap: 16px; align-items: start; }
  .card { display: grid; gap: 14px; padding: 16px 18px 18px; border-radius: var(--rp); background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; } h2 { font: 700 22px/1.2 var(--fd); } h3 { margin: 0; font: 650 16px/1.2 var(--f); } header p { font-size: 15.5px; color: var(--mut); font-variant-numeric: tabular-nums; }
  .t { position: relative; height: clamp(54px, 11dvh, 96px); display: flex; align-items: flex-end; gap: 2px; border-bottom: 1px solid var(--traco); } .t i { flex: 1; height: 100%; border-radius: 2px 2px 0 0; background: var(--red); transform-origin: bottom; transition: transform .3s var(--ease); } .t.e i { position: absolute; bottom: 0; width: 10px; } .t.e i:first-child { background: var(--wine); } .t.off { opacity: .5; }
  .q { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; } .q button { display: grid; align-content: center; gap: 3px; min-height: 70px; padding: 8px 13px; text-align: left; border-radius: var(--rk-l); --on: var(--wine); --ond: var(--ink); } .q b { font: 650 17px/1.15 var(--fd); } .q small { font-size: 14px; font-weight: 500; line-height: 1.2; color: var(--mut); } .q [aria-pressed='true'] small { color: var(--paper); }
  .card :global(.seg) { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); } .card :global(.seg button) { padding: 0 4px; }
  .d { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); grid-auto-rows: 48px; gap: 6px 22px; }
  @media (max-width: 1100px) { .am { grid-template-columns: minmax(0, 1fr); } }
  @media (orientation: portrait) and (max-width: 700px) { .card { padding: 13px; gap: 11px; } .q, .d { grid-template-columns: 1fr 1fr; } .d { gap: 4px 16px; } .q button { min-height: 60px; padding: 7px 10px; } .q small { font-size: 13px; } }
</style>
