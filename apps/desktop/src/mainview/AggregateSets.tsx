/**
 * Aggregate sets: the manifests in the app's sets folder (src/bun/aggregate-sets.ts), each served as one mosaic,
 * `/aggregate/tileset.json?set=<name>&nest=geodetic`. A manifest is imported from a file (Import…), or from the
 * dataset field with the format *Aggregate set* (a path or a URL: *Add to sets*). One whose datasets carry no bounds
 * yet is baked on import (scripts/aggregate-bake-bounds.mjs: each dataset's placement written into the manifest, so
 * the mosaic answers without fetching every dataset's root); *Bake bounds* does it again later.
 *
 * A manifest's URLs are often share links: the list shows names and counts only.
 */
import { FlameIcon, Trash2Icon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { AggregateSetInfo } from '../shared/rpc-schema';
import type { AppModel } from './App';
import { Chip, CopyButton, Field, FoldCard, Hint, Tip } from './components/bits';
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

/** The id of the `<datalist>` of set names the dataset field suggests from (SetNames). */
export const SET_NAMES_LIST = 'aggregate-set-names';

/**
 * The set names the app's server knows, as suggestions for the dataset field: its demo.json (built-in sets, the app's
 * folder and the shared one, unlisted ones included on this machine), asked again after an import.
 */
export function SetNames() {
  const [names, setNames] = useState<Array<{ name: string; label: string }>>([]);
  useEffect(() => {
    if (!base) return;
    const load = () => fetch(`${base}/aggregate/demo.json`).then((r) => (r.ok ? r.json() : {}))
      .then((d: Record<string, { label?: string; count?: number }>) => setNames(Object.entries(d).map(([name, v]) => ({ name, label: `${v.label ?? name}${v.count ? ` (${v.count})` : ''}` }))))
      .catch(() => { /* no suggestions */ });
    void load();
    window.addEventListener(SETS_CHANGED, load);
    return () => window.removeEventListener(SETS_CHANGED, load);
  }, []);
  return <datalist id={SET_NAMES_LIST}>{names.map((n) => <option key={n.name} value={n.name} label={n.label} />)}</datalist>;
}

/** Settings: a shared folder of sets (a NAS), served beside the app's own folder. */
export function SharedSetsFolder({ say }: { say: AppModel['say'] }) {
  const [shared, setShared] = useState<string | null>(null);
  const host = pickerAvailable() && !!pickerRpc;
  useEffect(() => { if (host) void pickerRpc!.request.aggregateSets({ action: 'list' }).then((r) => setShared(r.shared)).catch(() => {}); }, [host]);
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
        <Hint id="shared-sets-folder" className="m-0 min-w-0 flex-1 truncate" title={shared ?? undefined}>{shared ?? 'None'}</Hint>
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
  if (!agg.host) return null;

  async function pick() {
    try {
      const picked = await pickDataset({ directory: false, allowedFileTypes: 'Set manifests=json' });
      if (picked?.[0]) { const name = await agg.importSet(picked[0]); if (name) use(name); }
    } catch (e) { app.say(`File picker failed: ${e}`, 'err'); }
  }
  function use(name: string) {
    app.loadIntoBuilder({ src: name, format: 'aggregate', cache: 'none', lon: '', lat: '', alt: '', heading: '', scale: '' });
  }

  const list = agg.sets ?? [];
  return (
    <FoldCard id="aggregate-sets" title="Aggregate sets" count={list.length} defaultOpen={list.length > 0}
      actions={<Tip text="Copy a set manifest ({ label, entries: [{ url, format }] }) into the app's sets folder"><Button id="aggregate-import" size="sm" variant="outline" onClick={pick}>Import…</Button></Tip>}>
      {!list.length && <Hint>No set yet. Import a manifest, or choose the format <em>Aggregate set</em> for a manifest path or URL above.</Hint>}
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
                      <Button size="icon" variant="ghost" className="size-7" aria-label="Bake bounds" data-action="bake" onClick={() => void agg.bake(s)}><FlameIcon /></Button>
                    </Tip>}
                {s.shared ? null : confirm === s.name
                  ? <Button size="sm" variant="outline" className="text-destructive" data-action="remove-confirm" onClick={() => { setConfirm(null); void agg.remove(s.name); }}>Remove</Button>
                  : <Tip text="Delete this manifest from the sets folder"><Button size="icon" variant="ghost" className="size-7" aria-label="Remove" data-action="remove" onClick={() => setConfirm(s.name)}><Trash2Icon /></Button></Tip>}
              </div>
              {job && <Hint className="truncate font-mono">{job.line}</Hint>}
            </li>
          );
        })}
      </ul>
      {agg.dir && <Hint className="mt-2 truncate" title={agg.dir}>Folder: {agg.dir}</Hint>}
      {agg.shared && <Hint className="truncate" title={agg.shared}>Shared folder: {agg.shared}</Hint>}
    </FoldCard>
  );
}
