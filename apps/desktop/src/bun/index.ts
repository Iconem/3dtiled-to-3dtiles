/**
 * 3D Tiled — desktop companion (Electrobun main process).
 *
 * WHAT THIS IS. The "run the middleware on-device" app: it starts `packages/tile-server` locally,
 * waits until it actually answers, and opens a launcher window that turns a dataset on your disk (or
 * a remote URL) into a paste-ready 3D Tiles URL — the thing you hand to Cesium for Unreal/Unity, QGIS
 * or CesiumJS. Nothing is uploaded; conversion is on-the-fly (`/stream`) or cached to the local disk
 * cache (`/convert`), exactly as the CLI's `3dtiled serve` does. This is that workflow with a window.
 *
 * WHY ELECTROBUN, NOT ELECTRON/TAURI. Tauri needs a Rust + MSVC toolchain this repo otherwise has no
 * use for; Electron would add a ~200 MB dependency to a monorepo whose CI installs it on every build.
 * Electrobun ships a small native host (Hutch/Cottontail) with official Windows 11 / macOS 14 /
 * Ubuntu 24.04 support and pulls its toolchain into `.hutch/` (gitignored), so the repo stays clean.
 *
 * PROCESS MODEL. Two Node children, both reusing scripts already in this repo rather than
 * reimplementing anything:
 *   1. packages/tile-server/server.js — the middleware itself.
 *   2. scripts/static-server.mjs over scripts/ — serves `cesium-harness.html`, so the 3D preview is
 *      a plain http:// page. That deliberately avoids routing the preview through a `views://` URL,
 *      whose query-string handling is not something this app should depend on.
 * If a 3dtiled server is already listening on a candidate port (e.g. you have `pnpm dev` running),
 * we ADOPT it instead of starting a second copy, and leave it running on quit.
 */
import Electrobun, { BrowserWindow, Updater, Utils, defineElectrobunRPC } from "electrobun/main";
import type { DesktopRPC, UpdateStatus } from "../shared/rpc-schema";
import { createCliRunner, defaultSpawn } from "./cli-runner";
import { createTerrainService } from "./terrain-service";
import { createAggregateSets } from "./aggregate-sets";
import { applyAppUserModelId } from "./app-user-model";
import { focusRunningInstance } from "./single-instance";
import { watchStage } from "./update-progress";
import { downloadPastBusy, singleFlight } from "./update-prepare";
import { createEtaEstimator } from "../shared/update-eta";

const TILE_PORTS = [3001, 3031, 3032, 3033];
const STATIC_PORTS = [3041, 3042, 3043];

const WINDOW_TITLE = "3D Tiled — local middleware";

// One instance: a second launch brings the running window forward and quits (single-instance.ts).
{
	const penv = (globalThis as any).process?.env ?? {};
	const lockDir = penv.LOCALAPPDATA ? `${penv.LOCALAPPDATA}/3D Tiled` : `${penv.HOME ?? "."}/.3dtiled`;
	// Never holds the launch up: a check that has not answered in 3 s (an FFI load that does not settle) lets it go on.
	const timeout = new Promise<boolean>((r) => setTimeout(() => r(false), 3000));
	if (await Promise.race([focusRunningInstance(WINDOW_TITLE, lockDir), timeout])) {
		console.log("[3dtiled-desktop] already running: brought its window forward");
		Utils.quit(0);
		(globalThis as any).process?.exit?.(0);
	}
}

// Before any window: what the taskbar pins is launcher.exe, not the runtime (see app-user-model.ts).
await applyAppUserModelId((cmd, cwd) => spawnDetached(cmd, cwd));

/**
 * Where the companion app sends you for the web viewer and the docs.
 *
 * Resolution is local-first: an explicit env var wins, then a locally-running `pnpm dev` instance,
 * then the public deployment. That ordering matters — a developer with the stack running should get
 * THEIR build, not production, while a plain user who installed only this app still gets working
 * links instead of a dead localhost URL.
 *
 * These are the project's own public deployments, and the only place in the desktop app where a
 * domain is written down; everything a third party self-hosts (the server, viewer and docs images)
 * builds its links from DOCS_URL/VIEWER_URL env vars instead. Override with the same env vars here.
 */
const LOCAL_VIEWER = 'http://127.0.0.1:3000';
const LOCAL_DOCS = 'http://127.0.0.1:3002/docs';
const PUBLIC_VIEWER = 'https://demo.3dtiled.iconem.com';
const PUBLIC_DOCS = 'https://docs.3dtiled.iconem.com';

