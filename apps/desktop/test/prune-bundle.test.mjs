// What prepare-bundle.mjs takes out of node_modules, on a small copy of the packages' layout: node --test apps/desktop/test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dead, prune } from '../scripts/prune-bundle.mjs';

const FILES = [
  'webgpu/index.js', ...['darwin-universal', 'linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64'].map((p) => `webgpu/dist/${p}/dawn.node`),
  'better-sqlite3/lib/binding.js', 'better-sqlite3/deps/sqlite3.c',
  ...['darwin-arm64', 'linux-arm64', 'linux-x64', 'linuxmusl-arm64', 'linuxmusl-x64', 'win32-x64'].map((p) => `better-sqlite3/prebuilds/${p}.node`),
  'sharp/vendor/8/any/versions.json', 'sharp/vendor/8/any/include/vips.h', 'sharp/vendor/8/any/lib/libvips',
];
/** A bundle's node_modules: files (with their text, if an object), and the repo's packages beside it ('../packages/…'). */
function tree(t, files = FILES) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-')), dir = path.join(root, 'node_modules');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [f, text] of Array.isArray(files) ? files.map((f) => [f, 'x']) : Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const left = (dir, sub) => fs.readdirSync(path.join(dir, sub)).sort();

for (const [platform, arch, gpu, sqlite] of [
  ['win32', 'x64', 'win32-x64', ['win32-x64.node']],
  ['linux', 'x64', 'linux-x64', ['linux-x64.node', 'linuxmusl-x64.node']],
  ['linux', 'arm64', 'linux-arm64', ['linux-arm64.node', 'linuxmusl-arm64.node']],
  ['darwin', 'arm64', 'darwin-universal', ['darwin-arm64.node']],
]) test(`${platform}-${arch} keeps its own binaries only`, (t) => {
  const dir = tree(t);
  const by = prune(dir, { platform, arch });
  assert.deepEqual(left(dir, 'webgpu/dist'), [gpu]);
  assert.deepEqual(left(dir, 'better-sqlite3/prebuilds'), sqlite);
  assert.deepEqual(left(dir, 'sharp/vendor/8/any'), ['lib', 'versions.json'], 'without the DLLs beside sharp.node, vendor/lib is the only copy');
  assert.ok(!fs.existsSync(path.join(dir, 'better-sqlite3/deps')));
  assert.equal(by['WebGPU of other platforms'].files, 4);
  assert.deepEqual(dead(dir, { platform, arch }), []);
});

test('sharp: the second copy of the DLLs goes on Windows only', (t) => {
  const files = [...FILES, 'sharp/build/Release/libvips-42.dll'];
  const win = tree(t, files), linux = tree(t, files);
  prune(win, { platform: 'win32', arch: 'x64' }); prune(linux, { platform: 'linux', arch: 'x64' });
  assert.deepEqual(left(win, 'sharp/vendor/8/any'), ['versions.json']);
  assert.deepEqual(left(linux, 'sharp/vendor/8/any'), ['lib', 'versions.json']);
});

test('a package without this platform\'s binary is left whole', (t) => {
  const dir = tree(t);
  prune(dir, { platform: 'win32', arch: 'ia32' });
  assert.equal(left(dir, 'webgpu/dist').length, 5);
  assert.equal(left(dir, 'better-sqlite3/prebuilds').length, 6);
});

