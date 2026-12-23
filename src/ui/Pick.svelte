<script lang="ts" generics="T extends string">
  /** Escolha com setas redondas dos lados: um toque passa para a próxima opção; tocar no nome abre a lista. */
  import Icon from './Icon.svelte';
  let { label, note = '', options, value, onchange }: { label: string; /** aviso no lugar do rótulo, como "Carregando" */ note?: string; options: readonly (readonly [T, string])[]; value: T; onchange: (v: T) => void } = $props();
  const step = (d: number) => { const n = options.length, i = options.findIndex(([k]) => k === value); onchange(options[(i + d + n) % n][0]); };
</script>

<div class="k" role="group" aria-label={label}>
  <button type="button" aria-label="{label}: anterior" onclick={() => step(-1)}><Icon name="left" /></button>
  <label><small>{note || label}</small><select {value} aria-label={label} onchange={(e) => onchange(e.currentTarget.value as T)}>{#each options as [k, name] (k)}<option value={k}>{name}</option>{/each}</select></label>
  <button type="button" aria-label="{label}: próximo" onclick={() => step(1)}><Icon name="right" /></button>
</div>

<style>
  .k { display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; align-items: center; height: 62px; padding: 0 9px; background: var(--pan); box-shadow: inset 0 0 0 1px var(--line); border-radius: var(--r3); }
  button { width: 44px; height: 44px; border-radius: 50%; background: var(--key); display: grid; place-items: center; transition: transform .14s var(--ease), background .14s; } button:active { background: var(--red); transform: scale(.92); }
  label { position: relative; display: grid; height: 100%; } small { position: absolute; top: 9px; left: 0; right: 0; text-align: center; color: var(--mut); font-size: 13px; line-height: 1; pointer-events: none; }
  select { appearance: none; border: 0; background: none; padding: 20px 8px 0; font: 700 19px/1.2 var(--f); text-align: center; text-align-last: center; text-overflow: ellipsis; border-radius: 12px; } option { background: var(--solid); color: var(--ink); }
  @media (max-height: 520px), (max-height: 700px) and (orientation: portrait) { .k { height: 50px; padding: 0 5px; grid-template-columns: 40px minmax(0, 1fr) 40px; } button { width: 40px; height: 40px; } small { top: 6px; font-size: 12px; } select { padding-top: 16px; font-size: 16px; } }
</style>