// Cottontail exposes Bun-style spawn; node:child_process is the fallback so this keeps working if the
// main process is switched to the Bun runtime (electrobun.config.ts `build.mainProcess`).
async function spawnDetached(cmd: string[], cwd: string, extraEnv: Record<string, string> = {}): Promise<{ kill: () => void }> {
	const anyGlobal = globalThis as any;
	const env = { ...(anyGlobal.process?.env ?? {}), ...extraEnv };
	if (anyGlobal.Bun?.spawn) {
		const p = anyGlobal.Bun.spawn(cmd, { cwd, env, stdout: "inherit", stderr: "inherit", windowsHide: true });
		return { kill: () => { try { p.kill(); } catch { /* already gone */ } } };
	}
	const { spawn } = await import("node:child_process");
	const p = spawn(cmd[0], cmd.slice(1), { cwd, env, stdio: "inherit", windowsHide: true });
	return { kill: () => { try { p.kill(); } catch { /* already gone */ } } };
}

/**
 * Locate the server by walking up from cwd and from the executable, looking for the file we intend to run.
 *
 * Guessing a fixed depth does not work: `hutch electrobun dev` runs with cwd = apps/desktop, while
 * the built app runs from build/<target>/3DTiled-dev/bin — six levels down and a completely
 * different shape. Probing for the marker file handles both, and any future layout change, without
 * a second code path.
 *
 * A distributable carries its own copy and Node (scripts/prepare-bundle.mjs) under Resources/app, which
 * wins over a repo further up, so that what runs is what ships.
 */
async function locateServer(): Promise<{ root: string; node: string; bundled: boolean }> {
	const { existsSync } = await import("node:fs");
	const proc = (globalThis as any).process;
	const starts: string[] = [proc?.cwd?.() ?? ".", ...(proc?.execPath ? [proc.execPath] : [])];
	const up = (dir: string) => dir.replace(/[\\/][^\\/]+[\\/]*$/, "");
	const walk = (found: (dir: string) => string | null) => {
		for (const start of starts) {
			let dir = start;
			for (let i = 0; i < 10; i++) {
				const hit = found(dir);
				if (hit) return hit;
				const parent = up(dir);
				if (!parent || parent === dir) break;
				dir = parent;
			}
		}
		return null;
	};
	const bundled = walk((d) => (existsSync(`${d}/Resources/app/3dtiled/packages/tile-server/server.js`) ? `${d}/Resources/app/3dtiled` : null));
	if (bundled) {
		const exe = `${bundled}/runtime/node${proc?.platform === "win32" ? ".exe" : ""}`;
		return { root: bundled, node: existsSync(exe) ? exe : "node", bundled: true };
	}
	const repo = walk((d) => (existsSync(`${d}/packages/tile-server/server.js`) ? d : null));
	return { root: repo ?? proc?.cwd?.() ?? ".", node: "node", bundled: false };
}

/** Is a 3dtiled tile-server answering here? `/openapi.json` is the cheapest unambiguous probe. */
async function probeTileServer(port: number): Promise<boolean> {
	try {
		const r = await fetch(`http://127.0.0.1:${port}/openapi.json`, { signal: AbortSignal.timeout(1500) });
		if (!r.ok) return false;
		const j: any = await r.json();
		return typeof j?.info?.title === "string" && j.info.title.includes("3dtiled");
	} catch { return false; }
}

async function probeAny(port: number): Promise<boolean> {
	try { await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(800) }); return true; }
	catch { return false; }
}

async function waitFor(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
	const t0 = Date.now();
	while (Date.now() - t0 < timeoutMs) {
		if (await check()) return true;
		await new Promise((r) => setTimeout(r, 500));
	}
	return false;
}

const children: { kill: () => void }[] = [];

/**
 * Bring up a server on the first workable port. The tile-server imports a heavy ESM graph and takes
 * ~15 s to bind on a cold start, which is why the wait window is generous — a short timeout here
 * reads as "crashed" when it is merely still loading.
 */
async function ensureServer(opts: {
	ports: number[]; cmd: (port: number) => string[]; cwd: string;
	ready: (port: number) => Promise<boolean>; timeoutMs: number;
	env?: Record<string, string>;
}): Promise<number | null> {
	for (const port of opts.ports) {
		if (await opts.ready(port)) return port;                 // adopt an already-running instance
		if (await probeAny(port)) continue;                      // something else owns this port
		children.push(await spawnDetached(opts.cmd(port), opts.cwd, opts.env));
		if (await waitFor(() => opts.ready(port), opts.timeoutMs)) return port;
	}
	return null;
}

const { root, node, bundled } = await locateServer();

