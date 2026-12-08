// Svelte action: puts --x/--w (px) of the child marked `.on` on the node so a CSS indicator can glide to it.
// Node needs position:relative. Pass the active value as parameter to re-measure on change.
export function slider(node: HTMLElement, _active?: unknown) {
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ready = false;
  const run = (scroll: boolean) => {
    const a = node.querySelector<HTMLElement>('.on');
    if (!a) { node.style.setProperty('--w', '0'); return; }
    node.style.setProperty('--x', a.offsetLeft + 'px');
    node.style.setProperty('--w', String(a.offsetWidth)); // unitless: used in scaleX()
    if (scroll && node.scrollWidth > node.clientWidth) node.scrollTo({ left: a.offsetLeft - (node.clientWidth - a.offsetWidth) / 2, behavior: reduce() ? 'auto' : 'smooth' });
    if (!ready) requestAnimationFrame(() => { ready = true; node.dataset.ready = '1'; }); // no glide from 0 on first paint
  };
  const ro = new ResizeObserver(() => run(false));
  const watch = () => { ro.disconnect(); ro.observe(node); for (const c of Array.from(node.children)) ro.observe(c); };
  watch(); run(true);
  return { update() { watch(); run(true); }, destroy() { ro.disconnect(); } };
}
