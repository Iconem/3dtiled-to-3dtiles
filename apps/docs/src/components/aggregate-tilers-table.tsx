'use client';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

// Which program wrote the tilesets of the aggregate sets (guide/aggregate-tilers.mdx): three tables, by format, by
// set and by kind of signal. Data: public/data/aggregate-tilers.json, written by scripts/tilers/tilers-stats.mjs from
// the `tiler` and `tiler_from` fields of the set files. Fetched once, after hydration, shared by the three tables
// (the way aggregate-sources-table.tsx loads its data).

type Program = {
  name: string; special?: 'unnamed' | 'unread'; lastWriter?: boolean; total: number;
  formats: Record<string, number>; kinds: Record<string, number>; sets: Record<string, number>;
};
type Kind = { key: string; label: string; note: string; inferred?: boolean; publisher?: boolean; total: number; from: [string, number][] };
type Data = {
  generatedAt: string; checked: string | null; addresses: number; entries: number; named: number; formats: string[];
  kinds: Kind[]; sets: { key: string; entries: number; named: number; unread: number }[]; programs: Program[];
};

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const MUTED = 'text-fd-muted-foreground';
const FORMAT_LABEL: Record<string, string> = { '3dtiles': '3D Tiles', i3s: 'I3S', potree: 'Potree', copc: 'COPC', ept: 'EPT', sog: 'SOG', lcc2: 'LCC2' };
const SMALL = 3;   // programs with fewer addresses go on one "Others" row
const SHOWN = 8;   // programs listed by name on a set's row
const fmt = (n: number) => n.toLocaleString('en-US');

let DATA: Data | null = null;
let loading: Promise<void> | null = null;
let loadError: string | null = null;
const listeners = new Set<() => void>();
function loadData() {
  loading ??= fetch(`${BASE}/data/aggregate-tilers.json`)
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .then((d: Data) => { DATA = d; })
    .catch((e) => { loadError = String(e?.message ?? e); })
    .finally(() => listeners.forEach((l) => l()));
  return loading;
}
function useData(): Data | null {
  const d = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => DATA, () => null);
  useEffect(() => { loadData(); }, []);
  return d;
}

function Frame({ children }: { children: ReactNode }) {
  return <div className="not-prose my-4 overflow-x-auto rounded-lg border border-fd-border text-sm"><table className="w-full border-collapse text-left">{children}</table></div>;
}
const TH = 'px-2 py-1.5';
const TD = 'px-2 py-1 text-xs';
const NUM = `${TD} text-right tabular-nums`;

function Loading({ data }: { data: Data | null }) {
  if (data) return null;
  return <p className={`text-sm ${MUTED}`}>{loadError ? `Could not load the tiler data (${loadError}).` : 'Loading the tiler counts…'}</p>;
}

/** The marks after a program's name: how many of its addresses are inferred, or the publisher's words. */
function Marks({ p, kinds }: { p: Program; kinds: Kind[] }) {
  const inferred = kinds.filter((k) => k.inferred).reduce((s, k) => s + (p.kinds[k.key] ?? 0), 0);
  const words = kinds.filter((k) => k.publisher).reduce((s, k) => s + (p.kinds[k.key] ?? 0), 0);
  if (!inferred && !words) return null;
  return (
    <span className={`ml-1.5 ${MUTED}`}>
      {inferred ? <span className="mr-1 rounded border border-amber-500/50 px-1 text-[10px] text-amber-700 dark:text-amber-300" title="the name comes from a GUID this program is inferred to write (I3S)">{inferred === p.total ? 'inferred' : `${fmt(inferred)} inferred`}</span> : null}
      {words ? <span className="rounded border border-fd-border px-1 text-[10px]" title="the name comes from the publisher's ArcGIS item or layer name, not from the files">{words === p.total ? 'publisher’s words' : `${fmt(words)} publisher’s words`}</span> : null}
    </span>
  );
}

const Special = ({ p }: { p: Program }) => <span className="italic">{p.name}</span>;

/** Program × format: one row per program (the small ones on one row), then the unnamed and unread addresses. */
export function TilersByFormat() {
  const data = useData();
  if (!data) return <Loading data={data} />;
  const cols = data.formats;
  const named = data.programs.filter((p) => !p.special);
  const big = named.filter((p) => p.total >= SMALL), small = named.filter((p) => p.total < SMALL);
  const special = data.programs.filter((p) => p.special);
  const others: Program = { name: 'others', total: 0, formats: {}, kinds: {}, sets: {} };
  for (const p of small) { others.total += p.total; for (const [k, v] of Object.entries(p.formats)) others.formats[k] = (others.formats[k] ?? 0) + v; }
  const cells = (p: Program) => <>
    {cols.map((c) => <td key={c} className={NUM}>{p.formats[c] ? fmt(p.formats[c]) : ''}</td>)}
    <td className={`${NUM} font-medium`}>{fmt(p.total)}</td>
  </>;
  return (
    <Frame>
      <thead><tr className="bg-fd-card text-xs">
        <th className={TH}>Program</th>{cols.map((c) => <th key={c} className={`${TH} text-right`}>{FORMAT_LABEL[c] ?? c}</th>)}<th className={`${TH} text-right`}>All</th>
      </tr></thead>
      <tbody>
        {big.map((p) => <tr key={p.name} className="border-t border-fd-border"><td className={TD}>{p.name}<Marks p={p} kinds={data.kinds} /></td>{cells(p)}</tr>)}
        {small.length ? (
          <tr className="border-t border-fd-border"><td className={TD}>Others, 1 or 2 addresses each: <span className={MUTED}>{small.map((p) => p.name).join(', ')}</span></td>{cells(others)}</tr>
        ) : null}
        {special.map((p) => <tr key={p.name} className="border-t border-fd-border"><td className={TD}><Special p={p} /></td>{cells(p)}</tr>)}
        <tr className="border-t border-fd-border font-medium">
          <td className={TD}>All</td>
          {cols.map((c) => <td key={c} className={NUM}>{fmt(data.programs.reduce((s, p) => s + (p.formats[c] ?? 0), 0))}</td>)}
          <td className={NUM}>{fmt(data.addresses)}</td>
        </tr>
      </tbody>
    </Frame>
  );
}