// A distributable's folder is replaced on every update: what the user adds or caches lives per user.
const userData = bundled && (globalThis as any).process?.env?.LOCALAPPDATA;
/** The servers this process starts follow it: they exit when it is gone, so a killed or crashed app leaves no orphan on the ports. */
const ownPid = (globalThis as any).process?.pid;
const follow: Record<string, string> = ownPid ? { TILED_PARENT_PID: String(ownPid) } : {};
const userDirs: Record<string, string> = userData
	? { AGGREGATE_CACHE_DIR: `${userData}/3D Tiled/aggregate-cache`, AGGREGATE_SETS_DIR: `${userData}/3D Tiled/aggregate-sets` }
	: {};
/**
 * The aggregate sets folder the tile-server reads (AGGREGATE_SETS_DIR above, or its default in a checkout), and the file
 * naming the shared folder chosen in Settings (AGGREGATE_SETS_EXTRA, read by the server at each request).
 * AGGREGATE_LIST_UNLISTED: this server answers this machine only, so its demo.json lists the unlisted sets too.
 */
const setsExtraFile = userData ? `${userData}/3D Tiled/aggregate-sets-shared.json` : `${root}/.local/aggregate-sets-shared.json`;
const aggregateSets = createAggregateSets(userDirs["AGGREGATE_SETS_DIR"] ?? `${root}/.local/aggregate-sets`, setsExtraFile);
const setsEnv: Record<string, string> = { AGGREGATE_SETS_EXTRA: setsExtraFile, AGGREGATE_LIST_UNLISTED: "1" };

/** The view's address: the ports and the resolved URLs travel in the query string, so the UI needs no RPC round trip to learn them. */
const viewUrl = (q: Record<string, string | number | null>) =>
	`views://mainview/index.html?${Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v ?? "")}`).join("&")}`;

/**
 * The servers come up AFTER the window is open. The tile-server used to be awaited first, so the app showed nothing for
 * 15–20 s on a cold start (and up to 2 minutes when a port probe hung), which reads as "not starting". The view opens at
 * once in its "starting the tile-server" state and is reloaded with the ports as soon as they are known.
 */
async function startServers() {
// The two servers and the two probes run side by side: the static server and the probes no longer wait for the tile
// server's module graph (seconds on a busy machine).
const tile = ensureServer({
	ports: TILE_PORTS,
	cmd: (p) => [node, "packages/tile-server/server.js", "--port", String(p)],
	cwd: root,
	ready: probeTileServer,
	timeoutMs: 45_000,
	// "Export to folder" writes to this machine's disk, so the server only enables it when asked; the
	// app is exactly the place that asks. (An ADOPTED dev server keeps whatever it was started with.)
	// TILED_WORKERS: tiles decoded and encoded on worker threads, not on the thread that answers the viewer.
	env: { TILED_ALLOW_EXPORT: "1", TILED_WORKERS: "auto", HOST: "127.0.0.1", ...userDirs, ...setsEnv, ...follow },
});

const statics = ensureServer({
	ports: STATIC_PORTS,
	cmd: (p) => [node, "scripts/static-server.mjs", String(p), "scripts"],
	cwd: root,
	ready: async (p) => {
		try {
			const r = await fetch(`http://127.0.0.1:${p}/cesium-harness.html`, { signal: AbortSignal.timeout(1500) });
			return r.ok;
		} catch { return false; }
	},
	timeoutMs: 15_000,
	env: { HOST: "127.0.0.1", ...follow },
});

/** Is something answering here at all? Used to prefer a local viewer/docs over the public one. */
async function reachable(url: string): Promise<boolean> {
	try {
		const r = await fetch(url, { signal: AbortSignal.timeout(1200) });
		return r.ok;
	} catch { return false; }
}

const [tilePort, staticPort, viewer, docs] = await Promise.all([tile, statics,
	env.VIEWER_URL ? true : reachable(LOCAL_VIEWER), env.DOCS_URL ? true : reachable(LOCAL_DOCS)]);
const viewerUrl = env.VIEWER_URL || (viewer ? LOCAL_VIEWER : PUBLIC_VIEWER);
const docsUrl = env.DOCS_URL || (docs ? LOCAL_DOCS : PUBLIC_DOCS);
return { tilePort, staticPort, viewerUrl, docsUrl };
}

const env = (globalThis as any).process?.env ?? {};
/**
 * Native file/folder picker, exposed to the launcher view over RPC.
 *
 * It has to live in the main process: a webview `<input type=file>` yields a sandboxed File object
 * with no real path, and the middleware needs an actual filesystem path to hand to an adapter. The
 * OS dialog is the only way to get one.
 */
const isWindows = (globalThis as any).process?.platform === "win32";

