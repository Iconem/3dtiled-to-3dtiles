'use client';
/**
 * How much of the world's big cities the aggregate sets cover, by kind of 3D data (guide/city-coverage.mdx).
 * Data: public/data/city-coverage.json, written by scripts/coverage-stats/city-coverage.mjs (Natural Earth cities of
 * 1M+ people, their urban-area footprint, and the fraction of it inside the footprints of each kind's datasets).
 * One component: a sticky filter bar, KPI tiles, two bar charts and a sortable table, all driven by the same filters.
 * A city can be covered by several kinds, so the kinds are not parts of one whole: ranked bars, not a pie.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';

type KindKey = 'mesh' | 'pointcloud' | 'lod1' | 'lod2' | 'splat';
/** [fraction all, fraction open, datasets all, datasets open] */
type Cov = [number, number, number, number];
type City = {
  id: number; name: string; country: string; iso3: string; continent: string; pop: number; capital?: boolean;
  lon: number; lat: number; radiusKm: number; areaKm2: number; src: 'urban' | 'circle';
  k: Partial<Record<KindKey, Cov>>; ds: Partial<Record<KindKey, [string, string, number][]>>;
};
type Data = { generatedAt: string; citySource: string; minPop: number; datasets: { total: number; byKind: Record<string, number>; openSets: string[]; nonOpenSets: string[] }; cities: City[] };

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const KINDS: { key: KindKey; label: string; short: string; tip: string }[] = [
  { key: 'mesh', label: 'Scan meshes', short: 'Mesh', tip: 'Photogrammetry meshes: city photomeshes, vendor meshes, Esri, Aerometrex, Vexcel, heritage meshes' },
  { key: 'pointcloud', label: 'Point clouds', short: 'Points', tip: 'Lidar and photogrammetric point clouds, national lidar included' },
  { key: 'lod1', label: 'Buildings LoD1', short: 'LoD1', tip: 'Block buildings (flat roofs), or buildings whose LoD the source does not state' },
  { key: 'lod2', label: 'Buildings LoD2+', short: 'LoD2+', tip: 'Buildings with roof shapes: LoD2, LoD3, LoD4, textured models' },
  { key: 'splat', label: 'Splats', short: 'Splats', tip: 'Gaussian splat scenes' },
];
const THRESHOLDS: { v: number; label: string }[] = [
  { v: 0, label: 'any' }, { v: 0.1, label: '≥ 10%' }, { v: 0.5, label: '≥ 50%' }, { v: 0.9, label: '≥ 90%' },
];
const fmt = (n: number) => n.toLocaleString('en-US');
const pop = (n: number) => (n >= 1e7 ? `${(n / 1e6).toFixed(0)}M` : `${(n / 1e6).toFixed(1)}M`);
const pct = (f: number) => (f >= 0.995 ? '100%' : f >= 0.01 ? `${Math.round(f * 100)}%` : '<1%');
const MUTED = 'text-fd-muted-foreground';
const chip = (on: boolean) =>
  `inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors ${on ? 'border-fd-primary bg-fd-primary/10 text-fd-foreground' : 'border-fd-border text-fd-muted-foreground hover:bg-fd-accent'}`;

// ---- data -------------------------------------------------------------------------------------------------------------

