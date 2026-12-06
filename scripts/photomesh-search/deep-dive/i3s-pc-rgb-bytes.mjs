#!/usr/bin/env node
// Heuristic colour check for I3S PointCloud layers: fetch the RGB attribute blob of a few mid-tree
// nodes and report bytes per point and (for raw uint8) the number of distinct colours.
// lepcc-rgb blobs of a constant colour are a few dozen bytes; real colour is >0.3 B/pt.
// Usage: node i3s-pc-rgb-bytes.mjs <layerUrl>...   (…/SceneServer/layers/0)
import { gunzipSync } from "node:zlib";
const get = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(30000) }); return Buffer.from(await r.arrayBuffer()); };
const js = async (u) => { let b = await get(u); if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipSync(b); return JSON.parse(b.toString()); };
for (const L of process.argv.slice(2)) {
  try {
    const l = await js(L + "?f=json");
    const a = (l.attributeStorageInfo || []).find((x) => /rgb/i.test(x.name));
    if (!a) { console.log(["noRGB", L].join("\t")); continue; }
    const np = await js(`${L}/nodepages/0?f=json`);
    const nodes = np.nodes.filter((n) => (n.vertexCount || n.pointCount || 0) > 1000);
    const pick = [nodes[Math.floor(nodes.length / 3)], nodes[Math.floor(nodes.length / 2)], nodes[nodes.length - 1]].filter(Boolean);
    const res = [];
    for (const n of pick) {
      const rid = n.resourceId ?? n.mesh?.attribute?.resource ?? n.index; n.vertexCount = n.vertexCount || n.pointCount;
      let b = await get(`${L}/nodes/${rid}/attributes/${a.key}`);
      if (b[0] === 0x1f && b[1] === 0x8b) b = gunzipSync(b);
      const enc = a.attributeValues?.encoding || a.ordering?.join("") || "";
      let distinct = "";
      if (!/lepcc/i.test(JSON.stringify(a))) { const s = new Set(); for (let i = 0; i + 2 < b.length && i < 30000; i += 3) s.add((b[i] << 16) | (b[i + 1] << 8) | b[i + 2]); distinct = s.size; }
      res.push(`${(b.length / n.vertexCount).toFixed(2)}B/pt${distinct !== "" ? " d" + distinct : ""}`);
    }
    console.log([/lepcc/i.test(JSON.stringify(a)) ? "lepcc" : "raw", res.join(","), L].join("\t"));
  } catch (e) { console.log(["err " + e.message.slice(0, 40), L].join("\t")); }
}
