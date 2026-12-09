#!/usr/bin/env node
// Turn the search5 probe outputs into search4-format records (vendors.json).
// Usage: node build-records.mjs <workDir> <out.json> [knownUrls.txt]
// Inputs in workDir: pix4d-demos.jsonl, pix4d-gh.jsonl (pix4d-demos.mjs), dd-gh.jsonl (dd-probe.mjs),
// itwin-probe.jsonl (itwin-probe.mjs). Country/city: OSM Nominatim reverse geocoding (1 req/s, generic User-Agent).
// No share JWT, API token, S3 credential or SAS signature is written. Pix4D share tokens are written: Pix4D publishes them
// itself (demo list) or the dataset owners did (public GitHub pages); they are view-only links meant to be shared.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const [work, out, knownFile] = process.argv.slice(2);
const rd = (f) => existsSync(`${work}/${f}`) ? readFileSync(`${work}/${f}`, "utf8").trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : [];
const known = knownFile && existsSync(knownFile) ? readFileSync(knownFile, "utf8") : "";
const ecef2ll = ([x, y, z]) => { const a = 6378137, e2 = 6.69437999014e-3, b = a * Math.sqrt(1 - e2), ep2 = (a * a - b * b) / (b * b), p = Math.hypot(x, y), th = Math.atan2(z * a, p * b);
  const lat = Math.atan2(z + ep2 * b * Math.sin(th) ** 3, p - e2 * a * Math.cos(th) ** 3); return { lon: +(Math.atan2(y, x) * 180 / Math.PI).toFixed(5), lat: +(lat * 180 / Math.PI).toFixed(5) }; };