function useData() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${BASE}/data/city-coverage.json`)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(setData, (e) => setError(String(e?.message ?? e)));
  }, []);
  return { data, error };
}

type Filters = { q: string; continent: string; country: string; kinds: KindKey[]; open: boolean; threshold: number; coveredOnly: boolean };
const ALL_KINDS = KINDS.map((k) => k.key);
const INITIAL: Filters = { q: '', continent: '', country: '', kinds: ALL_KINDS, open: false, threshold: 0.5, coveredOnly: false };

/** Covered fraction and dataset count of one kind, all data or open only. */
function cov(c: City, kind: KindKey, open: boolean): { f: number; n: number } {
  const k = c.k[kind];
  if (!k) return { f: 0, n: 0 };
  return open ? { f: k[1], n: k[3] } : { f: k[0], n: k[2] };
}
function covers(c: City, kind: KindKey, fl: Filters) {
  const { f, n } = cov(c, kind, fl.open);
  return fl.threshold === 0 ? n > 0 : f >= fl.threshold;
}
const anyKind = (c: City, fl: Filters) => fl.kinds.some((k) => covers(c, k, fl));
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---- sort -------------------------------------------------------------------------------------------------------------

type SortKey = 'name' | 'country' | 'continent' | 'pop' | 'area' | KindKey;
type Sort = { key: SortKey; dir: 'asc' | 'desc' };
function sortRows(rows: City[], s: Sort, open: boolean) {
  const val = (c: City): number | string => {
    switch (s.key) {
      case 'name': return c.name; case 'country': return c.country; case 'continent': return c.continent;
      case 'pop': return c.pop; case 'area': return c.areaKm2;
      default: { const { f, n } = cov(c, s.key, open); return f + Math.min(n, 999) * 1e-6; }
    }
  };
  const m = s.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = val(a), vb = val(b);
    const d = typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number);
    return d * m || b.pop - a.pop;
  });
}

// ---- pieces -----------------------------------------------------------------------------------------------------------

function Swatch({ kind }: { kind: KindKey }) {
  return <span aria-hidden className="inline-block size-2 shrink-0 rounded-full" style={{ background: `var(--cc-${kind})` }} />;
}

function KindBadge({ c, kind, fl }: { c: City; kind: KindKey; fl: Filters }) {
  const { f, n } = cov(c, kind, fl.open);
  if (!n) return <span className={`text-xs ${MUTED}`}>—</span>;
  const on = covers(c, kind, fl);
  const label = KINDS.find((k) => k.key === kind)!.label;
  return (
    <span title={`${label}: ${pct(f)} of the footprint, ${n} dataset${n > 1 ? 's' : ''}${on ? '' : ' (below the threshold)'}`}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-xs tabular-nums ${on ? 'border-fd-border bg-fd-secondary text-fd-foreground' : `border-dashed border-fd-border ${MUTED}`}`}>
      <Swatch kind={kind} />{pct(f)}
    </span>
  );
}

function Tile({ label, value, of, sub, kind }: { label: string; value: number; of: number; sub: string; kind?: KindKey }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-fd-border bg-fd-card p-3">
      <span className={`flex items-center gap-1.5 text-xs ${MUTED}`}>{kind ? <Swatch kind={kind} /> : null}{label}</span>
      <span className="text-2xl font-semibold tabular-nums leading-none text-fd-foreground">{fmt(value)}</span>
      <span className={`text-xs tabular-nums ${MUTED}`}>{of ? `${Math.round((value / of) * 100)}% of ${fmt(of)}` : '—'}{sub ? ` · ${sub}` : ''}</span>
    </div>
  );
}

