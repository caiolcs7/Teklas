<script lang="ts">
  import type { Snippet } from 'svelte';
  /** Um efeito do rack: cor cheia quando ligado, só o contorno quando desligado. */
  let { name, color, on = true, ontoggle, children }: { name: string; color: string; on?: boolean; ontoggle?: (on: boolean) => void; children: Snippet } = $props();
</script>

<section class={['p', { off: !on }]} style="--k:{color}" aria-label={name}>
  <header>{#if ontoggle}<button type="button" aria-pressed={on} onclick={() => ontoggle(!on)} aria-label="{name}: {on ? 'desligar' : 'ligar'}"><i></i>{name}</button>{:else}<h3>{name}</h3>{/if}</header>
  <div class="b">{@render children()}</div>
</section>

<style>
  .p { background: var(--k); color: #0f1b1c; border-radius: 4px; padding: 0 10px 10px; display: grid; align-content: start; --ink: #0f1b1c; transition: background-color .16s; }
  .p.off { background: var(--pan); color: var(--mut); --cap: #35494a; --rail: #35494a; --arc: #5b7071; --tipc: #9db0ad; }
  header { min-height: 48px; display: flex; align-items: center; } h3, button { margin: 0; font: 800 17px var(--f); font-stretch: 100%; }
  button { display: flex; align-items: center; gap: 10px; min-height: 48px; width: 100%; background: none; border: 0; padding: 0; text-align: left; color: inherit; }
  i { width: 34px; height: 20px; border-radius: 2px; background: #0f1b1c; position: relative; } i::after { content: ''; position: absolute; width: 14px; height: 14px; top: 3px; left: 3px; background: var(--k); transition: transform .16s cubic-bezier(.3, 1.4, .6, 1); } .p:not(.off) i::after { transform: translateX(14px); background: #fff; } .off i { background: #35494a; }
  .b { display: flex; flex-wrap: wrap; gap: 8px 4px; align-items: start; }
</style>
