/**
 * tileset-uris.js — every address a tileset.json names, for the routes that serve someone else's tileset under an address
 * of ours (/gltf, /proxy): a relative address would otherwise be looked for on this server.
 *
 * The template variables of implicit tiling (`{level}`, `{x}`, `{y}`, `{z}`) stay literal, in a path and in a query: the
 * client fills them in, and it looks for the braces.
 */
const BRACES = /%7B(level|x|y|z)%7D/gi;
export const keepTemplate = (s) => s.replace(BRACES, (_, v) => `{${v.toLowerCase()}}`);
/** encodeURIComponent that leaves the template variables as they are. */
export const encodeTemplate = (s) => keepTemplate(encodeURIComponent(s));

/**
 * `uri` as the file at `src` names it → absolute. One without a query of its own takes the one of `src`: an access token
 * is often written only on the tileset's address (Agisoft Cloud), and CesiumJS does the same.
 */
export function resolveUri(uri, src) {
  if (/^(data|blob):/i.test(uri)) return uri;
  const abs = /^[a-z][a-z0-9+.-]*:\/\//i.test(uri);
  const out = new URL(uri, src);
  if (!abs && !out.search) out.search = new URL(src).search;
  return keepTemplate(out.href);
}

/**
 * Calls `fn(uri, kind)` on every address of a tileset and writes back what it returns. `kind`: `content` (1.0 and 1.1,
 * one or several per tile), `subtree` (an implicit tiling's template, in 1.1 or as the 1.0 extension), `schema`.
 */
export function mapTilesetUris(ts, fn) {
  const set = (o, key, kind) => { if (o && typeof o[key] === 'string') o[key] = fn(o[key], kind); };
  const content = (c) => { if (c && typeof c === 'object') set(c, typeof c.uri === 'string' ? 'uri' : 'url', 'content'); };
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    const several = node.extensions?.['3DTILES_multiple_contents'];
    for (const c of [node.content, ...(node.contents ?? []), ...(several?.contents ?? several?.content ?? [])]) content(c);
    for (const tiling of [node.implicitTiling, node.extensions?.['3DTILES_implicit_tiling']]) set(tiling?.subtrees, 'uri', 'subtree');
    for (const c of node.children ?? []) visit(c);
  };
  visit(ts.root);
  set(ts, 'schemaUri', 'schema'); set(ts.extensions?.['3DTILES_metadata'], 'schemaUri', 'schema');
  return ts;
}

/**
 * A subtree file (binary, or JSON) whose buffers are files of their own, named relative to it → the same with each
 * address mapped by `fn`. One that holds its own buffers comes back untouched.
 */
export function mapSubtreeUris(buf, fn) {
  const binary = buf.length >= 24 && buf.toString('latin1', 0, 4) === 'subt';
  const jsonLength = binary ? Number(buf.readBigUInt64LE(8)) : buf.length;
  let json; try { json = JSON.parse(buf.toString('utf8', binary ? 24 : 0, (binary ? 24 : 0) + jsonLength)); } catch { return buf; }
  const named = (json.buffers ?? []).filter((b) => typeof b.uri === 'string' && !/^data:/i.test(b.uri));
  if (!named.length) return buf;
  for (const b of named) b.uri = fn(b.uri);
  const text = Buffer.from(JSON.stringify(json));
  if (!binary) return text;
  const pad = Buffer.alloc((8 - text.length % 8) % 8, 0x20), head = Buffer.from(buf.subarray(0, 24));
  head.writeBigUInt64LE(BigInt(text.length + pad.length), 8);
  return Buffer.concat([head, text, pad, buf.subarray(24 + jsonLength)]);
}
