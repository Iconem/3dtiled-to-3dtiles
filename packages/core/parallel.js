/**
 * @3dtiled/core — parallelism helpers.
 *
 * `parallelMap` runs an async worker over items with bounded concurrency. Combined with the
 * async `buildSpzBuffer` (zlib.gzip on the libuv threadpool) this fans tile encoding+gzip+write
 * across cores with no worker_threads. For decode-heavy formats, `WorkerPool` runs a worker script.
 *
 * Tune `UV_THREADPOOL_SIZE` (env) to raise the libuv pool above its default 4 for more gzip lanes.
 */
import os from 'os';

export const defaultConcurrency = () => Math.max(1, (os.cpus()?.length || 4) - 1);

/**
 * Run `fn(item, index)` over `items` with at most `concurrency` in flight (order-preserving result).
 * @template T,R
 * @param {T[]} items
 * @param {(item:T,index:number)=>Promise<R>} fn
 * @param {{concurrency?:number, onProgress?:(done:number,total:number)=>void}} [opts]
 * @returns {Promise<R[]>}
 */
export async function parallelMap(items, fn, opts = {}) {
  const concurrency = Math.max(1, opts.concurrency || defaultConcurrency());
  const results = new Array(items.length);
  let next = 0, done = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i], i);
      done++;
      if (opts.onProgress) opts.onProgress(done, items.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

/**
 * Minimal worker_threads pool for decode-heavy formats. `workerURL` is a module that listens for
 * messages `{id, task}` and posts `{id, result}` / `{id, error}`. Reusable across tasks. A worker that dies
 * fails the task it held and is replaced, so one bad tile cannot shrink the pool or hang its caller.
 *
 * `warm` (the tile pool sets it; the worker script must answer `{warm: module}` with `{warmed: module}`, as
 * task-worker.js does): once a task module is known, the workers import it in the background, a few at a time, and a
 * task goes to a worker that has its module when one is free. `ready(module)` says whether a task would run without
 * waiting for such an import; runTileTaskOr builds a tile on the caller's thread when it would not. Without this a
 * worker imports a task module at its first task of that kind, and since a free worker is taken last-in first-out,
 * tiles asked one after the other all go to the same one: the first burst of 8 then found 7 workers that had never
 * loaded the module, each importing it under the others' load (the splat readers take 2.5 s alone on Windows, 5 s
 * seven at a time; measured on a streamed-SOG scene, 8 tiles in flight: 5 s for the first 40, 0.8 s for the next).
 */
export class WorkerPool {
  constructor(workerURL, size = defaultConcurrency(), { warm = false } = {}) {
    this.workerURL = workerURL; this.size = Math.max(1, size);
    this.workers = []; this.idle = []; this.queue = []; this._seq = 0; this._pending = new Map();
    this._spawning = null; this._closed = false;
    this._warm = warm; this._modules = new Set(); this._fresh = false; this._warming = 0;   // task modules seen so far (what every worker ends up holding); one just met
  }
  _add(Worker) {
    const w = new Worker(this.workerURL);
    w._task = null; w._module = null; w._modules = new Set();
    w.on('message', m => {
      if (m.warmed !== undefined) {   // an import that failed there is the first task's error to report
        w._modules.add(m.warmed); w._warming = false; this._warming--; this._free(w);
        const next = this.idle.findIndex(x => [...this._modules].some(mod => !x._modules.has(mod)));
        if (next >= 0) this._free(this.idle.splice(next, 1)[0]);
        return;
      }
      const p = this._pending.get(m.id); if (!p) return; this._pending.delete(m.id);
      if (w._module != null && !m.error) w._modules.add(w._module);   // it ran: the module is loaded there
      w._task = null; w.unref(); this._free(w);
      m.error ? p.reject(new Error(m.error)) : p.resolve(m.result);
    });
    const lost = (why) => {
      const i = this.workers.indexOf(w); if (i < 0) return;
      this.workers.splice(i, 1); this.idle = this.idle.filter(x => x !== w);
      if (w._warming) { w._warming = false; this._warming--; }
      if (w._task != null) { const p = this._pending.get(w._task); this._pending.delete(w._task); p?.reject(new Error(`tile worker died: ${why}`)); }
      if (!this._closed) { this._add(Worker); this._drain(); }
    };
    w.on('error', e => lost(e?.message || String(e)));
    w.on('exit', code => lost(`exit ${code}`));
    // An idle worker must not keep a CLI alive, and one holding a task must: referenced while it works (_drain),
    // released when it answers. After the listeners, since attaching one references the worker again.
    w.unref();
    this.workers.push(w); this._free(w);
  }
  /**
   * A worker that has nothing to do: it imports a module the pool uses and it lacks, else it is free for a task. A
   * quarter of the pool imports at a time, so the tiles asked for meanwhile keep their cores; the others stay free,
   * and import at their turn, or at a task that finds no worker with its module free.
   */
  _free(w) {
    if (this._warm && this._warming < Math.max(1, this.size >> 2)) for (const module of this._modules) {
      if (w._modules.has(module)) continue;
      try { w.postMessage({ warm: module }); w._warming = true; this._warming++; return; } catch { w._modules.add(module); }   // cannot be told: leave it to the first task
    }
    this.idle.push(w); this._drain();
  }
  async _spawn() {
    const { Worker } = await import('worker_threads');
    for (let i = 0; i < this.size; i++) this._add(Worker);
  }
  _drain() {
    for (let q = 0; q < this.queue.length && this.idle.length;) {
      const module = this._warm ? this.queue[q].task?.module : null;
      // the worker that has the task's module, when one is free; when one has it but is busy, the task waits for it
      // (or for the next that finishes importing) rather than start an import of its own; else the last one freed
      let at = this.idle.length - 1;
      if (module) {
        let i = at; while (i >= 0 && !this.idle[i]._modules.has(module)) i--;
        if (i >= 0) at = i;
        else if (this.workers.some(w => w._modules.has(module))) { q++; continue; }
      }
      const { id, task, transfer } = this.queue.splice(q, 1)[0];
      const w = this.idle.splice(at, 1)[0];
      w._task = id; w._module = task?.module ?? null; w.ref();
      try { w.postMessage({ id, task }, transfer || []); }
      catch (e) {   // a task that cannot be cloned: its own failure, and the worker is free again
        w._task = null; w.unref(); this.idle.push(w);
        const p = this._pending.get(id); this._pending.delete(id); p?.reject(e);
      }
    }
    // A module met for the first time: the workers still free import it now, rather than each at its first task.
    if (this._warm && this._fresh) { this._fresh = false; for (const w of this.idle.splice(0)) this._free(w); }
  }
  /**
   * Whether a task of `module` would start on a worker that has the module loaded: one such worker is free, or all of
   * them have it (then waiting for one is right). When not, the workers start importing it. Always true for a pool
   * that does not warm its workers.
   */
  ready(module) {
    if (!this._warm) return true;
    if (!this._modules.has(module)) {
      this._modules.add(module);
      if (!this.workers.length) (this._spawning ??= this._spawn()).catch(() => {});
      else for (const w of this.idle.splice(0)) this._free(w);
      return false;
    }
    if (!this.workers.length) return false;
    return this.workers.every(w => w._modules.has(module)) || this.idle.some(w => w._modules.has(module));
  }
  /** run a task object on a free worker; `transfer` = ArrayBuffers to move (zero-copy). */
  async run(task, transfer) {
    if (!this.workers.length) await (this._spawning ??= this._spawn());
    const id = this._seq++;
    if (this._warm && task?.module && !this._modules.has(task.module)) { this._modules.add(task.module); this._fresh = true; }
    return new Promise((resolve, reject) => { this._pending.set(id, { resolve, reject }); this.queue.push({ id, task, transfer }); this._drain(); });
  }
  async destroy() { this._closed = true; const ws = this.workers; this.workers = []; this.idle = []; await Promise.all(ws.map(w => w.terminate())); }
}

let override;   // setTileWorkers: what a run asked for, over the environment
/**
 * Ask for tile workers from inside the process (an export's `workers`, the CLI's `--workers`), over `TILED_WORKERS`:
 * same values as the flag; null or undefined gives the environment its say back. Returns what was set before, to restore.
 */
export function setTileWorkers(v) { const was = override; override = v == null || v === '' ? undefined : v; return was; }

/**
 * How many tile workers the `TILED_WORKERS` flag asks for: unset, `0` or `off` is none (today's single-thread
 * path, the default), `auto` is one per core but one and at most 8 (more did not go faster when measured, and each
 * worker holds its own decoder and buffers), a number is that many.
 */
export function tileWorkerCount(v = override ?? process.env.TILED_WORKERS) {
  if (v == null || v === '' || /^(0|off|false|no)$/i.test(String(v))) return 0;
  if (/^(auto|on|true|yes)$/i.test(String(v))) return Math.min(8, defaultConcurrency());
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

let shared = null, sharedSize = 0;
/**
 * The process's pool of tile workers, or null when the flag is off. Each worker runs `task-worker.js`: a task
 * names a module and one of its exports, and the worker calls it with the task's arguments (see runTileTask).
 * @param {number} [size] override of the flag (a converter's `workers` option)
 */
export function tilePool(size = tileWorkerCount()) {
  if (!size) return null;
  if (!shared || sharedSize !== size) { shared?.destroy(); shared = new WorkerPool(new URL('./task-worker.js', import.meta.url), sharedSize = size, { warm: true }); }
  return shared;
}

// Under `node --test` (and with TILED_WORKERS_COLD=wait) a tile waits for its worker, imports included, so that the
// worker path is what a test run with TILED_WORKERS checks.
const WAIT_FOR_WORKERS = !!process.env.NODE_TEST_CONTEXT || process.env.TILED_WORKERS_COLD === 'wait';
/**
 * The pool a live tile of task module `module` should be built on now, or null to build it on the caller's thread: no
 * tile workers, or none that has the module loaded and free yet (the first tiles of a format after the start; the
 * workers import it meanwhile, see WorkerPool). Asked before the tile's bytes are fetched for a worker, so that a
 * tile built here reads its source once.
 */
export function tilePoolFor(module) {
  const pool = tilePool();
  return pool && (WAIT_FOR_WORKERS || pool.ready(String(module))) ? pool : null;
}

/**
 * Call `module`'s export `fn` with `args` on a tile worker. `module` is a file URL (`new URL('./x.js', import.meta.url).href`),
 * `args` must survive a structured clone (no functions), and `transfer` lists the ArrayBuffers to hand over.
 */
export const runTileTask = (pool, module, fn, args, transfer) => pool.run({ module: String(module), fn, args }, transfer);

/**
 * Whether a tile task failed for want of memory rather than for its data: the worker died (V8 ends a worker thread
 * that passes its heap limit), or an allocation failed inside it (typed arrays and the LAZ decoder's WASM heap live
 * outside that limit and throw instead). Such a tile is worth building again with nothing else running beside it.
 */
export const isMemoryFailure = (e) => /tile worker died|allocation failed|out of memory|cannot enlarge memory|invalid (typed )?array length/i.test(e?.message || '');

let lane = Promise.resolve();   // the caller's thread, one fallback at a time
/**
 * runTileTask, with a way out when the workers are short of memory: a tile that failed that way (isMemoryFailure) is
 * built by `fallback` on the caller's thread instead, and those run one after the other, never beside each other, so
 * the tile gets the memory a single-thread run would give it. Any other failure is the tile's own and is thrown.
 * @param {() => Promise<any>} fallback the single-thread build of the same tile
 */
export async function runTileTaskOr(pool, module, fn, args, transfer, fallback) {
  try { return await runTileTask(pool, module, fn, args, transfer); }
  catch (e) {
    if (!isMemoryFailure(e)) throw e;
    tileFallbacks.count++;
    if (tileFallbacks.count === 1 || tileFallbacks.count % 100 === 0)
      console.warn(`[tile workers] a tile ran out of memory on a worker (${String(e.message).split('\n')[0].slice(0, 120)}); built on the main thread instead, one at a time (${tileFallbacks.count} so far). Fewer workers would avoid it.`);
    const run = lane.then(fallback);
    lane = run.catch(() => {});
    return run;
  }
}
/**
 * The tile loop of an offline converter: every item built once, on the tile workers when there are some (the
 * `TILED_WORKERS` flag, the CLI's `--workers`, or `workers` here), else on this thread in `concurrency` lanes.
 * A converter supplies the two ways to build one item, which must write the same bytes:
 *   - `task(item)`: the plain description a worker is handed, for `module`'s export `fn` (a file URL and a name);
 *     the worker reads its own input and writes its own output, so nothing heavy crosses threads;
 *   - `here(item)`: the same build on this thread.
 * An item a worker had no memory for (isMemoryFailure) is set aside and built by `here` after the others, one at a
 * time. Any other failure is the item's own and is thrown.
 * @param {any[]} items
 * @param {{module:string|URL, fn:string, task:(item:any)=>object, here:(item:any)=>Promise<any>, workers?:any,
 *          concurrency?:number, onResult?:(item:any, result:any)=>void, onProgress?:(done:number,total:number)=>void}} o
 * @returns {Promise<{workers:number, deferred:number}>} worker threads used (0: this thread), items built late
 */
export async function convertTiles(items, { module, fn, task, here, workers, concurrency, onResult, onProgress }) {
  const pool = tilePool(workers != null ? tileWorkerCount(workers) : undefined);
  const later = [];
  let done = 0;
  const finish = (item, result) => { onResult?.(item, result); done++; onProgress?.(done, items.length); };
  await parallelMap(items, async (item) => {
    if (!pool) return finish(item, await here(item));
    let result;
    try { result = await runTileTask(pool, module, fn, task(item)); }
    catch (e) { if (!isMemoryFailure(e)) throw e; later.push(item); return; }
    finish(item, result);
  }, { concurrency: pool ? pool.size : concurrency });
  if (later.length) {
    console.log(`\n  ${later.length} tiles ran out of memory on a worker: building them on one thread`);
    for (const item of later) finish(item, await here(item));
  }
  return { workers: pool ? pool.size : 0, deferred: later.length };
}

/** How many tiles fell back to the caller's thread since the process started (a health figure, and for tests). */
export const tileFallbacks = { count: 0 };

/** A copy of `bytes` that owns its ArrayBuffer, so it can be transferred without taking a cache's buffer with it. */
export const ownBytes = (bytes) => new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength).slice();
