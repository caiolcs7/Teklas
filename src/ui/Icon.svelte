<script lang="ts" module>
  /** traços de 24 x 24 */
  const D = {
    presets: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', layers: 'M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5', fx: 'M6 3v7M6 14v7M12 3v2M12 9v12M18 3v10M18 17v4M3.500 12h5M9.500 7h5M15.500 15h5', arp: 'M3 19h4v-4h4v-4h4V7h6', pads: 'M3 9q4.500-5 9 0t9 0M3 15q4.500-5 9 0t9 0', drums: 'M3 10c0-2 4-3.500 9-3.500s9 1.500 9 3.500-4 3.500-9 3.500S3 12 3 10zM3 10v7c0 2 4 3.500 9 3.500s9-1.500 9-3.500v-7M5 2l6 5M19 2l-6 5',
    eq: 'M3 15c4 0 4-9 8-9s4 9 10 9M3 20h18', room: 'M4 20V8M8 20v-9M12 20v-6M16 20v-4M20 20v-2', save: 'M5 12.500l4.500 4.500L19 7', play: 'M8 5l11 7-11 7z', undo: 'M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', edit: 'M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19z',
    gear: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100', swap: 'M7 4v16M7 4L3.500 7.500M7 4l3.500 3.500M17 20V4M17 20l-3.500-3.500M17 20l3.500-3.500', left: 'M15 4l-8 8 8 8', right: 'M9 4l8 8-8 8', up: 'M4 15l8-8 8 8', down: 'M4 9l8 8 8-8', x: 'M5 5l14 14M19 5L5 19', plus: 'M12 4v16M4 12h16', less: 'M4 12h16', star: 'M12 3l2.800 5.800 6.200.9-4.500 4.400 1.100 6.200L12 17.300l-5.600 3 1.100-6.200L3 9.700l6.200-.9z', grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', help: 'M8.500 9a3.500 3.500 0 1 1 5 3.200c-1.100.6-1.500 1.300-1.500 2.600M12 18.800v.01', more: 'M5 8h14M5 16h14M9 5v6M15 13v6',
  };
  export type IconName = keyof typeof D;
</script>
<script lang="ts">
  let { name, bold = false }: { name: IconName; bold?: boolean } = $props();
</script>
<svg viewBox="0 0 24 24" class={{ bold: bold || name === 'grip' }} aria-hidden="true"><path d={D[name]} /></svg>
<style>svg { width: 1.375em; height: 1.375em; flex: none; display: block; } path { fill: var(--fill, none); stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; } .bold path { stroke-width: 3; }</style>
