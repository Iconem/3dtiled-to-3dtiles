#!/usr/bin/env node
/**
 * aggregate-bake-bounds.mjs — write each manifest entry's placement into the manifest itself, so
 * /aggregate builds the mosaic (and index.json, i.e. the picker's circles) without fetching a single
 * child root.
 *
 *   node scripts/aggregate-bake-bounds.mjs .local/aggregate-sets/iconem-full.json
 *     [--server=http://localhost:3001]   a running tile server: /stream wraps the I3S/Potree/COPC/EPT entries
 *     [--fresh]                          re-probe every entry (default: reuse baked bounds and the
 *                                        server's persisted child-root cache, .local/aggregate-cache/)
 *     [--footprints[=missing]]           re-derive the footprints (from the data) and heights (from the root) of
 *                                        entries whose bounds are kept (=missing: only of those without a footprint)
 *     [--footprint-source=auto]          where footprints come from: `tiles` (the tree's bounding volumes),
 *                                        `geometry` (the vertices of the topmost tiles with content), or `auto`
 *                                        (the default: tiles, and geometry where the tree gives only spheres or
 *                                        nothing believable). An entry's own `footprintFrom: "geometry"` wins.
 *     [--repairs]                        re-read the tree of entries whose bounds are kept and update only their
 *                                        `repair` (what the mosaic serves through the repairing /proxy), nothing else
 *     [--only=<regex>]                   only the entries whose name matches
 *     [--format=<regex>]                 only the entries whose format matches (3dtiles when it has none)
 *     [--dry-run]                        report, write nothing
 *     [--concurrency=6]                  entries read at a time (fewer for sets of very large roots)
 *
 * Each entry gains `bounds: { sphere: [x, y, z, r], geometricError, native?, footprint?, footprints?, heights? }`:
 * the sphere, GE and &native=1 descriptor are exactly what the server would derive from the child's
 * root (ECEF sphere in the mosaic frame, the reference tile's GE, the source descriptor). For coverage
 * maps, `footprint` is the dataset's ground outline as ONE closed [lon, lat] ring, read from the tiles a
 * few levels down its own tree (aggregate-footprint.js: at most ~512 tiles, a bounded number of
 * requests), so it follows the data rather than the root box. Where the data is in several disjoint
 * patches, `footprints` lists them (closed rings, largest first) and `footprint` is their convex hull.
 * An outline wider than the dataset's bounding sphere allows, or than any dataset here can be, is
 * rejected: the entry keeps no footprint rather than a wrong one, or the asset's rectangle from its platform when the
 * entry carries one (`apiRectangle`, then `bounds.footprintFrom: "api-rectangle"`). Datasets under ~2 km keep their root
 * box's outline (reading their tree would add nothing). A tree of spheres only (or none believable) is outlined from
 * its geometry instead: the convex hull of the topmost content's vertices (aggregate-footprint.js geometryFootprint;
 * b3dm, pnts and glb, Draco and meshopt included), and so is a mesh whose root heights are impossible (its volumes
 * are broken). `heights` is the root volume's [min, max] ellipsoidal height
 * in metres (aggregate-live.js groundOfVolume); heights no dataset can have (below -2 km, above 10 km: the cube of a
 * COPC root) are taken from the geometry, or dropped. A root sphere over 750 km whose data fits a sphere under 80 %
 * of it, or one whose centre is far above or below the ground, is tightened around the data (footprint and heights). /aggregate hands both out on each leaf (`extras.footprint`, a GeoJSON
 * Polygon, or a MultiPolygon for several patches; `extras.heights`) and in /aggregate/footprints.geojson, and builds
 * its groups' regions from them.
 *
 * A request with &ttl=0 or &curved= ignores baked bounds and probes. Re-run after re-georeferencing or
 * re-tiling a dataset. An entry that fails to probe keeps the bounds it had (a source that needs a key
 * you do not have locally keeps its baked ones); an entry that never had any is probed by the server.
 *
 * `--server` must be the origin the server is reached at when it builds mosaics (the persisted cache is
 * keyed by the child URLs, which embed it). Share links stay where they already were: in the git-ignored
 * local manifest.
 */