/**
 * The native dialogs, on Windows, are Windows' own through PowerShell rather than Electrobun's: `Utils.openFileDialog`
 * called from an RPC request handler never answers (its synchronous FFI call blocks the event loop the answer must
 * travel on: blackboardsh/electrobun#156, open), so neither picker worked. The modern dialogs under pwsh (.NET 5+), the
 * classic ones under Windows PowerShell. Cancel answers [], like the native dialog. `allowedFileTypes` is Electrobun's
 * comma list of extensions, or groups of them for the dialog's type list: `label=ext,ext;label=ext` (`fileTypeGroups`).
 */
function fileTypeGroups(allowedFileTypes: string): { label: string; exts: string[] }[] {
	const clean = (list: string) => list.split(",").map((e) => e.trim().replace(/^\*?\.?/, "")).filter((e) => /^[\w.]+$/.test(e));
	return allowedFileTypes.split(";").map((g) => {
		const eq = g.indexOf("=");
		return eq < 0 ? { label: "Datasets", exts: clean(g) } : { label: g.slice(0, eq).replace(/[^\w ,()-]/g, "").trim() || "Files", exts: clean(g.slice(eq + 1)) };
	}).filter((g) => g.exts.length);
}
async function pickWindows(directory: boolean, allowedFileTypes: string): Promise<string[]> {
	const { execFile } = await import("node:child_process");
	// one line per group in the dialog's type list; a long group shows its first extensions only (the filter has them all)
	const groups = fileTypeGroups(allowedFileTypes);
	const shown = (exts: string[]) => exts.slice(0, 8).map((e) => `*.${e}`).join(", ") + (exts.length > 8 ? ", …" : "");
	const filter = [...groups.map((g) => `${g.label} (${shown(g.exts)})|${g.exts.map((e) => `*.${e}`).join(";")}`), "All files (*.*)|*.*"].join("|");
	const script = directory
		? "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; "
			+ "$d.Description = 'Pick a dataset folder'; $d.ShowNewFolderButton = $true; "
			+ "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) }"
		: "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; "
			+ `$d.Title = 'Pick a dataset file'; $d.Filter = '${filter.replace(/'/g, "''")}'; $d.Multiselect = $false; $d.CheckFileExists = $true; `
			+ "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.FileName) }";
	const run = (exe: string) => new Promise<string | null>((resolve) => {
		execFile(exe, ["-NoProfile", "-NonInteractive", "-STA", "-Command", script], { windowsHide: true, timeout: 3_600_000 },
			(err, stdout) => resolve(err ? null : String(stdout).trim()));
	});
	const picked = (await run("pwsh.exe")) ?? (await run("powershell.exe"));
	return picked ? [picked] : [];
}

/** The window's size before a preview grew it; null while no preview is open. */
let beforePreview: { width: number; height: number } | null = null;

/** Window bounds, and the ceiling we will not grow past. */
const WIN = { x: 100, y: 40, width: 800, height: 940, maxWidth: 1600, maxHeight: 1200 };

/**
 * "Export → Run in: CLI subprocess": the same `packages/convert/cli.js` the card shows, as an isolated
 * child of THIS process (not of the tile-server), so a crash or memory blow-up in a large conversion
 * cannot take the middleware down. Only the two allow-listed scripts can be run — see cli-runner.ts.
 */
const cli = createCliRunner({ spawn: await defaultSpawn(), cwd: root, node });
children.push({ kill: () => cli.killAll() });

// The library outlives the app's folder, which every update replaces, and is shared by a portable copy.
const libraryDir = env.LOCALAPPDATA ? `${env.LOCALAPPDATA}/3D Tiled` : `${env.HOME ?? "."}/.3dtiled`;

/** The Terrain tab's tile service (Terrain Viewer's), started only when the tab asks: see terrain-service.ts. Its port setting sits beside the library. */
const terrain = createTerrainService({ root, node, stateDir: libraryDir });
children.push({ kill: () => terrain.kill() });

const libraryFile = `${libraryDir}/library.json`;

// The update looked for at start (checkForUpdate, below). Declared before the RPC: the view asks for it as soon as
// the window opens, while this module still awaits the servers further down.
let update: UpdateStatus = { state: "checking", version: null, hash: null };
/** The check at start and the one the footer asks for are one and the same while either runs. */
const checkForUpdateOnce = singleFlight(() => checkForUpdate());

