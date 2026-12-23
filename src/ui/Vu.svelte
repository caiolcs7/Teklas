<script lang="ts">
  /** Nível real da saída em blocos, uma leitura por quadro só enquanto há som. */
  let { read, wake }: { read: () => number; wake: unknown } = $props();
  const N = 48; let el: HTMLCanvasElement, w = 0, h = 0, d = 1, raf = 0, last = 0, lvl = 0, top = 0, hold = 0, quiet = 0;
  function frame(t: number) {
    raf = requestAnimationFrame(frame); if (t - last < 30) return; const dt = Math.min(0.1, (t - last) / 1000); last = t;
    const p = read(), x = Math.max(0, 1 + (20 * Math.log10(p + 1e-6)) / 48); // 48 dB de escala
    lvl = x > lvl ? x : Math.max(x, lvl - dt * 0.9); if (lvl >= top) { top = lvl; hold = t; } else if (t - hold > 900) top = Math.max(lvl, top - dt * 0.5);
    const c = el.getContext('2d'); if (!c) return; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h);
    const s = w / N, on = Math.round(lvl * N), pk = Math.min(N - 1, Math.round(top * N) - 1);
    for (let i = 0; i < N; i++) { const lit = i < on || (i === pk && top > 0.02); if (!lit) continue; c.fillStyle = i >= N - 3 ? '#35151d' : '#d51a26'; c.fillRect(i * s, 0, s - 2, h); }
    quiet = lvl < 0.01 && top < 0.02 ? quiet + dt : 0; if (quiet > 1.5) { cancelAnimationFrame(raf); raf = 0; quiet = 0; }
  }
  $effect(() => { void wake; if (!raf) { last = performance.now() - 40; raf = requestAnimationFrame(frame); } });
  $effect(() => { const ro = new ResizeObserver(([e]) => { w = e.contentRect.width; h = e.contentRect.height; d = Math.min(2, devicePixelRatio || 1); el.width = Math.round(w * d); el.height = Math.round(h * d); }); ro.observe(el); return () => { ro.disconnect(); cancelAnimationFrame(raf); raf = 0; }; });
</script>

<canvas bind:this={el} aria-hidden="true"></canvas>

<style>canvas { display: block; width: 100%; height: 100%; }</style>
