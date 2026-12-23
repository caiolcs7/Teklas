<script lang="ts" generics="T extends string">
  /** Escolha com setas redondas dos lados: um toque passa para a próxima opção; tocar no nome abre a lista. */
  import Icon from './Icon.svelte';
  let { label, note = '', options, value, onchange }: { label: string; /** aviso no lugar do rótulo, como "Carregando" */ note?: string; options: readonly (readonly [T, string])[]; value: T; onchange: (v: T) => void } = $props();
  const step = (d: number) => { const n = options.length, i = options.findIndex(([k]) => k === value); onchange(options[(i + d + n) % n][0]); };
</script>

<div class="k" role="group" aria-label={label}>
  <button type="button" class="tecla" aria-label="{label}: anterior" onclick={() => step(-1)}><Icon name="left" bold /></button>
  <label><small>{note || label}</small><select {value} aria-label={label} onchange={(e) => onchange(e.currentTarget.value as T)}>{#each options as [k, name] (k)}<option value={k}>{name}</option>{/each}</select></label>
  <button type="button" class="tecla" aria-label="{label}: próximo" onclick={() => step(1)}><Icon name="right" bold /></button>
</div>

<style>
  .k { display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: stretch; gap: 6px; height: 56px; }
  button { display: grid; place-items: center; }
  label { position: relative; display: grid; border-radius: var(--rk); background: var(--key); box-shadow: inset 0 0 0 1px var(--edge); } small { position: absolute; top: 8px; left: 0; right: 0; text-align: center; color: var(--mut); font-size: 13px; font-weight: 600; line-height: 1; pointer-events: none; }
  select { appearance: none; border: 0; background: none; padding: 19px 8px 0; font: 650 18px/1.2 var(--fd); text-align: center; text-align-last: center; text-overflow: ellipsis; border-radius: var(--rk); cursor: pointer; }
  @media (max-height: 520px), (max-height: 700px) and (orientation: portrait) { .k { height: 52px; } small { top: 6px; font-size: 12.5px; } select { padding-top: 16px; font-size: 17px; } }
</style>
