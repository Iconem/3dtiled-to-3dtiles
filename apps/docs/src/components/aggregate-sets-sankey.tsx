'use client';
/**
 * Sankey diagram of the aggregate sets, from the biggest set down to the leaves: world-all splits into world-small,
 * world-large and the lidar blankets kept out of world (flai, lidar-usa, lidar-usa-regional, and the entries of the other sets flagged regional); each half sends its open, licence-unknown and non-open shares on; those split into thematic groups (the
 * sections of the Sources page), then into leaf sets (vendor demos: by vendor). Link width = datasets.
 * Data: public/data/aggregate-sets-flow.json, written by scripts/aggregate-sets-flow.mjs from the committed sets.
 * A small layout of its own (columns, node heights proportional to counts, cubic bands): no d3-sankey dependency.
 * Drawn at the real pixel width of its box (never scaled down), so the labels stay 12 px; below MIN_W it scrolls.
 * A node with a place on the page links to it (targetOf): a set to its row in the summary table (`#set-<key>`, from
 * SourcesSummary), a group to its section heading. The page filter is left alone: a click only scrolls.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import flow from '../../public/data/aggregate-sets-flow.json';
import { SideScrollFade, useSideScroll } from './city-coverage-sankey';

type FlowNode = { id: string; column: number; value: number; group: string; label?: string; sub?: string; set?: boolean; note?: string; breakdown?: [string, number][] };
type FlowLink = { source: string; target: string; value: number; group: string };

const MIN_W = 700, MAX_W = 980;   // drawing width: the box's width, within these
const COL_H = 560;                // height the tallest column (the leaves) fills
const NODE_W = 12;
const MIN_SLOT = 15;              // a small leaf still gets a line of its own for its label
const SUB_SLOT = 30;              // a node with a subtitle needs two lines
const GAP_LEAF = 3;               // between leaves of one group
const GAP_GROUP = 12;             // between leaves of two groups
const GAP = 20;                   // between nodes of the other columns
const LEFT = 84, RIGHT = 176, TOP = 8;

// colours as CSS variables, darker in light mode and lighter in dark mode (global.css, .sankey)
const COLOR: Record<string, string> = { open: 'var(--sk-open)', unknown: 'var(--sk-unknown)', 'non-open': 'var(--sk-nonopen)', extra: 'var(--sk-extra)', world: 'var(--sk-world)' };
const fmt = (n: number) => n.toLocaleString('en-US');
const nameOf = (n: FlowNode) => n.label ?? n.id;

type Placed = FlowNode & { x: number; y: number; h: number; slot: number };
type Band = FlowLink & { d: string };

function layout(nodes: FlowNode[], links: FlowLink[], W: number) {
  const cols = Math.max(...nodes.map((n) => n.column)) + 1;
  const last = nodes.filter((n) => n.column === cols - 1);
  const parent = new Map(links.map((l) => [l.target, l.source]));
  const minSlot = (n: FlowNode) => (n.sub ? SUB_SLOT : MIN_SLOT);
  const gapsLast = last.reduce((s, n, i) => s + (i === 0 ? 0 : parent.get(n.id) === parent.get(last[i - 1].id) ? GAP_LEAF : GAP_GROUP), 0);
  // scale k: sum(max(v·k, slot)) + gaps = COL_H over the leaves, by bisection
  const fill = (k: number) => last.reduce((s, n) => s + Math.max(n.value * k, minSlot(n)), 0) + gapsLast;
  let lo = 0, hi = COL_H / Math.max(1, last.reduce((s, n) => s + n.value, 0));
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fill(mid) > COL_H) hi = mid; else lo = mid; }
  const k = lo;
  const colX = (c: number) => LEFT + (c * (W - LEFT - RIGHT - NODE_W)) / (cols - 1);
  const placed = new Map<string, Placed>();

  // the leaves, top to bottom, a wider gap where the group changes
  let y = TOP;
  last.forEach((n, i) => {
    if (i > 0) y += parent.get(n.id) === parent.get(last[i - 1].id) ? GAP_LEAF : GAP_GROUP;
    const h = Math.max(n.value * k, 1.5), slot = Math.max(n.value * k, minSlot(n));
    placed.set(n.id, { ...n, x: colX(cols - 1), y: y + (slot - h) / 2, h, slot });
    y += slot;
  });
  // the columns before, right to left: each node level with the first node it feeds, below its neighbour above
  for (let c = cols - 2; c >= 0; c--) {
    let next = TOP;
    for (const n of nodes.filter((m) => m.column === c)) {
      const to = links.filter((l) => l.source === n.id).map((l) => placed.get(l.target)?.y ?? TOP);
      const top = Math.max(next, to.length ? Math.min(...to) : TOP);
      const h = Math.max(n.value * k, 1.5);
      placed.set(n.id, { ...n, x: colX(c), y: top, h, slot: h });
      next = top + Math.max(h, minSlot(n)) + GAP;
    }
  }

  // ports: a node's outgoing bands stacked in the order of their targets, its incoming ones in that of their sources
  const outY = new Map<string, number>(), inY = new Map<string, number>();
  const yOf = (id: string) => placed.get(id)!.y;
  const inPos = new Map<FlowLink, number>();
  for (const l of [...links].sort((a, b) => yOf(a.source) - yOf(b.source))) {
    const at = inY.get(l.target) ?? yOf(l.target);
    inPos.set(l, at);
    inY.set(l.target, at + l.value * k);
  }
  const bands: Band[] = [];
  for (const l of [...links].sort((a, b) => yOf(a.target) - yOf(b.target))) {
    const s = placed.get(l.source)!, t = placed.get(l.target)!;
    const w = Math.max(l.value * k, 1);
    const sy = outY.get(s.id) ?? s.y;
    outY.set(s.id, sy + l.value * k);
    const ty = inPos.get(l)!;
    const x0 = s.x + NODE_W, x1 = t.x, mx = (x0 + x1) / 2;
    const d = `M${x0},${sy}C${mx},${sy} ${mx},${ty} ${x1},${ty}L${x1},${ty + w}C${mx},${ty + w} ${mx},${sy + w} ${x0},${sy + w}Z`;
    bands.push({ ...l, d });
  }
  const height = Math.ceil(Math.max(...[...placed.values()].map((n) => n.y + Math.max(n.slot, minSlot(n)))) + TOP);
  return { nodes: [...placed.values()], bands, height, cols };
}

function nodeTitle(n: Placed) {
  const lines = [`${nameOf(n)}: ${fmt(n.value)} datasets`];
  if (n.sub) lines.push(n.sub);
  if (n.note) lines.push(n.note);
  if (n.breakdown) lines.push(...n.breakdown.map(([k, v]) => `  ${k} ${fmt(v)}`));
  return lines.join('\n');
}

// fumadocs heading ids (github-slugger) of the sections in content/docs/guide/aggregate-sources.mdx
const SECTION_HEADING: Record<string, string> = {
  cities: 'cities-and-urban-photomeshes', buildings: 'buildings', heritage: 'heritage', pointclouds: 'point-clouds',
  splats: 'splats', vendor: 'vendor-demos', restricted: 'restricted', small: 'small-scans',
};
/** Where a node links to on the page, or null (world-small, world-large, opendata and the other vendors have no place). */
function targetOf(n: FlowNode): string | null {
  if (n.id === 'open' || n.id === 'non-open') return n.id;              // the "## Open" and "## Non-open" headings
  if (n.id.startsWith('section:')) return SECTION_HEADING[n.id.slice(8)] ?? null;
  if (n.id === 'esri') return 'set-esri-sites';
  if (n.id.startsWith('vendor:')) return n.id === 'vendor:others' ? null : SECTION_HEADING.vendor;
  if (n.id === 'world-small' || n.id === 'world-large' || n.id === 'opendata') return null;   // no row of their own
  return n.set ? `set-${n.id}` : null;
}