import fs from 'node:fs/promises';
import { probeEntryBounds, entryProbeUrl } from '../packages/tile-server/aggregate-live.js';
import { dataFootprint, geometryFootprint, saneFootprint, singleRing, ringsExtentKm } from '../packages/tile-server/aggregate-footprint.js';
import { llhToEcef, ecefToLlh } from '../packages/core/index.js';
import { EARTH_RADIUS, UNDERGROUND_RADIUS, LOCAL_FRAME_RADIUS, MAX_RADIUS } from '../packages/tile-server/tileset-health.js';

const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith('--'));
const opt = (n, d) => { const a = argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const fresh = argv.includes('--fresh'), dry = argv.includes('--dry-run'), repairsOnly = argv.includes('--repairs');
const refoot = argv.includes('--footprints') ? 'all' : opt('footprints', null);   // 'missing': only entries without one
const only = opt('only', null) ? new RegExp(opt('only'), 'i') : null;
const onlyFormat = opt('format', null) ? new RegExp(`^(${opt('format')})$`, 'i') : null;
const server = opt('server', 'http://localhost:3001').replace(/\/$/, '');
const footprintSource = opt('footprint-source', 'auto');
if (!/^(auto|tiles|geometry)$/.test(footprintSource)) { console.error('--footprint-source: auto, tiles or geometry'); process.exit(2); }
if (!file) { console.error('usage: aggregate-bake-bounds.mjs <manifest.json> [--server=…] [--fresh] [--footprints[=missing]] [--footprint-source=auto|tiles|geometry] [--only=<regex>] [--dry-run]'); process.exit(2); }

const original = await fs.readFile(file, 'utf8');
const manifest = JSON.parse(original);
// Keep the file's layout so a bake is a small diff: one-line-per-entry manifests stay one line per
// entry, and number arrays (spheres, transforms) stay on one line in pretty-printed ones.
const oneLinePerEntry = /\n\s*\{ ?"/.test(original);
// `{ "k": v, "a": [1, 2] }` — the spacing the hand-written one-line manifests use
const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);
const endsWithNewline = original.endsWith('\n');
const collapseNumberArrays = (txt) => txt.replace(/\[\s*(-?[\d.eE+-]+(?:,\s*-?[\d.eE+-]+)*)\s*\]/g, (_, body) => `[${body.split(/,\s*/).join(', ')}]`)
  // and a footprint ring ([lon, lat] pairs) on one line too: one line per ring
  .replace(/\[\s*(\[-?[\d.eE+-]+, -?[\d.eE+-]+\](?:,\s*\[-?[\d.eE+-]+, -?[\d.eE+-]+\])*)\s*\]/g, (_, body) => `[${body.split(/,\s*(?=\[)/).join(', ')}]`);
const serialise = (m) => {
  let txt;
  if (!oneLinePerEntry) txt = collapseNumberArrays(JSON.stringify(m, null, 2));
  else {
    const { entries: list, ...head } = m;
    const headTxt = JSON.stringify(head, null, 2).replace(/\n}$/, '');
    txt = `${headTxt},\n  "entries": [\n${list.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}`;
  }
  return endsWithNewline ? txt + '\n' : txt;
};
const entries = manifest.entries || [];
const round = (v, d) => +v.toFixed(d);
let baked = 0, kept = 0, failed = 0, unplaced = 0, done = 0, outlined = 0, rejected = 0, resphered = 0, fromGeometry = 0, reheighted = 0, repairedN = 0, refused = 0;
const t0 = performance.now();
const POINT_FORMATS = /^(copc|ept|potree)$/;

/**
 * The entry's footprint(s), from its data (see the header). `rootRing` is the root volume's outline, the
 * fallback. Writes `footprint` / `footprints` on `b`, or removes them when nothing believable is found; fixes
 * impossible `heights` and a broken or very loose root sphere.
 */
