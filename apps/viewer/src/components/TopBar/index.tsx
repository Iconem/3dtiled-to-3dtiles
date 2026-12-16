import { Fragment, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Link } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useUrlState } from '@/state/urlState';
import { useViewerStore } from '@/state/store';
import { PSEUDO_FORMATS, FORMAT_PILL_ORDER, STREAM_ONLY_FORMATS, pillMeta, fmtMeta, canCentroids, canSh, canDensityError, MW } from '@/lib/formats';
import { buildMiddlewareUrl, currentPresets, densityErrorOn, facadeHex, pointAttributesFor, type MiddlewareParams, type Preset } from '@/lib/middleware';
import type { ViewerHandle } from '@/lib/viewer-handle';
import { formatPose, parsePose, type CameraPose } from '@/lib/cameraPose';
import { GOOGLE_MAPS_API_KEY } from '@/lib/google';
import { pendingSwitchLoad, preferredRenderer } from '@/lib/rendererSwitch';
import { cn } from '@/lib/utils';
import { aggregateIndexUrl, aggregateSetOf, aggregateVariantOf, isAggregateUrl, loadMosaic, forgetUploadedSet, noteUploadedUrl, restoreUploadedSet, uploadManifest, uploadedSetOf, useAvailableSets, useUploadedSets, useVariantCounts } from '@/lib/aggregate';

// `?load=<tileset URL>[&type=mesh|pointcloud|splat]` — load an arbitrary tileset on start instead of a
// preset (the Aggregate Builder's "Preview in viewer" uses it for drafts). Read once: the URL itself is
// deliberately not part of the nuqs state (see urlState.ts), and this param is left untouched there.
const START = new URLSearchParams(location.search);
const START_LOAD = START.get('load');
const START_TYPE = (['mesh', 'pointcloud', 'splat'] as const).find((t) => t === START.get('type'))
  // no &type=: a /stream point-cloud format IS a point cloud (the renderers' default error target
  // differs: 2 px for points, 16 for meshes, and 16 on a cloud stops refining far too early)
  ?? (/[?&]format=(potree|copc|las|laz|e57|ept)\b/i.test(START_LOAD ?? '') ? 'pointcloud' : 'mesh');
// `&fly=<lon>,<lat>,<height>` — where to look instead of auto-framing the whole tileset (a mosaic's
// root is often continent-sized, and from there no site is close enough to load).
const START_FLY = (() => {
  const [lon, lat, height] = (START.get('fly') ?? '').split(',').map(Number);
  return [lon, lat, height].every(Number.isFinite) ? { lon, lat, height } : undefined;
})();

// `&view=<lon,lat,height,heading,pitch,roll>` — the exact camera the page opens on (urlState.ts keeps it current).
// An explicit `&fly=` wins.
const START_VIEW = START_FLY ? null : parsePose(START.get('view'));
// A link that names its renderer keeps it; otherwise a dataset may open in its own (lib/rendererSwitch.ts).
const START_RENDERER = START.has('renderer');

// `load=` names what the page opens with, and it wins over `preset=`. So once anything else is loaded (a pill,
// the Load button), the address bar must stop naming the start URL: a link copied after picking the World pill
// kept `load=<a splat>&preset=agg-world` and reopened the splat, not the mosaic. A pill drops `load`, `type` and
// `fly`; the Load button writes its own URL, so the link reopens what is on screen.
function syncLoadParam(loadUrl: string | null, type?: string) {
  const page = new URL(location.href);
  for (const k of ['load', 'type', 'fly']) page.searchParams.delete(k);
  if (loadUrl) { page.searchParams.set('load', loadUrl); if (type) page.searchParams.set('type', type); }
  if (page.href !== location.href) history.replaceState(history.state, '', page);
}

// A `load=` link without `&type=` to a splat tileset (ArcGIS's Gaussian-splat 3DTilesServer layers) loaded as a mesh,
// with no splat renderer: an empty view. The root says what its content is (3DTILES_content_gltf's
// KHR_gaussian_splatting…), so read it when the link does not say.
const SPLAT_EXT = /gaussian_splatting|KHR_spz|SPZ_|3DTILES_content_gsplat/i;
async function sniffStartType(url: string): Promise<'splat' | null> {
  if (/\/(stream|aggregate|convert|tiles)\/tileset\.json/.test(url)) return null;      // this server's: typed by format
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const ts = await r.json();
    const ext = JSON.stringify([ts?.extensionsUsed, ts?.extensionsRequired, ts?.extensions?.['3DTILES_content_gltf']]);
    return SPLAT_EXT.test(ext) ? 'splat' : null;
  } catch { return null; }
}

const MODE_PILLS: [string, string][] = [
  ['stream', '⚡ Live streaming'],
  ['offline', '💾 Prebuilt offline'],
  ['tools', '⚙ Tools'],
];
const CACHE_PILLS: [string, string][] = [
  ['none', '◔ cache=none'],
  ['hierarchy', '◑ cache=hierarchy'],
  ['all', '● cache=all'],
];
// What each choice costs and buys, on hover. Mosaics read the same pills differently (see below).
const CACHE_TIPS: Record<string, string> = {
  none: 'Lazy: the server reads only the hierarchy chunks the client asks for, as it refines. Fastest to open; each new subtree costs a source round trip (prefetch warms the first levels in the background).',
  hierarchy: 'Upfront: the server reads the WHOLE hierarchy before the root answers (seconds for a small cloud, minutes for a billion-point one over the network), then every subtree is answered from memory. Point tiles are built per request either way.',
  all: 'Convert: the whole dataset is converted to static 3D Tiles once (minutes to hours), then served from disk. Slowest first open, fastest afterwards.',
};
const CACHE_TIPS_MOSAIC: Record<string, string> = {
  none: 'Every dataset of the mosaic opens lazily: only the hierarchy chunks the client asks for are read. Prefetch warms that many levels of each dataset the client opens.',
  hierarchy: 'Each dataset opens lazily, then its whole hierarchy is read in the background as soon as you zoom into it (its first tile below the root). Only the datasets you reach pay for it, and nothing waits on it.',
};
const PREFETCH_TIP = 'Hierarchy (never points) read in the background when a dataset opens (cache=none): 0 none, N that many 3-level blocks, -1 everything (the cache=hierarchy work, without waiting for it).';
const TOOL_PILLS: [string, string][] = [
  ['implicit-to-explicit', '⬡→⬢ implicit→explicit'],
  ['upgrade', '⬆ upgrade'],
  ['packages', '📦 packages'],
];
// Buildings made on request: the wall colours offered (the desktop app's), '' being the server's off-white.
const FACADES: [string, string][] = [
  ['', 'off-white'],
  ['ffffff', 'white'],
  ['c8c8c8', 'grey'],
  ['d9c7a3', 'sand'],
  ['b5654a', 'brick'],
];
const TILING_PILLS: [string, string][] = [
  ['implicit', '⬡ implicit'],
  ['explicit', '⬢ explicit'],
];

