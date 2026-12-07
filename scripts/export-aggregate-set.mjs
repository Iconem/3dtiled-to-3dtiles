/**
 * export-aggregate-set.mjs — write a committed /aggregate set (world, open, world-small …) as ONE resolved manifest:
 * every entry of the set and of the sets it includes, its size rule applied, baked bounds kept, each entry carrying its
 * provider, attribution and source set. The file has the shape the tile server reads from a sets folder
 * (AGGREGATE_SETS_DIR or a shared folder), so a machine or a Blender add-on can use the set without this repository.
 *
 *   node scripts/export-aggregate-set.mjs world <out.json> [--label="…"]
 *
 * Note: a file named like a committed set (world.json) in a served sets folder takes that set's place on that server
 * (local names win), and stays as it was written: re-export after the committed set changes.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveCommittedSet } from '../packages/tile-server/aggregate-live.js';

const [name, out] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const label = process.argv.find((a) => a.startsWith('--label='))?.slice(8);
if (!name || !out) { console.error('usage: node scripts/export-aggregate-set.mjs <set> <out.json> [--label="…"]'); process.exit(2); }

const m = await resolveCommittedSet(name);
const manifest = { label: label ?? m.label, source: `3dtiled /aggregate set "${name}", resolved by scripts/export-aggregate-set.mjs`,
  exportedAt: new Date().toISOString(), ...(m.size ? { size: m.size } : {}), ...(m.include ? { include: m.include } : {}), entries: m.entries };
await fs.mkdir(path.dirname(path.resolve(out)), { recursive: true });
await fs.writeFile(out, JSON.stringify(manifest, null, 1) + '\n');
const bySet = {};
for (const e of m.entries) bySet[e.set] = (bySet[e.set] ?? 0) + 1;
console.log(`${name}: ${m.entries.length} entries (${m.entries.filter((e) => e.bounds).length} with baked bounds) → ${path.basename(out)}`);
console.log('  ' + Object.entries(bySet).map(([k, n]) => `${k} ${n}`).join(', '));
