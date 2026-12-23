/**
 * Aggregate sets: the manifests in the app's sets folder (src/bun/aggregate-sets.ts), each served as one mosaic,
 * `/aggregate/tileset.json?set=<name>&nest=geodetic`. A manifest is imported from a file (Import…), or from the
 * dataset field with the format *Aggregate set* (a path or a URL: *Add to sets*). One whose datasets carry no bounds
 * yet is baked on import (scripts/aggregate-bake-bounds.mjs: each dataset's placement written into the manifest, so
 * the mosaic answers without fetching every dataset's root); *Bake bounds* does it again later.
 *
 * A manifest's URLs are often share links: the list shows names and counts only.
 */
import { PackageIcon, Trash2Icon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from '@/components/ui/combobox';
import { cn } from '@/lib/utils';
import type { AggregateSetInfo } from '../shared/rpc-schema';
import type { AppModel } from './App';
import { Chip, CopyButton, Field, FoldCard, Hint, StepTitle, Tip } from './components/bits';
import { base, pickDataset, pickerAvailable, pickerRpc } from './host';
import { aggregateUrl } from './urls';

const BAKE = 'scripts/aggregate-bake-bounds.mjs';
/** Sent on `window` by an import made elsewhere (the dataset card), with the set's name as detail. */
export const SETS_CHANGED = 'aggregate-sets-changed';

/** Import a manifest (a path or a URL) into the sets folder from anywhere in the window: its set name, or null (said why). */
export async function importManifest(src: string, say: AppModel['say']): Promise<string | null> {
  if (!pickerAvailable() || !pickerRpc) { say('Import a manifest from the desktop app.', 'err'); return null; }
  const r = await pickerRpc.request.aggregateSets({ action: 'import', src }).catch((e) => ({ dir: '', shared: null, sets: [] as AggregateSetInfo[], error: String(e), imported: undefined }));
  if (r.error || !r.imported) { say(r.error ?? 'Not imported.', 'err'); return null; }
  const s = r.sets.find((x) => x.name === r.imported);
  say(`Set ${r.imported}: ${s?.count ?? '?'} datasets.${s && s.bounded === 0 ? ' Baking their bounds…' : ''}`, 'ok');
  window.dispatchEvent(new CustomEvent(SETS_CHANGED, { detail: r.imported }));
  return r.imported;
}

/** The server's built-in sets the picker and the card list, in this order; the others still answer when their name is typed. */
const BUILTIN_SHOWN = ['open', 'open-regional', 'open-nc', 'licence-unknown', 'world-sampler', 'openheritage3d', 'world', 'world-small', 'world-large', 'world-all', 'cities', 'photomeshes-world', 'esri-sites', 'vendor-meshes', 'buildings-3d', 'plateau', 'heritage-meshes', 'restricted-meshes', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa', 'vendor-scans', 'small-scans', 'flai', 'lidar-usa-regional'];
type SetRow = { name: string; label: string; count: number | null; where: 'built-in' | 'local' | 'shared' };

/**
 * The set names the app's server knows (its demo.json: built-in sets, the app's folder and the shared one, unlisted
 * ones included on this machine), with where each lives, asked again after an import.
 */
function useSetRows(): SetRow[] {
  const [rows, setRows] = useState<SetRow[]>([]);
  useEffect(() => {
    if (!base) return;
    const load = async () => {
      const demo: Record<string, { label?: string; count?: number }> = await fetch(`${base}/aggregate/demo.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      const mine = pickerRpc ? await pickerRpc.request.aggregateSets({ action: 'list' }).then((r) => r.sets).catch(() => [] as AggregateSetInfo[]) : [];
      const own = new Map(mine.map((s) => [s.name, s]));
      const out: SetRow[] = mine.map((s) => ({ name: s.name, label: s.label ?? s.name, count: s.count, where: s.shared ? 'shared' : 'local' }));
      for (const name of BUILTIN_SHOWN) {
        const v = demo[name];
        if (v && !own.has(name)) out.push({ name, label: v.label ?? name, count: v.count ?? null, where: 'built-in' });
      }
      setRows(out);
    };
    void load();
    window.addEventListener(SETS_CHANGED, load);
    return () => window.removeEventListener(SETS_CHANGED, load);
  }, []);
  return rows;
}

/**
 * The dataset field while the format is *Aggregate set*: a set name, picked from the list as you type, or a manifest's
 * path or URL typed or pasted as is.
 */
export function SetField({ id, value, onChange, placeholder, className }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const rows = useSetRows();
  const byName = new Map(rows.map((r) => [r.name, r]));
  const pathLike = /[\\/]/.test(value);
  return (
    <Combobox items={rows.map((r) => r.name)} inputValue={value} onInputValueChange={(v) => onChange(String(v ?? ''))} autoHighlight={false}>
      <ComboboxInput id={id} aria-label="Aggregate set: a set name, or a manifest path or URL" placeholder={placeholder} autoComplete="off" spellCheck={false} className={cn('h-9', className)} />
      <ComboboxContent className="min-w-72">
        {!pathLike && <ComboboxEmpty>No set by that name. A manifest path or URL works too.</ComboboxEmpty>}
        <ComboboxList>
          {(name: string) => {
            const r = byName.get(name);
            return (
              <ComboboxItem key={name} value={name} data-set-choice={name} className="py-1">
                <span className="min-w-0 flex-1 truncate" title={r?.label}>{name}</span>
                {r?.count != null && <span className="text-xs text-muted-foreground tabular-nums">{r.count}</span>}
                <Chip className="h-4 px-1.5">{r?.where ?? 'built-in'}</Chip>
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

/** A folder under %LOCALAPPDATA% as Windows writes it, shorter than the user's whole path. */
const shortDir = (dir: string) => dir.replace(/^[A-Za-z]:\\Users\\[^\\]+\\AppData\\Local\\/i, '%LOCALAPPDATA%\\');

/** Settings: a shared folder of sets (a NAS), served beside the app's own folder. */
export function SharedSetsFolder({ say }: { say: AppModel['say'] }) {
  const [shared, setShared] = useState<string | null>(null);
  const [dir, setDir] = useState('');
  const host = pickerAvailable() && !!pickerRpc;
  useEffect(() => { if (host) void pickerRpc!.request.aggregateSets({ action: 'list' }).then((r) => { setShared(r.shared); setDir(r.dir); }).catch(() => {}); }, [host]);
  if (!host) return null;
  async function choose(folder: string | null) {
    const r = await pickerRpc!.request.aggregateSets({ action: 'shared', folder }).catch((e) => ({ shared, error: String(e), sets: [] as AggregateSetInfo[] }));
    if (r.error) return say(r.error, 'err');
    setShared(r.shared);
    window.dispatchEvent(new CustomEvent(SETS_CHANGED, { detail: '' }));
    say(r.shared ? `Sets of ${r.shared}: ${r.sets.filter((s) => s.shared).length} found.` : 'No shared sets folder.', 'ok');
  }
  async function browse() {
    try { const picked = await pickDataset({ directory: true }); if (picked?.[0]) await choose(picked[0]); }
    catch (e) { say(`Folder picker failed: ${e}`, 'err'); }
  }
  return (
    <Field label="Shared sets folder" info={<p className="m-0">A folder of set manifests (a NAS share, a synced folder), served by their file names beside the app's own sets, read again at each request. A set of the same name in the app's folder wins.</p>}>
      <div className="flex items-center gap-1">
        {shared
          ? <Hint id="shared-sets-folder" className="m-0 min-w-0 flex-1 truncate" title={shared}>{shared}</Hint>
          : <Tip text={dir ? `None: the app's own folder only,\n${dir}` : 'None: the app\'s own folder only'}><Hint id="shared-sets-folder" className="m-0 min-w-0 flex-1 truncate">{dir ? shortDir(dir) : 'None'}</Hint></Tip>}
        <Button id="shared-sets-browse" size="sm" variant="outline" onClick={() => void browse()}>Choose…</Button>
        {shared && <Button id="shared-sets-clear" size="sm" variant="ghost" onClick={() => void choose(null)}>Clear</Button>}
      </div>
    </Field>
  );
}

/** The sets folder, through the main process; a job per set while it bakes. */
export function useAggregateSets(say: AppModel['say']) {
  const host = pickerAvailable() && !!pickerRpc;
  const [sets, setSets] = useState<AggregateSetInfo[] | null>(null);
  const [dir, setDir] = useState('');
  const [shared, setSharedDir] = useState<string | null>(null);
  const [baking, setBaking] = useState<Record<string, { id: string; line: string }>>({});

  const apply = useCallback((r: { dir: string; shared?: string | null; sets: AggregateSetInfo[]; error?: string } | null) => {
    if (!r) return null;
    setSets(r.sets); setDir(r.dir); setSharedDir(r.shared ?? null);
    if (r.error) say(r.error, 'err');
    return r;
  }, [say]);
  const refresh = useCallback(async () => (host ? apply(await pickerRpc!.request.aggregateSets({ action: 'list' }).catch(() => null)) : null), [host, apply]);
  useEffect(() => {
    void refresh();
    // the dataset card imports too (Add to sets): it says so with this event, with the set's name
    const on = (e: Event) => { void refresh().then((r) => { const n = (e as CustomEvent<string>).detail; const s = n ? r?.sets.find((x) => x.name === n) : undefined; if (s && s.bounded === 0) void bakeRef.current?.(s); }); };
    window.addEventListener(SETS_CHANGED, on);
    return () => window.removeEventListener(SETS_CHANGED, on);
  }, [refresh]);

  const bakeRef = useRef<((s: AggregateSetInfo) => Promise<void>) | null>(null);
  async function bake(s: AggregateSetInfo) {
    if (!host || !base || baking[s.name]) return;
    try {
      const { id } = await pickerRpc!.request.runCli({ args: [BAKE, s.file, `--server=${base}`] });
      setBaking((b) => ({ ...b, [s.name]: { id, line: 'Probing each dataset…' } }));
      for (;;) {
        await new Promise((r) => setTimeout(r, 700));
        const job = await pickerRpc!.request.cliStatus({ id }).catch(() => null);
        // the script's lines name datasets; an error that quotes an address (a share link) has it masked. Only the last one is shown
        const last = (job?.tail.filter((l) => l.trim() && !l.startsWith('[desktop]') && !l.startsWith('$ ')).pop()?.trim() ?? '').replace(/https?:\/\/\S+/g, '<url>');
        if (job?.state === 'running') { setBaking((b) => ({ ...b, [s.name]: { id, line: last } })); continue; }
        setBaking((b) => { const { [s.name]: _, ...rest } = b; return rest; });
        const r = await refresh();
        const now = r?.sets.find((x) => x.name === s.name);
        if (job?.state === 'done') say(`${s.name}: ${now?.bounded ?? '?'} of ${now?.count ?? s.count} datasets placed from the manifest.`, 'ok');
        else if (job?.state === 'cancelled') say('Baking cancelled: the bounds probed so far are kept.');
        else say(`Baking failed: ${last.replace(/^error: /, '') || 'the job is gone'}`, 'err');
        return;
      }
    } catch (e) { say(`Could not bake: ${e instanceof Error ? e.message : e}`, 'err'); }
  }

  bakeRef.current = bake;

  /** A manifest into the folder (a path or a URL); baked when none of its datasets has bounds (on the event). */
  const importSet = (src: string) => importManifest(src, say);

  async function remove(name: string) {
    if (!host) return;
    apply(await pickerRpc!.request.aggregateSets({ action: 'remove', name }).catch(() => null));
  }

  return { host, sets, dir, shared, baking, refresh, bake, importSet, remove, cancel: (id: string) => void pickerRpc?.request.cancelCli({ id }) };
}

export function AggregateSetsCard({ app, agg }: { app: AppModel; agg: ReturnType<typeof useAggregateSets> }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  // the server's own sets, after the app's: used like any other, never baked or removed from here
  const builtIn = useSetRows().filter((r) => r.where === 'built-in');
  if (!agg.host) return null;

  async function pick() {
    try {
      const picked = await pickDataset({ directory: false, allowedFileTypes: 'Set manifests=json' });
      if (picked?.[0]) { const name = await agg.importSet(picked[0]); if (name) use(name); }
    } catch (e) { app.say(`File picker failed: ${e}`, 'err'); }
  }
  function use(name: string) {
    app.loadIntoBuilder({ src: name, format: 'aggregate', cache: 'none', lon: '', lat: '', alt: '', heading: '', scale: '' });
    app.say(`Set ${name} is in the Dataset field above: Stream and copy to serve it.`, 'ok');
  }

  const list = agg.sets ?? [];
  return (
    <FoldCard id="aggregate-sets" title={<StepTitle n={4}>Aggregate sets</StepTitle>} count={list.length + builtIn.length} defaultOpen={list.length > 0}
      actions={<Tip text="Copy a set manifest ({ label, entries: [{ url, format }] }) into the app's sets folder"><Button id="aggregate-import" size="sm" variant="outline" onClick={pick}>Import…</Button></Tip>}>
      {!list.length && <Hint className="mb-1.5">No set of yours yet. Import a manifest, or choose the format <em>Aggregate set</em> for a manifest path or URL above.</Hint>}
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {list.map((s) => {
          const job = agg.baking[s.name];
          const url = aggregateUrl(s.name);
          return (
            <li key={s.name} data-set={s.name} className="rounded-md border border-border p-2">
              <div className="flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={s.label}>{s.name}</span>
                <Tip text={`${s.count} datasets; ${s.bounded} placed from the manifest (baked bounds), the others from their root at the first request`}>
                  <span><Chip>{s.bounded === s.count ? `${s.count}` : `${s.bounded}/${s.count} placed`}</Chip></span>
                </Tip>
                {s.unlisted && <Tip text="Unlisted: kept out of a public server's demo.json (this app lists it, its server answering this machine only)"><span><Chip>Unlisted</Chip></span></Tip>}
                {s.shared && <Tip text="In the shared sets folder (Settings)"><span><Chip>Shared</Chip></span></Tip>}
                <Button size="sm" variant="ghost" data-action="use" onClick={() => use(s.name)}>Use</Button>
                <CopyButton text={url} title="Copy tileset URL" variant="ghost" className="size-7" />
                {job
                  ? <Button size="sm" variant="ghost" data-action="cancel-bake" onClick={() => agg.cancel(job.id)}>Cancel</Button>
                  : <Tip text="Probe each dataset once and write its placement into the manifest, so the mosaic opens without fetching every root">
                      <Button size="icon" variant="ghost" className="size-7" aria-label="Bake bounds" data-action="bake" onClick={() => void agg.bake(s)}><PackageIcon /></Button>
                    </Tip>}
                {s.shared ? null : confirm === s.name
                  ? <Button size="sm" variant="outline" className="text-destructive" data-action="remove-confirm" onClick={() => { setConfirm(null); void agg.remove(s.name); }}>Remove</Button>
                  : <Tip text="Delete this manifest from the sets folder"><Button size="icon" variant="ghost" className="size-7" aria-label="Remove" data-action="remove" onClick={() => setConfirm(s.name)}><Trash2Icon /></Button></Tip>}
              </div>
              {job && <Hint className="truncate font-mono">{job.line}</Hint>}
            </li>
          );
        })}
        {builtIn.map((r) => (
          <li key={r.name} data-set={r.name} data-builtin="true" className="rounded-md border border-border p-2">
            <div className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground" title={r.label}>{r.name}</span>
              {r.count != null && <Chip>{r.count}</Chip>}
              <Tip text="One of the tile server's own sets"><span><Chip>Built-in</Chip></span></Tip>
              <Button size="sm" variant="ghost" data-action="use" onClick={() => use(r.name)}>Use</Button>
              <CopyButton text={aggregateUrl(r.name)} title="Copy tileset URL" variant="ghost" className="size-7" />
            </div>
          </li>
        ))}
      </ul>
      {agg.dir && <Tip text={agg.dir}><Hint className="mt-2 truncate">Folder: {shortDir(agg.dir)}</Hint></Tip>}
      {agg.shared && <Hint className="truncate" title={agg.shared}>Shared folder: {agg.shared}</Hint>}
    </FoldCard>
  );
}
