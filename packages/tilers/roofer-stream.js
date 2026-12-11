#!/usr/bin/env node
/**
 * roofer-stream.js — runs Roofer with its output streamed to stdout (`-`, Roofer 1.1), and:
 *   - writes each building, as it comes, into the CityJSONSeq file of its square of the grid (`<cx>_<cy>.city.jsonl`,
 *     squares of `--tile-size` metres from the CRS origin, so neighbouring runs line up), the header line first: what
 *     cityjson-to-3dtiles.js reads, one 3D Tiles tile per file;
 *   - counts them against the number of footprints Roofer announces, and prints the count as a progress line,
 *     `TILER_PROGRESS {"done":…,"total":…,"unit":"buildings","rate":…}`, ended by `\r` so that a terminal and the desktop
 *     app's output tail keep only the latest; Roofer's own log (stderr) is passed on line by line;
 *   - at the end, says how many buildings got no model: Roofer leaves a footprint empty when it holds too few points of
 *     the building class, which is what an unclassified point cloud gives.
 *
 *   node packages/tilers/roofer-stream.js --out <dir> [--tile-size 1000] -- <roofer> [roofer options] <pointcloud> <footprints> -
 *
 * The exit code is Roofer's.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/** The grid square of a CityJSONFeature: the middle of its vertices' extent, in the CRS, with the header's transform. */
export function cellOf(feature, transform, size) {
  const [sx, sy] = transform?.scale ?? [1, 1], [tx, ty] = transform?.translate ?? [0, 0];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const v of feature.vertices ?? []) {
    if (v[0] < minX) minX = v[0]; if (v[0] > maxX) maxX = v[0];
    if (v[1] < minY) minY = v[1]; if (v[1] > maxY) maxY = v[1];
  }
  if (minX === Infinity) return null;                      // no geometry: a footprint Roofer could not model
  return [Math.floor((((minX + maxX) / 2) * sx + tx) / size), Math.floor((((minY + maxY) / 2) * sy + ty) / size)];
}

/** Whether Roofer made a model: a geometry above LoD 0. A footprint it skipped keeps only its LoD 0 outline. */
export const hasModel = (feature) => Object.values(feature.CityObjects ?? {}).some((o) => (o.geometry ?? []).some((g) => String(g.lod) !== '0' && g.boundaries?.length));

/**
 * Sort a CityJSONSeq stream into grid files. `lines` yields the stream's lines; returns the counts.
 * @param {AsyncIterable<string>} lines
 * @param {{out:string, size:number, onFeature?:(n:number)=>void}} o
 */
export async function splitSeq(lines, { out, size, onFeature = () => {} }) {
  fs.mkdirSync(out, { recursive: true });
  let header = null, transform = null, features = 0, empty = 0;
  const pending = new Map(), started = new Set();
  let held = 0;
  const flush = (key) => {
    const list = pending.get(key);
    if (!list?.length) return;
    const file = path.join(out, `${key}.city.jsonl`);
    const text = (started.has(key) ? '' : header + '\n') + list.join('\n') + '\n';
    if (started.has(key)) fs.appendFileSync(file, text); else { fs.writeFileSync(file, text); started.add(key); }
    held -= list.reduce((n, l) => n + l.length, 0);
    pending.set(key, []);
  };
  for await (const line of lines) {
    if (!line.trim()) continue;
    if (!header) {
      const j = JSON.parse(line);
      if (j.type !== 'CityJSON') throw new Error('the stream does not start with a CityJSON header line');
      header = line; transform = j.transform;
      continue;
    }
    const f = JSON.parse(line);
    features++;
    const cell = hasModel(f) ? cellOf(f, transform, size) : null;
    if (!cell) { empty++; onFeature(features); continue; }   // only its footprint (LoD 0): nothing to draw
    const key = `${cell[0]}_${cell[1]}`;
    if (!pending.has(key)) pending.set(key, []);
    pending.get(key).push(line);
    held += line.length;
    if (held > 64e6) for (const k of pending.keys()) flush(k);   // a city: memory stays bounded
    onFeature(features);
  }
  for (const k of pending.keys()) flush(k);
  return { features, empty, files: started.size, header: !!header };
}

const progressLine = (p) => `TILER_PROGRESS ${JSON.stringify(p)}`;

// ── command line ──────────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2), sep = argv.indexOf('--');
  const own = sep < 0 ? argv : argv.slice(0, sep), cmd = sep < 0 ? [] : argv.slice(sep + 1);
  const opt = (k, d) => { const i = own.indexOf(k); return i >= 0 ? own[i + 1] : d; };
  const out = opt('--out'), size = Number(opt('--tile-size', 1000));
  if (!out || !cmd.length || !(size > 0)) { console.error('usage: roofer-stream.js --out <dir> [--tile-size 1000] -- <roofer> … -'); process.exit(1); }

  const child = spawn(cmd[0], cmd.slice(1), { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const stop = () => { try { child.kill(); } catch { /* gone */ } };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  let total = null, done = 0, said = 0, live = false;
  const t0 = Date.now();
  const progress = (end = false) => {
    const secs = (Date.now() - t0) / 1000;
    process.stdout.write(progressLine({ done, total, unit: 'buildings', rate: secs > 0 ? Math.round((done / secs) * 10) / 10 : 0 }) + (end ? '\n' : '\r'));
    live = !end;
  };
  // Roofer's log: passed on, the line that announces the footprints read for the total
  readline.createInterface({ input: child.stderr, crlfDelay: Infinity }).on('line', (l) => {
    const m = /Number of source footprints: (\d+)/.exec(l);
    if (m) total = Number(m[1]);
    process.stdout.write((live ? '\n' : '') + l + '\n');
    live = false;
  });
  const exited = new Promise((resolve) => { child.once('close', resolve); child.once('error', (e) => { console.error(`could not start ${cmd[0]}: ${e.message}`); resolve(1); }); });
  let counts = null, failed = null;
  try {
    counts = await splitSeq(readline.createInterface({ input: child.stdout, crlfDelay: Infinity }), {
      out, size,
      onFeature: (n) => { done = n; if (Date.now() - said > 500) { said = Date.now(); progress(); } },
    });
  } catch (e) { failed = e; stop(); }
  const code = await exited;
  progress(true);
  if (failed) { console.error(`error: ${failed.message}`); process.exit(1); }
  if (counts.features) {
    const made = counts.features - counts.empty;
    console.log(`${counts.features} buildings, ${made} with a model, in ${counts.files} file${counts.files === 1 ? '' : 's'} of ${size} m`);
    if (counts.empty) console.log(`${counts.empty} footprint${counts.empty === 1 ? '' : 's'} got no model: too few building points there, or the reconstruction failed${made ? '' : '. Is the point cloud classified (ground 2, building 6)? Try "Classify first"'}.`);
  }
  process.exit(code ?? 1);
}
