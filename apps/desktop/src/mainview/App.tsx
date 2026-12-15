/**
 * Launcher view — builds a tileset URL, exercises it against the locally-spawned tile-server, and
 * keeps a small library of datasets you care about.
 *
 * Five tabs, one job each:
 *   Stream live — a tiled dataset as a paste-ready URL, converted on demand.
 *   Export      — the same dataset (one card, shown above both tabs) written to a folder.
 *   Tile raw input — a third-party tiler run on input that is not tiled yet; it has its own input field.
 *   Terrain     — a DEM as quantized-mesh terrain and analysis tiles, through Terrain Viewer's tile service (TerrainTab).
 *   Library     — the samples (folded), bookmarks with a cached structural check (tiles/depth/leaves from
 *                 /stats), and a history of what was served or exported.
 *
 * This file is the shell: header (status, help, settings), tabs, the preview overlay, and the state the tabs share
 * (the dataset form, the library). The tabs are in their own files. A passing message is a toast; what a run says
 * stays in its card.
 */
import { BookOpenIcon, CircleHelpIcon, RefreshCwIcon, SettingsIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Progress as ProgressPrimitive } from '@base-ui/react/progress';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Toaster } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Check, Choice, Field, Segmented, Tip } from './components/bits';
import { ExportCard } from './ExportCard';
import { LINKS } from './catalog';
import { RELEASE_URL, setServerWorkers, base, buildLabel, docsUrl, fitWindowForPreview, openExternal, pickerAvailable, pickerRpc, restoreWindow, tilePort, viewerUrl } from './host';
import { LibraryTab } from './LibraryTab';
import { TerrainTab } from './TerrainTab';
import { TilerCard } from './TilerCard';
import { loadLibrary, noteServed, parseLibrary, saveLocal, serialize, type DatasetOptions, type Library } from './library';
import { DatasetCard, StreamTab, WORKERS, WORKERS_TITLE } from './StreamTab';
import { THEMES, useTheme, type Theme } from './theme';
import { SharedSetsFolder } from './AggregateSets';
import { advancedParams, buildUrlFrom, EMPTY_FORM, nameFor, previewUrl, typeOfFormat, viewerLink } from './urls';
import type { Kind } from './components/bits';
import type { UpdateStatus } from '../shared/rpc-schema';
import { createEtaEstimator, formatSeconds } from '../shared/update-eta';

export type Renderer = 'cesium' | '3dtrjs';

/** What the tabs share. */
export interface AppModel {
  form: Required<DatasetOptions>;
  patchForm: (p: Partial<Required<DatasetOptions>>) => void;
  /** The current form, as a dataset to bookmark or record. */
  dataset: () => DatasetOptions;
  url: string;
  lib: Library;
  /** Change the library in place and persist it (localStorage, and the file through the host). */
  updateLib: (mutate: (l: Library) => void) => void;
  replaceLib: (l: Library) => void;
  say: (msg: string, kind?: Kind) => void;
  showTab: (name: string) => void;
  previewIn: (renderer: Renderer, tileset: string, type: string, title: string) => void;
  openTool: (url: string, title: string) => void;
  loadIntoBuilder: (e: DatasetOptions) => void;
  /** The current dataset was served (copied, previewed, tested): note it in the history. */
  noteServedNow: () => void;
  /** Tile worker threads of the app's server ('' = one, 'auto', or a count): one setting for streaming and exports. */
  workers: string;
  setWorkers: (v: string) => void;
  /** Bing Maps 3D in the format menu: off unless chosen in Settings. */
  showBing: boolean;
  /** Beta: Roofer building reconstruction in the Tile raw input tab, off unless switched on in Settings. */
  betaRoofer: boolean;
}

// The choice this machine keeps: how many threads the server builds tiles on.
const WORKERS_KEY = '3dtiled-desktop-tile-workers';
const BING_KEY = '3dtiled-desktop-show-bing';
const BETA_ROOFER_KEY = '3dtiled-desktop-beta-roofer';
// The header's service pills: a dot, the service, its state; a click opens its tab.
const TAB_KEY = '3dtiled-desktop-tab';
/** A pill waiting on something (starting, stopped): amber dot and outline, the text in its usual colour. */
const AMBER_OUTLINE = 'border-amber-500 dark:border-amber-400/70';
const pillCls = 'flex h-6 items-center gap-1.5 cursor-pointer rounded-full border border-border px-2 text-xs text-muted-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none';
const footLink = 'rounded text-muted-foreground no-underline hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none';