const rpc = defineElectrobunRPC<DesktopRPC, "bun">("bun", {
	handlers: {
		requests: {
			pickDataset: ({ directory, allowedFileTypes }) =>
				isWindows ? pickWindows(directory, allowedFileTypes || "*") : Utils.openFileDialog({
					canChooseFiles: !directory,
					canChooseDirectory: directory,
					allowsMultipleSelection: false,
					allowedFileTypes: fileTypeGroups(allowedFileTypes || "").flatMap((g) => g.exts).join(",") || "*",
				}),

			/**
			 * Grow the window toward the content size.
			 *
			 * CSS px → frame px comes from the ratio the host can actually OBSERVE (the frame it asked
			 * for vs the viewport the view reports), not from devicePixelRatio, which reports 1 under
			 * Windows DPI virtualization — see the note on the RPC schema.
			 *
			 * Never below the default, so switching from the long Library tab back to the short Stream live
			 * tab does not collapse a window the user is using, and an under-estimate can never clip content. Capped so a 30-row catalogue cannot open a
			 * window taller than the screen.
			 */
			readClipboard: () => Utils.clipboardReadText() ?? "",
			openFolder: ({ path }) => Utils.openPath(path),
			openExternal: ({ url }) => /^https?:\/\//.test(url) && Utils.openExternal(url),
			resolveLink: async ({ url }) => {
				let u = url;
				try {
					for (let i = 0; i < 5 && /^https?:\/\//.test(u); i++) {
						const r = await fetch(u, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8000) });
						const to = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
						if (!to) return u;
						u = new URL(to, u).href;
					}
					return u;
				} catch { return ""; }
			},

			datasetTitle: async ({ src }) => {
				// Entry files whose JSON may carry a title; a folder means the usual entry file inside it.
				const ENTRY = /\.(json|js|lcc)$/i;
				// a Potree cloud.js names nothing; beside it, a Potree 2 conversion's metadata.json may, and PotreeConverter
				// 1.x's sources.json lists the files it was made from (one file: its name, without the extension)
				const path = src.split(/[?#]/)[0]!;
				const sibling = (f: string) => src.replace(/cloud\.js(?=$|[?#])/i, f);
				const tries = /cloud\.js$/i.test(path) ? [sibling("metadata.json"), sibling("sources.json"), src]
					: ENTRY.test(path) ? [src] :["tileset.json", "metadata.json", "meta.lcc", "cloud.js"].map((f) => src.replace(/[\\/]*$/, /^https?:/.test(src) ? "/" : "\\") + f);
				for (const at of tries.slice(0, 4)) {
					try {
						let text: string;
						if (/^https?:\/\//.test(at)) {
							const r = await fetch(at, { signal: AbortSignal.timeout(5000) });
							if (!r.ok || Number(r.headers.get("content-length") ?? 0) > 4e6) continue;
							text = await r.text();
						} else {
							const { readFile, stat } = await import("node:fs/promises");
							if ((await stat(at)).size > 4e6) continue;
							text = await readFile(at, "utf8");
						}
						const j = JSON.parse(text);
						const pick = (...vs: unknown[]) => vs.find((v) => typeof v === "string" && v.trim().length > 1 && v.trim().length <= 80 && !/^(tileset|untitled|cloud|root|scene|layer|default|name)$/i.test(v.trim()));
						const ex = j?.asset?.extras ?? {};
						const props = j?.properties ?? {};
						const meta = j?.metadata?.properties ?? j?.schema?.name ?? {};
						const sources: { name?: unknown }[] = Array.isArray(j?.sources) ? j.sources : [];
						const source = typeof sources[0]?.name === "string"
							? `${String(sources[0].name).split(/[\\/]/).pop()!.replace(/\.[a-z0-9]{2,5}$/i, "")}${sources.length > 1 ? ` +${sources.length - 1}` : ""}` : null;
						const t = pick(ex.name, ex.title, ex.label, j?.name, j?.title, j?.label, props.name, props.title, meta?.name, meta?.title,
							j?.layers?.[0]?.name, j?.layers?.[0]?.alias, source, ex.description, j?.description);
						if (t) return String(t).trim();
						// no title in this one: the next candidate may have one
					} catch { /* the next candidate */ }
				}
				return "";
			},

			runCli: ({ args, then }) => ({ id: cli.run(then ? [args, then] : [args]) }),
			cliStatus: ({ id }) => cli.status(id),
			cancelCli: ({ id }) => cli.cancel(id),
			terrainService: ({ action, port }) => terrain.request(action, port),
			aggregateSets: (p) => aggregateSets.request(p),
			setPlacement: ({ url }) => aggregateSets.placementFor(url),

			readLibrary: async () => {
				const { readFile } = await import("node:fs/promises");
				return readFile(libraryFile, "utf8").catch(() => null);
			},
			writeLibrary: async ({ json }) => {
				const { mkdir, rename, writeFile } = await import("node:fs/promises");
				await mkdir(libraryDir, { recursive: true });
				await writeFile(`${libraryFile}.tmp`, json);
				await rename(`${libraryFile}.tmp`, libraryFile);   // a crash mid-write leaves the previous file
				return true;
			},

			machineInfo: async () => ({ threads: (await import("node:os")).availableParallelism() }),
			appInfo: async () => {
				const local = await Updater.getLocalInfo().catch(() => null);
				let commit: string | null = null;
				try {
					// `root` is declared below a top-level await: asked before the servers are up, it is not there yet (TDZ)
					const { readFile } = await import("node:fs/promises");
					commit = (await readFile(`${root}/build.json`, "utf8").then(JSON.parse))?.commit ?? null;
				} catch { /* a dev run, or too early */ }
				return { version: local?.version ?? null, hash: local?.hash ?? null, commit };
			},
			updateStatus: () => update,
			checkUpdate: () => {
				// a download under way, or one waiting for Restart, is the answer already
				if (checkForUpdateOnce.running() || update.state === "checking" || update.state === "ready" || update.state === "applying") return update;
				update = { state: "checking", version: null, hash: null };
				void checkForUpdateOnce();
				return update;
			},
			applyUpdate: async () => {
				if (update.state !== "ready") return false;
				update = { ...update, state: "applying" };
				stopChildren();   // the bundled node.exe is locked for as long as it runs
				try {
					await Updater.applyUpdate();   // quits; the launcher starts the new build
				} catch (e) {
					update = { ...update, state: "error", message: String((e as Error)?.message ?? e) };
					return false;
				}
				return true;
			},

			// Asked by a preview only: room for 3D, then (restore) the size the window had before it.
			fitWindow: ({ cssWidth, cssHeight, viewportWidth, viewportHeight, restore }) => {
				if (restore) {
					const b = beforePreview ?? { width: WIN.width, height: WIN.height };
					beforePreview = null;
					mainWindow.setSize(b.width, b.height);
					return b;
				}
				try {
					const w = mainWindow as unknown as { getFrame?: () => { width: number; height: number }; getSize?: () => { width: number; height: number } };
					const f = w.getFrame?.() ?? w.getSize?.();
					if (f && f.width > 0 && f.height > 0) beforePreview ??= { width: f.width, height: f.height };
				} catch { /* the default size is given back instead */ }
				const sx = viewportWidth > 0 ? WIN.width / viewportWidth : 1;
				const sy = viewportHeight > 0 ? WIN.height / viewportHeight : 1;
				const width = Math.min(WIN.maxWidth, Math.max(WIN.width, Math.ceil(cssWidth * sx)));
				const height = Math.min(WIN.maxHeight, Math.max(WIN.height, Math.ceil(cssHeight * sy)));
				mainWindow.setSize(width, height);
				return { width, height };
			},
		},
	},
});

const mainWindow = new BrowserWindow({
	title: WINDOW_TITLE,
	url: viewUrl({ tilePort: "", staticPort: "", viewerUrl: env.VIEWER_URL || PUBLIC_VIEWER, docsUrl: env.DOCS_URL || PUBLIC_DOCS }),
	frame: { width: WIN.width, height: WIN.height, x: WIN.x, y: WIN.y },
	rpc,
});

/**
 * The title bar's icon on Windows. Electrobun puts the app's icon on the launcher and the shortcuts, but the window is
 * made by the runtime's process, which has none, so the title bar showed Windows' generic one. Set it on the window
 * itself: WM_SETICON with the bundled app.ico, small and large. Best effort: a failure leaves the generic icon.
 */
async function setWindowIcon(title: string) {
	if (!isWindows) return;
	try {
		const proc = (globalThis as any).process;
		const { existsSync } = await import("node:fs");
		let dir = String(proc?.execPath ?? "").replace(/[\\/][^\\/]+$/, ""), ico = "";
		for (let i = 0; i < 4 && dir; i++) { if (existsSync(`${dir}/Resources/app.ico`)) { ico = `${dir}/Resources/app.ico`; break; } dir = dir.replace(/[\\/][^\\/]+$/, ""); }
		if (!ico) return;
		const { dlopen, FFIType, ptr } = (await import("bun:ffi" as string)) as any;
		const u = dlopen("user32.dll", {
			FindWindowW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
			GetSystemMetrics: { args: [FFIType.i32], returns: FFIType.i32 },
			LoadImageW: { args: [FFIType.ptr, FFIType.ptr, FFIType.u32, FFIType.i32, FFIType.i32, FFIType.u32], returns: FFIType.ptr },
			SendMessageW: { args: [FFIType.ptr, FFIType.u32, FFIType.u64, FFIType.ptr], returns: FFIType.i64 },
		}).symbols as any;
		// UTF-16 strings for the W functions, kept in variables: a pointer alone does not keep its buffer alive
		const wideBuf = (s: string) => (globalThis as any).Buffer.from(`${s}\0`, "utf16le");
		const pathBuf = wideBuf(ico.replace(/\//g, "\\")), titleBuf = wideBuf(title);
		const path = ptr(pathBuf), wide = (_s: string) => ptr(titleBuf);
		for (let i = 0; i < 20; i++) {                       // the native window appears a moment after its object
			const hwnd = u.FindWindowW(null, wide(title));
			if (hwnd) {
				for (const [which, metric] of [[0, 49], [1, 11]] as const) {   // ICON_SMALL at SM_CXSMICON, ICON_BIG at SM_CXICON
					const size = u.GetSystemMetrics(metric);
					const icon = u.LoadImageW(null, path, 1 /* IMAGE_ICON */, size, size, 0x10 /* LR_LOADFROMFILE */);
					if (icon) u.SendMessageW(hwnd, 0x80 /* WM_SETICON */, which, icon);
				}
				return;
			}
			await new Promise((r) => setTimeout(r, 250));
		}
	} catch (e) { console.warn(`[3dtiled-desktop] window icon not set: ${e}`); }
}
void setWindowIcon(WINDOW_TITLE);

// The update check does not wait for the servers either (it used to start 4 s after them).
setTimeout(() => { void checkForUpdateOnce(); }, 4000);
const t0 = Date.now();
const { tilePort, staticPort, viewerUrl, docsUrl } = await startServers();
console.log(`[3dtiled-desktop] tile-server=${tilePort ?? "FAILED"} static=${staticPort ?? "FAILED"} after ${((Date.now() - t0) / 1000).toFixed(1)} s `
	+ `viewer=${viewerUrl} docs=${docsUrl} root=${root} node=${node}`);
mainWindow.webview.loadURL(viewUrl({ tilePort, staticPort, viewerUrl, docsUrl }));

const stopChildren = () => children.forEach((c) => c.kill());
for (const sig of ["SIGINT", "SIGTERM", "exit"]) {
	try { (globalThis as any).process?.on?.(sig, stopChildren); } catch { /* no process object */ }
}
// Closing the window quits without a process "exit" event, which left the servers running.
Electrobun.events.on("before-quit", stopChildren);
Electrobun.events.on("close", stopChildren);   // the window itself, should the quit not follow

/**
 * At start, look for a newer build and download it in the background, the view showing the progress in a toast;
 * once it is ready, the toast offers *Restart and install*. Never restarts by itself, as a conversion may be
 * running; an update downloaded and not applied is offered again at the next launch. Not in a portable copy (package-windows.mjs leaves portable.txt
 * beside bin/): the updater only knows the installed folder. Not in a build installed by hand either
 * (no-update.txt beside bin/).
 *
 * Electrobun calls any release whose hash differs from the installed one an update, so a build newer than the
 * release was offered the release and went back to it. So the release has to have been built after this build:
 * both carry a build stamp (build.json in the bundle, stable-win-x64-build.json in the release, from
 * prepare-bundle.mjs and package-windows.mjs). Where either stamp is missing, the versions (the build day) decide.
 */
// Function declarations, all of it: checkForUpdate runs before the module gets past `await startServers()` (TDZ).
function versionParts(v: unknown) { return String(v ?? "").split(".").map((n) => parseInt(n, 10) || 0); }
export function olderVersion(a: unknown, b: unknown) {   // is a older than b
	const x = versionParts(a), y = versionParts(b);
	for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d < 0; }
	return false;
}
async function checkForUpdate() {
	const { existsSync } = await import("node:fs");
	const app = (globalThis as any).process?.execPath?.replace(/[\\/]bin[\\/][^\\/]+$/, "");
	const none = () => { update = { state: "none", version: null, hash: null }; };
	if (!bundled || !app || existsSync(`${app}/portable.txt`) || existsSync(`${app}/no-update.txt`)) return none();
	try {
		const local = await Updater.getLocalInfo();
		if (!local.baseUrl || local.channel === "dev") return none();
		const info = await Updater.checkForUpdate();
		if (info.error) { update = { state: "error", version: null, hash: null, message: String(info.error) }; return; }
		if (!(info.updateAvailable || info.updateReady)) return none();
		const { readFile } = await import("node:fs/promises");
		const mine = await readFile(`${root}/build.json`, "utf8").then(JSON.parse).catch(() => null);
		const theirs = await fetch(`${local.baseUrl}/stable-win-x64-build.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as any;
		const stamped = mine?.builtAt && theirs?.builtAt && theirs.hash === info.hash;
		const stale = stamped ? Date.parse(theirs.builtAt) <= Date.parse(mine.builtAt) : olderVersion(info.version, local.version);
		if (stale) {
			console.log(`[3dtiled-desktop] release ${info.version} (${theirs?.builtAt ?? "no stamp"}) is not newer than this build ${local.version} (${mine?.builtAt ?? "no stamp"}): not offered`);
			return none();
		}
		const version = info.version ?? "", hash = info.hash ?? null;
		if (!info.updateReady) {
			// `since`: when the step began, for the steps with nothing to measure. `eta`: seconds left, smoothed (update-eta.ts).
			const eta = createEtaEstimator();
			let step: NonNullable<UpdateStatus["step"]> = "preparing", stepAt = Date.now();
			const show = (s: Omit<UpdateStatus, "state" | "version" | "hash" | "since">) => {
				if (s.step !== step) { step = s.step ?? step; stepAt = Date.now(); }
				update = { state: "downloading", version, hash, since: stepAt, ...s };
			};
			show({ step: "preparing" });
			// Electrobun's native updater (2.0.8) sends no byte count, only that the download started and, much later,
			// that it ended: the progress is read from the folder its helper unpacks into (update-progress.ts), against
			// the tar size the release publishes. The archive's own size, from a HEAD, is what the toast counts in.
			let tarSize: number | null = null, archiveSize: number | null = null, events = false;
			const proc = (globalThis as any).process;
			const os = proc?.platform === "win32" ? "win" : proc?.platform === "darwin" ? "macos" : "linux";
			const feed = `${local.baseUrl.replace(/\/+$/, "")}/${local.channel}-${os}-${proc?.arch === "arm64" ? "arm64" : "x64"}`;
			void fetch(`${feed}-checksum.json`).then((r) => (r.ok ? r.json() : null)).then((c: any) => {
				if (c?.hash === info.hash && c.tarSize > 0) tarSize = Number(c.tarSize);
			}).catch(() => { /* a bar without a percentage */ });
			void fetch(`${feed}-update.json`).then((r) => (r.ok ? r.json() : null)).then(async (m: any) => {
				if (m?.hash !== info.hash || !m.artifact?.file) return;
				const head = await fetch(`${local.baseUrl.replace(/\/+$/, "")}/${encodeURIComponent(m.artifact.file)}`, { method: "HEAD" });
				const n = Number(head.headers.get("content-length"));
				if (head.ok && n > 0) archiveSize = n;
			}).catch(() => { /* megabytes of the unpacked tar instead */ });
			// the bundle is the folder above bin/ (the .app on macOS, two above MacOS/)
			const up = (p: string) => p.replace(/[\\/][^\\/]+$/, "");
			const exeDir = up(String(proc?.execPath ?? ""));
			const bundle = proc?.platform === "darwin" ? up(up(exeDir)) : up(exeDir);
			const watch = () => watchStage({
				bundle,
				total: () => tarSize,
				onChange: (p) => {
					if (events || update.state !== "downloading") return;
					if (p.step !== "downloading") { show({ step: p.step }); return; }
					// megabytes of the download where its size is known (a share of it, as the archive is unpacked while it
					// arrives), of the unpacked tar otherwise
					const shown = p.fraction != null && archiveSize ? archiveSize : tarSize;
					const done = p.fraction != null && shown ? p.fraction * shown : p.staged;
					const left = eta.push(done, shown);
					show({
						step: "downloading",
						...(p.fraction != null ? { progress: p.fraction * 100 } : {}),
						done,
						...(shown ? { bytes: shown } : {}),
						...(left != null ? { eta: left } : {}),
					});
				},
			});
			let stopWatch = watch();
			Updater.onStatusChange((e) => {
				// what Electrobun 2.0.2 sent, should a later version send it again: it is exact, the folder is left alone
				if (e.status === "download-progress" && typeof e.details?.progress === "number") {
					events = true;
					stopWatch();
					const left = typeof e.details.bytesDownloaded === "number" ? eta.push(e.details.bytesDownloaded, e.details.totalBytes) : null;
					show({ step: "downloading", progress: e.details.progress, done: e.details.bytesDownloaded, bytes: e.details.totalBytes, ...(left != null ? { eta: left } : {}) });
				} else if (e.status === "decompressing" || e.status === "applying-patch" || e.status === "patch-applied") {
					show({ step: "verifying" });
				}
			});
			try {
				const result = await downloadPastBusy({
					download: () => Updater.downloadUpdate(),
					info: () => Updater.updateInfo(),
					// The other process may be downloading this very update: its folder is then followed like our own.
					onBusy: () => { if (step === "preparing") show({ step: "waiting" }); },
					onStart: () => { stopWatch(); eta.reset(); stopWatch = watch(); },
				});
				if (!result.ready) { update = { state: "error", version, hash, message: result.message }; return; }
			} finally { stopWatch(); Updater.onStatusChange(null); }
		}
		update = { state: "ready", version, hash };
	} catch (e) {
		console.warn("[3dtiled-desktop] update check failed:", e);
		update = { state: "error", version: update.version, hash: update.hash, message: String((e as Error)?.message ?? e) };
	}
}

export { mainWindow };
