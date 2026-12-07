#!/usr/bin/env node
// List Pix4Dcloud's public demo projects (anonymous API), read each one's outputs with its public share token,
// sign one GET per 3D output (tiled mesh root + first tile, point cloud metadata, splat metadata, scene reference frame)
// and report status, CORS, CRS and size. Usage: node pix4d-demos.mjs <out.jsonl> [list.tsv]
// With list.tsv (projectId<TAB>shareToken<TAB>source...), probes those public share links instead of the demo list.
// No login. The share tokens come from Pix4D's own public demo list; S3 credentials are fetched per project and never written.
import { writeFileSync } from "node:fs";
import { pix4dCreds, signedUrl } from "./pix4d-sign.mjs";
import { readFileSync } from "node:fs";
const out = process.argv[2] || "pix4d-demos.jsonl", list = process.argv[3];
const J = async (u, n = 3) => { let r; try { r = await fetch(u, { signal: AbortSignal.timeout(30000) }); } catch (e) { if (n > 1) return J(u, n - 1); throw e; } if (!r.ok) throw new Error(r.status + " " + u.split("?")[0]); return r.json(); };
let next = "https://cloud.pix4d.com/project/api/v3/demo-projects/", demos = [];
if (list) {
  for (const l of readFileSync(list, "utf8").trim().split(/\r?\n/)) {
    const [id, tok, ...src] = l.split(/\t/);
    try { const p = await J(`https://cloud.pix4d.com/project/api/v3/projects/${id}/?shareToken=${tok}`); demos.push({ ...p, public_url: `x?shareToken=${tok}`, source: src.join(" ") }); }
    catch (e) { demos.push({ id, display_name: "", public_url: `x?shareToken=${tok}`, source: src.join(" "), err: String(e.message).slice(0, 80) }); }
  }
} else while (next) { const j = await J(next); demos.push(...j.results); next = j.next; }
console.error("demos", demos.length);
const lines = [];
for (const d of demos) {
  const tok = (d.public_url || "").split("shareToken=")[1];
  const rec = { id: d.id, name: d.display_name, type: d.project_type, images: d.image_count, date: d.acquisition_date, geo: d.is_geolocalized, shareToken: tok, source: d.source, outputs: [] };
  if (d.err) { rec.error = d.err; lines.push(JSON.stringify(rec)); console.error(d.id, d.err); continue; }
  try {
    const o = await J(`https://cloud.pix4d.com/project/api/v3/projects/${d.id}/outputs/?shareToken=${tok}`);
    const done = o.outputs.filter((x) => x.availability === "done" && x.s3_key);
    rec.outputs = [...new Set(done.map((x) => x.output_type))]; rec.bucket = done[0]?.s3_bucket; rec.region = done[0]?.s3_region;
    const want = Object.fromEntries(done.filter((x) => /^(b3dm_js|potree_metadata|gaussian_splatting_potree|opf_scene_ref_frame)$/.test(x.output_type)).map((x) => [x.output_type, x.s3_key]));
    if (Object.keys(want).length) {
      const c = await pix4dCreds(d.id, tok);
      const get = async (key) => { const r = await fetch(signedUrl({ ...c, bucket: done[0].s3_bucket || c.bucket, region: done[0].s3_region || c.region }, key), { headers: { Origin: "https://example.org" }, signal: AbortSignal.timeout(30000) }); return { status: r.status, cors: r.headers.get("access-control-allow-origin"), len: +r.headers.get("content-length"), body: r.ok ? Buffer.from(await r.arrayBuffer()) : null }; };
      for (const [t, key] of Object.entries(want)) {
        const g = await get(key); const p = { status: g.status, cors: g.cors, key };
        if (g.body && /json$/.test(key)) {
          const j = JSON.parse(g.body.toString());
          if (t === "b3dm_js") {
            p.box = j.root?.boundingVolume?.box; p.transform = j.root?.transform; p.geometricError = j.geometricError;
            let n = j.root; while (n && !n.content && n.children?.length) n = n.children[0];
            const uri = n?.content?.uri || n?.content?.url;
            if (uri) { const tk = key.replace(/[^/]+$/, "") + uri; const tg = await get(tk); p.tile = { uri, status: tg.status, bytes: tg.body?.length, magic: tg.body?.subarray(0, 4).toString(), jpeg: tg.body ? tg.body.includes(Buffer.from([0xff, 0xd8, 0xff])) : false }; }
          } else if (t === "opf_scene_ref_frame") { p.shift = j.base_to_canonical?.shift; p.epsg = (j.crs?.definition?.match(/ID\["EPSG",(\d+)\]\]$/) || [])[1]; p.crsName = (j.crs?.definition?.match(/^\w+\["([^"]+)"/) || [])[1]; }
          else { p.points = j.attributes?.[0]?.bufferView ? j.attributes[0].bufferView.byteLength / (j.attributes[0].size * j.attributes[0].elementSize) : undefined; p.attrs = j.attributes?.map((a) => a.name); p.min = j.attributes?.find((a) => a.min)?.min; p.max = j.attributes?.find((a) => a.max)?.max; }
        }
        rec[t] = p;
      }
    }
  } catch (e) { rec.error = String(e.message).slice(0, 200); }
  console.error(rec.id, rec.name.slice(0, 50), Object.keys(rec).filter((k) => /b3dm|potree|gauss/.test(k)).join(","), rec.error || "");
  lines.push(JSON.stringify(rec));
}
writeFileSync(out, lines.join("\n") + "\n");
