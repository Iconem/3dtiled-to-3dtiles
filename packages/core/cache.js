/**
 * memoizeAsync — per-key cache for an async builder that also caches FAILURES (for a while).
 *
 * Every `*-live.js` adapter builds a per-URL "ctx" (parsed header/tree/etc.) once and reuses it for
 * every subsequent request against the same source — reasonable, since the source itself is treated
 * as immutable for the life of the process. But a plain `Map` that only calls `.set()` on the SUCCESS
 * path leaves a broken source with nothing cached: every retry (a client polling a failed tileset
 * load, several tabs/users hitting the same bad file) re-runs the WHOLE expensive builder from
 * scratch, only to fail at the same spot again. For adapters that eager-scan a whole multi-GB file
 * (RAD is the extreme case — a parallel range-fetch+decode pass per chunk), that repeated-work
 * pattern is enough to exhaust CPU/memory under retries. Caching the rejection too makes a broken
 * source fail fast on every subsequent call instead.
 *
 * Two refinements, both learnt from production:
 *   • The PROMISE is cached, not the settled value, so concurrent first calls for one key (a mosaic
 *     fanning out 16 `/stream` requests that all land on the same source) share ONE build instead of
 *     each running the builder.
 *   • `failureTtlMs` bounds how long a rejection is served, by default a minute: one "socket hang up"
 *     during the root read must not mark a perfectly good dataset broken until the process restarts.
 *   • `maxEntries` bounds how many are kept, least recently used out first (TILED_SOURCE_CTX_MAX, default 48). A ctx
 *     holds a source's whole index (a Potree hierarchy, COPC or EPT pages, I3S node pages) and, for a curved COPC,
 *     its finished 15–25 k-tile tree: tens of MB each. Kept forever, the world mosaic's 2 000 /stream sources took the
 *     heap past 4 GB and the process died; at 256 it still did (heap profile: 715 MB of curved COPC trees, 270 MB of
 *     I3S node pages, at 2 GB). 2026-12-07.
 */
const DEFAULT_MAX_ENTRIES = Math.max(1, Number(typeof process !== 'undefined' ? process.env?.TILED_SOURCE_CTX_MAX : 0) || 48);
export function memoizeAsync(builder, { failureTtlMs = 60_000, maxEntries = DEFAULT_MAX_ENTRIES } = {}) {
  const cache = new Map();                      // key → { promise } | { error, at }; Map order = least recently used first
  return (key) => {
    const hit = cache.get(key);
    if (hit) {
      if (!('error' in hit)) { cache.delete(key); cache.set(key, hit); return hit.promise; }
      if (Date.now() - hit.at < failureTtlMs) return Promise.reject(hit.error);
      cache.delete(key);                        // expired failure: try again
    }
    const promise = Promise.resolve().then(() => builder(key));
    const entry = { promise };
    cache.set(key, entry);
    promise.then(() => {}, (error) => { if (cache.get(key) === entry) cache.set(key, { error, at: Date.now() }); });
    // the oldest go past maxEntries (a request still using one keeps its own reference; the next one rebuilds it)
    for (const k of cache.keys()) { if (cache.size <= maxEntries) break; cache.delete(k); }
    return promise;
  };
}

/**
 * The last things read, kept up to a total size: `get(key, load, sizeOf)` answers with the promise of `load()`, the same
 * one for every caller until it is dropped, so that requests that land together share one read (a fragment, then
 * the tiles of the file it describes). The least recently used go once the sizes (`sizeOf(value)`, by default the
 * value's `length`) add up to more than `maxBytes`; the one just read always stays. A load that fails keeps nothing.
 * @param {number} maxBytes
 * @returns {(key:string, load:()=>Promise<any>, sizeOf?:(value:any)=>number) => Promise<any>}
 */
export function sizedLru(maxBytes) {
  const entries = new Map();                    // key → { promise, bytes }, oldest first
  let held = 0;
  return (key, load, sizeOf = (v) => v?.length ?? 0) => {
    const hit = entries.get(key);
    if (hit) { entries.delete(key); entries.set(key, hit); return hit.promise; }
    const entry = { bytes: 0, promise: null };
    entry.promise = Promise.resolve().then(load).then((value) => {
      if (entries.get(key) === entry) {
        entry.bytes = sizeOf(value); held += entry.bytes;
        for (const [k, e] of entries) { if (held <= maxBytes || e === entry) break; entries.delete(k); held -= e.bytes; }
      }
      return value;
    }, (e) => { if (entries.get(key) === entry) entries.delete(key); throw e; });
    entries.set(key, entry);
    return entry.promise;
  };
}
