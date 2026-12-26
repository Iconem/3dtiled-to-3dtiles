'use client';
/**
 * A small Sankey for the city coverage page (guide/city-coverage.mdx): cities flow from the world to their continent,
 * then (only when "Covered only" is off) to covered or not covered, the covered ones to the kind that covers most of
 * them, then to the licence class that covers them: open, licence unknown (the open sets' datasets whose source states no licence) or not open.
 * Same look as aggregate-sets-sankey.tsx (columns, node heights proportional to counts, cubic bands, 12 px labels at
 * the real pixel width of the box), but fed by the page's filters, so it is computed in the browser.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

export type SankeyNode = { id: string; column: number; label: string; value: number; color: string; note?: string };
export type SankeyLink = { source: string; target: string; value: number };

const MIN_W = 640, MAX_W = 980, H = 380, NODE_W = 12, GAP = 10, MIN_SLOT = 16, LEFT = 96, RIGHT = 150, TOP = 8;
const fmt = (n: number) => n.toLocaleString('en-US');

type Placed = SankeyNode & { x: number; y: number; h: number };

function layout(nodes: SankeyNode[], links: SankeyLink[], W: number) {
  const cols = Math.max(...nodes.map((n) => n.column)) + 1;
  const colNodes = Array.from({ length: cols }, (_, c) => nodes.filter((n) => n.column === c && n.value > 0));
  // one scale for every column: the fullest column (counting the room a small node's label needs) fills H
  const fill = (k: number, col: SankeyNode[]) => col.reduce((s, n) => s + Math.max(n.value * k, MIN_SLOT), 0) + GAP * Math.max(0, col.length - 1);
  let lo = 0, hi = H / Math.max(1, ...colNodes.map((col) => col.reduce((s, n) => s + n.value, 0)));
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (colNodes.some((col) => fill(mid, col) > H)) hi = mid; else lo = mid; }
  const k = lo;
  const colX = (c: number) => LEFT + (c * (W - LEFT - RIGHT - NODE_W)) / Math.max(1, cols - 1);
  const placed = new Map<string, Placed>();
  colNodes.forEach((col, c) => {
    let y = TOP;
    for (const n of col) {
      const h = Math.max(n.value * k, 1.5), slot = Math.max(h, MIN_SLOT);
      placed.set(n.id, { ...n, x: colX(c), y: y + (slot - h) / 2, h });
      y += slot + GAP;
    }
  });
  const live = links.filter((l) => l.value > 0 && placed.has(l.source) && placed.has(l.target));
  const yOf = (id: string) => placed.get(id)!.y;
  const outY = new Map<string, number>(), inY = new Map<string, number>();
  const bands = [...live].sort((a, b) => yOf(a.source) - yOf(b.source) || yOf(a.target) - yOf(b.target)).map((l) => {
    const s = placed.get(l.source)!, t = placed.get(l.target)!;
    const w = l.value * k;
    const y0 = outY.get(l.source) ?? s.y, y1 = inY.get(l.target) ?? t.y;
    outY.set(l.source, y0 + w); inY.set(l.target, y1 + w);
    const x0 = s.x + NODE_W, x1 = t.x, xm = (x0 + x1) / 2;
    const d = `M${x0},${y0}C${xm},${y0} ${xm},${y1} ${x1},${y1}L${x1},${y1 + w}C${xm},${y1 + w} ${xm},${y0 + w} ${x0},${y0 + w}Z`;
    return { ...l, d, color: t.color };
  });
  const height = Math.max(...[...placed.values()].map((n) => n.y + Math.max(n.h, MIN_SLOT))) + TOP;
  return { placed: [...placed.values()], bands, height, cols };
}

/**
 * On a narrow screen the drawing keeps its MIN_W and its box scrolls sideways (the page itself never does).
 * `more`: there is drawing hidden to the right, so a fade and a caption hint say it scrolls; `wide`: it overflows at all.
 * Shared with aggregate-sets-sankey.tsx.
 */