const byId = new Map((flow.nodes as FlowNode[]).map((n) => [n.id, n]));

export function AggregateSetsSankey() {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(860);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(Math.min(MAX_W, Math.max(MIN_W, e.contentRect.width)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { nodes, bands, height, cols } = useMemo(() => layout(flow.nodes as FlowNode[], flow.links as FlowLink[], W), [W]);
  const [hover, setHover] = useState<string | null>(null);
  const lit = (b: Band) => !hover || b.source === hover || b.target === hover;
  const t = flow.totals;
  const scroll = useSideScroll(box, W);

  return (
    <figure className="sankey not-prose my-6 min-w-0 max-w-full">
      <div className="relative">
      <div ref={box} className="sankey-scroll overflow-x-auto rounded-lg border border-fd-border bg-fd-card p-2">
        <svg viewBox={`0 0 ${W} ${height}`} width={W} height={height} style={{ display: 'block' }} role="group"
          aria-label={`Sankey diagram: world-all (${fmt(t['world-all'])}) splits into world-small (${fmt(t['world-small'])}), world-large (${fmt(t['world-large'])}), flai (${fmt(t.flai)}), lidar-usa (${fmt(t['lidar-usa'] ?? 0)}) lidar-usa-regional (${fmt(t['lidar-usa-regional'] ?? 0)}) and the regional lidar of the other sets (${fmt(t.regional ?? 0)}). The two halves send ${fmt(t.open)} datasets to open, ${fmt(t['licence-unknown'] ?? 0)} to licence-unknown and ${fmt(t['non-open'])} to non-open, which split into thematic groups, then into leaf sets.`}>
          <g>
            {bands.map((b) => (
              <path key={`${b.source}>${b.target}`} d={b.d} fill={COLOR[b.group] ?? COLOR.world}
                style={{ fillOpacity: lit(b) ? (hover ? 'var(--sk-band-hover)' : 'var(--sk-band)') : 'var(--sk-band-dim)', transition: 'fill-opacity 120ms' }}>
                <title>{`${nameOf(byId.get(b.source)!)} → ${nameOf(byId.get(b.target)!)}: ${fmt(b.value)} datasets`}</title>
              </path>
            ))}
          </g>
          <g>
            {nodes.map((n) => {
              const first = n.column === 0, end = n.column === cols - 1 || n.group === 'extra';
              const cy = n.y + n.h / 2;
              const tx = first ? n.x - 6 : n.x + NODE_W + 6;
              const anchor = first ? 'end' : 'start';
              const halo = { paintOrder: 'stroke', stroke: 'var(--color-fd-card)', strokeWidth: end ? 0 : 4, strokeLinejoin: 'round' } as const;
              const hitH = Math.max(n.slot, n.sub ? SUB_SLOT : MIN_SLOT);
              const target = targetOf(n);
              const inner = (
                <>
                  <title>{nodeTitle(n)}</title>
                  {/* a wider invisible target, so a thin node is easy to hover */}
                  <rect x={first ? 0 : n.x - 4} y={cy - hitH / 2 + (n.sub ? 7 : 0)} width={first ? n.x + NODE_W : NODE_W + 110} height={hitH} fill="transparent" />
                  <rect className="sk-bar" x={n.x} y={n.y} width={NODE_W} height={n.h} rx={2} fill={COLOR[n.group] ?? COLOR.world} />
                  <text className="sk-label" x={tx} y={first ? cy - 7 : cy} dy="0.35em" textAnchor={anchor} fontSize={12} style={{ fill: 'var(--color-fd-foreground)', ...halo }}>
                    <tspan className="sk-name" fontWeight={n.column < cols - 1 ? 600 : 400}
                      style={{ fontStyle: n.id === 'non-open' ? 'italic' : undefined, fontFamily: n.set ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' : undefined, fontSize: n.set ? 11.5 : undefined }}>
                      {nameOf(n)}
                    </tspan>
                    {/* the first column's label has no room beside its name: the count goes below */}
                    <tspan x={first ? tx : undefined} dx={first ? 0 : 5} dy={first ? '1.25em' : undefined} style={{ fill: 'var(--color-fd-muted-foreground)' }}>{fmt(n.value)}</tspan>
                  </text>
                  {n.sub && (
                    <text x={tx} y={cy + 14} dy="0.35em" textAnchor={anchor} fontSize={11} style={{ fill: 'var(--color-fd-muted-foreground)', ...halo }}>{n.sub}</text>
                  )}
                </>
              );
              const events = { onMouseEnter: () => setHover(n.id), onMouseLeave: () => setHover(null) };
              const cls = `sk-node${hover === n.id ? ' sk-hover' : ''}`;
              return target ? (
                <a key={n.id} href={`#${target}`} className={`${cls} sk-link`} {...events} onFocus={() => setHover(n.id)} onBlur={() => setHover(null)}>{inner}</a>
              ) : (
                <g key={n.id} className={cls} {...events}>{inner}</g>
              );
            })}
          </g>
        </svg>
      </div>
      <SideScrollFade show={scroll.more} className="inset-y-px right-px rounded-r-lg" />
      </div>
      <figcaption className="mt-2 text-sm text-fd-muted-foreground">
        Band width = number of datasets. Hover a set or a band for its count, click a set or a group to jump to it.{' '}
        <span style={{ color: COLOR.open }}>■</span> open{' '}
        <span style={{ color: COLOR.unknown }}>■</span> licence unknown{' '}
        <span style={{ color: COLOR['non-open'] }}>■</span> non-open{' '}
        <span style={{ color: COLOR.extra }}>■</span> world-all only{' '}
        {scroll.wide ? <span className="whitespace-nowrap">· Scroll sideways for the leaves.</span> : null}
      </figcaption>
    </figure>
  );
}
