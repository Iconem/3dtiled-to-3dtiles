// List SkylineGlobe Server CSW records of types 381/382 (o3dml meshes / splats) and 28 (point clouds)
// from recs.json files written by sgs.sh, skipping layer ids already in known-urls.txt or earlier parts.
// Usage: node sgs-newtypes.mjs <knownUrls> <workDir>  -> TSV: base, type, id, file, bbox
import { readFileSync, readdirSync } from "node:fs";
const [known, work] = process.argv.slice(2);
const k = readFileSync(known, "utf8") + readFileSync(known.replace("known-urls.txt", "search2/parts/skylineglobe-layers.tsv"), "utf8");
for (const d of readdirSync(work).filter((d) => d.startsWith("sg_"))) {
  const base = "https://" + d.slice(3).replace(/_/g, (m, i) => ".").replace(/\.SG\./, "/SG/").replace(/\.SG$/, "/SG");
  let recs; try { recs = JSON.parse(readFileSync(`${work}/${d}/recs.json`, "utf8")); } catch { continue; }
  for (const r of recs) {
    if (!["28", "381", "382", "38"].includes(r.type)) continue;
    const id = r.id.split(".").pop();
    if (new RegExp(`/${id}/`).test(k)) continue;
    console.log([d, r.type, r.id, r.file, r.lc, r.uc].join("\t"));
  }
}
