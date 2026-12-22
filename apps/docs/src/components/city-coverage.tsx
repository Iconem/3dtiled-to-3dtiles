'use client';
/**
 * How much of the world's cities the aggregate sets cover, by kind of 3D data (guide/city-coverage.mdx).
 * Data, written by scripts/coverage-stats/city-coverage.mjs and fetched when needed:
 *   - public/data/city-coverage-1m.json: the 505 Natural Earth cities of 1M+ people;
 *   - public/data/city-coverage-top20.json: the 20 most populous GeoNames places of every country;
 *   - public/data/city-coverage-datasets.json: the datasets the cities list (names, density, viewer links), loaded when a
 *     row is opened.
 * Each city has two footprints (metro and centre) and, per kind, the fraction of each covered, with and without the
 * low-density lidar blankets, all data or open data only. One component: a sticky filter bar, a summary sentence, KPI
 * tiles, two bar charts, a Sankey and a sortable table, all driven by the same filters. A city can be covered by several
 * kinds, so the kinds are not parts of one whole: ranked bars, not a pie.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { CityCoverageSankey, type SankeyLink, type SankeyNode } from './city-coverage-sankey';

type KindKey = 'mesh' | 'pointcloud' | 'lod1' | 'lod2' | 'splat';
type Mode = '1m' | 'top20';
type Footprint = 'metro' | 'centre';
/** [fraction all, fraction open, datasets all, datasets open, fraction open or licence unknown] */
type Cov = [number, number, number, number, number?];
/** [metro, centre] or [metro, centre, metro without blankets, centre without blankets] */
type KindCov = Cov[];
type RawCity = [number, string, number, number, 0 | 1, number, number, number, number, number, 'u' | 'c', Partial<Record<KindKey, KindCov>>, Partial<Record<KindKey, [number, number, number][]>>];
type Data = {
  generatedAt: string; mode: Mode; citySource: string; minPop?: number; topPerCountry?: number;
  rules: { metro: string; centre: string; blanket: string };
  datasets: { total: number; byKind: Record<KindKey, number>; blankets: number; metric: { content: number; baked: number; sphere: number }; openSets: string[]; nonOpenSets: string[]; licenceUnknown?: number };
  countries: [string, string, string][]; cities: RawCity[];
};
type City = {
  id: number; name: string; country: string; iso3: string; continent: string; pop: number; capital: boolean; lon: number; lat: number;
  radiusKm: number; centreKm: number; areaKm2: number; src: 'u' | 'c'; k: Partial<Record<KindKey, KindCov>>; ds: Partial<Record<KindKey, [number, number, number][]>>;
};
/** [name, set, kind index, flags (1 open, 2 blanket, 4 licence unknown), metric (c content tiles, b baked outline, s sphere), density, viewer load URL] */
type DatasetRow = [string, string, number, number, 'c' | 'b' | 's', string | null, string | null];
type Datasets = { viewerPrefix: string; server: string; list: DatasetRow[] };

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const KINDS: { key: KindKey; label: string; short: string; phrase: string; tip: string }[] = [
  { key: 'mesh', label: 'Scan meshes', short: 'Mesh', phrase: 'scan meshes', tip: 'Photogrammetry meshes: city photomeshes, vendor meshes, Esri, Aerometrex, Vexcel, heritage meshes' },
  { key: 'pointcloud', label: 'Point clouds', short: 'Points', phrase: 'point clouds', tip: 'Lidar and photogrammetric point clouds (national and regional lidar blankets hidden unless asked for)' },
  { key: 'lod1', label: 'Buildings LoD1', short: 'LoD1', phrase: 'LoD1 buildings', tip: 'Block buildings (flat roofs), or buildings whose LoD the source does not state' },
  { key: 'lod2', label: 'Buildings LoD2+', short: 'LoD2+', phrase: 'LoD2+ buildings', tip: 'Buildings with roof shapes: LoD2, LoD3, LoD4, textured models' },
  { key: 'splat', label: 'Splats', short: 'Splats', phrase: 'splats', tip: 'Gaussian splat scenes' },
];
const ALL_KINDS = KINDS.map((k) => k.key);
const MODES: { key: Mode; label: string; tip: string }[] = [
  { key: '1m', label: 'Cities of 1M+', tip: 'The 505 Natural Earth cities with a metropolitan population of a million or more' },
  { key: 'top20', label: 'Top 20 a country', tip: 'The 20 most populous places of every country (GeoNames cities of 15,000+)' },
];
const FOOTPRINTS: { key: Footprint; label: string; tip: string }[] = [
  { key: 'metro', label: 'Metro', tip: 'The urban area around the city, within a radius set by its population' },
  { key: 'centre', label: 'Centre', tip: 'A circle of 5 km around the city point (half the metro radius for smaller places)' },
];
const THRESHOLDS: { v: number; label: string }[] = [{ v: 0.25, label: '≥ 25%' }, { v: 0.5, label: '≥ 50%' }, { v: 0.9, label: '≥ 90%' }];
const fmt = (n: number) => n.toLocaleString('en-US');
const pop = (n: number) => (n >= 1e7 ? `${(n / 1e6).toFixed(0)}M` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1e3)}k`);
const pct = (f: number) => (f >= 0.995 ? '100%' : f >= 0.01 ? `${Math.round(f * 100)}%` : '<1%');
const MUTED = 'text-fd-muted-foreground';
const chip = (on: boolean) =>
  `inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors ${on ? 'border-fd-primary bg-fd-primary/10 text-fd-foreground' : 'border-fd-border text-fd-muted-foreground hover:bg-fd-accent'}`;
const seg = (on: boolean) =>
  `h-7 px-2.5 text-xs transition-colors first:rounded-l-md last:rounded-r-md ${on ? 'bg-fd-primary/10 font-medium text-fd-foreground' : 'text-fd-muted-foreground hover:bg-fd-accent'}`;

// ---- data -------------------------------------------------------------------------------------------------------------

const cache = new Map<string, Promise<unknown>>();
function load<T>(file: string): Promise<T> {
  if (!cache.has(file)) {
    cache.set(file, fetch(`${BASE}/data/${file}`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .catch((e) => { cache.delete(file); throw e; }));
  }
  return cache.get(file) as Promise<T>;
}

function parse(d: Data): City[] {
  return d.cities.map(([id, name, ci, p, cap, lon, lat, radiusKm, centreKm, areaKm2, src, k, ds]) => {
    const [country, iso3, continent] = d.countries[ci];
    return { id, name, country, iso3, continent, pop: p, capital: cap === 1, lon, lat, radiusKm, centreKm, areaKm2, src, k, ds };
  });
}

function useMode(mode: Mode) {
  const [state, setState] = useState<{ mode: Mode; data: Data; cities: City[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setError(null);
    load<Data>(`city-coverage-${mode}.json`).then((data) => { if (live) setState({ mode, data, cities: parse(data) }); }, (e) => live && setError(String(e?.message ?? e)));
    return () => { live = false; };
  }, [mode]);
  return { state: state?.mode === mode ? state : null, stale: state, error };
}

type Filters = { q: string; continent: string; country: string; kinds: KindKey[]; open: boolean; threshold: number; footprint: Footprint; hideBlankets: boolean; coveredOnly: boolean };
const INITIAL: Filters = { q: '', continent: '', country: '', kinds: ALL_KINDS, open: false, threshold: 0.5, footprint: 'metro', hideBlankets: true, coveredOnly: true };

/** Covered fraction and dataset count of one kind on a footprint, all data or open only, blankets in or out. */
function cov(c: City, kind: KindKey, fl: Pick<Filters, 'open' | 'hideBlankets'>, footprint: Footprint): { f: number; n: number } {
  const k = c.k[kind];
  if (!k) return { f: 0, n: 0 };
  const v = k[(footprint === 'centre' ? 1 : 0) + (fl.hideBlankets && k.length > 2 ? 2 : 0)];
  return fl.open ? { f: v[1], n: v[3] } : { f: v[0], n: v[2] };
}
/** Covered: the threshold reached (25 % at the least, so a touch under 1 % never counts). */
const covers = (c: City, kind: KindKey, fl: Filters, open = fl.open) => cov(c, kind, { ...fl, open }, fl.footprint).f >= fl.threshold;
const anyKind = (c: City, fl: Filters, open = fl.open) => fl.kinds.some((k) => covers(c, k, fl, open));
/** Covered by open data and the datasets of unknown licence together (vendor and restricted sets left out). */
const knownCovers = (c: City, fl: Filters) => fl.kinds.some((kind) => {
  const k = c.k[kind];
  if (!k) return false;
  return (k[(fl.footprint === 'centre' ? 1 : 0) + (fl.hideBlankets && k.length > 2 ? 2 : 0)][4] ?? 0) >= fl.threshold;
});
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---- sort -------------------------------------------------------------------------------------------------------------

type SortKey = 'name' | 'country' | 'continent' | 'pop' | 'area' | KindKey;
type Sort = { key: SortKey; dir: 'asc' | 'desc' };
function sortRows(rows: City[], s: Sort, fl: Filters) {
  const val = (c: City): number | string => {
    switch (s.key) {
      case 'name': return c.name; case 'country': return c.country; case 'continent': return c.continent;
      case 'pop': return c.pop; case 'area': return c.areaKm2;
      default: { const { f, n } = cov(c, s.key, fl, fl.footprint); return f + Math.min(n, 999) * 1e-6; }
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
  const { f, n } = cov(c, kind, fl, fl.footprint);
  const other: Footprint = fl.footprint === 'metro' ? 'centre' : 'metro';
  const o = cov(c, kind, fl, other);
  if (!n && !o.n) return <span className={`text-xs ${MUTED}`}>—</span>;
  const on = covers(c, kind, fl);
  const label = KINDS.find((k) => k.key === kind)!.label;
  return (
    <span className="inline-flex flex-col items-start gap-0.5"
      title={`${label}: metro ${pct(cov(c, kind, fl, 'metro').f)}, centre ${pct(cov(c, kind, fl, 'centre').f)}; ${n} dataset${n === 1 ? '' : 's'} in the ${fl.footprint} footprint${on ? '' : ' (below the threshold: touched, not covered)'}`}>
      {n ? (
        <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-xs tabular-nums ${on ? 'border-fd-border bg-fd-secondary text-fd-foreground' : `border-dashed border-fd-border ${MUTED}`}`}>
          <Swatch kind={kind} />{pct(f)}
        </span>
      ) : <span className={`text-xs ${MUTED}`}>—</span>}
      <span className={`whitespace-nowrap pl-1 text-[10px] tabular-nums ${MUTED}`}>{other === 'centre' ? 'centre' : 'metro'} {o.n ? pct(o.f) : '—'}</span>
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

