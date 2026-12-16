'use client';
/**
 * <Gallery> — a grid of images that open in a full-screen lightbox (lightbox.tsx). Use it in MDX around plain <img>
 * tags: the images keep their own src, alt and classes in the grid, and the alt text is the caption. For screenshots of
 * the desktop app, light and dark, use <ScreenGallery>.
 */
import { Children, isValidElement, useState, type ReactElement, type ReactNode } from 'react';
import { Lightbox } from './lightbox';

export function Gallery({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<{ src?: string; alt?: string; className?: string }>[];
  const imgs = items.map((el) => ({ src: String(el.props.src ?? ''), alt: String(el.props.alt ?? '') }));
  const [open, setOpen] = useState<number | null>(null);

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
      {open != null && <Lightbox items={imgs} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
