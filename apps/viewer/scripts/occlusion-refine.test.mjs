// The verdicts and the wrapper of lib/occlusionRefine.ts, without a GPU (the ID pass itself is checked in the viewer,
// by measure-occlusion.mjs):
//
//   node --test apps/viewer/scripts/occlusion-refine.test.mjs
//
// Node 22.18 or later: it reads the TypeScript sources as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OcclusionJudge, OcclusionRefinePlugin, UNKNOWN, VISIBLE, OCCLUDED, KEEP, HIDDEN, WAITING, LOCKED } from '../src/lib/occlusionRefine.ts';
import { MapProjectionPlugin } from '../src/lib/mapProjection.ts';

// ── a renderer and tiles with just what the plugin reads ──────────────────────────────────────────────────────────
class FakeTiles {
  errorTarget = 16;
  frameCount = 0;
  listeners = new Map();
  camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };
  cameras = [this.camera];
  calculateTileViewError(tile, target) { target.inView = tile.inView ?? true; target.error = tile.raw; }
  preprocessNode() {}
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  dispatchEvent(e) { this.listeners.get(e.type)?.forEach((fn) => fn(e)); }
  /** A traversal, as the renderer runs it: parents before children, each tile's error once. */
  frame(visit) {
    this.dispatchEvent({ type: 'update-before' });
    this.frameCount++;
    const target = { inView: false, error: Infinity };
    const errorOf = (tile, used = true) => {
      // resetFrameState: last frame's flags are kept aside before the error is asked for
      tile.traversal ??= { used: false, lastFrameVisited: -1, inFrustum: true };
      tile.traversal.lastFrameVisited = this.frameCount;
      this.calculateTileViewError(tile, target);
      tile.traversal.used = used;
      tile.traversal.inFrustum = target.inView;
      return target.error;
    };
    visit(errorOf);
    this.dispatchEvent({ type: 'update-after' });
  }
  moveCamera(x) { this.camera.matrixWorld.elements[12] = x; }
}
function tile(parent = null, { raw = 100, renderable = true, refine = 'REPLACE', geometricError = 1 } = {}) {
  const t = { parent, children: [], raw, refine, geometricError, internal: { hasRenderableContent: renderable, hasUnrenderableContent: false }, engineData: { boundingVolume: { getSphere: (s) => { s.radius = 10; return s; } } } };
  parent?.children.push(t);
  return t;
}
const plugin = (options = {}) => new OcclusionRefinePlugin({ renderer: null, ...options });
/** A read in which `tiles` were drawn with these pixels. */
let passes = 0;
const read = (p, drawn, pixels) => p.onRead(++passes, drawn, pixels, { width: 8, height: 8, objects: drawn.length, passMs: 0, readMs: 0, decodeMs: 0, readFrames: 1 });

// ── the verdicts ──────────────────────────────────────────────────────────────────────────────────────────────────
test('one pixel makes a tile visible, three empty reads make it occluded', () => {
  const j = new OcclusionJudge(3, 1), a = tile();
  assert.equal(j.stateOf(a), UNKNOWN);
  j.judge(1, [a], [0]); assert.equal(j.stateOf(a), UNKNOWN);
  j.judge(2, [a], [0]); assert.equal(j.stateOf(a), UNKNOWN);
  j.judge(3, [a], [0]); assert.equal(j.stateOf(a), OCCLUDED);
  j.judge(4, [a], [1]); assert.equal(j.stateOf(a), VISIBLE);
  // one empty read does not undo it
  j.judge(5, [a], [0]); assert.equal(j.stateOf(a), VISIBLE);
  j.judge(6, [a], [0]); j.judge(7, [a], [0]); assert.equal(j.stateOf(a), OCCLUDED);
  assert.equal(j.flips, 2);
});

test('a tile is judged by all that is drawn below it', () => {
  const j = new OcclusionJudge(1, 1);
  // REPLACE: the parent is not drawn, its children are
  const parent = tile(), seen = tile(parent), hidden = tile(parent), deep = tile(hidden);
  j.judge(1, [seen, deep], [5, 0]);
  assert.equal(j.stateOf(parent), VISIBLE);
  assert.equal(j.stateOf(seen), VISIBLE);
  assert.equal(j.stateOf(hidden), OCCLUDED);
  assert.equal(j.stateOf(deep), OCCLUDED);
  // ADD: the parent is drawn with nothing showing, one child shows
  const add = tile(null, { refine: 'ADD' }), child = tile(add);
  j.judge(2, [add, child], [0, 3]);
  assert.equal(j.stateOf(add), VISIBLE);
  assert.equal(j.states.get(add).own, 0);
});

