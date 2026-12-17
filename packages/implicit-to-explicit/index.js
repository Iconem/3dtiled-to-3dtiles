#!/usr/bin/env node
/**
 * implicit-to-explicit — Convert a 3D Tiles 1.1 IMPLICIT octree/quadtree tileset to EXPLICIT.
 *
 * Supports both OCTREE and QUADTREE subdivision schemes, local dirs and remote https:// URLs.
 *
 * CLI:  node index.js <tilesetDir|tilesetUrl>  [outFile]
 *   Local dir: reads subtrees from disk, writes tileset-explicit.json
 *   Remote URL: reads subtrees via fetch, prints explicit JSON to stdout
 *
 * JS API:
 *   transcodeToExplicit(dir, outFile?)   local
 *   buildExplicitFromUrl(tilesetUrl, { maxLevels }?)   remote → returns { tileset, avail, baseUrl }
 *     maxLevels caps the expansion (levels 0 … maxLevels-1): a depth-limited export must not read
 *     every subtree of a deep octree first.
 */

import fs   from 'fs/promises';
import path from 'path';
import { fetchSource, fetchSourceJson } from '3dtiles-convert-core';

import { buildExplicitTileset as _buildExplicitTileset } from '3dtiles-convert-core';

// ── Local tileset transcoder ──────────────────────────────────────────────────

export async function transcodeToExplicit(tilesetDir, outFile) {
  const raw = JSON.parse(await fs.readFile(path.join(tilesetDir, 'tileset.json'), 'utf8'));
  const { tileset } = await _buildExplicitTileset(raw, async (uri) => {
    try { return await fs.readFile(path.join(tilesetDir, uri)); }
    catch { return null; }
  });
  const dest = outFile ?? path.join(tilesetDir, 'tileset-explicit.json');
  await fs.writeFile(dest, JSON.stringify(tileset, null, 2), 'utf8');
  console.log(`Written → ${dest}`);
  return dest;
}

// ── Remote tileset builder ─────────────────────────────────────────────────────

/**
 * Build an explicit tileset JSON from a remote implicit tileset URL.
 * Returns { tileset (the explicit JSON object), baseUrl, contentUriTemplate }.
 */
export async function buildExplicitFromUrl(tilesetUrl, { maxLevels = null, onSubtreeFailure = null, onSubtree = null, onProgress = null, signal = null } = {}) {
  const raw = await fetchSourceJson(tilesetUrl, { signal });
  const baseUrl = tilesetUrl.replace(/\/[^/]+$/, '/');

  const { tileset, avail, content, subtrees, buffers, availLevels } = await _buildExplicitTileset(raw, async (uri) => {
    // A subtree still unread after retries prunes its whole branch, so the caller hears about it:
    // `onSubtreeFailure({ uri, status, error })` may throw to stop.
    const u = new URL(uri, baseUrl).href;
    try { return await fetchSource(u, { signal }); }
    catch (e) {
      if (signal?.aborted) throw e;
      onSubtreeFailure?.({ uri: u, status: e.status, error: String(e.message || e) });
      return null;
    }
  }, maxLevels, { onSubtree, onProgress, signal });

  // avail/content/subtrees: coordinate keys ("level-x-y-z") — what a copy that STAYS implicit needs
  return { tileset, baseUrl, raw, avail, content, subtrees, buffers, availLevels };
}

// ── CLI ───────────────────────────────────────────────────────────────────────

const isCli = process.argv[1] &&
  new URL(import.meta.url).pathname === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).pathname;

if (isCli) {
  const [,, src, outFile] = process.argv;
  if (!src) { console.error('Usage: implicit-to-explicit <tilesetDir|tilesetUrl> [outFile]'); process.exit(1); }
  const run = src.startsWith('http')
    ? buildExplicitFromUrl(src).then(({tileset}) => console.log(JSON.stringify(tileset, null, 2)))
    : transcodeToExplicit(path.resolve(src), outFile ? path.resolve(outFile) : undefined);
  run.catch(e => { console.error(e.message); process.exit(1); });
}
