'use client';
/**
 * The full-screen viewer behind <Gallery> and <ScreenGallery>: one picture at a time, with its caption. Arrows or
 * swipes go to the previous and next one; Esc, the close button or a click beside the picture closes it. It is a native
 * modal <dialog>, so the browser keeps the focus inside and gives it back on closing. A picture is only fetched when it
 * is shown, and of a light/dark pair only the one for the theme in use (the hidden one is lazy).
 */
import { useEffect, useRef } from 'react';

export type LightboxItem = { src: string; dark?: string; alt: string; caption?: string; width?: number; height?: number };

const ROUND = 'absolute rounded-full bg-black/60 text-white leading-none ring-1 ring-white/30 hover:bg-black/80';

export function Lightbox({ items, index, onIndex, onClose }: {
  items: LightboxItem[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const touchX = useRef<number | null>(null);
  const close = () => dialog.current?.close();
  const go = (step: number) => onIndex((index + step + items.length) % items.length);

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, []);

  const item = items[index];
  const many = items.length > 1;
  const picture = 'm-0 max-h-full max-w-full rounded object-contain';
  return (
    <dialog
      ref={dialog}
      aria-label={item.alt}
      onClose={onClose}
      onClick={close}
      onKeyDown={(e) => {
        if (!many) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      }}
      onTouchStart={(e) => { touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null; }}
      onTouchEnd={(e) => {
        if (touchX.current == null || !many) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
      className="not-prose fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-black/90 p-0 text-white backdrop:bg-transparent"
    >
      <div className="flex h-full flex-col items-center px-3 pb-4 pt-16 sm:px-16 sm:pt-6">
        <div className="flex min-h-0 w-full flex-1 items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={item.src} src={item.src} width={item.width} height={item.height} alt={item.alt} loading="lazy"
            onClick={(e) => e.stopPropagation()} className={`${picture} h-auto w-auto ${item.dark ? 'dark:hidden' : ''}`} />
          {item.dark && (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={item.dark} src={item.dark} width={item.width} height={item.height} alt={item.alt} loading="lazy"
              onClick={(e) => e.stopPropagation()} className={`${picture} hidden h-auto w-auto dark:block`} />
          )}
        </div>
        <p aria-live="polite" className="mt-3 max-w-3xl text-center text-sm text-white/80">
          {item.caption ?? item.alt}{many && ` · ${index + 1} / ${items.length}`}
        </p>
      </div>
      <button type="button" aria-label="Close" onClick={(e) => { e.stopPropagation(); close(); }}
        className={`${ROUND} right-4 top-4 px-3 py-1 text-2xl`}>×</button>
      {many && (
        <>
          <button type="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); go(-1); }}
            className={`${ROUND} left-2 top-1/2 -translate-y-1/2 px-3 py-2 text-3xl`}>‹</button>
          <button type="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); go(1); }}
            className={`${ROUND} right-2 top-1/2 -translate-y-1/2 px-3 py-2 text-3xl`}>›</button>
        </>
      )}
    </dialog>
  );
}
