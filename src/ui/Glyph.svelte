<script lang="ts" module>
  import type { Instrument } from '../core/instruments';
  type G = Instrument['group'];
  /** cor de cada família de som, usada nos presets e na lista de sons */
  export const FAMILY: Record<G, string> = { Pianos: '#edf1ec', 'E. Pianos': '#e3a83b', 'Órgãos': '#dc8f5a', Strings: '#f3b6ae', Pads: '#6fb1d6', Leads: '#f26a66', Synths: '#cfd36a', 'Baixo e guitarra': '#8fc9ae', Sopros: '#b9a3d8', 'Sinos e mallets': '#a7ccd6', Bateria: '#dcc3a1' };
</script>
<script lang="ts">
  /** Desenho de cada família, em barras e traços. Com `play`, as peças se movem três vezes e param; com `live`, enquanto houver tecla presa. */
  let { group, play = false, live = false }: { group: G; play?: boolean; live?: boolean } = $props();
</script>

<svg viewBox="0 0 48 48" class={{ play, live }} aria-hidden="true">
  {#if group === 'Pianos'}{#each [0, 1, 2, 3] as i (i)}<rect class="m" style="--i:{i}" x={2 + i * 11.5} y="6" width="9.5" height="36" />{/each}<rect class="cut" x="8.5" y="4" width="8" height="21" /><rect class="cut" x="31.5" y="4" width="8" height="21" />
  {:else if group === 'E. Pianos'}{#each [0, 1, 2, 3, 4] as i (i)}<g class="m" style="--i:{i}"><rect x={3 + i * 9} y={8 + i * 4} width="4" height={34 - i * 4} /><rect x={1 + i * 9} y={8 + i * 4} width="8" height="4" /></g>{/each}
  {:else if group === 'Órgãos'}{#each [20, 30, 14, 24, 10] as h, i (i)}<g class="m" style="--i:{i}"><rect x={5 + i * 9} y="4" width="2.5" height={h} /><rect x={2.5 + i * 9} y={h + 2} width="7.5" height="11" /></g>{/each}
  {:else if group === 'Strings'}{#each [0, 1, 2, 3] as i (i)}<rect class="m" style="--i:{i}" x={8 + i * 9.5} y="3" width={3.4 - i * 0.6} height="42" />{/each}<rect x="0" y="27" width="48" height="4.5" transform="rotate(-14 24 29)" />
  {:else if group === 'Sopros'}<path d="M2 20H30L46 8V40L30 28H2z" />{#each [0, 1, 2] as i (i)}<rect class="m" style="--i:{i}" x={8 + i * 7} y="8" width="4" height="12" />{/each}
  {:else if group === 'Pads'}{#each [0, 1, 2] as i (i)}<path class="m s" style="--i:{i}" d="M2 {14 + i * 11}q11 -12 22 0t22 0" />{/each}
  {:else if group === 'Leads'}<path class="s" d="M2 40H12C22 40 20 10 30 10H46" /><rect class="m" style="--i:0" x="33" y="5" width="10" height="10" />
  {:else if group === 'Synths'}<path class="s" d="M2 36L15 10V36L30 10V36L45 10V36" /><rect class="m" style="--i:1" x="0" y="41" width="46" height="4" />
  {:else if group === 'Baixo e guitarra'}{#each [0, 1, 2, 3] as i (i)}<rect class="m" style="--i:{i}" x="0" y={9 + i * 9} width="48" height={1.6 + i * 0.7} />{/each}<rect x="11" y="4" width="8" height="40" /><rect x="29" y="4" width="8" height="40" />
  {:else if group === 'Bateria'}<rect x="6" y="20" width="36" height="5" /><rect x="9" y="27" width="30" height="12" /><rect x="6" y="41" width="36" height="5" /><path class="m s" style="--i:0" d="M4 3L22 16" /><path class="m s" style="--i:2" d="M44 3L26 16" />
  {:else}<g class="m swing" style="--i:0"><path d="M24 4c10 0 12 9 13 18s3 11 6 14H5c3-3 5-5 6-14S14 4 24 4z" /><rect x="19" y="39" width="10" height="6" /></g>{/if}
</svg>

<style>
  svg { width: 100%; height: 100%; display: block; fill: currentColor; } .s { fill: none; stroke: currentColor; stroke-width: 5; } .cut { fill: var(--hole, var(--bg)); }
  .play .m { animation: dip .42s calc(var(--i) * 70ms) cubic-bezier(.3, 0, .2, 1) 3; } .play .swing { transform-origin: 24px 4px; animation: swing .5s ease-in-out 3; }
  .live .m { animation: dip .5s calc(var(--i) * 80ms) cubic-bezier(.3, 0, .2, 1) infinite; } .live .swing { transform-origin: 24px 4px; animation: swing .6s ease-in-out infinite; }
  @keyframes dip { 40% { transform: translateY(5px); } } @keyframes swing { 25% { transform: rotate(13deg); } 75% { transform: rotate(-13deg); } }
</style>
