/**
 * aggregate-set-to-stac.mjs — an /aggregate set as a static STAC 1.1 catalog: one Collection for the set, one Item per
 * dataset, every href relative (a self-contained catalog: copy the folder anywhere, it still works).
 *
 *   node scripts/aggregate-set-to-stac.mjs <set | manifest.json> <outDir> [--base=https://3dtiled.iconem.com]
 *        [--viewer=https://demo.3dtiled.iconem.com] [--name=<set name on the server>] [--private] [--clean]
 *
 * <set> is a committed set (openheritage3d, funes, world …, resolved as scripts/export-aggregate-set.mjs does); a path
 * reads a manifest file instead (a machine-local set such as iconem-public), served on the tile server as `?set=<name>`
 * (the file's base name unless --name says otherwise).
 *
 * The Collection: the set's extent (union of the members' footprints, span of their known dates), licence, providers,
 * and two assets: the whole set as ONE 3D Tiles tileset (/aggregate/tileset.json?set=<name>) and its dataset index
 * (/aggregate/index.json?set=<name>). Each Item: the dataset's footprint (its baked `bounds.footprint(s)`, else a box
 * around its bounding sphere, else its lon/lat), its date (`datetime` for a day, `start_datetime`/`end_datetime` for a
 * month or a year), and its 3D Tiles tileset as served by 3dtiled:
 *   - `tileset-in-set`: /aggregate/tileset.json?set=<name>&id=<id>, the set's mosaic reduced to this one dataset. Its
 *     address names no source URL, so it is the only tileset asset of a private set;
 *   - `tileset`: what the mosaic's own leaf points to (/stream/… for a point cloud or splat, the producer's tileset or
 *     /proxy/… for 3D Tiles), for open sets only;
 *   - `source`: the dataset in its own format at its producer, for open sets only.
 *
 * PRIVATE SETS. A set with any member that is an Iconem share link (a bearer credential), or any set given --private, is
 * written with no source URL anywhere: no `tileset`, no `source`, no manifest `source` text, and never `bounds.native`
 * (which repeats the URL). Write such a catalog to a git-ignored folder (.local/stac/…). A set marked `unlisted` (its name
 * is its secret) is refused. Vendor shares (`share`: Pix4D, DroneDeploy, iTwin) are public datasets: kept.
 *
 * The id of an Item is the dataset id /aggregate/index.json reports (sha1 of its URL, 10 hex characters), behind a
 * readable slug of its name.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { resolveCommittedSet, countryOf, __test } from '../packages/tile-server/aggregate-live.js';
import { ecefToLlh } from '../packages/core/ecef.js';

const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const flag = (k) => args.includes(`--${k}`);
const [src, outDir] = args.filter((a) => !a.startsWith('--'));
if (!src || !outDir) {
  console.error('usage: node scripts/aggregate-set-to-stac.mjs <set | manifest.json> <outDir> [--base=…] [--viewer=…] [--name=…] [--private] [--clean]');
  process.exit(2);
}
const BASE = opt('base', 'https://3dtiled.iconem.com').replace(/\/$/, '');
const VIEWER = opt('viewer', 'https://demo.3dtiled.iconem.com').replace(/\/$/, '');
const STAC_VERSION = '1.1.0';
const UNDATED_FROM = opt('undated-from', '1990-01-01');
const EXT = {
  proj: 'https://stac-extensions.github.io/projection/v2.0.0/schema.json',
  sci: 'https://stac-extensions.github.io/scientific/v1.0.0/schema.json',
};

// ── the set ──────────────────────────────────────────────────────────────────────────────────────
const fromFile = /[\\/]|\.json$/i.test(src);
let set, setName;
if (fromFile) {
  const m = JSON.parse(await fs.readFile(src, 'utf8'));
  if (m.unlisted) { console.error('this set is unlisted (its name is its secret): no catalog written'); process.exit(1); }
  setName = opt('name', path.basename(src).replace(/\.json$/i, ''));
  set = { label: m.label ?? setName, description: m.description, source: m.source, provider: m.provider, attribution: m.attribution, listedAt: m.boundsBakedAt ?? m.generatedAt,
    entries: (m.entries ?? []).map((e) => ({ ...e, provider: e.provider ?? m.provider, attribution: e.attribution ?? m.attribution, set: setName })) };
} else {
  setName = src;
  const m = await resolveCommittedSet(src);
  const raw = await fs.readFile(new URL(`../packages/tile-server/aggregate-sets/${src}.json`, import.meta.url), 'utf8').then(JSON.parse, () => ({}));
  set = { label: m.label, description: raw.description, source: raw.source, provider: raw.provider, attribution: raw.attribution, listedAt: raw.boundsBakedAt ?? raw.generatedAt, entries: m.entries };
}
// an Iconem share link is a bearer credential; a vendor share (`share`) names a public dataset whose key the server fetches
// An undated dataset: STAC wants a datetime or a closed range. It was captured before the set listed it, so its range ends
// there and starts at --undated-from (1990): wide on purpose, so that a date filter keeps it, as the tile server's own
// &from=/&to= keep undated datasets. `3dtiled:date_unknown` says the range is not a capture date.
const listed = /^\d{4}-\d{2}-\d{2}/.test(set.listedAt ?? '') ? set.listedAt.slice(0, 10) : new Date().toISOString().slice(0, 10);
const UNDATED = { datetime: null, start_datetime: `${UNDATED_FROM}T00:00:00Z`, end_datetime: `${listed}T23:59:59Z` };
const SHARE_LINK = /api\.iconem\.com\/s\//;
const isPrivateEntry = (e) => SHARE_LINK.test(e.url ?? '');
const PRIVATE = flag('private') || set.entries.some(isPrivateEntry);

// ── helpers ──────────────────────────────────────────────────────────────────────────────────────
const idOf = (x) => createHash('sha1').update(x).digest('hex').slice(0, 10);   // as aggregate-live.js: the index.json id
const slug = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');
const nameOf = (e) => ['name', 'label', 'title'].map((k) => e[k]).find((v) => typeof v === 'string' && v.trim())?.trim() ?? null;
const r6 = (v) => Math.round(v * 1e6) / 1e6;

/** A closed ring, counter-clockwise (RFC 7946's right-hand rule), coordinates rounded. */
function ring(pts) {
  const r = pts.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])).map(([x, y]) => [r6(x), r6(y)]);
  if (r.length < 3) return null;
  if (r[0][0] !== r.at(-1)[0] || r[0][1] !== r.at(-1)[1]) r.push([...r[0]]);
  if (r.length < 4) return null;
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a < 0 ? r.reverse() : r;
}

