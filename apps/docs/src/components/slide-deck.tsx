'use client';

// The 3dtiled deck, published beside the docs at /docs/slides/ (the slides-build stage of the Dockerfile builds it,
// and fetches the PDF from the `slide-decks` release into /docs/slides/pdf/ so it can open in place). Ported from
// jo-chemla/terrain-viewer's slide-decks component, for one deck.
//
// The links are plain anchors, not Next links: /docs/slides/ is a separate static site, so Next must not prefetch or
// route it, and they carry the docs base path themselves (a plain anchor does not get it from Next).
import { useRef, useState, type ReactNode } from 'react';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const SLIDES = `${BASE}/docs/slides/`;
const DECK = `${SLIDES}s/3dtiled/`;
const PDF = `${SLIDES}pdf/3dtiled.pdf`;
const PDF_RELEASE = 'https://github.com/jo-chemla/3dtiled-to-3dtiles/releases/download/slide-decks/3dtiled.pdf';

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

/**
 * The deck itself, live in the page at 16:9 (same origin, so its keys work once it has focus: click it, then the
 * arrows; F asks for full screen from inside, which allow="fullscreen" permits). loading="lazy": it loads when
 * scrolled near. Under it: full screen for the frame, the deck alone in a new tab (where P opens the presenter
 * window) and the PDF.
 */
export function SlideDeckEmbed({ pages = 20 }: { pages?: number }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const fullscreen = () => {
    const f = frame.current;
    if (!f) return;
    f.requestFullscreen?.().then(() => f.focus()).catch(() => window.open(DECK, '_blank', 'noopener'));
  };
  return (
    <div className="not-prose my-6">
      <div className="relative w-full overflow-hidden rounded-lg border border-fd-border bg-black" style={{ aspectRatio: '16 / 9' }}>
        <iframe
          ref={frame}
          src={DECK}
          title="3dtiled slide deck"
          loading="lazy"
          allow="fullscreen"
          allowFullScreen
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-fd-muted-foreground">
        <span>{pages} pages � click the deck, then the arrows</span>
        <button type="button" className={`${linkClass} text-fd-foreground`} onClick={fullscreen}>
          full screen
        </button>
        <SlidesLink>open in a new tab</SlidesLink>
        <SlidesLink path="presenter/">presenter view</SlidesLink>
        <a className={`${linkClass} text-fd-foreground`} href={PDF_RELEASE}>
          PDF
        </a>
      </p>
    </div>
  );
}
