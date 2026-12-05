/**
 * Shared-layout morph animation (FLIP: First, Last, Invert, Play) on the Web Animations API.
 *
 * 1. capture(): before React commits a new LayoutSpec, record every [data-morph-id] element's
 *    document rect and keep a clone of it (so removed widgets can animate out as ghosts).
 * 2. play(): after commit, for each element:
 *      - existed before → animate from old position/size to new (it visibly travels & resizes)
 *      - new            → fade/rise in with a stagger
 *    and every element that disappeared fades out from where it was, drifting to the tray.
 * Respects prefers-reduced-motion (and the in-app reduced-motion flag) by skipping motion.
 */

interface Snap {
  rect: { left: number; top: number; width: number; height: number };
  ghost: HTMLElement;
}

let snaps = new Map<string, Snap>();
let captured = false;

const DURATION = 460;
const EASE = 'cubic-bezier(.22,.9,.24,1)';

function docRect(el: Element) {
  const r = el.getBoundingClientRect();
  return {
    left: r.left + window.scrollX,
    top: r.top + window.scrollY,
    width: r.width,
    height: r.height,
  };
}

export function capture(): void {
  snaps = new Map();
  document.querySelectorAll<HTMLElement>('[data-morph-id]').forEach((el) => {
    const id = el.dataset.morphId;
    if (!id) return;
    const rect = docRect(el);
    if (rect.width === 0 && rect.height === 0) return;
    snaps.set(id, { rect, ghost: el.cloneNode(true) as HTMLElement });
  });
  captured = true;
}

function overlay(): HTMLElement {
  let o = document.getElementById('morph-ghosts');
  if (!o) {
    o = document.createElement('div');
    o.id = 'morph-ghosts';
    o.setAttribute('aria-hidden', 'true');
    document.body.appendChild(o);
  }
  return o;
}

export function play(opts: { reducedMotion: boolean; scrollTop?: boolean }): void {
  if (!captured) return;
  captured = false;
  if (opts.scrollTop) window.scrollTo({ top: 0 });
  const els = [...document.querySelectorAll<HTMLElement>('[data-morph-id]')];
  const present = new Set<string>();
  const vh = window.innerHeight;

  if (opts.reducedMotion) {
    els.forEach((el) => el.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 120 }));
    snaps.clear();
    return;
  }

  let entering = 0;
  els.forEach((el, i) => {
    const id = el.dataset.morphId!;
    present.add(id);
    const prev = snaps.get(id);
    const next = docRect(el);
    if (prev) {
      const dx = prev.rect.left - next.left;
      const dy = Math.max(-vh, Math.min(vh, prev.rect.top - next.top));
      const resized =
        Math.abs(prev.rect.width - next.width) > 2 || Math.abs(prev.rect.height - next.height) > 2;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !resized) return;
      el.animate(
        [
          {
            transform: `translate(${dx}px, ${dy}px)`,
            width: `${prev.rect.width}px`,
            height: `${prev.rect.height}px`,
            zIndex: 5,
          },
          {
            transform: 'translate(0, 0)',
            width: `${next.width}px`,
            height: `${next.height}px`,
            zIndex: 5,
          },
        ],
        { duration: DURATION, easing: EASE, delay: Math.min(i, 12) * 14 },
      );
    } else {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(14px) scale(.97)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 340,
          easing: EASE,
          delay: 140 + Math.min(entering++, 10) * 40,
          fill: 'backwards',
        },
      );
    }
  });

  const layer = overlay();
  const trayEl = document.querySelector('[data-morph-tray]');
  const trayRect = trayEl ? docRect(trayEl) : null;
  for (const [id, snap] of snaps) {
    if (present.has(id)) continue;
    const g = snap.ghost;
    g.removeAttribute('data-morph-id');
    g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
    Object.assign(g.style, {
      position: 'absolute',
      left: `${snap.rect.left}px`,
      top: `${Math.min(snap.rect.top, window.scrollY + vh)}px`,
      width: `${snap.rect.width}px`,
      height: `${snap.rect.height}px`,
      margin: '0',
      pointerEvents: 'none',
    });
    layer.appendChild(g);
    const tx = trayRect ? (trayRect.left - snap.rect.left) * 0.25 : 0;
    const ty = trayRect ? Math.max(-120, Math.min(160, (trayRect.top - snap.rect.top) * 0.15)) : 40;
    g.animate(
      [
        { opacity: 0.9, transform: 'none', filter: 'blur(0)' },
        { opacity: 0, transform: `translate(${tx}px, ${ty}px) scale(.86)`, filter: 'blur(2px)' },
      ],
      { duration: 360, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'forwards' },
    ).onfinish = () => g.remove();
  }
  snaps.clear();
}