const boxKm2 = (b) => b ? +((2 * Math.hypot(b[3], b[4], b[5]) * 2 * Math.hypot(b[6], b[7], b[8])) / 1e6).toFixed(4) : null;
const extKm2 = (e) => e ? +((e.northEast.longitude - e.southWest.longitude) * 111.32 * Math.cos((e.southWest.latitude + e.northEast.latitude) / 2 * Math.PI / 180) * (e.northEast.latitude - e.southWest.latitude) * 110.57).toFixed(4) : null;
const I3 = { US: "USA", CH: "CHE", MW: "MWI", NP: "NPL", SG: "SGP", IT: "ITA", DE: "DEU", FR: "FRA", ES: "ESP", GB: "GBR", MX: "MEX", JP: "JPN", CA: "CAN", AU: "AUS", NL: "NLD", AT: "AUT", BE: "BEL" };
const geoCache = {};
async function where(lon, lat) {
  const k = `${lon.toFixed(2)},${lat.toFixed(2)}`; if (geoCache[k]) return geoCache[k];
  await new Promise((r) => setTimeout(r, 1100));
  try { const j = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=${lat}&lon=${lon}`, { headers: { "User-Agent": "photomesh-search/1.0", "Accept-Language": "en" } })).json();
    const a = j.address || {}; return (geoCache[k] = { country: I3[(a.country_code || "").toUpperCase()] || (a.country_code || "").toUpperCase(), city: a.city || a.town || a.village || a.municipality || a.county || a.state || "" }); }
  catch { return (geoCache[k] = { country: "", city: "" }); }
}
const recs = [];
// --- Pix4D
const pixNeeds = "proxy: GET cloud.pix4d.com/project/api/v3/projects/<id>/s3_credentials/?shareToken=<token> (anonymous, 12 h STS keys), then SigV4-sign every S3 GET (scripts/pix4d-sign.mjs)";
for (const [file, src] of [["pix4d-demos.jsonl", "Pix4Dcloud public demo list (cloud.pix4d.com/project/api/v3/demo-projects/)"], ["pix4d-gh.jsonl", "GitHub code search for cloud.pix4d.com share links"]]) {
  for (const r of rd(file)) {
    const b = r.b3dm_js; if (!b || b.status !== 200 || b.tile?.status !== 200 || !b.transform) continue;
    const { lon, lat } = ecef2ll(b.transform.slice(12, 15));
    recs.push({ name: `Pix4D ${r.name}`.trim(), format: "3dtiles", url: `https://${r.bucket}.s3.${r.region}.amazonaws.com/${b.key}`, cors: b.cors === "*", needs: pixNeeds, textured: b.tile.jpeg ? true : "unknown",
      licence: file === "pix4d-demos.jsonl" ? "vendor demo, not declared open data" : "not stated (owner's public share link)", vendor: file === "pix4d-demos.jsonl",
      provider: file === "pix4d-demos.jsonl" ? "Pix4D (PIX4Dcloud demo projects)" : "PIX4Dcloud user share", year: r.date ? +r.date.slice(0, 4) : null, lon, lat, approxKm2: boxKm2(b.box), tested: "ok",
      source: src + (r.source ? `: ${r.source.split(" ").slice(0, 2).join(" ")}` : ""),
      notes: `share https://cloud.pix4d.com/project/api/v3/projects/${r.id}/?shareToken=${r.shareToken}; ${b.tile.magic} tiles, root transform ECEF; images ${r.images}` + (r.potree_metadata?.status === 200 ? `; also point cloud (Pix4D glTF/OPF layout, ${Math.round(r.potree_metadata.points / 1e6)} M pts) at point_cloud/metadata.json` : "") + (r.gaussian_splatting_potree?.status === 200 ? "; also Gaussian splats at gaussian_splatting/metadata.json" : "") });
  }
}
// --- DroneDeploy
const hdx = { "6024774f5b0b537fc3409ba6": "post-tropical-storm-chalane-mapping-ngabu-malawi", "6385caebe09cf295823fd244": "earthquake-mapping-from-drones-in-gairagaun-pubichauki-rural-municipality-ward-3-doti-nepal", "6386be28e758cd766b953625": "earthquake-impact-mapping-from-drones-in-sanfebagar-achham-district-nepal-november-2022", "6384b6c6bba4370a95c814c0": "earthquake-impacts-mapping-in-nepal-november-2022", "63cd33b4b41a8d795f906729": "flood-mapping-in-cantua-creek-california-january-2023" };
const ddNeeds = "proxy: GET www.dronedeploy.com/api/v1/plan/<mapId> with header x-dd-public-token: <share-link JWT>; the reply holds a 4-day tiles JWT, sent as header 'accept: */*;access_token=<JWT>'";
for (const r of rd("dd-gh.jsonl")) {
  const t = r.tiles?.[0]; if (!t) continue;
  if (/Color Bands|Monochrome/.test(r.name)) continue; // deliberately degraded copies of the same capture
  const h = hdx[r.plan]; const bb = r.bbox;
  const ext = bb ? { southWest: { latitude: Math.min(...bb.map((p) => p[1])), longitude: Math.min(...bb.map((p) => p[0])) }, northEast: { latitude: Math.max(...bb.map((p) => p[1])), longitude: Math.max(...bb.map((p) => p[0])) } } : null;
  for (const [kind, key] of [["mesh", "mesh_tileset"], ["point cloud", "point_cloud_tileset"]]) {
    const ts = t[key]; if (ts?.status !== 200 || ts.tile?.status !== 200) continue;
    recs.push({ name: `DroneDeploy ${r.project === r.name ? r.name : `${r.project} - ${r.name}`} (${kind})`, format: "3dtiles", url: `${t.base}${key}/tileset.json`, cors: ts.cors === "*", needs: ddNeeds,
      textured: kind === "mesh" ? (ts.tile.mimes?.some((m) => /image\//.test(m)) ? true : "unknown") : (ts.tile.pnts?.includes("RGB") ? "rgb-points" : false),
      licence: h ? "CC BY 4.0 (HDX dataset by GLOBHE)" : "not stated (DroneDeploy staff demo)", vendor: !h, provider: h ? "GLOBHE via DroneDeploy" : "DroneDeploy (staff test project)",
      year: r.captured ? new Date(r.captured).getUTCFullYear() : null, lon: +r.location.lng.toFixed(5), lat: +r.location.lat.toFixed(5), approxKm2: extKm2(ext), tested: "ok",
      source: h ? `HDX dataset ${h} (share link in its resource), also OpenGeoMetadata/org.humdata` : `GitHub ${r.repo} ${r.path}`,
      notes: `DroneDeploy map ${r.plan}; share link token not recorded (JWT), get it from the source page; ${ts.tile.magic} tiles` + (kind === "mesh" ? `, ${ts.tile.mimes?.filter((m) => /draco|webp|jpeg/.test(m)).join(" ")}` : "") + `; images ${r.images ?? "?"}` + (/Original/.test(r.name) ? "; same site also shared as two degraded test copies (Color Bands, Monochrome), skipped" : "") });
  }
}
// --- Bentley iTwin
for (const r of rd("itwin-probe.jsonl")) {
  if (r.rootStatus !== 200 || /GeoJSON|OPC|Uploading/.test(r.type) || /SECURITY-RESEARCH/.test(r.name || "")) continue;
  if (r.via === "demo token" && r.id === "ed65c749-1512-42c3-af93-6aca4b975a8b") { /* same Philadelphia mesh as the share-key copy; keep both but say so */ }
  let lon, lat; const e = r.extent;
  if (e) { lon = +((e.southWest.longitude + e.northEast.longitude) / 2).toFixed(5); lat = +((e.southWest.latitude + e.northEast.latitude) / 2).toFixed(5); }
  else if (r.transform) ({ lon, lat } = ecef2ll(r.transform.slice(12, 15)));
  else if (r.sphere) ({ lon, lat } = ecef2ll(r.sphere.slice(0, 3)));
  else if (r.box) ({ lon, lat } = ecef2ll(r.box.slice(0, 3)));
  const share = r.via.startsWith("share");
  recs.push({ name: `iTwin ${r.name}`, format: r.type === "GS_3DT" ? "3dtiles-splat" : "3dtiles", url: `https://api.bentley.com/reality-management/reality-data/${r.id}?iTwinId=${r.iTwinId}`, cors: r.cors === "*",
    needs: `proxy: GET api.bentley.com/reality-management/reality-data/<id>/readaccess?iTwinId=<iTwin> with ${share ? "Authorization: Basic <share key from the CesiumJS Sandcastle gallery, rotated every Cesium release>" : "Authorization: Bearer <anonymous token from connect-itwinjscodesandbox.bentley.com/api/userToken>"} -> Azure SAS container URL (expires end of next day), then append the SAS query to every tile URL`,
    textured: r.tile?.pnts ? (r.tile.pnts.some((k) => /^RGBA?$/.test(k)) ? "rgb-points" : false) : r.type === "GS_3DT" ? "splats" : r.type === "PNTS" ? "points (glTF tiles, colour not checked)" : (r.tile?.jpeg || r.tile?.mimes?.some((m) => /image\//.test(m)) ? true : "unknown"),
    licence: "vendor demo, not declared open data", vendor: true, provider: `Bentley iTwin platform, iTwin ${r.iTwinId.slice(0, 8)}`, year: r.acquisition?.startDateTime ? +r.acquisition.startDateTime.slice(0, 4) : (/_(20\d\d)\b/.exec(r.name)?.[1] ? +/_(20\d\d)\b/.exec(r.name)[1] : (r.created ? +r.created.slice(0, 4) : null)),
    lon, lat, approxKm2: extKm2(e), tested: "ok", source: share ? r.via.replace("share (", "CesiumJS Sandcastle gallery: ").replace(")", "") : "iTwin.js public demo account (connect-itwinjscodesandbox userToken), iTwin listing",
    notes: `type ${r.type}; root ${r.root}; first tile ${r.tile?.magic}${r.tile?.mimes?.length ? " " + r.tile.mimes.join(" ") : ""}${r.tile?.pnts ? " " + r.tile.pnts.join(",") : ""}; ${r.sizeKB ? Math.round(r.sizeKB / 1024) + " MB" : "size ?"}; blob host ${r.host}; anonymous blob GET ${r.anonRoot}` + (r.description ? `; ${r.description}` : "") + (r.generator ? `; generator ${JSON.stringify(r.generator)}` : "") + (/Philadelphia/.test(r.name) ? "; Philadelphia 2015 exists twice (share-key iTwin 535a24a3 and Metrostation Sample iTwin), same mesh" : "") });
}
// geocode + known filter
const outRecs = [];
for (const r of recs) {
  if (known && (known.includes(r.url) || r.url.split("/").some((p) => p.length > 20 && known.includes(p)))) { console.error("known, skip", r.url); continue; }
  const w = r.lon != null ? await where(r.lon, r.lat) : { country: "", city: "" };
  const { name, ...rest } = r; outRecs.push({ name, country: w.country, city: w.city, ...rest });
}
writeFileSync(out, JSON.stringify(outRecs, null, 1) + "\n");
console.error("records", outRecs.length);
