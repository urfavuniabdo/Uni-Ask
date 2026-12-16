// Adds a soft ripple on click to interactive controls.
const SELECTOR = [
  '.btn', '.msn-item', '.icon-btn', '.company-pill', '.user-btn', '.menu-item',
  '.chip', '.tab', '.choice', '.scale-btn', '.rank-item', '.q-type-btn', '.step',
  '.dot-btn', '.kpi.clickable', '.builder-q',
].join(',');

if (typeof window !== 'undefined' && !(window as any).__uniaskRipple) {
  (window as any).__uniaskRipple = true;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const target = (e.target as Element | null)?.closest?.(SELECTOR) as HTMLElement | null;
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 1.05;
    const ink = document.createElement('span');
    ink.className = 'ripple-ink';
    ink.style.width = `${size}px`;
    ink.style.height = `${size}px`;
    ink.style.left = `${e.clientX - rect.left - size / 2}px`;
    ink.style.top = `${e.clientY - rect.top - size / 2}px`;
    target.appendChild(ink);
    ink.addEventListener('animationend', () => ink.remove(), { once: true });
    setTimeout(() => ink.remove(), 800);
  });
}
