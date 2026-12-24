#!/usr/bin/env node
/**
 * cityjson-to-3dtiles.js — CityJSONSeq (`.city.jsonl`, what Roofer writes) to a 3D Tiles 1.1 tileset: one GLB per
 * input file, each a leaf of one root, each with its own ENU frame. Written for the Roofer beta tool (tools.js), the
 * second step of its run; it reads any CityJSONSeq whose features hold Building / BuildingPart geometry.
 *
 *   node packages/tilers/cityjson-to-3dtiles.js <folder or .city.jsonl> <outDir> [--crs EPSG:28992] [--ellipsoidal] [--lod 2.2]
 *
 * What it does:
 *   - the CRS comes from the file's `metadata.referenceSystem` (an OGC EPSG URL), else `--crs`. A compound code is
 *     read through its horizontal part (7415, RD New + NAP, as Roofer writes for the Netherlands, is read as 28992);
 *   - heights are taken as above sea level and lifted by the EGM96 geoid height (core/geoid.js), unless
 *     `--ellipsoidal`: Roofer keeps the heights of its point cloud, and most national LiDAR is in a gravity datum;
 *   - each building keeps the geometry of the chosen LoD (`--lod`, default the highest each part has), each surface
 *     coloured by its semantics (roof, wall, ground), triangulated in its own plane (earcut);
 *   - a GLB is written per file with the tile-server's buildings writer (buildings/glb.js): normals, colours, and one
 *     feature id per building with a property table (id, roof type, height), so a click in a viewer finds it.
 *
 * Not done (a proof of concept): no levels of detail above the leaves, no textures, no CityJSON (non-Seq) files, and
 * every file is read whole. Each tile is placed exactly: positions are ENU metres from the tile's centre (ECEF, not
 * a tangent-plane approximation), so a city-wide set stays right.
 */
import { tilesetAsset } from '../core/generator.js';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import proj4 from 'proj4';
import { crsDefinition, unwrapCompoundWkt } from '../core/geo.js';
import { llhToEcef, enuFrame } from '../core/ecef.js';
import { verticalUnitOf } from '../core/vertical.js';
import { geoidHeight } from '../core/geoid.js';
import { MeshWriter, triangulate, colorOf, FACADE, FLAT_ROOF, PITCHED_ROOF } from '../tile-server/buildings/mesh.js';
import { writeBuildingsGlb } from '../tile-server/buildings/glb.js';

export const CREDIT = 'Buildings reconstructed with Roofer (3DBAG, TU Delft)';
/** Compound CRSs a CityJSON names, read through their horizontal part: proj4 has no vertical datums. */
const COMPOUND = { 7415: 28992, 5698: 2154, 5699: 2154, 5972: 25832, 5973: 25833, 7405: 27700 };
const GROUND = [140, 136, 128];
const DEG = Math.PI / 180;

/** The EPSG code of a CityJSON `referenceSystem` (`https://www.opengis.net/def/crs/EPSG/0/7415`, `EPSG:7415`, `urn:ogc:def:crs:EPSG::7415`), or null. */
export function epsgOfReference(ref) {
  const m = /EPSG(?:\/\d+\/|::?|:)(\d+)/i.exec(String(ref ?? ''));
  return m ? Number(m[1]) : null;
}

/** A proj4 forward function `(x, y) → [lon, lat]` for a CRS (an EPSG code, a proj4 string, WKT), or null. */
export function projector(crs) {
  if (crs == null || crs === '') return null;
  let def = String(crs);
  const code = /^\s*(?:EPSG:)?(\d+)\s*$/i.exec(def)?.[1];
  if (code) def = `EPSG:${COMPOUND[+code] ?? +code}`;
  try { const P = proj4(unwrapCompoundWkt(crsDefinition(def)), 'WGS84'); P.forward([0, 0]); return (x, y) => P.forward([x, y]); } catch { return null; }
}

/** The `.city.jsonl` files of a folder (recursively) or the file itself, sorted. */
export function cityjsonFiles(input) {
  const st = fs.statSync(input);
  if (st.isFile()) return [input];
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(city\.)?jsonl$/i.test(e.name)) out.push(p); } };
  walk(input);
  return out.sort();
}