type Tint = 'blue' | 'amber' | 'emerald' | 'fuchsia';

// Group container tint: a faint wash (instead of vertical dividers) so groups stay visually
// distinguishable, and each group becomes a single flex-wrap unit that wraps as a whole rather
// than splitting mid-group on narrow screens.
const GROUP_TINT: Record<Tint, string> = {
  blue: 'bg-blue-500/10',
  amber: 'bg-amber-500/10',
  emerald: 'bg-emerald-500/10',
  fuchsia: 'bg-fuchsia-500/10',
};

// Active-pill tint: a stronger wash of the SAME hue rather than the default variant's full-contrast
// white-on-dark fill — keeps the active state legible as belonging to its group instead of just
// "loudest element on the page". Text is dark by default (readable against the light tint the wash
// produces over a light-mode white page) and switches to a light shade in dark mode.
const ACTIVE_TINT: Record<Tint, string> = {
  blue: 'bg-blue-500/30 border-blue-400/40 text-blue-950 hover:bg-blue-500/35 dark:text-blue-50',
  amber: 'bg-amber-500/30 border-amber-400/40 text-amber-950 hover:bg-amber-500/35 dark:text-amber-50',
  emerald: 'bg-emerald-500/30 border-emerald-400/40 text-emerald-950 hover:bg-emerald-500/35 dark:text-emerald-50',
  fuchsia: 'bg-fuchsia-500/30 border-fuchsia-400/40 text-fuchsia-950 hover:bg-fuchsia-500/35 dark:text-fuchsia-50',
};

// Inactive-pill hover: a light wash of the group's own hue instead of the default variant's neutral
// accent — keeps hover feedback consistent with each group's color instead of a generic grey flash.
const HOVER_TINT: Record<Tint, string> = {
  blue: 'hover:bg-blue-500/15 hover:text-foreground',
  amber: 'hover:bg-amber-500/15 hover:text-foreground',
  emerald: 'hover:bg-emerald-500/15 hover:text-foreground',
  fuchsia: 'hover:bg-fuchsia-500/15 hover:text-foreground',
};

function Pill({ active, onClick, title, tint, children }: { active: boolean; onClick: () => void; title?: string; tint: Tint; children: React.ReactNode }) {
  return (
    <Button size="sm" variant="outline" onClick={onClick} title={title} className={cn('h-7 px-2 text-xs', active ? ACTIVE_TINT[tint] : HOVER_TINT[tint])}>
      {children}
    </Button>
  );
}

function PillGroup({ tint, className, children, ...rest }: { tint: Tint; className?: string; children: React.ReactNode; 'data-testid'?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-1 rounded-md p-1', GROUP_TINT[tint], className)} {...rest}>{children}</div>;
}

// A compact icon button that copies `text` and shows a check for a moment (the builder's Inspector
// has the same pattern). `text` is resolved on click, so it always copies the current value.
function CopyButton({ text, icon, label, done, title, testId }: { text: () => string; icon: React.ReactNode; label: string; done: string; title: string; testId?: string }) {
  const [ok, setOk] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <Button
      size="sm"
      variant="outline"
      className={cn('h-7 px-2 text-xs', HOVER_TINT.blue)}
      title={title}
      aria-label={label}
      data-testid={testId}
      onClick={() => {
        const value = text();
        if (!value) return;
        navigator.clipboard?.writeText(value).then(() => {
          setOk(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => setOk(false), 1500);
          useViewerStore.getState().setStatus(`${done}: ${value}`);
        }).catch((e) => useViewerStore.getState().setStatus(`Copy failed: ${(e as Error).message}`));
      }}
    >
      {ok ? <Check className="size-3.5" /> : icon}
      {ok ? 'copied' : label}
    </Button>
  );
}