interface Overlay {
  url: string;
  title: string;
  /** The tileset shown, for the renderer switch; empty for a tool page. */
  target: { tileset: string; type: string; external: string };
  renderer: Renderer | null;
}

const TAB_TITLES = {
  stream: 'A tiled dataset (COPC, Potree, SOG, RAD, LCC, I3S…) as a 3D Tiles URL, converted on demand',
  export: 'The same dataset written to a folder as 3D Tiles',
  tile: 'A raw point cloud, mesh or splat file that is not tiled yet: run a tiler on it',
  terrain: 'A DEM (Terrarium, Terrain-RGB, COG…) as quantized-mesh terrain and hillshade, slope… tiles, served on this machine',
  library: 'Samples, bookmarks, and what you served or exported',
} as const;
const TAB_LABELS = { stream: 'Stream live', export: 'Export', tile: 'Tile raw input', terrain: 'Terrain', library: 'Library' } as const;

/**
 * The body of the "Update available" toast: a bar that always moves. It fills with the percentage while the download
 * is measured, with the megabytes and the time left (a smoothed speed, "—" until a few measures exist). Electrobun
 * reports nothing while it reads the installed app (before the download) and checks the new one (after it): the bar
 * slides then, with the step's name and how long it has run.
 */
const STEP_LABEL = { waiting: 'Finishing the last update', preparing: 'Reading the installed app', verifying: 'Checking the download' } as const;
export function UpdateProgress({ name, step, progress, done, bytes, eta, since }: Pick<UpdateStatus, 'step' | 'progress' | 'done' | 'bytes' | 'eta' | 'since'> & { name: string }) {
  const measured = step === 'downloading' && (progress != null || done != null);
  const pct = step === 'downloading' && progress != null ? Math.max(0, Math.min(100, progress)) : null;
  const mb = (n: number) => Math.round(n / 1e6);
  let label: string;
  if (measured) {
    const amount = done == null ? '' : bytes ? `${mb(done)} / ${mb(bytes)} MB` : `${mb(done)} MB`;
    label = [pct != null && `${Math.round(pct)}%`, amount, `${eta != null ? formatSeconds(eta) : '—'} left`].filter(Boolean).join(' · ');
  } else {
    const elapsed = since ? Math.max(0, Math.round((Date.now() - since) / 1000)) : null;
    label = `${STEP_LABEL[step === 'verifying' || step === 'waiting' ? step : 'preparing']}…${elapsed != null && elapsed >= 2 ? ` ${elapsed} s` : ''}`;
  }
  return (
    <div id="update-progress" data-step={step ?? 'preparing'} className="min-w-0 space-y-1.5">
      <p className="m-0">{name} {step === 'verifying' ? 'is almost ready' : step === 'waiting' ? 'is next' : 'is downloading'}.</p>
      <ProgressPrimitive.Root value={pct} aria-label="Update download" className="w-full">
        <ProgressPrimitive.Track className="h-1.5 overflow-hidden rounded-full bg-muted">
          <ProgressPrimitive.Indicator className={cn('h-full rounded-full bg-primary transition-[width] duration-700 ease-linear', pct == null && 'progress-indeterminate')} />
        </ProgressPrimitive.Track>
      </ProgressPrimitive.Root>
      <p className="m-0 font-mono text-[11px] tabular-nums">{label}</p>
    </div>
  );
}

/** The body of the "Update downloaded" toast: the text, and the button under it (Sonner puts its action to the right). */
function UpdateReady({ name, onRestart }: { name: string; onRestart: () => void }) {
  return (
    <div id="update-ready" className="min-w-0 space-y-2">
      <p className="m-0">{name} is ready. Restart to install it (about a minute, the app opens again by itself), or later from the button at the top.</p>
      <Button id="update-restart" variant="default" size="sm" onClick={onRestart}>Restart and install</Button>
    </div>
  );
}

