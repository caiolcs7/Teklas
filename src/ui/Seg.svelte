<script lang="ts" generics="T extends string">
  /** grupo de opções exclusivas, uma ao lado da outra */
  let { label, options, value, onchange }: { label: string; options: readonly (readonly [T, string])[]; value: T; onchange: (v: T) => void } = $props();
</script>

<div class="seg" role="group" aria-label={label}>
  {#each options as [k, t] (k)}<button type="button" data-nodrag aria-pressed={k === value} onclick={() => onchange(k)}>{t}</button>{/each}
</div>

<style>
  .seg { display: flex; flex-wrap: wrap; gap: 3px; padding: 3px; border-radius: 13px; background: #00000040; }
  button { flex: 1 0 auto; min-width: 42px; min-height: 42px; padding: 0 13px; border-radius: 10px; font: 600 15px var(--f); font-stretch: 90%; color: var(--mut); transition: background .18s, color .18s, transform .14s var(--ease); }
  button[aria-pressed='true'] { background: var(--sel, var(--red)); color: var(--seltx, #fff); }
  button:active { transform: scale(.95); }
</style>
