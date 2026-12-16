'use client';
/** The grid and lightbox of <ScreenGallery>. Landscape pictures take half the row, the app's own windows a third. */
import { useState } from 'react';
import { Lightbox, type LightboxItem } from './lightbox';

export type GridScreen = LightboxItem & { title: string; thumb: string; thumbDark?: string; crop?: 'bottom'; width: number; height: number };

export function ScreenGrid({ screens }: { screens: GridScreen[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className="not-prose my-6 grid list-none grid-cols-2 gap-x-3 gap-y-4 p-0 sm:grid-cols-6">
        {screens.map(({ title, alt, thumb, thumbDark, crop, width, height }, i) => {
          const picture = `${width > height ? 'aspect-[3/2]' : 'aspect-[4/3]'} m-0 w-full object-cover ${crop ? 'object-bottom' : 'object-top'} transition-opacity group-hover:opacity-85`;
          return (
            <li key={title} className={width > height ? 'sm:col-span-3' : 'sm:col-span-2'}>
              <button type="button" onClick={() => setOpen(i)} className="group block w-full cursor-zoom-in rounded-lg text-left">
                <span className="block overflow-hidden rounded-lg border border-fd-border shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumb} alt={alt} loading="lazy" className={`${picture} block ${thumbDark ? 'dark:hidden' : ''}`} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {thumbDark && <img src={thumbDark} alt={alt} loading="lazy" className={`${picture} hidden dark:block`} />}
                </span>
                <span className="mt-1.5 block text-center text-sm leading-snug text-fd-muted-foreground group-hover:text-fd-foreground">{title}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {open != null && <Lightbox items={screens} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