/**
 * A made-up update for `?fake-update` in `vite` dev: waiting for the last one, preparing, a 204 MB download at an
 * uneven speed, measured every second or so like the host does, verifying, then ready. The time left runs through the
 * host's estimator.
 */
function fakeUpdateSource() {
  const t0 = Date.now(), total = 204e6, eta = createEtaEstimator();
  let done = 0, last = t0, measured = 0;
  return (): UpdateStatus => {
    const now = Date.now(), t = (now - t0) / 1000, base = { state: 'downloading' as const, version: '0.1.0', hash: 'fake0000' };
    if (t < 4) return { ...base, step: 'waiting', since: t0 };
    if (t < 9) return { ...base, step: 'preparing', since: t0 + 4000 };
    if (done < total) {
      // the disk is walked about once a second, so the bytes move in steps; the speed wanders around 6 MB/s
      if (!measured) last = measured = now;
      if (now - measured > 900) { done = Math.min(total, done + ((now - last) / 1000) * (6e6 + 3e6 * Math.sin(t / 3) + 2e6 * (Math.random() - 0.5))); last = measured = now; }
      const left = eta.push(done, total, now);
      return { ...base, step: 'downloading', since: t0 + 9000, progress: (done / total) * 100, done, bytes: total, ...(left != null ? { eta: left } : {}) };
    }
    const v = last;
    if (now - v < 6000) return { ...base, step: 'verifying', since: v };
    return { ...base, state: 'ready' };
  };
}

