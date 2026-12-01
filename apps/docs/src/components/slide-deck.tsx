'use client';

// The 3dtiled deck, published beside the docs at /docs/slides/ (the slides-build stage of the Dockerfile builds it,
// and fetches the PDF from the `slides` release into /docs/slides/pdf/ so it can open in place). Ported from
// jo-chemla/terrain-viewer's slide-decks component, for one deck.
//
// The links are plain anchors, not Next links: /docs/slides/ is a separate static site, so Next must not prefetch or
// route it, and they carry the docs base path themselves (a plain anchor does not get it from Next).
import { useState, type ReactNode } from 'react';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const SLIDES = `${BASE}/docs/slides/`;
const DECK = `${SLIDES}s/3dtiled/`;
const PDF = `${SLIDES}pdf/3dtiled.pdf`;
const PDF_RELEASE = 'https://github.com/jo-chemla/3dtiled-to-3dtiles/releases/download/slides/3dtiled.pdf';

const linkClass = 'font-medium underline underline-offset-4 decoration-fd-primary/40 hover:decoration-fd-primary';

type Cover = { src: string; width: number; height: number };

/** A link into the deck site, in a new tab: `path` is relative to the deck (`presenter/`) or, with `site`, to /docs/slides/. */
export function SlidesLink({ path = '', site = false, children }: { path?: string; site?: boolean; children: ReactNode }) {
  return (
    <a className={linkClass} href={`${site ? SLIDES : DECK}${path}`} target="_blank" rel="noopener">
      {children}
    </a>
  );
}

/** The cover of the deck, opening it in a new tab, with the present / presenter / PDF links under it. */
export function SlideDeckHero({ cover }: { cover: Cover }) {
  return (
    <figure className="not-prose my-6">
      <a href={DECK} target="_blank" rel="noopener" title="Open the slide deck in a new tab">
        <img
          src={cover.src}
          width={cover.width}
          height={cover.height}
          alt="3dtiled: tiled point clouds, meshes and Gaussian splats, streamed as OGC 3D Tiles. The cover of the slide deck"
          className="h-auto w-full rounded-lg border border-fd-border shadow-sm transition-shadow hover:shadow-md"
        />
      </a>
      <figcaption className="mt-2 text-center text-sm text-fd-muted-foreground">
        <SlidesLink>Present</SlidesLink> (F full screen, P presenter window) · <SlidesLink path="presenter/">presenter view</SlidesLink> ·{' '}
        <a className={linkClass} href={PDF_RELEASE}>PDF</a>
      </figcaption>
    </figure>
  );
}

/** The PDF, in a fold whose viewer is only mounted once opened (an iframe in a closed <details> still loads). */
export function SlideDeckPdf({ pages = 20 }: { pages?: number }) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="my-4 rounded-lg border px-4 py-2"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) setOpened(true);
      }}
    >
      <summary className="cursor-pointer">
        <strong>3dtiled.pdf</strong> ({pages} pages) ·{' '}
        <a className={linkClass} href={PDF} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>
          open in a tab
        </a>{' '}
        ·{' '}
        <a className={linkClass} href={PDF_RELEASE} onClick={(e) => e.stopPropagation()}>
          download
        </a>
      </summary>
      {opened && (
        <iframe src={PDF} title="3dtiled deck, PDF" style={{ width: '100%', aspectRatio: '16 / 9.6', border: 0, marginTop: 12 }} />
      )}
    </details>
  );
}
