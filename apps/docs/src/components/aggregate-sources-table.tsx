'use client';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';

// Every dataset of the aggregate sets as filterable tables, one per section of guide/aggregate-sources.mdx.
// After Terrain Viewer's research references tables (plain React, its sectioned twin, and the faceted filters of
// its tablecn twin): ~2,800 rows in memory, sort and filter are a useMemo, no table library. One filter bar
// (SourcesControls) drives every section's table (SourcesSection) through a small shared store, so the sections
// sit under real MDX headings. The view (search, filters, sort, columns) lives in the query string.
//
// Data: public/data/aggregate-sources.json, written by scripts/aggregate-sources-stats.mjs (manifest fields plus
// what the crawler read from each dataset's root and first leaf). Fetched once, after hydration.

type Content = {
  at?: string | null; level?: number | null; bytes?: number; kind?: string; error?: string;
  vertices?: number | null; triangles?: number | null; points?: number | null; splats?: number | null; features?: number;
  texture?: string | null; textureTypes?: string[]; compression?: string[]; colour?: string | null;
};
type Stats = {
  at: string; ok: boolean; error?: string; skipped?: string; via?: string; ms?: number;
  ver?: string | null; rootGE?: number | null; refine?: string | null; extensions?: string[]; tiling?: string;
  nodes?: number | null; leaves?: number | null; depth?: number | null; files?: number; unreadFiles?: number; unreadPages?: number;
  countKind?: string | null; depthKind?: string | null;
  layerType?: string | null; profile?: string | null; pages?: number; rootLod?: number; lodMetric?: string | null;
  points?: number | null; splats?: number | null; spacing?: number | null; span?: number | null; halfSize?: number | null;
  fileBytes?: number | null; hierarchyBytes?: number | null; encoding?: string | null; dataType?: string | null;
  pointFormat?: number; colour?: string | null; lodLevels?: number; chunks?: number; hierarchyPages?: number;
  content?: Content;
};
type Row = {
  id: string; set: string; open: boolean; access?: 'open' | 'unknown' | 'not-open' | 'blanket'; nc?: boolean; regional?: boolean; section: string; type: 'mesh' | 'pointcloud' | 'splat';
  name: string; format: string; url: string; country: string | null; provider: string | null; project: string | null;
  scene: string | null; date: string | null; licence: string | null; licenceClass: string; attribution: string | null;
  doi: string | null; lon: number | null; lat: number | null; radiusM: number | null; boundsGE: number | null;
  areaKm2: number | null; viewer: string | null; s: Stats | null;
};
type Data = { generatedAt: string; sets: { key: string; label: string; open: boolean; blanket?: boolean; section: string; count: number; unknown?: number; nc?: number; regional?: number }[]; rows: Row[] };

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// ---- data, loaded once ----------------------------------------------------------------------------------------------

let DATA: Data | null = null;
let loading: Promise<void> | null = null;
let loadError: string | null = null;
const dataListeners = new Set<() => void>();
function loadData() {
  loading ??= fetch(`${BASE}/data/aggregate-sources.json`)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((d: Data) => { DATA = d; })
    .catch((e) => { loadError = String(e?.message ?? e); })
    .finally(() => dataListeners.forEach((l) => l()));
  return loading;
}
function useData(): Data | null {
  const d = useSyncExternalStore((l) => { dataListeners.add(l); return () => { dataListeners.delete(l); }; }, () => DATA, () => null);
  useEffect(() => { loadData(); }, []);
  return d;
}

// ---- filters and columns --------------------------------------------------------------------------------------------

const FORMAT_LABEL: Record<string, string> = { '3dtiles': '3D Tiles', i3s: 'I3S', potree: 'Potree', copc: 'COPC', ept: 'EPT', sog: 'SOG', lcc2: 'LCC2' };
const TYPE_LABEL: Record<string, string> = { mesh: 'Mesh', pointcloud: 'Point cloud', splat: 'Splats' };