/** Ranked horizontal bars: one row per item, a label, a bar on a shared 0–100% scale, the figure. */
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
  const [mode, setMode] = useState<Mode>('1m');
  const { state, stale, error } = useMode(mode);
  const shown = state ?? stale;
  const data = shown?.data ?? null;
  const cities = shown?.cities ?? [];
  const [fl, setFl] = useState<Filters>(INITIAL);
  const [sort, setSort] = useState<Sort>({ key: 'pop', dir: 'desc' });
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<number | null>(null);
  const set = (p: Partial<Filters>) => { setFl((f) => ({ ...f, ...p })); setLimit(50); };
  const switchMode = (m: Mode) => { setMode(m); setFl((f) => ({ ...f, continent: '', country: '' })); setLimit(50); setOpen(null); };

  const continents = useMemo(() => [...new Set(cities.map((c) => c.continent))].sort(), [cities]);
  const countries = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of cities) if (!fl.continent || c.continent === fl.continent) m.set(c.country, (m.get(c.country) ?? 0) + 1);
    return [...m].sort((a, b) => a[0].localeCompare(b[0]));
  }, [cities, fl.continent]);

  // the cities in view (search, continent, country); "covered only" applies to the table and the Sankey (the KPI tiles
  // and bars give shares of every city in view, so they keep the uncovered ones as their denominator)
  const inView = useMemo(() => {
    const q = norm(fl.q.trim());
    return cities.filter((c) => (!fl.continent || c.continent === fl.continent) && (!fl.country || c.country === fl.country)
      && (!q || norm(`${c.name} ${c.country}`).includes(q)));
  }, [cities, fl.q, fl.continent, fl.country]);
  const rows = useMemo(() => sortRows(fl.coveredOnly ? inView.filter((c) => anyKind(c, fl)) : inView, sort, fl), [inView, fl, sort]);

  const kpi = useMemo(() => KINDS.map((k) => ({
    ...k,
    covered: inView.filter((c) => covers(c, k.key, fl)).length,
    touched: inView.filter((c) => cov(c, k.key, fl, fl.footprint).n > 0).length,
  })), [inView, fl]);
  const anyCovered = useMemo(() => inView.filter((c) => anyKind(c, fl)).length, [inView, fl]);
  const anyOpen = useMemo(() => inView.filter((c) => anyKind(c, fl, true)).length, [inView, fl]);
  const byContinent = useMemo(() => {
    const m = new Map<string, { total: number; covered: number }>();
    for (const c of inView) {
      const e = m.get(c.continent) ?? { total: 0, covered: 0 };
      e.total++; if (anyKind(c, fl)) e.covered++;
      m.set(c.continent, e);
    }
    return [...m].map(([key, e]) => ({ key, ...e })).sort((a, b) => b.covered / b.total - a.covered / a.total || b.total - a.total);
  }, [inView, fl]);
  const sankey = useMemo(() => flowOf(fl.coveredOnly ? inView.filter((c) => anyKind(c, fl)) : inView, fl), [inView, fl]);
  const [more, setMore] = useState(false);

  if (!data) return <p className={`text-sm ${MUTED}`}>{error ? `Could not load the coverage data (${error}).` : 'Loading the city coverage…'}</p>;

  const thr = THRESHOLDS.find((t) => t.v === fl.threshold)!.label;
  const fpLabel = fl.footprint === 'metro' ? 'metro footprint' : 'centre';
  const kindsOn = KINDS.filter((k) => fl.kinds.includes(k.key));
  // the filters folded behind the "Filters" button on narrow screens, counted on it when not at their default
  const folded = [mode !== '1m', fl.footprint !== INITIAL.footprint, !!fl.continent, !!fl.country, fl.kinds.length !== ALL_KINDS.length,
    fl.open, !fl.hideBlankets, fl.threshold !== INITIAL.threshold, !fl.coveredOnly].filter(Boolean).length;
  const filtered = fl.q || fl.continent || fl.country || fl.open || !fl.coveredOnly || !fl.hideBlankets || fl.footprint !== INITIAL.footprint
    || fl.kinds.length !== ALL_KINDS.length || fl.threshold !== INITIAL.threshold;
  // from the latest state, so quick clicks add up
  const toggleKind = (k: KindKey) => { setFl((f) => ({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : ALL_KINDS.filter((x) => x === k || f.kinds.includes(x)) })); setLimit(50); };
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
  const scope = data.mode === '1m' ? `cities of a million people or more` : `largest places of every country (${data.topPerCountry} a country)`;
  const ranked = kpi.filter((k) => fl.kinds.includes(k.key)).sort((a, b) => b.covered - a.covered);

  return (
    <div className={`cc not-prose my-4 flex flex-col gap-4 text-sm ${state ? '' : 'opacity-60'}`}>
      <style>{CSS}</style>

      {/* filter bar: sticky under the docs header (the mobile top bar, and the table-of-contents strip when there is one);
          on narrow screens only the search and a "Filters" button show, the rest folds into a panel */}
      <div className="cc-bar sticky top-[var(--fd-docs-row-3,0px)] z-20 flex flex-col gap-2 rounded-lg border border-fd-border bg-fd-card/95 p-2 shadow-sm backdrop-blur sm:p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className={`${more ? 'flex' : 'hidden'} w-full flex-wrap gap-2 max-sm:order-last sm:contents`}>
            <div role="group" aria-label="Cities" className="inline-flex rounded-md border border-fd-border">
              {MODES.map((m) => <button key={m.key} type="button" aria-pressed={mode === m.key} title={m.tip} onClick={() => switchMode(m.key)} className={seg(mode === m.key)}>{m.label}</button>)}
            </div>
            <div role="group" aria-label="Footprint" className="inline-flex rounded-md border border-fd-border">
              {FOOTPRINTS.map((f) => <button key={f.key} type="button" aria-pressed={fl.footprint === f.key} title={f.tip} onClick={() => set({ footprint: f.key })} className={seg(fl.footprint === f.key)}>{f.label}</button>)}
            </div>
          </div>
          <input type="search" value={fl.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search a city or country…" aria-label="Search a city or country"
            className="h-8 min-w-0 flex-1 basis-40 rounded-md border border-fd-border bg-fd-background px-2 text-sm outline-none focus:border-fd-primary" />
          <button type="button" aria-expanded={more} aria-controls="cc-more" onClick={() => setMore((m) => !m)} className={`${chip(more || folded > 0)} h-8 sm:hidden`}>
            Filters{folded ? <span className="rounded-full bg-fd-primary px-1.5 text-[10px] font-medium leading-4 text-fd-primary-foreground tabular-nums">{folded}</span> : null}
            <span aria-hidden className={`text-[10px] transition-transform ${more ? 'rotate-180' : ''}`}>▾</span>
          </button>
          <div className={`${more ? 'flex' : 'hidden'} w-full flex-wrap gap-2 max-sm:order-last sm:contents`}>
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
        </div>
        <div id="cc-more" className={`${more ? 'flex' : 'hidden'} max-h-[55vh] flex-wrap items-center gap-1.5 overflow-y-auto sm:flex sm:max-h-none sm:overflow-visible`}>
          {KINDS.map((k) => (
            <button key={k.key} type="button" aria-pressed={fl.kinds.includes(k.key)} onClick={() => toggleKind(k.key)} className={chip(fl.kinds.includes(k.key))} title={k.tip}>
              <Swatch kind={k.key} />{k.label}
            </button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-fd-border sm:inline-block" />
          <button type="button" aria-pressed={fl.open} onClick={() => { setFl((f) => ({ ...f, open: !f.open })); setLimit(50); }} className={chip(fl.open)} title="Count only open datasets: those of the open sets whose licence is stated (no licence unknown, no vendor or restricted set)">Open data only</button>
          <button type="button" aria-pressed={fl.hideBlankets} onClick={() => { setFl((f) => ({ ...f, hideBlankets: !f.hideBlankets })); setLimit(50); }} className={chip(fl.hideBlankets)}
            title={`Leave out the low-density national and regional lidar: ${data.rules.blanket}`}>Hide lidar blankets</button>
          <button type="button" aria-pressed={fl.coveredOnly} onClick={() => { setFl((f) => ({ ...f, coveredOnly: !f.coveredOnly })); setLimit(50); }} className={chip(fl.coveredOnly)}
            title="The Sankey and the table keep only the cities that a selected kind covers at the threshold (the tiles and bars always give shares of every city in view)">Covered only</button>
          <label className={`inline-flex items-center gap-1.5 text-xs ${MUTED}`}>
            Covered
            <select aria-label="Coverage threshold" className={select} value={fl.threshold} onChange={(e) => set({ threshold: Number(e.target.value) })}>
              {THRESHOLDS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
            </select>
          </label>
          <span className={`ml-auto text-xs tabular-nums ${MUTED}`}>{fmt(inView.length)} of {fmt(cities.length)} cities</span>
        </div>
      </div>

      {/* the numbers in a sentence: always the filters' */}
      <p className="text-sm text-fd-foreground" aria-live="polite">
        Of the {fmt(inView.length)} {inView.length === cities.length ? scope : `${scope} in view`}, <strong>{fmt(anyCovered)}</strong> have {thr} of their {fpLabel} covered by
        {kindsOn.length === KINDS.length ? ' at least one kind of 3D data' : ` ${kindsOn.map((k) => k.phrase).join(', ') || 'no kind'}`}
        {fl.open ? ' from open data' : <> (<strong>{fmt(anyOpen)}</strong> with open data alone)</>}
        {ranked.length ? <>: {ranked.map((k, i) => <Fragment key={k.key}>{i ? ', ' : ''}{fmt(k.covered)} by {k.phrase}</Fragment>)}</> : null}.
        {fl.hideBlankets ? ' National and regional lidar blankets left out.' : ''} <span className={MUTED}>Data of {data.generatedAt.slice(0, 10)}.</span>
      </p>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Any selected kind" value={anyCovered} of={inView.length} sub={fl.open ? '' : `${fmt(anyOpen)} open`} />
        {kpi.map((k) => (
          <div key={k.key} className={fl.kinds.includes(k.key) ? '' : 'opacity-45'}>
            <Tile label={k.label} kind={k.key} value={k.covered} of={inView.length} sub={`${fmt(k.touched)} touched`} />
          </div>
        ))}
      </div>
      <p className={`-mt-2 text-xs ${MUTED}`}>
        Cities with {thr} of their {fpLabel} covered{fl.open ? ' by open data' : ''}. <em>Touched</em>: at least one dataset reaches into the {fpLabel}, however little (shown grey, never counted as covered).
      </p>

      {/* charts */}
      <div className="grid gap-3 md:grid-cols-2">
        <Bars title="Cities covered, by kind" note={`${thr} of the ${fpLabel}${fl.open ? ', open' : ''}`}
          rows={ranked.map((k) => ({
            key: k.key, label: k.label, value: k.covered, total: inView.length, color: `var(--cc-${k.key})`,
            tip: `${k.label}: ${k.covered} of ${inView.length} cities covered ${thr}, ${k.touched} touched`,
          }))} />
        <Bars title="Cities covered, by continent" note={`any of ${kindsOn.length === KINDS.length ? 'the kinds' : kindsOn.map((k) => k.short).join(', ') || 'no kind'}`}
          rows={byContinent.map((c) => ({
            key: c.key, label: c.key, value: c.covered, total: c.total, color: 'var(--cc-accent)',
            tip: `${c.key}: ${c.covered} of ${c.total} cities (${Math.round((c.covered / c.total) * 100)}%)`,
          }))} />
      </div>

      {sankey.nodes[0].value === 0 ? (
        <p className={`rounded-lg border border-dashed border-fd-border p-4 text-center text-xs ${MUTED}`}>No city covered under these filters, so no Sankey.</p>
      ) : <CityCoverageSankey nodes={sankey.nodes} links={sankey.links} caption={<>
        Band width = cities{fl.coveredOnly ? <>, the covered ones only (turn <em>Covered only</em> off to see the cities not covered too)</> : null}. A covered city goes to the kind that covers most of its {fpLabel} (among the selected kinds),
        then to <span style={{ color: 'var(--sk-open)' }}>■</span> open when open data alone covers it {thr}, else to <span style={{ color: 'var(--sk-unknown)' }}>■</span> licence unknown
        when it takes the datasets whose source states no licence, else to <span style={{ color: 'var(--sk-nonopen)' }}>■</span> not open.
      </>} />}

      {/* table */}
      <div>
        <div className={`mb-1.5 flex flex-wrap items-center gap-2 text-xs ${MUTED}`}>
          <span className="tabular-nums">{fmt(rows.length)} cities</span>
          {fl.coveredOnly ? <span>covered only</span> : null}
          <span className="ml-auto">Badge: the {fpLabel}; below it, the {fl.footprint === 'metro' ? 'centre' : 'metro'}. Click a row for its datasets.</span>
        </div>
        <div className="overflow-x-auto rounded-lg border border-fd-border">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-fd-muted/60 text-xs text-fd-muted-foreground">
              <tr>
                <Th k="name">City</Th>
                <Th k="continent">Continent</Th>
                <Th k="pop" right tip={data.mode === '1m' ? 'Natural Earth pop_max: the metropolitan population' : 'GeoNames population: the place itself'}>Population</Th>
                <Th k="area" right tip={`Metro footprint: ${data.rules.metro}`}>Area km²</Th>
                {KINDS.map((k) => (
                  <Th key={k.key} k={k.key} tip={`${k.tip}. Share of the ${fpLabel} covered.`}>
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
                      <td className="px-2 py-1.5 text-right text-xs tabular-nums" title={c.src === 'u' ? 'Urban-area polygon' : 'Circle (no urban-area polygon)'}>
                        {fmt(c.areaKm2)}{c.src === 'c' ? <span className={MUTED}> ○</span> : null}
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
                <tr><td colSpan={4 + KINDS.length} className={`px-3 py-6 text-center text-xs ${MUTED}`}>No city matches these filters{fl.coveredOnly ? ' (Covered only is on)' : ''}.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {rows.length > limit ? (
          <button type="button" onClick={() => setLimit(rows.length)} className={`${chip(false)} mt-2`}>Show all {fmt(rows.length)}</button>
        ) : null}
        <p className={`mt-2 text-xs ${MUTED}`}>
          Built {data.generatedAt.slice(0, 10)} from {fmt(data.datasets.total)} datasets ({fmt(data.datasets.blankets)} lidar blankets;
          footprints from the top-most content tiles for {fmt(data.datasets.metric.content)}, the baked outline for {fmt(data.datasets.metric.baked)}, a sphere for {fmt(data.datasets.metric.sphere)}).
          ○ metro footprint is a circle (no urban-area polygon). Cities: {data.citySource}.
        </p>
      </div>
    </div>
  );
}

/**
 * World → continent → [covered or not] → main kind → licence class, for the cities given (the ones in view, or with
 * "Covered only" just the covered ones: then no "not covered" branch and no covered column, continents go straight to
 * the kinds). Every other filter (kinds, threshold, footprint, open only, blankets) acts through cov() and anyKind().
 */
function flowOf(cities: City[], fl: Filters): { nodes: SankeyNode[]; links: SankeyLink[] } {
  const split = !fl.coveredOnly;
  const nodes: SankeyNode[] = [{ id: 'world', column: 0, label: split ? 'Cities' : 'Covered cities', value: cities.length, color: 'var(--cc-world)' }];
  const links: SankeyLink[] = [];
  const add = (source: string, target: string) => {
    const l = links.find((x) => x.source === source && x.target === target);
    if (l) l.value++; else links.push({ source, target, value: 1 });
  };
  const count = new Map<string, number>();
  const bump = (id: string) => count.set(id, (count.get(id) ?? 0) + 1);
  for (const c of cities) {
    const cont = `cont:${c.continent}`;
    bump(cont); add('world', cont);
    const best = fl.kinds.map((k) => ({ k, f: cov(c, k, fl, fl.footprint).f })).filter((x) => x.f >= fl.threshold)
      .sort((a, b) => b.f - a.f || ALL_KINDS.indexOf(a.k) - ALL_KINDS.indexOf(b.k))[0];
    if (!best) { if (split) { bump('none'); add(cont, 'none'); } continue; }
    const kind = `kind:${best.k}`;
    if (split) { bump('covered'); add(cont, 'covered'); add('covered', kind); } else add(cont, kind);
    bump(kind);
    // three licence classes: open alone covers it; else open with the datasets of unknown licence; else not open
    const lic = anyKind(c, fl, true) ? 'open' : knownCovers(c, fl) ? 'unknown' : 'nonopen';
    bump(lic); add(kind, lic);
  }
  const conts = [...count].filter(([id]) => id.startsWith('cont:')).sort((a, b) => b[1] - a[1]);
  for (const [id, v] of conts) nodes.push({ id, column: 1, label: id.slice(5), value: v, color: 'var(--cc-accent)' });
  const k0 = split ? 3 : 2;
  if (split) {
    nodes.push({ id: 'covered', column: 2, label: 'Covered', value: count.get('covered') ?? 0, color: 'var(--cc-accent)' });
    nodes.push({ id: 'none', column: 2, label: 'Not covered', value: count.get('none') ?? 0, color: 'var(--cc-none)' });
  }
  for (const k of KINDS) nodes.push({ id: `kind:${k.key}`, column: k0, label: k.label, value: count.get(`kind:${k.key}`) ?? 0, color: `var(--cc-${k.key})` });
  nodes.push({ id: 'open', column: k0 + 1, label: 'Open data', value: count.get('open') ?? 0, color: 'var(--sk-open)' });
  nodes.push({ id: 'unknown', column: k0 + 1, label: 'Licence unknown', value: count.get('unknown') ?? 0, color: 'var(--sk-unknown)', note: 'Covered only with datasets whose source states no licence, with or without open data' });
  nodes.push({ id: 'nonopen', column: k0 + 1, label: 'Not open', value: count.get('nonopen') ?? 0, color: 'var(--sk-nonopen)', note: 'Covered only with vendor or restricted data' });
  return { nodes, links };
}

function Details({ c, fl }: { c: City; fl: Filters }) {
  const [ds, setDs] = useState<Datasets | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { load<Datasets>('city-coverage-datasets.json').then(setDs, (e) => setError(String(e?.message ?? e))); }, []);
  const any = KINDS.filter((k) => c.ds[k.key]?.length);
  const href = (u: string | null) => (u && ds ? `${ds.viewerPrefix}${encodeURIComponent(u.startsWith('~') ? ds.server + u.slice(1) : u)}` : null);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <span className={MUTED}>
        {c.lat.toFixed(3)}, {c.lon.toFixed(3)} · metro {fmt(c.areaKm2)} km² ({c.src === 'u' ? 'urban area' : 'circle'}, radius ≤ {c.radiusKm} km) · centre {fmt(Math.round(Math.PI * c.centreKm ** 2))} km² (radius {c.centreKm} km)
        {fl.open ? ' · all datasets listed; the badges count open ones only' : ''}
      </span>
      {any.length === 0 ? <span className={MUTED}>No dataset of the aggregate sets in this footprint.</span> : error ? <span className={MUTED}>Could not load the datasets ({error}).</span> : !ds ? <span className={MUTED}>Loading the datasets…</span> : (
        <div className="grid gap-x-6 gap-y-3 lg:grid-cols-2">
          {any.map((k) => {
            const n = cov(c, k.key, fl, fl.footprint).n;
            const list = c.ds[k.key]!.filter(([i]) => !(fl.hideBlankets && ds.list[i][3] & 2));
            if (!list.length) return null;
            return (
              <div key={k.key} className="min-w-0">
                <div className="mb-0.5 flex items-center gap-1.5 font-medium text-fd-foreground"><Swatch kind={k.key} />{k.label}
                  <span className={`font-normal ${MUTED}`}>{n} dataset{n === 1 ? '' : 's'} in the {fl.footprint === 'metro' ? 'metro footprint' : 'centre'}{n > list.length ? `, largest ${list.length}` : ''}</span>
                </div>
                <div className={`grid grid-cols-[1fr_auto_auto] gap-x-2 text-[10px] ${MUTED}`}><span /><span className="w-9 text-right">metro</span><span className="w-9 text-right">centre</span></div>
                <ul className="flex flex-col gap-0.5">
                  {list.map(([i, fM, fC]) => {
                    const [name, setName, , flags, metric, density, link] = ds.list[i];
                    const url = href(link);
                    return (
                      <li key={i} className="grid min-w-0 grid-cols-[1fr_auto_auto] items-baseline gap-x-2">
                        <span className="flex min-w-0 items-baseline gap-1.5">
                          {url ? <a href={url} target="_blank" rel="noreferrer" className="truncate text-fd-foreground underline decoration-fd-border underline-offset-2 hover:decoration-fd-primary" title={`${name}: open it in the viewer`}>{name}</a>
                            : <span className="truncate" title={name}>{name}</span>}
                          <code className={`shrink-0 text-[11px] ${MUTED}`}>{setName}</code>
                          {flags & 4 ? <span className={`shrink-0 text-[10px] ${MUTED}`} title="Licence unknown: its source states no licence and no term">licence unknown</span>
                            : flags & 1 ? null : <span className={`shrink-0 text-[10px] ${MUTED}`} title="Not open data (vendor or restricted set)">not open</span>}
                          {flags & 2 ? <span className={`shrink-0 text-[10px] ${MUTED}`} title="National or regional lidar blanket">blanket</span> : null}
                          {density ? <span className="shrink-0 rounded border border-fd-border px-1 text-[10px] tabular-nums" title="Density or ground sampling distance, from the set entry">{density}</span> : null}
                          <span className={`shrink-0 text-[10px] ${MUTED}`} title={metric === 'c' ? 'Footprint: the top-most tiles that hold content' : metric === 's' ? 'Footprint: the bounding sphere (no outline baked)' : 'Footprint: the outline baked into the set file'}>
                            {metric === 'c' ? '▦' : metric === 's' ? '◯' : ''}
                          </span>
                        </span>
                        <span className="w-9 text-right tabular-nums">{pct(fM)}</span>
                        <span className="w-9 text-right tabular-nums">{pct(fC)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      <span className={`text-[10px] ${MUTED}`}>Names open the dataset in the 3dtiled viewer. ▦ footprint from its content tiles · ◯ from its bounding sphere · otherwise the outline baked into the set.</span>
    </div>
  );
}

// kind colours: the first five slots of a validated categorical order, stepped for each theme; text never wears them
const CSS = `
.cc { --cc-mesh:#257de0; --cc-pointcloud:#f47230; --cc-lod1:#00b894; --cc-lod2:#f2a600; --cc-splat:#ee7fac; --cc-accent:#257de0; --cc-world:#64748b; --cc-none:#94a3b8; --cc-track:color-mix(in oklab, var(--color-fd-muted-foreground) 16%, transparent); }
.dark .cc { --cc-mesh:#338ced; --cc-pointcloud:#e76624; --cc-lod1:#00a888; --cc-lod2:#d28e05; --cc-splat:#e24d8b; --cc-accent:#338ced; --cc-world:#94a3b8; --cc-none:#64748b; --cc-track:color-mix(in oklab, var(--color-fd-muted-foreground) 22%, transparent); }
.cc .cc-bar-row:hover, .cc .cc-bar-row:focus-visible { background: var(--color-fd-accent); outline: none; }
`;
