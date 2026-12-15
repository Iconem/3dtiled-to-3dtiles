/**
 * Takes out of the bundled node_modules what this platform's Node can never load (prepare-bundle.mjs). Every rule names
 * one package and says why the rest of it is out of reach. Whole packages stay: apps/desktop/README.md lists the next candidates.
 * Each update reads, writes and checks every file of the app, so fewer files make updates faster too.
 *
 * A rule that keeps one platform's binary runs only when that binary is there: a package that changes its layout is
 * then left whole rather than broken.
 */
import fs from 'node:fs';
import path from 'node:path';

const list = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);

/** Paths to delete, relative to `modules`, each with its reason. */
export function dead(modules, { platform = process.platform, arch = process.arch } = {}) {
  const found = [];
  const add = (rel, why) => { if (fs.existsSync(path.join(modules, rel))) found.push({ rel, why }); };
  /** In `dir`, everything but `keep`, if all of `keep` is there. */
  const others = (dir, keep, why, only = () => true) => {
    const names = list(path.join(modules, dir));
    if (keep.every((k) => names.includes(k))) for (const n of names) if (!keep.includes(n) && only(n)) add(`${dir}/${n}`, why);
  };

  // index.js loads dist/<platform>-<arch>/dawn.node (`universal` on macOS) and nothing else from dist
  others('webgpu/dist', [`${platform}-${platform === 'darwin' ? 'universal' : arch}`], 'WebGPU of other platforms', (n) => /^(darwin|linux|win32)-/.test(n));
  // dist/cli/lib/utilities.js runs the programs in bin/<os.platform()>
  others('texture-compressor/bin', [platform], 'texture tools of other platforms', (n) => ['darwin', 'linux', 'win32'].includes(n));
  add('texture-compressor/docs', 'documentation pictures');
  // lib/binding.js loads prebuilds/<platform>-<arch>.node, or linuxmusl-<arch>.node on a musl Linux
  others('better-sqlite3/prebuilds', platform === 'linux' ? [`linux-${arch}.node`, `linuxmusl-${arch}.node`] : [`${platform}-${arch}.node`], 'SQLite of other platforms', (n) => n.endsWith('.node'));

  // C and C++ sources and headers, read by node-gyp only: the bundle carries the compiled modules
  for (const dir of ['better-sqlite3/deps', 'better-sqlite3/src', '3d-tiles-tools/node_modules/better-sqlite3/deps', '3d-tiles-tools/node_modules/better-sqlite3/src', 'sharp/src', 'canvas/src']) add(dir, 'C++ sources');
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

  // package.json "exports": `import` gives build/playcanvas/src/index.js and `require` build/playcanvas.js. The others need
  // `playcanvas/debug`, `playcanvas/profiler`, `playcanvas/build/…` or a Node `--conditions`, which nothing in the bundle uses.
  others('playcanvas/build', ['playcanvas', 'playcanvas.js'], 'debug, profiler and minified builds', (n) => /^playcanvas\.(dbg|prf|min)(\.m?js)?$|^playcanvas\.mjs$/.test(n));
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
