/**
 * Takes out of the bundled node_modules what the app can never load (prepare-bundle.mjs). Every rule names one package
 * and says why the rest of it is out of reach. apps/desktop/README.md lists what is left and what it would take.
 * Each update reads, writes and checks every file of the app, so fewer files make updates faster too.
 *
 * A rule runs only while what it rests on holds, and leaves the package whole otherwise:
 * - the files it keeps are there (a package may change its layout);
 * - only the packages it names declare the dependency (another one may start to use it);
 * - packages/ and scripts/ import nothing else of it.
 */
import fs from 'node:fs';
import path from 'node:path';

const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };

/** Dependency → names of the packages that declare it, in node_modules (nested ones too) and in the repo's packages/. */
function dependents(modules) {
  const by = new Map();
  const read = (dir) => {
    const pkg = json(path.join(dir, 'package.json'));
    for (const d of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies })) by.set(d, (by.get(d) ?? new Set()).add(pkg.name));
    readAll(path.join(dir, 'node_modules'));
  };
  const readAll = (dir) => { for (const n of list(dir)) for (const m of n.startsWith('@') ? list(path.join(dir, n)).map((x) => `${n}/${x}`) : [n]) read(path.join(dir, m)); };
  readAll(modules);
  for (const n of list(path.join(modules, '../packages'))) read(path.join(modules, '../packages', n));
  return by;
}

/** Every package specifier the repo's own code imports, requires or resolves ('three/examples/…'). */
function imports(modules) {
  const found = new Set();
  (function walk(dir) {
    for (const n of list(dir)) {
      const p = path.join(dir, n);
      if (n === 'node_modules') continue;
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.[cm]?js$/.test(n)) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?:\bfrom|\bimport|\brequire(?:\.resolve)?|\bresolve)\s*\(?\s*['"]([@\w][^'"\s]*)['"]/g)) found.add(m[1]);
    }
  })(path.join(modules, '../packages'));
  for (const n of list(path.join(modules, '../scripts'))) if (/\.mjs$/.test(n)) for (const m of fs.readFileSync(path.join(modules, '../scripts', n), 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"]([@\w][^'"\s]*)['"]/g)) found.add(m[1]);
  return [...found];
}

