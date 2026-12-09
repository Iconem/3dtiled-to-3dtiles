/**
 * iconem-public-set.mjs — the `iconem-public` manifest: the datasets of the Iconem share-link manifest (iconem-full.json, written
 * by scripts/iconem-share-links.mjs) whose project is PUBLIC on app.iconem.com.
 *
 *   node scripts/iconem-public-set.mjs <iconem-full.json> <iconem-public.json>
 *
 * "Public" is what the platform lists to a visitor who is NOT logged in: GET /project?showOwned=false&showLinked=false
 * &showPublic=true with no cookie (24 projects on 2026-12-08). Not the `is_public` field of a logged-in listing: that one
 * is true for 89 owned projects on the same day, private ones included, so it does not say what visitors see.
 * No login needed. Both files hold share links (bearer credentials): keep them out of every repository, and this
 * script prints names and counts only.
 */
import fs from 'node:fs/promises';

const API = (process.env.ICONEM_API || 'https://api.iconem.com/api').replace(/\/$/, '');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node scripts/iconem-public-set.mjs <iconem-full.json> <iconem-public.json>'); process.exit(2); }

const projects = [];
for (let offset = 0; ; offset += 100) {
  const res = await fetch(`${API}/project?showOwned=false&showLinked=false&showPublic=true&limit=100&offset=${offset}`);
  if (!res.ok) throw new Error(`public project listing → ${res.status}`);
  const rows = (await res.json())?.projects ?? [];
  projects.push(...rows.filter((p) => p.is_public !== false && !p.deleted_at));
  if (rows.length < 100) break;
}
if (!projects.length) throw new Error('the public listing is empty: nothing written');

const manifest = JSON.parse(await fs.readFile(src, 'utf8'));
const ids = new Set(projects.map((p) => p.id));
// An entry placed only approximately from the API (`placement`: a local-frame dataset put on its scene's pin or the
// asset's rectangle, iconem-share-links.mjs) stays out of the public set.
const entries = manifest.entries.filter((e) => ids.has(e.projectId) && !e.deletedAt && !e.placement);
const counts = new Map(projects.map((p) => [p.id, 0]));
for (const e of entries) counts.set(e.projectId, counts.get(e.projectId) + 1);
await fs.writeFile(out, JSON.stringify({
  label: `Iconem — public projects (${entries.length} datasets in the ${projects.length} projects public on app.iconem.com, © Iconem)`,
  provider: manifest.provider ?? 'Iconem', attribution: manifest.attribution ?? '© Iconem',
  source: 'scripts/iconem-public-set.mjs: iconem-full.json entries whose project is in the logged-out public listing of app.iconem.com',
  publicProjects: projects.map((p) => ({ id: p.id, name: p.name })),
  generatedAt: new Date().toISOString(), ...(manifest.boundsBakedAt ? { boundsBakedAt: manifest.boundsBakedAt } : {}),
  entries,
}, null, 1) + '\n');
console.log(`${entries.length} datasets in ${projects.length} public projects`);
for (const p of projects) console.log(`  ${p.name}: ${counts.get(p.id)}`);
