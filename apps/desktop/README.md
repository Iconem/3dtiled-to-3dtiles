# 3D Tiled — desktop companion

Runs `packages/tile-server` **on-device** and turns a dataset on your disk (or a public URL) into a
paste-ready OGC 3D Tiles endpoint. Nothing is uploaded — the conversion happens locally, streamed on
demand (`cache=none`) or cached to the local disk cache (`cache=full`). It is `3dtiled serve` with a
window, plus the placement params and a stock-CesiumJS preview.

## Installing it

Windows and Linux builds are on the
[`desktop-latest` release](https://github.com/jo-chemla/3dtiled-to-3dtiles/releases/tag/desktop-latest), Mac builds on the
[same release of the Iconem fork](https://github.com/Iconem/3dtiled-to-3dtiles/releases/tag/desktop-latest) only.
On Windows: one installer that updates itself, and a portable zip. See the
[desktop app guide](../docs/content/docs/guide/desktop-app.mdx), and
[Building the desktop app](../docs/content/docs/guide/desktop-app-development.mdx) to build one.

## Running it

```sh
cd apps/desktop
hutch install --frozen-lockfile --ignore-workspace   # the view's dependencies, from pnpm (own lockfile)
hutch run build          # Vite builds the view, then electrobun build --env=stable → build/<target>/
# then launch build/<target>/3DTiled/bin/launcher.exe   (or the platform equivalent)

hutch run dev            # Vite build + electrobun dev --watch
hutch run view           # the Vite build alone (dist/), e.g. before a bare `hutch electrobun build`
hutch run typecheck      # tsc --noEmit over src/ (view and main process)
```

On Windows, Hutch wants an explicit home if your user directory already contains unrelated files:

```powershell
$env:HUTCH_HOME = "$env:LOCALAPPDATA\hutch-home"
```

## Why Electrobun

Tauri needs a Rust + MSVC toolchain this repo has no other use for; Electron would add a ~200 MB
dependency to a monorepo whose CI runs `pnpm install` on every build. Electrobun ships a small native
host (Hutch + the Cottontail JSC runtime) with official Windows 11 / macOS 14 / Ubuntu 24.04 support
and pulls its toolchain into `.hutch/` (gitignored).

`apps/desktop` is deliberately **excluded from the pnpm workspace** (see `pnpm-workspace.yaml`): it has
its own `pnpm-lock.yaml`, installed with `--ignore-workspace`, so `pnpm install --frozen-lockfile` at
the root — which the Dockerfile and every CI job run — is completely unaffected by this app. Hutch's
own resolver cannot be used here: it refuses to run under a root `package.json` that declares
`workspaces`, so `hutch.config.ts` selects pnpm as the package manager.

## How it works

`src/bun/index.ts` (main process) brings up two Node children (the tile-server with `TILED_ALLOW_EXPORT=1`, which enables writing exports to disk), both reusing existing repo scripts
rather than reimplementing anything:

| child | purpose |
|---|---|
| `packages/tile-server/server.js` | the middleware itself |
| `scripts/static-server.mjs` over `scripts/` | serves `cesium-harness.html`, so the 3D preview is a plain `http://` page |

If a 3dtiled server is already listening on a candidate port (e.g. you have `pnpm dev` running) the
app **adopts** it instead of starting a second copy, and leaves it running on quit. The repo root is
found by walking up for `packages/tile-server/server.js`, because `electrobun dev` runs with
`apps/desktop` as cwd while the built app runs from `build/<target>/3DTiled-dev/bin` — a fixed depth
would only ever be right for one of them.

`src/mainview/` is the launcher UI, a React 19 app styled with Tailwind CSS v4 and shadcn/ui
components on Base UI (`components.json`; the components live in `components/ui/`). Three tabs:

| tab | what it is |
|---|---|
| **Build** (`BuildTab.tsx`, `ExportCard.tsx`) | dataset + format + materialization + optional globe placement → paste-ready URL, and **Export to a folder** (a static 3D Tiles copy, written by the server's `POST /export` or by a `packages/convert/cli.js` child of the main process — `src/bun/cli-runner.ts`, allow-listed scripts only) |
| **Library** (`LibraryTab.tsx`) | saved datasets (`library.ts`), with a cached `/stats` check per row |
| **Samples** (`SamplesTab.tsx`) | `catalog.ts` — a real public dataset per source format, one click into Build |

`App.tsx` is the shell (header, tabs, footer, the preview overlay, the state the tabs share);
`host.ts` holds the RPC to the main process and the query-string parameters; `urls.ts` the pure
helpers (tileset URL, viewer links, the CLI command equivalent to an export); `theme.ts` the
system/light/dark cycle.

Ports **and** the resolved viewer/docs URLs travel to it in the `views://` query string, since the
main process may adopt a server and probes for a local viewer/docs — none of which is knowable at
build time. Link resolution is local-first: `VIEWER_URL`/`DOCS_URL` env → a reachable localhost
instance → the public deployment.

The library is `localStorage`-backed, so it is per-install and **not** shared with the CLI or the web
viewer; Export/Import round-trip it as JSON, which is the seam to move it to a real file later.
`/stats` refresh is sequential by design — it fans out to arbitrary third-party hosts, and the
unbounded-concurrency version of that is what cost `/aggregate` half its children at scale.

Row icons are generated **format glyphs, not thumbnails**: a real preview would require loading each
tileset in a hidden Cesium view, which is far too expensive for a list.

## How the view is built

Electrobun's own view bundler takes no plugins, so React and Tailwind cannot go through it. As in
Electrobun's `react-tailwind-vite` template, **Vite builds the view** (`vite.config.ts`, root
`src/mainview`, output `dist/`) and `electrobun.config.ts` copies `dist/index.html` and `dist/assets`
into the app as `views/mainview`. There is no `build.views` entry any more: a bare
`hutch electrobun build` packages whatever `dist/` holds, which is why the Hutch scripts run Vite first.

`electrobun/view` is not an npm package. `hutch electrobun prepare` unpacks the pinned Electrobun API
into `.hutch/devkit/`, and the Vite config aliases the `electrobun/*` imports onto it with the
`electrobunViteAliases` helper the devkit ships, so the view bundles the same RPC transport the main
process speaks. `tsconfig.json` repeats the three entries it needs in `paths` next to the `@/` alias,
because `paths` replaces the devkit's rather than merging with it.

## Two things that will bite you if you edit this

- **Vite's output is an input of the Electrobun build.** Edit `src/mainview`, run `hutch run view`
  (or `hutch run build` / `hutch run dev`, which include it), and only then `electrobun build`;
  otherwise the app ships the previous `dist/`. `watchIgnore: ["dist/**"]` keeps `--watch` from
  looping on it.
- **Lay out left-aligned, not centred.** On a HiDPI Windows display the webview reports a CSS
  viewport wider than the native frame, so `margin: 0 auto` centres content against a width the user
  cannot see and clips the right-hand side.

## The size of the app, and updates

Every update reads, writes and checks all of the app, a patch as much as a full one, so the size sets how long an update
takes. The app of 2026-12-11 was 16,474 files, 904 MB: `node_modules` 710 MB, Node 87, Electrobun's runtime 64, the rest
43. `scripts/prune-bundle.mjs` removes what is never loaded, on every platform. On Windows:

| `bundle/repo` (the server, its packages and Node) | Files | Size |
|---|---|---|
| without the other platforms' binaries and the C++ sources | 13,278 | 554 MB |
| without what nothing loads either (2026-12-15) | 6,814 | 265 MB |

The second step, by package: CesiumJS for browsers 93 MB, `canvas` 37, the variants of `sql.js` and `@journeyapps/wa-sqlite` 34,
`@loaders.gl`'s workers and codecs with `texture-compressor` 31, `3dtiles-inspector` 29, `@sparkjsdev/spark` 21, `three` but its
Basis transcoder 20, unused builds of the splat tools and PlayCanvas 24. Each rule says why, and leaves a package
whole when its files move or when something else starts to depend on it or import it. **After adding a dependency or an
import, run the app from a pruned bundle**, not only from the repo.

What is left, and what it would take (sizes on Windows):

| What | Size | What it would take |
|---|---|---|
| Node | 87 MB | nothing to gain: everything runs on it |
| two copies of sharp, 0.32 (for 3d-tiles-tools) and 0.34 | 42 MB | one version for all packages: a pnpm override, and a check of 3d-tiles-tools |
| `webgpu` | 34 MB | fetch it on first use (below) |
| `cesium`, its two `require` builds | 16 MB | keep only the minified one (5 MB), taken when `NODE_ENV=production` |

### Fetching parts on first use (assessed, not done)

The way tilers are downloaded already: a pinned archive with its SHA-256, kept in the tools folder.

| Rank | Part | Saves | Needed by | Offline before the first use | Effort |
|---|---|---|---|---|---|
| 1 | `webgpu` | 34 MB | the splat-transform tiler, its command line only: the tile server does not load it | that tiler does not start, even on the CPU, as it imports `webgpu` first; the two Gaussian Splat Lite tools and 3DGS-PLY-3DTiles-Converter still work | small: one package, one file a platform, and a tiler that already has a "Not installed" state |
| 2 | `3d-tiles-tools`, with `cesium` and sharp 0.32 | about 43 MB | *upgrade-real*, and the 1.0 to 1.1 upgrade of b3dm tiles with a batch table or `RTC_CENTER` | those upgrades fail; streaming, export and packing work | medium: some hundred small packages, so an archive to build and publish for each platform, and `upgrade-real.js` to import it lazily |
| 3 | `playcanvas` and `@playcanvas/splat-transform` | 18 MB | every SOG, SPZ, LCC2 and splat extract source, as the server imports them at start | all splat streaming | not worth it |

`3dtiles-inspector` and `canvas` are gone for good rather than fetched: the app never opens the one, and the other is for
PlayCanvas' own tests. The docs and slides are not in the app: it opens them on the web.

**Recommendation**: do `webgpu`, and only then look at one sharp for all packages, which saves about half of what rank 2 does
without a download. Leave the rest in: below that, Node is a third of what is left, and an app that works offline is worth more.

## Not done yet

Packaging/signing/auto-update, a native file-picker (the dataset field is typed or pasted for now),
and bundling Node so the app works without a repo checkout — today it locates and runs the
tile-server from the surrounding repo.
