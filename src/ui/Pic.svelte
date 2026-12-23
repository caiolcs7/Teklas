<script lang="ts" module>
  /** que desenho explica cada controle do painel */
  const KIND: Record<string, 'vol' | 'space' | 'echo' | 'light' | 'grit'> = { volume: 'vol', layer1: 'vol', layer2: 'vol', layer3: 'vol', layer4: 'vol', reverb: 'space', decay: 'space', release: 'space', delay: 'echo', repeats: 'echo', tone: 'light', high: 'light', mid: 'light', low: 'light', cutoff: 'light', reso: 'light', drive: 'grit', tape: 'grit', comp: 'grit' };
</script>
<script lang="ts">
  /** Desenho que acompanha o controle: mostra, sem palavras, o que muda no som. `v` vai de 0 a 1. */
  let { id, v }: { id: string; v: number } = $props();
  const kind = $derived(KIND[id] ?? 'wave'), RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
  const wave = (amp: number, sharp: boolean) => { let d = `M3 20`; for (let i = 1; i <= 4; i++) { const x = 3 + i * 8.5, y = 20 + (i % 2 ? -amp : amp) * (i < 4 ? 1 : 0); d += sharp ? `L${x} ${y}` : `Q${x - 4.25} ${20 + (i % 2 ? -amp : amp) * 2} ${x} 20`; } return d; };
</script>

<svg viewBox="0 0 40 40" aria-hidden="true">
  {#if kind === 'vol'}<path class="f" d="M4 15h6l8-7v24l-8-7H4z" />{#each [0, 1, 2] as i (i)}<path d="M{23 + i * 5} {15 - i * 4}a{8 + i * 5} {8 + i * 5} 0 0 1 0 {10 + i * 8}" style="opacity:{Math.min(1, Math.max(0.12, v * 3 - i))}" />{/each}
  {:else if kind === 'space'}<circle class="f" cx="20" cy="20" r="3.5" />{#each [0, 1, 2] as i (i)}<circle cx="20" cy="20" r={8 + i * 5} style="opacity:{Math.min(1, Math.max(0.12, v * 3 - i))};transform:scale({0.9 + v * 0.1})" />{/each}
  {:else if kind === 'echo'}{#each [0, 1, 2, 3] as i (i)}<rect class="f" x={4 + i * 9} y="8" width="5.5" height="24" rx="2" style="transform:scaleY({i ? Math.max(0.08, v ** (0.35 + i * 0.4)) : 1});opacity:{1 - i * 0.2}" />{/each}
  {:else if kind === 'light'}<circle class="f" cx="20" cy="20" r="7" />{#each RAYS as r (r)}<path d="M20 9V{9 - v * 6}" style="transform:rotate({r}deg);opacity:{0.25 + v * 0.75}" />{/each}
  {:else}<path d={wave(2 + v * (kind === 'grit' ? 12 : 7), kind === 'grit')} />{/if}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; } path, circle, rect { fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; transform-origin: 20px 20px; vector-effect: non-scaling-stroke; } .f { fill: currentColor; stroke: none; } rect { transform-origin: 20px 32px; }
</style>