/** Program × set: one row per set, its programs by count (entries, not addresses). */
export function TilersBySet() {
  const data = useData();
  if (!data) return <Loading data={data} />;
  return (
    <Frame>
      <thead><tr className="bg-fd-card text-xs">
        <th className={TH}>Set</th><th className={`${TH} text-right`}>Entries</th><th className={`${TH} text-right`}>Named</th><th className={TH}>Programs</th>
      </tr></thead>
      <tbody>
        {data.sets.map((s) => {
          const ps = data.programs.filter((p) => p.sets[s.key]).sort((a, b) => Number(!!a.special) - Number(!!b.special) || b.sets[s.key] - a.sets[s.key] || a.name.localeCompare(b.name));
          const namedPs = ps.filter((p) => !p.special), rest = ps.filter((p) => p.special);
          const more = namedPs.slice(SHOWN);
          return (
            <tr key={s.key} className="border-t border-fd-border align-top">
              <td className={TD}><code>{s.key}</code></td>
              <td className={NUM}>{fmt(s.entries)}</td>
              <td className={NUM}>{fmt(s.named)}</td>
              <td className={TD}>
                {namedPs.slice(0, SHOWN).map((p, i) => <span key={p.name}>{i ? ', ' : ''}{p.name} <span className="tabular-nums">{fmt(p.sets[s.key])}</span></span>)}
                {more.length ? <span>{namedPs.length > 0 ? ', ' : ''}{more.length} other programs <span className="tabular-nums">{fmt(more.reduce((a, p) => a + p.sets[s.key], 0))}</span></span> : null}
                {rest.map((p, i) => <span key={p.name} className={MUTED}>{namedPs.length || i ? '; ' : ''}<Special p={p} /> <span className="tabular-nums">{fmt(p.sets[s.key])}</span></span>)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </Frame>
  );
}

/** Program × kind of signal: what gave the name, most trusted first, with the programs each signal named. */
export function TilersBySignal() {
  const data = useData();
  if (!data) return <Loading data={data} />;
  return (
    <Frame>
      <thead><tr className="bg-fd-card text-xs">
        <th className={TH}>Signal</th><th className={`${TH} text-right`}>Addresses</th><th className={TH}>Programs</th>
      </tr></thead>
      <tbody>
        {data.kinds.map((k) => {
          const ps = data.programs.filter((p) => p.kinds[k.key]).sort((a, b) => b.kinds[k.key] - a.kinds[k.key] || a.name.localeCompare(b.name));
          return (
            <tr key={k.key} className="border-t border-fd-border align-top">
              <td className={TD}>
                <span className="font-medium">{k.label}</span>
                {k.inferred ? <span className="ml-1.5 rounded border border-amber-500/50 px-1 text-[10px] text-amber-700 dark:text-amber-300">inferred</span> : null}
                {k.publisher ? <span className={`ml-1.5 rounded border border-fd-border px-1 text-[10px] ${MUTED}`}>not the files</span> : null}
                <div className={MUTED}>{k.note}</div>
              </td>
              <td className={NUM}>{fmt(k.total)}</td>
              <td className={TD}>
                {ps.slice(0, SHOWN).map((p, i) => <span key={p.name}>{i ? ', ' : ''}{p.name} <span className="tabular-nums">{fmt(p.kinds[k.key])}</span></span>)}
                {ps.length > SHOWN ? <span>, {ps.length - SHOWN} other programs <span className="tabular-nums">{fmt(ps.slice(SHOWN).reduce((a, p) => a + p.kinds[k.key], 0))}</span></span> : null}
                {k.from.length > 1 ? <div className={MUTED}>{k.from.map(([f, n]) => `${f} ${fmt(n)}`).join(' · ')}</div> : null}
              </td>
            </tr>
          );
        })}
        {data.programs.filter((p) => p.special).map((p) => (
          <tr key={p.name} className="border-t border-fd-border"><td className={TD}><Special p={p} /></td><td className={NUM}>{fmt(p.total)}</td><td className={TD} /></tr>
        ))}
      </tbody>
    </Frame>
  );
}

/** One line: what the tables count, from the data's own figures. */
export function TilersTotals() {
  const data = useData();
  if (!data) return <Loading data={data} />;
  const unnamed = data.programs.find((p) => p.special === 'unnamed')?.total ?? 0;
  const unread = data.programs.find((p) => p.special === 'unread')?.total ?? 0;
  return (
    <p className="text-sm">
      {fmt(data.addresses)} different addresses ({fmt(data.entries)} entries in {data.sets.length} set files), read on {data.checked ?? '?'}:
      {' '}{fmt(data.named)} named by {data.programs.filter((p) => !p.special).length} programs, {fmt(unnamed)} not named by their files, {fmt(unread)} not read.
    </p>
  );
}