/** The dataset's footprint as GeoJSON: its baked outline(s), else a box around its sphere, else its point. */
function geometryOf(e) {
  const b = e.bounds ?? {};
  const multi = Array.isArray(b.footprints) ? b.footprints.map(ring).filter(Boolean) : [];
  if (multi.length > 1) return { type: 'MultiPolygon', coordinates: multi.map((r) => [r]) };
  const one = multi[0] ?? (Array.isArray(b.footprint) ? ring(b.footprint) : null);
  if (one) return { type: 'Polygon', coordinates: [one] };
  if (Array.isArray(b.sphere) && b.sphere.length === 4) {
    const [lon, lat] = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
    const dLat = Math.min(b.sphere[3] / 111320, 89), dLon = Math.min(dLat / Math.max(Math.cos(lat * Math.PI / 180), 0.01), 179);
    const s = Math.max(lat - dLat, -90), n = Math.min(lat + dLat, 90), w = Math.max(lon - dLon, -180), ea = Math.min(lon + dLon, 180);
    return { type: 'Polygon', coordinates: [ring([[w, s], [ea, s], [ea, n], [w, n]])] };
  }
  if (Number.isFinite(e.lon) && Number.isFinite(e.lat)) return { type: 'Point', coordinates: [r6(e.lon), r6(e.lat)] };
  return null;
}

