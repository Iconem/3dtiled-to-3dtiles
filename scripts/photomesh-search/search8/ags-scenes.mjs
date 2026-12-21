#!/usr/bin/env node
/**
 * ags-scenes.mjs — the scene services (I3S) a city's own ArcGIS Server lists in its public services directory.
 *
 *   node ags-scenes.mjs --hosts=<file: one services directory a line, "# comment" lines skipped> --out=<found.jsonl>
 *
 * Reads <directory>?f=json and each folder one level down, anonymously; one request at a time per server, 300 ms
 * apart, 20 s a request, 60 folders a server at most. Prints and writes one line per SceneServer: the server, the
 * service, and the layer type of its first layer (IntegratedMesh, PointCloud, 3DObject, …) read from the service.
 * A directory that asks for a token, answers HTML or does not answer is reported as such and left alone.
 */
import fs from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
if (!args.hosts || !args.out) { console.error('usage: ags-scenes.mjs --hosts=<file> --out=<found.jsonl>'); process.exit(2); }
const hosts = fs.readFileSync(args.hosts, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => {
  await sleep(300);
  const r = await fetch(`${u}${u.includes('?') ? '&' : '?'}f=json`, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'photomesh-search/1.0 (public services directory)' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const t = await r.text();
  if (!t.trimStart().startsWith('{')) throw new Error('not JSON');
  const j = JSON.parse(t);
  if (j.error) throw new Error(`${j.error.code} ${j.error.message}`);
  return j;
};
const out = fs.createWriteStream(args.out);
await Promise.all(hosts.map(async (dir) => {
  try {
    const root = await get(dir);
    const scenes = [];
    const take = (j) => { for (const s of j.services ?? []) if (s.type === 'SceneServer') scenes.push(s.name); };
    take(root);
    for (const f of (root.folders ?? []).slice(0, 60)) { try { take(await get(`${dir}/${f}`)); } catch { /* a folder that needs a login */ } }
    console.log(`${dir}: ${(root.services ?? []).length} services, ${(root.folders ?? []).length} folders, ${scenes.length} scene services`);
    for (const name of scenes) {
      const url = `${dir}/${name}/SceneServer`;
      let layerType = '?', title = '';
      try { const s = await get(url); layerType = s.layers?.[0]?.layerType ?? '?'; title = s.layers?.[0]?.name ?? s.serviceName ?? ''; } catch (e) { layerType = `unreadable: ${e.message}`; }
      out.write(JSON.stringify({ dir, url, layerType, title }) + '\n');
      console.log(`   ${layerType.padEnd(16)} ${url}`);
    }
  } catch (e) { console.log(`${dir}: ${String(e?.message ?? e).slice(0, 60)}`); }
}));
out.end();
