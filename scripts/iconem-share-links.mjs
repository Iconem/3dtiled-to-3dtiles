/**
 * iconem-share-links.mjs — enumerate Iconem platform assets and ensure each has ONE public share link
 * named `single-meta-tileset`, then write a manifest the tile-server's /aggregate can mosaic.
 *
 *   ICONEM_EMAIL=… ICONEM_PASSWORD=… node scripts/iconem-share-links.mjs            # dry run (default)
 *   ICONEM_EMAIL=… ICONEM_PASSWORD=… node scripts/iconem-share-links.mjs --apply    # create missing links
 *     [--types=pointcloud,tiles]  [--include-copc]  [--name=single-meta-tileset]
 *     [--api=https://api.iconem.com/api]  [--out=.local/aggregate-sets/iconem-full.json]
 *     [--server=http://localhost:3001]  [--no-bake]  [--no-place]  [--create-in=<regex>]  [--include-deleted[=<regex>]]
 *
 * `--create-in=<regex>` limits --apply to assets whose `project / scene / asset` label matches (case-insensitive): links are
 * created there only, while every other project's existing links are still reused into the manifest.
 *
 * `--include-deleted` also reads projects, scenes and assets deleted on the platform (`showDeleted=true`):
 * a deletion there is soft, the data and its live share links keep serving, so their entries stay in the
 * manifest, marked `deletedAt`. Without it a refresh drops every dataset whose project or scene was deleted.
 * Only owned projects are asked (a linked one answers 403 "Archives are available only in owned projects"),
 * and a deleted asset is only ever REUSED: it never gets a new link, even with --apply. With `=<regex>`, only
 * deleted datasets whose `project / scene / asset` label matches are kept.
 *
 * After writing the manifest it runs scripts/aggregate-bake-bounds.mjs on it (new entries only; Potree
 * and COPC ones need the tile server at --server running), unless --no-bake.
 *
 * The API contract comes from reading iconem/Backend (share.route.js, share.schema.js, share.model.js,
 * authentication.js) and iconem/Frontend (ShareLinksSection.js), not from guessing:
 *
 *   auth    POST /user/login {email,password} → cookies `jwt` (httpOnly) + `XSRF-TOKEN`.
 *           Every non-GET must echo XSRF-TOKEN in `X-XSRF-TOKEN`, or the request silently continues as
 *           `guest` and fails 403 — which looks like a permissions problem but is an auth one.
 *   assets  GET /project → /project[/linked]/:pid/scene → …/scene/:sid/{pointcloud|tiles|las}
 *   shares  GET  …/:asset/:id/share  → { shares: [...] }   (revoked + expired rows INCLUDED)
 *           POST …/:asset/:id/share  { name } → 201 { token, url, … }
 *
 * PLACEMENT CORRECTIONS the platform stores and the manifest carries (read in iconem/Frontend, see
 * placementOfAsset / placementOfScene below; packages/tile-server/aggregate-placement.js applies them):
 *   asset.settings.shift           THREE Matrix4.toArray() (column-major), applied about the dataset's
 *                                  bounding-box centre in the dataset's own frame → entry `shift`
 *   asset.settings.useCrsTransform → entry `useCrsTransform` (a 3D Tiles shift only applies when true)
 *   scene.crs.code                 (set through `EPSGCode` on PATCH)                → entry `epsg`
 *   scene.settings.tiles.google3DTilesOffset  metres; the platform raises Google 3D Tiles by it along
 *                                  the scene CRS's Z axis to meet the data       → entry `googleOffset`
 *   scene.settings.tiles.google3DTilesUseCrsTransform  false = Google not georeferenced in that scene,
 *                                  so its offset means nothing in ECEF          → entry not given an offset
 *   scene.settings.cesium          Cesium mode: data drawn at ellipsoid height z + offset, offset =
 *                                  offsetCesiumTerrainToPointcloud ?? autoDetectedOffset → `cesiumOffset`
 *                                  + `cesiumOffsetSource` ('manual' | 'auto')
 * The platform keeps no record of whether an offset came from its automatic raycast or was typed in:
 * GOOGLE_3D_TILES_SETTINGS_AUTOMATIC_OFFSET only computes a value and dispatches ..._SET_OFFSET with it.
 *
 * WHERE A DATASET IS, from the API (a fallback: an outline traced from the data always comes first):
 *   asset.location                 EWKB Polygon in EPSG:4326, the asset's rectangle    → entry `apiRectangle`
 *   scene.longitude / latitude     the scene's pin, kept for a scene whose CRS is `local` → entry `scenePoint`
 *   asset.cloudjs.tightBoundingBox the cloud's box in its own frame (local scenes only)  → entry `nativeBox`
 * A dataset in a local frame (no georeference in its files) is placed from them before the manifest is written
 * (scripts/lib/iconem-local-placement.mjs, needs the tile server at --server): entry `lon`, `lat`, `alt` (/stream's
 * &lon=&lat=&alt= placement) and `placement` (api-rectangle | api-scene-point | api-shared-frame: approximate).
 * `--no-place` skips it; one that cannot be placed stays in the manifest without bounds, and /aggregate reports it.
 *
 * WHY THE SAFEGUARDS
 *  - Credentials come ONLY from env vars. Never argv (shell history, process listings), never a file
 *    in the repo. There is no API key / PAT on this platform, so these are a real account password.
 *  - Dry run by default. Every share is PUBLIC to whoever holds the URL, and creating them is an
 *    outward-facing action; `--apply` has to be a deliberate choice.
 *  - Idempotent by name. The backend has no uniqueness on share names and every POST mints a new
 *    token, so re-running without this check would pile up duplicate live public links.
 *  - COPC is opt-in (`--include-copc`) because a `las` share's SAS scope is the WHOLE PROJECT blob
 *    container: the link for one .copc.laz grants read+list on every blob in that project. It also
 *    needs an `admin` account — the `las` share routes are missing from the expert permission list.
 *  - The manifest is written under .local/ (gitignored). Share URLs are bearer credentials.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { bakeAfterWrite } from './lib/bake-after-write.mjs';
import { parseEwkbPolygon, placeLocalEntries } from './lib/iconem-local-placement.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n, d) => { const a = argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };

const API = opt('api', process.env.ICONEM_API || 'https://api.iconem.com/api').replace(/\/$/, '');
const NAME = opt('name', 'single-meta-tileset');
const APPLY = flag('apply');
const INCLUDE_COPC = flag('include-copc');
const TYPES = new Set(opt('types', 'pointcloud,tiles').split(',').map((s) => s.trim()).filter(Boolean));
if (INCLUDE_COPC) TYPES.add('las');
const OUT = opt('out', '.local/aggregate-sets/iconem-full.json');
const INCLUDE_DELETED = flag('include-deleted') || opt('include-deleted', null) != null;
const DELETED_IN = opt('include-deleted', null) ? new RegExp(opt('include-deleted'), 'i') : null;
const CREATE_IN = opt('create-in', null) ? new RegExp(opt('create-in'), 'i') : null;
const PAGE = 100;                                  // backend caps `limit` at 100

const email = process.env.ICONEM_EMAIL, password = process.env.ICONEM_PASSWORD;
if (!email || !password) {
  console.error('Set ICONEM_EMAIL and ICONEM_PASSWORD in the environment (never pass them as arguments).');
  process.exit(2);
}

// ── session: a tiny cookie jar is all the auth this API needs ────────────────────────────────────
const jar = new Map();
function absorbCookies(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [pair] = c.split(';');
    const i = pair.indexOf('=');
    jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
async function api(method, route, body) {
  const headers = { Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
  if (method !== 'GET' && jar.has('XSRF-TOKEN')) headers['X-XSRF-TOKEN'] = decodeURIComponent(jar.get('XSRF-TOKEN'));
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  absorbCookies(res);
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${route} → ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

/** Page through a collection route; the payload key varies (`projects`, `tiles`, `las`, …). */
async function all(route, key) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const sep = route.includes('?') ? '&' : '?';
    const page = await api('GET', `${route}${sep}limit=${PAGE}&offset=${offset}`);
    // The payload key is only partly confirmed from the backend source (`projects` in particular was
    // inferred). A wrong key must not quietly read as "zero datasets", so fall back to the first
    // array-valued field and say so.
    let rows = page?.[key];
    if (!Array.isArray(rows)) {
      const guess = Array.isArray(page) ? page : Object.values(page ?? {}).find(Array.isArray);
      if (guess && offset === 0) console.warn(`  note: ${route} has no "${key}" field — using the first array in the response`);
      rows = guess ?? [];
    }
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/**
 * Capture date of a dataset, as "YYYY" or "YYYY-MM". The platform's own `date` field is authoritative
 * but mostly null in practice (all five Mes Aynak diachronic scans have date: null), so fall back to
 * Iconem's naming conventions, most specific first, looking at the asset name, then scene, then
 * project:
 *   `_d202411_`   capture date (`_d2011_` = year only) (the `_p……` next to it is the PROCESSING date — deliberately ignored)
 *   `(2021-07)`   / `2015-10`
 *   `_2012`       a bare year
 * Years outside 1990–2035 are rejected: "Church of the Assumption, 1783" names a building, not a scan.
 */