function bboxOf(g) {
  const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates.flat() : g.coordinates.flat(2);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** 'YYYY-MM-DD' → a datetime; 'YYYY-MM' or 'YYYY' → a range; anything else → unknown. */
function datesOf(d) {
  const s = d == null ? '' : String(d).trim();
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return { datetime: `${m[1]}-${m[2]}-${m[3]}T00:00:00Z` };
  if ((m = /^(\d{4})-(\d{2})$/.exec(s))) {
    const last = new Date(Date.UTC(+m[1], +m[2], 0)).getUTCDate();
    return { datetime: null, start_datetime: `${m[1]}-${m[2]}-01T00:00:00Z`, end_datetime: `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}T23:59:59Z` };
  }
  if ((m = /^(\d{4})$/.exec(s))) return { datetime: null, start_datetime: `${m[1]}-01-01T00:00:00Z`, end_datetime: `${m[1]}-12-31T23:59:59Z` };
  return null;
}

/** A licence text → an SPDX id when it names one unambiguously (with its version), else 'other'. */
function spdxOf(t) {
  const s = String(t ?? '');
  if (/^CC0\b/i.test(s)) return 'CC0-1.0';
  let m;
  if ((m = /\bCC[ -]BY((?:-NC)?(?:-SA|-ND)?)\s+(\d\.\d)(\s+AU)?\b/i.exec(s))) return `CC-BY${m[1].toUpperCase()}-${m[2]}${m[3] ? '-AU' : ''}`;
  if (/Creative Commons Attribution 3\.0 Australia/i.test(s)) return 'CC-BY-3.0-AU';
  if (/Licence Ouverte \(Etalab\) 2\.0/i.test(s)) return 'etalab-2.0';
  if (/dl-de\/by-2-0/i.test(s)) return 'DL-DE-BY-2.0';
  if (/dl-de\/zero-2-0|Datenlizenz Deutschland – Zero 2\.0/i.test(s)) return 'DL-DE-ZERO-2.0';
  return 'other';
}
/** The licence's SPDX id, its version read from the attribution when the licence leaves it out ("CC BY-NC" + "… CC BY-NC 4.0"). */
function licenseOf(licence, attribution) {
  const id = spdxOf(licence);
  const fam = /\bCC[ -]BY((?:-NC)?(?:-SA|-ND)?)\b/i.exec(licence ?? '');
  if (id !== 'other' || !fam) return id;
  const a = spdxOf(attribution), want = `CC-BY${fam[1].toUpperCase()}-`;
  return a.startsWith(want) && /^\d/.test(a.slice(want.length)) ? a : 'other';
}
const licenceLink = (id) => (id === 'other' ? null : { rel: 'license', href: `https://spdx.org/licenses/${id}.html`, type: 'text/html', title: id });

/** The media type of a dataset's own file, by format. */
const SOURCE_TYPE = { copc: 'application/vnd.laszip+copc', las: 'application/vnd.las', laz: 'application/vnd.laszip' };
const sourceType = (fmt, url) => SOURCE_TYPE[fmt] ?? (/\.json(\?|$)/i.test(url) ? 'application/json' : undefined);
const epsgOf = (c) => (/^EPSG:\d+$/i.test(String(c ?? '')) ? String(c).toUpperCase() : null);
const viewerLink = (href, title) => ({ rel: 'alternate', type: 'text/html', title, href: `${VIEWER}/?renderer=3dtrjs&load=${encodeURIComponent(href)}` });
const setQuery = `set=${encodeURIComponent(setName)}`;

// ── items ────────────────────────────────────────────────────────────────────────────────────────
const items = [], skipped = [], seen = new Set();
for (const e of set.entries) {
  if (!e.url) { skipped.push('no url'); continue; }
  const id = idOf(e.url);
  if (seen.has(id)) { skipped.push('duplicate'); continue; }
  seen.add(id);
  const geometry = geometryOf(e);
  if (!geometry) { skipped.push('no position'); continue; }
  const fmt = e.format || '3dtiles';
  // a name that is only a file name (tileset.json) says less than the scene
  const title = (/^[\w.-]+\.json$/i.test(nameOf(e) ?? '') && e.scene ? null : nameOf(e)) ?? e.scene ?? id;
  const licence = e.licence ?? null;
  const license = licenseOf(licence, e.attribution);
  const dates = datesOf(e.date);
  const properties = {
    title,
    ...(e.scene && e.scene !== title ? { description: e.scene } : {}),
    ...(dates ?? { datetime: null }),
    license,
    ...(e.provider ? { providers: [{ name: e.provider, roles: ['producer', 'licensor'] }] } : {}),
    '3dtiled:format': fmt,
    '3dtiled:set': e.set ?? setName,
    ...(e.project ? { '3dtiled:project': e.project } : {}),
    ...(countryOf(e) ? { '3dtiled:country': countryOf(e) } : {}),
    ...(licence ? { '3dtiled:licence': licence } : {}),
    ...(e.attribution ? { '3dtiled:attribution': e.attribution } : {}),
    ...(e.date != null && !dates ? { '3dtiled:date': String(e.date) } : {}),
    ...(Array.isArray(e.bounds?.heights) ? { '3dtiled:heights': e.bounds.heights } : {}),
    ...(Number.isFinite(e.bounds?.geometricError) ? { '3dtiled:geometric_error': e.bounds.geometricError } : {}),
    ...(e.doi ? { 'sci:doi': e.doi } : {}),
  };
  // a date we cannot place in time stays unknown: STAC wants a datetime or a range, so the range is left open-ended
  if (!dates) Object.assign(properties, UNDATED, { '3dtiled:date_unknown': true });
  const inSet = `${BASE}/aggregate/tileset.json?${setQuery}&id=${id}`;
  const assets = {
    'tileset-in-set': { href: inSet, type: 'application/json', roles: ['data'], title: '3D Tiles tileset (this dataset alone, from the set\'s mosaic, via 3dtiled)', 'proj:code': 'EPSG:4978' },
  };
  const links = [];
  if (!PRIVATE && !isPrivateEntry(e)) {
    const leaf = __test.childUrlFor(e, BASE, 'none');
    assets.tileset = { href: leaf, type: 'application/json', roles: ['data'], title: leaf.startsWith(BASE) ? '3D Tiles tileset (served by 3dtiled)' : '3D Tiles tileset (at its producer)', 'proj:code': 'EPSG:4978' };
    if (leaf !== e.url) {
      assets.source = { href: e.url, ...(sourceType(fmt, e.url) ? { type: sourceType(fmt, e.url) } : {}), roles: ['source'], title: `Source (${fmt}) at its producer`,
        ...(epsgOf(e.crs) ? { 'proj:code': epsgOf(e.crs) } : {}) };
    }
    for (const k of ['thumbnail', 'preview']) if (typeof e[k] === 'string' && /^https?:/.test(e[k])) assets.thumbnail = { href: e[k], roles: ['thumbnail'], title: 'Thumbnail' };
    if (e.page) links.push({ rel: 'about', href: e.page, type: 'text/html', title: 'Dataset page' });
    if (e.doi) links.push({ rel: 'cite-as', href: `https://doi.org/${e.doi}`, title: `DOI ${e.doi}` });
    links.push(viewerLink(leaf, 'Open in the 3dtiled viewer'));
  } else {
    links.push(viewerLink(inSet, 'Open in the 3dtiled viewer'));
  }
  const ll = licenceLink(license);
  if (ll) links.push(ll);
  const itemId = [slug(title), id].filter(Boolean).join('-');
  items.push({
    type: 'Feature', stac_version: STAC_VERSION,
    stac_extensions: [EXT.proj, ...(e.doi ? [EXT.sci] : [])],
    id: itemId, collection: setName, geometry, bbox: bboxOf(geometry), properties, links, assets,
  });
}

// ── collection ───────────────────────────────────────────────────────────────────────────────────
const boxes = items.map((it) => it.bbox);
const union = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
const starts = items.map((it) => it.properties.datetime ?? it.properties.start_datetime).filter(Boolean).sort();
const ends = items.map((it) => it.properties.datetime ?? it.properties.end_datetime).filter(Boolean).sort();
const licences = [...new Set(items.map((it) => it.properties.license))];
const providers = [...new Set(items.map((it) => it.properties.providers?.[0]?.name).filter(Boolean))];
const tally = (k) => [...new Set(items.map((it) => it.properties[k]).filter(Boolean))].sort();
const wholeSet = `${BASE}/aggregate/tileset.json?${setQuery}`;
const collection = {
  type: 'Collection', stac_version: STAC_VERSION, stac_extensions: [EXT.proj],
  id: setName,
  title: set.label,
  description: [set.description ?? set.label, !PRIVATE && set.source ? `Source: ${set.source}` : null,
    `Every dataset is also one 3D Tiles tileset through 3dtiled (${BASE}); the whole set is a single tileset, the collection's \`tileset\` asset.`,
    `Written by scripts/aggregate-set-to-stac.mjs (3dtiled-to-3dtiles).`].filter(Boolean).join('\n\n'),
  keywords: ['3D Tiles', '3dtiled', ...tally('3dtiled:format')],
  license: licences.length === 1 ? licences[0] : 'other',
  providers: [
    ...(providers.length <= 50 ? providers.map((name) => ({ name, roles: ['producer', 'licensor'] }))
      : set.provider ? [{ name: set.provider, roles: ['producer', 'licensor'] }] : []),
    { name: '3dtiled (Iconem)', roles: ['processor'], url: BASE, description: 'Streams every dataset of the set, whatever its format, as OGC 3D Tiles.' },
  ],
  extent: {
    spatial: { bbox: [union] },
    temporal: { interval: [[starts[0] ?? null, ends.at(-1) ?? null]] },
  },
  // a summary may not be an empty list
  summaries: Object.fromEntries(Object.entries({ '3dtiled:format': tally('3dtiled:format'), '3dtiled:country': tally('3dtiled:country'), license: licences.sort() })
    .filter(([, v]) => v.length)),
  ...(set.attribution ? { '3dtiled:attribution': set.attribution } : {}),
  assets: {
    tileset: { href: wholeSet, type: 'application/json', roles: ['data'], title: `The whole set as one 3D Tiles tileset (${items.length} datasets, via 3dtiled)`, 'proj:code': 'EPSG:4978' },
    index: { href: `${BASE}/aggregate/index.json?${setQuery}`, type: 'application/json', roles: ['metadata'], title: 'Dataset index of the set (ids, names, dates, positions)' },
  },
  links: [
    { rel: 'root', href: './collection.json', type: 'application/json', title: set.label },
    ...(licences.length === 1 && licenceLink(licences[0]) ? [licenceLink(licences[0])] : []),
    viewerLink(wholeSet, 'Open the whole set in the 3dtiled viewer'),
    ...items.map((it) => ({ rel: 'item', href: `./items/${it.id}.json`, type: 'application/geo+json', title: it.properties.title })),
  ],
};
for (const it of items) {
  it.links.unshift(
    { rel: 'root', href: '../collection.json', type: 'application/json', title: set.label },
    { rel: 'parent', href: '../collection.json', type: 'application/json', title: set.label },
    { rel: 'collection', href: '../collection.json', type: 'application/json', title: set.label },
  );
}

// ── write ────────────────────────────────────────────────────────────────────────────────────────
/** JSON with one key per line, but every array of numbers (a coordinate, a bbox) kept on one line. */
const dump = (o) => JSON.stringify(o, null, 1).replace(/\[\s*(-?[\d.e+-]+(?:,\s*-?[\d.e+-]+)*)\s*\]/g, (_, xs) => `[${xs.split(/,\s*/).join(',')}]`) + '\n';
const out = path.resolve(outDir);
if (flag('clean')) await fs.rm(path.join(out, 'items'), { recursive: true, force: true });
await fs.mkdir(path.join(out, 'items'), { recursive: true });
await fs.writeFile(path.join(out, 'collection.json'), dump(collection));
for (const it of items) await fs.writeFile(path.join(out, 'items', `${it.id}.json`), dump(it));

const by = (f) => Object.entries(items.reduce((a, it) => ((a[f(it)] = (a[f(it)] ?? 0) + 1), a), {})).map(([k, n]) => `${k} ${n}`).join(', ');
console.log(`${setName}: ${items.length} items${skipped.length ? `, ${skipped.length} skipped (${[...new Set(skipped)].join(', ')})` : ''}${PRIVATE ? ' — private set: no source URL written' : ''}`);
console.log(`  formats: ${by((it) => it.properties['3dtiled:format'])}`);
console.log(`  geometry: ${by((it) => it.geometry.type)}; dated: ${items.filter((it) => !it.properties['3dtiled:date_unknown']).length}`);
console.log(`  licences: ${by((it) => it.properties.license)}`);
