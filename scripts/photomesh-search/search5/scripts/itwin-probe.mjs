#!/usr/bin/env node
// Probe Bentley iTwin reality data without a login, two ways:
//  - share: the iTwin share keys CesiumJS publishes in its Sandcastle gallery (Cesium.ITwinPlatform.defaultShareKey,
//    rotated every release by CesiumGS/cesium .github/actions/update-tokens), read live from GitHub; sent as "Basic <key>".
//  - demo: the anonymous token from connect-itwinjscodesandbox.bentley.com/api/userToken (Bentley's public samples).
// For each reality data: GET .../readaccess -> short-lived Azure SAS container URL; fetch the root document and one tile
// with an Origin header (CORS). Neither keys, tokens nor SAS URLs are written out.
// Usage: node itwin-probe.mjs <out.jsonl> [demo.jsonl from itwin-demo.mjs]
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [out, demoFile] = process.argv.slice(2);
const ghFile = (p) => Buffer.from(JSON.parse(execFileSync("gh", ["api", `repos/CesiumGS/cesium/contents/${p}`], { encoding: "utf8" })).content, "base64").toString();
const auths = [];
for (const g of ["itwin-gaussian-splats", "drape-imagery-on-3d-tiles", "itwin-feature-service", "imodel-mesh-export-service"]) {
  const s = ghFile(`packages/sandcastle/gallery/${g}/main.js`);
  const key = (s.match(/defaultShareKey\s*=\s*\n?\s*"([^"]+)"/) || [])[1];
  for (const m of s.matchAll(/iTwinId:\s*"([0-9a-f-]{36})",\s*realityDataId:\s*"([0-9a-f-]{36})"/g)) auths.push({ via: `share (Sandcastle ${g})`, auth: `Basic ${key}`, iTwinId: m[1], id: m[2] });
  const it = (s.match(/iTwinId\s*=\s*"([0-9a-f-]{36})"/) || [])[1]; if (it && key) auths.push({ via: `share (Sandcastle ${g})`, auth: `Basic ${key}`, iTwinId: it, listAll: true });
}
const tok = await (await fetch("https://connect-itwinjscodesandbox.bentley.com/api/userToken")).json();
if (demoFile) for (const l of readFileSync(demoFile, "utf8").trim().split(/\r?\n/)) { const d = JSON.parse(l); auths.push({ via: "demo token", auth: `Bearer ${tok._jwt}`, iTwinId: d.iTwinId, id: d.id }); }
const H = (a) => ({ Authorization: a, Accept: "application/vnd.bentley.itwin-platform.v1+json", Prefer: "return=representation" });
const api = async (p, a) => { const r = await fetch(`https://api.bentley.com${p}`, { headers: H(a), signal: AbortSignal.timeout(30000) }); return { status: r.status, j: r.ok ? await r.json() : null }; };
// expand listAll
for (const a of auths.filter((x) => x.listAll)) { const r = await api(`/reality-management/reality-data/?iTwinId=${a.iTwinId}&$top=500`, a.auth); console.error("list via", a.via, r.status, r.j?.realityData?.length); for (const d of r.j?.realityData || []) auths.push({ ...a, listAll: false, id: d.id }); }
const rows = [], done = new Set();
for (const a of auths.filter((x) => x.id)) {
  const k = a.iTwinId + a.id; if (done.has(k)) continue; done.add(k);
  const rec = { via: a.via, iTwinId: a.iTwinId, id: a.id };
  try {
    const d = await api(`/reality-management/reality-data/${a.id}?iTwinId=${a.iTwinId}`, a.auth); rec.detailStatus = d.status;
    const rd = d.j?.realityData || {}; Object.assign(rec, { name: rd.displayName, type: rd.type, sizeKB: rd.size, extent: rd.extent, root: rd.rootDocument, created: rd.createdDateTime, acquisition: rd.acquisition, description: rd.description, dataCenter: rd.dataCenterLocation });
    const ra = await api(`/reality-management/reality-data/${a.id}/readaccess?iTwinId=${a.iTwinId}`, a.auth); rec.readStatus = ra.status;
    const sas = ra.j?._links?.containerUrl?.href;
    if (sas && rd.rootDocument && /json$/i.test(rd.rootDocument)) {
      const u = new URL(sas); const base = u.origin + u.pathname.replace(/\/?$/, "/"); const q = u.search;
      rec.host = u.host; rec.sasExpiry = u.searchParams.get("se");
      const rr = await fetch(base + rd.rootDocument.split("/").map(encodeURIComponent).join("/") + q, { headers: { Origin: "https://example.org" } });
      rec.rootStatus = rr.status; rec.cors = rr.headers.get("access-control-allow-origin");
      rec.anonRoot = (await fetch(base + encodeURIComponent(rd.rootDocument))).status;
      if (rr.ok) {
        const ts = await rr.json(); rec.generator = ts.asset?.generator || ts.asset?.extras; rec.version = ts.asset?.version; rec.transform = ts.root?.transform; rec.box = ts.root?.boundingVolume?.box; rec.sphere = ts.root?.boundingVolume?.sphere; rec.region = ts.root?.boundingVolume?.region; rec.geometricError = ts.geometricError; rec.ext = ts.extensionsUsed;
        // first content tile, descending through external tilesets (up to 4 levels)
        let doc = ts, dir = rd.rootDocument.replace(/[^/]*$/, "");
        for (let depth = 0; depth < 5 && doc; depth++) {
          let n = doc.root; while (n && !n.content && n.children?.length) n = n.children[0];
          const cu = n?.content?.uri || n?.content?.url; if (!cu) break;
          const path = dir + cu; const tr = await fetch(base + path.split("/").map(encodeURIComponent).join("/") + q, { headers: { Origin: "https://example.org" } }); const b = Buffer.from(await tr.arrayBuffer());
          rec.tile = { uri: path, status: tr.status, bytes: b.length, magic: b.subarray(0, 4).toString(), pnts: b.subarray(0, 4).toString() === "pnts" ? Object.keys(JSON.parse(b.subarray(28, 28 + b.readUInt32LE(12)).toString())) : undefined, jpeg: b.includes(Buffer.from([0xff, 0xd8, 0xff])), mimes: [...new Set(b.toString("latin1").match(/image\/[a-z0-9]+|KHR_[a-z_]+|EXT_[a-z_]+/g) || [])], cors: tr.headers.get("access-control-allow-origin") };
          doc = null; if (tr.ok && b[0] === 0x7b) { try { doc = JSON.parse(b.toString()); dir = path.replace(/[^/]*$/, ""); } catch {} }
        }
      }
    }
  } catch (e) { rec.error = String(e.message).slice(0, 160); }
  console.error(rec.via.slice(0, 30), rec.id.slice(0, 8), rec.type, (rec.name || "").slice(0, 40), rec.detailStatus, rec.readStatus, rec.rootStatus, rec.cors, rec.tile ? rec.tile.magic + " " + rec.tile.status : "", rec.error || "");
  rows.push(JSON.stringify(rec));
}
writeFileSync(out, rows.join("\n") + "\n");