export function useSideScroll(box: React.RefObject<HTMLDivElement | null>, W: number) {
  const [state, setState] = useState({ wide: false, more: false });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => {
      const wide = el.scrollWidth > el.clientWidth + 1;
      const more = wide && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setState((s) => (s.wide === wide && s.more === more ? s : { wide, more }));
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', check); ro.disconnect(); };
  }, [box, W]);
  return state;
}

/** The fade at the right edge of a scrolling Sankey box, while there is more to see. */
export function SideScrollFade({ show, className = '' }: { show: boolean; className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute w-10 bg-gradient-to-l from-fd-card to-transparent transition-opacity duration-200 ${show ? 'opacity-100' : 'opacity-0'} ${className}`} />
  );
}

export function CityCoverageSankey({ nodes, links, caption, unit = 'cities' }: { nodes: SankeyNode[]; links: SankeyLink[]; caption: React.ReactNode; unit?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(860);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(Math.min(MAX_W, Math.max(MIN_W, e.contentRect.width)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { placed, bands, height, cols } = useMemo(() => layout(nodes, links, W), [nodes, links, W]);
  const [hover, setHover] = useState<string | null>(null);
  const label = new Map(nodes.map((n) => [n.id, n.label]));
  const scroll = useSideScroll(box, W);
  if (!placed.length) return null;
  return (
    <figure className="sankey not-prose m-0 min-w-0 max-w-full rounded-lg border border-fd-border bg-fd-card p-3">
      <div className="relative">
      <div ref={box} className="sankey-scroll overflow-x-auto">
        <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} role="img" className="block"
          aria-label={`Sankey diagram of ${unit}: ${placed.filter((n) => n.column > 0).map((n) => `${n.label} ${fmt(n.value)}`).join(', ')}`}>
          <g>
            {bands.map((b) => {
              const lit = !hover || b.source === hover || b.target === hover;
              return (
                <path key={`${b.source}>${b.target}`} d={b.d} fill={b.color}
                  style={{ fillOpacity: lit ? (hover ? 'var(--sk-band-hover)' : 'var(--sk-band)') : 'var(--sk-band-dim)', transition: 'fill-opacity 120ms' }}>
                  <title>{`${label.get(b.source)} → ${label.get(b.target)}: ${fmt(b.value)} ${unit}`}</title>
                </path>
              );
            })}
          </g>
          <g>
            {placed.map((n) => {
              const first = n.column === 0;
              const cy = n.y + n.h / 2;
              const tx = first ? n.x - 6 : n.x + NODE_W + 6;
              const halo = { paintOrder: 'stroke', stroke: 'var(--color-fd-card)', strokeWidth: n.column === cols - 1 ? 0 : 4, strokeLinejoin: 'round' } as const;
              return (
                <g key={n.id} className={`sk-node${hover === n.id ? ' sk-hover' : ''}`} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                  <title>{`${n.label}: ${fmt(n.value)} ${unit}${n.note ? `\n${n.note}` : ''}`}</title>
                  <rect x={first ? 0 : n.x - 4} y={cy - MIN_SLOT / 2} width={first ? n.x + NODE_W : NODE_W + 110} height={Math.max(n.h, MIN_SLOT)} fill="transparent" />
                  <rect className="sk-bar" x={n.x} y={n.y} width={NODE_W} height={n.h} rx={2} fill={n.color} />
                  <text x={tx} y={first ? cy - 7 : cy} dy="0.35em" textAnchor={first ? 'end' : 'start'} fontSize={12} style={{ fill: 'var(--color-fd-foreground)', ...halo }}>
                    <tspan fontWeight={n.column < cols - 1 ? 600 : 400}>{n.label}</tspan>
                    <tspan x={first ? tx : undefined} dx={first ? 0 : 5} dy={first ? '1.25em' : undefined} style={{ fill: 'var(--color-fd-muted-foreground)' }}>{fmt(n.value)}</tspan>
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <SideScrollFade show={scroll.more} className="inset-y-0 right-0" />
      </div>
      <figcaption className="mt-2 text-xs text-fd-muted-foreground">
        {caption}{scroll.wide ? <> <span className="whitespace-nowrap">· Scroll sideways for the rest.</span></> : null}
      </figcaption>
    </figure>
  );
}
