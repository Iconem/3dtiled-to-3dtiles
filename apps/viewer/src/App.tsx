import { useEffect, useMemo, useRef } from 'react';
import TopBar from '@/components/TopBar';
import Sidebar from '@/components/Sidebar';
import StatusPanel from '@/components/StatusPanel';
import ErrorModal from '@/components/ErrorModal';
import AggregateSearch from '@/components/AggregateSearch';
import CesiumViewer from '@/components/Viewport/CesiumViewer';
import ThreeDTRjsViewer from '@/components/Viewport/ThreeDTRjsViewer';
import { useUrlState } from '@/state/urlState';
import { useViewerStore } from '@/state/store';
import { loadMosaic } from '@/lib/aggregate';
import { pushStoreSettings, useUrlSettings } from '@/lib/urlSettings';
import type { ViewerHandle } from '@/lib/viewer-handle';
import { parsePose } from '@/lib/cameraPose';
import { pendingSwitchLoad } from '@/lib/rendererSwitch';

export default function App() {
  const [url] = useUrlState();
  useUrlSettings();
  const cesiumRef = useRef<ViewerHandle>(null);
  const threeRef = useRef<ViewerHandle>(null);

  // Both renderers stay mounted (hidden via CSS) rather than unmount/remount on toggle — each keeps
  // its own last-loaded tileset, matching viewer.html's #cesium-container/#three-container behavior.
  // Memoized on url.renderer alone: App re-renders on every nuqs URL change (e.g. switching presets
  // sets `preset` in the URL), and a fresh object here on every render — even though `.current` always
  // reads the same underlying ref — gave BasemapSection's `[basemap, activeHandleRef]` effect a new
  // dependency identity on every tileset switch, re-applying (and visibly reloading) the basemap layer
  // even though the basemap itself never changed.
  const activeHandleRef: React.RefObject<ViewerHandle | null> = useMemo(() => ({
    get current() {
      return url.renderer === 'cesium' ? cesiumRef.current : threeRef.current;
    },
  } as React.RefObject<ViewerHandle | null>), [url.renderer]);

  // Switching the RENDERER pill doesn't automatically carry the currently-loaded tileset over — each
  // renderer only loads what it's explicitly told to. Mirror viewer.html's toggle3DT(), which re-issues
  // the last load() to whichever renderer just became active.
  // Only on an actual SWITCH, not on mount: child effects run first, so TopBar's startup load
  // (`?load=…&fly=…`, or a preset with its own fly-to) has already happened, and reloading it here
  // without skipAutoFrame re-framed the whole tileset over that fly-to.
  // The camera goes along: the pose the other renderer was showing (or the page's `view=` when it has not drawn yet)
  // is set on the new one, and the reload skips its auto-frame, so a switch lands on the same viewport. Off a globe
  // (a local scene, no pose) the new renderer frames the tileset as before. The side panel's settings live in the
  // store; 3DTRjs reads them from there, CesiumJS gets them through its handle (pushStoreSettings).
  const shownRenderer = useRef(url.renderer);
  useEffect(() => {
    if (shownRenderer.current === url.renderer) return;
    const previous = shownRenderer.current === 'cesium' ? cesiumRef.current : threeRef.current;
    shownRenderer.current = url.renderer;
    const next = activeHandleRef.current;
    pushStoreSettings(next);
    // a dataset that opens in this renderer (TopBar: an Esri splat pill): load it here, framed or at its own view
    const handed = pendingSwitchLoad.current;
    pendingSwitchLoad.current = null;
    if (handed) {
      const keep = handed.flyTo ? null : handed.pose;
      void loadMosaic(next, handed.url, handed.type, { skipAutoFrame: !!handed.flyTo || !!keep });
      if (handed.flyTo) next?.flyToCity(handed.flyTo.lon, handed.flyTo.lat, handed.flyTo.height);
      else if (keep) next?.setCameraPose?.(keep);
      return;
    }
    const pose = previous?.getCameraPose?.() ?? parsePose(url.view);
    const { lastLoadUrl, currentType } = useViewerStore.getState();
    if (lastLoadUrl) void loadMosaic(next, lastLoadUrl, currentType, { skipAutoFrame: !!pose });
    if (pose) next?.setCameraPose?.(pose);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url.renderer]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <TopBar activeHandleRef={activeHandleRef} />
      <div className="relative flex flex-1 overflow-hidden">
        <div className="relative flex-1 overflow-hidden">
          <CesiumViewer ref={cesiumRef} visible={url.renderer === 'cesium'} />
          <ThreeDTRjsViewer ref={threeRef} visible={url.renderer === '3dtrjs'} />
          <StatusPanel />
          <AggregateSearch activeHandleRef={activeHandleRef} renderer={url.renderer} />
        </div>
        <Sidebar activeHandleRef={activeHandleRef} />
      </div>
      <ErrorModal />
    </div>
  );
}