/** Parse one CityJSONSeq file: its header (transform, metadata) and its features. */
export function readSeq(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  let header = null; const features = [];
  for (const l of lines) {
    const j = JSON.parse(l);
    if (j.type === 'CityJSON') header = j; else if (j.type === 'CityJSONFeature') features.push(j);
  }
  if (!header) throw new Error(`${file}: no CityJSON header line (the first line of a CityJSONSeq)`);
  return { header, features };
}

// The surfaces of a geometry, each [rings of vertex indices, semantic type or null].
function surfacesOf(g) {
  const sem = g.semantics, type = (v) => (v == null || !sem ? null : sem.surfaces?.[v]?.type ?? null);
  const out = [];
  if (g.type === 'Solid') g.boundaries.forEach((shell, s) => shell.forEach((rings, i) => out.push([rings, type(sem?.values?.[s]?.[i])])));
  else if (g.type === 'MultiSolid' || g.type === 'CompositeSolid') g.boundaries.forEach((solid, k) => solid.forEach((shell, s) => shell.forEach((rings, i) => out.push([rings, type(sem?.values?.[k]?.[s]?.[i])]))));
  else if (g.type === 'MultiSurface' || g.type === 'CompositeSurface') g.boundaries.forEach((rings, i) => out.push([rings, type(sem?.values?.[i])]));
  return out;
}

/** The geometry of an object to draw: the LoD asked for, else its highest; LoD 0 (a footprint) only when it has nothing else. */
function pickGeometry(obj, lod) {
  const list = (obj.geometry ?? []).filter((g) => g.boundaries?.length);
  if (!list.length) return null;
  if (lod && lod !== 'best') { const g = list.find((x) => String(x.lod) === String(lod)); if (g) return g; }
  return [...list].sort((a, b) => Number(b.lod) - Number(a.lod))[0];
}

// Newell's normal of a ring of [x, y, z] points, unit length, or null for a degenerate one.
function newell(pts) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(x, y, z);
  return l > 1e-12 ? [x / l, y / l, z / l] : null;
}

/**
 * One file's buildings as a GLB and the tile around it.
 * @returns {{glb:Uint8Array, mesh:object, transform:number[], box:number[], llh:{west,south,east,north,minH,maxH}, buildings:number, triangles:number}|null}
 */