export function App() {
  const [theme, , setTheme] = useTheme();
  const [tab, setTabState] = useState(() => { try { return localStorage.getItem(TAB_KEY) || 'stream'; } catch { return 'stream'; } });
  const setTab = (t: string) => { setTabState(t); try { localStorage.setItem(TAB_KEY, t); } catch { /* this session */ } };
  // Auto unless this machine chose otherwise: the server is told at start and on every change.
  const [workers, setWorkersState] = useState(() => localStorage.getItem(WORKERS_KEY) ?? 'auto');
  const setWorkers = (v: string) => { setWorkersState(v); localStorage.setItem(WORKERS_KEY, v); };
  useEffect(() => { void setServerWorkers(workers); }, [workers]);
  const [showBing, setShowBingState] = useState(() => { try { return localStorage.getItem(BING_KEY) === '1'; } catch { return false; } });
  const setShowBing = (v: boolean) => { setShowBingState(v); try { localStorage.setItem(BING_KEY, v ? '1' : '0'); } catch { /* kept for this session */ } };
  const [betaRoofer, setBetaRooferState] = useState(() => { try { return localStorage.getItem(BETA_ROOFER_KEY) === '1'; } catch { return false; } });
  const setBetaRoofer = (v: boolean) => { setBetaRooferState(v); try { localStorage.setItem(BETA_ROOFER_KEY, v ? '1' : '0'); } catch { /* kept for this session */ } };
  const [form, setForm] = useState(EMPTY_FORM);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [version, setVersion] = useState<{ label: string; title: string } | null>(null);
  const [update, setUpdate] = useState<{ title: string; applying: boolean } | null>(null);
  const [lib, setLibState] = useState<Library>(loadLibrary);
  const libRef = useRef(lib);
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;

  const say = useCallback((msg: string, kind: Kind = 'info') => { if (kind === 'ok') toast.success(msg); else if (kind === 'err') toast.error(msg, { duration: 8000 }); else toast(msg); }, []);
  const patchForm = useCallback((p: Partial<Required<DatasetOptions>>) => setForm((f) => ({ ...f, ...p })), []);
  const url = buildUrlFrom(form);

  // ── library ───────────────────────────────────────────────────────────────────────────────────
  const replaceLib = useCallback((next: Library) => {
    libRef.current = next;
    setLibState(next);
    saveLocal(next);
    if (pickerAvailable()) pickerRpc!.request.writeLibrary({ json: serialize(next) }).catch(() => { /* localStorage still has it */ });
  }, []);
  const updateLib = useCallback((mutate: (l: Library) => void) => {
    const next: Library = { bookmarks: [...libRef.current.bookmarks], history: [...libRef.current.history] };
    mutate(next);
    replaceLib(next);
  }, [replaceLib]);

  const dataset = useCallback((): DatasetOptions => ({
    src: form.src.trim(), format: form.format, cache: form.cache,
    lon: form.lon.trim(), lat: form.lat.trim(), alt: form.alt.trim(), heading: form.heading.trim(), scale: form.scale.trim(),
    ...(advancedParams(form) ? { params: advancedParams(form) } : {}),
  }), [form]);
  const noteServedNow = useCallback(() => {
    const f = dataset();
    updateLib((l) => noteServed(l, nameFor(f.src), f));
  }, [dataset, updateLib]);

  // Whatever fills the form from further down the page (a set's Use, a stream's cog, the library, a sample) brings the
  // Dataset card back into view and lights it up a moment: the form may be scrolled away or on another tab.
  const loadIntoBuilder = useCallback((e: DatasetOptions) => {
    setForm({ src: e.src, format: e.format ?? '', cache: e.cache ?? 'none', lon: e.lon ?? '', lat: e.lat ?? '', alt: e.alt ?? '', heading: e.heading ?? '', scale: e.scale ?? '', params: e.params ?? '' });
    setTimeout(() => {
      const card = document.getElementById('dataset-card');
      if (!card) return;
      card.style.scrollMarginTop = '80px';   // not flush with the window's top edge
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      card.classList.add('ring-2', 'ring-primary/60', 'transition-shadow');
      setTimeout(() => card.classList.remove('ring-2', 'ring-primary/60'), 1400);
    }, 60);
  }, []);

  // The window keeps the size it has, whatever the tab or the tool shows: a taller page scrolls. Only a preview asks
  // for more room, and gives it back when it closes.

  // ── preview over the launcher ─────────────────────────────────────────────────────────────────
  //
  // Cesium is the stock harness, with zero viewer-side fix-ups: whatever it shows is what any 3D Tiles
  // client gets from the tileset alone. 3DTRjs is the demo viewer, told to load the tileset.
  const showInOverlay = useCallback((next: Overlay) => {
    if (overlayRef.current == null) fitWindowForPreview();
    setOverlay(next);
  }, []);
  const previewIn = useCallback((renderer: Renderer, tileset: string, type: string, title: string) => {
    const u = renderer === 'cesium' ? previewUrl(tileset) : viewerLink(tileset, type);
    if (!u) return say(renderer === 'cesium' ? 'Preview unavailable: the static server for cesium-harness.html did not start.' : 'Preview unavailable: no demo viewer address.', 'err');
    showInOverlay({ url: u, title, target: { tileset, type, external: u }, renderer });
  }, [say, showInOverlay]);
  const openTool = useCallback((u: string, title: string) => {
    showInOverlay({ url: u, title, target: { tileset: '', type: '', external: u }, renderer: null });
  }, [showInOverlay]);
  const closeOverlay = () => {
    setOverlay(null);          // the iframe unmounts, which frees the renderer's GPU memory
    restoreWindow();
  };

  // ── boot ──────────────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!pickerAvailable()) return;
    void (async () => {
      const info = await pickerRpc!.request.appInfo({}).catch(() => null);
      if (info?.version) {
        // the commit it was built from names a build; the version is its day, the Electrobun hash its bundle
        const label = info.commit ? `v${info.version} · ${info.commit.slice(0, 7)}` : `v${buildLabel(info.version, info.hash)}`;
        setVersion({ label, title: `Version ${info.version} (the build day)${info.commit ? `, commit ${info.commit.slice(0, 7)}` : ''}, build ${info.hash ?? 'unknown'}` });
      }
      // The file wins; a first run with this version starts it from what localStorage holds.
      const stored = await pickerRpc!.request.readLibrary({}).catch(() => null);
      try {
        if (stored) { const l = parseLibrary(stored); libRef.current = l; setLibState(l); saveLocal(l); }
        else if (libRef.current.bookmarks.length) replaceLib(libRef.current);
      } catch { /* a corrupt file: keep what localStorage has */ }
    })();
  }, [replaceLib]);

  // The update the app looks for at start: a toast while it downloads, then one offering to restart into it (also
  // the header button). Restarting by itself could end a running conversion, so it waits for the click.
  const applyUpdate = useCallback(() => {
    setUpdate((u) => (u ? { ...u, applying: true } : u));
    toast.loading('Restarting into the update…', { id: 'update', description: 'About a minute: the app closes, installs it and opens again.', duration: Infinity });
    void pickerRpc?.request.applyUpdate({}).then((ok) => {
      if (ok) return;
      setUpdate((u) => (u ? { ...u, applying: false } : u));
      toast.error('The update could not be installed', { id: 'update', description: 'It will be offered again at the next launch.', duration: 8000 });
    });
  }, []);
  // set by the effect below: follows the update status again, after the footer's button asked for a new check
  const followUpdate = useRef<((manual: boolean) => void) | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const checkNow = useCallback(async () => {
    if (!pickerRpc || checkingUpdate) return;
    setCheckingUpdate(true);
    const s = await pickerRpc.request.checkUpdate({}).catch(() => null);
    if (!s) { setCheckingUpdate(false); toast.error('Could not look for an update', { id: 'update' }); return; }
    followUpdate.current?.(true);
  }, [checkingUpdate]);
  useEffect(() => {
    // `vite` dev only, in a browser: `?fake-update` plays a made-up update, to look at the toasts
    const fake = (import.meta as { env?: { DEV?: boolean } }).env?.DEV && !pickerAvailable() && new URLSearchParams(location.search).has('fake-update') ? fakeUpdateSource() : null;
    if (!pickerAvailable() && !fake) return;
    let stop = false, timer: ReturnType<typeof setTimeout> | undefined;
    let misses = 0, manual = false;
    const poll = async () => {
      // A request can time out (the RPC answers within 1 s, and the host is busy unpacking a download): ask again.
      const s = fake ? fake() : await pickerRpc!.request.updateStatus({}).catch(() => null);
      if (stop) return;
      if (!s) { if (++misses < 600) timer = setTimeout(poll, 3000); return; }
      const name = s.version ? `3D Tiled ${buildLabel(s.version, s.hash)}` : 'A new 3D Tiled build';
      if (s.state !== 'checking') setCheckingUpdate(false);
      // asked from the footer: say how the check ended, even when there is nothing new
      if (manual && s.state === 'none') { manual = false; toast.success('3D Tiled is up to date', { id: 'update', duration: 4000 }); return; }
      if (manual && s.state === 'error' && !s.version) { manual = false; toast.error('Could not look for an update', { id: 'update', description: s.message, duration: 8000 }); return; }
      if (s.state === 'downloading') {
        toast('Update available', { id: 'update', description: <UpdateProgress name={name} step={s.step} progress={s.progress} done={s.done} bytes={s.bytes} eta={s.eta} since={s.since} />, duration: Infinity, closeButton: true });
      } else if (s.state === 'ready') {
        setUpdate({ title: `Restart into ${name}`, applying: false });
        toast('Update downloaded', {
          id: 'update', duration: Infinity, closeButton: true,
          description: <UpdateReady name={name} onRestart={applyUpdate} />,
        });
        return;
      } else if (s.state === 'error') {
        // A failed check (offline, the release unreachable) says nothing; a failed download does.
        if (s.version) toast.error('The update did not download', { id: 'update', description: s.message, duration: 8000 });
        return;
      } else if (s.state !== 'checking') {
        return;   // none, or applying
      }
      timer = setTimeout(poll, s.state === 'downloading' ? 1000 : 2000);
    };
    void poll();
    followUpdate.current = (m) => { manual = m; misses = 0; clearTimeout(timer); void poll(); };
    return () => { stop = true; clearTimeout(timer); followUpdate.current = null; };
  }, [applyUpdate]);
  // After an update: say so once, at the first launch of the new build.
  useEffect(() => {
    if (!pickerAvailable()) return;
    void pickerRpc!.request.appInfo({}).then((info) => {
      if (!info?.hash) return;
      let last: string | null = null;
      try { last = localStorage.getItem('3dtiled.build'); localStorage.setItem('3dtiled.build', info.hash); } catch { /* storage off */ }
      if (last && last !== info.hash) toast.success(`Updated to 3D Tiled ${buildLabel(info.version ?? "", info.hash)}`, { duration: 8000 });
    }).catch(() => {});
  }, []);

  const app: AppModel = { form, patchForm, dataset, url, lib, updateLib, replaceLib, say, showTab: setTab, previewIn, openTool, loadIntoBuilder, noteServedNow, workers, setWorkers, showBing, betaRoofer };

  // The pill says what the server does now, not what the ports said at start: probed every second until it first
  // answers (it says Starting until then, for up to 30 s), then every 10 s.
  const [serverUp, setServerUp] = useState<boolean | null>(null);
  const [serverSeen, setServerSeen] = useState(false);
  const [bootOver, setBootOver] = useState(false);
  useEffect(() => { const t = setTimeout(() => setBootOver(true), 30_000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!base) return;
    let stop = false;
    const probe = async () => {
      try { const r = await fetch(`${base}/openapi.json`, { signal: AbortSignal.timeout(3000) }); if (!stop) { setServerUp(r.ok); if (r.ok) setServerSeen(true); } }
      catch { if (!stop) setServerUp(false); }
    };
    void probe();
    const t = setInterval(probe, serverSeen ? 10_000 : 1000);
    return () => { stop = true; clearInterval(t); };
  }, [serverSeen]);
  // The terrain service's state for its pill: asked every 10 s, every 0.7 s while it starts, and taken from every
  // answer the Terrain tab gets, so the pill and the tab change together.
  const [terrainState, setTerrainState] = useState<{ state: string; installed: boolean; port: number | null } | null>(null);
  const onTerrainStatus = useCallback((s: { state: string; installed: boolean; port: number | null }) => setTerrainState({ state: s.state, installed: s.installed, port: s.port }), []);
  const terrainStarting = terrainState?.state === 'starting';
  useEffect(() => {
    if (!pickerAvailable() || !pickerRpc) return;
    let stop = false;
    const probe = async () => {
      const s = await pickerRpc!.request.terrainService({ action: 'status' }).catch(() => null);
      if (!stop && s) setTerrainState({ state: s.state, installed: s.installed, port: s.port });
    };
    void probe();
    const t = setInterval(probe, terrainStarting ? 700 : 10_000);
    return () => { stop = true; clearInterval(t); };
  }, [terrainStarting]);
  const terrainPill = !terrainState ? null
    : terrainState.state === 'running' ? { text: 'Running', title: `The terrain service is running on port ${terrainState.port}`, dot: 'bg-success', cls: '' }
    : terrainState.state === 'starting' ? { text: 'Starting…', title: 'The terrain service is starting', dot: 'bg-warning', cls: AMBER_OUTLINE }
    : terrainState.state === 'error' ? { text: 'Error', title: 'The terrain service failed: see the Terrain tab', dot: 'bg-destructive', cls: '' }
    : { text: terrainState.installed ? 'Stopped' : 'Not installed', title: 'The terrain service is not running: start it from the Terrain tab', dot: 'bg-amber-500', cls: AMBER_OUTLINE };
  const status = !tilePort || (!serverSeen && !bootOver)
    ? { text: 'Starting…', title: 'The tile-server is starting', dot: 'bg-warning', cls: AMBER_OUTLINE }
    : serverUp === false
      ? { text: 'Server not answering', title: `The tile-server does not answer on port ${tilePort}`, dot: 'bg-destructive' }
      : { text: 'Running', title: `The tile-server is ${serverUp ? 'running' : 'ready'} on port ${tilePort}: nothing is uploaded, the conversion happens on this machine`, dot: 'bg-success' };
  const links: [string, string, string][] = [
    ['link-viewer', viewerUrl, 'Web viewer'],
    ['link-explorer', viewerUrl ? `${viewerUrl}/hierarchy` : (base ? `${base}/hierarchy` : ''), 'Hierarchy explorer'],
    ['link-plugins', LINKS.cesiumUnreal, 'Cesium for Unreal'],
    ['link-repo', LINKS.repo, 'Source'],
  ];

  return (
    <TooltipProvider delay={400}>
      <Toaster theme={theme} position="bottom-center" />
      {/* Centred, in a window that opens at about this width (WIN in bun/index.ts). Measured on Windows at 150%:
          a 1680 px window, a 1106 CSS px viewport at devicePixelRatio 1.5, so the page sees the real window. Older
          Electrobun builds reported a viewport wider than the frame, which clipped centred content: check any
          change here in the real app, as a plain browser cannot show that.
          A column at least as tall as the window, so the footer sits at the bottom of a short tab. */}
      <div className="mx-auto flex min-h-screen max-w-[720px] flex-col px-6 pt-5 pb-3">
        <header className="mb-4 flex items-center gap-2">
          <h1 className="m-0 mr-2 text-lg font-semibold tracking-tight">3D Tiled</h1>
          <Tip text={status.title} side="bottom">
            <button type="button" id="status" className={cn(pillCls, 'cls' in status && status.cls)} onClick={() => setTab('stream')}>
              <span className={cn('size-2 rounded-full', status.dot)} /><span className="font-medium text-foreground">Tile server</span>{status.text}
            </button>
          </Tip>
          {terrainPill && (
            <Tip text={terrainPill.title} side="bottom">
              <button type="button" id="terrain-status" className={cn(pillCls, terrainPill.cls)} onClick={() => setTab('terrain')}>
                <span className={cn('size-2 rounded-full', terrainPill.dot)} /><span className="font-medium text-foreground">Terrain</span>{terrainPill.text}
              </button>
            </Tip>
          )}
          <span className="flex-1" />
          {update && <Tip text={update?.title} side="bottom">
            <button type="button" id="update" disabled={update.applying} onClick={applyUpdate}
              className={cn(pillCls, 'border-primary bg-primary font-medium text-primary-foreground hover:bg-primary/90 disabled:cursor-default disabled:opacity-60')}>
              Restart and install
            </button>
          </Tip>}

          {docsUrl && <Tip text="Documentation" side="bottom"><Button id="docs" size="icon" variant="ghost" aria-label="Documentation" onClick={() => openExternal(docsUrl)}><BookOpenIcon /></Button></Tip>}
          <DropdownMenu>
            <Tip text="Help and links" side="bottom"><DropdownMenuTrigger render={<Button id="help" size="icon" variant="ghost" aria-label="Help and links" />}><CircleHelpIcon /></DropdownMenuTrigger></Tip>
            <DropdownMenuContent align="end" className="min-w-52">
              {docsUrl && <DropdownMenuItem id="link-docs" onClick={() => openExternal(docsUrl)}>Documentation</DropdownMenuItem>}
              {links.map(([id, href, label]) => href && <DropdownMenuItem key={id} id={id} onClick={() => openExternal(href)}>{label}</DropdownMenuItem>)}
              <DropdownMenuSeparator />
              {tilePort && <DropdownMenuItem id="port-tiles" onClick={() => openExternal(`${base}/`)}>{`Tile-server home (port ${tilePort})`}</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>

          <Dialog>
            <Tip text="Settings" side="bottom"><DialogTrigger render={<Button id="settings" size="icon" variant="ghost" aria-label="Settings" />}><SettingsIcon /></DialogTrigger></Tip>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Settings</DialogTitle>
                <DialogDescription>Kept on this machine.</DialogDescription>
              </DialogHeader>
              <Field label="Theme">
                <Segmented id="theme" value={theme} onChange={(v) => setTheme(v as Theme)} options={THEMES.map((t) => ({ value: t, label: t[0]!.toUpperCase() + t.slice(1) }))} />
              </Field>
              <Field label="Tile threads" info={<p className="m-0">{WORKERS_TITLE}</p>}>
                <Choice id="stream-workers" value={workers} onChange={setWorkers} options={WORKERS} />
              </Field>
              <SharedSetsFolder say={say} />
              <Field label="Sources" info={<p className="m-0">Whole-globe sources streamed as 3D Tiles, under a rule in the format menu: Bing Maps 3D for now.</p>}>
                <Check id="show-bing" checked={showBing} onChange={setShowBing}>Advanced sources in the format menu</Check>
              </Field>
              <Field label="Beta features" info={<p className="m-0">Early tools, still rough. Off by default.</p>}>
                <Label htmlFor="beta-roofer" className="inline-flex h-9 cursor-pointer items-center gap-2 text-sm font-normal">
                  <Switch id="beta-roofer" checked={betaRoofer} onCheckedChange={(v) => setBetaRoofer(Boolean(v))} />
                  Roofer buildings (beta)
                </Label>
                {betaRoofer && <p id="beta-roofer-hint" className="m-0 text-xs text-muted-foreground">In <em>Tile raw input</em>: pick a LAS or LAZ, choose <em>Roofer buildings</em>, then the footprints.</p>}
              </Field>
            </DialogContent>
          </Dialog>
        </header>

        <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-0">
          {/* Tabs as a browser draws them: a rule across the window, the open tab underlined on it. */}
          <TabsList id="tabs" variant="line" className="mb-4 w-full items-end justify-start gap-1 rounded-none border-b border-border p-0 group-data-horizontal/tabs:h-auto">
            {(['stream', 'export', 'tile', 'terrain', 'library'] as const).map((name) => (
              <Tip key={name} text={TAB_TITLES[name]} side="bottom">
                <TabsTrigger value={name} data-tab={name}
                  className="h-10 flex-none gap-2 rounded-none border-0 px-4 text-sm font-medium text-muted-foreground hover:text-foreground data-active:text-foreground group-data-horizontal/tabs:after:-bottom-px">
                  {TAB_LABELS[name]}
                  {name === 'library' && lib.bookmarks.length > 0 && <span id="lib-count" className="text-xs text-muted-foreground">{lib.bookmarks.length}</span>}
                </TabsTrigger>
              </Tip>
            ))}
          </TabsList>
          {/* One dataset for the two tabs that take a tiled source: it stays what it was when you go from one to the other. */}
          <div id="dataset" hidden={tab !== 'stream' && tab !== 'export'}><DatasetCard app={app} /></div>
          {/* Kept mounted: an export carries on while you switch tabs. */}
          <TabsContent value="stream" id="panel-stream" keepMounted><StreamTab app={app} /></TabsContent>
          <TabsContent value="export" id="panel-export" keepMounted><ExportCard app={app} /></TabsContent>
          <TabsContent value="tile" id="panel-tile" keepMounted><TilerCard app={app} onStream={() => setTab('stream')} /></TabsContent>
          <TabsContent value="terrain" id="panel-terrain" keepMounted><TerrainTab app={app} active={tab === 'terrain'} onStatus={onTerrainStatus} /></TabsContent>
          <TabsContent value="library" id="panel-library" keepMounted><LibraryTab app={app} /></TabsContent>
        </Tabs>

        <footer className="mt-auto pt-3 text-xs text-muted-foreground">
          {version && <span className="inline-flex items-center gap-1">
            <Tip text={`${version.title}. Opens the release on GitHub.`}><a id="version" href={RELEASE_URL} target="_blank" rel="noreferrer" className={footLink}>{version.label}</a></Tip>
            <Tip text="Look for an update now">
              <Button id="check-update" size="icon" variant="ghost" className="size-6 text-muted-foreground" aria-label="Look for an update" disabled={checkingUpdate || !!update} onClick={() => void checkNow()}>
                <RefreshCwIcon className={cn('size-3.5', checkingUpdate && 'animate-spin')} />
              </Button>
            </Tip>
          </span>}
        </footer>
      </div>

      {/* Previews and tools open over the launcher, which keeps running (an export carries on) and is one click back. */}
      {overlay && (
        <div id="overlay" className="fixed inset-0 z-50 flex flex-col bg-background">
          <div className="flex items-center gap-2 border-b border-border px-2.5 py-1.5">
            <Button id="overlay-back" onClick={closeOverlay}>&larr; Back to menu</Button>
            {overlay.renderer && (
              <div id="overlay-renderers" className="flex gap-1">
                {(['cesium', '3dtrjs'] as const).map((r) => (
                  <Button key={r} id={`overlay-${r}`} className={cn(overlay.renderer === r && 'border-primary bg-primary text-primary-foreground hover:bg-primary')}
                    onClick={() => previewIn(r, overlay.target.tileset, overlay.target.type, overlay.title)}>
                    {r === 'cesium' ? 'Cesium' : '3DTRjs'}
                  </Button>
                ))}
              </div>
            )}
            <span id="overlay-title" className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{overlay.title}</span>
            <Button id="overlay-external" variant="ghost" onClick={() => openExternal(overlay.target.external)}>Open in browser</Button>
          </div>
          <iframe id="overlay-frame" title="Preview" allow="fullscreen; clipboard-write" src={overlay.url} className="w-full flex-1 border-0 bg-black" />
        </div>
      )}
    </TooltipProvider>
  );
}

export { THEMES, typeOfFormat };
