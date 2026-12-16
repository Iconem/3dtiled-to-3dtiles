/**
 * <LinkButtons> — a row of buttons at the top of a page, the first one filled, the others outlined. The same component
 * as in the docs of jo-chemla/terrain-viewer:
 *
 *   <LinkButtons links={[{ href: 'https://github.com/…/releases/tag/desktop-latest', label: 'Download', icon: 'download' }]} />
 *
 * An absolute (https) link opens in a new tab.
 */
import { ArrowRight, ArrowUpRight, Download, Package } from 'lucide-react';

const ICONS = { download: Download, release: Package } as const;

export function LinkButtons({ links }: { links: { href: string; label: string; icon?: keyof typeof ICONS }[] }) {
  return (
    <p className="not-prose my-5 flex flex-wrap gap-3">
      {links.map(({ href, label, icon }, i) => {
        const Icon = icon ? ICONS[icon] : null;
        const external = /^https?:/.test(href);
        const Arrow = external ? ArrowUpRight : ArrowRight;
        return (
          <a
            key={href}
            href={href}
            {...(external ? { target: '_blank', rel: 'noopener' } : {})}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold no-underline shadow-sm transition-opacity hover:opacity-90 ${i === 0 ? 'bg-fd-primary text-fd-primary-foreground' : 'border bg-fd-card text-fd-foreground'}`}
          >
            {Icon && <Icon className="size-4" />}
            <span>{label}</span>
            <Arrow className="size-4 opacity-70" />
          </a>
        );
      })}
    </p>
  );
}