function captureDate(apiDate, ...texts) {
  if (apiDate) return { date: String(apiDate).slice(0, 10), dateSource: 'api' };
  const ok = (y) => +y >= 1990 && +y <= 2035;
  for (const t of texts) {
    if (!t) continue;
    let m = t.match(/_d((?:19|20)\d{2})(\d{2})?(?:\d{2})?(?=_|$)/);
    if (m && ok(m[1]) && !m[2]) return { date: m[1], dateSource: 'name' };
    if (m && ok(m[1]) && +m[2] >= 1 && +m[2] <= 12) return { date: `${m[1]}-${m[2]}`, dateSource: 'name' };
    m = t.match(/(?:^|[^\d])((?:19|20)\d{2})-(0[1-9]|1[0-2])(?!\d)/);
    if (m && ok(m[1])) return { date: `${m[1]}-${m[2]}`, dateSource: 'name' };
    m = t.match(/(?:^|[_\s(-])((?:19|20)\d{2})(?![\d-])/);
    if (m && ok(m[1])) return { date: m[1], dateSource: 'name' };
  }
  return { date: null, dateSource: null };
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** The asset's shift, only when it is a real 4×4 that differs from identity (every saved edit stores one). */
function placementOfAsset(a) {
  const out = {};
  const m = a.settings?.shift;
  if (Array.isArray(m) && m.length === 16 && m.every(Number.isFinite) && m.some((v, i) => Math.abs(v - IDENTITY[i]) > 1e-9)) out.shift = m;
  if (typeof a.settings?.useCrsTransform === 'boolean') out.useCrsTransform = a.settings.useCrsTransform;
  return out;
}
/** The scene's CRS code and its Google 3D Tiles offset (only when non-zero and Google is georeferenced). */
function placementOfScene(s) {
  const out = {};
  const code = s.crs?.code ?? s.EPSGCode;
  if (code != null && code !== '') out.epsg = String(code);
  const t = s.settings?.tiles || {};
  const off = Number(t.google3DTilesOffset);
  if (Number.isFinite(off) && off !== 0 && t.google3DTilesUseCrsTransform !== false) out.googleOffset = off;
  // Cesium mode draws the data at ellipsoid height z + (offsetCesiumTerrainToPointcloud ?? autoDetectedOffset)
  // (cesium.settings.layer.js potreeToCesiumPosition). Kept with its source: an automatic value is the
  // lowest point of the data put on whatever terrain the viewer had, often the bare ellipsoid.
  const c = s.settings?.cesium;
  if (c?.useCesium) {
    const manual = typeof c.offsetCesiumTerrainToPointcloud === 'number';
    const v = manual ? c.offsetCesiumTerrainToPointcloud : c.autoDetectedOffset;
    if (Number.isFinite(v) && v !== 0) { out.cesiumOffset = v; out.cesiumOffsetSource = manual ? 'manual' : 'auto'; }
  }
  return out;
}

const liveShare = (s) => s.name === NAME && !s.is_revoked && (!s.expires_at || new Date(s.expires_at) > new Date());

const ASSETS = {
  pointcloud: { key: 'pointclouds', keep: (a) => a.is_uploaded !== false && (INCLUDE_DELETED || !a.deleted_at) },
  tiles: { key: 'tiles', keep: (a) => a.is_uploaded !== false && (INCLUDE_DELETED || !a.deleted_at) },
  // `las` also holds plain .las/.laz; only COPC is streamable by range request.
  las: { key: 'las', keep: (a) => a.file_format === 'copc' && a.is_uploaded !== false && (INCLUDE_DELETED || !a.deleted_at) },
};

// ── run ──────────────────────────────────────────────────────────────────────────────────────────
try {
  await api('POST', '/user/login', { email, password });
} catch (e) {
  // A failed login is the most common way this script fails; it should read as one line, not a stack.
  console.error(`Login to ${API} failed: ${e.message}`);
  process.exit(1);
}
if (!jar.has('jwt')) {
  console.error(`Login to ${API} returned no "jwt" cookie — wrong API base URL, or an unverified email address.`);
  process.exit(1);
}
console.log(`logged in to ${API} · mode=${APPLY ? 'APPLY (creating links)' : 'dry-run'} · types=${[...TYPES]} · name="${NAME}"`);

const projects = await all(`/project?showOwned=true&showLinked=true&showPublic=false${INCLUDE_DELETED ? '&showDeleted=true' : ''}`, 'projects');
const entries = [], counts = { reused: 0, created: 0, wouldCreate: 0, failed: 0 };

for (const p of projects) {
  const base = `/project/${p.type === 'linked' ? 'linked/' : ''}${p.id}`;
  const DEL_Q = INCLUDE_DELETED && p.type !== 'linked' ? '?showDeleted=true' : '';
  let scenes;
  try { scenes = await all(`${base}/scene${DEL_Q}`, 'scenes'); }
  catch (e) { console.warn(`  skip project ${p.name}: ${e.message}`); continue; }

  for (const s0 of scenes) {
    // The scene list may leave `settings` out; read the scene itself once when it does.
    let s = s0;
    if (s.settings === undefined) {
      try { const r = await api('GET', `${base}/scene/${s0.id}${DEL_Q}`); s = { ...s0, ...(r?.scene ?? r ?? {}) }; }
      catch (e) { console.warn(`  scene ${p.name}/${s0.name}: settings not read (${e.message})`); }
    }
    const scenePlacement = placementOfScene(s);
    for (const type of TYPES) {
      const { key, keep } = ASSETS[type];
      let assets;
      try { assets = (await all(`${base}/scene/${s.id}/${type}${DEL_Q}`, key)).filter(keep); }
      catch (e) { console.warn(`  skip ${type} in ${p.name}/${s.name}: ${e.message}`); continue; }

      for (const a of assets) {
        const route = `${base}/scene/${s.id}/${type}/${a.id}/share`;
        const label = `${p.name} / ${s.name} / ${a.name}`;
        try {
          const { shares = [] } = await api('GET', `${route}${DEL_Q}`);
          let share = shares.find(liveShare);
          const isDeleted = Boolean(a.deleted_at ?? s.deleted_at ?? p.deleted_at);
          if (isDeleted && DELETED_IN && !DELETED_IN.test(label)) continue;
          if (!share && isDeleted) { console.log(`  skip deleted  [${type}] ${label} (no live link)`); continue; }
          const mayCreate = APPLY && (!CREATE_IN || CREATE_IN.test(label));
          const wasCreated = !share && mayCreate;
          if (!share && mayCreate) share = await api('POST', route, { name: NAME });
          else if (!share) { counts.wouldCreate++; console.log(`  would create  [${type}] ${label}`); continue; }
          // The backend's formatShareForClient always adds `url`; if a response ever lacks it, skip the
          // entry loudly rather than writing `url: undefined` into a manifest that /aggregate then serves.
          // Counted only as a failure — never also as reused/created.
          if (!share?.url) {
            counts.failed++;
            console.warn(`  FAILED [${type}] ${label}: share ${share?.token ?? '?'} has no url field`);
            continue;
          }
          if (wasCreated) counts.created++; else counts.reused++;
          const isLocal = String(scenePlacement.epsg ?? '').toLowerCase() === 'local';
          const rect = parseEwkbPolygon(a.location);
          const tbb = a.cloudjs?.tightBoundingBox ?? a.cloudjs?.boundingBox;
          const nativeBox = tbb && ['lx', 'ly', 'lz', 'ux', 'uy', 'uz'].map((k) => tbb[k]);
          entries.push({
            type, format: type === 'pointcloud' ? 'potree' : type === 'las' ? 'copc' : '3dtiles',
            url: share.url, name: a.name, project: p.name, scene: s.name,
            // ids let a client group datasets by scene without trusting names to be unique
            projectId: p.id, sceneId: s.id, assetId: a.id,
            ...captureDate(a.date, a.name, s.name, p.name),
            ...placementOfAsset(a), ...scenePlacement,
            ...(rect ? { apiRectangle: rect } : {}),
            ...(isLocal && Number.isFinite(s.longitude) && Number.isFinite(s.latitude) ? { scenePoint: [s.longitude, s.latitude] } : {}),
            ...(isLocal && nativeBox?.every(Number.isFinite) ? { nativeBox: nativeBox.map((v) => +v.toFixed(3)) } : {}),
            ...((a.deleted_at ?? s.deleted_at ?? p.deleted_at) ? { deletedAt: a.deleted_at ?? s.deleted_at ?? p.deleted_at } : {}),
          });
          console.log(`  ${wasCreated ? 'created' : 'reused '}       [${type}] ${label}`);
        } catch (e) {
          counts.failed++;
          console.warn(`  FAILED [${type}] ${label}: ${e.message}`);
        }
      }
    }
  }
}

// Keep the bounds scripts/aggregate-bake-bounds.mjs baked into the previous manifest (same share URL =
// same dataset), so a regenerated manifest still places its mosaic without probing a child root.
// Bounds in a local frame (centre at the ECEF origin) place nothing: those entries are placed below and baked again.
// A placement found before is kept when this run cannot place (no tile server, or --no-place).
const PLACE_KEYS = ['lon', 'lat', 'alt', 'placement', 'placementHost', 'altFrom', 'footprintFrom'];
let prevByUrl = new Map();
try {
  const prev = JSON.parse(await fs.readFile(OUT, 'utf8'));
  prevByUrl = new Map((prev.entries || []).map((e) => [e.url, e]));
  for (const e of entries) {
    // a CRS set by hand for a cloud whose files declare none (/stream &crs=): kept, it places the dataset
    const crs = prevByUrl.get(e.url)?.crs;
    if (crs && !e.crs) e.crs = crs;
    const b = prevByUrl.get(e.url)?.bounds;
    if (b?.sphere && Math.hypot(b.sphere[0], b.sphere[1], b.sphere[2]) >= 1e6) e.bounds = b;
  }
} catch { /* no previous manifest */ }
if (!flag('no-place') && entries.some((e) => e.epsg === 'local')) {
  const server = opt('server', 'http://localhost:3001').replace(/\/$/, '');
  let up = true;
  try { await fetch(`${server}/openapi.json`, { signal: AbortSignal.timeout(3000) }); } catch { up = false; }
  if (up) {
    console.log(`\nplacing local-frame datasets from the API's rectangles and pins (${server})`);
    const { placed, unplaced } = await placeLocalEntries(entries, { server });
    console.log(`placed: ${Object.entries(placed).map(([k, v]) => `${v} ${k}`).join(' · ') || 'none'} · not placeable: ${unplaced.length}`);
    for (const u of unplaced) console.log(`  no location on the platform: ${u}`);
  } else console.warn(`no tile server at ${server}: local-frame datasets keep the placement of the previous manifest, if any`);
}
for (const e of entries) {
  const p = prevByUrl.get(e.url);
  if (e.placement || !p?.placement) continue;
  for (const k of PLACE_KEYS) if (p[k] !== undefined) e[k] = p[k];
  if (p.bounds) e.bounds = p.bounds;
}

// The manifest is exactly the shape /aggregate's local sets read: { label, entries: [{url, format}] }.
await fs.mkdir(path.dirname(OUT), { recursive: true });
await fs.writeFile(OUT, JSON.stringify({ label: `Iconem — ${NAME} (${entries.length} datasets)`,
  provider: 'Iconem', attribution: '© Iconem', generatedAt: new Date().toISOString(), entries }, null, 2));
const offsets = new Map(entries.filter((e) => e.googleOffset).map((e) => [`${e.project} / ${e.scene}`, e.googleOffset]));
console.log(`\nplacement: ${entries.filter((e) => e.shift).length} entries with a non-identity shift · ${offsets.size} scenes with a Google 3D Tiles offset`);
for (const [k, v] of offsets) console.log(`  google offset ${String(v).padStart(10)} m  ${k}`);
const cesium = new Map(entries.filter((e) => e.cesiumOffset).map((e) => [`${e.project} / ${e.scene}`, `${e.cesiumOffset} (${e.cesiumOffsetSource})`]));
console.log(`${cesium.size} scenes with a Cesium-mode offset`);
for (const [k, v] of cesium) console.log(`  cesium offset ${v.padStart(24)} m  ${k}`);
console.log(`${entries.filter((e) => e.deletedAt).length} entries deleted on the platform${INCLUDE_DELETED ? ' (kept: --include-deleted)' : ''}`);
console.log(`\n${projects.length} projects · reused ${counts.reused} · created ${counts.created} · would-create ${counts.wouldCreate} · failed ${counts.failed}`);
console.log(`manifest → ${OUT}  (gitignored — share URLs are bearer credentials)`);
if (!APPLY && counts.wouldCreate) console.log('Dry run only. Re-run with --apply to create the missing links.');
process.exitCode = await bakeAfterWrite(OUT, argv);
