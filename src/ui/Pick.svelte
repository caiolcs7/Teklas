<script lang="ts" generics="T extends string">
  /** Escolha com setas dos lados: um toque passa para a próxima opção; tocar no nome abre a lista. */
  let { label, options, value, onchange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onchange: (v: T) => void } = $props();
  const step = (d: number) => { const n = options.length, i = options.findIndex(([k]) => k === value); onchange(options[(i + d + n) % n][0]); };
</script>

<div class="k" role="group" aria-label={label}>
  <button type="button" aria-label="{label}: anterior" onclick={() => step(-1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3L6 12l10 9z" /></svg></button>
  <label><small>{label}</small><select {value} aria-label={label} onchange={(e) => onchange(e.currentTarget.value as T)}>{#each options as [k, name] (k)}<option value={k}>{name}</option>{/each}</select></label>
  <button type="button" aria-label="{label}: próximo" onclick={() => step(1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3l10 9L8 21z" /></svg></button>
</div>

<style>
  .k { display: grid; grid-template-columns: 46px minmax(0, 1fr) 46px; height: 52px; background: var(--pan); border-radius: 3px; overflow: hidden; }
  button { border: 0; background: var(--key); display: grid; place-items: center; } button:active { background: var(--red); } svg { width: 20px; height: 20px; fill: currentColor; }
  label { position: relative; display: grid; } small { position: absolute; top: 6px; left: 0; right: 0; text-align: center; color: var(--mut); font-size: 12.5px; line-height: 1; pointer-events: none; }
  select { appearance: none; border: 0; background: none; padding: 17px 8px 0; font: 700 18px/1 var(--f); font-stretch: 84%; text-align: center; text-align-last: center; text-overflow: ellipsis; } option { background: var(--pan); color: var(--ink); }
  @media (max-height: 520px) { .k { height: 40px; grid-template-columns: 38px minmax(0, 1fr) 38px; } small { top: 4px; font-size: 11px; } select { padding-top: 13px; font-size: 15px; } }
</style>