// ── the parts nothing loads, whatever the platform ──
const pkg = (name, dependencies = {}) => JSON.stringify({ name, dependencies: Object.fromEntries(Object.keys(dependencies).map((d) => [d, '1'])) });
const deps = (...names) => Object.fromEntries(names.map((n) => [n, '1']));
/** The packages the rules name, as the bundle lays them out: `keep` is loaded, `drop` is not. */
const KEEP = {
  '3d-tiles-tools/package.json': pkg('3d-tiles-tools', deps('cesium', 'better-sqlite3')),
  'cesium/package.json': pkg('cesium', deps('@cesium/engine', '@cesium/widgets')), 'cesium/index.cjs': '', 'cesium/LICENSE.md': '',
  'cesium/Build/package.json': '{}', 'cesium/Build/Cesium/index.cjs': '', 'cesium/Build/CesiumUnminified/index.cjs': '',
  'three/package.json': pkg('three'), 'three/examples/jsm/libs/basis/basis_transcoder.js': '', 'three/examples/jsm/libs/basis/basis_transcoder.wasm': '',
  '3dgs-ply-3dtiles-converter/package.json': pkg('3dgs-ply-3dtiles-converter', deps('3dtiles-inspector')), '3dgs-ply-3dtiles-converter/bin/cli.js': '', '3dgs-ply-3dtiles-converter/src/index.js': '',
  'gaussian-splat-lite/package.json': pkg('gaussian-splat-lite', deps('three')), 'gaussian-splat-lite/bin/build-sog.js': '',
  '@playcanvas/splat-transform/package.json': pkg('@playcanvas/splat-transform', deps('playcanvas')),
  '@playcanvas/splat-transform/dist/index.mjs': "import('./spz-A.js')", '@playcanvas/splat-transform/dist/cli.mjs': "import('./spz-A.js')", '@playcanvas/splat-transform/dist/worker.mjs': '', '@playcanvas/splat-transform/dist/spz-A.js': '',
  'playcanvas/package.json': pkg('playcanvas', deps('canvas')), 'playcanvas/build/playcanvas/src/index.js': '',
  'sql.js/package.json': pkg('sql.js'), 'sql.js/dist/sql-wasm.js': '', 'sql.js/dist/sql-wasm.wasm': '',
  '@journeyapps/wa-sqlite/package.json': pkg('@journeyapps/wa-sqlite'), '@journeyapps/wa-sqlite/dist/wa-sqlite-async.mjs': '', '@journeyapps/wa-sqlite/dist/wa-sqlite-async.wasm': '',
  ...Object.fromEntries(['FacadeVFS', 'VFS', 'sqlite-api', 'sqlite-constants'].map((f) => [`@journeyapps/wa-sqlite/src/${f}.js`, ''])),
  '@loaders.gl/textures/package.json': pkg('@loaders.gl/textures', deps('texture-compressor')), '@loaders.gl/textures/dist/index.js': "export * from './lib/compress-on-worker.js'; export * from './compress-on-worker.js'", '@loaders.gl/textures/dist/compress-on-worker.js': '',
};
const DROP = [
  'cesium/Source/Cesium.js', 'cesium/Build/Cesium/Cesium.js', 'cesium/Build/Cesium/Assets/sky.jpg', '@cesium/engine/index.js', '@cesium/widgets/index.js',
  'three/build/three.module.js', 'three/examples/jsm/libs/basis/README.md', '@sparkjsdev/spark/dist/spark.module.js', '3dtiles-inspector/index.js', 'canvas/build/Release/canvas.node',
  '3dgs-ply-3dtiles-converter/browser/index.bundle.mjs', 'gaussian-splat-lite/dist/gaussian-splat-lite.cjs',
  '@playcanvas/splat-transform/dist/index.cjs', '@playcanvas/splat-transform/dist/spz-B.js', 'playcanvas/build/playcanvas.js', 'playcanvas/build/playcanvas.dbg/src/index.js',
  'sql.js/dist/sql-asm.js', 'sql.js/dist/sql-wasm-debug.wasm', '@journeyapps/wa-sqlite/dist/wa-sqlite.mjs', '@journeyapps/wa-sqlite/src/examples/IDB.js',
  '@loaders.gl/textures/src/index.ts', '@loaders.gl/textures/dist/dist.min.js', '@loaders.gl/textures/dist/basis-worker.js', '@loaders.gl/textures/dist/libs/basis.wasm', 'texture-compressor/bin/win32/crunch.exe',
];
const REPO = {
  '../packages/core/package.json': pkg('3dtiles-convert-core', deps('three')), '../packages/core/a.js': "require.resolve('three/examples/jsm/libs/basis/basis_transcoder.js')",
  '../packages/tile-server/package.json': pkg('tile-server', deps('@journeyapps/wa-sqlite')), '../packages/tile-server/a.js': "import * as s from '@journeyapps/wa-sqlite';",
  '../packages/convert/package.json': pkg('3dtiles-convert', deps('sql.js')), '../packages/convert/a.js': "await import('sql.js')",
  '../packages/rad/package.json': pkg('rad-to-3dtiles', deps('@sparkjsdev/spark')),
  '../packages/tilers/package.json': pkg('3dtiled-tilers', deps('gaussian-splat-lite', '3dgs-ply-3dtiles-converter', '@playcanvas/splat-transform')),
};
const bundle = (t, more = {}) => tree(t, { ...KEEP, ...Object.fromEntries(DROP.map((f) => [f, ''])), ...REPO, ...more });
const there = (dir, files) => files.filter((f) => fs.existsSync(path.join(dir, f)));
const of = (name) => DROP.filter((f) => f.startsWith(`${name}/`));