type FacetKey = 'format' | 'type' | 'licence' | 'set' | 'country' | 'provider' | 'access' | 'compression' | 'stats';
const FACETS: { key: FacetKey; title: string; value: (r: Row) => string[] }[] = [
  // three licence classes: open, licence unknown (an open set's entry whose source states no licence: out of `open`), not open
  { key: 'access', title: 'Open or not', value: (r) => [r.access === 'blanket' ? 'Open, regional lidar (world-all only)' : r.regional ? (r.open ? 'Open, regional lidar (open-regional, world-all)' : 'Regional lidar (world-all only)') : r.access === 'unknown' ? 'Licence unknown' : r.open ? 'Open' : r.nc ? 'Non-commercial or no-derivatives (CC)' : 'Vendor or restricted'] },
  { key: 'type', title: 'Asset type', value: (r) => [TYPE_LABEL[r.type] ?? r.type] },
  { key: 'format', title: 'Format', value: (r) => [FORMAT_LABEL[r.format] ?? r.format] },
  { key: 'licence', title: 'Licence', value: (r) => [r.licenceClass] },
  { key: 'set', title: 'Set', value: (r) => [r.set] },
  { key: 'country', title: 'Country', value: (r) => [r.country ?? '—'] },
  { key: 'provider', title: 'Provider', value: (r) => [r.provider ?? '—'] },
  { key: 'compression', title: 'Compression', value: (r) => (r.s?.content?.compression?.length ? r.s.content.compression : ['none read']) },
  { key: 'stats', title: 'Stats', value: (r) => [!r.s ? 'no stats' : r.s.ok ? 'read' : r.s.skipped ? 'skipped' : 'failed'] },
];

type SortKey = 'name' | 'set' | 'format' | 'country' | 'points' | 'triangles' | 'nodes' | 'depth' | 'rootGE' | 'area' | 'size' | 'texture' | 'date';
type Sort = { key: SortKey; dir: 'asc' | 'desc' } | null;

const COLUMNS: { key: string; title: string; tip?: string; sort?: SortKey; off?: boolean; right?: boolean }[] = [
  { key: 'name', title: 'Dataset', sort: 'name' },
  { key: 'format', title: 'Format', sort: 'format' },
  { key: 'country', title: 'Country', sort: 'country' },
  { key: 'licence', title: 'Licence' },
  { key: 'size', title: 'Size', tip: 'Dataset total where the format gives it: points or splats; file size of a COPC file or a Potree octree.bin', sort: 'size', right: true },
  { key: 'tree', title: 'Nodes · leaves · depth', tip: 'Exact where the whole hierarchy was read; ≥ where only part of it was (a lower bound); ~ estimated; depth "declared" by the format or along the first branch', sort: 'nodes', right: true },
  { key: 'rootGE', title: 'Root error', tip: 'The root geometric error of a 3D Tiles tileset, in metres; for I3S the root node lodThreshold', sort: 'rootGE', right: true },
  { key: 'content', title: 'First leaf content', tip: 'The first leaf down the first branch (or the root content where noted): vertices, triangles, points or splats, largest texture, compression', sort: 'triangles' },
  { key: 'detail', title: 'Format details', tip: 'Potree root spacing and points; COPC points and spacing; I3S layer type, version and node count; EPT points and span' },
  { key: 'area', title: 'Area km²', tip: 'Footprint area from the baked bounds', sort: 'area', right: true },
  { key: 'centre', title: 'Centre', tip: 'Longitude, latitude of the bounding sphere centre' },
  { key: 'open', title: 'Viewer' },
  { key: 'set', title: 'Set', sort: 'set', off: true },
  { key: 'provider', title: 'Provider', off: true },
  { key: 'date', title: 'Date', sort: 'date', off: true },
  { key: 'licenceText', title: 'Licence text', off: true },
  { key: 'status', title: 'Crawl', off: true },
];
const COLUMN_KEYS = new Set(COLUMNS.map((c) => c.key));
const DEFAULT_SHOWN = COLUMNS.filter((c) => !c.off).map((c) => c.key);

// ---- shared store, mirrored in the URL ------------------------------------------------------------------------------

type State = { q: string; sort: Sort; facets: Partial<Record<FacetKey, string[]>>; shown: string[] };
const initial = (): State => ({ q: '', sort: null, facets: {}, shown: DEFAULT_SHOWN });
const SERVER_STATE = initial();

function readUrl(): State {
  const s = initial();
  const p = new URLSearchParams(window.location.search);
  s.q = p.get('q') ?? '';
  const [k, d] = (p.get('sort') ?? '').split(':');
  if (k) s.sort = { key: k as SortKey, dir: d === 'desc' ? 'desc' : 'asc' };
  for (const f of FACETS) { const v = p.get(f.key)?.split('|').filter(Boolean); if (v?.length) s.facets[f.key] = v; }
  const cols = p.get('columns')?.split(',').filter((c) => COLUMN_KEYS.has(c));
  if (cols?.length) s.shown = cols;
  return s;
}
function writeUrl(s: State) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.sort) p.set('sort', `${s.sort.key}:${s.sort.dir}`);
  for (const f of FACETS) { const v = s.facets[f.key]; if (v?.length) p.set(f.key, v.join('|')); }
  if (s.shown.join(',') !== DEFAULT_SHOWN.join(',')) p.set('columns', s.shown.join(','));
  const qs = p.toString();
  window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : '') + window.location.hash);
}

