/**
 * /world: eleven openly licensed scans, from every inhabited continent, on one globe or one flat map.
 *
 * The demo viewer's 3DTRjs renderer with a handful of controls and nothing else: a narrow panel on the right of a wide
 * screen, a sheet at the bottom of a phone (the sites stay in reach, the controls unfold). The settings are the store's
 * and their URL keys the demo viewer's, so a link from here keeps its view; `site` names the scan that was picked.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Globe } from 'lucide-react';
import { parseAsString, useQueryState } from 'nuqs';
import ThreeDTRjsViewer from '@/components/Viewport/ThreeDTRjsViewer';
import { datasetFocus, fetchAggregateIndex, type DatasetMarker } from '@/lib/aggregate';
import { formatPose, parsePose, type CameraPose } from '@/lib/cameraPose';
import { CESIUM_ION_TOKEN } from '@/lib/ion';
import { MW } from '@/lib/formats';
import { GOOGLE_MAPS_API_KEY } from '@/lib/google';
import { useUrlSettings } from '@/lib/urlSettings';
import { cn } from '@/lib/utils';
import type { ViewerHandle } from '@/lib/viewer-handle';
import { useViewerStore } from '@/state/store';
import { useUrlState } from '@/state/urlState';
import { Choice, Segmented } from './ui';

export const HANDHELD = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
const MOSAIC = `${MW}/aggregate/tileset.json?set=world-sampler&nest=geodetic`;
/** The whole Earth, from far enough that the globe fits a phone held upright; the flat map is wider than the globe. */
const earthView = (flat: boolean): [number, number, number] => {
  const upright = innerHeight > innerWidth;
  return flat ? [10, 25, upright ? 3.4e7 : 2.3e7] : [25, 20, upright ? 2.4e7 : 1.15e7];
};

const KINDS = {
  mesh: { label: 'Mesh', color: '#38bdf8' },
  points: { label: 'Point cloud', color: '#fbbf24' },
  splats: { label: 'Gaussian splats', color: '#e879f9' },
} as const;
const FORMATS: Record<string, string> = { '3dtiles': '3D Tiles', i3s: 'I3S', potree: 'Potree', ept: 'EPT', sog: 'SOG' };

type Ground = 'google' | 'cesium' | 'mapterhorn-ellipsoid';
const GROUNDS = [
  { value: 'google' as Ground, label: 'Google 3D', has: !!GOOGLE_MAPS_API_KEY },
  { value: 'cesium' as Ground, label: 'Cesium', has: !!CESIUM_ION_TOKEN },
  { value: 'mapterhorn-ellipsoid' as Ground, label: 'Mapterhorn', has: true },
].filter((g) => g.has);
const CREDIT: Record<Ground, string> = {
  google: 'Google Photorealistic 3D Tiles',
  cesium: 'Cesium World Terrain · imagery Esri, Maxar, Earthstar Geographics',
  'mapterhorn-ellipsoid': 'Terrain Mapterhorn, Re:Earth · imagery Esri, Maxar, Earthstar Geographics',
};

/** The camera a pill's flight ends on, seen from the south: for a link to a site, which opens there without a flight. */
function poseOn(d: DatasetMarker): CameraPose {
  const [lon, lat, height, radius, nearest = 150] = datasetFocus(d);
  const range = Math.max(nearest, radius * 3), down = (35 * Math.PI) / 180;
  return { lon, lat: lat - (range * Math.cos(down)) / 111_320, height: height + range * Math.sin(down), heading: 0, pitch: -35, roll: 0 };
}