/** Paths to delete, relative to `modules`, each with its reason. */
export function dead(modules, { platform = process.platform, arch = process.arch } = {}) {
  const found = [];
  const add = (rel, why) => { if (fs.existsSync(path.join(modules, rel))) found.push({ rel, why }); };
  /** In `dir`, everything but `keep`, if all of `keep` is there. */
  const others = (dir, keep, why, only = () => true) => {
    const names = list(path.join(modules, dir));
    if (keep.every((k) => names.includes(k))) for (const n of names) if (!keep.includes(n) && only(n)) add(`${dir}/${n}`, why);
  };

  const by = dependents(modules), imported = imports(modules);
  /** Only `owners` declare the package, and the repo's code imports nothing of it but `specifiers`. */
  const only = (name, owners, specifiers = []) => [...(by.get(name) ?? [])].every((o) => owners.includes(o))
    && imported.every((s) => (s !== name && !s.startsWith(`${name}/`)) || specifiers.includes(s));
  /** A package nothing loads. */
  const unused = (name, owners, why) => { if (only(name, owners)) add(name, why); };
  /** A package of which only `files` (or folders) are loaded; its package.json, licences and nested packages stay. */
  const just = (name, owners, specifiers, files, why) => {
    if (!only(name, owners, specifiers) || !files.every((f) => fs.existsSync(path.join(modules, name, f)))) return;
    (function walk(rel) {
      for (const n of list(path.join(modules, name, rel))) {
        const p = rel ? `${rel}/${n}` : n;
        if (files.includes(p) || (!rel && /^(package\.json|node_modules|licen[sc]e.*|notice.*|thirdparty.*|authors)$/i.test(n))) continue;
        if (files.some((f) => f.startsWith(`${p}/`))) walk(p); else add(`${name}/${p}`, why);
      }
    })('');
  };

  // index.js loads dist/<platform>-<arch>/dawn.node (`universal` on macOS) and nothing else from dist
  others('webgpu/dist', [`${platform}-${platform === 'darwin' ? 'universal' : arch}`], 'WebGPU of other platforms', (n) => /^(darwin|linux|win32)-/.test(n));
  // lib/binding.js loads prebuilds/<platform>-<arch>.node, or linuxmusl-<arch>.node on a musl Linux
  others('better-sqlite3/prebuilds', platform === 'linux' ? [`linux-${arch}.node`, `linuxmusl-${arch}.node`] : [`${platform}-${arch}.node`], 'SQLite of other platforms', (n) => n.endsWith('.node'));

  // C and C++ sources and headers, read by node-gyp only: the bundle carries the compiled modules
  for (const dir of ['better-sqlite3/deps', 'better-sqlite3/src', 'sharp/src']) add(dir, 'C++ sources');
  // 3d-tiles-tools brings an older better-sqlite3, which pnpm leaves uncompiled (package.json, onlyBuiltDependencies): it
  // cannot open a .3dtiles. Without that copy Node finds the one above, whose calls it uses are the same.
  const old = '3d-tiles-tools/node_modules/better-sqlite3';
  if (!fs.existsSync(path.join(modules, old, 'build/Release/better_sqlite3.node')) && fs.existsSync(path.join(modules, `better-sqlite3/prebuilds/${platform}-${arch}.node`))) add(old, 'SQLite without its compiled module');

  for (const v of list(path.join(modules, 'sharp/vendor'))) for (const p of list(path.join(modules, 'sharp/vendor', v))) {
    add(`sharp/vendor/${v}/${p}/include`, 'C++ headers');
    // On Windows the install step copies the DLLs beside sharp.node, where Windows looks for them. On Linux and macOS
    // sharp.node reads them from here.
    if (platform === 'win32' && fs.existsSync(path.join(modules, 'sharp/build/Release/libvips-42.dll'))) add(`sharp/vendor/${v}/${p}/lib`, 'second copy of the DLLs');
  }

  // CesiumJS: 3d-tiles-tools and gltf-pipeline `require('cesium')` for its maths, which is index.cjs and one of two
  // self-contained files (the minified one when NODE_ENV=production). The viewer part, its data and @cesium/engine are
  // for `import`, which nothing in the bundle does.
  if (only('cesium', ['3d-tiles-tools', 'gltf-pipeline'])) {
    just('cesium', ['3d-tiles-tools', 'gltf-pipeline'], [], ['index.cjs', 'Build/package.json', 'Build/Cesium/index.cjs', 'Build/CesiumUnminified/index.cjs'], 'CesiumJS for browsers');
    const engine = Object.keys(json(path.join(modules, '@cesium/engine/package.json')).dependencies ?? {});
    for (const d of ['@cesium/widgets', '@cesium/engine']) unused(d, ['cesium', '@cesium/widgets'], 'CesiumJS for browsers');
    for (const d of [...engine, 'nosleep.js']) unused(d, ['@cesium/engine', '@cesium/widgets'], 'CesiumJS for browsers');
  }
  // three: core/gltf-decompress.js reads the Basis transcoder in it; the splat tools run their own bin/, without three
  const basis = 'examples/jsm/libs/basis/basis_transcoder';
  just('three', ['3dtiles-convert-core', '3dtiles-inspector', '@sparkjsdev/spark', 'gaussian-splat-lite'], [`three/${basis}.js`], [`${basis}.js`, `${basis}.wasm`], 'three.js but its Basis transcoder');
  // the RAD reader is rad-to-3dtiles/vendor: spark is declared there, never imported
  unused('@sparkjsdev/spark', ['rad-to-3dtiles'], 'Spark, a splat renderer');
  // opened by 3dgs-ply-3dtiles-converter after a run, unless --no-open-inspector, which packages/tilers always passes
  unused('3dtiles-inspector', ['3dgs-ply-3dtiles-converter'], 'the inspector window of a tiler');
  just('3dgs-ply-3dtiles-converter', ['3dtiled-tilers'], [], ['bin', 'src'], 'browser builds of splat tools');
  just('gaussian-splat-lite', ['3dtiled-tilers'], [], ['bin'], 'browser builds of splat tools');
  // optional dependency for playcanvas's own tests
  unused('canvas', ['playcanvas'], 'canvas, for PlayCanvas tests');

  // Both packages are only `import`ed, so their `require` builds go, with the SPZ chunk only index.cjs names, then
  // playcanvas's, which only that index.cjs asks for. Its debug and profiler builds need a Node `--conditions`.
  const splat = '@playcanvas/splat-transform/dist', esm = ['index.mjs', 'cli.mjs', 'worker.mjs'].map((f) => path.join(modules, splat, f));
  if (esm.every((f) => fs.existsSync(f))) {
    const code = esm.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
    add(`${splat}/index.cjs`, 'CommonJS builds of PlayCanvas');
    for (const n of list(path.join(modules, splat))) if (/^spz-.*\.js$/.test(n) && !code.includes(n)) add(`${splat}/${n}`, 'CommonJS builds of PlayCanvas');
    just('playcanvas', ['@playcanvas/splat-transform'], [], ['build/playcanvas'], 'other builds of PlayCanvas');
  }

  just('sql.js', ['3dtiles-convert', 'tile-server'], ['sql.js'], ['dist/sql-wasm.js', 'dist/sql-wasm.wasm'], 'other builds of SQLite for WebAssembly');
  // tile-server/sqlite-http.js
  const wa = ['dist/wa-sqlite-async.mjs', 'dist/wa-sqlite-async.wasm', 'src/FacadeVFS.js', 'src/VFS.js'];
  just('@journeyapps/wa-sqlite', ['tile-server'], ['@journeyapps/wa-sqlite', ...wa.map((f) => `@journeyapps/wa-sqlite/${f}`)], [...wa, 'src/sqlite-api.js', 'src/sqlite-constants.js'], 'other builds of SQLite for WebAssembly');

  // loaders.gl: the repo's code takes its ZIP and SLPK readers, not its loaders. Those start the worker files and read
  // dist/libs (Basis, Draco, crunch) by name, and run texture-compressor through npx.
  if (imported.filter((s) => s.startsWith('@loaders.gl/')).every((s) => ['@loaders.gl/zip', '@loaders.gl/i3s'].includes(s))) {
    for (const n of list(path.join(modules, '@loaders.gl'))) {
      const dir = `@loaders.gl/${n}`;
      if (!fs.existsSync(path.join(modules, dir, 'dist/index.js'))) continue;
      for (const f of ['src', 'dist/dist.dev.js', 'dist/dist.min.js', 'dist/libs']) if (n !== 'polyfills') add(`${dir}/${f}`, 'loaders.gl workers and codecs');
      const index = fs.readFileSync(path.join(modules, dir, 'dist/index.js'), 'utf8');   // compress-on-worker.js is one of its modules
      for (const f of list(path.join(modules, dir, 'dist'))) if (/-worker(-node)?\.js$/.test(f) && !index.includes(`/${f}`)) add(`${dir}/dist/${f}`, 'loaders.gl workers and codecs');
    }
    unused('@loaders.gl/polyfills', ['i3s-to-3dtiles'], 'loaders.gl workers and codecs');
    unused('texture-compressor', ['@loaders.gl/textures'], 'loaders.gl workers and codecs');
  }
  return found;
}

/** Deletes them; returns the files and bytes gone, by reason. */
export function prune(modules, target) {
  const by = {};
  for (const { rel, why } of dead(modules, target)) {
    const p = path.join(modules, rel);
    const sum = (by[why] ??= { files: 0, bytes: 0 });
    (function count(q) {
      const s = fs.statSync(q);
      if (s.isDirectory()) for (const n of fs.readdirSync(q)) count(path.join(q, n));
      else { sum.files++; sum.bytes += s.size; }
    })(p);
    fs.rmSync(p, { recursive: true, force: true });
  }
  return by;
}
