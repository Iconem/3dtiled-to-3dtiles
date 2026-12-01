/**
 * A CRS field: free text with EPSG codes as suggestions, filtered as you type by code or name ("2154", "Lambert 93",
 * "UTM 31N"). A resolved code shows its name and, where the field is wide enough, its proj4 string after it; a pasted
 * proj4 or WKT string is kept as typed. Names and codes come from the whole EPSG database (epsg-db.ts,
 * @developmentseed/epsg, read on first use), the common codes of packages/core/epsg.js listed first; proj4 strings from
 * packages/core/epsg.js, else from epsg.io (the fallback, once per code). The copy button takes `EPSG:<n>` and its proj4.
 *
 * `accepts` are the kinds the tool reads (packages/tilers/tools.js): "local" is offered only where it is one of them.
 * `emit: 'proj4'` (PotreeConverter 1.x) keeps a bundled code as it is, since the CLI turns it into proj4, and replaces
 * a code it does not know with epsg.io's proj4 text, which is then shown as that code.
 */
import { Autocomplete } from '@base-ui/react/autocomplete';
import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from './bits';
import { dbName, epsgDbReady, loadEpsgDb, searchEpsgDb } from '../epsg-db';
import { cn } from '@/lib/utils';
import { crsKind, epsgList, proj4ForCode, searchEpsg } from '../../../../../packages/core/epsg.js';

export type CrsKind = 'epsg' | 'proj4' | 'wkt' | 'local';
interface Entry { code: string; name: string; proj4: string | null }

const LOCAL: Entry = { code: 'local', name: 'Local metres, no CRS', proj4: null };
const KIND_NAMES: Record<CrsKind, string> = { epsg: 'an EPSG code', proj4: 'a proj4 string', wkt: 'WKT', local: '"local"' };
const WKT_NAME = /^\w+\["([^"]+)"/;

// epsg.io: the lookups by code, the answers in (null: epsg.io does not know it), and the code a proj4 text came from
const looked = new Map<string, Promise<void>>();
const answers = new Map<string, { name: string; proj4: string } | null>();
const fromProj4 = new Map<string, string>();
function lookUp(n: string): Promise<void> {
  if (!looked.has(n)) {
    const text = (ext: string) => fetch(`https://epsg.io/${n}.${ext}`, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.text() : ''));
    looked.set(n, Promise.all([text('proj4'), text('wkt').catch(() => '')]).then(([p, w]) => {
      const proj4 = p.trim();
      if (!proj4.startsWith('+')) { answers.set(n, null); return; }
      fromProj4.set(proj4, `EPSG:${n}`);
      answers.set(n, { name: WKT_NAME.exec(w)?.[1] ?? '', proj4 });
    }).catch(() => { looked.delete(n); }));     // offline: asked again next time
  }
  return looked.get(n)!;
}
const codeOf = (v: string) => (crsKind(v) === 'epsg' ? v.trim().replace(/^epsg:/i, '') : null);
const bundled = (code: string): Entry | null => {
  const e = epsgList().find((x: { code: string }) => x.code === `EPSG:${code}`);
  return e ? { code: e.code, name: e.name, proj4: proj4ForCode(code) } : null;
};
const entryOf = (code: string): Entry | null => {
  const a = answers.get(code), b = bundled(code), name = dbName(code);
  if (b) return b;
  if (!name && !a) return null;
  return { code: `EPSG:${code}`, name: name || a?.name || '', proj4: a?.proj4 ?? null };
};