export async function tileOfSeq({ header, features }, { project, seaLevel = true, lod = 'best', zUnit = 1 } = {}) {
  const [sx, sy, sz] = header.transform?.scale ?? [1, 1, 1], [tx, ty, tz] = header.transform?.translate ?? [0, 0, 0];
  // the tile's centre: the middle of every vertex of the file, in the CRS
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, count = 0;
  for (const f of features) for (const v of f.vertices ?? []) { const x = v[0] * sx + tx, y = v[1] * sy + ty; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; count++; }
  if (!count) return null;
  const [lon0, lat0] = project((minX + maxX) / 2, (minY + maxY) / 2);
  const O = llhToEcef(lon0, lat0, 0), { EAST: E, NORTH: N, UP: U } = enuFrame(lon0, lat0);
  const llh = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity, minH: Infinity, maxH: -Infinity };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  // one geoid height per tile: it varies by centimetres over a few hundred metres
  const dN = seaLevel ? geoidHeight(lon0, lat0) : 0;

  const mesh = new MeshWriter(Infinity);   // R = ∞: positions go in as given, (e, h, −n), with no curvature term
  const table = { id: [], name: [], class: [], subtype: [], roof_shape: [], roof: [], height_source: [], height: [], min_height: [], num_floors: [], is_part: [] };
  const roofColor = colorOf(null, PITCHED_ROOF), flatColor = colorOf(null, FLAT_ROOF), wallColor = colorOf(null, FACADE), groundColor = colorOf(null, GROUND);
  let triangles = 0;
  for (const f of features) {
    // the feature's vertices, in ENU metres from the tile's centre
    const enu = (f.vertices ?? []).map((v) => {
      const x = v[0] * sx + tx, y = v[1] * sy + ty, h = (v[2] * sz + tz) * zUnit + dN;
      const [lon, lat] = project(x, y), p = llhToEcef(lon, lat, h), d = [p[0] - O[0], p[1] - O[1], p[2] - O[2]];
      if (lon < llh.west) llh.west = lon; if (lon > llh.east) llh.east = lon; if (lat < llh.south) llh.south = lat; if (lat > llh.north) llh.north = lat;
      if (h < llh.minH) llh.minH = h; if (h > llh.maxH) llh.maxH = h;
      const q = [d[0] * E[0] + d[1] * E[1] + d[2] * E[2], d[0] * N[0] + d[1] * N[1] + d[2] * N[2], d[0] * U[0] + d[1] * U[1] + d[2] * U[2]];
      for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
      return q;
    });
    for (const [key, obj] of Object.entries(f.CityObjects ?? {})) {
      if (obj.parents?.length) continue;                 // a part is drawn with its building
      const parts = (obj.children ?? []).map((c) => f.CityObjects[c]).filter(Boolean);
      const drawn = parts.map((p) => pickGeometry(p, lod)).filter(Boolean);
      if (!drawn.length) { const own = pickGeometry(obj, lod); if (own && String(own.lod) !== '0') drawn.push(own); }
      if (!drawn.length) continue;
      const id = table.id.length, a = obj.attributes ?? {};
      const ground = Number(a.rf_h_ground), top = Number(a.rf_h_roof_max);
      table.id.push(String(a.identificatie ?? a.id ?? f.id ?? key)); table.name.push(''); table.class.push(obj.type); table.subtype.push(String(a.status ?? ''));
      table.roof_shape.push(String(a.rf_roof_type ?? '')); table.roof.push(String(a.rf_roof_type ?? ''));
      table.height_source.push('roofer'); table.height.push(Number.isFinite(top - ground) ? (top - ground) * zUnit : 0); table.min_height.push(0); table.num_floors.push(0); table.is_part.push(0);
      for (const g of drawn) for (const [rings, type] of surfacesOf(g)) {
        const rings3 = rings.map((r) => r.map((i) => enu[i]).filter(Boolean)).filter((r) => r.length >= 3);
        if (!rings3.length) continue;
        const n = newell(rings3[0]);
        if (!n) continue;
        // a basis of the surface's plane, u × v = n: counter-clockwise in (u, v) is counter-clockwise seen from n
        const ax = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
        let u = [ax[1] * n[2] - ax[2] * n[1], ax[2] * n[0] - ax[0] * n[2], ax[0] * n[1] - ax[1] * n[0]];
        const ul = Math.hypot(...u); u = u.map((c) => c / ul);
        const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const flat = rings3.map((r) => r.map((p) => [p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * v[0] + p[1] * v[1] + p[2] * v[2]]));
        const tris = triangulate(flat);
        if (!tris.length) continue;
        const color = type === 'RoofSurface' ? (n[2] > 0.97 ? flatColor : roofColor) : type === 'GroundSurface' ? groundColor : type === 'WallSurface' ? wallColor
          : n[2] > 0.5 ? flatColor : n[2] < -0.5 ? groundColor : wallColor;
        mesh.face(rings3.flat(), tris, n, color, id);
        triangles += tris.length / 3;
      }
    }
  }
  if (!table.id.length || !triangles) return null;
  const arrays = mesh.arrays();
  const glb = await writeBuildingsGlb({ ...arrays, table, count: table.id.length }, { copyright: CREDIT, extras: { source: 'CityJSONSeq', crs: header.metadata?.referenceSystem ?? null } });
  const c = lo.map((l, k) => (l + hi[k]) / 2), h = lo.map((l, k) => Math.max((hi[k] - l) / 2, 0.01));
  return {
    glb, mesh: arrays, buildings: table.id.length, triangles, llh,
    transform: [...E, 0, ...N, 0, ...U, 0, ...O, 1],
    box: [c[0], c[1], c[2], h[0], 0, 0, 0, h[1], 0, 0, 0, h[2]],
  };
}

/**
 * Every CityJSONSeq file of `input` → `outDir/tileset.json` and `outDir/tiles/<name>.glb`.
 * @param {{crs?:string, seaLevel?:boolean, lod?:string, log?:(l:string)=>void, onFile?:(done:number, total:number)=>void}} [o]
 */
