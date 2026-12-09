'use client';
/**
 * Sankey diagram of the aggregate sets: which source set feeds which composite set, link width = datasets.
 * Data: public/data/aggregate-sets-flow.json, written by scripts/aggregate-sets-flow.mjs from the committed sets.
 * A small layout of its own (columns, node heights proportional to counts, cubic bands): no d3-sankey dependency.
 */
import { useMemo, useState } from 'react';
import flow from '../../public/data/aggregate-sets-flow.json';

type FlowNode = { id: string; column: number; value: number; group: string; note?: string; breakdown?: [string, number][] };
type FlowLink = { source: string; target: string; value: number; group: string };

const W = 860;              // viewBox width
const COL_H = 440;          // height of the tallest column
const NODE_W = 12;
const MIN_SLOT = 15;        // a small source set still gets a line of its own for its label
const GAP0 = 3;             // between source sets
const GAP = 22;             // between composite sets
const LEFT = 180, RIGHT = 120, TOP = 8;

const COLORS: Record<string, string> = { open: '#14b8a6', 'non-open': '#f59e0b', extra: '#8b5cf6', world: '#64748b' };
const fmt = (n: number) => n.toLocaleString('en-US');

type Placed = FlowNode & { x: number; y: number; h: number; slot: number };
type Band = FlowLink & { d: string; sy: number; ty: number; w: number };

function layout(nodes: FlowNode[], links: FlowLink[]) {
  const cols = Math.max(...nodes.map((n) => n.column)) + 1;
  const col0 = nodes.filter((n) => n.column === 0);
  // scale k: sum(max(v·k, MIN_SLOT)) + gaps = COL_H, by bisection
  const fill = (k: number) => col0.reduce((s, n) => s + Math.max(n.value * k, MIN_SLOT), 0) + GAP0 * (col0.length - 1);
  let lo = 0, hi = COL_H / Math.max(1, col0.reduce((s, n) => s + n.value, 0));
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fill(mid) > COL_H) hi = mid; else lo = mid; }
  const k = lo;
  const colX = (c: number) => LEFT + (c * (W - LEFT - RIGHT - NODE_W)) / (cols - 1);

  const placed = new Map<string, Placed>();
  let y = TOP;
  for (const n of col0) {
    const h = Math.max(n.value * k, 1.5), slot = Math.max(n.value * k, MIN_SLOT);
    placed.set(n.id, { ...n, x: colX(0), y: y + (slot - h) / 2, h, slot });
    y += slot + GAP0;
  }
  // later columns: in order, each node no higher than the first node that feeds it, nor than its neighbour above
  for (let c = 1; c < cols; c++) {
    let next = TOP;
    for (const n of nodes.filter((m) => m.column === c)) {
      const from = links.filter((l) => l.target === n.id).map((l) => placed.get(l.source)?.y ?? TOP);
      const top = Math.max(next, from.length ? Math.min(...from) : TOP);
      const h = Math.max(n.value * k, 1.5);
      placed.set(n.id, { ...n, x: colX(c), y: top, h, slot: h });
      next = top + h + GAP;
    }
  }

  // ports: a node's outgoing bands stacked by their target's height, incoming ones by their source's
  const outY = new Map<string, number>(), inY = new Map<string, number>();
  const order = (a: number, b: number) => a - b;
  const bands: Band[] = [];
  const sorted = [...links].sort((a, b) => order(placed.get(a.target)!.y, placed.get(b.target)!.y) || order(placed.get(a.source)!.y, placed.get(b.source)!.y));
  const inOrder = [...links].sort((a, b) => order(placed.get(a.source)!.y, placed.get(b.source)!.y));
  const inPos = new Map<FlowLink, number>();
  for (const l of inOrder) {
    const t = placed.get(l.target)!;
    const w = l.value * k;
    const at = inY.get(t.id) ?? t.y;
    inPos.set(l, at);
    inY.set(t.id, at + w);
  }
  for (const l of sorted) {
    const s = placed.get(l.source)!, t = placed.get(l.target)!;
    const w = Math.max(l.value * k, 1);
    const sy = outY.get(s.id) ?? s.y;
    outY.set(s.id, sy + l.value * k);
    const ty = inPos.get(l)!;
    const x0 = s.x + NODE_W, x1 = t.x, mx = (x0 + x1) / 2;
    const d = `M${x0},${sy}C${mx},${sy} ${mx},${ty} ${x1},${ty}L${x1},${ty + w}C${mx},${ty + w} ${mx},${sy + w} ${x0},${sy + w}Z`;
    bands.push({ ...l, d, sy, ty, w });
  }
  const height = Math.ceil(Math.max(...[...placed.values()].map((n) => n.y + n.slot)) + TOP);
  return { nodes: [...placed.values()], bands, height };
}

