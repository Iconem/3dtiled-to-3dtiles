// What prepare-bundle.mjs takes out of node_modules, on a small copy of the packages' layout: node --test apps/desktop/test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dead, prune } from '../scripts/prune-bundle.mjs';

const FILES = [
  'webgpu/index.js', ...['darwin-universal', 'linux-arm64', 'linux-x64', 'win32-arm64', 'win32-x64'].map((p) => `webgpu/dist/${p}/dawn.node`),
  'texture-compressor/bin/texture-compressor.js', ...['darwin', 'linux', 'win32'].map((p) => `texture-compressor/bin/${p}/crunch`),
  'better-sqlite3/lib/binding.js', 'better-sqlite3/deps/sqlite3.c',
  ...['darwin-arm64', 'linux-arm64', 'linux-x64', 'linuxmusl-arm64', 'linuxmusl-x64', 'win32-x64'].map((p) => `better-sqlite3/prebuilds/${p}.node`),
  'sharp/vendor/8/any/versions.json', 'sharp/vendor/8/any/include/vips.h', 'sharp/vendor/8/any/lib/libvips',
  'playcanvas/build/playcanvas/src/index.js', ...['.js', '.mjs', '.min.js', '.dbg.mjs', '.prf.js'].map((e) => `playcanvas/build/playcanvas${e}`), 'playcanvas/build/playcanvas.dbg/src/index.js',
];
function tree(t, files = FILES) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), 'x'); }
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
  assert.deepEqual(left(dir, 'texture-compressor/bin'), [platform, 'texture-compressor.js'].sort());
  assert.deepEqual(left(dir, 'better-sqlite3/prebuilds'), sqlite);
  assert.deepEqual(left(dir, 'playcanvas/build'), ['playcanvas', 'playcanvas.js']);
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

test("3d-tiles-tools' better-sqlite3 goes only when it has no compiled module and the other one does", (t) => {
  const old = '3d-tiles-tools/node_modules/better-sqlite3', hoisted = 'better-sqlite3/prebuilds/linux-x64.node';
  const gone = (files) => { const dir = tree(t, [`${old}/package.json`, ...files]); prune(dir, { platform: 'linux', arch: 'x64' }); return !fs.existsSync(path.join(dir, old)); };
  assert.equal(gone([hoisted]), true);
  assert.equal(gone([hoisted, `${old}/build/Release/better_sqlite3.node`]), false, 'it has its module');
  assert.equal(gone(['better-sqlite3/prebuilds/win32-x64.node']), false, 'nothing to fall back on');
});
