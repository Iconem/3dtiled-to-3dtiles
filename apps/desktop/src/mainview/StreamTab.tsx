/**
 * The tiled dataset (DatasetCard), shared by the Stream live and Export tabs, and the Stream live tab itself: a
 * paste-ready URL. Raw input that is not tiled yet has its own top-level tab (TilerCard), with its own input field.
 */
import { ChevronDownIcon, MapPinIcon, MoreHorizontalIcon, StarIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { AppModel, Renderer } from './App';
import { Card } from './components/Card';
import { cn } from '@/lib/utils';
import { Actions, Advanced, Chip, Choice, CopyField, Field, Info, Result, Segmented, StepTitle, TextInput, Tip, UrlBar, type Message } from './components/bits';
import { base, pickDataset, pickerAvailable, readClipboard, viewerUrl } from './host';
import { newId } from './library';
import { sameStream, StreamsCard, useStreams, type StreamEntry } from './StreamsList';
import { guessFormat, isSetName, nameFor, optionsFor, PLACEMENT, typeOfFormat } from './urls';
import { AggregateSetsCard, importManifest, SetField, useAggregateSets } from './AggregateSets';
import { IconemHeightHint } from './IconemHint';

/** How many threads the app's server builds tiles on: one setting (next to the dataset, and in Settings), for the tiles it streams and the exports it runs. */
export const WORKERS = [
  { value: 'auto', label: 'Auto, up to 8 threads' },
  { value: '', label: 'One thread' },
  { value: '2', label: '2 worker threads' },
  { value: '4', label: '4 worker threads' },
  { value: '8', label: '8 worker threads' },
];
export const WORKERS_TITLE = 'Decode and encode tiles on worker threads: about 3 to 4 times faster on 8 cores for COPC and Potree, less for splats and meshes. The same tiles, around 50 MB more memory a worker. One setting for the tiles this app streams and the exports it runs; the offline converter uses workers for COPC and Potree only.';
const FORMATS = [
  { value: '', label: 'Detect from the name' }, { value: 'copc', label: 'COPC' }, { value: 'potree', label: 'Potree' },
  { value: 'vpc', label: 'VPC (virtual point cloud)' },
  { value: 'sog', label: 'SOG (streamed)' }, { value: 'lcc', label: 'LCC' }, { value: 'lcc2', label: 'LCC2' }, { value: 'rad', label: 'RAD' },
  { value: 'i3s', label: 'I3S' }, { value: 'threemx', label: '3MX' }, { value: 'osgb', label: 'OSGB' }, { value: 'nexus', label: 'Nexus' }, { value: 'geosplats', label: 'GeoSplats' },
  { value: 'package', label: '3D Tiles package (.3tz, .3dtiles)' },
];
/** Sources that are not one 3DTiled dataset, under a rule in the format menu: a set of datasets, and Bing. */
const AGGREGATE = { value: 'aggregate', label: 'Aggregate set (manifest)' };
/** Behind a setting (App.tsx, "Advanced sources"): a whole-globe source, no dataset to give. */
const BING = { value: 'bing', label: 'Bing Maps 3D' };
/** Overture Maps buildings, made on request: the whole globe too, with its own options under Advanced. */
const BUILDINGS = { value: 'buildings', label: 'Buildings and landmarks (Overture etc)' };
/** What the dataset field holds for a whole-globe source: only the name of its row. */
const GLOBE_NAMES: Record<string, string> = { bing: 'Bing Maps 3D', buildings: 'Buildings and landmarks' };
/** The thread count as the dataset bar shows it. */
const workersShort = (v: string) => (v === 'auto' ? 'auto' : v === '' ? '1' : v);
/** The format as the dataset bar shows it: its name without the gloss the menu gives. */
const formatLabel = (value: string) => ([...FORMATS, AGGREGATE, BING, BUILDINGS].find((f) => f.value === value)?.label ?? value).replace(/ \(.*\)$/, '');
const MODES = [
  { value: 'none', label: 'Stream', title: 'cache=none: tiles are built when they are asked for, nothing is stored' },
  { value: 'hierarchy', label: 'Index first', title: 'cache=hierarchy: the whole hierarchy is read once and kept in memory, tiles are still built on demand' },
  { value: 'full', label: 'Convert once', title: 'cache=full: the dataset is converted once to the local disk cache, then served from it' },
];
const PLACEMENT_FIELDS: Record<(typeof PLACEMENT)[number], { label: string; placeholder: string }> = {
  lon: { label: 'Longitude', placeholder: '2.2945' },
  lat: { label: 'Latitude', placeholder: '48.8584' },
  alt: { label: 'Altitude (m)', placeholder: '0' },
  heading: { label: 'Heading (°)', placeholder: '0' },
  scale: { label: 'Scale', placeholder: '1' },
};

// One file dialog, no folder dialog: a dataset that is a folder (Potree, a streamed SOG, an unpacked 3D Tiles tree,
// an OSGB tree) is opened by its entry file (cloud.js, metadata.json, lod-meta.json, tileset.json, metadata.xml),
// and most datasets are a URL anyway, hence Paste first. A folder path can still be typed or pasted.
// A label for the Windows dialog's type list (`label=ext,ext;…`, see pickWindows). Tiled sources only: raw input
// is picked in the "Tile raw input" tab.
const DATASET_FILE_TYPES = 'Tiled datasets=laz,vpc,rad,lcc,lcc2,json,js,xml,osgb,zip,3tz,slpk,nxs,nxz,glb,b3dm';

/** The dataset and its options: one card, shown above both the Stream live and the Export tab. */
export function DatasetCard({ app }: { app: AppModel }) {
  const { form, patchForm, say } = app;
  const guessed = guessFormat(form.src);
  const placed = form.lon.trim() !== '' && form.lat.trim() !== '';
  // One altitude for both kinds of dataset: placed by hand it is the origin's altitude (&alt=); on the globe already
  // (no lon/lat typed) it is a move along local up (&dz=, which the Iconem hint's Apply also sets), so the field shows it.
  const dzNow = new URLSearchParams(form.params).get('dz') ?? '';
  const altValue = placed ? form.alt : form.alt || dzNow;
  const setAlt = (v: string) => {
    if (placed) return patchForm({ alt: v });
    const q = new URLSearchParams(form.params);
    if (v.trim()) q.set('dz', v.trim()); else q.delete('dz');
    patchForm({ alt: '', params: q.toString() });
  };
  const heightOnly = !placed && dzNow !== '' && Number(dzNow) !== 0;
  // an aggregate set: a set name of the app's folder, or a manifest's path or URL (read in place, or Add to sets below)
  const aggregate = form.format === 'aggregate';
  // Bing and the buildings are the whole globe: no dataset to give, the field only names the row
  const globe = !!GLOBE_NAMES[form.format];
  const saved = app.lib.bookmarks.find((b) => b.src === form.src.trim());
  const others = app.showBing || form.format === 'bing' ? [AGGREGATE, BING, BUILDINGS] : [AGGREGATE, BUILDINGS];
  /** The Advanced options of the format the form goes by; '' removes one (the server's default). */
  const options = optionsFor(form.format || guessed);
  const given = new URLSearchParams(form.params);
  const setOption = (key: string, v: string) => {
    const q = new URLSearchParams(form.params);
    if (v) q.set(key, v); else q.delete(key);
    patchForm({ params: q.toString() });
  };
  const changed = options.filter((o) => given.get(o.key) && o.choices.some((c) => c.value === given.get(o.key)));
  function chooseFormat(v: string) {
    // Bing and the buildings are the whole globe: the field only names the row
    const name = GLOBE_NAMES[v];
    if (!name) return patchForm(globe || Object.values(GLOBE_NAMES).includes(form.src.trim()) ? { format: v, src: '' } : { format: v });
    patchForm({ format: v, src: name, lon: '', lat: '', alt: '', heading: '', scale: '' });
  }

  /**
   * A dataset that arrives whole (pasted, picked) is a new one: the format chosen for the last is not its format.
   * The field is replaced as typing would replace it, so that Ctrl+Z in it gives back what it held.
   */
  function replaceSrc(text: string) {
    const el = document.getElementById('src') as HTMLInputElement | null;
    let typed = false;
    if (el) {
      el.focus(); el.select();
      try { typed = document.execCommand('insertText', false, text); } catch { typed = false; }
    }
    if (!typed) { const q = new URLSearchParams(form.params); q.delete('dz'); patchForm({ src: text, format: '', lon: '', lat: '', alt: '', heading: '', scale: '', params: q.toString() }); }
    else patchForm({ format: '' });
  }

  /**
   * Typed or Ctrl+V: a format chosen for the dataset before is dropped when the new name plainly says another, and the
   * placement (Place on globe, the height move &dz=) always goes: it belonged to the dataset before. A Library entry
   * brings its own placement back (loadIntoBuilder sets the whole form).
   */
  function typed(src: string) {
    const says = guessFormat(src);
    const q = new URLSearchParams(form.params);
    q.delete('dz');
    const reset = src === form.src ? {} : { lon: '', lat: '', alt: '', heading: '', scale: '', params: q.toString() };
    patchForm(says && form.format && says !== form.format && says !== guessFormat(form.src) ? { src, format: '', ...reset } : { src, ...reset });
  }

  async function browse() {
    try {
      const picked = await pickDataset({ directory: false, allowedFileTypes: DATASET_FILE_TYPES });
      if (picked?.[0]) replaceSrc(picked[0]);      // cancelled: nothing changes
    } catch (e) { say(`File picker failed: ${e}`, 'err'); }
  }

  /** The clipboard's first line becomes the dataset: the host reads it, as a webview asks for a permission first. */
  async function paste() {
    try {
      const text = pickerAvailable() ? await readClipboard() : await navigator.clipboard.readText();
      // Windows "Copy as path" wraps the path in quotes
      const first = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean)?.replace(/^"(.*)"$/, '$1') ?? '';
      if (!first) return say('The clipboard holds no text.', 'err');
      replaceSrc(first);
    } catch (e) { say(`Could not read the clipboard (${e}): paste in the field with Ctrl+V.`, 'err'); }
  }

  /** A placement found with the viewer's gizmo: its *Copy placed URL* is read from the clipboard, and its five numbers fill the form. */
  async function pastePlacement() {
    try {
      const text = (pickerAvailable() ? await readClipboard() : await navigator.clipboard.readText()).trim();
      let sp: URLSearchParams;
      try { sp = new URL(text).searchParams; } catch { return say('The clipboard holds no URL: copy one with Copy placed URL, in the viewer.', 'err'); }
      const lon = sp.get('lon'), lat = sp.get('lat');
      if (!lon || !lat) return say('The URL in the clipboard carries no placement (no lon and lat).', 'err');
      patchForm({ lon, lat, alt: sp.get('alt') ?? '', heading: sp.get('heading') ?? '', scale: sp.get('scale') ?? '' });
      say('Placement taken from the URL in the clipboard.', 'ok');
    } catch (e) { say(`Could not read the clipboard (${e}).`, 'err'); }
  }

  /** The star: adds the dataset to the Library, or takes it out when it is there. */
  function bookmark() {
    const f = app.dataset();
    if (!f.src) return say('Enter a dataset first.', 'err');
    if (saved) {
      app.updateLib((l) => { l.bookmarks = l.bookmarks.filter((b) => b.id !== saved.id); });
      return say(`${saved.name} is no longer in the Library.`);
    }
    app.updateLib((l) => { l.bookmarks.push({ id: newId(), name: nameFor(f.src), addedAt: Date.now(), ...f }); });
    say(`${nameFor(f.src)} is in the Library.`, 'ok');
  }

  return (
    <Card id="dataset-card">
      <StepTitle n={1} className="mb-3">3DTiled input dataset endpoint</StepTitle>
      <UrlBar>
        {aggregate
          ? <div className="min-w-0 flex-1"><SetField id="src" value={form.src} onChange={typed} placeholder="A set name (listed as you type), or a manifest path or URL" /></div>
          : <TextInput id="src" aria-label="Dataset: a URL or a path on this machine" value={form.src} onChange={(e) => typed(e.target.value)} autoComplete="off"
              disabled={globe} title={globe ? 'A whole-globe source: nothing to give. Paste or pick a dataset to leave it' : undefined}
              placeholder={'Dataset URL or path: https://…/cloud.js, C:\\data\\scan.copc.laz'} className="flex-1" />}
        <Tip text="Replace the field with the dataset URL or path in the clipboard. Ctrl+Z in the field gives back what it held"><Button id="paste-src" onClick={paste}>Paste</Button></Tip>
        {/* Outside the Electrobun host (the bundle rendered in a plain browser) the native dialog cannot exist. */}
        {pickerAvailable() && <Tip text="Pick a dataset file: .copc.laz, .rad, .lcc, .3tz, .slpk, .nxs…, or the entry file of a dataset that is a folder (cloud.js, metadata.json, lod-meta.json, tileset.json, metadata.xml)"><Button id="browse-file" onClick={browse}>File…</Button></Tip>}
        {!globe && <Tip text={saved ? 'In the Library. Click to take it out' : 'Bookmark this dataset in the Library'}>
          <Button id="save" size="icon" className={cn('size-9', saved && 'text-foreground')} data-saved={saved ? 'true' : 'false'} aria-pressed={!!saved} aria-label="Bookmark this dataset" disabled={!form.src.trim()} onClick={bookmark}><StarIcon className={cn('size-4', saved && 'fill-current')} /></Button>
        </Tip>}
      </UrlBar>
      {!aggregate && !globe && <IconemHeightHint src={form.src} params={form.params} onParams={(params) => patchForm({ params })} />}

      <div className="mt-3 flex flex-wrap items-center gap-1">
        <DropdownMenu>
          <Tip text="The format of the dataset. Detected from its name unless you choose one">
            <DropdownMenuTrigger render={<Button id="format" data-value={form.format} variant="ghost" className="gap-1.5 px-2" />}>
              <span className="text-muted-foreground">Format</span>
              <span className="text-foreground">{form.format ? formatLabel(form.format) : guessed ? formatLabel(guessed) : 'auto'}</span>
              <ChevronDownIcon className="size-3.5" />
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent className="min-w-48">
            {/* two groups, each its own radio group on the same value (a group label needs a group). "auto" stands for
                the empty format: a menu item needs a value */}
            {[{ id: 'single', label: 'Single dataset', list: FORMATS }, { id: 'sets', label: 'Sets and whole-globe sources', list: others }].map((g, i) => (
              <DropdownMenuGroup key={g.id}>
                {i > 0 && <DropdownMenuSeparator className="my-1.5 h-0.5" />}
                <DropdownMenuLabel className="text-[11px] font-semibold tracking-wide uppercase">{g.label}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={form.format || 'auto'} onValueChange={(v) => chooseFormat(v === 'auto' ? '' : String(v))}>
                  {g.list.map((f) => <DropdownMenuRadioItem key={f.value} value={f.value || 'auto'} data-format={f.value || 'auto'} closeOnClick>{f.label}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Tile threads: the server's one setting, for the tiles it streams and the exports it runs (also in Settings). */}
        <DropdownMenu>
          <Tip text={WORKERS_TITLE}>
            <DropdownMenuTrigger render={<Button id="workers" data-value={app.workers} variant="ghost" className="gap-1.5 px-2" />}>
              <span className="text-muted-foreground">Threads</span>
              <span className="text-foreground">{workersShort(app.workers)}</span>
              <ChevronDownIcon className="size-3.5" />
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent className="min-w-48">
            {/* "one" stands for the empty value: a menu item needs one */}
            <DropdownMenuRadioGroup value={app.workers || 'one'} onValueChange={(v) => app.setWorkers(v === 'one' ? '' : String(v))}>
              {WORKERS.map((w) => <DropdownMenuRadioItem key={w.value} value={w.value || 'one'} data-workers={w.value || 'one'} closeOnClick>{w.label}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="flex-1" />
        <Segmented id="cache" value={form.cache} onChange={(v) => patchForm({ cache: v })} options={aggregate ? MODES.slice(0, 2) : MODES} className="h-8" />

        {!aggregate && !globe && <Popover>
          <Tip text="Where the dataset goes on the globe, for one that carries no georeference">
            <PopoverTrigger render={<Button id="place" variant="ghost" className="gap-1.5 px-2" />}>
              <MapPinIcon className="size-3.5" />
              <span className={placed || heightOnly ? 'text-foreground' : undefined}>{placed ? `${form.lon.trim()}, ${form.lat.trim()}` : heightOnly ? `Height ${Number(dzNow) > 0 ? '+' : ''}${dzNow} m` : 'Place on globe'}</span>
            </PopoverTrigger>
          </Tip>
          <PopoverContent id="manual-georef-local-tileset" align="end" className="w-80 gap-3">
            <div className="grid grid-cols-2 gap-3">
              {PLACEMENT.map((k) => (
                <Field key={k} label={k === 'alt' && !placed ? 'Height move (m)' : PLACEMENT_FIELDS[k].label}>
                  {k === 'alt'
                    ? <TextInput id={k} value={altValue} onChange={(e) => setAlt(e.target.value)} placeholder={PLACEMENT_FIELDS[k].placeholder} />
                    : <TextInput id={k} value={form[k]} onChange={(e) => patchForm({ [k]: e.target.value })} placeholder={PLACEMENT_FIELDS[k].placeholder} />}
                </Field>
              ))}
            </div>
            <p className="m-0 text-xs text-muted-foreground">Written in the tileset as a root transform, so every client gets it. A dataset with its own georeference ignores them, except the height: with no longitude and latitude it moves the dataset up or down.</p>
            <div className="flex gap-1">
              <Tip text="Place it by hand in the viewer (Local Frame, Transform gizmo), Copy placed URL there, then take its numbers here"><Button id="place-paste" size="sm" variant="outline" onClick={pastePlacement}>Paste placed URL</Button></Tip>
              {(placed || heightOnly) && <Button id="place-clear" size="sm" variant="ghost" onClick={() => { const q = new URLSearchParams(form.params); q.delete('dz'); patchForm({ lon: '', lat: '', alt: '', heading: '', scale: '', params: q.toString() }); }}>Clear</Button>}
            </div>
          </PopoverContent>
        </Popover>}
      </div>

      {options.length > 0 && (
        <Advanced id="dataset-advanced" summary="Advanced" className="mt-3 pt-2"
          hint={changed.length ? changed.map((o) => `${o.label}: ${o.choices.find((c) => c.value === given.get(o.key))?.label}`).join(' · ') : undefined}>
          {/* what the dataset is read as, then what the tiles sent are like (the same menus for every dataset) */}
          {[{ id: 'input', label: `Input: ${formatLabel(form.format || guessed)}`, list: options.filter((o) => !o.output) },
            { id: 'output', label: 'Output tiles', list: options.filter((o) => o.output) }].filter((g) => g.list.length).map((g) => (
            <div key={g.id} id={`advanced-${g.id}`} className="mt-3">
              <p className="m-0 mb-2 text-xs font-medium text-muted-foreground">{g.label}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {g.list.map((o) => (
                  <Field key={o.key} label={o.label} info={<p className="m-0">{o.title}</p>}>
                    <Choice id={`opt-${o.key}`} value={given.get(o.key) ?? ''} onChange={(v) => setOption(o.key, v)} options={[...o.choices]}
                      disabled={o.key === 'sh' && given.get('centroids') === '1'} />
                  </Field>
                ))}
              </div>
            </div>
          ))}
        </Advanced>
      )}
    </Card>
  );
}

const RENDERER_KEY = '3dtiled-desktop-renderer';
const RENDERERS = [
  { value: 'cesium', label: 'Cesium', title: 'Stock CesiumJS, with nothing fixed up on the viewer side: what any 3D Tiles client gets' },
  { value: '3dtrjs', label: '3DTRjs', title: 'The demo viewer (3DTilesRendererJS); the page itself needs an internet connection' },
];
/** Preview, in the renderer chosen next to it and remembered. */
export function PreviewControl({ id, primary, disabled, onPreview }: { id: string; primary?: boolean; disabled?: boolean; onPreview: (r: Renderer) => void }) {
  const [renderer, setRenderer] = useState<Renderer>(() => (localStorage.getItem(RENDERER_KEY) === '3dtrjs' ? '3dtrjs' : 'cesium'));
  const choose = (v: string) => { setRenderer(v as Renderer); localStorage.setItem(RENDERER_KEY, v); };
  return (
    <>
      <Button id={id} variant={primary ? 'default' : 'outline'} disabled={disabled} onClick={() => onPreview(renderer)}>Preview</Button>
      <Segmented id={`${id}-renderer`} value={renderer} onChange={choose} options={RENDERERS} className="h-9" />
    </>
  );
}

/** Stream live: a tileset URL converted on demand while this app runs. */
export function StreamTab({ app }: { app: AppModel }) {
  const { form, url } = app;
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState<{ url: string; message: Message } | null>(null);
  const streams = useStreams();
  const agg = useAggregateSets(app.say);
  // The row whose settings are in the form, and the form as it was before, for Cancel.
  const [editing, setEditing] = useState<string | null>(null);
  const before = useRef<StreamEntry | null>(null);
  const current = url ? streams.list.find((e) => sameStream(e, app.dataset())) : undefined;
  // a manifest's path or URL (not a set name): read in place by this URL, or copied into the sets folder
  const manifestSrc = form.format === 'aggregate' && form.src.trim() !== '' && !isSetName(form.src) && pickerAvailable();
  async function addToSets() {
    const name = await importManifest(form.src, app.say);
    if (name) app.patchForm({ src: name });
  }
  const editedRow = editing ? streams.list.find((e) => e.id === editing) : undefined;
  if (editing && !editedRow) setEditing(null);   // removed while in the form

  /** Copied, previewed or tested: noted in the history, and added to the streams unless a row is being edited or it is there already. */
  function served() {
    app.noteServedNow();
    if (url && !editing && !current) app.say(`${streams.add(app.dataset())}: streaming, added at the top of Running streams.`, 'ok');
  }
  /** The cog: the row's input and settings go into the form; Save writes the form back to the row. */
  function edit(e: StreamEntry) {
    if (editing === e.id) return cancelEdit();
    if (!editing) before.current = { ...app.dataset(), id: '', name: '', addedAt: 0 };
    setEditing(e.id);
    app.loadIntoBuilder(e);
  }
  function saveEdit() {
    if (!editing || !url) return;
    streams.patch(editing, app.dataset());
    setEditing(null);
  }
  function cancelEdit() {
    setEditing(null);
    if (before.current) app.loadIntoBuilder(before.current);
    before.current = null;
  }

  async function check() {
    setChecking(true);
    setChecked({ url, message: { msg: 'Requesting…', kind: 'info' } });
    const report = (msg: string, kind: Message['kind']) => setChecked({ url, message: { msg, kind } });
    try {
      const t0 = performance.now();
      const r = await fetch(url);
      const ms = Math.round(performance.now() - t0);
      if (!r.ok) return report(`HTTP ${r.status}: ${(await r.text()).slice(0, 300)}`, 'err');
      const j = await r.json();
      served();
      const root = j.root ?? {};
      const bv = root.boundingVolume ?? {};
      const kind = bv.region ? 'region' : bv.box ? 'box' : bv.sphere ? 'sphere' : 'none';
      report(`OK in ${ms} ms: 3D Tiles ${j.asset?.version ?? '?'}, geometric error ${Math.round(root.geometricError ?? 0)}, `
        + `bounding ${kind}, ${root.children?.length ?? 0} root children${root.transform ? ', placed by a root transform' : ''}`, 'ok');
    } catch (e) { report(`Request failed: ${e}`, 'err'); }
    finally { setChecking(false); }
  }

  function preview(renderer: Renderer) {
    served();
    app.previewIn(renderer, url, typeOfFormat(form.format || guessFormat(form.src)), nameFor(form.src.trim()));
  }

  function hierarchy() {
    if (!base) return;
    // Prefer the viewer app's multi-tileset explorer when one is reachable; the server's own page is
    // the always-available single-tileset fallback.
    const target = viewerUrl ? `${viewerUrl}/hierarchy` : `${base}/hierarchy`;
    app.openTool(url ? `${target}?url=${encodeURIComponent(url)}` : target, 'Hierarchy graph');
  }

  return (
    <section>
      <Card id="stream-card">
        <div className="mb-3 flex items-center gap-1.5">
          <StepTitle n={2}>Output tileset URL</StepTitle>
          <Info label="About this URL">
            <p className="m-0">A 3D Tiles URL for Cesium for Unreal or Unity, QGIS or CesiumJS. The dataset is converted on demand <strong>while this app runs</strong>; nothing is uploaded or written to disk.</p>
            <p className="m-0"><strong>Point cloud in Cesium for Unreal:</strong> set the tileset's <em>Maximum Screen Space Error</em> to 1 or 2 (its default, 16, suits meshes), then turn on <em>Attenuation</em> under <em>Point Cloud Shading</em>, or every point stays 1 px.</p>
          </Info>
        </div>
        {/* copying streams it: the URL joins the running streams below (unless a row is being edited, or it is there) */}
        <CopyField id="url" copyId="copy" value={url} placeholder="Enter a dataset above" label={current || editedRow ? 'Copy URL' : 'Stream and copy URL'} onCopied={served}>
          {manifestSrc && (
            <Tip text="Also keep this manifest in the app's sets folder: the set is then named, listed below, and kept if the file moves. Its datasets' bounds are baked when it has none">
              <Button id="aggregate-add" variant="outline" onClick={() => void addToSets()}>Add to sets</Button>
            </Tip>
          )}
        </CopyField>
        <Actions>
          <PreviewControl id="preview" disabled={!url} onPreview={preview} />
          {editedRow
            ? <>
                <Tip text={`Write the form back to ${editedRow.name}`}><Button id="stream-save" variant="default" disabled={!url} onClick={saveEdit}>Save</Button></Tip>
                <Button id="stream-cancel" variant="ghost" onClick={cancelEdit}>Cancel</Button>
              </>
            : current && <Tip text={`In the running streams below as ${current.name}`}><span><Chip>Streaming</Chip></span></Tip>}
          <span className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button id="stream-more" variant="ghost" className="gap-1.5 px-2" />}><MoreHorizontalIcon className="size-4" />More</DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem id="check" disabled={!url || checking} onClick={check}>Test the endpoint</DropdownMenuItem>
              <DropdownMenuItem id="hierarchy" onClick={hierarchy}>Hierarchy graph</DropdownMenuItem>
              <DropdownMenuItem id="playground" onClick={() => { if (base) app.openTool(`${base}/playground`, 'API playground'); }}>API playground</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </Actions>
        {/* the answer of a test stays while it is this URL's */}
        <Result id="result" message={checked?.url === url ? checked.message : null} />
      </Card>
      <StreamsCard streams={streams} editing={editing} current={current?.id} onEdit={edit} />
      <AggregateSetsCard app={app} agg={agg} />
    </section>
  );
}
