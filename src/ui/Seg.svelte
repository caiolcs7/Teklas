<script lang="ts" generics="T extends string">
  /** grupo de opções exclusivas, uma ao lado da outra */
  let { label, options, value, onchange }: { label: string; options: [T, string][]; value: T; onchange: (v: T) => void } = $props();
</script>

<div class="seg" role="group" aria-label={label}>
  {#each options as [k, t] (k)}<button type="button" aria-pressed={k === value} onclick={() => onchange(k)}>{t}</button>{/each}
</div>

<style>
  .seg { display: flex; flex-wrap: wrap; gap: 2px; }
  button { flex: 1 0 auto; min-height: 48px; padding: 0 14px; border: 0; background: var(--key); font: 600 16px var(--f); font-stretch: 88%; }
  button[aria-pressed='true'] { background: var(--ink); color: var(--bg); }
  button:active { background: var(--line); }
</style>
