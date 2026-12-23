<script lang="ts" generics="T extends string">
  /** grupo de opções exclusivas, uma ao lado da outra */
  let { label, options, value, onchange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onchange: (v: T) => void } = $props();
  /** rótulos curtos ficam em colunas iguais: a última linha não estica */
  const curto = $derived(options.every(([, t]) => t.length < 6));
</script>

<div class={['seg', { curto }]} style="--n:{options.length}" role="group" aria-label={label}>
  {#each options as [k, t] (k)}<button type="button" class="tecla" data-nodrag aria-pressed={k === value} onclick={() => onchange(k)}>{t}</button>{/each}
</div>

<style>
  .seg { display: flex; flex-wrap: wrap; gap: 6px; }
  .curto { display: grid; grid-template-columns: repeat(auto-fit, minmax(50px, 1fr)); width: 100%; max-width: calc(var(--n) * 92px); } .curto button { padding: 0 4px; }
  button { flex: 1 0 auto; min-width: 44px; min-height: 44px; padding: 0 12px; font-size: 15px; --on: var(--sel, var(--wine)); --ond: var(--sel, var(--ink)); --onfg: var(--seltx, var(--paper)); }
</style>