async function footprintOf(e, b, rootRing) {
  delete b.footprint; delete b.footprints; delete b.footprintFrom;
  const fmt = e.format || '3dtiles';
  const source = e.footprintFrom ?? footprintSource;
  const sizeKm = rootRing ? Math.max(...ringsExtentKm([rootRing])) : (2 * b.sphere[3]) / 1000;
  const small = rootRing && sizeKm < 2;          // a sphere root is read down: its tiles may have boxes
  // requests in proportion to what there is to find: a town needs a few, a country a few dozen
  const maxRequests = sizeKm < 10 ? 4 : sizeKm < 50 ? 12 : 40;
  const url = entryProbeUrl(e, server);
  let geo;                                       // read once, when asked for
  const geometry = async () => {
    if (geo === undefined) geo = await geometryFootprint(url).catch((err) => { console.warn(`  geometry  ${entryLabel(e)}: ${String(err.message).slice(0, 120)}`); return null; });
    return geo;
  };
  let rings = rootRing ? [rootRing] : null;
  let fp = null;
  // heights no dataset has: the bounding volumes are broken (an I3S house whose node boxes are 20 km wide), so a
  // mesh's outline is read from its geometry first (point clouds keep the tiles: their strays rule is there)
  const badHeights = b.heights && (b.heights[0] < -2000 || b.heights[1] > 10000);
  if (source === 'geometry' || (source === 'auto' && badHeights && !POINT_FORMATS.test(fmt))) {
    const g = await geometry();
    if (g && saneFootprint(g.rings, b.sphere)) { fp = g; fromGeometry++; }
  }
  if (!fp && !small) {
    try {
      fp = await dataFootprint(url, { strays: POINT_FORMATS.test(fmt), maxRequests });
    } catch (err) { console.warn(`  footprint  ${entryLabel(e)}: ${String(err.message).slice(0, 120)} (root outline kept)`); }
    // a tree of spheres outlines circles; one with nothing believable outlines nothing: read the geometry
    if (source === 'auto' && (!fp?.rings.length || fp.spheresOnly || !saneFootprint(fp.rings, null))) {
      const g = await geometry();
      if (g && saneFootprint(g.rings, b.sphere)) { fp = g; fromGeometry++; }
    }
  }
  if (fp?.rings.length) {
    // A broken root sphere (a centre deep inside the planet, a radius of thousands of km) is replaced
    // by one around the outline, when that outline is believable on its own.
    const [x, y, z] = b.sphere;
    const [, , h] = ecefToLlh(x, y, z);
    // (a country-sized box's centre sits below the ground by the sag of the Earth, r² / 2R: that is not broken)
    const brokenSphere = h < -(50e3 + 1.5 * b.sphere[3] ** 2 / (2 * 6371e3)) || b.sphere[3] > 2.5e6;
    if (brokenSphere && saneFootprint(fp.rings, null)) {
      const pts = fp.rings.flat(), lon = (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2,
        lat = (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2;
      const [ew, ns] = ringsExtentKm(fp.rings);
      const r = Math.hypot(ew, ns) * 500 * 1.05 + 1000;
      const oldR = b.sphere[3];
      b.sphere = [...llhToEcef(lon, lat, 0).map((v) => round(v, 3)), round(r, 3)];
      if (b.geometricError >= oldR) b.geometricError = round(r, 3);
      console.warn(`  sphere  ${entryLabel(e)}: root sphere r = ${Math.round(oldR / 1000)} km (centre at h = ${Math.round(h / 1000)} km) → ${Math.round(r / 1000)} km around the data`);
      resphered++;
      rings = fp.rings;
    } else if (saneFootprint(fp.rings, b.sphere)) rings = fp.rings;
    else { rejected++; console.warn(`  footprint rejected  ${entryLabel(e)}: ${ringsExtentKm(fp.rings).map(Math.round).join(' × ')} km for a sphere of r = ${Math.round(b.sphere[3] / 1000)} km`); }
  }
  if (rings && !saneFootprint(rings, b.sphere)) { rings = null; rejected++; console.warn(`  footprint dropped  ${entryLabel(e)}: no believable outline`); }
  // heights no dataset has (a COPC root is a cube: its top is hundreds of km up): the geometry's, or none
  if (badHeights) {
    const g = await geometry();
    const was = JSON.stringify(b.heights);
    if (g?.heights && g.heights[0] >= -2000 && g.heights[1] <= 10000) b.heights = g.heights;
    else delete b.heights;
    console.warn(`  heights  ${entryLabel(e)}: ${was} → ${JSON.stringify(b.heights ?? null)}`);
    reheighted++;
  }
  // nothing read from the data: the rectangle the platform keeps for the asset (iconem-share-links.mjs `apiRectangle`),
  // when it is believable for this sphere
  if (!rings && Array.isArray(e.apiRectangle) && e.apiRectangle.length >= 4 && saneFootprint([e.apiRectangle], b.sphere)) {
    b.footprint = e.apiRectangle;
    b.footprintFrom = 'api-rectangle';
    outlined++;
    return;
  }
  if (!rings) return;
  // A very loose root sphere (over 750 km: a national root whose box takes in a sea; or a centre far above or
  // below the ground: the cube of a COPC root; or a centre higher than a third of the radius: a root box mostly in the
  // air, Esri's 3DTilesServer cubes, Alcobendas ZONA7's 42 km cube over a 22 km strip) is tightened around the data when
  // that sphere would be under 80 % of it: groups, the picker and the coverage map size and place from it.
  const [, , hc] = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
  if (b.sphere[3] > 7.5e5 || Math.abs(hc) > 20e3 + b.sphere[3] ** 2 / (2 * 6371e3) || Math.abs(hc) > b.sphere[3] / 3) {
    const [h0, h1] = b.heights ?? [0, 0];
    const corners = rings.flat().flatMap(([lo, la]) => [llhToEcef(lo, la, h0), llhToEcef(lo, la, h1)]);
    const lo = [0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))), hi = [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k])));
    const c = lo.map((v, k) => (v + hi[k]) / 2);
    const r = Math.max(...corners.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) * 1.02 + 1000;
    if (r < 0.8 * b.sphere[3]) {
      console.warn(`  sphere  ${entryLabel(e)}: root sphere r = ${Math.round(b.sphere[3] / 1000)} km → ${Math.round(r / 1000)} km around the data`);
      if (b.geometricError >= b.sphere[3]) b.geometricError = round(r, 3);
      b.sphere = [...c.map((v) => round(v, 3)), round(r, 3)];
      resphered++;
    }
  }
  b.footprint = singleRing(rings);
  if (rings.length > 1) b.footprints = rings;
  outlined++;
}
const entryLabel = (e) => e.name ?? e.label ?? e.url.slice(0, 60);
/** Not baked, and said: the entry keeps no bounds, so the server probes it and lists it under `unplaced` with the reason. */
function refuse(e, reason) {
  refused++;
  delete e.bounds;
  console.warn(`  refused  ${entryLabel(e)}: ${reason} (no bounds written)`);
}

