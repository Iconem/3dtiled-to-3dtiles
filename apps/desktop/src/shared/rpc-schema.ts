/**
 * The webview ⇄ main-process RPC contract, shared by both sides so a rename can't silently break one.
 *
 * Type-only: both sides import it with `import type`, so nothing from here is emitted into either
 * bundle — which matters because the main process and the webview have different module resolution.
 */
import type { RPCSchema } from 'electrobun/main';

/** An aggregate set in the app's sets folder (src/bun/aggregate-sets.ts): served as /aggregate/tileset.json?set=<name>. */
export interface AggregateSetInfo {
  name: string;
  label: string;
  /** Datasets, and how many of them carry baked bounds (placed without fetching their root). */
  count: number;
  bounded: number;
  /** Kept out of the server's demo.json. */
  unlisted: boolean;
  file: string;
  /** In the shared folder of Settings (a NAS), not the app's own: listed and baked, never removed from here. */
  shared: boolean;
}
/**
 * The placement a set manifest records for one dataset URL (scripts/iconem-share-links.mjs: the Iconem platform's
 * asset shift and its scene's offsets), nothing else of the entry. `cesiumOffset` only when typed on the platform.
 */
export interface SetPlacement {
  format: string;
  /** Column-major 4×4, in the dataset's own frame. */
  shift?: number[];
  googleOffset?: number;
  cesiumOffset?: number;
  epsg?: string;
}
export interface AggregateSetsResult {
  dir: string;
  /** The shared folder chosen in Settings, or null. */
  shared: string | null;
  sets: AggregateSetInfo[];
  /** The name an import was given. */
  imported?: string;
  error?: string;
}

/** The Terrain tab's service (src/bun/terrain-service.ts): Terrain Viewer's tile service, downloaded and run here. */
export interface TerrainServiceStatus {
  state: 'stopped' | 'starting' | 'running' | 'error';
  /** Its address while it runs: http://127.0.0.1:<port>. */
  url: string | null;
  port: number | null;
  /** The first port tried (3400, Terrain Viewer's desktop app's, unless set in the tab): it and the next three. */
  preferredPort: number;
  /** Started by this app (false: one already running was adopted, and is left running on Stop). */
  owned: boolean;
  pid: number | null;
  message?: string;
  /** The bundle is in the tools folder. */
  installed: boolean;
  /** Its release (`tile-service-<date>`). */
  version: string | null;
  /** A newer release than the installed one, looked up once per session; null when none or not known. */
  update: string | null;
  /** A bundle is published for this platform, and its size. */
  downloadable: boolean;
  bytes: number | null;
  hint: string | null;
  /** Its last output lines. */
  log: string[];
}

export interface UpdateStatus {
  state: 'checking' | 'none' | 'downloading' | 'ready' | 'applying' | 'error';
  version: string | null;
  hash: string | null;
  /**
   * While downloading: what the updater is at. Only `downloading` can be measured. `waiting`: another process holds the
   * updater's lock (update-prepare.ts), most often the last update still deleting the old build.
   */
  step?: 'waiting' | 'preparing' | 'downloading' | 'verifying';
  /** 0 to 100, when the total is known. */
  progress?: number;
  /** Bytes so far and in all, in the same unit (the download's where its size is known). */
  done?: number;
  bytes?: number;
  /** Seconds left on the download, from a smoothed speed; absent until a few measures exist. */
  eta?: number;
  /** When the current step began (ms since epoch), to show how long a step with nothing to measure has run. */
  since?: number;
  message?: string;
}