export async function cityjsonToTileset(input, outDir, o = {}) {
  const log = o.log ?? (() => {});
  const files = cityjsonFiles(input);
  if (!files.length) throw new Error(`no .city.jsonl file in ${input}`);
  fs.mkdirSync(path.join(outDir, 'tiles'), { recursive: true });
  const children = [], all = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity, minH: Infinity, maxH: -Infinity };
  let buildings = 0, triangles = 0, project = null, crsUsed = null, zUnit = 1, diag = 0;
  for (const [i, file] of files.entries()) {
    const seq = readSeq(file);
    if (!project) {
      const code = epsgOfReference(seq.header.metadata?.referenceSystem);
      crsUsed = o.crs || (code ? `EPSG:${code}` : null);
      project = projector(crsUsed);
      // the unit of the heights: what the CRS in use states, else what the file's own does
      zUnit = verticalUnitOf(crsUsed) ?? (code ? verticalUnitOf(`EPSG:${code}`) : null) ?? 1;
      if (!project) throw new Error(crsUsed ? `cannot read the CRS ${crsUsed}: give it with --crs (an EPSG code proj4 knows, a proj4 string or WKT)` : 'the CityJSON names no CRS: give it with --crs');
      log(`CRS ${crsUsed}${code && COMPOUND[code] ? ` (read through EPSG:${COMPOUND[code]})` : ''}, heights ${o.seaLevel === false ? 'ellipsoidal' : 'above sea level, lifted by the EGM96 geoid'}${zUnit === 1 ? '' : `, in units of ${zUnit} m`}`);
    }
    const t = await tileOfSeq(seq, { project, seaLevel: o.seaLevel !== false, lod: o.lod ?? 'best', zUnit });
    if (!t) { log(`  ${path.basename(file)}: no building`); o.onFile?.(i + 1, files.length); continue; }
    const name = `${String(i).padStart(4, '0')}-${path.basename(file).replace(/\.(city\.)?jsonl$/i, '').replace(/[^\w.-]+/g, '_')}.glb`;
    fs.writeFileSync(path.join(outDir, 'tiles', name), t.glb);
    children.push({ transform: t.transform, boundingVolume: { box: t.box }, geometricError: 0, content: { uri: `tiles/${name}` } });
    for (const k of ['west', 'south', 'minH']) all[k] = Math.min(all[k], t.llh[k]);
    for (const k of ['east', 'north', 'maxH']) all[k] = Math.max(all[k], t.llh[k]);
    diag = Math.max(diag, 2 * Math.hypot(t.box[3], t.box[7], t.box[11]));
    buildings += t.buildings; triangles += t.triangles;
    log(`  [${i + 1}/${files.length}] ${path.basename(file)}: ${t.buildings} buildings, ${t.triangles} triangles → tiles/${name}`);
    o.onFile?.(i + 1, files.length);
  }
  if (!children.length) throw new Error('no building to write: the CityJSON holds no Building geometry');
  // the leaves come in when the root's error is too large on screen: about a tile across
  const rootError = Math.max(50, Math.round(diag * 2));
  const pad = 1e-7;
  const tileset = {
    asset: tilesetAsset('cityjson', { extras: { credit: CREDIT, crs: crsUsed } }),
    geometricError: rootError,
    root: {
      boundingVolume: { region: [(all.west - pad) * DEG, (all.south - pad) * DEG, (all.east + pad) * DEG, (all.north + pad) * DEG, all.minH - 1, all.maxH + 1] },
      geometricError: rootError, refine: 'ADD', children,
    },
  };
  fs.writeFileSync(path.join(outDir, 'tileset.json'), JSON.stringify(tileset, null, 1));
  log(`tileset.json: ${children.length} tiles, ${buildings} buildings, ${triangles} triangles`);
  return { tiles: children.length, buildings, triangles, crs: crsUsed };
}

// ── command line ──────────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2), pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ellipsoidal') o.seaLevel = false;
    else if (a === '--crs') o.crs = argv[++i];
    else if (a === '--lod') o.lod = argv[++i];
    else pos.push(a);
  }
  if (pos.length !== 2) { console.error('usage: cityjson-to-3dtiles.js <folder or .city.jsonl> <outDir> [--crs EPSG:28992] [--ellipsoidal] [--lod 2.2]'); process.exit(1); }
  // the desktop app's progress bar reads TILER_PROGRESS lines (as roofer-stream.js writes them)
  // ended by \r: the next line replaces it, in a terminal as in the app's output tail
  const onFile = (done, total) => process.stdout.write(`TILER_PROGRESS ${JSON.stringify({ done, total, unit: 'tiles' })}${done === total ? '\n' : '\r'}`);
  try { await cityjsonToTileset(pos[0], pos[1], { ...o, log: (l) => console.log(l), onFile }); }
  catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
}