let STATE: State = SERVER_STATE;
let fromUrl = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function set(patch: Partial<State>) { STATE = { ...STATE, ...patch }; writeUrl(STATE); emit(); }
function useTableState(): State {
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => STATE, () => SERVER_STATE);
  useEffect(() => { if (fromUrl) return; fromUrl = true; STATE = readUrl(); emit(); }, []);
  return s;
}

const hayCache = new WeakMap<Row, string>();
const hay = (r: Row) => {
  let h = hayCache.get(r);
  if (h == null) hayCache.set(r, h = [r.name, r.scene, r.project, r.provider, r.country, r.set, r.format, r.licence, r.date, r.s?.layerType].join(' ').toLowerCase());
  return h;
};
/** Rows passing every filter, except the facet `skip` (for that facet's own counts). */
function filtered(rows: Row[], s: State, skip?: FacetKey): Row[] {
  const needle = s.q.trim().toLowerCase();
  const active = FACETS.filter((f) => f.key !== skip && s.facets[f.key]?.length);
  return rows.filter((r) => {
    if (needle && !hay(r).includes(needle)) return false;
    for (const f of active) { const want = s.facets[f.key]!; if (!f.value(r).some((v) => want.includes(v))) return false; }
    return true;
  });
}

// ---- formatting -----------------------------------------------------------------------------------------------------

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
const CHIP = 'rounded-full border px-2 py-0.5 text-xs transition-colors';
const chip = (on: boolean) => `${CHIP} ${on ? 'border-fd-primary bg-fd-primary/10 text-fd-primary' : 'border-fd-border text-fd-muted-foreground hover:bg-fd-accent'}`;
const LINK = 'whitespace-nowrap rounded border border-fd-border px-1.5 py-0.5 text-xs no-underline hover:bg-fd-accent';
const MUTED = 'text-fd-muted-foreground';
const NONE = <span className={MUTED}>—</span>;