export function CrsCombo({ id, value, onChange, accepts = ['epsg', 'proj4', 'wkt'], emit, placeholder, disabled }: {
  id?: string; value: string; onChange: (v: string) => void; accepts?: CrsKind[]; emit?: 'epsg' | 'code' | 'proj4'; placeholder?: string; disabled?: boolean;
}) {
  const v = value.trim();
  const viaProj4 = fromProj4.has(v);
  const code = codeOf(v) ?? codeOf(fromProj4.get(v) ?? '');
  const [, rerender] = useState(0);
  const [typing, setTyping] = useState(false);   // a query being typed is not flagged until the field is left

  // the whole database, read once on the first CRS field shown
  useEffect(() => { if (!epsgDbReady()) void loadEpsgDb().then(() => rerender((n) => n + 1)); }, []);

  // A code whose proj4 is not bundled: epsg.io, a moment after the field stops changing (its name comes from the
  // database). A tool that reads proj4 only gets the answer's proj4 text in place of the code.
  const needsProj4 = emit === 'proj4' && !!code && !proj4ForCode(code);
  useEffect(() => {
    if (!code || proj4ForCode(code)) return;
    let stale = false;
    const timer = setTimeout(async () => {
      await lookUp(code);
      if (stale) return;
      rerender((n) => n + 1);
      const a = answers.get(code);
      if (a && emit === 'proj4' && codeOf(v) === code) onChange(a.proj4);
    }, answers.has(code) ? 0 : 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [code]);

  const shown: Entry | null = v.toLowerCase() === 'local' ? LOCAL : code ? entryOf(code) : null;
  const unknown = !!code && answers.get(code) === null;
  const kind = (crsKind(v) === 'other' ? 'wkt' : crsKind(v)) as CrsKind;
  const invalid = !typing && !!v && (!accepts.includes(kind) || (unknown && needsProj4));
  const items = useMemo(() => {
    // a pasted proj4 or WKT string suggests nothing: it is kept as it is
    if (kind === 'proj4' || (kind === 'wkt' && v.length > 24)) return [];
    const hits: Entry[] = searchEpsg(v).map((e: { code: string; name: string }) => ({ ...e, proj4: null }));
    // then any other code of the database whose name or number matches
    const seen = new Set(hits.map((h) => h.code));
    for (const e of searchEpsgDb(v, Math.max(0, 60 - hits.length), seen)) hits.push({ code: e.code, name: e.name, proj4: null });
    if (accepts.includes('local') && (!v || /^(l|lo|loc|loca|local|metres?|meters?)$/i.test(v))) hits.unshift(LOCAL);
    return hits;
  }, [v, kind, accepts, epsgDbReady()]);
  // what the copy button takes: the code and its proj4 string, or a pasted string as it is
  const copyText = shown && shown.code.startsWith('EPSG:') ? [shown.code, shown.proj4].filter(Boolean).join(' ') : v;
  const help = !invalid ? undefined
    : unknown && needsProj4 ? `EPSG:${code} is not known here nor on epsg.io: paste its proj4 string`
    : `This tool takes ${accepts.map((k) => KIND_NAMES[k]).join(' or ')}`;

  return (
    <div className="flex min-w-0 items-center gap-1">
    <Autocomplete.Root items={items} filteredItems={items} value={value} onValueChange={(x) => onChange(x)} openOnInputClick autoHighlight disabled={disabled}
      itemToStringValue={(x: Entry) => x.code}>
      <div data-crs={shown?.code ?? ''} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} title={help ?? (shown?.proj4 || undefined)}
        className={cn('flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25',
          invalid && 'border-destructive/60 focus-within:border-destructive/60 focus-within:ring-destructive/20', disabled && 'opacity-50')}>
        {/* a proj4 text looked up for a code: the code and its name first, the text itself after them */}
        {viaProj4 && shown && <span className="flex-none">{shown.code}</span>}
        {viaProj4 && shown?.name && <span className="max-w-[40%] flex-none truncate text-muted-foreground">{shown.name}</span>}
        <Autocomplete.Input id={id} spellCheck={false} placeholder={placeholder} aria-invalid={invalid || undefined}
          className={cn('h-full min-w-0 bg-transparent outline-none placeholder:text-muted-foreground/70',
            viaProj4 ? 'flex-1 font-mono text-xs text-muted-foreground' : shown ? 'max-w-[60%] flex-none field-sizing-content' : 'flex-1')} />
        {shown && !viaProj4 && (
          <span className="min-w-0 flex-1 truncate text-muted-foreground">
            {shown.name}
            {shown.proj4 && <span className="ml-2 font-mono text-xs text-muted-foreground/60">{shown.proj4}</span>}
          </span>
        )}
      </div>
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={6} align="start" className="isolate z-50">
          <Autocomplete.Popup className="[&:has([data-empty])]:hidden w-[max(var(--anchor-width),24rem)] max-w-(--available-width) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Autocomplete.List className="max-h-[min(20rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0">
              {(x: Entry) => (
                <Autocomplete.Item key={x.code} value={x} data-code={x.code}
                  className="flex cursor-pointer items-baseline gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground">
                  <span className="w-12 flex-none font-mono text-xs">{x.code.replace(/^EPSG:/, '')}</span>
                  <span className="min-w-0 flex-1 truncate">{x.name}</span>
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
    <CopyButton text={copyText} title={shown?.proj4 ? `Copy "${shown.code} ${shown.proj4}"` : 'Copy'} variant="ghost" className="size-8 flex-none" />
    </div>
  );
}