export default function TopBar({ activeHandleRef }: { activeHandleRef: React.RefObject<ViewerHandle | null> }) {
  const [url, setUrl] = useUrlState();
  const [folded, setFolded] = useState(true);   // on a phone only (max-md); a wide screen always shows the bar
  const store = useViewerStore;
  const urlField = useViewerStore((s) => s.urlField);
  const rawUrlMode = useViewerStore((s) => s.rawUrlMode);
  const inputRef = useRef<HTMLInputElement>(null);
  const manifestRef = useRef<HTMLInputElement>(null);
  const startFlyRef = useRef(START_FLY);
  const startViewRef = useRef<CameraPose | null>(START_VIEW);
  const lastGlobalRef = useRef(false);                       // whether the dataset on screen is a whole globe

  // Keep `view=` in the address bar as the camera moves (once a second is plenty for a link, and it costs a
  // re-render of this bar only when the pose changed).
  useEffect(() => {
    const t = setInterval(() => {
      // The page's own view stays the one in the address bar until its first load had time to apply it.
      if (startViewRef.current) { if (performance.now() - mountedAt.current < 8000) return; startViewRef.current = null; }
      // the handle of the renderer shown NOW: App gives a new ref object on a renderer switch, and this interval
      // outlives it (it kept reading the first one, so `view=` followed the hidden renderer after a switch)
      const pose = handleRefRef.current.current?.getCameraPose?.();
      const text = pose ? formatPose(pose) : '';
      if (text && text !== urlViewRef.current) { urlViewRef.current = text; setUrl({ view: text }); }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const urlViewRef = useRef(url.view);
  const mountedAt = useRef(performance.now());
  const handleRefRef = useRef(activeHandleRef);
  handleRefRef.current = activeHandleRef;

  // Your own set manifest (e.g. the Iconem share-link list from scripts/iconem-share-links.mjs), from
  // a local file: uploaded to the server, then a pill of the Aggregate row like any server set. The
  // pill's preset id names the set, so the page URL (`format=aggregate&preset=agg-upload-…`) reopens
  // it in this browser, which kept the file.
  async function loadManifestFile(file: File) {
    const st = store.getState();
    st.setStatus(`Uploading ${file.name}…`);
    try {
      const up = await uploadManifest(file);
      const id = `agg-${up.set}`;
      if (url.format !== 'aggregate') setUrl({ format: 'aggregate', preset: id });   // the effect below loads it
      else {
        setUrl({ preset: id });
        st.setRawUrlMode(false);
        st.setUrlField(up.url);
        doLoad(up.url, up.pointsOnly ? 'pointcloud' : 'mesh');
      }
      st.setStatus(`${up.label} · ${up.count} datasets from ${file.name}`);
    } catch (e) {
      st.setStatus(`Manifest ${file.name}: ${(e as Error).message}`);
    }
  }

  const params: MiddlewareParams = {
    selectedFormat: url.format,
    viewerMode: url.mode,
    cacheScope: url.cache,
    prefetchN: url.prefetch,
    transformOp: url.transform,
    centroidsOnly: url.centroids,
    tilingMode: url.tiling,
    shDegree: url.sh,
    densityError: densityErrorOn(url.format, url.ge),
    // colour by intensity / classification (side panel, `pcolor`): the tiles must carry that attribute
    pointAttributes: pointAttributesFor(url.format, url.pcolor),
    buildings: { roofs: url.roofs, ground: url.ground, colors: url.colors, facade: url.facade, parents: url.parents, lean: url.lean === '1', landmarks: url.landmarks },
  };
  const isBuildings = url.format === 'buildings' && url.mode !== 'tools';
  const facade = facadeHex(url.facade);

  const availableSets = useAvailableSets();
  const setsKnown = availableSets != null;
  const uploads = useUploadedSets();
  // Uploaded manifests come first in the Aggregate row, before the server's own sets.
  const uploadPresets: Preset[] = url.format === 'aggregate' ? uploads.map((u) => {
    const name = u.label.replace(/\s*\(\d+ datasets?\)$/i, '');
    return { id: `agg-${u.set}`, label: `📂 ${name.length > 40 ? name.slice(0, 39) + '…' : name}${u.count ? ` (${u.count})` : ''}`,
      type: u.pointsOnly ? 'pointcloud' : 'mesh', url: u.url };
  }) : [];
  // With the harmonics pill on, the samples that hold none are greyed: they stay clickable, and look the same.
  const harmonicsOn = url.mode === 'stream' && canSh(url.format) && url.sh > 0 && !url.centroids;
  const noHarmonics = (p: { sh?: number; custom?: boolean }) => harmonicsOn && !p.custom && !p.sh;
  const serverPresets = currentPresets({ ...params, toolName: url.tool, tilesetOp: url.tilesetOp as any });
  // A pill that narrows its set by query (direct=browser, upgrade=0, format=3dtiles) counts from demo.json under that query.
  const variantOf = (p: Preset) => (url.format === 'aggregate' && p.url ? aggregateVariantOf(p.url) : null);
  const variantCounts = useVariantCounts(serverPresets.flatMap((p) => { const v = variantOf(p); return v ? [v.query] : []; }));
  const presets = [...uploadPresets, ...serverPresets
    // Presets backed by a machine-local aggregate set stay hidden until the server confirms it has it.
    .filter((p) => !p.requiresSet || availableSets?.has(p.requiresSet))
    .filter((p) => !p.unlessSet || (availableSets != null && !availableSets.has(p.unlessSet)))
    // Aggregate set pills lead with the set's dataset count, live from demo.json ("🧩 3,372 · World …"); none while unknown.
    .map((p) => {
      const set = url.format === 'aggregate' && p.url ? aggregateSetOf(p.url) : null;
      const v = set ? variantOf(p) : null;
      const vc = v ? variantCounts.get(v.query)?.[set!] : undefined;
      const n = !set ? undefined : v ? (v.format ? vc?.formats?.[v.format] : vc?.count) : availableSets?.get(set);
      if (n == null) return p;
      const m = /^(\p{Extended_Pictographic}️?\s+)?/u.exec(p.label)!;
      return { ...p, label: `${m[0]}${n.toLocaleString('en-US')} · ${p.label.slice(m[0].length)}` };
    })];
  const fmtOfSelected = fmtMeta(url.format);

  // Deliberately-grouped pill order (see FORMAT_PILL_ORDER's own comment) — pseudo-formats (3D Tiles,
  // Packages, Bing, 3MX, GeoSplats) have no "offline" (prebuilt) story, so they're hidden in that mode,
  // same as before this was unified into one ordered list instead of two back-to-back arrays.
  const visibleFormatPills = FORMAT_PILL_ORDER
    .filter((item) => !(url.mode === 'offline' && PSEUDO_FORMATS.some(([v]) => v === item.id)))
    .filter((item) => item.id !== 'google' || !!GOOGLE_MAPS_API_KEY)   // Google 3D needs the deployment's Maps key
    .map((item) => ({ ...item, meta: pillMeta(item.id) }))
    .filter((item): item is typeof item & { meta: NonNullable<typeof item.meta> } => item.meta != null);

  // allowSwitch: a pill or a start link may move to the dataset's own renderer (preferredRenderer); the Load button
  // never does.
  function doLoad(loadUrl: string, type: Preset['type'], flyTo?: Preset['flyTo'], pose?: CameraPose | null, allowSwitch = false) {
    // &curved=on|off on this server's /stream and /aggregate URLs (auto = the server's extent rule)
    if (/\/(stream|aggregate)\/tileset\.json\?/.test(loadUrl)) {
      const w = new URL(loadUrl, location.href);
      if (url.curved === 'auto') w.searchParams.delete('curved'); else w.searchParams.set('curved', url.curved);
      loadUrl = w.toString();
    }
    store.getState().setCurrentType(type);
    store.getState().setLastLoadUrl(loadUrl);
    store.getState().tlogReset(`${url.mode} · ${url.format}${flyTo ? ' [fly]' : ''}`);
    const own = allowSwitch ? preferredRenderer(loadUrl, type) : null;
    if (own && own !== url.renderer) {
      // App's renderer switch loads it in the other renderer (and only there)
      pendingSwitchLoad.current = { url: loadUrl, type, flyTo, pose };
      setUrl({ renderer: own });
      store.getState().setStatus(`Opening in ${own === 'cesium' ? 'CesiumJS' : '3DTRjs'}: Esri splat tilesets open there by default (the renderer pill switches back).`);
      return;
    }
    // A pose comes from the page's own `view=` on its first load, or from a switch between two globes
    // (selectPreset). A city pill's fly-to wins over it.
    const keep = flyTo ? null : pose;
    void loadMosaic(activeHandleRef.current, loadUrl, type, { skipAutoFrame: !!flyTo || !!keep });
    if (flyTo) activeHandleRef.current?.flyToCity(flyTo.lon, flyTo.lat, flyTo.height);
    else if (keep) activeHandleRef.current?.setCameraPose?.(keep);
  }

  // fromStart: the load the page opens with (the effect below), as opposed to a click on a pill. Only that one
  // takes the page's `view=`; it can run twice (StrictMode), so the view is dropped by the first click instead.
  // keepView: the same dataset again, streamed another way (point colour, tiling, centroids…): the camera stays.
  function selectPreset(p: Preset, fromStart = false, keepView = false) {
    if (!fromStart) { startViewRef.current = null; syncLoadParam(null); setFolded(!p.custom); }
    shownRef.current = { datasetKey, depsKey, preset: p.id };
    setUrl({ preset: p.id });
    if (p.custom) {
      store.getState().setUrlField('');
      store.getState().setStatus(rawUrlMode ? `Custom · paste a RAW ${url.format} dataset URL, then Load.` : 'Custom · paste a full middleware/tileset URL, then Load.');
      inputRef.current?.focus();
      return;
    }
    if (!p.url) return;
    // Bing 3D's mesh has baked/pre-lit textures like most photogrammetry — lit shading double-darkens
    // it the same way plain b3dm mesh does elsewhere in this app. Default shadeless ON when picking any
    // Bing preset; the sidebar checkbox still lets you turn it back off manually afterward.
    if (url.format === 'bing' || url.format === 'google') store.getState().setShadeless(true);
    // From one whole globe to another (Bing 3D to Google 3D, or its "world" pill again): stay exactly where the
    // camera is, so the two can be compared at the same place.
    const pose = fromStart && startViewRef.current ? startViewRef.current
      : keepView ? activeHandleRef.current?.getCameraPose?.() ?? null
      : p.global && lastGlobalRef.current && !p.flyTo ? activeHandleRef.current?.getCameraPose?.() ?? null : null;
    lastGlobalRef.current = !!p.global;
    const field = rawUrlMode && p.rawSrc ? p.rawSrc : p.url;
    store.getState().setUrlField(field);
    const loadUrl = rawUrlMode && p.rawSrc ? buildMiddlewareUrl(p.rawSrc, params) : p.url;
    // an uploaded manifest's mosaic: the server may have restarted since, so re-send the file first
    // a `?load=…&fly=` link to an uploaded set reaches here through its pill: keep its viewpoint
    // a link's own `view=` is where its author was looking: it wins over the pill's city
    const flyTo = (fromStart && startViewRef.current) || (keepView && pose) ? undefined : p.flyTo ?? (uploadedSetOf(loadUrl) && startFlyRef.current ? startFlyRef.current : undefined);
    startFlyRef.current = undefined;
    // a click on the pill, or a start link that does not name its renderer (keepView: the same dataset, streamed
    // another way, stays where it is)
    const allowSwitch = !keepView && !(fromStart && START_RENDERER);
    if (uploadedSetOf(loadUrl)) restoreUploadedSet(loadUrl).finally(() => doLoad(loadUrl, p.type, flyTo, keepView ? pose : null));
    else doLoad(loadUrl, p.type, flyTo, pose, allowSwitch);
  }

  function handleLoadClick() {
    const field = urlField.trim();
    if (!field) return;
    const loadUrl = rawUrlMode && !field.startsWith(MW) ? buildMiddlewareUrl(field, params) : field;
    syncLoadParam(loadUrl, store.getState().currentType);
    doLoad(loadUrl, store.getState().currentType);
  }

  // The tileset URL a renderer actually loads (what goes into CesiumJS / Cesium for Unreal): the last
  // URL doLoad() sent, with &curved= applied; before anything loaded, what Load would send for the
  // field. Absolute: the middleware URL may be page-relative (MW = '' behind the same origin).
  function tilesetUrlToCopy() {
    const field = urlField.trim();
    const pending = field ? (rawUrlMode && !field.startsWith(MW) ? buildMiddlewareUrl(field, params) : field) : '';
    const target = store.getState().lastLoadUrl || pending;
    return target ? new URL(target, location.origin).toString() : '';
  }

  // The raw dataset behind the current pill (cloud.js, .copc.laz, …), or the field itself in `raw url`
  // mode when it holds one. Empty for datasets without a source (offline presets, direct 3D Tiles).
  const currentPreset = presets.find((p) => p.id === url.preset);
  const field = urlField.trim();
  const sourceUrl = rawUrlMode && field && !field.startsWith(MW) ? field : currentPreset?.rawSrc ?? '';

  // Toggling the pill alone used to leave the field showing whatever selectPreset()/handleLoadClick()
  // last wrote — flip it, and the text box wouldn't change, so there was no visible sign the toggle did
  // anything. Re-derive the field for whichever preset is currently selected (raw src vs wrapped
  // middleware URL) so the switch is immediately visible; doesn't re-trigger a network load (the two
  // forms resolve to the same content — only how it's *displayed/pasted* changes).
  function toggleRawUrlMode() {
    const next = !rawUrlMode;
    store.getState().setRawUrlMode(next);
    const current = presets.find((p) => p.id === url.preset);
    if (!current) return;
    if (current.custom) {
      store.getState().setStatus(next ? `Custom · paste a RAW ${url.format} dataset URL, then Load.` : 'Custom · paste a full middleware/tileset URL, then Load.');
      return;
    }
    if (!current.url) return;
    store.getState().setUrlField(next && current.rawSrc ? current.rawSrc : current.url);
  }

  // Whenever mode/format/tool/tilesetOp changes (including the very first mount, where `url.preset`
  // may already be populated from a shared/bookmarked link — the actual tileset URL is deliberately
  // NOT persisted, see urlState.ts, so it must be re-derived and reloaded here, not skipped), OR any
  // param that changes what buildMiddlewareUrl/currentPresets actually BUILDS for the current preset
  // (cache scope, the tiling pill, centroids-only, the per-tile transform) — load the preset the URL
  // already names, or fall back to the first available one. Missing cache/tiling/centroids/transform
  // here was a real bug: e.g. flipping the implicit/explicit tiling pill on a loaded COPC/Potree preset
  // updated the URL state but never re-triggered `doLoad`, so the viewport kept showing the stale tree.
  // `prefetch` is deliberately excluded — it's a free-typed number input, and reloading on every
  // keystroke would be jarring; its value is just read fresh the next time something else reloads.
  // The startup `?load=` wins only for the mode/format/… the page opened with: keyed on those deps
  // rather than a run-once flag, because StrictMode runs this effect twice on mount.
  // The point attributes asked of the server (`&attributes=`, from the side panel's point colour) reload too.
  // The options of /buildings count only on its tab: set on another one, they reload nothing.
  const buildingsKey = isBuildings ? [url.roofs, url.ground, url.colors, facade, url.parents, url.lean, url.landmarks].join(',') : '';
  const depsKey = [url.mode, url.format, url.tool, url.tilesetOp, url.cache, url.tiling, url.centroids, url.sh, url.ge, url.transform, url.curved, params.pointAttributes, buildingsKey].join('|');
  const startKey = useRef(depsKey);
  // What picks the dataset itself, as opposed to how it is streamed (cache, tiling, centroids, harmonics, density
  // error, point attributes): a change of only the latter reloads the same preset and keeps the camera where it is.
  // Not a second run with nothing changed (StrictMode on mount): the camera is still at its default there.
  // Buildings are one dataset whatever their options, compression included: the camera stays on the city.
  const datasetKey = [url.mode, url.format, url.tool, url.tilesetOp, isBuildings ? '' : url.transform, url.curved].join('|');
  const shownRef = useRef<{ datasetKey: string; depsKey: string; preset: string } | null>(null);
  useEffect(() => {
    if (START_LOAD && depsKey === startKey.current) {
      // A shared link to an uploaded manifest's mosaic becomes its pill in the Aggregate row (even
      // without the file: the server still holds the set), and loads through the preset path below.
      const upSet = uploadedSetOf(START_LOAD);
      if (upSet) {
        noteUploadedUrl(START_LOAD);
        const page = new URL(location.href);
        for (const k of ['load', 'type', 'fly']) page.searchParams.delete(k);
        history.replaceState(history.state, '', page);
        if (url.format !== 'aggregate') { setUrl({ format: 'aggregate', preset: `agg-${upSet}` }); return; }
        setUrl({ preset: `agg-${upSet}` });
        store.getState().setRawUrlMode(false);
        store.getState().setUrlField(START_LOAD);
        restoreUploadedSet(START_LOAD).finally(() => doLoad(START_LOAD, START_TYPE, START_FLY, startViewRef.current));
        return;
      }
      store.getState().setRawUrlMode(false);
      store.getState().setUrlField(START_LOAD);
      if (START.get('type')) doLoad(START_LOAD, START_TYPE, START_FLY, startViewRef.current, !START_RENDERER);
      else {
        const view = startViewRef.current;
        void sniffStartType(START_LOAD).then((t) => doLoad(START_LOAD, t ?? START_TYPE, START_FLY, view, !START_RENDERER));
      }
      return;
    }
    // Aggregate presets backed by a server set are hidden until /aggregate/demo.json answers. Picking
    // a fallback before that loaded the open-data mosaic for an ?preset=agg-iconem-all link (and then
    // stayed there): wait for the list, this effect re-runs when it arrives.
    if (url.format === 'aggregate' && !setsKnown) return;
    const wanted = url.preset && presets.find((p) => p.id === url.preset && p.url);
    const target = wanted || presets.find((p) => p.url);
    if (!target) return;
    const shown = shownRef.current;
    const fromStart = depsKey === startKey.current;
    selectPreset(target, fromStart, shown?.datasetKey === datasetKey && shown.depsKey !== depsKey && shown.preset === target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url.mode, url.format, url.tool, url.tilesetOp, url.cache, url.tiling, url.centroids, url.sh, url.ge, url.transform, url.curved, params.pointAttributes, buildingsKey, setsKnown]);

  const manifestButton = (
    <>
      <input
        ref={manifestRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';                       // the same file again must still fire onChange
          if (f) loadManifestFile(f);
        }}
        data-testid="manifest-file"
      />
      <Button
        size="sm"
        variant="outline"
        className={cn('h-7 px-2 text-xs', HOVER_TINT.fuchsia)}
        onClick={() => manifestRef.current?.click()}
        title="Load your own set manifest from a local file ({ label, entries: [{ url, format: 'potree'|'copc'|'3dtiles', name? }] }, the .local/aggregate-sets/<name>.json shape) as an /aggregate mosaic. The file goes to the tile-server (kept a week after last use) and this browser's storage, nowhere else."
        data-testid="open-manifest"
      >
        📂 manifest…
      </Button>
    </>
  );

  return (
    <header className="border-b bg-background/95">
      {/* a phone: one thin bar with what is shown; the controls unfold under it */}
      <button type="button" aria-expanded={!folded} aria-controls="topbar" data-testid="topbar-fold" onClick={() => setFolded(!folded)}
        className="flex h-11 w-full items-center gap-2 px-3 text-sm md:hidden">
        <img src="/logo.svg" alt="3D Tiled" className="size-4" />
        <span className="min-w-0 flex-1 truncate text-left">{currentPreset?.label ?? '3D Tiled'}</span>
        {folded ? <ChevronDown className="size-5" /> : <ChevronUp className="size-5" />}
      </button>
      <div id="topbar" className={cn('flex flex-col gap-2 p-2 max-md:max-h-[60dvh] max-md:overflow-y-auto', folded && 'max-md:hidden')}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-1 flex max-md:hidden shrink-0 items-center gap-1.5 text-sm font-semibold">
          <img src="/logo.svg" alt="" className="h-4 w-4" />
          3D Tiled
        </h1>

        <PillGroup tint="blue">
          {MODE_PILLS.map(([v, l]) => (
            <Pill key={v} tint="blue" active={url.mode === v} onClick={() => setUrl({ mode: v as any })}>{l}</Pill>
          ))}
        </PillGroup>

        {url.mode === 'stream' && (
          <PillGroup tint="amber">
            {/* mosaics: no cache=all (no per-dataset meaning), and hierarchy means "on refine"; nor for a format with no offline converter */}
            {CACHE_PILLS.filter(([v]) => (url.format !== 'aggregate' && !STREAM_ONLY_FORMATS.has(url.format)) || v !== 'all').map(([v, l]) => (
              <Pill key={v} tint="amber" active={url.cache === v} onClick={() => setUrl({ cache: v as any })}
                title={(url.format === 'aggregate' ? CACHE_TIPS_MOSAIC : CACHE_TIPS)[v]}>{l}</Pill>
            ))}
            {url.cache === 'none' && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground" title={PREFETCH_TIP}>
                prefetch
                <Input type="number" min={-1} step={1} value={url.prefetch} onChange={(e) => setUrl({ prefetch: parseInt(e.target.value, 10) || 0 })} className="h-7 w-14" />
              </span>
            )}
            {url.format === '3dtiles' ? (
              // Tileset-level op, not per-tile compression: rewrites the WHOLE tileset (implicit→explicit
              // subtree expansion, or bumping a legacy 1.0/b3dm tileset to 1.1 with on-the-fly glb
              // conversion) via /3dtiles-tools — same backend the "Tools" mode pills use, now applied to
              // any DIRECT 3D Tiles preset instead of just the two hardcoded Tools datasets.
              <Select value={url.tilesetOp || 'none'} onValueChange={(v) => setUrl({ tilesetOp: v === 'none' ? '' : v })}>
                <SelectTrigger size="sm" className="h-7 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">tileset: none</SelectItem>
                  <SelectItem value="implicit-to-explicit">⬡→⬢ implicit→explicit</SelectItem>
                  <SelectItem value="upgrade">⬆ legacy b3dm upgrade</SelectItem>
                </SelectContent>
              </Select>
            ) : isBuildings ? null : (
              <Select value={url.transform || 'none'} onValueChange={(v) => setUrl({ transform: v === 'none' ? '' : v })}>
                <SelectTrigger size="sm" className="h-7 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">transform: none</SelectItem>
                  <SelectItem value="meshopt">meshopt ↓</SelectItem>
                  <SelectItem value="draco">draco ↓ (mesh)</SelectItem>
                  <SelectItem value="decompress">decompress ↑</SelectItem>
                </SelectContent>
              </Select>
            )}
            {(url.format === 'copc' || url.format === 'potree' || url.format === 'ept' || url.format === 'aggregate') && (
              <Select value={url.curved} onValueChange={(v) => setUrl({ curved: v as any })}>
                <SelectTrigger size="sm" className="h-7 text-xs"
                  title="COPC, Potree and EPT placement. Tangent plane: a point's source XY/Z minus the origin, exact at the origin, d²/2R above the ground away from it (30 km for Corsica in a France-wide file). Curved: each tile's points placed on the ellipsoid (proj4 → ECEF, sampled on a ≤505 m grid and interpolated, 1 cm). auto = curved past a 20 km extent. Applies to every COPC and Potree child of a mosaic too.">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">curved: auto (&gt; 20 km)</SelectItem>
                  <SelectItem value="on">curved: on</SelectItem>
                  <SelectItem value="off">curved: off (tangent plane)</SelectItem>
                </SelectContent>
              </Select>
            )}
          </PillGroup>
        )}

        <PillGroup tint="emerald">
          {url.mode === 'tools' ? (
            TOOL_PILLS.map(([v, l]) => (
              <Pill key={v} tint="emerald" active={url.tool === v} onClick={() => setUrl({ tool: v as any, preset: '' })}>{l}</Pill>
            ))
          ) : (
            <>
              {visibleFormatPills.map((item, idx) => (
                <Fragment key={item.id}>
                  {idx > 0 && item.group !== visibleFormatPills[idx - 1].group && (
                    <span className="mx-1 h-5 w-px self-center bg-current opacity-20" aria-hidden="true" />
                  )}
                  <Pill tint="emerald" active={url.format === item.id} onClick={() => setUrl({ format: item.id, preset: '' })}>
                    {item.meta.icon ? `${item.meta.icon} ${item.meta.label}` : item.meta.label}
                  </Pill>
                </Fragment>
              ))}
              {url.mode === 'stream' && fmtOfSelected?.octree &&
                TILING_PILLS.map(([v, l]) => (
                  <Pill key={v} tint="emerald" active={url.tiling === v} onClick={() => setUrl({ tiling: v as any })}>{l}</Pill>
                ))}
              {url.mode === 'stream' && canSh(url.format) && !url.centroids && (
                <Pill tint="emerald" active={url.sh > 0} onClick={() => setUrl({ sh: url.sh > 0 ? 0 : 3 })} title="View-dependent colour: keep the splats' spherical harmonics, up to the degree the file holds (tiles get larger). Off: base colour only.">✦ harmonics</Pill>
              )}
              {url.mode === 'stream' && canDensityError(url.format) && (
                <Pill tint="emerald" active={densityErrorOn(url.format, url.ge)} onClick={() => setUrl({ ge: densityErrorOn(url.format, url.ge) ? 'box' : 'density' })} title={`${url.format === 'geosplats' ? 'On by default for GeoSplats. ' : 'Experimental. '}This format's tile errors come from the size of each box alone. On: from the density of what the tile draws (for I3S, from its own lodThreshold first), never above the box rule. Tiles refine later, so less is loaded; compare the two.`}>◇ density error</Pill>
              )}
              {url.mode === 'stream' && canCentroids(url.format) && (
                <Pill tint="emerald" active={url.centroids} onClick={() => setUrl({ centroids: !url.centroids })} title="Render splat centres as glTF POINTS instead of full gaussians">◦ centroids</Pill>
              )}
            </>
          )}
        </PillGroup>
      </div>

      <div className="flex flex-wrap items-center gap-2">
      <PillGroup tint="fuchsia">
        {presets.map((p, i) => (
          <Fragment key={p.id}>
            {url.format === 'aggregate' && i === uploadPresets.length && manifestButton}
            {i < uploadPresets.length ? (
              // an uploaded manifest: the pill, welded to a small × that drops it (also Shift-click)
              <span className="inline-flex" data-testid="upload-pill">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(e) => { if (e.shiftKey) forgetUploadedSet(p.id.slice(4)); else selectPreset(p); }}
                  className={cn('h-7 rounded-r-none px-2 text-xs', url.preset === p.id ? ACTIVE_TINT.fuchsia : HOVER_TINT.fuchsia)}
                  title={`${uploads[i].label} — a manifest you uploaded (kept in this browser)`}
                >
                  {p.label}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Remove ${uploads[i].label}`}
                  onClick={() => forgetUploadedSet(p.id.slice(4))}
                  className={cn('-ml-px h-7 w-5 rounded-l-none px-0 text-xs opacity-60 hover:opacity-100', HOVER_TINT.fuchsia)}
                  title="Remove this manifest from the row and this browser's storage (the server forgets it a week after last use)"
                  data-testid="forget-upload"
                >
                  ×
                </Button>
              </span>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!p.url}
                onClick={() => selectPreset(p)}
                className={cn('h-7 px-2 text-xs', url.preset === p.id ? ACTIVE_TINT.fuchsia : HOVER_TINT.fuchsia, (!p.url || noHarmonics(p)) && 'opacity-40')}
                title={!p.url ? `${url.format} has no ${url.mode} adapter`
                  : noHarmonics(p) ? 'This sample holds no spherical harmonics: with the harmonics pill on, it looks the same as with it off.'
                  : harmonicsOn && p.sh ? `Holds spherical harmonics of degree ${p.sh}` : undefined}
                data-sh={p.sh ?? 0}
              >
                {p.label}
              </Button>
            )}
          </Fragment>
        ))}
        {url.format === 'aggregate' && presets.length === uploadPresets.length && manifestButton}
      </PillGroup>

      {isBuildings && (
        // What /buildings makes of each tile: a change reloads the same tileset with the camera where it is.
        <PillGroup tint="emerald" data-testid="buildings-options">
          <Pill tint="emerald" active={url.roofs === 'flat'} onClick={() => setUrl({ roofs: url.roofs === 'flat' ? 'shaped' : 'flat' })}
            title="Off: the roof each building states (gabled, hipped, dome…), where its footprint can carry one. On: every roof flat, a little quicker and lighter.">▭ flat roofs</Pill>
          <Pill tint="emerald" active={url.colors === 'plain'} onClick={() => setUrl({ colors: url.colors === 'plain' ? 'source' : 'plain' })}
            title="Off: the wall and roof colours a building states. On: one wall colour and one roof colour for all.">◻ plain colours</Pill>
          <Select value={facade || 'default'} onValueChange={(v) => setUrl({ facade: v === 'default' ? '' : v })}>
            <SelectTrigger size="sm" className="h-7 text-xs" title="The colour of a wall that states none" data-testid="buildings-facade">
              <span className="size-3 rounded-sm border" style={{ background: `#${facade || 'ded8cd'}` }} aria-hidden="true" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FACADES.map(([v, l]) => <SelectItem key={v} value={v || 'default'}>walls: {l}</SelectItem>)}
              {facade && !FACADES.some(([v]) => v === facade) && <SelectItem value={facade}>walls: #{facade}</SelectItem>}
            </SelectContent>
          </Select>
          <Select value={url.ground} onValueChange={(v) => setUrl({ ground: v as typeof url.ground })}>
            <SelectTrigger size="sm" className="h-7 text-xs" data-testid="buildings-ground"
              title="What buildings stand on. Terrain: Mapterhorn, in ellipsoidal heights (as Cesium World Terrain expects) or in sea-level heights. Ellipsoid: no terrain is read, tiles come quicker; for a view without terrain.">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mapterhorn-ellipsoid">ground: terrain</SelectItem>
              <SelectItem value="none">ground: ellipsoid</SelectItem>
              <SelectItem value="mapterhorn">ground: terrain, sea level</SelectItem>
            </SelectContent>
          </Select>
          <Select value={url.parents} onValueChange={(v) => setUrl({ parents: v as typeof url.parents })}>
            <SelectTrigger size="sm" className="h-7 text-xs" data-testid="buildings-parents"
              title="What is drawn before the full detail (zoom 14) loads. All buildings: Overture's coarse tiles as they are. Large buildings: the coarse tiles without their smallest buildings (lighter). Nothing: full detail only, from about 5 km.">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="full">from afar: all buildings</SelectItem>
              <SelectItem value="thin">from afar: large buildings</SelectItem>
              <SelectItem value="none">from afar: nothing</SelectItem>
            </SelectContent>
          </Select>
          <Pill tint="emerald" active={url.transform === 'meshopt'} onClick={() => setUrl({ transform: url.transform === 'meshopt' ? '' : 'meshopt' })}
            title="Compression. Off: plain GLB, gzipped on the wire. On: Meshopt, quantized and compressed tiles, gzipped too: 40 % of the download and a quarter of the memory once loaded.">⇩ meshopt</Pill>
          <Pill tint="emerald" active={url.lean === '1'} onClick={() => setUrl({ lean: url.lean === '1' ? '0' : '1' })}
            title="Lean tiles: no normals, no feature ids, no attribute table, and faces share their corners. A third of the vertex bytes, for a client that shades faces itself and picks no building (Blender, Unreal). Here: 3DTRjs shades the faces itself, Cesium draws them unlit, and a click names no building.">◇ lean</Pill>
          <Select value={url.landmarks} onValueChange={(v) => setUrl({ landmarks: v as typeof url.landmarks })}>
            <SelectTrigger size="sm" className="h-7 text-xs" data-testid="buildings-landmarks"
              title="Landmark models from Open Landmarks in place of the extruded block of a famous building, once the full-detail tile is loaded. Reviewed: 24 models whose rights were checked, all in Paris (Sacré-Cœur, the Eiffel Tower…). With those in review: 88, in Paris, San Francisco and London, rights not checked yet.">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">landmarks: none</SelectItem>
              <SelectItem value="1">landmarks: reviewed [24]</SelectItem>
              <SelectItem value="all">landmarks: reviewed and in review [88]</SelectItem>
            </SelectContent>
          </Select>
        </PillGroup>
      )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Pill tint="blue" active={rawUrlMode} onClick={toggleRawUrlMode} title="ON: field holds the RAW dataset URL — wrapped with the current format+cache+params. OFF: a ready middleware/tileset URL, loaded as-is.">
          raw url
        </Pill>
        <Input
          ref={inputRef}
          value={urlField}
          onChange={(e) => store.getState().setUrlField(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleLoadClick(); }}
          placeholder={rawUrlMode ? 'raw dataset URL (e.g. https://host/cloud.copc.laz) — wrapped with current format + cache' : 'http://localhost:3001/…/tileset.json'}
          className="min-w-[240px] flex-1 font-mono text-xs"
        />
        <Button size="sm" onClick={handleLoadClick}>Load</Button>
        <CopyButton
          text={tilesetUrlToCopy}
          icon={<Copy className="size-3.5" />}
          label="tileset url"
          done="Copied tileset URL"
          title="Copy the 3D Tiles tileset.json URL being loaded (the middleware output, absolute) — paste it into CesiumJS, Cesium for Unreal/Unity or any 3D Tiles client"
          testId="copy-tileset-url"
        />
        {sourceUrl && (
          <CopyButton
            text={() => sourceUrl}
            icon={<Link className="size-3.5" />}
            label="source url"
            done="Copied source URL"
            title="Copy the raw dataset URL this tileset is streamed from (cloud.js, .copc.laz, model.json, …)"
            testId="copy-source-url"
          />
        )}
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          // The RESOLVED tileset URL, not the input field: in `raw url` mode the field holds the bare
          // dataset (…/cloud.js), which /stats cannot walk — only the wrapped middleware URL can be.
          // Falls back to the field so the button still works before anything has been loaded.
          onClick={() => {
            const target = useViewerStore.getState().lastLoadUrl || urlField.trim();
            if (!target) return;
            window.open(`/hierarchy?url=${encodeURIComponent(target)}`, '_blank', 'noopener');
          }}
          title="Open this tileset's depth/breadth hierarchy graph in a new tab"
        >
          ⌗ hierarchy
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          // Point clouds open in the lab with 3DTRjs master's point effects (shape, EDL, adaptive size):
          // a raw cloud.js / .copc.laz as itself, anything already 3D Tiles (a /stream or /aggregate URL)
          // in "any 3D Tiles url" mode. Other assets open the lab on its default sample.
          onClick={() => {
            const st = useViewerStore.getState();
            const field = urlField.trim();
            const raw = /(cloud\.js|metadata\.json|\.copc\.laz)(\?|#|$)/i.test(field) ? field : '';
            const q = raw ? `?url=${encodeURIComponent(raw)}`
              : st.currentType === 'pointcloud' && st.lastLoadUrl ? `?mode=tileset&url=${encodeURIComponent(st.lastLoadUrl)}` : '';
            window.open(`/potree-lab${q}`, '_blank', 'noopener');
          }}
          title="Open the Potree lab (3DTRjs master point-cloud effects: shape, eye-dome lighting, adaptive size) in a new tab"
        >
          ✺ potree lab
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 px-2 text-xs"
          // With an /aggregate mosaic (or a builder draft) loaded, its selection seeds the builder's library.
          onClick={() => {
            const last = useViewerStore.getState().lastLoadUrl;
            const q = isAggregateUrl(last) ? `?import=${encodeURIComponent(aggregateIndexUrl(last))}` : '';
            window.open(`/builder${q}`, '_blank', 'noopener');
          }}
          title="Open the Aggregate Builder: assemble your own mosaic of datasets by hand (tree, groups, metadata, export)"
          data-testid="open-builder"
        >
          🧱 builder
        </Button>
      </div>
      </div>
    </header>
  );
}
