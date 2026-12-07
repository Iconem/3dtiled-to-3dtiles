#!/usr/bin/env node
// Turn probe results (probe-3dtiles.mjs JSONL) into brief-format records for vendors.json.
// For ArcGIS hosted layers it reads the service JSON (serviceItemId) and the public item (title, owner,
// created, licenseInfo, snippet); for I3S point clouds it checks for an RGB attribute; for Construkted it
// reads the asset title/date from the saved WordPress pages. Country/city = nearest GeoNames city >= 15k.
// Usage: node build-records.mjs <out.json> <citiesFile> <knownFile> <construktedPagesDir> <kwTsv,...> <probe.jsonl> [...]
// Keeps: tested ok, located, textured mesh/splat or RGB point cloud. Flags twins of known services by name.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const [out, citiesFile, knownFile, ckDir, kwFiles, ...probeFiles] = process.argv.slice(2);
const I3 = Object.fromEntries("AD AND AE ARE AF AFG AL ALB AM ARM AO AGO AR ARG AT AUT AU AUS AZ AZE BA BIH BD BGD BE BEL BF BFA BG BGR BH BHR BJ BEN BO BOL BR BRA BT BTN BW BWA BY BLR CA CAN CD COD CH CHE CI CIV CL CHL CM CMR CN CHN CO COL CR CRI CU CUB CY CYP CZ CZE DE DEU DK DNK DO DOM DZ DZA EC ECU EE EST EG EGY ES ESP ET ETH FI FIN FR FRA GB GBR GE GEO GH GHA GL GRL GR GRC GT GTM HK HKG HN HND HR HRV HU HUN ID IDN IE IRL IL ISR IN IND IQ IRQ IR IRN IS ISL IT ITA JM JAM JO JOR JP JPN KE KEN KH KHM KR KOR KW KWT KZ KAZ LB LBN LK LKA LT LTU LU LUX LV LVA LY LBY MA MAR MD MDA ME MNE MK MKD MN MNG MT MLT MU MUS MX MEX MY MYS MZ MOZ NA NAM NG NGA NI NIC NL NLD NO NOR NP NPL NZ NZL OM OMN PA PAN PE PER PH PHL PK PAK PL POL PR PRI PS PSE PT PRT PY PRY QA QAT RO ROU RS SRB RU RUS RW RWA SA SAU SE SWE SG SGP SI SVN SK SVK SN SEN SV SLV TH THA TN TUN TR TUR TW TWN TZ TZA UA UKR UG UGA US USA UY URY UZ UZB VE VEN VN VNM ZA ZAF ZM ZMB ZW ZWE FO FRO RE REU GP GLP MQ MTQ NC NCL PF PYF".split(" ").reduce((a, v, i, arr) => (i % 2 ? a : [...a, [v, arr[i + 1]]]), []));
const cities = readFileSync(citiesFile, "utf8").split("\n").map((l) => l.split("\t")).filter((f) => f.length > 8).map((f) => ({ name: f[1], lat: +f[4], lon: +f[5], cc: f[8] }));
const nearest = (lon, lat) => { let b, bd = Infinity; for (const c of cities) { const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; b = c; } } return { ...b, km: Math.sqrt(bd) * 111 }; };
const known = readFileSync(knownFile, "utf8").split("\n");
const norm = (s) => decodeURIComponent(s).toLowerCase().replace(/__+/g, "_").replace(/_?(i3s|3d_tiles|3dtiles|wgs84|wgs_84|im|integrated_mesh|mesh|wsl\d|v\d+|i3s\d+)(?=_|$)/g, "").replace(/[^a-z0-9]/g, "");
const knownByOrg = new Map();
for (const u of known) { const m = u.match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/([^/]+)\//); if (m) { const k = m[1] + "|" + norm(m[2]); knownByOrg.set(k, u); } }
const kw = new Map();
for (const f of kwFiles.split(",")) for (const l of readFileSync(f, "utf8").split("\n").filter(Boolean)) { const r = l.split("\t"); if (!kw.has(r[0])) kw.set(r[0], { kwd: r[1], title: r[2], owner: r[3], id: r[4] }); }
const ck = new Map();
for (const f of readdirSync(ckDir)) try { for (const a of JSON.parse(readFileSync(`${ckDir}/${f}`, "utf8"))) ck.set(a.slug, a); } catch {}
const get = async (u) => { try { const r = await fetch(u, { signal: AbortSignal.timeout(25000) }); return r.ok ? await r.json() : null; } catch { return null; } };
const strip = (s) => (s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#8211;|&amp;/g, " ").replace(/\s+/g, " ").trim();
const recs = [];
const probes = probeFiles.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
const q = [...probes];
async function work() {
  while (q.length) {
    const p = q.shift();
    if (p.tested !== "ok" || p.lon == null || Math.abs(p.lon) > 180) continue;
    const isI3S = /SceneServer/.test(p.url), isCk = /construkted-assets/.test(p.url);
    let textured = p.textured, name = "", provider = "", year = "", licence = "vendor demo, not declared open data", source = "", notes = p.notes || "", fmt = isI3S ? "i3s" : "3dtiles";
    if (isI3S || /3DTilesServer/.test(p.url)) {
      const svc = p.url.replace(/\/(layers\/\d+|tileset\.json)$/, "");
      const meta = kw.get(svc) || {};
      const sj = await get(svc + "?f=json");
      const itemId = meta.id || sj?.serviceItemId;
      const it = itemId ? await get(`https://www.arcgis.com/sharing/rest/content/items/${itemId}?f=json`) : null;
      if (isI3S && /PointCloud/.test(notes)) {
        const lj = await get(p.url + "?f=json");
        const rgb = (lj?.attributeStorageInfo || []).some((a) => /rgb/i.test(a.name));
        textured = rgb ? "rgb-points" : false;
      }
      name = strip(it?.title || meta.title || decodeURIComponent(svc.split("/").slice(-2, -1)[0]));
      const owner = it?.owner || meta.owner || "";
      provider = `ArcGIS Online user ${owner}` + (meta.kwd ? ` (keyword: ${meta.kwd})` : "");
      year = it?.created ? new Date(it.created).getUTCFullYear() : "";
      const lic = strip(it?.licenseInfo);
      if (lic) licence = /creative commons|cc[- ]by|open data|odbl|public domain|licence ouverte|open government/i.test(lic) ? lic.slice(0, 160) : "vendor demo, not declared open data; item terms: " + lic.slice(0, 120);
      source = meta.kwd ? `ArcGIS Online keyword search "${meta.kwd}" (search4)` : "Esri distributor org services directory (search4)";
      notes = [notes, it?.snippet ? "snippet: " + strip(it.snippet).slice(0, 140) : "", itemId ? "item " + itemId : ""].filter(Boolean).join("; ");
      const m = p.url.match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/([^/]+)\//);
      const twin = m && knownByOrg.get(m[1] + "|" + norm(m[2]));
      if (twin) notes += "; same dataset as known " + twin;
    } else if (isCk) {
      const slug = p.url.split("/").slice(-2, -1)[0]; const a = ck.get(slug) || {};
      name = strip(a.title?.rendered) || slug; year = a.date ? +a.date.slice(0, 4) : "";
      provider = `Construkted Reality (public user upload, asset ${slug})`; source = "Construkted WordPress assets API + Wasabi bucket (search4)";
      notes = [notes, "page https://construkted.com/asset/" + slug + "/"].join("; ");
    }
    if (!(textured === true || textured === "splat" || textured === "rgb-points" || /gaussian/i.test(notes))) continue;
    const c = nearest(p.lon, p.lat);
    recs.push({ name, country: I3[c.cc] || c.cc, city: c.km < 40 ? c.name : `near ${c.name}`, format: fmt, url: p.url, cors: p.cors, needs: p.needs || "", textured, licence, vendor: true, provider, year, lon: +p.lon.toFixed(5), lat: +p.lat.toFixed(5), approxKm2: p.approxKm2, tested: "ok", source, notes });
  }
}
await Promise.all([work(), work(), work()]);
recs.sort((a, b) => (b.approxKm2 || 0) - (a.approxKm2 || 0));
writeFileSync(out, JSON.stringify(recs, null, 1));
console.log("records", recs.length, "twins", recs.filter((r) => /same dataset as known/.test(r.notes)).length);
