/**
 * tileset-name.js — the name every tileset.json of this server carries, so a client has something better to show
 * than a URL. It is written where readers look (the Blender add-on's order, which CesiumJS follows for the first):
 *
 *   1. `tileset.metadata`, in a property with the 3D Tiles 1.1 semantic NAME (`schema` holds the class);
 *   2. `asset.extras.name`, for a reader that does not know metadata, and the only place in a 1.0 tileset.
 *
 * The name comes, in order, from `&name=` on the request, from the source itself (a Potree `name`, an upstream
 * tileset's own name), from a readable piece of the source's address (a file stem, a folder), then from the
 * format. A share-link token or an opaque id is never a name: `sourceName` and `readableNameFromUrl` give null.
 *
 * `&name=` is presentation only. It is taken out of every cache key and is never part of what a source or an
 * upstream host is asked: the same dataset opened with and without a name is one cache entry, read once.
 */

/** The query parameter that names a tileset. */
export const NAME_PARAM = 'name';

/** A value as a name: one line, trimmed, 200 characters at most; null when nothing is left. */
export function cleanName(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  // eslint-disable-next-line no-control-regex
  const s = String(v).replace(/[\u0000-\u001f\u007f-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, 200) : null;
}

/** `&name=` of a request, or null. */
export const nameParam = (sp) => cleanName(sp?.get?.(NAME_PARAM) ?? null);

/** A long run of letters and digits with nothing between: a share-link token or an id, not a name. */
export const looksLikeToken = (n) => /^[A-Za-z0-9_-]{24,}$/.test(n) && /\d/.test(n) && /[A-Za-z]/.test(n);

/** Whether a URL's path is a share link (`/s/<token>/…`), looking inside a `?url=` it wraps. */
function isShareLink(x) {
  const u = new URL(x);
  const inner = u.searchParams.get('url');
  let p = u.pathname;
  if (inner) { try { p = new URL(inner).pathname; } catch { p = inner; } }
  return /\/s\/[^/]+\//.test(p);
}

/** A readable name for an ad-hoc child: the inner source file of a /stream URL, else the URL's tail. */
export function nameFromUrl(x) {
  try {
    const u = new URL(x);
    const inner = u.searchParams.get('url');
    const p = (inner ? new URL(inner) : u).pathname.split('/').filter(Boolean);
    const last = p.pop() || u.hostname;
    return /^(tileset\.json|cloud\.js|metadata\.json|lod-meta\.json)$/i.test(last) ? (p.pop() || last) : last;
  } catch { return x.slice(-40); }
}

/**
 * nameFromUrl, except for a URL whose path holds a credential: a share link (`/s/<token>/cloud.js`) or a
 * long opaque segment would put the token itself in the name, and names are shown, logged and copied.
 */
export function readableNameFromUrl(x) {
  try { if (isShareLink(x)) return null; } catch { return null; }
  const n = nameFromUrl(x);
  return looksLikeToken(n) ? null : n;
}

// Path segments that say what kind of thing is there, not which one: the name is the segment before them.
const GENERIC_SEGMENT = /^(tileset\.json|cloud\.js|ept\.json|ept|metadata\.json|lod-meta\.json|meta\.json|metadata\.xml|3dscenelayer\.json|layers|\d+|sceneserver|3dtilesserver|3dtiles|3d-tiles|tiles|data)$/i;
// What a source file's name ends with, dropped to leave its stem.
const SOURCE_EXT = /(\.copc\.laz|\.vpc\.gz|\.[a-z0-9]{1,8})$/i;

/**
 * A name read from a source's address (a URL, a `file:` URL or a path on this machine): the file stem of a
 * single-file source (`autzen.copc.laz` → `autzen`), the folder of one named by an entry file
 * (`…/lion/cloud.js` → `lion`). The query string is never read. Null for a share link, a token, or nothing readable.
 */
export function sourceName(src) {
  if (typeof src !== 'string' || !src) return null;
  let pathname = src.split(/[?#]/)[0];
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(src)) {
    try { if (isShareLink(src)) return null; pathname = new URL(src).pathname; } catch { return null; }
  }
  const segs = pathname.split(/[\\/]/).filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  while (segs.length > 1 && GENERIC_SEGMENT.test(segs[segs.length - 1])) segs.pop();
  const last = segs.pop();
  if (!last || GENERIC_SEGMENT.test(last) || /^[a-z]:$/i.test(last)) return null;
  const stem = last.replace(SOURCE_EXT, '') || last;
  return looksLikeToken(stem) || looksLikeToken(last) ? null : cleanName(stem);
}

/**
 * A name for the tileset a URL answers, from the URL alone: its own `&name=` when it is one of this server's, else
 * the source it wraps (`?url=`), else its path. No other query parameter is read (a set's name can be a secret).
 */
export function nameFromTilesetUrl(x) {
  try {
    const u = new URL(x, 'http://local');
    return nameParam(u.searchParams) ?? sourceName(u.searchParams.get('url') || String(x));
  } catch { return null; }
}

/** What a format is called when its source says nothing better. */
const FORMAT_NAMES = {
  copc: 'COPC point cloud', ept: 'EPT point cloud', potree: 'Potree point cloud', sog: 'Gaussian splats (SOG)', lcc: 'Gaussian splats (LCC)',
  lcc2: 'Gaussian splats (LCC2)', rad: 'Gaussian splats (RAD)', geosplats: 'Gaussian splats', i3s: 'I3S scene layer',
  threemx: '3MX mesh', osgb: 'OSGB mesh', nexus: 'Nexus mesh', las: 'LAS point cloud', laz: 'LAZ point cloud',
};
export const formatName = (fmt) => FORMAT_NAMES[String(fmt || '').toLowerCase()] ?? '3D Tiles tileset';

/** The NAME-semantic property of a class of a schema, or null. */
const nameProperty = (schema, cls) => Object.entries(schema?.classes?.[cls]?.properties ?? {}).find(([, p]) => p?.semantic === 'NAME')?.[0] ?? null;

/**
 * The name a tileset gives itself, read in the Blender add-on's order: the NAME-semantic property of
 * `tileset.metadata`, a `name` / `title` there, `asset.extras.name` / `title`, `asset.title`. Null when it has none
 * (or only a token).
 */
export function tilesetOwnName(ts) {
  if (!ts || typeof ts !== 'object') return null;
  const props = ts.metadata?.properties ?? {};
  const sem = nameProperty(ts.schema, ts.metadata?.class);
  const candidates = [sem ? props[sem] : null, props.name, props.title, ts.asset?.extras?.name, ts.asset?.extras?.title, ts.asset?.title];
  for (const c of candidates) { const n = cleanName(c); if (n && !looksLikeToken(n)) return n; }
  return null;
}

/** The first of these that is a name: what a route calls with `&name=`, the source's own name, its address, a fallback. */
export function firstName(...candidates) {
  for (const c of candidates) { const n = cleanName(c); if (n) return n; }
  return null;
}

const TILESET_CLASS = { description: 'A tileset as a whole', properties: { name: { type: 'STRING', semantic: 'NAME' } } };

/**
 * Write `name` on a tileset: `asset.extras.name` always (the other extras kept), and in a 1.1 tileset the root
 * metadata entity too. What the tileset already says is merged, never replaced:
 *   · no `metadata` yet: a class with a NAME property is added to `schema` (`className`, `tileset` by default; a class
 *     of that id already there is used if it has a NAME property, else another id is taken) and the entity is set;
 *   · `metadata` of a class that has a NAME property: that property is set, the others stay;
 *   · `metadata` of any other class, or a `schemaUri` (a schema we cannot add to): `asset.extras.name` only.
 * Only `ts` itself is written: `asset`, `schema` and `metadata` are replaced by copies, as the tree may be a kept one.
 */
export function stampName(ts, name, { className = 'tileset' } = {}) {
  const n = name === NAME_SLOT ? NAME_SLOT : cleanName(name);
  if (!ts || typeof ts !== 'object' || !n) return ts;
  ts.asset = { ...(ts.asset || { version: '1.1' }), extras: { ...(ts.asset?.extras || {}), name: n } };
  if (!(parseFloat(ts.asset.version) >= 1.1) || ts.schemaUri) return ts;
  if (ts.metadata) {
    const prop = nameProperty(ts.schema, ts.metadata.class);
    if (prop) ts.metadata = { ...ts.metadata, properties: { ...(ts.metadata.properties || {}), [prop]: n } };
    return ts;
  }
  const classes = { ...(ts.schema?.classes || {}) };
  let cls = className;
  for (let i = 1; classes[cls] && !nameProperty({ classes }, cls); i++) cls = `${className}_${i}`;
  if (!classes[cls]) classes[cls] = TILESET_CLASS;
  ts.schema = { ...(ts.schema || { id: 'tileset' }), classes };
  ts.metadata = { class: cls, properties: { [nameProperty(ts.schema, cls)]: n } };
  return ts;
}

/**
 * A stand-in stamped where the name goes in a tileset JSON kept as text, so one kept text serves every `&name=`:
 * `fillNameSlot` puts the name in. Private-use characters, which cleanName removes from any real name.
 */
export const NAME_SLOT = 'tileset-name';
export const fillNameSlot = (text, name) => text.replaceAll(NAME_SLOT, () => JSON.stringify(String(name)).slice(1, -1));

/** The entries of a query that identify what is served: all but `name`. For cache keys. */
export const withoutNameParam = (sp) => [...sp].filter(([k]) => k !== NAME_PARAM);

/** A URL of this server with `&name=` added (replacing one already there). */
export function withNameParam(url, name) {
  const n = cleanName(name);
  if (!n) return url;
  const bare = url.replace(/([?&])name=[^&]*(&|$)/, (m, a, b) => (b ? a : ''));
  return `${bare}${bare.includes('?') ? '&' : '?'}${NAME_PARAM}=${encodeURIComponent(n)}`;
}