/** Ranked horizontal bars: one row per item, a label, a bar on a shared 0–max scale (or 0–100%), the figure. */
function Bars({ title, rows, note }: { title: string; note: string; rows: { key: string; label: string; value: number; total: number; color: string; tip: string }[] }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2 rounded-lg border border-fd-border bg-fd-card p-3">
      <figcaption className="text-sm font-medium text-fd-foreground">{title} <span className={`font-normal text-xs ${MUTED}`}>{note}</span></figcaption>
      <ul className="flex flex-col gap-1.5">
        {rows.map((r) => {
          const share = r.total ? r.value / r.total : 0;
          return (
            <li key={r.key} className="cc-bar-row grid grid-cols-[7.5rem_1fr_5.5rem] items-center gap-2 rounded px-1 py-0.5 text-xs" title={r.tip} tabIndex={0}>
              <span className="truncate text-fd-foreground">{r.label}</span>
              <span className="relative h-2.5 rounded-full" style={{ background: 'var(--cc-track)' }}>
                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${share * 100}%`, minWidth: r.value ? 4 : 0, background: r.color }} />
              </span>
              <span className="text-right tabular-nums text-fd-foreground">{fmt(r.value)}<span className={MUTED}> / {fmt(r.total)}</span></span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

// ---- main -------------------------------------------------------------------------------------------------------------

export function CityCoverage() {
  const { data, error } = useData();
  const [fl, setFl] = useState<Filters>(INITIAL);
  const [sort, setSort] = useState<Sort>({ key: 'pop', dir: 'desc' });
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<number | null>(null);
  const set = (p: Partial<Filters>) => { setFl((f) => ({ ...f, ...p })); setLimit(50); };

  const continents = useMemo(() => [...new Set(data?.cities.map((c) => c.continent) ?? [])].sort(), [data]);
  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of data?.cities ?? []) if (!fl.continent || c.continent === fl.continent) m.set(c.country, (m.get(c.country) ?? 0) + 1);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data, fl.continent]);

  // the cities in view (search, continent, country); "covered only" applies to the table alone
  const inView = useMemo(() => {
    if (!data) return [];
    const q = norm(fl.q.trim());
    return data.cities.filter((c) => (!fl.continent || c.continent === fl.continent) && (!fl.country || c.country === fl.country)
      && (!q || norm(`${c.name} ${c.country}`).includes(q)));
  }, [data, fl.q, fl.continent, fl.country]);
  const rows = useMemo(() => sortRows(fl.coveredOnly ? inView.filter((c) => anyKind(c, fl)) : inView, sort, fl.open), [inView, fl, sort]);

  const kpi = useMemo(() => KINDS.map((k) => ({
    ...k,
    covered: inView.filter((c) => covers(c, k.key, fl)).length,
    touched: inView.filter((c) => cov(c, k.key, fl.open).n > 0).length,
  })), [inView, fl]);
  const anyCovered = useMemo(() => inView.filter((c) => anyKind(c, fl)).length, [inView, fl]);
  const byContinent = useMemo(() => {
    const m = new Map<string, { total: number; covered: number }>();
    for (const c of inView) {
      const e = m.get(c.continent) ?? { total: 0, covered: 0 };
      e.total++; if (anyKind(c, fl)) e.covered++;
      m.set(c.continent, e);
    }
    return [...m].map(([key, e]) => ({ key, ...e })).sort((a, b) => b.covered / b.total - a.covered / a.total || b.total - a.total);
  }, [inView, fl]);

  if (!data) return <p className={`text-sm ${MUTED}`}>{error ? `Could not load the coverage data (${error}).` : 'Loading the city coverage…'}</p>;

  const thr = THRESHOLDS.find((t) => t.v === fl.threshold)!.label;
  const kindsOn = KINDS.filter((k) => fl.kinds.includes(k.key));
  const filtered = fl.q || fl.continent || fl.country || fl.open || fl.coveredOnly || fl.kinds.length !== ALL_KINDS.length || fl.threshold !== INITIAL.threshold;
  const toggleKind = (k: KindKey) => set({ kinds: fl.kinds.includes(k) ? fl.kinds.filter((x) => x !== k) : ALL_KINDS.filter((x) => x === k || fl.kinds.includes(x)) });
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' || key === 'country' || key === 'continent' ? 'asc' : 'desc' }));
  const Th = ({ k, children, right, tip }: { k: SortKey; children: React.ReactNode; right?: boolean; tip?: string }) => (
    <th className={`whitespace-nowrap px-2 py-1.5 font-medium ${right ? 'text-right' : 'text-left'}`} title={tip}
      aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 hover:underline">
        {children}<span className={`text-[10px] ${sort.key === k ? '' : 'opacity-0'}`}>{sort.dir === 'asc' ? '▲' : '▼'}</span>
      </button>
    </th>
  );
  const select = 'h-7 rounded-md border border-fd-border bg-fd-background px-1.5 text-xs text-fd-foreground outline-none focus:border-fd-primary';

  return (
    <div className="cc not-prose my-4 flex flex-col gap-4 text-sm">
      <style>{CSS}</style>

      {/* filter bar */}
      <div className="z-20 flex flex-col gap-2 rounded-lg border border-fd-border bg-fd-card/95 p-3 shadow-sm backdrop-blur sm:sticky sm:top-[var(--fd-nav-height,3.5rem)]">
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={fl.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search a city or country…" aria-label="Search a city or country"
            className="h-8 min-w-0 flex-1 basis-44 rounded-md border border-fd-border bg-fd-background px-2 text-sm outline-none focus:border-fd-primary" />
          <select aria-label="Continent" className={select} value={fl.continent} onChange={(e) => set({ continent: e.target.value, country: '' })}>
            <option value="">All continents</option>
            {continents.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Country" className={`${select} max-w-[11rem]`} value={fl.country} onChange={(e) => set({ country: e.target.value })}>
            <option value="">All countries</option>
            {countries.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
          </select>
          <button type="button" disabled={!filtered} onClick={() => set(INITIAL)} className={`${chip(false)} disabled:opacity-40`}>Reset</button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {KINDS.map((k) => (
            <button key={k.key} type="button" aria-pressed={fl.kinds.includes(k.key)} onClick={() => toggleKind(k.key)} className={chip(fl.kinds.includes(k.key))} title={k.tip}>
              <Swatch kind={k.key} />{k.label}
            </button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-fd-border sm:inline-block" />
          <button type="button" aria-pressed={fl.open} onClick={() => set({ open: !fl.open })} className={chip(fl.open)} title="Count only datasets of the open sets">Open data only</button>
          <label className={`inline-flex items-center gap-1.5 text-xs ${MUTED}`}>
            Covered
            <select aria-label="Coverage threshold" className={select} value={fl.threshold} onChange={(e) => set({ threshold: Number(e.target.value) })}>
              {THRESHOLDS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
            </select>
          </label>
          <span className={`ml-auto text-xs tabular-nums ${MUTED}`}>{fmt(inView.length)} of {fmt(data.cities.length)} cities</span>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Any selected kind" value={anyCovered} of={inView.length} sub="" />
        {kpi.map((k) => (
          <div key={k.key} className={fl.kinds.includes(k.key) ? '' : 'opacity-45'}>
            <Tile label={k.label} kind={k.key} value={k.covered} of={inView.length} sub={fl.threshold > 0 ? `${fmt(k.touched)} touched` : ''} />
          </div>
        ))}
      </div>
      <p className={`-mt-2 text-xs ${MUTED}`}>
        Cities whose footprint is covered {thr === 'any' ? 'at all' : thr}{fl.open ? ' by open data' : ''}. <em>Touched</em>: at least one dataset in the footprint.
      </p>

      {/* charts */}
      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Cities covered, by kind" note={`${thr}${fl.open ? ', open' : ''}`}
          rows={kpi.filter((k) => fl.kinds.includes(k.key)).sort((a, b) => b.covered - a.covered).map((k) => ({
            key: k.key, label: k.label, value: k.covered, total: inView.length, color: `var(--cc-${k.key})`,
            tip: `${k.label}: ${k.covered} of ${inView.length} cities covered ${thr}, ${k.touched} touched`,
          }))} />
        <Bars title="Cities covered, by continent" note={`any of ${kindsOn.length === KINDS.length ? 'the kinds' : kindsOn.map((k) => k.short).join(', ') || 'no kind'}`}
          rows={byContinent.map((c) => ({
            key: c.key, label: c.key, value: c.covered, total: c.total, color: 'var(--cc-accent)',
            tip: `${c.key}: ${c.covered} of ${c.total} cities (${Math.round((c.covered / c.total) * 100)}%)`,
          }))} />
      </div>

      {/* table */}
      <div>
        <div className={`mb-1.5 flex flex-wrap items-center gap-2 text-xs ${MUTED}`}>
          <span className="tabular-nums">{fmt(rows.length)} cities</span>
          <button type="button" aria-pressed={fl.coveredOnly} onClick={() => set({ coveredOnly: !fl.coveredOnly })} className={chip(fl.coveredOnly)}>Covered only</button>
          <span className="ml-auto">Click a row for its datasets.</span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-fd-border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-fd-muted/60 text-xs text-fd-muted-foreground">
              <tr>
                <Th k="name">City</Th>
                <Th k="continent">Continent</Th>
                <Th k="pop" right tip="Natural Earth pop_max: the metropolitan population">Population</Th>
                <Th k="area" right tip="Footprint: the urban-area polygon within a radius set by the population">Area km²</Th>
                {KINDS.map((k) => (
                  <Th key={k.key} k={k.key} tip={`${k.tip}. Share of the footprint covered.`}>
                    <span className={`inline-flex items-center gap-1 ${fl.kinds.includes(k.key) ? '' : 'opacity-50'}`}><Swatch kind={k.key} />{k.short}</span>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((c) => {
                const isOpen = open === c.id;
                return (
                  <Fragment key={c.id}>
                    <tr onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}
                      className={`cursor-pointer border-t border-fd-border hover:bg-fd-accent/60 ${isOpen ? 'bg-fd-accent/40' : ''}`}>
                      <td className="px-2 py-1.5">
                        <span className="font-medium text-fd-foreground">{c.name}</span>
                        <span className={`block text-xs ${MUTED}`}>{c.country}</span>
                      </td>
                      <td className={`px-2 py-1.5 text-xs ${MUTED}`}>{c.continent}</td>
                      <td className="px-2 py-1.5 text-right text-xs tabular-nums">{pop(c.pop)}</td>
                      <td className="px-2 py-1.5 text-right text-xs tabular-nums" title={c.src === 'urban' ? 'Urban-area polygon' : 'Circle (no urban-area polygon)'}>
                        {fmt(c.areaKm2)}{c.src === 'circle' ? <span className={MUTED}> ○</span> : null}
                      </td>
                      {KINDS.map((k) => <td key={k.key} className="px-2 py-1.5"><KindBadge c={c} kind={k.key} fl={fl} /></td>)}
                    </tr>
                    {isOpen ? (
                      <tr className="border-t border-fd-border bg-fd-muted/30">
                        <td colSpan={4 + KINDS.length} className="px-3 py-2">
                          <Details c={c} fl={fl} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
              {rows.length === 0 ? (
                <tr><td colSpan={4 + KINDS.length} className={`px-3 py-6 text-center text-xs ${MUTED}`}>No city matches these filters.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {rows.length > limit ? (
          <button type="button" onClick={() => setLimit(rows.length)} className={`${chip(false)} mt-2`}>Show all {fmt(rows.length)}</button>
        ) : null}
        <p className={`mt-2 text-xs ${MUTED}`}>
          Built {data.generatedAt.slice(0, 10)} from {fmt(data.datasets.total)} datasets. ○ footprint is a circle (no urban-area polygon).
        </p>
      </div>
    </div>
  );
}

function Details({ c, fl }: { c: City; fl: Filters }) {
  const any = KINDS.filter((k) => c.ds[k.key]?.length);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <span className={MUTED}>
        {c.lat.toFixed(3)}, {c.lon.toFixed(3)} · footprint {fmt(c.areaKm2)} km² ({c.src === 'urban' ? 'urban area' : 'circle'}, radius ≤ {c.radiusKm} km)
        {fl.open ? ' · all datasets listed; the badges count open ones only' : ''}
      </span>
      {any.length === 0 ? <span className={MUTED}>No dataset of the aggregate sets in this footprint.</span> : (
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {any.map((k) => {
            const n = c.k[k.key]![2];
            const list = c.ds[k.key]!;
            return (
              <div key={k.key} className="min-w-0">
                <div className="mb-0.5 flex items-center gap-1.5 font-medium text-fd-foreground"><Swatch kind={k.key} />{k.label}
                  <span className={`font-normal ${MUTED}`}>{n} dataset{n > 1 ? 's' : ''}{n > list.length ? `, largest ${list.length}` : ''}</span>
                </div>
                <ul className="flex flex-col gap-0.5">
                  {list.map(([name, set, f]) => (
                    <li key={`${set}:${name}`} className="flex min-w-0 items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
                      <code className={`shrink-0 text-[11px] ${MUTED}`}>{set}</code>
                      <span className="w-9 shrink-0 text-right tabular-nums">{pct(f)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// kind colours: the first five slots of a validated categorical order, stepped for each theme; text never wears them
const CSS = `
.cc { --cc-mesh:#257de0; --cc-pointcloud:#f47230; --cc-lod1:#00b894; --cc-lod2:#f2a600; --cc-splat:#ee7fac; --cc-accent:#257de0; --cc-track:color-mix(in oklab, var(--color-fd-muted-foreground) 16%, transparent); }
.dark .cc { --cc-mesh:#338ced; --cc-pointcloud:#e76624; --cc-lod1:#00a888; --cc-lod2:#d28e05; --cc-splat:#e24d8b; --cc-accent:#338ced; --cc-track:color-mix(in oklab, var(--color-fd-muted-foreground) 22%, transparent); }
.cc .cc-bar-row:hover, .cc .cc-bar-row:focus-visible { background: var(--color-fd-accent); outline: none; }
`;
