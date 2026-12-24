/**
 * tools.js — the **manifest** of the third-party tilers the one-stop tiler can run: for each, what it takes, what it
 * writes (and so how the result is opened afterwards), how it gets on the machine, the options offered (each one a
 * flag of the tool itself, with the tool's default) and the command line.
 *
 * We write no tiler: this file only says how to find, fetch and call the official ones. A tool is delivered the way
 * its authors ship it:
 *   bundled   it is a dependency of this repo, run with our own Node (splat-transform)
 *   download  one release asset per platform, fetched from the authors' release page and checked against the
 *             SHA-256 pinned here, so a moved or replaced asset fails loudly. One entry per `<platform>-<arch>` of
 *             Node (win32-x64, linux-x64, linux-arm64, darwin-arm64, darwin-x64), where upstream publishes a build;
 *             a `.zip`, or a `.tar.gz`/`.tgz` (unpacked by this package: files, folders, symbolic links). `archive: 'file'` is an asset that is
 *             the program itself (an .exe, a .jar) rather than a zip. `only`: the files to keep from an archive that
 *             holds much more (lasindex out of all of LAStools).
 *   needs     a runtime the tool runs on (RUNTIMES below): a Java runtime for a .jar. Looked for on the machine,
 *             else downloaded the same way, next to the tool, never installed system-wide.
 *   uv        a Python tool: a pinned version installed by `uv` into a private environment of its own (its own
 *             Python too), inside the tools folder
 *   cargo     a Rust program its authors publish as source only: built once from a pinned, hash-checked source
 *             archive, the binary kept in the tools folder. With the machine's own `cargo` when it has one that can
 *             build it; else with a private Rust toolchain (RUST_BUILD below), fetched for the build and removed
 *             after it.
 *   detect    an existing install is looked for: an environment variable, PATH, a QGIS or OSGeo4W install (QGIS
 *             ships PDAL and untwine), pixi's global bin
 *
 * Windows first: the download entries and the QGIS layouts below are Windows'. Detection by PATH and by environment
 * variable works on every platform.
 *
 * `favorite` marks the tools offered first for each kind: for points untwine (COPC) and PotreeConverter, for
 * meshes mago 3D Tiler, Obj2Tiles and rusty-tiles (glTF), then fanvanzh's 3dtile (OSGB only), unstarred (the order
 * here is the order offered), for splats splat-transform (PlayCanvas's own) and Gaussian Splat Lite
 * build-sog (William Liu's, merged levels).
 *
 * `kind` is what the tool tiles (pointcloud, mesh, splat, vector; buildings: models reconstructed from a point cloud);
 * `beta` a tool the desktop app offers only once its beta switch is on (Settings); `inputs` the extensions it takes; `dir` whether the input
 * may be a folder of such files (true) or must be one ('only'); `ply` which kind of PLY it reads (points, splats),
 * since the extension alone does not say; `dirInputs` the extensions that make a folder an input, when they are
 * fewer than `inputs` (a folder is not a point cloud because it holds a .txt). `db: true` is a tool whose input is
 * a PostgreSQL database, given as `postgresql://user@host:5432/database` instead of a path.
 *
 * `steps(ctx)` returns the steps to run in order: `{ cmd }`, an argv array (never a shell string) and, when the
 * tool reads a secret from its environment, `env` (it is never printed or stored), or a file step
 * done by this package, `{ copy: [from, to] }` or `{ move: [from, to] }`, for a tool that writes next to its input.
 * `cwd` on a command step: the folder it runs in (a tool that writes a log where it runs: the scratch folder).
 * `optional: true` on a command step: a failure is logged and the run goes on (an index that only speeds it up).
 * `provide.helpers`: other programs a step may call, runtimes (RUNTIMES, e.g. lasindex) or tools (e.g. pdal); each is
 * `ctx.helpers[id]`, `{ exe, env? }` or null when not on the machine, and a step pushes to `ctx.notes` what it left out.
 * An option of `type: 'file'` is a second input file (a path, checked to exist, `accept` its extensions). ctx:
 *   exe      the tool's executable, as detected: an argv prefix (one path, or [node, script], or [java, -jar, jar])
 *   input    absolute path of the input file or folder
 *   isDir    whether the input is a folder
 *   db       for a `db` tool: { host, port, user, password, database }, from the connection address
 *   ext      the input's extension, lower case (a folder: the first extension of the tool found in it)
 *   outDir   absolute path of the output folder (created, empty or new)
 *   tmpDir   a scratch folder inside outDir, removed after the run
 *   name     the input's base name without extension
 *   opt      the options, validated against `options` and filled with their defaults
 *
 * `output.format` says how the result is opened: `copc`, `potree`, `sog`, `rad`, `nexus` and `package` (a .3tz
 * archive) go to the stream flow; `3dtiles` is a finished tileset folder, opened as is. `output.path(ctx)` is the file or folder to hand over, and `output.proof(ctx)`
 * (default: the path) the file whose presence says the run produced something.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const pct = (v) => `${v}%`;

/**
 * mago 3DTiler reads a mesh whole, as Java objects: some 200 bytes for a vertex that takes 8 or so in a binary file,
 * so about 30 times the file (an estimate from its source, textures left aside). Says so when that comes near the
 * memory the tool is given, 70 % of the machine's: out of memory, it can end without a word on the cause.
 */
export function meshMemory(file, ext, memory = os.totalmem()) {
  if (['las', 'laz'].includes(ext)) return null;
  let bytes = 0; try { bytes = fs.statSync(file).size; } catch { return null; }
  const need = bytes * 30, heap = memory * 0.7, gb = (n) => `${(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} GB`;
  return need < heap * 0.75 ? null : `This mesh is ${gb(bytes)} in one file: mago 3DTiler reads it whole and may need about ${gb(need)} of memory, of the ${gb(heap)} it is given here. If it fails, split the mesh into pieces and give it the folder`;
}

// splat-transform merges levels of detail from PLY files only. This repo patches it (patches/@playcanvas__splat-transform@…)
// to read any single-scene file there; an install without the patch (the package fetched from npm alone) is the stock tool.
const mergesAnyFormat = new Map();
function splatTransformMergesAnyFormat(script) {
  if (!mergesAnyFormat.has(script)) {
    let patched = false;
    try { patched = fs.readFileSync(path.join(path.dirname(script), '..', 'dist', 'cli.mjs'), 'utf8').includes('3dtiled patch'); } catch { /* not found: treat as stock */ }
    mergesAnyFormat.set(script, patched);
  }
  return mergesAnyFormat.get(script);
}
const epsg = (v) => String(v).trim().replace(/^epsg:/i, '');
const tileset = { format: '3dtiles', path: (ctx) => path.join(ctx.outDir, 'tileset.json'), label: '3D Tiles (tileset.json)' };

// Where a model without a georeference goes on the globe: the same three options on every tool that takes them.
const placement = (flags) => [
  { key: 'lon', label: 'Longitude', type: 'number', min: -180, max: 180, default: '', placeholder: '2.2945', help: `${flags.lon}: where to put a model that has no georeference. Give latitude too.` },
  { key: 'lat', label: 'Latitude', type: 'number', min: -90, max: 90, default: '', placeholder: '48.8584', help: `${flags.lat}: with the longitude.` },
  { key: 'alt', label: 'Altitude (m)', type: 'number', min: -1000, max: 10000, default: '', placeholder: '0', help: `${flags.alt}: height of the model's origin above the ellipsoid.` },
];

/**
 * "Classify first" for Roofer, as a PDAL pipeline: every point but noise (7, 18) back to unclassified, the ground by
 * SMRF (class 2), the height of each point above it, then as building (6) the points 2 m or more above the ground that
 * lie on a locally flat surface (planarity 0.6 or more over 10 neighbours, filters.covariancefeatures on every core).
 * Roofer only reads the points inside each footprint, so trees outside them do not matter; foliage over a roof is the
 * main error left. Written as LAZ, header kept. Measured on IGN LiDAR HD in Paris against IGN's own classes: 76 % of
 * the points it calls building are, and it finds about half of them, which is enough for Roofer's planes (about
 * 7 minutes per km² of 16 million points on a laptop).
 */
export function classifyPipeline() {
  return [
    { type: 'readers.las' },
    { type: 'filters.assign', value: ['Classification = 1 WHERE Classification != 7 && Classification != 18'] },
    { type: 'filters.smrf', where: 'Classification != 7 && Classification != 18' },
    { type: 'filters.hag_nn' },
    { type: 'filters.covariancefeatures', knn: 10, threads: Math.max(1, Math.min(16, os.availableParallelism?.() ?? os.cpus().length)), feature_set: 'Planarity', where: 'HeightAboveGround >= 2 && Classification == 1' },
    { type: 'filters.assign', value: ['Classification = 6 WHERE HeightAboveGround >= 2 && Planarity >= 0.6 && Classification == 1'] },
    { type: 'writers.las', compression: 'laszip', forward: 'all' },
  ];
}

