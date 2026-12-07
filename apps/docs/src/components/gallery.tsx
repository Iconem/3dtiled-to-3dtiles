'use client';
/**
 * <Gallery> — a grid of images that open in a full-screen lightbox. Click or Enter opens one; arrows or swipes go to
 * the previous and next one; Esc, the close button or a click on the backdrop closes it. Use it in MDX around plain
 * <img> tags: the images keep their own src, alt and classes in the grid, and the alt text is the caption.
 */
import { Children, isValidElement, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

type Img = { src: string; alt: string };

export function Gallery({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{ src?: string; alt?: string; className?: string }>[];
  const imgs: Img[] = items.map((el) => ({ src: String(el.props.src ?? ''), alt: String(el.props.alt ?? '') }));
  const [open, setOpen] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);
  const go = useCallback((d: number) => setOpen((i) => (i == null ? i : (i + d + imgs.length) % imgs.length)), [imgs.length]);

  useEffect(() => {
    if (open == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [open, go]);

  const cur = open == null ? null : imgs[open];
  return (
    <>
      <div className={className ?? 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
        {items.map((el, i) => (
          <button key={i} type="button" onClick={() => setOpen(i)} aria-label={`Open: ${imgs[i].alt}`}
            className="block cursor-zoom-in p-0 text-left">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgs[i].src} alt={imgs[i].alt} loading="lazy"
              className={el.props.className ?? 'h-auto w-full rounded-lg border border-fd-border shadow-sm'} style={{ margin: 0 }} />
          </button>
        ))}
      </div>
      {cur && (
        <div role="dialog" aria-modal="true" aria-label={cur.alt} onClick={() => setOpen(null)}
          onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchX.current == null) return;
            const dx = e.changedTouches[0].clientX - touchX.current; touchX.current = null;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cur.src} alt={cur.alt} onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded object-contain" style={{ margin: 0 }} />
          <p className="mt-3 max-w-3xl text-center text-sm text-white/80">{cur.alt} · {open! + 1} / {imgs.length}</p>
          <button type="button" aria-label="Close" onClick={() => setOpen(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 px-3 py-1 text-2xl leading-none text-white hover:bg-white/20">×</button>
          {imgs.length > 1 && (
            <>
              <button type="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); go(-1); }}
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-3 py-2 text-3xl leading-none text-white hover:bg-white/20">‹</button>
              <button type="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); go(1); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 px-3 py-2 text-3xl leading-none text-white hover:bg-white/20">›</button>
            </>
          )}
        </div>
      )}
    </>
  );
}
