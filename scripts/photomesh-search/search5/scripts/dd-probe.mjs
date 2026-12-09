#!/usr/bin/env node
// Probe DroneDeploy public share links (PublicShareV2 JWT in ?jwt_token=, published by the map owner) without a browser.
// The share viewer calls GET https://www.dronedeploy.com/api/v1/plan/<mapId> with header x-dd-public-token: <share JWT>;
// the plan JSON carries a 4-day JWT (aud dronedeploy_3d_tiles_prod) for https://3d-tiles-prod.dronedeploy.com/<id>/,
// sent back as header "accept: */*;access_token=<JWT>" (Cesium ion style). So a server-side proxy can stream them.
// Usage: node dd-probe.mjs <links.tsv: shareUrl<TAB>repo<TAB>path> <out.jsonl>
// Output never contains the share JWT or the tiles JWT, only the share URL without its token and the source repo/path.
import { readFileSync, writeFileSync } from "node:fs";
const [inFile, out] = process.argv.slice(2);
const dec = (t) => { try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url")); } catch { return {}; } };
const rows = [], seen = new Set();
for (const l of readFileSync(inFile, "utf8").trim().split(/\r?\n/)) {
  const [u, repo, path] = l.split("\t");
  const share = (u.match(/jwt_token=([\w.-]+)/) || [])[1]; const plan = (u.match(/maps\/([0-9a-f]{24})/) || [])[1];
  const rec = { shareUrl: u.split("?")[0], repo, path, plan, share: dec(share || "") };
  if (!plan || seen.has(plan)) continue; seen.add(plan);
  const H = { "x-dd-public-token": share, Accept: "application/json", Origin: "https://www.dronedeploy.com" };
  try {
    const r = await fetch(`https://www.dronedeploy.com/api/v1/plan/${plan}`, { headers: H, signal: AbortSignal.timeout(30000) });
    rec.planStatus = r.status;
    if (r.ok) {
      const txt = await r.text(); const j = JSON.parse(txt);
      Object.assign(rec, { name: j.name, project: j.project_name, captured: j.date_images_captured?.$date, location: j.location, bbox: j.simplified_geometry_polygon?.coordinates?.[0], images: j.image_count, layers: (j.layer || []).map?.((x) => x.name || x) });
      const jwts = [...new Set(txt.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) || [])].map((t) => ({ t, p: dec(t) })).filter((x) => /3d_tiles/.test(x.p.aud || ""));
      rec.tiles = [];
      for (const { t, p } of jwts) {
        const base = p.template; const ti = { base, exp: p.exp };
        for (const name of ["mesh_tileset", "pointcloud_tileset", "point_cloud_tileset", "pc_tileset"]) {
          const tr = await fetch(`${base}${name}/tileset.json`, { headers: { accept: `*/*;access_token=${t}`, Origin: "https://example.org" }, signal: AbortSignal.timeout(30000) });
          if (!tr.ok) { ti[name] = tr.status; continue; }
          const ts = await tr.json(); let n = ts.root; while (n && !n.content && n.children?.length) n = n.children[0];
          const cu = n?.content?.uri || n?.content?.url; let tile;
          if (cu) { const tt = await fetch(new URL(cu, `${base}${name}/`), { headers: { accept: `*/*;access_token=${t}` } }); const b = Buffer.from(await tt.arrayBuffer()); tile = { uri: cu, status: tt.status, bytes: b.length, magic: b.subarray(0, 4).toString(), pnts: b.subarray(0, 4).toString() === "pnts" ? Object.keys(JSON.parse(b.subarray(28, 28 + b.readUInt32LE(12)).toString())) : undefined, jpeg: b.includes(Buffer.from([0xff, 0xd8, 0xff])), mimes: [...new Set(b.toString("latin1").match(/image\/[a-z0-9]+|KHR_[a-z_]+|EXT_[a-z_]+|"textures"/g) || [])] }; }
          ti[name] = { status: 200, cors: tr.headers.get("access-control-allow-origin"), transform: ts.root?.transform, region: ts.root?.boundingVolume?.region, box: ts.root?.boundingVolume?.box, geometricError: ts.geometricError, tile };
        }
        // unauthenticated check
        ti.anon = (await fetch(`${base}mesh_tileset/tileset.json`)).status;
        rec.tiles.push(ti);
      }
    }
  } catch (e) { rec.error = String(e.message).slice(0, 160); }
  console.error(plan, rec.planStatus, rec.name || "", rec.project || "", (rec.tiles || []).map((t) => Object.entries(t).filter(([k, v]) => v?.status === 200).map(([k]) => k).join("+")).join(" "), rec.error || "");
  rows.push(JSON.stringify(rec));
}
writeFileSync(out, rows.join("\n") + "\n");
