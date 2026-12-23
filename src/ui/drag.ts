/**
 * Arrastar e soltar com dedo ou mouse. O elemento segue o ponteiro; soltar sobre `[data-drop]` do mesmo grupo entrega o destino.
 * Um toque sem mover continua sendo um toque. Em lista que rola, o dedo começa pela alça (`[data-grip]`); de lado, por qualquer ponto.
 */
export type Drag = { id: string; group: string; ondrop: (to: string) => void; onstate?: (on: boolean) => void; off?: boolean };

/** `get` é lido na hora do gesto: mudar o estado não interrompe um arrasto em curso */
export const drag = (get: () => Drag) => (node: HTMLElement) => {
  let o = get();
  let ghost: HTMLElement | null = null, over: Element | null = null, id = -1, x0 = 0, y0 = 0, gx = 0, gy = 0, moved = false, box: HTMLElement | null = null, raf = 0, px = 0, py = 0;
  const mark = (el: Element | null) => { if (el === over) return; over?.removeAttribute('data-over'); over = el; over?.setAttribute('data-over', ''); };
  const at = (x: number, y: number) => { const t = document.elementFromPoint(x, y)?.closest(`[data-drop^="${o.group}:"]`) ?? null; return t && t.getAttribute('data-drop') !== `${o.group}:${o.id}` ? t : null; };
  const scroller = () => { for (let p = node.parentElement; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return null; };
  /** perto da borda da lista, ela rola sozinha */
  function edge() { raf = 0; if (!moved || !box) return; const r = box.getBoundingClientRect(), v = px < r.left || px > r.right || py < r.top - 40 || py > r.bottom + 40 ? 0 : py < r.top + 44 ? -8 : py > r.bottom - 44 ? 8 : 0; if (!v) return; box.scrollTop += v; mark(at(px, py)); raf = requestAnimationFrame(edge); }
  function down(e: PointerEvent) {
    o = get(); if (o.off || e.button > 0 || id >= 0 || (e.target as Element).closest('[role=slider], input, select, [data-nodrag]')) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; moved = false; const r = node.getBoundingClientRect(); gx = x0 - r.left; gy = y0 - r.top;
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', stop);
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== id) return;
    if (!moved) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < 8) return; moved = true;
      const r = node.getBoundingClientRect(); ghost = node.cloneNode(true) as HTMLElement; ghost.classList.add('ghost'); ghost.removeAttribute('data-drop'); ghost.setAttribute('aria-hidden', 'true'); ghost.style.width = `${r.width}px`; ghost.style.height = `${r.height}px`;
      node.parentElement!.append(ghost); // fica ao lado do original para herdar o mesmo estilo
      node.setAttribute('data-lift', ''); box = scroller(); o.onstate?.(true);
    }
    ghost!.style.transform = `translate(${e.clientX - gx}px, ${e.clientY - gy}px) scale(1.04)`; mark(at((px = e.clientX), (py = e.clientY))); if (!raf) raf = requestAnimationFrame(edge);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== id) return; const to = moved ? over?.getAttribute('data-drop')?.slice(o.group.length + 1) : undefined;
    // o clique que o navegador manda depois do arrasto não conta como toque
    if (moved) { const eat = (c: Event) => { c.stopPropagation(); c.preventDefault(); }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50); }
    stop(e); if (to !== undefined) o.ondrop(to);
  }
  function stop(e?: PointerEvent) {
    if (e && e.pointerId !== id) return; if (moved) o.onstate?.(false); id = -1; moved = false; cancelAnimationFrame(raf); raf = 0; mark(null); ghost?.remove(); ghost = null; node.removeAttribute('data-lift');
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop);
  }
  node.addEventListener('pointerdown', down);
  return () => { stop(); node.removeEventListener('pointerdown', down); };
};