const CONCURRENCY = Math.max(1, Number(opt('concurrency', 6)) || 6);
let next = 0;
const todo = entries.filter((e) => (!only || only.test(entryLabel(e))) && (!onlyFormat || onlyFormat.test(e.format || '3dtiles')));
const placedOnGlobe = (b) => Math.hypot(b.sphere[0], b.sphere[1], b.sphere[2]) >= 1e6;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  while (next < todo.length) {
    const e = todo[next++];
    if (!fresh && e.bounds?.sphere) {
      kept++;
      if (repairsOnly && (e.format || '3dtiles') === '3dtiles') {
        // only `repair` changes: the sphere, GE, footprint and heights baked before stay as they are
        const info = await probeEntryBounds(e, server, { fresh: true }).catch((err) => { console.warn(`  failed  ${entryLabel(e)}: ${err.message}`); return null; });
        if (info) {
          const was = (e.bounds.repair ?? []).join(', ');
          if (info.repair?.length) e.bounds.repair = info.repair; else delete e.bounds.repair;
          const now = (e.bounds.repair ?? []).join(', ');
          if (now !== was) { repairedN++; console.warn(`  repair  ${entryLabel(e)}: ${was || '(none)'} -> ${now || '(none)'}`); }
        }
      }
      // bounds baked before the gate existed: said, not silently kept (re-bake them with --fresh --only=<name>)
      const [bx, by, bz, br] = e.bounds.sphere, d = Math.hypot(bx, by, bz);
      if (![bx, by, bz, br].every(Number.isFinite) || br > MAX_RADIUS || (d > LOCAL_FRAME_RADIUS && d + br < UNDERGROUND_RADIUS))
        console.warn(`  broken  ${entryLabel(e)}: baked bounds place nothing (r = ${Math.round(br / 1000)} km, centre ${Math.round((d - EARTH_RADIUS) / 1000)} km from the surface): re-bake with --fresh`);
      if (refoot === 'all' || (refoot === 'missing' && !e.bounds.footprint)) {
        // the root outline is the probe's: read it again (from the child-root cache when warm)
        // (and its heights: groups build their regions from footprint + heights)
        const info = await probeEntryBounds(e, server).catch(() => null);
        if (info?.heights) e.bounds.heights = info.heights;
        const rootRing = info ? info.footprint : (e.bounds.footprint ?? null);
        if (placedOnGlobe(e.bounds)) await footprintOf(e, e.bounds, rootRing);
      }
      continue;
    }
    try {
      const info = await probeEntryBounds(e, server, { fresh });
      const [x, y, z, r] = info.sphere;
      // The gate (tileset-health.js, the same patterns the server checks): bounds that place nothing are refused, not
      // baked, and said; defects in the dataset's own tree that the repairing /proxy fixes are written as `repair`, so
      // the mosaic hands the dataset out through it (aggregate-live childUrlFor).
      if (![x, y, z, r].every(Number.isFinite) || r < 0 || r > MAX_RADIUS || info.defects?.some((c) => /^tf-/.test(c))) {
        refuse(e, !info.sphere.every(Number.isFinite) ? 'bounds not finite' : r > MAX_RADIUS ? `bounds larger than the Earth (r = ${Math.round(r / 1000)} km)` : `broken root transform (${info.defects.join(', ')})`);
        continue;
      }
      e.bounds = { sphere: [round(x, 3), round(y, 3), round(z, 3), round(r, 3)], geometricError: round(info.geometricError, 3),
        ...(info.native ? { native: info.native } : {}), ...(info.heights ? { heights: info.heights } : {}),
        ...(info.repair?.length ? { repair: info.repair } : {}) };
      if (info.repair?.length) { repairedN++; console.warn(`  repair  ${entryLabel(e)}: ${info.repair.join(', ')} (served through the repairing /proxy)`); }
      if (Math.hypot(x, y, z) < 1e6) unplaced++;
      else await footprintOf(e, e.bounds, info.footprint);
      // still wholly underground after footprintOf had its chance to re-centre the sphere on the data: refused
      const [bx, by, bz, br] = e.bounds.sphere, d = Math.hypot(bx, by, bz);
      if (d > LOCAL_FRAME_RADIUS && d + br < UNDERGROUND_RADIUS) { refuse(e, `bounds deep inside the Earth (${Math.round((EARTH_RADIUS - d - br) / 1000)} km below the surface)`); continue; }
      baked++;
    } catch (err) {
      failed++;
      // what was baked before stays: a source that needs a key you do not have keeps its bounds
      console.warn(`  failed  ${entryLabel(e)}: ${String(err.message).slice(0, 120)}${e.bounds ? ' (baked bounds kept)' : ''}`);
    }
    if (++done % 50 === 0) console.log(`  ${done}/${todo.length - kept}`);
  }
}));

// nothing new (every probe failed, as for a set whose key is not on this machine): the file is left as it was
const boundsChanged = baked > 0 || outlined > 0 || rejected > 0 || reheighted > 0 || refused > 0;
const changed = boundsChanged || (repairsOnly && repairedN > 0);   // --repairs: `repair` only, no new bake date
if (boundsChanged) manifest[refoot && !baked ? 'footprintsBakedAt' : 'boundsBakedAt'] = new Date().toISOString();
if (!dry && changed) await fs.writeFile(file, serialise(manifest));
console.log(`${todo.length} entries · baked ${baked} · kept ${kept} · failed ${failed} · without georeference ${unplaced} · outlined ${outlined} · outlines rejected ${rejected} · spheres replaced ${resphered} · from geometry ${fromGeometry} · heights fixed ${reheighted} · repaired ${repairedN} · refused ${refused}`
  + ` · ${((performance.now() - t0) / 1000).toFixed(1)} s${dry ? ' (dry run, nothing written)' : changed ? ` → ${file}` : ' (nothing new, file left as it was)'}`);
// the persisted cache writes on a 2 s debounce; let it flush, then exit (keep-alive sockets would hold us)
setTimeout(() => process.exit(failed && !baked ? 1 : 0), 2500);