/** What some tools run on. Found on the machine (env, PATH), else downloaded like a tool. */
export const RUNTIMES = {
  java: {
    id: 'java', name: 'Java runtime (Eclipse Temurin JRE)', licence: 'GPL-2.0 with Classpath Exception', homepage: 'https://adoptium.net/',
    env: 'TILED_JAVA', path: ['java'], javaHome: true,
    // A found `java` is used only when it is at least the major version the tool asks for (its `needs.min`).
    version: { args: ['-version'], major: /version "(\d+)/ },
    download: {
      version: '25.0.5+8',
      'win32-x64': {
        url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jre_x64_windows_hotspot_25.0.5_8.zip',
        sha256: 'da78d54a2fcdbba1e92d5e3f07dd30236f96297891c4a21a781c3f38f5c0beae', bytes: 58589419, exe: 'bin/java.exe',
      },
      'linux-x64': {
        url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jre_x64_linux_hotspot_25.0.5_8.tar.gz',
        sha256: '6fac98f0c8202efc3135a9e9e42aa61963ec42d1c5cbb40caf231e7b14a24ef6', bytes: 61736206, exe: 'bin/java',
      },
      'linux-arm64': {
        url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jre_aarch64_linux_hotspot_25.0.5_8.tar.gz',
        sha256: '963931723891302ebb2687178532c3d793d71e2577cd058061c7efb396140a86', bytes: 60517419, exe: 'bin/java',
      },
      'darwin-arm64': {
        url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jre_aarch64_mac_hotspot_25.0.5_8.tar.gz',
        sha256: '72ebd76b502c849e88dea39afae51baf5f82f2b5b1b6389c28ea707b20451bce', bytes: 56298727, exe: 'Contents/Home/bin/java',
      },
      'darwin-x64': {
        url: 'https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5%2B8/OpenJDK25U-jre_x64_mac_hotspot_25.0.5_8.tar.gz',
        sha256: '806902c796c670969b7b27df73b8f0fe0924a61bd65083aa53064115e49cab2d', bytes: 42207761, exe: 'Contents/Home/bin/java',
      },
    },
  },
  uv: {
    id: 'uv', name: 'uv (Astral)', licence: 'Apache-2.0 or MIT', homepage: 'https://docs.astral.sh/uv/',
    env: 'UV_BIN', path: ['uv'],
    download: {
      version: '0.13.8',
      'win32-x64': {
        url: 'https://github.com/astral-sh/uv/releases/download/0.13.8/uv-x86_64-pc-windows-msvc.zip',
        sha256: '529e78a9cec6cd7e3e014f7ecd8bda0c113969d4ed0f2efeedb85c30943325b8', bytes: 15529884, exe: 'uv.exe',
      },
      'linux-x64': {
        url: 'https://github.com/astral-sh/uv/releases/download/0.13.8/uv-x86_64-unknown-linux-gnu.tar.gz',
        sha256: '5acfd9177cfecf0bf87578f059728215ccc884388988f55f7a65041b57387d91', bytes: 16855069, exe: 'uv',
      },
      'linux-arm64': {
        url: 'https://github.com/astral-sh/uv/releases/download/0.13.8/uv-aarch64-unknown-linux-gnu.tar.gz',
        sha256: '74f2f5c6024d397481db228db8fc25eed420db192243f88438c118e7e013e585', bytes: 16065638, exe: 'uv',
      },
      'darwin-arm64': {
        url: 'https://github.com/astral-sh/uv/releases/download/0.13.8/uv-aarch64-apple-darwin.tar.gz',
        sha256: '6b71028a6b904f2ae3340ef52e595512de807d06c0a20eaef2f692581b246558', bytes: 14375545, exe: 'uv',
      },
      'darwin-x64': {
        url: 'https://github.com/astral-sh/uv/releases/download/0.13.8/uv-x86_64-apple-darwin.tar.gz',
        sha256: 'a04c2ffeac28b2003a2c13caf538ab425fcd7def3e4a41571f4a8fb370a66af3', bytes: 17208261, exe: 'uv',
      },
    },
  },
  // LASindex's quadtree (.lax next to a .las/.laz), which LASlib readers use for area queries: Roofer reads its point
  // cloud once per tile, and without it decodes the whole file each time. lasindex is in the open-source (LGPL-2.1)
  // part of LAStools; rapidlasso publishes it for Windows and Linux x64 only, inside the LAStools archive, of which
  // only the program is kept (`only`). Downloaded on Windows only: the Linux build links the system libgeotiff.so.5,
  // missing on most machines (failed on the ubuntu-24.04 runner, 2026-12-11); a lasindex on the PATH is still used.
  // A helper (`provide.helpers`): a run without it still works, only slower.
  lasindex: {
    id: 'lasindex', name: 'lasindex (LAStools, open-source part)', licence: 'LGPL-2.1', homepage: 'https://github.com/LAStools/LAStools', helper: true,
    env: 'LASINDEX_BIN', path: ['lasindex64', 'lasindex'],
    download: {
      version: '2.0.5',
      'win32-x64': {
        url: 'https://github.com/LAStools/LAStools/releases/download/v2.0.5/LAStools.zip',
        sha256: 'a8c628794cbe1f1a3702850b1a346350199a06755aaaee3afaeda232b6f8a3c7', bytes: 61129111, exe: 'bin/lasindex64.exe', only: ['bin/lasindex64.exe', 'COPYING.txt', 'LICENSE.txt'],
      },
    },
  },
};

/**
 * Services this app downloads and runs beside its own tile-server, rather than tools run once on an input. Fetched and
 * checked the same way as a runtime (a release asset per platform, its SHA-256 pinned), found the same way
 * (`detectRuntime`, `installRuntime`, the CLI's `detect` and `install`), never on PATH.
 *
 * terrain-service: Terrain Viewer's tile service (Iconem, MIT, github.com/Iconem/terrain-viewer, `tile-server/`): any
 * DEM (Terrarium or Terrain-RGB tiles, a COG, a VRT, LERC, a raw WMS) as quantized-mesh terrain (`layer.json`) and as
 * XYZ tiles of its analyses (hillshade, slope, sky-view factor, TPI, contours…), computed per tile. Its authors publish
 * it as one zip per platform holding Node and the service (`bin/node`, `server.mjs`, `node_modules` with that platform's
 * sharp), the bundle its QGIS plugin installs, in releases of their own (`tile-service-<date>`). The latest such release
 * is the one installed (`latest`): it is looked up when the service is installed, and the zip checked against the
 * SHA-256 GitHub computed when it was uploaded (the asset's `digest`). The release below, with its hashes pinned, is
 * what is installed when GitHub's API cannot be reached. The desktop app's Terrain tab starts it (`node server.mjs`,
 * in its folder).
 */
export const SERVICES = {
  'terrain-service': {
    id: 'terrain-service', name: 'Terrain Viewer tile service', licence: 'MIT', homepage: 'https://github.com/Iconem/terrain-viewer/tree/main/tile-server',
    download: {
      latest: { repo: 'Iconem/terrain-viewer', tagPrefix: 'tile-service-', asset: 'terrain-viewer-tile-service-{os}-{arch}.zip' },
      version: 'tile-service-2026-11-30',
      'win32-x64': {
        url: 'https://github.com/Iconem/terrain-viewer/releases/download/tile-service-2026-11-30/terrain-viewer-tile-service-windows-x64.zip',
        sha256: '9cb00414f79c3803a888c22cabcb9f311130f07783e2179dcab8570b10b438fa', bytes: 52320620, exe: 'bin/node.exe',
      },
      'linux-x64': {
        url: 'https://github.com/Iconem/terrain-viewer/releases/download/tile-service-2026-11-30/terrain-viewer-tile-service-linux-x64.zip',
        sha256: '630bd83f13d80600f96db7209738a54edf42db1370494c4c06e62789687f1950', bytes: 62910274, exe: 'bin/node',
      },
      'linux-arm64': {
        url: 'https://github.com/Iconem/terrain-viewer/releases/download/tile-service-2026-11-30/terrain-viewer-tile-service-linux-arm64.zip',
        sha256: 'd0a00fb4be75dc50bc995d297a59dcd18711655b6200e49366c77b29f7b5eb00', bytes: 62836068, exe: 'bin/node',
      },
      'darwin-arm64': {
        url: 'https://github.com/Iconem/terrain-viewer/releases/download/tile-service-2026-11-30/terrain-viewer-tile-service-macos-arm64.zip',
        sha256: '7b386c42e9a4b383aded8b8b1517404de18a8180c33bd19ccf6cb693a01d5f9c', bytes: 55934976, exe: 'bin/node',
      },
      'darwin-x64': {
        url: 'https://github.com/Iconem/terrain-viewer/releases/download/tile-service-2026-11-30/terrain-viewer-tile-service-macos-x64.zip',
        sha256: '00fe7505a9a0f1bf4bc7717b88ccc0c7a40047999a7ea293fb5fcb0c474d1ded', bytes: 57898281, exe: 'bin/node',
      },
    },
  },
};

/**
 * A Rust toolchain for a tool published as source only, when the machine has none that can build it: rustup's own
 * installer, pinned and hash-checked here, which then fetches a pinned toolchain and verifies it itself.
 * On Windows the `windows-gnullvm` host is used: it links with the `rust-lld` it ships, so neither Visual Studio's
 * build tools nor MinGW are needed. It lacks a few Windows import libraries (bcrypt, advapi32…): they are taken from
 * the `rust-mingw` component of the `windows-gnu` target (`libsFrom`). Installed into a folder of its own for the
 * build and removed after it: nothing is installed system-wide and PATH is not touched.
 */
export const RUST_BUILD = {
  name: 'Rust toolchain (rustup)', licence: 'Apache-2.0 or MIT', homepage: 'https://rustup.rs/', version: '1.100.0', installer: '1.28.2',
  'win32-x64': {
    url: 'https://static.rust-lang.org/rustup/archive/1.28.2/x86_64-pc-windows-msvc/rustup-init.exe',
    sha256: '88d8258dcf6ae4f7a80c7d1088e1f36fa7025a1cfd1343731b4ee6f385121fc0', bytes: 13551616, exe: 'rustup-init.exe', archive: 'file',
    host: 'x86_64-pc-windows-gnullvm', libsFrom: 'x86_64-pc-windows-gnu', toolchainBytes: 135264892,
  },
  // macOS and Linux: the host's own toolchain, which links with the machine's C compiler (`cc`: Xcode's command
  // line tools, or gcc). Without one the build fails at its link step and says so.
  'linux-x64': {
    url: 'https://static.rust-lang.org/rustup/archive/1.28.2/x86_64-unknown-linux-gnu/rustup-init',
    sha256: '20a06e644b0d9bd2fbdbfd52d42540bdde820ea7df86e92e533c073da0cdd43c', bytes: 20889000, exe: 'rustup-init', archive: 'file',
    host: 'x86_64-unknown-linux-gnu', toolchainBytes: 110e6,
  },
  'linux-arm64': {
    url: 'https://static.rust-lang.org/rustup/archive/1.28.2/aarch64-unknown-linux-gnu/rustup-init',
    sha256: 'e3853c5a252fca15252d07cb23a1bdd9377a8c6f3efa01531109281ae47f841c', bytes: 19321944, exe: 'rustup-init', archive: 'file',
    host: 'aarch64-unknown-linux-gnu', toolchainBytes: 110e6,
  },
  'darwin-arm64': {
    url: 'https://static.rust-lang.org/rustup/archive/1.28.2/aarch64-apple-darwin/rustup-init',
    sha256: '20ef5516c31b1ac2290084199ba77dbbcaa1406c45c1d978ca68558ef5964ef5', bytes: 11174016, exe: 'rustup-init', archive: 'file',
    host: 'aarch64-apple-darwin', toolchainBytes: 110e6,
  },
  'darwin-x64': {
    url: 'https://static.rust-lang.org/rustup/archive/1.28.2/x86_64-apple-darwin/rustup-init',
    sha256: '9c331076f62b4d0edeae63d9d1c9442d5fe39b37b05025ec8d41c5ed35486496', bytes: 12887404, exe: 'rustup-init', archive: 'file',
    host: 'x86_64-apple-darwin', toolchainBytes: 110e6,
  },
};

// gocesiumtiler 3 (`gotiler`) is one binary with two commands, so two tools here share one install.
const GOTILER = {
  env: 'GOTILER_BIN', path: ['gotiler'], dir: 'gotiler',
  download: {
    version: '3.2.0',
    'win32-x64': {
      url: 'https://github.com/mfbonfigli/gocesiumtiler/releases/download/v3.2.0/gotiler-windows-amd64-v3.2.0.zip',
      sha256: 'b8761025f85fe0de35eb1978a1c4f4cd1e49f72bacfcd76b060c5e24dd0f16f2', bytes: 18260085, exe: 'gotiler.exe',
    },
    'linux-x64': {
      url: 'https://github.com/mfbonfigli/gocesiumtiler/releases/download/v3.2.0/gotiler-linux-amd64-v3.2.0.tar.gz',
      sha256: '662fbe85811a3aa56580077c89ea597654e59f88ac07b149a65f346c4d97771f', bytes: 18735802, exe: 'gotiler',
    },
    'linux-arm64': {
      url: 'https://github.com/mfbonfigli/gocesiumtiler/releases/download/v3.2.0/gotiler-linux-arm64-v3.2.0.tar.gz',
      sha256: 'a83979c769d06b52754cdedbc53ae52319a54355e0f4f53dd09025e92f6eec9e', bytes: 17309781, exe: 'gotiler',
    },
    'darwin-arm64': {
      url: 'https://github.com/mfbonfigli/gocesiumtiler/releases/download/v3.2.0/gotiler-darwin-arm64-v3.2.0.tar.gz',
      sha256: '73bd476b34343ddc00d0a40f29d37b61b2a9d2326ea89ff9c83a1bc095af85ae', bytes: 16586146, exe: 'gotiler',
    },
  },
};

// rusty-tiles is one binary with a command per kind of input.
const RUSTY = {
  env: 'RUSTY_TILES_BIN', path: ['rusty-tiles'], dir: 'rusty-tiles',
  download: {
    version: '0.4.1',
    'win32-x64': {
      url: 'https://github.com/BenDyson-Arch/rusty-tiles/releases/download/v0.4.1/rusty-tiles-0.4.1-x86_64-pc-windows-msvc.zip',
      sha256: '3fe6c62f017188935d86e38b8011b40a6b76cdebc7d1843f0f25f42abba26233', bytes: 9695576, exe: 'rusty-tiles.exe',
    },
    'linux-x64': {
      url: 'https://github.com/BenDyson-Arch/rusty-tiles/releases/download/v0.4.1/rusty-tiles-0.4.1-x86_64-unknown-linux-gnu.tgz',
      sha256: 'e834b6e647fe6ca285cd863436257b1c3479ea741dbe42e402df0a6208f79213', bytes: 11073684, exe: 'rusty-tiles',
    },
    'linux-arm64': {
      url: 'https://github.com/BenDyson-Arch/rusty-tiles/releases/download/v0.4.1/rusty-tiles-0.4.1-aarch64-unknown-linux-gnu.tgz',
      sha256: '18585267f33ae016b4ff45f0f468983387ed1e0dc45a382286dad49172c7e7d8', bytes: 10709480, exe: 'rusty-tiles',
    },
    'darwin-arm64': {
      url: 'https://github.com/BenDyson-Arch/rusty-tiles/releases/download/v0.4.1/rusty-tiles-0.4.1-aarch64-apple-darwin.tgz',
      sha256: '274e2f283cc0e9758cd9c3a0400eed3a447d45d7609897963c33a85e5296828a', bytes: 10070766, exe: 'rusty-tiles',
    },
  },
};
// fanvanzh's 3dtile is one binary with a --format per kind of input.
const FANVANZH = {
  env: 'FANVANZH_3DTILE_BIN', path: ['3dtile'], dir: 'fanvanzh-3dtiles',
  download: {
    version: '0.4',
    'win32-x64': {
      url: 'https://github.com/fanvanzh/3dtiles/releases/download/v0.4/3dtile.zip',
      sha256: '3916d2eb1a152327dc0facaa44250c5b024799153a11b1be08a6ba416c06fadb', bytes: 12993133, exe: '3dtile.exe',
    },
  },
};
const archive = { format: 'package', path: (ctx) => path.join(ctx.outDir, `${ctx.name}.3tz`), label: '3D Tiles archive (.3tz)' };

// mago 3DTiler's --photogrammetry inputs: the mesh types its Assimp reader takes (FormatType, 1.18.1). Not CityGML, IFC,
// GIS vectors or points.
const MAGO_PHOTOGRAMMETRY_INPUTS = new Set(['obj', 'fbx', '3ds', 'gltf', 'glb', 'dae', 'ply', 'stl', '3mf', 'x3d', 'ase', 'lwo', 'lws', 'lxo', 'x']);

export const TOOLS = [
  // ── point clouds ───────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'pdal',
    name: 'PDAL (writers.copc)',
    kind: 'pointcloud',
    summary: 'A point cloud PDAL reads (LAS, LAZ, E57, a point PLY, PTS, PTX, PCD, BPF, CSV or text) to one COPC file, with PDAL\'s COPC writer: the reference path.',
    homepage: 'https://pdal.io/en/stable/stages/writers.copc.html',
    licence: 'BSD-3-Clause',
    inputs: ['las', 'laz', 'e57', 'ply', 'pts', 'ptx', 'pcd', 'bpf', 'csv', 'txt'],
    ply: 'points',
    output: { format: 'copc', path: (ctx) => path.join(ctx.outDir, `${ctx.name}.copc.laz`), label: 'COPC (.copc.laz)' },
    provide: { env: 'PDAL_BIN', path: ['pdal'], qgis: ['bin/pdal.exe'], pixi: 'pdal' },
    options: [
      { key: 'srs', label: 'Assign a CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt'], default: '', placeholder: 'EPSG:2154', help: '--writers.copc.a_srs: for a file that carries none. It is assigned, not reprojected.' },
      { key: 'forward', label: 'Keep the header of the input', type: 'bool', default: true, advanced: true, help: '--writers.copc.forward=all: scale, offset and other header fields are copied from the input.' },
      { key: 'threads', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: 10, advanced: true, help: '--writers.copc.threads (the writer\'s default is 10).' },
      { key: 'textHeader', label: 'Columns of a text file', type: 'text', default: '', advanced: true, placeholder: 'X Y Z Red Green Blue', help: '--readers.text.header: for a .csv or .txt without a header line, the names of its columns, separated as in the file. Empty: the first line names them.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, name, ext, opt } = ctx;
      const cmd = [...exe, 'translate', input, path.join(outDir, `${name}.copc.laz`), `--writers.copc.threads=${opt.threads}`];
      if (opt.forward && /\.la[sz]$/i.test(input)) cmd.push('--writers.copc.forward=all');
      if (opt.textHeader && (ext === 'csv' || ext === 'txt')) cmd.push(`--readers.text.header=${opt.textHeader}`);
      if (opt.srs) cmd.push(`--writers.copc.a_srs=${opt.srs}`);
      return [{ cmd, label: 'points → COPC' }];
    },
  },
  {
    id: 'untwine',
    name: 'untwine',
    kind: 'pointcloud',
    favorite: true,
    summary: 'LAS or LAZ files, or a folder of them, to one COPC file, with Hobu\'s untwine: built for very large inputs, the tool QGIS itself uses.',
    homepage: 'https://github.com/hobuinc/untwine',
    licence: 'GPL-3.0',
    inputs: ['las', 'laz'],
    dir: true,
    output: { format: 'copc', path: (ctx) => path.join(ctx.outDir, `${ctx.name}.copc.laz`), label: 'COPC (.copc.laz)' },
    provide: { env: 'UNTWINE_BIN', path: ['untwine'], qgis: ['apps/qgis/untwine.exe', 'bin/untwine.exe'], pixi: 'untwine' },
    options: [
      { key: 'srs', label: 'Assign a CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt'], default: '', placeholder: 'EPSG:2154', help: '--a_srs: for a file that carries none.' },
      // untwine's --cube defaults to true, and PDAL's argument parser turns a bare boolean flag into the opposite of its
      // default: `--cube` alone would make a fitted box. The value is always written out.
      { key: 'cube', label: 'Cubic octree', type: 'bool', default: true, advanced: true, help: '--cube: a cube, the tool\'s default. Off (--cube=false): a box fitted to the data.' },
      { key: 'stats', label: 'Statistics', type: 'bool', default: false, advanced: true, help: '--stats: per-dimension statistics, as Entwine writes them.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, name, opt } = ctx;
      const cmd = [...exe, '-i', input, '-o', path.join(outDir, `${name}.copc.laz`), '--temp_dir', tmpDir];
      if (opt.srs) cmd.push('--a_srs', opt.srs);
      if (!opt.cube) cmd.push('--cube=false');
      if (opt.stats) cmd.push('--stats');
      return [{ cmd, label: 'points → COPC' }];
    },
  },
  {
    id: 'pdal-wrench-vpc',
    name: 'pdal_wrench build_vpc',
    kind: 'pointcloud',
    summary: 'A folder of LAS, LAZ or COPC files to one virtual point cloud (.vpc): an index of the files (extent, CRS, point count of each), not a copy, so it takes seconds. A folder of COPC tiles then opens as one dataset; LAS and LAZ files are indexed too, but only COPC files stream.',
    homepage: 'https://github.com/PDAL/wrench#build_vpc',
    licence: 'MIT',
    inputs: ['las', 'laz'],
    dir: 'only',
    dirInputs: ['copc.laz', 'laz', 'las'],
    output: { format: 'vpc', path: (ctx) => path.join(ctx.outDir, `${ctx.name}.vpc`), label: 'virtual point cloud (.vpc)' },
    provide: { env: 'PDAL_WRENCH_BIN', path: ['pdal_wrench'], qgis: ['apps/qgis/pdal_wrench.exe', 'bin/pdal_wrench.exe'] },
    options: [
      { key: 'boundary', label: 'Boundary polygons', type: 'bool', default: false, help: '--boundary: the outline of each file\'s points instead of its box. Reads every point.' },
      { key: 'stats', label: 'Statistics', type: 'bool', default: false, advanced: true, help: '--stats: per-dimension statistics of each file. Reads every point.' },
      { key: 'overview', label: 'Overview point cloud', type: 'bool', default: false, advanced: true, help: '--overview: a thinned copy of all the files as one COPC next to the index, shown when zoomed out.' },
      { key: 'threads', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: '', advanced: true, help: '--threads: empty leaves the tool\'s default.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, name, opt } = ctx;
      // the files of the folder itself, by name: the tool takes a list, not a folder
      let files = []; try { files = fs.readdirSync(input).filter((f) => /\.la[sz]$/i.test(f)).sort().map((f) => path.join(input, f)); } catch { /* planned for a folder that is not there */ }
      const list = path.join(tmpDir, 'files.txt');
      const cmd = [...exe, 'build_vpc', `--output=${path.join(outDir, `${name}.vpc`)}`, `--input-file-list=${list}`];
      if (opt.boundary) cmd.push('--boundary');
      if (opt.stats) cmd.push('--stats');
      if (opt.overview) cmd.push('--overview');
      if (opt.threads) cmd.push(`--threads=${opt.threads}`);
      return [{ write: [list, files.join('\n') + '\n'], label: `list the ${files.length} files` }, { cmd, label: 'files → virtual point cloud' }];
    },
  },
  {
    id: 'potreeconverter',
    name: 'PotreeConverter 2',
    kind: 'pointcloud',
    favorite: true,
    summary: 'A LAS or LAZ point cloud, or a folder of them, to a Potree 2 octree (metadata.json, hierarchy.bin, octree.bin). Very fast, out of core.',
    homepage: 'https://github.com/potree/PotreeConverter',
    licence: 'BSD-2-Clause',
    inputs: ['las', 'laz'],
    dir: true,
    // the folder is what is streamed afterwards (the Potree reader is given the folder); metadata.json proves the run
    output: { format: 'potree', path: (ctx) => ctx.outDir, proof: (ctx) => path.join(ctx.outDir, 'metadata.json'), label: 'Potree 2 folder (metadata.json, octree.bin)' },
    provide: {
      env: 'POTREECONVERTER_BIN',
      path: ['PotreeConverter'],
      download: {
        version: '2.1.5',
        'win32-x64': {
          url: 'https://github.com/potree/PotreeConverter/releases/download/2.1.5/PotreeConverter_2.1.5_x64_windows.zip',
          sha256: 'a05bc3a936e41705649dc41b9ae4300ee5273ed23a3f1845e94690ca142e6248',
          bytes: 14407178,
          exe: 'PotreeConverter.exe',
        },
      },
    },
    options: [
      { key: 'method', label: 'Sampling', type: 'enum', values: ['poisson', 'poisson_average', 'random'], default: 'poisson', help: '--method: how the points of coarser levels are picked. poisson is the tool\'s default; random is the fastest.' },
      { key: 'encoding', label: 'Encoding', type: 'enum', values: ['UNCOMPRESSED', 'BROTLI'], default: 'UNCOMPRESSED', help: '--encoding: BROTLI makes octree.bin several times smaller and is slower to write. UNCOMPRESSED is what the tool does by default.' },
      // written between quotes into metadata.json as given, unescaped: a WKT (which holds quotes) would break the file
      { key: 'projection', label: 'Projection', type: 'crs', accepts: ['epsg', 'proj4'], emit: 'proj4', default: '', placeholder: '+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs', help: '--projection: the cloud\'s CRS as a proj4 string (an EPSG code is turned into one), written into metadata.json so that the result is georeferenced. The tool does not read it from the LAS header.' },
      { key: 'attributes', label: 'Attributes', type: 'text', default: '', advanced: true, placeholder: 'rgb, intensity, classification', choices: ['rgb', 'intensity', 'classification', 'return number', 'number of returns', 'scan angle rank', 'user data', 'point source id', 'gps-time'], sep: ',', help: '--attributes: the attributes to keep, separated by commas (some names hold a space: "return number"). Empty keeps them all.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      const cmd = [...exe, input, '-o', outDir, '--method', opt.method];
      if (opt.encoding !== 'UNCOMPRESSED') cmd.push('--encoding', opt.encoding);
      const attributes = (opt.attributes.includes(',') ? opt.attributes.split(',') : opt.attributes.split(/\s+/)).map((a) => a.trim()).filter(Boolean);
      if (attributes.length) cmd.push('--attributes', ...attributes);
      if (opt.projection) cmd.push('--projection', opt.projection);
      return [{ cmd, label: 'points → Potree 2' }];
    },
  },
  {
    id: 'potreeconverter1',
    name: 'PotreeConverter 1.7',
    kind: 'pointcloud',
    summary: 'The last 1.x PotreeConverter: LAS, LAZ, a point PLY or a text file (XYZ, TXT, PTS) to a Potree 1.x octree (cloud.js and one file per node). Slower than version 2; kept for viewers and pipelines that still read 1.x, and for the inputs version 2 does not read.',
    homepage: 'https://github.com/potree/PotreeConverter/releases/tag/1.7',
    licence: 'BSD-2-Clause',
    // PTX is in the tool's help, but the released Windows binary crashes on it (tried on two files PDAL reads): left out
    inputs: ['las', 'laz', 'ply', 'xyz', 'txt', 'pts'],
    dirInputs: ['las', 'laz', 'ply', 'xyz', 'pts'],
    ply: 'points',
    dir: true,
    output: { format: 'potree', path: (ctx) => ctx.outDir, proof: (ctx) => path.join(ctx.outDir, 'cloud.js'), label: 'Potree 1.x folder (cloud.js)' },
    provide: {
      env: 'POTREECONVERTER1_BIN',
      download: {
        version: '1.7',
        'win32-x64': {
          url: 'https://github.com/potree/PotreeConverter/releases/download/1.7/PotreeConverter_1.7_windows_x64.zip',
          sha256: '79e3dac3de7d91d63b339e43a6c19cf08609f206bb862a1d50d50de98baf5fff',
          bytes: 16682148,
          exe: 'PotreeConverter.exe',
        },
      },
    },
    options: [
      { key: 'format', label: 'Node files', type: 'enum', values: ['BINARY', 'LAZ', 'LAS'], default: 'BINARY', help: '--output-format: how each node is stored. BINARY is the tool\'s default; LAZ is much smaller.' },
      { key: 'attributes', label: 'Attributes', type: 'text', default: '', placeholder: 'RGB INTENSITY CLASSIFICATION', choices: ['RGB', 'INTENSITY', 'CLASSIFICATION', 'NORMAL'], sep: ' ', help: '--output-attributes: any of RGB, INTENSITY, CLASSIFICATION, NORMAL, separated by spaces. Empty: RGB, the tool\'s default.' },
      { key: 'projection', label: 'Projection', type: 'crs', accepts: ['epsg', 'proj4'], emit: 'proj4', default: '', placeholder: '+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs', help: '--projection: the cloud\'s CRS as a proj4 string (an EPSG code is turned into one), written into cloud.js so that the result is georeferenced.' },
      { key: 'scale', label: 'Coordinate scale', type: 'number', min: 0.0000001, max: 1, default: '', placeholder: '0.001', help: '--scale: precision of stored coordinates, for LAS and LAZ node files.' },
      { key: 'spacing', label: 'Root spacing', type: 'number', min: 0.000001, max: 100000, default: '', advanced: true, placeholder: 'auto', help: '--spacing: distance between points at the root level; it halves at each level. Empty: derived from the bounding box.' },
      { key: 'levels', label: 'Levels', type: 'int', min: 0, max: 30, default: '', advanced: true, placeholder: 'auto', help: '--levels: how many levels are generated. Empty: as many as the points need.' },
      { key: 'inputFormat', label: 'Columns of a text file', type: 'text', default: '', advanced: true, placeholder: 'xyzrgb', help: '--input-format: for .xyz, .txt and .pts, what each column is: x, y, z, r, g, b, i (intensity), s (skip). Empty: the tool guesses (x y z r g b).' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      const cmd = [...exe, input, '-o', outDir, '--output-format', opt.format];
      if (opt.inputFormat) cmd.push('--input-format', opt.inputFormat);
      const attributes = opt.attributes.split(/[\s,]+/).filter(Boolean);
      if (attributes.length) cmd.push('--output-attributes', ...attributes.map((a) => a.toUpperCase()));
      if (opt.projection) cmd.push('--projection', opt.projection);
      if (opt.spacing !== '') cmd.push('--spacing', String(opt.spacing));
      if (opt.levels !== '') cmd.push('--levels', String(opt.levels));
      if (opt.scale !== '') cmd.push('--scale', String(opt.scale));
      return [{ cmd, label: 'points → Potree 1.x' }];
    },
  },
  {
    id: 'gocesiumtiler',
    name: 'gocesiumtiler (gotiler)',
    kind: 'pointcloud',
    summary: 'A LAS, LAZ, E57 or point PLY file, or a folder of them, straight to 3D Tiles 1.1 (meshopt-compressed GLB) or 1.0 (pnts). One Go binary, fast, reprojects with its own PROJ data.',
    homepage: 'https://github.com/mfbonfigli/gocesiumtiler',
    licence: 'AGPL-3.0',
    inputs: ['las', 'laz', 'e57', 'ply'],
    ply: 'points',
    dir: true,
    output: tileset,
    provide: GOTILER,
    options: [
      { key: 'crs', label: 'Input CRS', type: 'crs', accepts: ['epsg', 'proj4', 'local'], default: '', placeholder: 'EPSG:32631, or "local"', help: '--crs: the CRS of the input, an EPSG code or a proj4 string. Empty: read from the file. "local" places a cloud without CRS with the longitude and latitude below.' },
      { key: 'version', label: '3D Tiles version', type: 'enum', values: ['1.1', '1.0'], default: '1.1', help: '--version: 1.1 writes GLB tiles, 1.0 writes .pnts.' },
      { key: 'pointsPerTile', label: 'Points per tile', type: 'int', min: 5000, max: 5000000, default: 50000, help: '--points-per-tile: the approximate size of a tile.' },
      { key: 'refine', label: 'Refinement', type: 'enum', values: ['add', 'replace'], default: 'add', help: '--refine-mode: add (children add points to their parent) or replace.' },
      ...placement({ lon: '--longitude', lat: '--latitude', alt: '--height' }).map((o) => ({ ...o, advanced: true, help: `${o.help} Only with CRS "local".` })),
      { key: 'compression', label: 'Compression', type: 'enum', values: ['meshopt', 'none'], default: 'meshopt', advanced: true, help: '--compression: meshopt (EXT_meshopt_compression, version 1.1 only) or none.' },
      { key: 'attributes', label: 'Attributes', type: 'text', default: '', advanced: true, placeholder: 'intensity,classification', choices: ['intensity', 'classification', 'none'], sep: ',', help: '--attributes: per-point attributes to keep, comma-separated; "none" for none. Empty: intensity and classification, the tool\'s default.' },
      { key: 'zOffset', label: 'Z offset (m)', type: 'number', min: -10000, max: 10000, default: 0, advanced: true, help: '--z-offset: added to every point\'s height.' },
      { key: 'eightBit', label: '8-bit colours', type: 'bool', default: false, advanced: true, help: '--8-bit: the input stores colours on 8 bits instead of 16.' },
      { key: 'join', label: 'Merge a folder into one tileset', type: 'bool', default: true, advanced: true, help: '--join: for a folder input, one tileset for all files (they must share a CRS). Off: one tileset per file, in sub-folders.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, isDir, opt } = ctx;
      const cmd = [...exe, 'pcloud', '--plain', '-o', outDir, '--version', opt.version, '--points-per-tile', String(opt.pointsPerTile), '--refine-mode', opt.refine];
      if (opt.crs) cmd.push('--crs', opt.crs);
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--longitude', String(opt.lon), '--latitude', String(opt.lat));
      if (opt.alt !== '') cmd.push('--height', String(opt.alt));
      if (opt.version === '1.1') cmd.push('--compression', opt.compression);
      if (opt.attributes) cmd.push('--attributes', opt.attributes);
      if (opt.zOffset) cmd.push('--z-offset', String(opt.zOffset));
      if (opt.eightBit) cmd.push('--8-bit');
      if (isDir && opt.join) cmd.push('--join');
      cmd.push(input);
      return [{ cmd, label: 'points → 3D Tiles' }];
    },
  },
  {
    id: 'point-tiler',
    name: 'point-tiler (MIERUNE)',
    kind: 'pointcloud',
    summary: 'A LAS, LAZ or CSV point cloud to 3D Tiles 1.1 on a zoom-level grid. One Rust binary. It needs the CRS of the input as an EPSG code.',
    homepage: 'https://github.com/MIERUNE/point-tiler',
    licence: 'MIT',
    inputs: ['las', 'laz', 'csv', 'txt'],
    output: tileset,
    provide: {
      env: 'PTILER_BIN', path: ['ptiler'],
      download: {
        version: '0.0.12',
        'win32-x64': {
          url: 'https://github.com/MIERUNE/point-tiler/releases/download/v0.0.12/ptiler-v0.0.12-x86_64-pc-windows-msvc.exe',
          sha256: '2e328616c9231f6989fd74cbbb5f0d0e0487c9a4cc991b087ba2c8db9366785c', bytes: 17476608, exe: 'ptiler.exe', archive: 'file',
        },
        'linux-x64': {
          url: 'https://github.com/MIERUNE/point-tiler/releases/download/v0.0.12/ptiler-v0.0.12-x86_64-unknown-linux-gnu',
          sha256: 'fe82510e13c1b755883b9c00e4d4082ac453fd6c019c8df17d685565d26d75cd', bytes: 15184040, exe: 'ptiler', archive: 'file',
        },
        'linux-arm64': {
          url: 'https://github.com/MIERUNE/point-tiler/releases/download/v0.0.12/ptiler-v0.0.12-aarch64-unknown-linux-gnu',
          sha256: '0547eee374bcddf2d49299768eb117b7ab64bfd21d6d4b86ee0a4bc5e9d4facd', bytes: 14557008, exe: 'ptiler', archive: 'file',
        },
        'darwin-arm64': {
          url: 'https://github.com/MIERUNE/point-tiler/releases/download/v0.0.12/ptiler-v0.0.12-aarch64-apple-darwin',
          sha256: 'a3e198a354e3ef8eb0154506487c49aaf7e0c695076e06a3e52bc2fc57ec7a0f', bytes: 13880672, exe: 'ptiler', archive: 'file',
        },
        'darwin-x64': {
          url: 'https://github.com/MIERUNE/point-tiler/releases/download/v0.0.12/ptiler-v0.0.12-x86_64-apple-darwin',
          sha256: 'a5798f51889f95ea3e1f32559c645453242369864503d111c8983b2c91345327', bytes: 14139624, exe: 'ptiler', archive: 'file',
        },
      },
    },
    options: [
      { key: 'inputEpsg', label: 'Input CRS', type: 'crs', accepts: ['epsg'], emit: 'code', default: '', required: true, placeholder: '32631', help: '--input-epsg: the EPSG code of the input coordinates. Required by the tool.' },
      { key: 'min', label: 'Coarsest zoom', type: 'int', min: 0, max: 24, default: 15, help: '--min: the zoom level of the coarsest tiles.' },
      { key: 'max', label: 'Finest zoom', type: 'int', min: 0, max: 24, default: 18, help: '--max: the zoom level of the finest tiles. Each level keeps one point per cell, the finest one too: a cell is about 1 m at 18, 13 cm at 21, 2 cm at 24. A dense cloud needs a higher zoom, or Keep every point.' },
      { key: 'disableDecimation', label: 'Keep every point', type: 'bool', default: false, help: '--disable-decimation: no thinning. Every level then holds all the points, the coarsest too: for small clouds.' },
      { key: 'meshopt', label: 'meshopt compression', type: 'bool', default: false, advanced: true, help: '--meshopt: compress the tiles with EXT_meshopt_compression.' },
      { key: 'quantize', label: 'Quantize', type: 'bool', default: false, advanced: true, help: '--quantize: KHR_mesh_quantization.' },
      { key: 'maxMemoryMb', label: 'Memory (MB)', type: 'int', min: 256, max: 1048576, default: 4096, advanced: true, help: '--max-memory-mb: what the tool may hold in memory before it spills to disk.' },
      { key: 'threads', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: '', advanced: true, placeholder: 'all cores', help: '--threads: empty leaves the tool\'s default.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, opt } = ctx;
      const cmd = [...exe, '--input', input, '--output', outDir, '--input-epsg', String(opt.inputEpsg), '--output-epsg', '4979',
        '--min', String(opt.min), '--max', String(opt.max), '--max-memory-mb', String(opt.maxMemoryMb), '--temp-dir', tmpDir];
      if (opt.disableDecimation) cmd.push('--disable-decimation');
      if (opt.meshopt) cmd.push('--meshopt');
      if (opt.quantize) cmd.push('--quantize');
      if (opt.threads !== '') cmd.push('--threads', String(opt.threads));
      return [{ cmd, label: 'points → 3D Tiles' }];
    },
  },
  {
    id: 'py3dtiles',
    name: 'py3dtiles',
    kind: 'pointcloud',
    summary: 'A LAS, LAZ, XYZ or point PLY cloud to 3D Tiles, with Oslandia\'s Python tiler. Installed with its own Python into a private environment (about 260 MB on disk).',
    homepage: 'https://py3dtiles.org/',
    licence: 'Apache-2.0',
    inputs: ['las', 'laz', 'xyz', 'ply'],
    ply: 'points',
    output: tileset,
    // `with`: further requirements by platform. numba 0.63 (llvmlite 0.46) ships no wheel for Intel macOS, and its
    // source build fails there: the last version that does is asked for.
    provide: { uv: { version: '12.1.1', spec: 'py3dtiles[las,ply]==12.1.1', python: '3.12', bin: 'py3dtiles', approxBytes: 110e6, with: { 'darwin-x64': ['numba<0.63'] } } },
    options: [
      // both go through pyproj's CRS(): an EPSG code, a proj4 string or a WKT
      { key: 'srsIn', label: 'Input CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt'], emit: 'code', default: '', placeholder: '32631', help: '--srs_in: the CRS of the input, for a file that carries none (a LAS or LAZ header usually does; .xyz and .ply never).' },
      { key: 'srsOut', label: 'Output CRS', type: 'crs', accepts: ['epsg', 'local'], emit: 'code', default: '4978', help: '--srs_out: 4978 (Earth-centred, what 3D Tiles viewers expect). Passed when an input CRS is given, or for a LAS or LAZ, whose header the tool reads: one without a CRS then fails and says so. "local" keeps the input\'s coordinates.' },
      // 1.0 is the tool's own default, and ours: the glTF tiles of 1.1 came out wrong with py3dtiles 12.1.1 (byte colours
      // not marked as normalized, so they show saturated; one dot in CesiumJS, a misplaced cloud in 3DTilesRendererJS).
      { key: 'specVersion', label: '3D Tiles version', type: 'enum', values: ['1.0', '1.1'], default: '1.0', help: '--spec-version: 1.0 writes .pnts tiles, the tool\'s default. 1.1 writes glTF tiles, which did not display correctly with py3dtiles 12.1.1 when tried here.' },
      { key: 'noRgb', label: 'Drop colours', type: 'bool', default: false, advanced: true, help: '--no-rgb' },
      { key: 'jobs', label: 'Parallel jobs', type: 'int', threads: true, min: 1, max: 256, default: 4, advanced: true, help: '--jobs: one Python process each, which takes a lot of memory. The tool itself would start one per core.' },
      { key: 'extraFields', label: 'Extra fields', type: 'text', default: '', advanced: true, placeholder: 'classification', help: '--extra-fields: one more field of the source to keep in the tiles.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      // --overwrite: py3dtiles refuses a folder that exists, and ours does (it holds the scratch folder)
      const cmd = [...exe, 'convert', input, '--out', outDir, '--overwrite', '--spec-version', opt.specVersion];
      if (opt.srsIn !== '') cmd.push('--srs_in', String(opt.srsIn));
      // without --srs_out the tool reprojects nothing, not even from the CRS of a LAS header: the tileset would stay in
      // projected coordinates
      if (opt.srsOut !== 'local' && (opt.srsIn !== '' || ctx.ext === 'las' || ctx.ext === 'laz')) cmd.push('--srs_out', String(opt.srsOut));
      if (opt.noRgb) cmd.push('--no-rgb');
      if (opt.jobs !== '') cmd.push('--jobs', String(opt.jobs));
      if (opt.extraFields) cmd.push('--extra-fields', opt.extraFields);
      return [{ cmd, label: 'points → 3D Tiles' }];
    },
  },

  {
    id: 'rusty-tiles-points',
    name: 'rusty-tiles point-cloud',
    kind: 'pointcloud',
    summary: 'A LAS or LAZ point cloud, or a folder of them, to one 3D Tiles 1.1 archive (.3tz) with a disk-backed spatial hierarchy. One Rust binary, young (version 0.4).',
    homepage: 'https://github.com/BenDyson-Arch/rusty-tiles',
    licence: 'MIT',
    inputs: ['las', 'laz'],
    dir: true,
    output: archive,
    provide: RUSTY,
    options: [
      { key: 'sourceCrs', label: 'Source CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt', 'local'], default: '', placeholder: 'from the file', help: '--sourceCrs: the CRS of the input (an EPSG code, a proj4 string or a WKT), or "local" for plain metres. Empty: the CRS of the LAS header (--sourceCrs header).' },
      { key: 'heightOffset', label: 'Height offset (m)', type: 'number', min: -10000, max: 10000, default: 0, help: '--heightOffset: added to the heights to make them ellipsoidal. The tool wants it stated for a georeferenced cloud; 0 keeps them.' },
      { key: 'maxPoints', label: 'Points per tile', type: 'int', min: 256, max: 8192, default: 8192, advanced: true, help: '--maxPoints: at most 8192.' },
      { key: 'metadata', label: 'Keep every source field', type: 'bool', default: false, advanced: true, help: '--metadata: per-point fields in a property table. Off: position and colour only.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, name, opt } = ctx;
      const cmd = [...exe, 'point-cloud', '--force', '--input', input, '--output', path.join(outDir, `${name}.3tz`), '--sourceCrs', opt.sourceCrs || 'header', '--maxPoints', String(opt.maxPoints)];
      if (opt.sourceCrs !== 'local') cmd.push('--heightOffset', String(opt.heightOffset));
      if (opt.metadata) cmd.push('--metadata');
      return [{ cmd, label: 'points → 3D Tiles archive' }];
    },
  },

  // ── meshes ─────────────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'mago-3d-tiler',
    name: 'mago 3DTiler',
    kind: 'mesh',
    favorite: true,
    summary: 'The widest input list: OBJ, FBX, 3DS, glTF, COLLADA, a PLY or STL mesh, IFC, 3MF, X3D, CityGML, KML, Shapefile, GeoJSON, GeoPackage and LAS or LAZ, a file or a folder, to 3D Tiles. A Java program (415 MB), run on a Java 25 runtime that is fetched next to it when the machine has none.',
    homepage: 'https://github.com/Gaia3D/mago-3d-tiler',
    licence: 'MPL-2.0',
    // the extensions of its own FormatType list (version 1.18.1); `--inputType` is the extension
    inputs: ['obj', 'fbx', '3ds', 'gltf', 'glb', 'dae', 'ply', 'stl', 'ifc', '3mf', 'x3d', 'ase', 'lwo', 'lws', 'lxo', 'x', 'gml', 'kml', 'shp', 'geojson', 'gpkg', 'las', 'laz'],
    ply: 'mesh',
    dir: true,
    output: tileset,
    provide: {
      env: 'MAGO_3D_TILER_JAR',
      needs: { runtime: 'java', min: 25 },
      // the JVM's default heap is a quarter of the machine's memory: with 7 GB (a macOS arm64 CI runner) the tool ran
      // out of it shuffling 20 000 points. 70 % leaves the rest to the system.
      command: ({ runtime, file }) => [...runtime, '-XX:MaxRAMPercentage=70', '-jar', file],
      download: {
        version: '1.18.1',
        'win32-x64': {
          url: 'https://github.com/Gaia3D/mago-3d-tiler/releases/download/v1.18.1/mago-3d-tiler-1.18.1.jar',
          sha256: 'a9cdc3891f56be01f300098d2e6cea1599f2396b07d76543b86c8be6e24bba9f', bytes: 415327210, exe: 'mago-3d-tiler-1.18.1.jar', archive: 'file',
        },
        'linux-x64': {
          url: 'https://github.com/Gaia3D/mago-3d-tiler/releases/download/v1.18.1/mago-3d-tiler-1.18.1.jar',
          sha256: 'a9cdc3891f56be01f300098d2e6cea1599f2396b07d76543b86c8be6e24bba9f', bytes: 415327210, exe: 'mago-3d-tiler-1.18.1.jar', archive: 'file',
        },
        'linux-arm64': {
          url: 'https://github.com/Gaia3D/mago-3d-tiler/releases/download/v1.18.1/mago-3d-tiler-1.18.1.jar',
          sha256: 'a9cdc3891f56be01f300098d2e6cea1599f2396b07d76543b86c8be6e24bba9f', bytes: 415327210, exe: 'mago-3d-tiler-1.18.1.jar', archive: 'file',
        },
        'darwin-arm64': {
          url: 'https://github.com/Gaia3D/mago-3d-tiler/releases/download/v1.18.1/mago-3d-tiler-1.18.1.jar',
          sha256: 'a9cdc3891f56be01f300098d2e6cea1599f2396b07d76543b86c8be6e24bba9f', bytes: 415327210, exe: 'mago-3d-tiler-1.18.1.jar', archive: 'file',
        },
        'darwin-x64': {
          url: 'https://github.com/Gaia3D/mago-3d-tiler/releases/download/v1.18.1/mago-3d-tiler-1.18.1.jar',
          sha256: 'a9cdc3891f56be01f300098d2e6cea1599f2396b07d76543b86c8be6e24bba9f', bytes: 415327210, exe: 'mago-3d-tiler-1.18.1.jar', archive: 'file',
        },
      },
    },
    options: [
      { key: 'crs', label: 'Input CRS', type: 'crs', accepts: ['epsg', 'proj4'], emit: 'code', default: '', placeholder: '5186', help: '--crs: the EPSG code of the input coordinates (the tool\'s default is 3857), or --proj: a proj4 string. For a model in local coordinates, leave empty and give longitude and latitude (the tool refuses both).' },
      ...placement({ lon: '--longitude', lat: '--latitude', alt: '--zOffset' }),
      { key: 'tilesVersion', label: '3D Tiles version', type: 'enum', values: ['1.1', '1.0'], default: '1.1', help: '--tilesVersion' },
      { key: 'rotateX', label: 'Rotate about X (°)', type: 'number', min: -360, max: 360, default: 0, help: '--rotateXAxis: 90 for a Y-up model. Not for FBX: the tool reads its up axis from the file.' },
      { key: 'refineAdd', label: 'ADD refinement', type: 'bool', default: false, advanced: true, help: '--refineAdd' },
      { key: 'meshCompression', label: 'Mesh compression', type: 'enum', values: ['none', 'quantize', 'draco'], default: 'none', advanced: true, help: '--meshCompression' },
      { key: 'textureCompression', label: 'Texture compression', type: 'enum', values: ['none', 'ktx2'], default: 'none', advanced: true, help: '--textureCompression: ktx2 needs a viewer with a Basis transcoder.' },
      { key: 'unlit', label: 'Unlit materials', type: 'bool', default: false, advanced: true, help: '--unlit' },
      // --photogrammetry, read in the 1.18.1 source (Mago3DTiler.getProcessModel, PhotogrammetryProcessFlow, GlobalOptions):
      // it swaps the batched pipeline for PhotogrammetryTiler when the output is b3dm (every input but LAS/LAZ), reads the
      // input with Assimp whatever its type, splits the mesh itself into an octree of 25 m leaves with decimated and
      // re-textured parents (REPLACE, --refineAdd has no effect), forces quantized meshes unless draco, renders with
      // OpenGL, and still calls itself experimental. Off by default for that, but shown: it is the right one for a scan.
      { key: 'photogrammetry', label: 'Reality mesh (photogrammetry)', type: 'bool', default: false, help: '--photogrammetry: for a photogrammetry or scan mesh (OBJ, glTF, DAE, FBX…). The tool cuts the mesh itself into 25 m leaf tiles and builds lighter, re-textured parents (REPLACE refinement, meshes quantized unless draco), instead of tiling it as whole objects. Experimental in the tool, uses OpenGL, and slower with more temporary disk. Not for CityGML, GIS vectors, IFC or points.' },
      { key: 'highDynamicRange', label: 'Balance texture exposure', type: 'bool', default: false, advanced: true, help: '--highDynamicRange (experimental): with Reality mesh only. Evens the exposure of the textures across the set; only the temporary copies change.' },
      { key: 'maxPoints', label: 'Points per tile', type: 'int', min: 1000, max: 10000000, default: '', advanced: true, placeholder: 'tool default', help: '--maxPoints: point clouds only.' },
      { key: 'pointRatio', label: 'Points kept (%)', type: 'int', min: 1, max: 100, default: '', advanced: true, placeholder: '100', help: '--pointRatio: point clouds only.' },
      { key: 'recursive', label: 'Read sub-folders', type: 'bool', default: true, advanced: true, help: '--recursive: for a folder input.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, isDir, ext, opt } = ctx;
      const type = { gml: 'citygml' }[ext] ?? ext;
      const heavy = isDir ? null : meshMemory(input, ext);
      if (heavy) ctx.notes.push(heavy);
      const cmd = [...exe, '--input', input, '--output', outDir, '--temp', tmpDir, '--inputType', type, '--tilesVersion', opt.tilesVersion];
      if (opt.crs) cmd.push(...(opt.crs.startsWith('+') ? ['--proj', opt.crs] : ['--crs', epsg(opt.crs)]));
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--longitude', String(opt.lon), '--latitude', String(opt.lat));
      if (opt.alt !== '') cmd.push('--zOffset', String(opt.alt));
      if (opt.rotateX) cmd.push('--rotateXAxis', String(opt.rotateX));
      if (opt.refineAdd) cmd.push('--refineAdd');
      if (opt.meshCompression !== 'none') cmd.push('--meshCompression', opt.meshCompression);
      if (opt.textureCompression !== 'none') cmd.push('--textureCompression', opt.textureCompression);
      if (opt.unlit) cmd.push('--unlit');
      // mago reads every photogrammetry input with Assimp: a GIS vector or CityGML would fail, an IFC is a building model,
      // not a scan, and LAS/LAZ go to points where the flag does nothing. Dropped there, with a note.
      const photogrammetry = opt.photogrammetry && MAGO_PHOTOGRAMMETRY_INPUTS.has(type);
      if (opt.photogrammetry && !photogrammetry) ctx.notes.push(`Reality mesh is for mesh files, not ${type}: left off.`);
      if (photogrammetry) {
        cmd.push('--photogrammetry');
        if (opt.highDynamicRange) cmd.push('--highDynamicRange');
        if (opt.refineAdd) ctx.notes.push('Reality mesh writes REPLACE tiles: ADD refinement is ignored.');
        if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) ctx.notes.push('Reality mesh renders with OpenGL: without a display, run it under xvfb (xvfb-run).');
      }
      if (opt.maxPoints !== '') cmd.push('--maxPoints', String(opt.maxPoints));
      if (opt.pointRatio !== '') cmd.push('--pointRatio', String(opt.pointRatio));
      if (isDir && opt.recursive) cmd.push('--recursive');
      return [{ cmd, label: `${type} → 3D Tiles` }];
    },
  },
  {
    id: 'obj2tiles',
    name: 'Obj2Tiles',
    kind: 'mesh',
    favorite: true,
    summary: 'A textured OBJ mesh to 3D Tiles with levels of detail: it decimates, splits and tiles. OpenDroneMap\'s tool, self-contained.',
    homepage: 'https://github.com/OpenDroneMap/Obj2Tiles',
    licence: 'AGPL-3.0',
    inputs: ['obj'],
    output: tileset,
    provide: {
      env: 'OBJ2TILES_BIN', path: ['Obj2Tiles'],
      download: {
        version: '1.10.2',
        'win32-x64': {
          url: 'https://github.com/OpenDroneMap/Obj2Tiles/releases/download/v1.10.2/Obj2Tiles-Win64.zip',
          sha256: 'f1ada6c4713ed0913fdba8c4c17a1652ab2ce4a5571163f940364c5b61e8e47b', bytes: 23715330, exe: 'Obj2Tiles.exe',
        },
        'linux-x64': {
          url: 'https://github.com/OpenDroneMap/Obj2Tiles/releases/download/v1.10.2/Obj2Tiles-Linux64.zip',
          sha256: '039a6fcf34bb29bf887ae5e8da6bc74044f731c75aaffe8a59dc8dca0fd9a2e3', bytes: 12494615, exe: 'Obj2Tiles',
        },
        'linux-arm64': {
          url: 'https://github.com/OpenDroneMap/Obj2Tiles/releases/download/v1.10.2/Obj2Tiles-LinuxArm64.zip',
          sha256: 'ff73e5bfdc728972f54df2104a56f388ed3db6c66642204ced15219a62f66b36', bytes: 12037034, exe: 'Obj2Tiles',
        },
        'darwin-arm64': {
          url: 'https://github.com/OpenDroneMap/Obj2Tiles/releases/download/v1.10.2/Obj2Tiles-OsxArm64.zip',
          sha256: 'c6170fde67959ea6005adaf71ceab63fde3f6abac4b035cbb1aa30edcf7cebf4', bytes: 11351374, exe: 'Obj2Tiles',
        },
        'darwin-x64': {
          url: 'https://github.com/OpenDroneMap/Obj2Tiles/releases/download/v1.10.2/Obj2Tiles-Osx64.zip',
          sha256: '7e0fd7ee742ac4027a7f1911b4d0963f77b5ff294bbd936728927cc1ad06ff4e', bytes: 12225524, exe: 'Obj2Tiles',
        },
      },
    },
    options: [
      { key: 'lods', label: 'Levels of detail', type: 'int', min: 1, max: 10, default: 3, help: '--lods' },
      { key: 'divisions', label: 'Divisions', type: 'int', min: 0, max: 8, default: 2, help: '--divisions: how many levels of spatial splitting the coarsest level sits at.' },
      ...placement({ lon: '--lon', lat: '--lat', alt: '--alt' }).map((o) => ({ ...o, help: `${o.help} Without them the tileset is local (--local).` })),
      { key: 'glb', label: 'GLB tiles (3D Tiles 1.1)', type: 'bool', default: true, help: '--glb: plain GLB tile content instead of b3dm. The tool\'s own default is b3dm.' },
      { key: 'octree', label: 'Octree hierarchy', type: 'bool', default: true, help: '--octree: each finer level is split once more, a proper tile hierarchy. The tool\'s own default is the same split at every level.' },
      { key: 'yUp', label: 'Input is Y-up', type: 'bool', default: false, help: '--y-up-to-z-up: for an OBJ exported with Y as the up axis.' },
      { key: 'unlit', label: 'Unlit materials', type: 'bool', default: false, help: '--unlit: for photogrammetry, where the lighting is already in the textures.' },
      { key: 'textureFormat', label: 'Textures', type: 'enum', values: ['Jpeg', 'Webp', 'Ktx2'], default: 'Jpeg', advanced: true, help: '--texture-format: Webp and Ktx2 need a viewer that reads them.' },
      { key: 'decimation', label: 'Decimation', type: 'enum', values: ['Standard', 'Quality', 'Aggressive'], default: 'Standard', advanced: true, help: '--decimation-mode' },
      { key: 'maxTextureSize', label: 'Largest texture (px)', type: 'int', min: 0, max: 16384, default: 4096, advanced: true, help: '--max-texture-size: 0 for no limit.' },
      { key: 'scale', label: 'Scale', type: 'number', min: 0.000001, max: 1000000, default: 1, advanced: true, help: '--scale: for a model that is not in metres.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      const cmd = [...exe, '--lods', String(opt.lods), '--divisions', String(opt.divisions), '--texture-format', opt.textureFormat,
        '--decimation-mode', opt.decimation, '--max-texture-size', String(opt.maxTextureSize)];
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--lon', String(opt.lon), '--lat', String(opt.lat), '--alt', String(opt.alt === '' ? 0 : opt.alt));
      else cmd.push('--local');
      if (opt.glb) cmd.push('--glb');
      if (opt.octree) cmd.push('--octree');
      if (opt.yUp) cmd.push('--y-up-to-z-up');
      if (opt.unlit) cmd.push('--unlit');
      if (opt.scale !== 1) cmd.push('--scale', String(opt.scale));
      cmd.push(input, outDir);
      return [{ cmd, label: 'OBJ → 3D Tiles' }];
    },
  },
  {
    id: 'rusty-tiles',
    name: 'rusty-tiles mesh',
    kind: 'mesh',
    favorite: true,
    summary: 'A glTF or GLB mesh, or a folder of them, streamed into one 3D Tiles 1.1 archive (.3tz) with implicit tiling. One Rust binary, young (version 0.4).',
    homepage: 'https://github.com/BenDyson-Arch/rusty-tiles',
    licence: 'MIT',
    inputs: ['glb', 'gltf'],
    dir: true,
    output: archive,
    provide: RUSTY,
    options: [
      { key: 'profile', label: 'Profile', type: 'enum', values: ['balanced', 'fast', 'quality', 'lossless'], default: 'balanced', help: '--profile: how much the tool simplifies and compresses.' },
      ...placement({ lon: '--anchor', lat: '--anchor', alt: '--anchor' }).map((o) => ({ ...o, help: `${o.help} For a model in local metres.` })),
      { key: 'sourceCrs', label: 'Source CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt'], default: '', advanced: true, placeholder: 'local', help: '--sourceCrs: a horizontal CRS (an EPSG code, a proj4 string or a WKT) when the coordinates are projected. Empty: local metres, glTF Y up.' },
      { key: 'sourceAxes', label: 'Axes in that CRS', type: 'enum', values: ['y-up', 'xyz'], default: 'y-up', advanced: true, help: '--sourceAxes: with a source CRS, y-up (east, height, minus north) or xyz (east, north, height).' },
      { key: 'jobs', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: '', advanced: true, placeholder: 'auto', help: '--jobs: capped by the cores and the memory. Empty: auto.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, name, opt } = ctx;
      const cmd = [...exe, 'mesh', '--force', '--input', input, '--output', path.join(outDir, `${name}.3tz`), '--profile', opt.profile];
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--anchor', String(opt.lon), String(opt.lat), String(opt.alt === '' ? 0 : opt.alt));
      if (opt.sourceCrs) cmd.push('--sourceCrs', opt.sourceCrs, '--sourceAxes', opt.sourceAxes);
      if (opt.jobs !== '') cmd.push('--jobs', String(opt.jobs));
      return [{ cmd, label: 'glTF → 3D Tiles archive' }];
    },
  },
  {
    id: 'fanvanzh-3dtiles',
    name: '3dtile (fanvanzh/3dtiles)',
    kind: 'mesh',
    summary: 'An OSGB oblique-photography folder (metadata.xml and Data/) to 3D Tiles (b3dm), offline. The released binary is from 2021. This app also streams OSGB live with its own reader, without a conversion.',
    homepage: 'https://github.com/fanvanzh/3dtiles',
    licence: 'Apache-2.0',
    inputs: ['osgb'],
    dir: 'only',
    output: tileset,
    provide: FANVANZH,
    options: [
      { key: 'lon', label: 'Longitude', type: 'number', min: -180, max: 180, default: '', placeholder: 'from metadata.xml', help: 'the "x" of the tile config: overrides the origin in metadata.xml. Give latitude too.' },
      { key: 'lat', label: 'Latitude', type: 'number', min: -90, max: 90, default: '', placeholder: 'from metadata.xml', help: 'the "y" of the tile config.' },
      { key: 'offset', label: 'Height offset (m)', type: 'number', min: -10000, max: 10000, default: 0, help: 'the "offset" of the tile config: added to the model\'s height.' },
      { key: 'maxLevel', label: 'Deepest level', type: 'int', min: 1, max: 30, default: '', advanced: true, placeholder: 'all', help: 'the "max_lvl" of the tile config: stop at this level of the OSGB pyramid.' },
      { key: 'pbr', label: 'PBR materials', type: 'bool', default: false, advanced: true, help: 'the "pbr" of the tile config. Off: unlit, as photogrammetry wants.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      const cmd = [...exe, '-f', 'osgb', '-i', input, '-o', outDir];
      const config = {};
      if (opt.lon !== '' && opt.lat !== '') { config.x = opt.lon; config.y = opt.lat; }
      if (opt.offset) config.offset = opt.offset;
      if (opt.maxLevel !== '') config.max_lvl = opt.maxLevel;
      if (opt.pbr) config.pbr = true;
      if (Object.keys(config).length) cmd.push('-c', JSON.stringify(config));
      return [{ cmd, label: 'OSGB → 3D Tiles' }];
    },
  },
  {
    id: 'pg2b3dm',
    name: 'pg2b3dm',
    kind: 'vector',
    db: true,
    summary: 'A PostGIS table of 3D geometries (buildings as PolyhedralSurface or MultiPolygon Z, for instance) to 3D Tiles 1.1 with implicit tiling, the chosen columns kept as feature attributes. Its input is a database, not a file: enter postgresql://user@host:5432/database as the dataset. A password is taken from that address, else from PGPASSWORD or the pgpass file.',
    homepage: 'https://github.com/Geodan/pg2b3dm',
    licence: 'MIT',
    inputs: ['postgres'],
    output: tileset,
    provide: {
      env: 'PG2B3DM_BIN', path: ['pg2b3dm'],
      download: {
        version: '2.28.0',
        'win32-x64': {
          url: 'https://github.com/Geodan/pg2b3dm/releases/download/v2.28.0/pg2b3dm-win-x64.zip',
          sha256: '44532bc6ff3e9894203a6dd8ac2995fce61d68e659191a2f3d1501aba324011c', bytes: 31076953, exe: 'pg2b3dm.exe',
        },
        'linux-x64': {
          url: 'https://github.com/Geodan/pg2b3dm/releases/download/v2.28.0/pg2b3dm-linux-x64.zip',
          sha256: 'f001004968096b33e1face6757d4f705643fcb81cf9acec7bd27c3137828196c', bytes: 30763286, exe: 'pg2b3dm',
        },
        'linux-arm64': {
          url: 'https://github.com/Geodan/pg2b3dm/releases/download/v2.28.0/pg2b3dm-linux-arm64.zip',
          sha256: 'd220b001b3c0bff0498d920b0148c3acdcb72d93f09bc8e81cfad3dc20d602ef', bytes: 29537911, exe: 'pg2b3dm',
        },
        'darwin-arm64': {
          url: 'https://github.com/Geodan/pg2b3dm/releases/download/v2.28.0/pg2b3dm-osx-arm64.zip',
          sha256: '71a79badd454fc8ee9231ae499310281e73994231373477e634266fe6564ad43', bytes: 29769994, exe: 'pg2b3dm',
        },
        'darwin-x64': {
          url: 'https://github.com/Geodan/pg2b3dm/releases/download/v2.28.0/pg2b3dm-osx-x64.zip',
          sha256: '2b6ec59e30c276180819c0e4cc32dfa10960483ad809d188a88239a065205c49', bytes: 31142599, exe: 'pg2b3dm',
        },
      },
    },
    options: [
      { key: 'table', label: 'Table', type: 'text', default: '', required: true, placeholder: 'public.buildings', help: '--table: the table, with its schema if needed.' },
      { key: 'column', label: 'Geometry column', type: 'text', default: 'geom', help: '--column' },
      { key: 'attributes', label: 'Attribute columns', type: 'text', default: '', placeholder: 'name,height', help: '--attributecolumns: the columns kept in the tiles, comma-separated.' },
      { key: 'query', label: 'Filter', type: 'text', default: '', advanced: true, placeholder: 'height > 10', help: '--query: a SQL condition on the rows.' },
      { key: 'lodColumn', label: 'LOD column', type: 'text', default: '', advanced: true, help: '--lodcolumn: a column that holds each row\'s level of detail.' },
      { key: 'maxFeatures', label: 'Features per tile', type: 'int', min: 1, max: 1000000, default: 1000, advanced: true, help: '--max_features_per_tile' },
      { key: 'geometricError', label: 'Geometric error', type: 'number', min: 0, max: 10000000, default: 2000, advanced: true, help: '--geometricerror: of the root tile.' },
      { key: 'refinement', label: 'Refinement', type: 'enum', values: ['ADD', 'REPLACE'], default: 'ADD', advanced: true, help: '--refinement' },
      { key: 'subdivision', label: 'Subdivision', type: 'enum', values: ['QUADTREE', 'OCTREE'], default: 'QUADTREE', advanced: true, help: '--subdivision' },
      { key: 'implicit', label: 'Implicit tiling', type: 'bool', default: true, advanced: true, help: '--use_implicit_tiling: 3D Tiles 1.1 subtrees. Off: an explicit tileset.json.' },
      { key: 'outlines', label: 'Outlines', type: 'bool', default: false, advanced: true, help: '--add_outlines: CESIUM_primitive_outline.' },
    ],
    steps(ctx) {
      const { exe, db, outDir, opt } = ctx;
      const connection = [`Host=${db.host}`, `Port=${db.port}`, db.user ? `Username=${db.user}` : null, `Database=${db.database}`, 'CommandTimeOut=0'].filter(Boolean).join(';');
      const cmd = [...exe, '--connection', connection, '-t', opt.table, '-c', opt.column, '-o', outDir,
        '--max_features_per_tile', String(opt.maxFeatures), '-g', String(opt.geometricError), '-r', opt.refinement, '--subdivision', opt.subdivision];
      if (opt.attributes) cmd.push('-a', opt.attributes);
      if (opt.query) cmd.push('-q', opt.query);
      if (opt.lodColumn) cmd.push('-l', opt.lodColumn);
      if (!opt.implicit) cmd.push('--use_implicit_tiling', 'false');
      if (opt.outlines) cmd.push('--add_outlines', 'true');
      // the password never goes on the command line: pg2b3dm reads PGPASSWORD
      return [{ cmd, label: 'PostGIS → 3D Tiles', ...(db.password ? { env: { PGPASSWORD: db.password } } : {}) }];
    },
  },

  {
    id: 'rusty-tiles-vector',
    name: 'rusty-tiles vector',
    kind: 'vector',
    summary: 'A GeoJSON or GeoPackage of points, lines and polygons to one 3D Tiles 1.1 archive (.3tz) of vector features, with coarser levels above the leaves. Features are written as drawn: nothing is extruded.',
    homepage: 'https://github.com/BenDyson-Arch/rusty-tiles',
    licence: 'MIT',
    inputs: ['geojson', 'gpkg'],
    output: archive,
    provide: RUSTY,
    options: [
      { key: 'layer', label: 'Layer', type: 'text', default: '', placeholder: 'every layer', help: '--layer: one layer of a file that holds several. Empty: every layer (--allLayers).' },
      { key: 'sourceCrs', label: 'Source CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt', 'local'], default: '', placeholder: 'from the file', help: '--sourceCrs: overrides the CRS of the input (an EPSG code, a proj4 string or a WKT); "local" for XYZ in metres.' },
      { key: 'heightOffset', label: 'Height offset (m)', type: 'number', min: -100000, max: 100000, default: 0, help: '--heightOffset: added to the source heights to make them ellipsoidal.' },
      { key: 'lodLevels', label: 'Coarse levels', type: 'int', min: 1, max: 16, default: 3, advanced: true, help: '--lodLevels: simplified levels above each full-detail leaf.' },
      { key: 'meshopt', label: 'Meshopt compression', type: 'bool', default: false, advanced: true, help: '--meshopt: EXT_meshopt_compression, lossless.' },
      { key: 'skipInvalid', label: 'Skip invalid features', type: 'bool', default: false, advanced: true, help: '--skipInvalid: go on past a feature that cannot be converted; each one is reported.' },
      { key: 'jobs', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: '', advanced: true, placeholder: 'all cores', help: '--jobs: encoding threads. Empty: the tool\'s default, every core.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, name, opt } = ctx;
      const cmd = [...exe, 'vector', '--force', '--input', input, '--output', path.join(outDir, `${name}.3tz`), '--lodLevels', String(opt.lodLevels)];
      if (opt.layer) cmd.push('--layer', opt.layer); else cmd.push('--allLayers');
      if (opt.sourceCrs) cmd.push('--sourceCrs', opt.sourceCrs);
      if (opt.heightOffset) cmd.push('--heightOffset', String(opt.heightOffset));
      if (opt.meshopt) cmd.push('--meshopt');
      if (opt.skipInvalid) cmd.push('--skipInvalid');
      if (opt.jobs !== '') cmd.push('--jobs', String(opt.jobs));
      return [{ cmd, label: 'vector features → 3D Tiles archive' }];
    },
  },
  {
    id: 'fanvanzh-3dtiles-shape',
    name: '3dtile shape (fanvanzh/3dtiles)',
    kind: 'vector',
    summary: 'A Shapefile of building footprints to 3D Tiles (b3dm): each polygon is extruded by a height attribute. Tried with footprints in longitude and latitude (WGS84); a projected Shapefile was not tried. The released binary is from 2021.',
    homepage: 'https://github.com/fanvanzh/3dtiles',
    licence: 'Apache-2.0',
    inputs: ['shp'],
    output: tileset,
    provide: FANVANZH,
    options: [
      { key: 'height', label: 'Height field', type: 'text', default: '', required: true, placeholder: 'height', help: '--height: the attribute that holds each footprint\'s height, in metres.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      return [{ cmd: [...exe, '-f', 'shape', '-i', input, '-o', outDir, '--height', opt.height], label: 'footprints → 3D Tiles' }];
    },
  },
  {
    id: 'nexus',
    name: 'Nexus (nxsbuild)',
    kind: 'mesh',
    summary: 'A PLY, OBJ or STL mesh, or a folder of them merged, to a Nexus multiresolution mesh (.nxs, or Corto-compressed .nxz): CNR-ISTI\'s format, the one 3DHOP shows. This app streams it as 3D Tiles.',
    homepage: 'https://github.com/cnr-isti-vclab/nexus',
    licence: 'GPL-3.0',
    inputs: ['ply', 'obj', 'stl'],
    ply: 'mesh',
    dir: true,
    output: { format: 'nexus', path: (ctx) => path.join(ctx.outDir, `${ctx.name}.${ctx.opt.compress ? 'nxz' : 'nxs'}`), label: 'Nexus (.nxs or .nxz)' },
    provide: {
      env: 'NXSBUILD_BIN', path: ['nxsbuild'],
      download: {
        version: '2025.05',
        'win32-x64': {
          url: 'https://github.com/cnr-isti-vclab/nexus/releases/download/v2025.05/nexus-windows-x86_64.zip',
          sha256: '6a90423c7bf6ee5c6cbdb581c70846a79d0a05fd7225a2e458ba43fc0053aa6f', bytes: 48061423, exe: 'nxsbuild.exe',
        },
        'linux-x64': {
          url: 'https://github.com/cnr-isti-vclab/nexus/releases/download/v2025.05/nexus-linux-x86_64.tar.gz',
          sha256: 'f2b115d74101b591ada4cafc9d8e03f53b21517448fc72998f988c77a6faf151', bytes: 28838366, exe: 'usr/bin/nxsbuild',
        },
        'linux-arm64': {
          url: 'https://github.com/cnr-isti-vclab/nexus/releases/download/v2025.05/nexus-linux-aarch64.tar.gz',
          sha256: 'dba6e75feb6e9e6480a191cb4c7a49cdeb02b2dde027d8bb120f70845fc2c835', bytes: 29221109, exe: 'usr/bin/nxsbuild',
        },
      },
    },
    options: [
      { key: 'compress', label: 'Compress (.nxz)', type: 'bool', default: false, help: 'a second step, nxscompress: Corto compression, several times smaller.' },
      { key: 'colors', label: 'Keep vertex colours', type: 'bool', default: false, help: '-C: for a mesh coloured per vertex, without textures.' },
      { key: 'noTextures', label: 'Drop textures', type: 'bool', default: false, help: '-u: no textures and no texture coordinates.' },
      { key: 'nodeFaces', label: 'Faces per patch', type: 'int', min: 1000, max: 32768, default: 32768, advanced: true, help: '-f: smaller patches change more gradually and compress less well.' },
      { key: 'topFaces', label: 'Faces in the top node', type: 'int', min: 256, max: 1000000, default: 4096, advanced: true, help: '-t: the size of the coarsest level.' },
      { key: 'scaling', label: 'Decimation per level', type: 'number', min: 0.1, max: 0.9, default: 0.5, advanced: true, help: '-s: the share of faces kept from one level to the next.' },
      { key: 'ram', label: 'Memory (MB)', type: 'int', min: 256, max: 1048576, default: 2000, advanced: true, help: '-r: what the tool may hold in memory (an approximation).' },
      { key: 'workers', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: 4, advanced: true, help: '-w: worker threads (the tool\'s default is 4).' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, name, opt } = ctx;
      const nxs = path.join(opt.compress ? tmpDir : outDir, `${name}.nxs`);
      const build = [...exe, input, '-o', nxs, '-f', String(opt.nodeFaces), '-t', String(opt.topFaces), '-s', String(opt.scaling), '-r', String(opt.ram)];
      if (opt.colors) build.push('-C');
      if (opt.noTextures) build.push('-u');
      if (opt.workers !== 4) build.push('-w', String(opt.workers));
      const steps = [{ cmd: build, label: 'mesh → Nexus' }];
      // nxscompress ships beside nxsbuild in the same release
      if (opt.compress) steps.push({ cmd: [path.join(path.dirname(exe[exe.length - 1]), path.basename(exe[exe.length - 1]).replace(/nxsbuild/i, 'nxscompress')), nxs, '-o', path.join(outDir, `${name}.nxz`)], label: 'Corto compression' });
      return steps;
    },
  },

  // ── Gaussian splats ────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'splat-transform',
    name: 'PlayCanvas splat-transform',
    kind: 'splat',
    favorite: true,
    summary: 'A Gaussian-splat file (PLY, compressed PLY, SPZ, SOG, .splat, .ksplat, or an XGRIDS .lcc) to a streamed SOG with levels of detail, each level a decimation of the one before.',
    homepage: 'https://github.com/playcanvas/splat-transform',
    licence: 'MIT',
    inputs: ['ply', 'spz', 'sog', 'splat', 'ksplat', 'lcc'],
    ply: 'splats',
    output: { format: 'sog', path: (ctx) => path.join(ctx.outDir, 'lod-meta.json'), label: 'streamed SOG (lod-meta.json)' },
    provide: { bundled: { package: '@playcanvas/splat-transform', script: 'bin/cli.mjs' } },
    options: [
      { key: 'levels', label: 'Levels of detail', type: 'int', min: 1, max: 12, default: 10, help: 'How many levels the scene gets, the finest being the input itself, each one a decimation of the one before. 10 levels at 50 % take a scene of tens of millions of splats down to a few tens of thousands; a small scene needs fewer.' },
      { key: 'keep', label: 'Kept per level (%)', type: 'int', min: 5, max: 90, default: 50, help: 'Each level keeps this share of the splats of the level before it (--decimate).' },
      { key: 'adaptive', label: 'Adaptive decimation', type: 'bool', default: false, help: 'Remove splats where the error is lowest (--decimate-adaptive): better on scenes of mixed scale, more memory. It keeps the large far gaussians, so on an outdoor scene the coarse levels are mostly sky and background unless the scene is cropped first (Keep inside a box).' },
      { key: 'harmonics', label: 'Spherical harmonics', type: 'enum', values: ['keep', '0', '1', '2', '3'], default: 'keep', help: '-H: the highest band kept. 0 is base colour only, about a quarter of the size of a scene with 3 bands.' },
      { key: 'rotate', label: 'Rotate (°)', type: 'text', numbers: true, default: '', placeholder: '-90,0,0', advanced: true, help: '-r x,y,z: Euler angles applied once, to the finest level. -90,0,0 turns a Z-up scene to the Y-down frame of trained scenes.' },
      { key: 'box', label: 'Keep inside a box', type: 'text', numbers: true, default: '', placeholder: 'x,y,z,X,Y,Z', advanced: true, help: '-B: min and max corners, applied before the rotation. It removes far floaters and sky, which otherwise stretch the bounds and make stored positions coarser. Compare the count of a small level before and after: the axes are the tool\'s, not always the file\'s.' },
      { key: 'floaters', label: 'Remove floaters', type: 'bool', default: false, advanced: true, help: '-F: drop gaussians that contribute to no solid voxel (GPU).' },
      { key: 'morton', label: 'Morton order', type: 'bool', default: false, advanced: true, help: '-m: sort the finest level along a Z-order curve before the levels are decimated from it. Useful when the tool warns that the input is spatially incoherent.' },
      { key: 'chunkCount', label: 'Splats per chunk (thousands)', type: 'int', min: 16, max: 4096, default: 512, advanced: true, help: '--lod-chunk-count: the most a leaf of the tree holds. 64 gives small bites for a dense interior.' },
      { key: 'chunkExtent', label: 'Chunk size (m)', type: 'number', min: 0.1, max: 10000, default: 16, advanced: true, help: '--lod-chunk-extent: approximate size of a leaf in the scene\'s units. 8 for a dense interior, 16 in the open air.' },
      { key: 'chunkMin', label: 'Do not split below (thousands)', type: 'int', min: 1, max: 4096, default: 8, advanced: true, help: '--lod-chunk-min: a region with fewer splats is kept whole instead of being split to the chunk size. 16 keeps sparse regions in one piece.' },
      { key: 'fileCount', label: 'Splats per file (thousands)', type: 'text', numbers: true, default: '', placeholder: '512,512,512,512,128,64,32,16,8,4', advanced: true, help: '--lod-file-count: one value, or one per level from the finest (the last repeats). Empty: the chunk size. Smaller files at the coarse levels keep positions precise, as each file stores them relative to its own bounds.' },
      { key: 'workers', label: 'Encoding threads', type: 'int', threads: true, min: 0, max: 256, default: 4, advanced: true, help: '--max-workers: threads for SOG encoding. 0 runs inline.' },
      { key: 'gpu', label: 'Device', type: 'enum', values: ['auto', 'cpu', '0', '1', '2', '3'], default: 'auto', advanced: true, help: '-g: SOG compression and adaptive decimation run on the GPU. A number picks an adapter (npx @playcanvas/splat-transform --list-gpus): choose one nothing else is using, as a busy card can reset the device mid-run. "cpu" is slower and works everywhere.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, ext, opt } = ctx;
      const gpu = opt.gpu && opt.gpu !== 'auto' ? ['--gpu', String(opt.gpu)] : [];
      const chunks = ['--lod-chunk-count', String(opt.chunkCount), '--lod-chunk-extent', String(opt.chunkExtent)];
      if (opt.chunkMin !== undefined && opt.chunkMin !== 8) chunks.push('--lod-chunk-min', String(opt.chunkMin));
      if (opt.fileCount) chunks.push('--lod-file-count', String(opt.fileCount).replace(/\s+/g, ''));
      if (opt.workers !== undefined && opt.workers !== 4) chunks.push('--max-workers', String(opt.workers));
      chunks.push(...gpu);
      // What is done once, to the finest level, in the tool's order: crop and clean in the input's axes, drop
      // harmonics, rotate, then sort.
      const prep = [];
      if (opt.box) prep.push('-B', String(opt.box).replace(/\s+/g, ''));
      if (opt.floaters) prep.push('-F');
      if (opt.harmonics && opt.harmonics !== 'keep') prep.push('-H', String(opt.harmonics));
      if (opt.rotate) prep.push('-r', String(opt.rotate).replace(/\s+/g, ''));
      if (opt.morton) prep.push('-m');
      // An .lcc scene carries its own levels: the tool writes them out as they are.
      if (ext === 'lcc') return [{ cmd: [...exe, '-w', input, ...prep.filter((a, i) => a !== '-m' && prep[i - 1] !== '-m'), path.join(outDir, 'lod-meta.json'), ...chunks], label: 'the scene\'s own levels → streamed SOG' }];
      const steps = [], levels = [input];
      // Level 0 is the input itself, read in place, unless it is transformed first: then the result is written once
      // and every level is made from it. The stock tool, which merges from PLY files only, also needs another format
      // written out as a PLY.
      if (prep.length || (ext !== 'ply' && !splatTransformMergesAnyFormat(String(exe[exe.length - 1])))) {
        levels[0] = path.join(tmpDir, 'lod0.ply');
        steps.push({ cmd: [...exe, '-w', ...(opt.floaters ? gpu : []), input, ...prep, levels[0]], label: prep.length ? 'finest level: cropped, rotated, sorted as asked' : `.${ext} → PLY` });
      }
      const decimate = opt.adaptive ? '--decimate-adaptive' : '--decimate';
      for (let i = 1; i < opt.levels; i++) {
        const out = path.join(tmpDir, `lod${i}.ply`);
        // the tool opens a device for a plain decimation as well as an adaptive one (3.11): on a machine without a
        // GPU (a server, a CI runner) `cpu` must reach this step too
        steps.push({ cmd: [...exe, '-w', ...gpu, levels[i - 1], decimate, pct(opt.keep), out], label: `level ${i}: ${opt.keep} % of level ${i - 1}` });
        levels.push(out);
      }
      const merge = [...exe, '-w'];
      levels.forEach((file, i) => merge.push(file, '-l', String(i)));
      merge.push(path.join(outDir, 'lod-meta.json'), ...chunks);
      steps.push({ cmd: merge, label: `${opt.levels} levels → streamed SOG` });
      return steps;
    },
  },
  {
    id: 'gocesiumtiler-splats',
    name: 'gocesiumtiler splats (gotiler)',
    kind: 'splat',
    summary: 'A 3DGS splat PLY straight to 3D Tiles 1.1 with SPZ-compressed glTF splats (KHR_gaussian_splatting), placed on the globe. It can keep spherical harmonics.',
    homepage: 'https://github.com/mfbonfigli/gocesiumtiler',
    licence: 'AGPL-3.0',
    inputs: ['ply'],
    ply: 'splats',
    output: tileset,
    provide: GOTILER,
    options: [
      { key: 'maxShDegree', label: 'Spherical harmonics', type: 'enum', values: ['0', '1', '2', '3'], default: '0', help: '--max-sh-degree: the highest degree kept. 0 is base colour only; higher degrees keep view-dependent colour and make the tiles heavier.' },
      { key: 'upAxis', label: 'Up axis of the input', type: 'enum', values: ['z', '-z', 'y', '-y', 'x', '-x'], default: 'z', help: '--input-up-axis: scenes trained with OpenCV or COLMAP conventions usually need -y.' },
      ...placement({ lon: '--longitude', lat: '--latitude', alt: '--height' }),
      { key: 'scale', label: 'Scale', type: 'number', min: 0.000001, max: 1000000, default: 1, help: '--scale: trained scenes often have arbitrary units; the factor that makes them metres.' },
      { key: 'splatsPerTile', label: 'Splats per tile', type: 'int', min: 1000, max: 1000000, default: 40000, advanced: true, help: '--splats-per-tile' },
      { key: 'minOpacity', label: 'Drop below opacity', type: 'number', min: 0, max: 1, default: 0.05, advanced: true, help: '--min-opacity: 0 keeps every splat.' },
      { key: 'heading', label: 'Heading (°)', type: 'number', min: -360, max: 360, default: 0, advanced: true, help: '--heading: rotation from north, positive eastward.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, opt } = ctx;
      // --no-preview: without it the tool opens its own viewer and waits
      const cmd = [...exe, 'splats', '--plain', '--no-preview', '-o', outDir, '--max-sh-degree', opt.maxShDegree, '--input-up-axis', opt.upAxis,
        '--splats-per-tile', String(opt.splatsPerTile), '--min-opacity', String(opt.minOpacity)];
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--longitude', String(opt.lon), '--latitude', String(opt.lat));
      if (opt.alt !== '') cmd.push('--height', String(opt.alt));
      if (opt.scale !== 1) cmd.push('--scale', String(opt.scale));
      if (opt.heading) cmd.push('--heading', String(opt.heading));
      cmd.push(input);
      return [{ cmd, label: 'splats → 3D Tiles' }];
    },
  },
  {
    id: '3dgs-ply-3dtiles-converter',
    name: '3DGS-PLY-3DTiles-Converter',
    kind: 'splat',
    summary: 'A 3DGS splat PLY to 3D Tiles with a level-of-detail tree of merged splats, SPZ-compressed glTF tiles: William Liu\'s converter, the companion of the splat plugin this viewer uses. It has no up-axis option: a scene whose up is Z comes out lying on its side.',
    homepage: 'https://www.npmjs.com/package/3dgs-ply-3dtiles-converter',
    licence: 'Apache-2.0',
    inputs: ['ply'],
    ply: 'splats',
    output: tileset,
    provide: { bundled: { package: '3dgs-ply-3dtiles-converter', script: 'bin/3dgs-ply-3dtiles-converter.js' } },
    options: [
      { key: 'sh', label: 'Spherical harmonics', type: 'enum', values: ['tool default', '0', '1', '2', '3'], default: 'tool default', help: '--sh: the highest degree kept while reading, simplifying and writing.' },
      ...placement({ lon: '--coordinate', lat: '--coordinate', alt: '--coordinate' }),
      { key: 'lodMultiplier', label: 'Detail', type: 'enum', values: ['tool default', 'low', 'medium', 'high', 'xhigh', 'max'], default: 'tool default', help: '--lod-multiplier: how early finer tiles are asked for.' },
      { key: 'convention', label: 'PLY convention', type: 'enum', values: ['graphdeco', 'khr_native'], default: 'graphdeco', advanced: true, help: '--input-convention: how quaternions and opacity are stored. graphdeco is what 3DGS trainers write.' },
      { key: 'opacityFilter', label: 'Drop below opacity', type: 'number', min: 0, max: 1, default: '', advanced: true, placeholder: 'tool default', help: '--opacity-filter: 0 keeps every splat.' },
      { key: 'samplingRate', label: 'Kept per level', type: 'number', min: 0.01, max: 1, default: '', advanced: true, placeholder: 'tool default', help: '--sampling-rate-per-level: the share of splats kept from one level to the next coarser one.' },
      { key: 'maxDepth', label: 'Deepest level', type: 'int', min: 1, max: 30, default: '', advanced: true, placeholder: 'from the input size', help: '--max-depth' },
      { key: 'memoryBudget', label: 'Memory (GB)', type: 'number', min: 0.5, max: 1024, default: '', advanced: true, placeholder: 'tool default', help: '--memory-budget' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, opt } = ctx;
      // --no-open-inspector: without it the tool opens a viewer in the browser when it is done
      const cmd = [...exe, '--no-open-inspector', '--tmp-dir', tmpDir];
      if (opt.sh !== 'tool default') cmd.push('--sh', opt.sh);
      if (opt.lon !== '' && opt.lat !== '') cmd.push('--coordinate', JSON.stringify([opt.lat, opt.lon, opt.alt === '' ? 0 : opt.alt]));
      if (opt.lodMultiplier !== 'tool default') cmd.push('--lod-multiplier', opt.lodMultiplier);
      if (opt.convention !== 'graphdeco') cmd.push('--input-convention', opt.convention);
      if (opt.opacityFilter !== '') cmd.push('--opacity-filter', String(opt.opacityFilter));
      if (opt.samplingRate !== '') cmd.push('--sampling-rate-per-level', String(opt.samplingRate));
      if (opt.maxDepth !== '') cmd.push('--max-depth', String(opt.maxDepth));
      if (opt.memoryBudget !== '') cmd.push('--memory-budget', String(opt.memoryBudget));
      cmd.push(input, outDir);
      return [{ cmd, label: 'splats → 3D Tiles' }];
    },
  },
  {
    id: 'gsl-build-sog',
    name: 'Gaussian Splat Lite build-sog',
    kind: 'splat',
    favorite: true,
    summary: 'A splat PLY or SPZ to a streamed SOG v3 with levels of detail made by merging splats, not decimating them: William Liu\'s tiler, from the splat library this viewer uses. CPU only, bounded memory, keeps up to SH4.',
    homepage: 'https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite/blob/main/docs/BuildSog.md',
    licence: 'Apache-2.0',
    inputs: ['ply', 'spz'],
    ply: 'splats',
    output: { format: 'sog', path: (ctx) => path.join(ctx.outDir, 'lod-meta.json'), label: 'streamed SOG (lod-meta.json)' },
    provide: { bundled: { package: 'gaussian-splat-lite', script: 'bin/build-sog.js' } },
    options: [
      { key: 'maxSh', label: 'Spherical harmonics', type: 'enum', values: ['4', '3', '2', '1', '0'], default: '4', help: '--max-sh: the highest degree kept, limited by the input. 0 is base colour only.' },
      { key: 'lodFactor', label: 'Reduction per level', type: 'number', min: 1.05, max: 16, default: 2, help: '--lod-factor: each coarser level has about this many times fewer splats, until the scene fits the root budget. Smaller makes more levels and a larger output.' },
      { key: 'lodDensity', label: 'Keep relative density', type: 'number', min: 0, max: 1, default: 0.4, help: '--lod-density: low merges the smallest splats first; high keeps more detail where the scene is dense.' },
      { key: 'chunkCount', label: 'Splats per chunk (thousands)', type: 'int', min: 1, max: 4096, default: 256, advanced: true, help: '--lod-chunk-count, in K (1 K = 1024).' },
      { key: 'regionSplats', label: 'Splats per region (thousands)', type: 'int', min: 1, max: 4096, default: 8, advanced: true, help: '--region-splats: the most a spatial region holds across all levels, in K.' },
      { key: 'rootSplats', label: 'Coarsest level (thousands)', type: 'int', min: 1, max: 65536, default: 256, advanced: true, help: '--root-splats: the coarsest level holds at most this many, in K.' },
      { key: 'within', label: 'Keep inside a sphere', type: 'text', numbers: true, default: '', placeholder: 'x,y,z,radius', advanced: true, help: '--within-dist: keep splat centres inside this sphere, in the input\'s coordinates. Removes far floaters and sky.' },
      { key: 'memory', label: 'Memory (GB)', type: 'number', min: 1, max: 1024, default: 4, advanced: true, help: '--memory-budget: a target, not a hard limit. Lower is slower and uses more temporary disk.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, opt } = ctx;
      // it refuses to overwrite lod-meta.json and chunks/, which is fine: a run gets its own output folder
      const cmd = [...exe, input, '-o', outDir, '--temp-dir', tmpDir, '--max-sh', String(opt.maxSh), '--lod-factor', String(opt.lodFactor), '--lod-density', String(opt.lodDensity)];
      if (opt.chunkCount !== 256) cmd.push('--lod-chunk-count', String(opt.chunkCount));
      if (opt.regionSplats !== 8) cmd.push('--region-splats', String(opt.regionSplats));
      if (opt.rootSplats !== 256) cmd.push('--root-splats', String(opt.rootSplats));
      if (opt.within) cmd.push('--within-dist', String(opt.within).replace(/\s+/g, ''));
      if (opt.memory !== 4) cmd.push('--memory-budget', String(opt.memory));
      return [{ cmd, label: 'splats → streamed SOG' }];
    },
  },
  {
    id: 'gsl-build-rad',
    name: 'Gaussian Splat Lite build-rad',
    kind: 'splat',
    summary: 'A splat PLY or SPZ to a .RAD file with a level-of-detail tree, the format SparkJS streams, in JavaScript: no Rust build, unlike Spark\'s own build-lod. William Liu\'s tiler, CPU only.',
    homepage: 'https://github.com/WilliamLiu-1997/Gaussian-Splat-Lite',
    licence: 'Apache-2.0',
    inputs: ['ply', 'spz'],
    ply: 'splats',
    output: { format: 'rad', path: (ctx) => path.join(ctx.outDir, `${ctx.name}-lod.rad`), label: 'RAD (.rad)' },
    provide: { bundled: { package: 'gaussian-splat-lite', script: 'bin/build-rad.js' } },
    options: [
      { key: 'lodBase', label: 'Level spacing', type: 'number', min: 1.1, max: 16, default: 1.75, help: '--lod-base: the size ratio between levels. 1.75 is the tool\'s and Spark\'s default.' },
      { key: 'maxSh', label: 'Spherical harmonics', type: 'enum', values: ['3', '2', '1', '0'], default: '3', help: '--max-sh: the highest degree kept.' },
      { key: 'within', label: 'Keep inside a sphere', type: 'text', numbers: true, default: '', placeholder: 'x,y,z,radius', advanced: true, help: '--within-dist: keep splat centres inside this sphere, in the input\'s coordinates.' },
      { key: 'chunked', label: 'Chunked .rad', type: 'bool', default: false, advanced: true, help: '--rad-chunked: a .rad header and separate .radc files.' },
      { key: 'memory', label: 'Memory (GB)', type: 'number', min: 1, max: 1024, default: 4, advanced: true, help: '--memory-budget: a target, not a hard limit.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, name, opt } = ctx;
      const cmd = [...exe, input, '-o', path.join(outDir, `${name}-lod.rad`), '--temp-dir', tmpDir, '--lod-base', String(opt.lodBase), '--max-sh', String(opt.maxSh)];
      if (opt.within) cmd.push('--within-dist', String(opt.within).replace(/\s+/g, ''));
      if (opt.chunked) cmd.push('--rad-chunked');
      if (opt.memory !== 4) cmd.push('--memory-budget', String(opt.memory));
      return [{ cmd, label: 'splats → RAD' }];
    },
  },
  {
    id: 'spark-build-lod',
    name: 'Spark build-lod',
    kind: 'splat',
    summary: 'A splat PLY (compressed or not), SPZ, .splat or .ksplat to a .RAD file with Spark\'s level-of-detail tree, the format SparkJS streams. Published as Rust source only: built once here, a few minutes, with the machine\'s Rust toolchain or one fetched for the build.',
    homepage: 'https://sparkjs.dev/docs/lod-getting-started/',
    licence: 'MIT',
    inputs: ['ply', 'spz', 'splat', 'ksplat'],
    ply: 'splats',
    output: { format: 'rad', path: (ctx) => path.join(ctx.outDir, `${ctx.name}-lod.rad`), label: 'RAD (.rad)' },
    provide: {
      env: 'SPARK_BUILD_LOD_BIN', path: ['build-lod'],
      cargo: {
        version: '2.4.0',
        url: 'https://github.com/sparkjsdev/spark/archive/refs/tags/v2.4.0.zip',
        sha256: '90e0c1e853c8f49ae3993ebb14e09c67909c98d962fecf57ac54823b148c3225', bytes: 6837524,
        manifest: 'rust/build-lod/Cargo.toml', bin: 'build-lod',
      },
    },
    options: [
      { key: 'method', label: 'Method', type: 'enum', values: ['quality', 'quick'], default: 'quality', help: '--quality (bhatt-lod, base 1.75, the default) or --quick (tiny-lod, base 1.5).' },
      { key: 'maxSh', label: 'Spherical harmonics', type: 'enum', values: ['3', '2', '1', '0'], default: '3', help: '--max-sh: the highest degree kept. 3 is the tool\'s default.' },
      { key: 'encoding', label: 'Splat encoding', type: 'enum', values: ['gsplat', 'csplat'], default: 'gsplat', advanced: true, help: '--gsplat (higher precision, the default) or --csplat (compact).' },
      { key: 'clusterSh', label: 'Cluster the harmonics', type: 'bool', default: false, advanced: true, help: '--cluster-sh: a codebook of at most 64 K coefficient sets, on the GPU: a much smaller file.' },
      { key: 'skipValidate', label: 'Skip validation', type: 'bool', default: false, advanced: true, help: '--skip-validate: go on when the input holds invalid splats.' },
    ],
    steps(ctx) {
      const { exe, input, outDir, tmpDir, name, ext, opt } = ctx;
      // build-lod writes <name>-lod.rad beside its input: it is given a copy in the scratch folder
      const copy = path.join(tmpDir, `${name}.${ext}`);
      const cmd = [...exe, opt.method === 'quick' ? '--quick' : '--quality', `--max-sh=${opt.maxSh}`, opt.encoding === 'csplat' ? '--csplat' : '--gsplat'];
      if (opt.clusterSh) cmd.push('--cluster-sh');
      if (opt.skipValidate) cmd.push('--skip-validate');
      cmd.push(copy);
      return [
        { copy: [input, copy], label: 'copy the input to the scratch folder' },
        { cmd, label: 'splats → RAD' },
        { move: [path.join(tmpDir, `${name}-lod.rad`), path.join(outDir, `${name}-lod.rad`)], label: 'keep the .rad' },
      ];
    },
  },
  {
    // Beta, behind a switch in the desktop app's Settings. Up to four programs run in turn: PDAL to classify (when asked),
    // lasindex (a .lax beside each LAS/LAZ that has none), Roofer, streamed through roofer-stream.js, then our CityJSON reader.
    id: 'roofer',
    name: 'Roofer buildings',
    kind: 'buildings',
    beta: true,
    summary: 'Building models (LoD 1.2, 1.3 or 2.2) reconstructed from a point cloud and building footprints, by 3DBAG\'s Roofer (TU Delft), then written as 3D Tiles by this app. The point cloud must be classified: ground 2, building 6. If it is not, turn on Classify first (needs PDAL) or classify it with another tool.',
    homepage: 'https://github.com/3DBAG/roofer',
    licence: 'GPL-3.0',
    inputs: ['las', 'laz', 'copc.laz'],   // a COPC too: IGN's LiDAR HD comes as one
    dir: true,
    output: tileset,
    provide: {
      env: 'ROOFER_BIN', path: ['roofer'],
      // optional: lasindex (downloaded with Roofer where it is published) makes each tile read only its part of the
      // point cloud; PDAL, found on the machine, is what "Classify first" runs
      helpers: ['lasindex', 'pdal'],
      // the archives hold bin/roofer and share/{gdal,proj}, which the step points GDAL and PROJ at.
      // 1.1.0-beta.2: streams each building to stdout as soon as it is done (`-`), and no longer hangs at the end of a run.
      download: {
        version: '1.1.0-beta.2',
        'win32-x64': {
          url: 'https://github.com/3DBAG/roofer/releases/download/v1.1.0-beta.2/roofer-windows-x86_64-v1.1.0-beta.2.zip',
          sha256: 'b56b6ac9dfbfbdf8d07aa2ae20a2b50d9143225ff39da4cdcb69ba13e93db394', bytes: 17001081, exe: 'bin/roofer.exe',
        },
        'linux-x64': {
          url: 'https://github.com/3DBAG/roofer/releases/download/v1.1.0-beta.2/roofer-linux-x86_64-v1.1.0-beta.2.tar.gz',
          sha256: 'd9535d349c20ec87e2b7525e9bbe48b84a5913d67c65e77005a855eecb1b17a1', bytes: 25409104, exe: 'bin/roofer',
        },
        'darwin-arm64': {
          url: 'https://github.com/3DBAG/roofer/releases/download/v1.1.0-beta.2/roofer-macOS-arm64-v1.1.0-beta.2.tar.gz',
          sha256: '32e4acc6734a128baa6021c1f230b9500f9cfcf9615e999f1b5aa4d1cbaffe5a', bytes: 19702478, exe: 'bin/roofer',
        },
      },
    },
    options: [
      { key: 'footprints', label: 'Footprints', type: 'file', accept: ['gpkg', 'geojson', 'json', 'shp', 'fgb'], default: '', required: true, placeholder: 'C:\\data\\buildings.gpkg', help: 'The building outlines: a GeoPackage, GeoJSON or Shapefile, in the CRS of the point cloud. Roofer makes one model per outline.' },
      { key: 'classify', label: 'Classify first', type: 'bool', default: false, help: 'For a point cloud without ground (2) and building (6) classes. PDAL finds the ground (SMRF), then marks as building the flat surfaces 2 m or more above it. Needs PDAL (QGIS ships it). Slower, and rougher than a real classification.' },
      { key: 'lod', label: 'Level of detail', type: 'enum', values: ['2.2', '1.3', '1.2'], default: '2.2', help: 'LoD 2.2: roof shapes. 1.3: flat roof parts at their heights. 1.2: one flat block per building.' },
      { key: 'srs', label: 'CRS', type: 'crs', accepts: ['epsg', 'proj4', 'wkt'], default: '', placeholder: 'from the files', help: '--srs: the CRS of the point cloud and the footprints, when the files do not say.' },
      { key: 'tileSize', label: 'Tile size (m)', type: 'number', min: 100, max: 10000, default: 1000, advanced: true, help: '--tilesize: Roofer works one square at a time. The 3D Tiles tiles are squares of the same size. Default 1 km, Roofer\'s own.' },
      { key: 'index', label: 'Index the point cloud', type: 'bool', default: true, advanced: true, help: 'Writes a .lax index next to each LAS or LAZ that has none (lasindex, LAStools\' open-source part). Each tile then reads only its part of the file. Not for COPC files.' },
      { key: 'seaLevel', label: 'Heights above sea level', type: 'bool', default: true, advanced: true, help: 'The point cloud\'s heights are above sea level (NAP, NGF…), as most national LiDAR: they are lifted by the EGM96 geoid height. Off: they are ellipsoidal already.' },
      { key: 'complexity', label: 'Complexity', type: 'number', min: 0, max: 1, default: 0.888, advanced: true, help: '--complexity-factor: higher keeps more roof detail.' },
      { key: 'buildingClass', label: 'Building class', type: 'int', min: 0, max: 255, default: 6, advanced: true, help: '--bld-class: the LAS class of building points.' },
      { key: 'groundClass', label: 'Ground class', type: 'int', min: 0, max: 255, default: 2, advanced: true, help: '--grnd-class: the LAS class of ground points.' },
      { key: 'idAttribute', label: 'ID attribute', type: 'text', default: '', advanced: true, placeholder: 'none', help: '--id-attribute: the footprint attribute that names each building.' },
      { key: 'jobs', label: 'Threads', type: 'int', threads: true, min: 1, max: 256, default: '', advanced: true, placeholder: 'all cores', help: '--jobs: empty leaves the tool\'s default, every core.' },
    ],
    steps(ctx) {
      const { exe, input, isDir, outDir, tmpDir, opt, helpers = {}, notes = [] } = ctx;
      const cityjson = path.join(outDir, 'cityjson'), share = path.join(path.dirname(exe[0]), '..', 'share');
      const steps = [];
      // the LAS/LAZ files Roofer reads: the input, or those of the folder (Roofer does not look into subfolders)
      let files = isDir ? fs.readdirSync(input).filter((f) => /\.la[sz]$/i.test(f)).sort().map((f) => path.join(input, f)) : [input];
      let pointcloud = input;
      if (opt.classify) {
        if (!helpers.pdal) throw new Error('Classify first needs PDAL: install QGIS (it ships PDAL), or put pdal on PATH');
        const dir = path.join(tmpDir, 'classified'), pipeline = path.join(dir, 'classify.json');
        steps.push({ write: [pipeline, JSON.stringify(classifyPipeline(opt), null, 1)], label: 'the classification pipeline' });
        const out = files.map((f) => path.join(dir, `${path.basename(f).replace(/(\.copc)?\.la[sz]$/i, '')}.laz`));
        files.forEach((f, i) => steps.push({ cmd: [...helpers.pdal.exe, 'pipeline', pipeline, `--readers.las.filename=${f}`, `--writers.las.filename=${out[i]}`],
          label: `PDAL: classify ground and buildings${files.length > 1 ? ` (${i + 1}/${files.length})` : ''}`, ...(helpers.pdal.env ? { env: helpers.pdal.env } : {}) }));
        files = out; pointcloud = isDir ? dir : out[0];
      }
      if (opt.index) {
        // COPC files are left alone: their points are in octree order, which a quadtree index does not help Roofer read
        const todo = opt.classify ? files : files.filter((f) => !/\.copc\.laz$/i.test(f) && !fs.existsSync(f.replace(/\.la[sz]$/i, '.lax')));
        if (todo.length && !helpers.lasindex) notes.push('lasindex is not on this machine: each tile reads the whole point cloud (slower, same result).');
        else if (todo.length) {
          const list = path.join(tmpDir, 'lasindex-files.txt');
          steps.push({ write: [list, todo.join('\n') + '\n'], label: 'the files to index' });
          // optional: a read-only folder only makes the run slower
          steps.push({ cmd: [...helpers.lasindex.exe, '-lof', list, ...(todo.length > 1 ? ['-cores', String(Math.min(4, todo.length))] : [])],
            label: `lasindex: a .lax next to ${todo.length === 1 ? 'the point cloud' : `${todo.length} files`}`, optional: true });
        }
      }
      const roofer = [...exe, '--tiling', '--complexity-factor', String(opt.complexity), '--bld-class', String(opt.buildingClass), '--grnd-class', String(opt.groundClass)];
      if (opt.classify && (opt.buildingClass !== 6 || opt.groundClass !== 2)) throw new Error('Classify first writes classes 2 and 6: leave the class options at their defaults');
      if (opt.tileSize !== 1000) roofer.push('--tilesize', String(opt.tileSize), String(opt.tileSize));
      if (opt.lod === '1.2') roofer.push('--lod12', '--no-lod22');
      if (opt.lod === '1.3') roofer.push('--lod13', '--no-lod22');
      if (opt.srs) roofer.push('--srs', opt.srs);
      if (opt.idAttribute) roofer.push('--id-attribute', opt.idAttribute);
      if (opt.jobs !== '') roofer.push('-j', String(opt.jobs));
      roofer.push(pointcloud, opt.footprints, '-');
      // Roofer streams each building as it is done; the wrapper files it into its tile and counts it for the progress bar
      const stream = [process.execPath, path.join(HERE, 'roofer-stream.js'), '--out', cityjson, '--tile-size', String(opt.tileSize), '--', ...roofer];
      const convert = [process.execPath, path.join(HERE, 'cityjson-to-3dtiles.js'), cityjson, outDir, '--lod', opt.lod];
      if (opt.srs) convert.push('--crs', opt.srs);
      if (!opt.seaLevel) convert.push('--ellipsoidal');
      // a downloaded Roofer reads the GDAL and PROJ data it ships with, not another install's (QGIS sets PROJ_LIB);
      // it writes roofer.log.json where it runs: in the scratch folder, removed after the run
      const env = fs.existsSync(path.join(share, 'proj')) ? { PROJ_DATA: path.join(share, 'proj'), PROJ_LIB: path.join(share, 'proj'), GDAL_DATA: path.join(share, 'gdal') } : undefined;
      steps.push({ cmd: stream, label: 'Roofer: point cloud + footprints → buildings', cwd: tmpDir, ...(env ? { env } : {}) });
      steps.push({ cmd: convert, label: 'buildings → 3D Tiles' });
      return steps;
    },
  },
];

export const toolById = (id) => TOOLS.find((t) => t.id === id) ?? null;