function nodeTitle(n: Placed) {
  const lines = [`${n.id}: ${fmt(n.value)} datasets`];
  if (n.note) lines.push(n.note);
  if (n.breakdown) lines.push(...n.breakdown.map(([k, v]) => `  ${k} ${fmt(v)}`));
  return lines.join('\n');
}

export function AggregateSetsSankey() {
  const { nodes, bands, height } = useMemo(() => layout(flow.nodes as FlowNode[], flow.links as FlowLink[]), []);
  const [hover, setHover] = useState<string | null>(null);
  const lit = (b: Band) => !hover || b.source === hover || b.target === hover;

  return (
    <figure className="not-prose my-6">
      <div className="overflow-x-auto rounded-lg border border-fd-border bg-fd-card p-2">
        <svg viewBox={`0 0 ${W} ${height}`} width="100%" style={{ minWidth: 680, display: 'block' }} role="img"
          aria-label={`Sankey diagram: source sets feed open (${fmt(flow.totals.open)}) and non-open (${fmt(flow.totals['non-open'])}), which make world (${fmt(flow.totals.world)}), split into world-small (${fmt(flow.totals['world-small'])}) and world-large (${fmt(flow.totals['world-large'])}); with flai they make world-all (${fmt(flow.totals['world-all'])}).`}>
          <g>
            {bands.map((b) => (
              <path key={`${b.source}>${b.target}`} d={b.d} fill={COLORS[b.group] ?? COLORS.world}
                fillOpacity={lit(b) ? (hover ? 0.55 : 0.32) : 0.08} style={{ transition: 'fill-opacity 120ms' }}>
                <title>{`${b.source} → ${b.target}: ${fmt(b.value)} datasets`}</title>
              </path>
            ))}
          </g>
          <g>
            {nodes.map((n) => {
              const left = n.column === 0;
              const cy = n.y + n.h / 2;
              return (
                <g key={n.id} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} style={{ cursor: 'default' }}>
                  <title>{nodeTitle(n)}</title>
                  {/* a wider invisible target, so a thin node is easy to hover */}
                  <rect x={left ? 0 : n.x - 4} y={n.y + n.h / 2 - Math.max(n.slot, MIN_SLOT) / 2} width={left ? n.x + NODE_W : NODE_W + 100}
                    height={Math.max(n.slot, MIN_SLOT)} fill="transparent" />
                  <rect x={n.x} y={n.y} width={NODE_W} height={n.h} rx={2} fill={COLORS[n.group] ?? COLORS.world} />
                  <text x={left ? n.x - 6 : n.x + NODE_W + 6} y={cy} dy="0.35em" textAnchor={left ? 'end' : 'start'} fontSize={12}
                    style={{ fill: 'var(--color-fd-foreground)', paintOrder: 'stroke', stroke: 'var(--color-fd-card)', strokeWidth: left ? 0 : 4, strokeLinejoin: 'round' }}>
                    <tspan fontWeight={n.column > 0 ? 600 : 400} style={n.id === 'non-open' ? { fontStyle: 'italic' } : undefined}>{n.id}</tspan>
                    <tspan dx={5} style={{ fill: 'var(--color-fd-muted-foreground)' }}>{fmt(n.value)}</tspan>
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <figcaption className="mt-2 text-sm text-fd-muted-foreground">
        Band width = number of datasets. Hover a set or a band for its count.{' '}
        <span style={{ color: COLORS.open }}>■</span> open{' '}
        <span style={{ color: COLORS['non-open'] }}>■</span> non-open{' '}
        <span style={{ color: COLORS.extra }}>■</span> world-all only
      </figcaption>
    </figure>
  );
}