test('a tile nothing is drawn under any more has no verdict', () => {
  const j = new OcclusionJudge(1, 1), a = tile(), b = tile();
  j.judge(1, [a, b], [0, 0]);
  assert.equal(j.stateOf(a), OCCLUDED);
  j.judge(2, [b], [0]);
  assert.equal(j.stateOf(a), UNKNOWN);
  assert.equal(j.states.has(a), false);
});

// ── measure and cap ───────────────────────────────────────────────────────────────────────────────────────────────
test('measure counts and changes nothing; cap lowers the error to the target', () => {
  for (const mode of ['measure', 'cap']) {
    const tiles = new FakeTiles(), p = plugin({ mode, occludedAfter: 1 }), root = tile(null, { raw: Infinity }), hidden = tile(root), shown = tile(root);
    tile(hidden); tile(shown);
    p.init(tiles);
    read(p, [hidden, shown], [0, 9]);
    let errors;
    tiles.frame((e) => { errors = [e(root), e(hidden), e(shown)]; });
    assert.deepEqual(errors, mode === 'cap' ? [Infinity, 16, 100] : [Infinity, 100, 100], mode);
    assert.equal(p.stats.frame.wantRefine, 3);
    assert.equal(p.stats.frame.hidden, 1);
    assert.equal(p.stats.frame.hiddenTops, 1);
    assert.equal(p.stats.frame.capped, mode === 'cap' ? 1 : 0);
    // a model that loads below a hidden tile is one a cap avoids
    tiles.dispatchEvent({ type: 'load-model', tile: tile(hidden), scene: null });
    tiles.dispatchEvent({ type: 'load-model', tile: tile(shown), scene: null });
    assert.equal(p.stats.total.loads, 2);
    assert.equal(p.stats.total.avoidableLoads, 1);
    p.dispose();
  }
});

test('never capped: a tile with nothing to draw, a failed one, a leaf, a child an ADD parent would skip, a tile that meets the target', () => {
  const tiles = new FakeTiles(), p = plugin({ mode: 'cap', occludedAfter: 1 });
  p.init(tiles);
  const group = tile(null, { renderable: false }), part = tile(group);
  const failed = tile(), splats = tile(), fine = tile(null, { raw: 4 });
  const add = tile(null, { refine: 'ADD', geometricError: 1 }), same = tile(add, { geometricError: 1 }), finer = tile(add, { geometricError: 0.5 });
  const leaf = tile(), bare = tile();
  delete bare.children;                          // a leaf of the JSON may have no array at all
  for (const t of [part, failed, splats, fine, same, finer]) tile(t);
  tiles.dispatchEvent({ type: 'load-error', tile: failed });
  tiles.dispatchEvent({ type: 'load-model', tile: splats, scene: { traverse: (f) => f({ isMesh: true, name: 'GaussianSplatTileMesh' }) } });
  read(p, [part, failed, splats, fine, same, finer, leaf, bare], [0, 0, 0, 0, 0, 0, 0, 0]);
  const errors = new Map();
  tiles.frame((e) => { for (const t of [group, part, failed, splats, fine, add, same, finer, leaf, bare]) errors.set(t, e(t)); });
  assert.equal(errors.get(group), 100, 'an empty group tile');
  assert.equal(errors.get(part), 16, 'its part');
  assert.equal(errors.get(failed), 100, 'a failed tile');
  assert.equal(errors.get(splats), 100, 'a splat tile');
  assert.equal(errors.get(fine), 4, 'already under the target');
  assert.equal(errors.get(same), 100, 'ADD child as coarse as its parent');
  assert.equal(errors.get(finer), 16, 'ADD child finer than its parent');
  assert.equal(errors.get(leaf), 100, 'a leaf: nothing to refine into');
  assert.equal(errors.get(bare), 100, 'a leaf without a children array');
  p.dispose();
});

test('an open tile closes from the bottom, one level a read', () => {
  const tiles = new FakeTiles(), p = plugin({ mode: 'cap', occludedAfter: 1 });
  p.init(tiles);
  const top = tile(), mid = tile(top), leaf = tile(mid, { raw: 4 });
  // all three used last frame: top and mid are open, leaf is drawn
  tiles.frame((e) => { e(top); e(mid); e(leaf); });
  read(p, [leaf], [0]);
  let errors;
  tiles.frame((e) => { errors = [e(top), e(mid)]; e(leaf, false); });
  assert.deepEqual(errors, [100, 16], 'mid closes over its leaf; top waits, mid was open');
  // mid is drawn now, but not yet read on its own pixels
  tiles.frame((e) => { errors = [e(top), e(mid)]; });
  assert.deepEqual(errors, [100, 16], 'top still waits for a read of mid itself');
  read(p, [mid], [0]);
  tiles.frame((e) => { errors = [e(top)]; e(mid, false); });
  assert.deepEqual(errors, [16], 'now top closes');
  assert.equal(p.stats.total.collapses, 2);
  p.dispose();
});