for (const platform of ['win32', 'linux', 'darwin']) test(`what nothing loads goes, what is loaded stays (${platform})`, (t) => {
  const dir = bundle(t);
  prune(dir, { platform, arch: 'arm64' });
  assert.deepEqual(there(dir, DROP), []);
  assert.deepEqual(there(dir, Object.keys(KEEP)), Object.keys(KEEP));
});

test('a package another one starts to depend on is left whole', (t) => {
  const dir = bundle(t, { 'new/package.json': pkg('new', deps('cesium', 'canvas', 'three', 'sql.js', '3dtiles-inspector')) });
  prune(dir);
  for (const n of ['cesium', 'canvas', 'three', 'sql.js', '3dtiles-inspector', '@cesium/engine']) assert.deepEqual(there(dir, of(n)), of(n), n);
  assert.deepEqual(there(dir, of('@sparkjsdev/spark')), []);
});

test('a package the repo imports in another way is left whole', (t) => {
  const dir = bundle(t, { '../packages/core/b.js': "import * as THREE from 'three';\nimport { x } from '@sparkjsdev/spark';\nimport { y } from '@loaders.gl/textures';\nimport z from '@journeyapps/wa-sqlite/dist/wa-sqlite.mjs';" });
  prune(dir);
  for (const n of ['three', '@sparkjsdev/spark', '@loaders.gl/textures', 'texture-compressor', '@journeyapps/wa-sqlite']) assert.deepEqual(there(dir, of(n)), of(n), n);
});

test('a package whose loaded files moved is left whole', (t) => {
  const dir = bundle(t);
  for (const f of ['cesium/Build/Cesium/index.cjs', 'sql.js/dist/sql-wasm.js', '@playcanvas/splat-transform/dist/worker.mjs']) fs.rmSync(path.join(dir, f));
  prune(dir);
  for (const n of ['cesium', 'sql.js', '@playcanvas/splat-transform', 'playcanvas']) assert.deepEqual(there(dir, of(n)), of(n), n);
});

test("3d-tiles-tools' better-sqlite3 goes only when it has no compiled module and the other one does", (t) => {
  const old = '3d-tiles-tools/node_modules/better-sqlite3', at = { platform: 'linux', arch: 'x64' };
  const gone = (more) => { const dir = bundle(t, { [`${old}/package.json`]: pkg('better-sqlite3'), ...more }); prune(dir, at); return !fs.existsSync(path.join(dir, old)); };
  const hoisted = { 'better-sqlite3/prebuilds/linux-x64.node': '' };
  assert.equal(gone(hoisted), true);
  assert.equal(gone({ ...hoisted, [`${old}/build/Release/better_sqlite3.node`]: '' }), false, 'it has its module');
  assert.equal(gone({ 'better-sqlite3/prebuilds/win32-x64.node': '' }), false, 'nothing to fall back on');
});