/** "Helsinki, photomesh 2024": the pill says Helsinki, the line below the rest. */
const shortName = (d: DatasetMarker) => d.name.split(/[,(]/)[0].trim();

export default function WorldApp() {
  useUrlSettings();
  const handle = useRef<ViewerHandle>(null);
  const [url, setUrl] = useUrlState();
  const [siteId, setSiteId] = useQueryState('site', parseAsString.withDefault('').withOptions({ history: 'replace' }));
  const [sites, setSites] = useState<DatasetMarker[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);          // a phone's sheet; a wide screen always shows the controls
  const { ortho, controlMode, terrainMode, debugMode } = useViewerStore();
  const { setOrtho, setControlMode, setTerrainMode, setDebugMode } = useViewerStore.getState();
  const flat = url.projection === '3857';
  const slug = (d: DatasetMarker) => shortName(d).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
  const site = useMemo(() => sites.find((d) => slug(d) === siteId), [sites, siteId]);
  const ground = (GROUNDS.some((g) => g.value === terrainMode) ? terrainMode : 'mapterhorn-ellipsoid') as Ground;

  // The first view: the link's camera, or its site, or the whole Earth.
  useEffect(() => {
    const h = handle.current, pose = parsePose(url.view);
    h?.load(MOSAIC, 'pointcloud', { skipAutoFrame: true });
    if (pose) h?.setCameraPose?.(pose);
    else if (!siteId) h?.flyToCity(...earthView(flat));
    const ac = new AbortController();
    fetchAggregateIndex(MOSAIC, ac.signal).then((index) => {
      const placed = index.datasets.map((d) => ({ ...d, color: KINDS[d.kind ?? 'mesh'].color }));
      setSites(placed);
      h?.setDatasetMarkers?.(placed);
      const named = index.datasets.find((d) => slug(d) === siteId);
      if (!pose && named) h?.setCameraPose?.(poseOn(named));
      else if (!pose && siteId) h?.flyToCity(...earthView(flat));
    }).catch((e) => { if (!ac.signal.aborted) setError(String(e.message || e)); });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The camera in the address bar, and a marker touched on the map as if its pill had been.
  const lastView = useRef(url.view);
  useEffect(() => {
    const t = setInterval(() => {
      const pose = handle.current?.getCameraPose?.();
      const text = pose ? formatPose(pose) : '';
      if (text && text !== lastView.current) { lastView.current = text; void setUrl({ view: text }); }
    }, 1000);
    const unsub = useViewerStore.subscribe((s, p) => {
      if (s.pickedDataset && s.pickedDataset !== p.pickedDataset) void setSiteId(slug(s.pickedDataset));
    });
    return () => { clearInterval(t); unsub(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = (d: DatasetMarker) => { void setSiteId(slug(d)); setOpen(false); handle.current?.flyToSphere?.(...datasetFocus(d)); };
  const goHome = () => { void setSiteId(''); setOpen(false); handle.current?.flyToCity(...earthView(flat)); };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden md:flex-row">
      <div className="relative min-h-0 flex-1 overflow-hidden"><ThreeDTRjsViewer ref={handle} visible /></div>

      <aside className="z-10 flex shrink-0 flex-col gap-3 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:w-72 md:gap-4 md:overflow-y-auto md:border-t-0 md:border-l md:p-4">
        <header className="hidden md:block">
          <h1 className="text-sm font-semibold">Open scans, one map</h1>
          <p className="mt-1 text-xs text-muted-foreground">Meshes, point clouds and Gaussian splats from every inhabited continent, streamed as 3D Tiles.</p>
        </header>

        <div className="flex items-center gap-2">
          {/* a phone: one row that scrolls sideways; a wide screen: wrapped */}
          <nav aria-label="Sites" className="-ml-3 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pl-3 [scrollbar-width:none] md:ml-0 md:flex-wrap md:overflow-visible md:pl-0">
            <SitePill active={!siteId} onClick={goHome}><Globe className="size-3.5" />Earth</SitePill>
            {sites.map((d) => (
              <SitePill key={d.id} active={site === d} onClick={() => goTo(d)} title={d.name}>
                <span className="size-2 rounded-full" style={{ background: d.color }} />{shortName(d)}
              </SitePill>
            ))}
          </nav>
          <button type="button" aria-expanded={open} aria-controls="controls" aria-label={open ? 'Hide the controls' : 'Show the controls'}
            className="flex size-10 shrink-0 items-center justify-center rounded-full border md:hidden" onClick={() => setOpen(!open)}>
            {open ? <ChevronDown className="size-5" /> : <ChevronUp className="size-5" />}
          </button>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">The scans could not be loaded: {error}</p>}

        {site ? (
          <div className="text-xs leading-relaxed">
            <p className="font-medium">{site.name}</p>
            <p className="text-muted-foreground">
              {KINDS[site.kind ?? 'mesh'].label} · {FORMATS[site.format] ?? site.format} · {site.attribution}
              {site.licence && !site.attribution?.includes(site.licence) ? `, ${site.licence}` : ''}
              {site.page && <a href={site.page} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-0.5 underline underline-offset-2">source<ExternalLink className="size-3" /></a>}
            </p>
          </div>
        ) : (
          <ul className={cn('flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground md:flex', open ? 'flex' : 'hidden')}>
            {Object.values(KINDS).map((k) => <li key={k.label} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: k.color }} />{k.label}</li>)}
          </ul>
        )}

        <div id="controls" className={cn('flex-col gap-2.5 md:flex md:border-t md:pt-4', open ? 'flex' : 'hidden')}>
          <Segmented label="Projection" value={flat ? '3857' : 'globe'} onChange={(v) => void setUrl({ projection: v })}
            options={[{ value: 'globe', label: 'Globe' }, { value: '3857', label: 'Flat map' }]} />
          <Segmented label="Camera" value={ortho ? 'ortho' : 'persp'} onChange={(v) => setOrtho(v === 'ortho')}
            options={[{ value: 'persp', label: 'Perspective' }, { value: 'ortho', label: 'Orthographic' }]} />
          {GROUNDS.length > 1 && <Segmented label="Ground" value={ground} options={GROUNDS} onChange={setTerrainMode} />}
          <Choice label="Controls" value={controlMode} onChange={setControlMode} options={[
            { value: 'auto', label: 'Auto' }, { value: 'globe', label: flat ? 'Map' : 'Globe' }, { value: 'orbit', label: 'Orbit' },
            { value: 'trackball', label: 'Trackball' }, ...(HANDHELD ? [] : [{ value: 'fly' as const, label: 'Fly (WASD)' }]),
          ]} />
          <Choice label="Bounds" value={debugMode} onChange={setDebugMode} options={[
            { value: 'off', label: 'Off' }, { value: 'cells', label: 'Cells and scans' }, { value: 'cells-only', label: 'Cells only' },
            { value: 'tiles', label: 'Every tile' },
          ]} />
        </div>

        <footer className={cn('mt-auto text-[11px] leading-snug text-muted-foreground md:block', open ? 'block' : 'hidden')}>
          {CREDIT[ground]}. <a className="underline underline-offset-2" href={`/?format=aggregate&preset=agg-world-sampler${flat ? '&projection=3857' : ''}`}>Open in the full viewer</a>
        </footer>
      </aside>
    </div>
  );
}

function SitePill({ active, className, ...props }: React.ComponentProps<'button'> & { active: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); }, [active]);
  return (
    <button ref={ref} type="button" aria-pressed={active} {...props}
      className={cn('flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs whitespace-nowrap outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-sm',
        active && 'border-foreground/60 bg-accent', className)} />
  );
}