test('delayRefinement holds a tile until its first read, and not for ever', () => {
  const tiles = new FakeTiles(), p = plugin({ mode: 'cap', delayRefinement: true });
  p.init(tiles);
  const a = tile();
  assert.equal(p.verdict(a, 1), WAITING);
  read(p, [a], [3]);
  assert.equal(p.verdict(a, 2), KEEP);
  const never = tile();
  assert.equal(p.verdict(never, 10), WAITING);
  assert.equal(p.verdict(never, 500), KEEP);
  // off by default
  const q = plugin({ mode: 'cap' });
  q.init(new FakeTiles());
  assert.equal(q.verdict(tile(), 1), KEEP);
  p.dispose(); q.dispose();
});

test('a tile that closes twice from one place stays closed until the camera moves', () => {
  const tiles = new FakeTiles(), p = plugin({ mode: 'cap', occludedAfter: 1 });
  p.init(tiles);
  const t = tile(), child = tile(t, { raw: 4 });
  const open = () => tiles.frame((e) => { e(t); e(child); });
  const closed = () => { let error; tiles.frame((e) => { error = e(t); e(child, false); }); return error; };
  for (let round = 1; round <= 2; round++) {
    open();
    read(p, [child], [0]);                       // the children are hidden
    assert.equal(closed(), 16, `closes, round ${round}`);
    read(p, [t], [2]);                           // its own, coarser model shows
    if (round === 1) assert.equal(closed(), 100, 'opens again once');
  }
  assert.equal(p.verdict(t, tiles.frameCount + 1), LOCKED);
  assert.equal(closed(), 16, 'stays closed');
  tiles.moveCamera(5);                           // half its radius away
  assert.equal(closed(), 100, 'the camera moved: it may open');
  assert.equal(p.stats.total.collapses, 2);
  assert.equal(p.stats.total.reopens, 1);
  p.dispose();
});

test('several cameras: nothing is counted or capped', () => {
  const tiles = new FakeTiles(), p = plugin({ mode: 'cap', occludedAfter: 1 }), t = tile();
  tile(t);
  p.init(tiles);
  read(p, [t], [0]);
  tiles.cameras.push({});
  let error;
  tiles.frame((e) => { error = e(t); });
  assert.equal(error, 100);
  assert.equal(p.stats.active, false);
  p.dispose();
});

// ── the wrapper, alone and with lib/mapProjection.ts ──────────────────────────────────────────────────────────────
const own = (tiles) => Object.prototype.hasOwnProperty.call(tiles, 'calculateTileViewError');
/** The error of an occluded tile on a map twice as large as the ground (k = 2), target 16. */
function errorOn(tiles, p, t) {
  let error;
  tiles.frame((e) => { error = e(t); });
  return error;
}
function scene(order) {
  const tiles = new FakeTiles(), occlusion = plugin({ mode: 'cap', occludedAfter: 1 }), map = new MapProjectionPlugin();
  const t = tile();
  tile(t);
  t.engineData.map = { k: 2 };
  for (const name of order) (name === 'map' ? map : occlusion).init(tiles);
  read(occlusion, [t], [0]);
  return { tiles, occlusion, map, t };
}

test('alone: the class method is back after dispose', () => {
  const tiles = new FakeTiles(), p = plugin();
  assert.equal(own(tiles), false);
  p.init(tiles);
  assert.equal(own(tiles), true);
  p.dispose();
  assert.equal(own(tiles), false);
});

for (const order of [['map', 'occlusion'], ['occlusion', 'map']]) {
  for (const first of ['map', 'occlusion']) {
    test(`with the map projection: installed ${order.join(' then ')}, ${first} disposed first`, () => {
      const { tiles, occlusion, map, t } = scene(order);
      // the cap is the last word: the map's scale does not undo it
      assert.equal(errorOn(tiles, occlusion, t), 16, 'capped under the map scale');
      (first === 'map' ? map : occlusion).dispose();
      if (first === 'map') {
        assert.equal(errorOn(tiles, occlusion, t), 16, 'still capped, no scale');
        t.raw = 10;
        assert.equal(errorOn(tiles, occlusion, t), 10, 'and the scale is gone');
        occlusion.dispose();
      } else {
        assert.equal(errorOn(tiles, occlusion, t), 200, 'the map scale alone');
        map.dispose();
      }
      t.raw = 100;
      assert.equal(errorOn(tiles, occlusion, t), 100, 'both gone: the renderer alone');
      // nothing of ours decides any more, whatever is left on the instance
      const target = { inView: false, error: 0 };
      tiles.calculateTileViewError(t, target);
      assert.equal(target.error, 100);
    });
  }
}
