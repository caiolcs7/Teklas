<script lang="ts">
  import type { Snippet } from 'svelte';
  /** Um efeito do rack: cor cheia quando ligado, só o contorno quando desligado. */
  let { name, color, on = true, pulse = 0, ontoggle, act, children }: { /** texto do botão, quando o pedal sai do rack ao desligar */ act?: string;  /** período do efeito em segundos: a luz pisca nele */ pulse?: number; name: string; color: string; on?: boolean; ontoggle?: (on: boolean) => void; children: Snippet } = $props();
</script>

<section class={['p', { off: !on }]} style="--k:{color}" aria-label={name}>
  <header>{#if ontoggle}<button type="button" aria-pressed={on} onclick={() => ontoggle(!on)} aria-label={act ?? `${name}: ${on ? 'desligar' : 'ligar'}`}><i></i>{name}</button>{:else}<h3>{name}</h3>{/if}{#if on && pulse}<u style="animation-duration:{pulse.toFixed(3)}s"></u>{/if}</header>
  <div class="b">{@render children()}</div>
</section>

<style>
  .p { color: #0f1b1c; border-radius: 4px; padding: 0 12px 12px; display: grid; align-content: start; --ink: #0f1b1c; position: relative; isolation: isolate; overflow: hidden; }
  .p { background: var(--pan); } .p::before { content: ''; position: absolute; inset: 0; z-index: -1; background: var(--k); transform-origin: left; transition: transform .28s cubic-bezier(.2, .8, .2, 1); } .p.off::before { transform: scaleX(0); }
  u { flex: none; margin-left: 10px; width: 12px; height: 12px; border-radius: 50%; background: #0f1b1c; animation: led 1s linear infinite; } @keyframes led { 0% { opacity: 1; transform: none; } 60%, 100% { opacity: .15; transform: scale(.6); } }
  .p { animation: enter .3s cubic-bezier(.2, .9, .2, 1); } @keyframes enter { from { clip-path: inset(0 100% 0 0); } }
  .p.off { background: var(--pan); color: var(--mut); --cap: #35494a; --rail: #35494a; --arc: #5b7071; --tipc: #9db0ad; }
  header { min-height: 48px; display: flex; align-items: center; } h3, button { margin: 0; font: 800 17px var(--f); font-stretch: 100%; }
  button { display: flex; align-items: center; gap: 10px; min-height: 48px; width: 100%; background: none; border: 0; padding: 0; text-align: left; color: inherit; }
  i { width: 34px; height: 20px; border-radius: 2px; background: #0f1b1c; position: relative; } i::after { content: ''; position: absolute; width: 14px; height: 14px; top: 3px; left: 3px; background: var(--k); transition: transform .16s cubic-bezier(.3, 1.4, .6, 1); } .p:not(.off) i::after { transform: translateX(14px); background: #fff; } .off i { background: #35494a; }
  .b { display: flex; flex-wrap: wrap; gap: 8px 4px; align-items: start; }
</style>