export interface DesktopRPC {
  bun: RPCSchema<{
    requests: {
      /**
       * Open the OS file/folder picker. Datasets are a FOLDER for tree formats (Potree's cloud.js
       * directory, a streamed-SOG LOD folder) and a FILE for single-file ones (.copc.laz, .rad,
       * .lcc), so the caller says which it wants rather than the dialog guessing.
       */
      pickDataset: {
        params: { directory: boolean; allowedFileTypes?: string };
        response: string[];
      };
      /**
       * Ask the host to grow the window so the layout needs less scrolling.
       *
       * Only the view can measure content; only the host can resize. The view also reports its
       * viewport, so the host can convert CSS px → frame px from the ratio it observes instead of
       * trusting `devicePixelRatio`.
       *
       */
      /** The clipboard's text ('' when it holds none), for the dataset field's Paste button. */
      readClipboard: {
        params: {};
        response: string;
      };
      /** Open a page in the default browser. */
      openExternal: {
        params: { url: string };
        response: boolean;
      };
      /**
       * The aggregate sets folder: list it, import a manifest into it (a path on this machine or a URL; `name` is the
       * set's name, from the file name when absent), or remove one.
       */
      aggregateSets: {
        params: { action: 'list' } | { action: 'import'; src: string; name?: string } | { action: 'remove'; name: string } | { action: 'shared'; folder: string | null };
        response: AggregateSetsResult;
      };
      /** The placement fields of the entry for this URL in the app's set manifests (its folder, then the shared one), or null. */
      setPlacement: {
        params: { url: string };
        response: SetPlacement | null;
      };
      /** Where a short link (dub.sh…) leads: its redirects followed, up to 5, the last address returned ('' on failure). */
      resolveLink: {
        params: { url: string };
        response: string;
      };
      /**
       * The dataset's own title, read from its entry file (a tileset.json's asset.extras or root properties, Potree's
       * metadata.json, an I3S layer, an LCC meta, a manifest's label): '' when it has none or can't be read in 5 s.
       */
      datasetTitle: {
        params: { src: string };
        response: string;
      };
      /** Open a folder in the OS file manager (after an export). */
      openFolder: {
        params: { path: string };
        response: boolean;
      };
      fitWindow: {
        params: { cssWidth: number; cssHeight: number; viewportWidth: number; viewportHeight: number; restore?: boolean };
        response: { width: number; height: number };
      };
      /**
       * Export → "Run in: CLI subprocess": run `node <args…>` from the repo root (no shell). args[0]
       * must be `packages/convert/cli.js`, `scripts/pack-3dtiles.mjs` or `packages/tilers/cli.js` (the one-stop
       * tiler: Build → Tile raw input) — the main process rejects anything else. `then` is an optional second step run only if the first exits 0 (convert →
       * pack). Rejects (throws) on a disallowed command.
       */
      runCli: {
        params: { args: string[]; then?: string[] };
        response: { id: string };
      };
      /** State of a runCli job; `tail` is the last ~200 output lines (`\r` progress redraws collapsed). */
      cliStatus: {
        params: { id: string };
        response: {
          state: 'running' | 'done' | 'failed' | 'cancelled';
          exitCode: number | null;
          tail: string[];
          startedAt: number;
          endedAt: number | null;
        } | null;
      };
      /** Kill a running runCli job (and, on Windows, its process tree). False if not running. */
      cancelCli: {
        params: { id: string };
        response: boolean;
      };
      /** The library file's content (mainview/library.ts), null before the first write. */
      readLibrary: {
        params: Record<string, never>;
        response: string | null;
      };
      writeLibrary: {
        params: { json: string };
        response: boolean;
      };
      /** This machine: how many threads it runs at once (`os.availableParallelism()`), the top of the tilers' Threads slider. */
      machineInfo: {
        params: Record<string, never>;
        response: { threads: number };
      };
      /**
       * This build. The version is only the build day, so the hash is what tells two builds apart; `commit` is the git
       * commit it was built from (build.json, stamped by prepare-bundle), null in a dev run.
       */
      appInfo: {
        params: Record<string, never>;
        response: { version: string | null; hash: string | null; commit?: string | null };
      };
      /** Look for an update again now (the footer's button): the new state, then followed with updateStatus. */
      checkUpdate: {
        params: Record<string, never>;
        response: UpdateStatus;
      };
      /**
       * The update checked for at start: `checking`, then `none` (or not updatable: portable, dev, installed by hand),
       * `downloading` (with its `step`, and `progress`, `done` and `bytes` when known), `ready` (downloaded, waits for Restart),
       * `applying` or `error`. `version` and `hash` are the update's.
       */
      updateStatus: {
        params: Record<string, never>;
        response: UpdateStatus;
      };
      /**
       * The Terrain tab's service: its status, or start / stop it, or look again for an install (`refresh`, after the
       * view ran `packages/tilers/cli.js install terrain-service`). `start` answers at once, state `starting`. `port`
       * sets the first port tried (1024 to 65535), with `start` or alone.
       */
      terrainService: {
        params: { action: 'status' | 'start' | 'stop' | 'refresh'; port?: number };
        response: TerrainServiceStatus;
      };
      /** Stop the servers and restart into the downloaded update. */
      applyUpdate: {
        params: Record<string, never>;
        response: boolean;
      };
    };
    messages: Record<string, never>;
  }>;
  webview: RPCSchema<{
    requests: Record<string, never>;
    messages: Record<string, never>;
  }>;
}