function num(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '';
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toFixed(a >= 1e10 ? 0 : 1)} G`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)} M`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(0)} k`;
  return n.toLocaleString('en-US', { maximumFractionDigits: a < 10 ? 2 : a < 100 ? 1 : 0 });
}
function bytes(n: number | null | undefined): string {
  if (!n) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, v = n;
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
}
const texPixels = (t?: string | null) => { if (!t) return 0; const [w, h] = t.split('×').map(Number); return (w || 0) * (h || 0); };
const totalOf = (r: Row) => r.s?.points ?? r.s?.splats ?? null;
const sizeOf = (r: Row) => totalOf(r) ?? (r.s?.fileBytes ? r.s.fileBytes / 30 : null); // rough: about 30 bytes a point
const contentCount = (c?: Content) => c?.triangles ?? c?.points ?? c?.splats ?? c?.vertices ?? null;

const SORTERS: Record<SortKey, (r: Row) => number | string | null> = {
  name: (r) => r.name.toLowerCase(), set: (r) => r.set, format: (r) => r.format, country: (r) => r.country, date: (r) => r.date,
  points: (r) => totalOf(r), size: sizeOf, triangles: (r) => contentCount(r.s?.content), nodes: (r) => r.s?.nodes ?? null,
  depth: (r) => r.s?.depth ?? null, rootGE: (r) => r.s?.rootGE ?? r.boundsGE, area: (r) => r.areaKm2, texture: (r) => texPixels(r.s?.content?.texture),
};
function sortRows(rows: Row[], sort: Sort): Row[] {
  if (!sort) return rows;
  const f = SORTERS[sort.key], dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = f(a), y = f(b);
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;   // empty last, either way
    if (y == null || y === '') return -1;
    return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)));
  });
}

const csvCell = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function exportCsv(rows: Row[], name: string) {
  const head = ['Set', 'Name', 'Format', 'Type', 'Country', 'Provider', 'Licence class', 'Licence', 'Date', 'URL', 'Viewer', 'Lon', 'Lat', 'Area km2',
    'Points or splats', 'File bytes', 'Nodes', 'Leaves', 'Depth', 'Count kind', 'Root GE', 'Version', 'Layer type', 'Spacing', 'Span',
    'Leaf vertices', 'Leaf triangles', 'Leaf points', 'Leaf splats', 'Texture', 'Compression', 'Crawl'];
  const body = rows.map((r) => {
    const s = r.s, c = s?.content;
    return [r.set, r.name, r.format, r.type, r.country, r.provider, r.licenceClass, r.licence, r.date, r.url, r.viewer, r.lon, r.lat, r.areaKm2,
      totalOf(r), s?.fileBytes, s?.nodes, s?.leaves, s?.depth, s?.countKind, s?.rootGE, s?.ver, s?.layerType, s?.spacing, s?.span,
      c?.vertices, c?.triangles, c?.points, c?.splats, c?.texture, c?.compression?.join(' '), !s ? '' : s.ok ? 'read' : s.skipped ?? s.error,
    ].map(csvCell).join(',');
  });
  const url = URL.createObjectURL(new Blob([head.join(',') + '\n' + body.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `3dtiled-aggregate-sources${name ? '-' + name : ''}.csv`; a.click();
  URL.revokeObjectURL(url);
}

// ---- faceted filter -------------------------------------------------------------------------------------------------

function FacetFilter({ facet, rows, s }: { facet: (typeof FACETS)[number]; rows: Row[]; s: State }) {
  const [find, setFind] = useState('');
  const selected = useMemo(() => s.facets[facet.key] ?? [], [s.facets, facet.key]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtered(rows, s, facet.key)) for (const v of facet.value(r)) m.set(v, (m.get(v) ?? 0) + 1);
    for (const v of selected) if (!m.has(v)) m.set(v, 0);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows, s, facet, selected]);
  const shown = find ? counts.filter(([v]) => v.toLowerCase().includes(find.toLowerCase())) : counts;
  const toggle = (v: string) => {
    const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v];
    set({ facets: { ...s.facets, [facet.key]: next } });
  };
  return (
    <details className="relative">
      <summary className={`${chip(selected.length > 0)} list-none whitespace-nowrap border-dashed`}>
        + {facet.title}{selected.length ? <span className="ml-1 font-medium">{selected.length > 2 ? `${selected.length} selected` : selected.join(', ')}</span> : null}
      </summary>
      <div className="absolute left-0 top-7 z-30 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-md border border-fd-border bg-fd-popover p-2 text-sm shadow-lg">
        {counts.length > 8 ? (
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={facet.title}
            className="h-8 rounded-md border border-fd-border bg-fd-background px-2 text-sm outline-none focus:border-fd-primary" />
        ) : null}
        <div className="max-h-64 overflow-y-auto">
          {shown.map(([v, n]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-fd-accent">
              <input type="checkbox" checked={selected.includes(v)} onChange={() => toggle(v)} className="accent-fd-primary" />
              <span className="min-w-0 flex-1 truncate" title={v}>{v}</span>
              <span className={`text-xs tabular-nums ${MUTED}`}>{n}</span>
            </label>
          ))}
          {shown.length === 0 ? <p className={`px-1.5 py-1 text-xs ${MUTED}`}>No value.</p> : null}
        </div>
        {selected.length ? <button type="button" className="text-left text-xs underline" onClick={() => set({ facets: { ...s.facets, [facet.key]: [] } })}>Clear</button> : null}
      </div>
    </details>
  );
}

// ---- the filter bar -------------------------------------------------------------------------------------------------

/** The filter bar, once on top of the page. Its filters apply to every section's table. */
export function SourcesControls() {
  const data = useData();
  const s = useTableState();
  // its height, for the scroll margin of the page's anchors (global.css): a jump from the Sankey lands below the bar
  const barRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--sources-bar-h', `${el.offsetHeight}px`);
    measure();   // now, before SourcesSummary's effect scrolls to a #set- row
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty('--sources-bar-h'); };
  }, []);
  if (!data) return <p className={`text-sm ${MUTED}`}>{loadError ? `Could not load the table data (${loadError}).` : 'Loading the sources table…'}</p>;
  const rows = filtered(data.rows, s);
  const any = Boolean(s.q || Object.values(s.facets).some((v) => v?.length));
  const read = data.rows.filter((r) => r.s?.ok).length;
  return (
    <div ref={barRef} className="sources-controls not-prose z-20 sm:sticky sm:top-[var(--fd-nav-height,3.5rem)] flex flex-col gap-2 rounded-lg border border-fd-border bg-fd-card p-3 text-sm shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" value={s.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search names, places, providers…"
          className="h-8 min-w-0 flex-1 basis-48 rounded-md border border-fd-border bg-fd-background px-2 text-sm outline-none focus:border-fd-primary" />
        <button type="button" onClick={() => exportCsv(sortRows(rows, s.sort), '')} className={chip(false)}>Export CSV</button>
        <button type="button" disabled={!any} onClick={() => set({ q: '', facets: {} })} className={`${chip(false)} disabled:opacity-40`}>Clear filters</button>
        <span className={`ml-auto text-xs tabular-nums ${MUTED}`}>{rows.length.toLocaleString('en-US')} of {data.rows.length.toLocaleString('en-US')} datasets</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {FACETS.map((f) => <FacetFilter key={f.key} facet={f} rows={data.rows} s={s} />)}
        <details className="relative">
          <summary className={`${chip(false)} list-none whitespace-nowrap`}>Columns</summary>
          <div className="absolute right-0 top-7 z-30 flex w-56 flex-col rounded-md border border-fd-border bg-fd-popover p-2 shadow-lg sm:left-0 sm:right-auto">
            {COLUMNS.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-fd-accent">
                <input type="checkbox" checked={s.shown.includes(c.key)} className="accent-fd-primary"
                  onChange={() => set({ shown: s.shown.includes(c.key) ? s.shown.filter((x) => x !== c.key) : COLUMNS.map((x) => x.key).filter((k) => k === c.key || s.shown.includes(k)) })} />
                {c.title}
              </label>
            ))}
          </div>
        </details>
      </div>
      <p className={`text-xs ${MUTED}`}>Stats read for {read.toLocaleString('en-US')} datasets, crawled {data.generatedAt.slice(0, 10)}.</p>
    </div>
  );
}

// ---- cells ----------------------------------------------------------------------------------------------------------

const kindMark = (k?: string | null) => (k === 'partial' ? '≥ ' : k === 'estimate' ? '~ ' : '');
function treeCell(s: Stats | null): ReactNode {
  if (!s?.ok) return NONE;
  const parts: string[] = [];
  const m = kindMark(s.countKind);
  if (s.nodes != null) parts.push(`${m}${num(s.nodes)}`);
  if (s.leaves != null) parts.push(`${m}${num(s.leaves)}`);
  const tip = [
    s.countKind === 'partial' ? `Counted in ${s.files ?? s.hierarchyPages ?? '?'} files or pages; ${s.unreadFiles ?? s.unreadPages ?? '?'} more not read` : '',
    s.countKind === 'estimate' ? 'Nodes estimated from the size of hierarchy.bin (22 bytes a node)' : '',
    s.countKind === 'nodes only' ? `Nodes counted from the node pages (${s.pages} pages); leaves not counted (more than 16 pages)` : '',
    s.countKind === 'implicit' ? `Implicit tiling (${s.tiling}): nodes not counted, depth from availableLevels` : '',
    s.countKind === 'legacy' ? 'I3S without node pages: not counted' : '',
    s.depth != null ? `Depth ${s.depth} (${s.depthKind ?? ''})` : '',
  ].filter(Boolean).join('. ');
  if (!parts.length && s.depth == null) return <span className={`text-xs ${MUTED}`} title={tip}>n/a</span>;
  const depth = s.depth != null ? `${s.depthKind === 'first branch' || s.depthKind === 'partial' ? '≥' : ''}${s.depth}` : '';
  return (
    <span className="whitespace-nowrap tabular-nums" title={tip}>
      {parts.join(' · ') || <span className={MUTED}>n/a</span>}
      {depth ? <span className={MUTED}> · d{depth}{s.depthKind === 'declared' ? '*' : ''}</span> : null}
    </span>
  );
}
function contentCell(s: Stats | null): ReactNode {
  const c = s?.content;
  if (!s?.ok || !c) return NONE;
  if (c.error) return <span className={`text-xs ${MUTED}`} title={c.error}>unreadable</span>;
  const counts = [
    c.triangles ? `${num(c.triangles)} tris` : c.vertices ? `${num(c.vertices)} verts` : '',
    c.points ? `${num(c.points)} pts` : '', c.splats ? `${num(c.splats)} splats` : '',
  ].filter(Boolean).join(', ');
  const tags = [...(c.compression ?? []), ...(c.textureTypes ?? []).filter((t) => !(c.compression ?? []).includes(t))];
  const where = c.at === 'root' ? 'root content' : c.at === 'leaf' ? `leaf${c.level != null ? ` at level ${c.level}` : ''}` : c.at ?? '';
  return (
    <span className="block min-w-[9rem] max-w-[15rem] text-xs" title={[where, c.kind, c.bytes ? bytes(c.bytes) : '', c.vertices ? `${c.vertices.toLocaleString('en-US')} vertices` : ''].filter(Boolean).join(' · ')}>
      <span className="tabular-nums">{counts || (c.kind && c.kind !== 'unknown' ? c.kind : '')}</span>
      {c.texture ? <span className={MUTED}> · {c.texture}</span> : null}
      {tags.length ? <span className="mt-0.5 flex flex-wrap gap-1">{tags.map((t) => <span key={t} className="rounded bg-fd-secondary px-1 text-[11px]">{t}</span>)}</span> : null}
    </span>
  );
}
function detailCell(r: Row): ReactNode {
  const s = r.s;
  if (!s?.ok) return NONE;
  const bits: string[] = [];
  switch (r.format) {
    case 'potree': bits.push(`Potree ${s.ver ?? ''}`.trim()); if (s.spacing != null) bits.push(`spacing ${num(s.spacing)} m`); if (s.encoding && s.encoding !== 'DEFAULT') bits.push(s.encoding); break;
    case 'copc': bits.push(s.ver ?? 'COPC'); if (s.spacing != null) bits.push(`spacing ${num(s.spacing)} m`); if (s.colour) bits.push(s.colour); break;
    case 'ept': bits.push(`EPT ${s.ver ?? ''}`.trim()); if (s.span != null) bits.push(`span ${s.span}`); if (s.dataType) bits.push(s.dataType); break;
    case 'i3s': bits.push(`${s.layerType ?? 'I3S'} ${s.ver ? 'v' + s.ver : ''}`.trim()); if (s.lodMetric) bits.push(s.lodMetric.replace('maxScreenThreshold', 'max screen threshold ')); break;
    case 'sog': bits.push(`${s.lodLevels ?? '?'} LoD levels`, `${s.chunks ?? '?'} chunks`); break;
    case 'lcc2': bits.push(s.ver ?? 'LCC2', `${s.lodLevels ?? '?'} LoD levels`, `${s.chunks ?? '?'} chunks`); break;
    default: bits.push(`3D Tiles ${s.ver ?? ''}`.trim()); if (s.refine) bits.push(s.refine.toLowerCase()); if (s.tiling) bits.push(s.tiling);
      for (const x of s.extensions ?? []) if (/gaussian|implicit|metadata|content_gltf/i.test(x)) bits.push(x.replace(/^(3DTILES_|KHR_)/, ''));
  }
  return <span className="block min-w-[8rem] max-w-[14rem] text-xs">{bits.join(' · ')}</span>;
}
function sizeCell(r: Row): ReactNode {
  const s = r.s, total = totalOf(r);
  if (!total && !s?.fileBytes) return NONE;
  return (
    <span className="whitespace-nowrap text-xs tabular-nums">
      {total ? `${num(total)} ${s?.splats ? 'splats' : 'pts'}` : ''}
      {s?.fileBytes ? <span className={`block ${MUTED}`}>{bytes(s.fileBytes)}</span> : null}
    </span>
  );
}

function cell(r: Row, key: string): ReactNode {
  const s = r.s;
  switch (key) {
    case 'name': return (
      <span className="block min-w-[12rem] max-w-[20rem]">
        <a href={r.url} {...ext} className="font-medium" title={r.url}>{r.name}</a>
        <span className={`block text-xs ${MUTED}`}>{[r.scene !== r.name ? r.scene : null, r.date].filter(Boolean).join(' · ')}</span>
      </span>
    );
    case 'format': return <span className="whitespace-nowrap text-xs">{FORMAT_LABEL[r.format] ?? r.format}<span className={`block ${MUTED}`}>{TYPE_LABEL[r.type]}</span></span>;
    case 'country': return <span className="text-xs">{r.country ?? '—'}</span>;
    case 'licence': return <span className="block whitespace-nowrap text-xs" title={r.licence ?? ''}>{r.licenceClass}</span>;
    case 'licenceText': return <span className="block min-w-[12rem] max-w-[22rem] text-xs">{r.licence ?? '—'}</span>;
    case 'size': return sizeCell(r);
    case 'tree': return treeCell(s);
    case 'rootGE': {
      const v = s?.rootGE;
      if (v != null) return <span className="text-xs tabular-nums">{num(v)}</span>;
      if (s?.rootLod != null) return <span className={`text-xs tabular-nums ${MUTED}`} title="I3S root node lodThreshold">{num(s.rootLod)}</span>;
      return NONE;
    }
    case 'content': return contentCell(s);
    case 'detail': return detailCell(r);
    case 'area': return r.areaKm2 != null ? <span className="text-xs tabular-nums">{num(r.areaKm2)}</span> : NONE;
    case 'centre': return r.lon != null && r.lat != null ? <span className="whitespace-nowrap text-xs tabular-nums">{r.lon.toFixed(3)}, {r.lat.toFixed(3)}</span> : NONE;
    case 'open': return r.viewer ? <a href={r.viewer} {...ext} className={LINK} title="Open this dataset alone in the 3dtiled demo viewer">Open ↗</a> : NONE;
    case 'set': return <code className="text-xs">{r.set}</code>;
    case 'provider': return <span className="block max-w-[12rem] text-xs">{r.provider ?? '—'}</span>;
    case 'date': return <span className="text-xs tabular-nums">{r.date ?? '—'}</span>;
    case 'status': return !s ? <span className={`text-xs ${MUTED}`}>no stats</span>
      : s.ok ? <span className="text-xs">read{s.via ? ` (${s.via})` : ''}</span>
        : <span className={`block max-w-[12rem] text-xs ${MUTED}`}>{s.skipped ? `skipped: ${s.skipped}` : `failed: ${s.error}`}</span>;
  }
  return null;
}

// ---- one section's table --------------------------------------------------------------------------------------------

export const SECTIONS: Record<string, string> = {
  cities: 'Cities and urban photomeshes', buildings: 'Buildings', heritage: 'Heritage', pointclouds: 'Point clouds',
  splats: 'Splats', disasters: 'Disasters', vendor: 'Vendor demos', restricted: 'Restricted', small: 'Small scans',
};
const PAGE = 50;

/** The datasets of one section (`section`), or of some sets (`sets`, comma separated), under the shared filters. */
export function SourcesSection({ section, sets }: { section?: string; sets?: string }) {
  const data = useData();
  const s = useTableState();
  const [limit, setLimit] = useState(PAGE);
  const only = useMemo(() => (sets ? new Set(sets.split(',').map((x) => x.trim())) : null), [sets]);
  const mine = useMemo(() => (data?.rows ?? []).filter((r) => (section ? r.section === section : true) && (!only || only.has(r.set))), [data, section, only]);
  const view = useMemo(() => sortRows(filtered(mine, s), s.sort), [mine, s]);
  if (!data) return null;
  const visible = COLUMNS.filter((c) => s.shown.includes(c.key));
  const onHeader = (key: SortKey) => set({
    sort: s.sort?.key !== key ? { key, dir: ['name', 'set', 'format', 'country'].includes(key) ? 'asc' : 'desc' }
      : s.sort.dir === 'desc' ? { key, dir: 'asc' } : null,
  });
  const setsHere = [...new Set(mine.map((r) => r.set))];
  return (
    <div className="not-prose my-4 text-sm">
      <div className={`mb-1.5 flex flex-wrap items-center gap-2 text-xs ${MUTED}`}>
        <span className="tabular-nums">{view.length.toLocaleString('en-US')} of {mine.length.toLocaleString('en-US')}</span>
        <span>in {setsHere.map((k, i) => <span key={k}>{i ? ', ' : ''}<code>{k}</code></span>)}</span>
        <button type="button" onClick={() => exportCsv(view, section ?? sets ?? '')} className={`${chip(false)} ml-auto`}>CSV</button>
      </div>
      <div className="max-h-[75vh] overflow-auto rounded-lg border border-fd-border">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10">
            <tr className="bg-fd-card shadow-[0_1px_0_var(--color-fd-border)]">
              {visible.map((c) => (
                <th key={c.key} title={c.tip} className={`border-l border-fd-border bg-fd-card px-2 py-2 text-xs font-semibold first:border-l-0 ${c.right ? 'text-right' : ''}`}>
                  {c.sort ? (
                    <button type="button" onClick={() => onHeader(c.sort!)} className="inline-flex items-center gap-1 whitespace-nowrap">
                      {c.title}<span className={MUTED}>{s.sort?.key === c.sort ? (s.sort.dir === 'asc' ? '▲' : '▼') : ''}</span>
                    </button>
                  ) : <span className="whitespace-nowrap">{c.title}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.length === 0 ? (
              <tr><td colSpan={visible.length} className={`px-3 py-4 text-center ${MUTED}`}>No dataset in this section matches these filters.</td></tr>
            ) : null}
            {view.slice(0, limit).map((r) => (
              <tr key={r.id} className="border-t border-fd-border align-top hover:bg-fd-accent/30">
                {visible.map((c) => <td key={c.key} className={`border-l border-fd-border px-2 py-1.5 first:border-l-0 ${c.right ? 'text-right' : ''}`}>{cell(r, c.key)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {view.length > limit ? (
        <div className="mt-2 flex gap-2">
          <button type="button" className={chip(false)} onClick={() => setLimit(limit + PAGE * 4)}>Show {Math.min(PAGE * 4, view.length - limit)} more</button>
          <button type="button" className={chip(false)} onClick={() => setLimit(Infinity)}>Show all {view.length.toLocaleString('en-US')}</button>
        </div>
      ) : null}
    </div>
  );
}

/** Counts per set and section, for the page's summary table. */
export function SourcesSummary() {
  const data = useData();
  // a shared link to a set's row (#set-<key>, the Sankey's targets): the rows exist only once the data is in
  useEffect(() => {
    if (data && location.hash.startsWith('#set-')) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, [data]);
  if (!data) return null;
  const read = (k: string) => data.rows.filter((r) => r.set === k && r.s?.ok).length;
  const order = Object.keys(SECTIONS);
  // the lidar blankets (flai, lidar-usa, lidar-usa-regional: `blanket` on their set) are in world-all alone, the US ones
  // also in open-regional. small-scans is read like an open set (since 2026-12-24), and is the one that keeps entries
  // under other restricting terms: world alone takes those. An entry flagged `regional` (national or state-wide lidar, or a coarse
  // region-wide survey, since 2026-12-26) is out of world like the blankets, in world-all, and in open-regional when open
  const blanket = new Set(data.sets.filter((x) => x.blanket).map((x) => x.key));
  const inWorld = data.rows.filter((r) => !blanket.has(r.set) && !r.regional);
  const regionalOpen = data.rows.filter((r) => (r.set === 'lidar-usa' || r.set === 'lidar-usa-regional' || r.regional) && r.open);
  const worldOnly = (k: string) => data.rows.filter((r) => r.set === k && r.access === 'not-open' && !r.nc).length;
  const sets = [...data.sets].sort((a, b) => Number(b.open) - Number(a.open) || order.indexOf(a.section) - order.indexOf(b.section) || b.count - a.count);
  return (
    <div className="not-prose my-4 overflow-x-auto rounded-lg border border-fd-border text-sm">
      <table className="w-full border-collapse text-left">
        <thead><tr className="bg-fd-card text-xs">
          <th className="px-2 py-1.5">Set</th><th className="px-2 py-1.5">In</th><th className="px-2 py-1.5">Section</th>
          <th className="px-2 py-1.5 text-right">Datasets</th><th className="px-2 py-1.5 text-right">Stats read</th>
        </tr></thead>
        <tbody>
          {sets.map((x) => (
            <tr key={x.key} id={`set-${x.key}`} className="border-t border-fd-border">
              <td className="px-2 py-1"><code className="text-xs">{x.key}</code></td>
              <td className="px-2 py-1 text-xs">{x.blanket ? (x.key === 'flai' ? 'world-all only' : 'world-all, open-regional') : !x.open ? 'world only'
                : [x.nc === x.count ? 'open-nc' : 'open', x.unknown ? `${x.unknown.toLocaleString('en-US')} licence unknown` : '', x.nc && x.nc !== x.count ? `${x.nc.toLocaleString('en-US')} in open-nc` : '',
                  x.key === 'small-scans' && worldOnly(x.key) ? `${worldOnly(x.key).toLocaleString('en-US')} world only` : '',
                  x.regional ? `${x.regional.toLocaleString('en-US')} regional lidar (world-all)` : ''].filter(Boolean).join('; ')}{!x.open && !x.blanket && x.regional ? `; ${x.regional.toLocaleString('en-US')} regional lidar (world-all)` : ''}</td>
              <td className="px-2 py-1 text-xs">{SECTIONS[x.section] ?? x.section}</td>
              <td className="px-2 py-1 text-right text-xs tabular-nums">{x.count.toLocaleString('en-US')}</td>
              <td className="px-2 py-1 text-right text-xs tabular-nums">{read(x.key).toLocaleString('en-US')}</td>
            </tr>
          ))}
          {/* the three licence classes of `world` (open, licence-unknown, not open), then world itself, which leaves the
              lidar blankets and the regional entries out (meta-tilesets: world-all = world + flai + lidar-usa + lidar-usa-regional + regional) */}
          {([['open', inWorld.filter((r) => r.open), 'entries of the open sets under an open licence'],
            ['open-nc', inWorld.filter((r) => r.nc), 'entries of the open sets under a Creative Commons NC or ND licence'],
            ['licence-unknown', inWorld.filter((r) => r.access === 'unknown'), 'entries of the open sets whose source states no licence'],
            ['open-regional', [...inWorld.filter((r) => r.open), ...regionalOpen], 'open + the US lidar of lidar-usa and lidar-usa-regional + the open regional lidar of the other sets'],
            ['world', inWorld, 'all but the lidar blankets (flai, lidar-usa, lidar-usa-regional) and the entries flagged regional'], ['world-all', data.rows, 'every dataset']] as [string, Row[], string][]).map(([label, rows, note]) => (
            <tr key={label} id={`set-${label}`} className="border-t border-fd-border font-medium">
              <td className="px-2 py-1 text-xs" colSpan={3}><code>{label}</code>{note ? <span className={`ml-2 font-normal ${MUTED}`}>{note}</span> : null}</td>
              <td className="px-2 py-1 text-right text-xs tabular-nums">{rows.length.toLocaleString('en-US')}</td>
              <td className="px-2 py-1 text-right text-xs tabular-nums">{rows.filter((r) => r.s?.ok).length.toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
