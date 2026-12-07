# search5: Bentley iTwin, Pix4D and DroneDeploy (2026-12-08)

Outputs in this folder:
- `vendors.json`: 31 records in the search4 format, all probed (`tested: ok`): root and first content tile fetched, CORS checked. None is in `packages/tile-server/aggregate-sets/*.json` or `search4/vendors.json` (3,153 known URLs checked).
- `scripts/`: the probes and the record builder (usage in each header).
- `work/`: probe output (JSONL), search logs. Files holding share JWTs were kept out of the repo.

## The short version

None of the three vendors serves tiles anonymously. All three hand a short-lived key to any anonymous visitor of a public share, so **every record needs a small server-side proxy** (`needs` says how). Once you have the key, the tiles are plain 3D Tiles 1.0/1.1 with `Access-Control-Allow-Origin: *`.

| vendor | records | datasets | what the key is | lifetime |
|---|---|---|---|---|
| Pix4D (PIX4Dcloud) | 10 | 10 tiled meshes | AWS STS keys from `/s3_credentials/?shareToken=` | 12 h |
| DroneDeploy | 12 | 6 captures, mesh + point cloud each | tiles JWT from the plan API, given the share JWT | 4 days |
| Bentley iTwin | 9 | 7 meshes or point clouds + 1 splat set (Philadelphia counted twice) | Azure SAS URL from `/readaccess` | until the end of the next day |

## Pix4D: 10 records

How it works. `GET https://cloud.pix4d.com/project/api/v3/demo-projects/` lists 61 demo projects without a login, each with a `public_share_token`. With that token, `/projects/<id>/outputs/?shareToken=` lists the outputs (S3 keys) and `/projects/<id>/s3_credentials/?shareToken=` returns 12-hour AWS STS keys for the project folder. S3 refuses unsigned GETs (403). With a SigV4 signature (`scripts/pix4d-sign.mjs`), the tileset and its tiles return 200 with CORS `*`. Buckets differ per project (eu-central-1, ca-central-1, us-east-1); the record URL names the right one.

Data. Tilesets are `b3dm_js` outputs (`tiled_mesh/mesh.json` or `outputs/cesium/mesh.json`): b3dm or glb tiles, JPEG textures, and an ECEF root transform, so they are georeferenced. Projects from 2023 on also have a point cloud and sometimes Gaussian splats in Pix4D's own glTF/OPF layout (`point_cloud/metadata.json`, `gaussian_splatting/metadata.json`). That is not 3D Tiles or Potree, so it is only mentioned in the notes.

Found:
- Demo list: 8 of the 61 have a tiled mesh. Notable: **"Urban environment, WingtraOne + Sony RX1R II"** (Zuchwil, Switzerland, 3,951 images, about 6.5 km²). The other 7 are small PIX4Dcatch scenes (trenches, a water control structure, car crashes), a few hundred m² each.
- The other 53 demos are older (2011 to 2022: the EPFL monthly series, the senseFly highway and suburb, Michigan Central Station, quarries). They only offer whole-mesh downloads (OBJ, FBX, Draco), no tiles. Not recorded.
- GitHub code search: 17 distinct share links (`cloud.pix4d.com/...?shareToken=` and `/project/embed/<id>-<token>`). 9 are revoked or deleted (404). 6 are single-mesh only. 2 have tiles: Laguna Beach, California (2025, small) and **Kearny, New Jersey (2025, about 1.1 km², with a 298 M point cloud)**.

Share tokens are written in the notes. They are view-only links that Pix4D itself publishes (demo list), or that the owners put on public web pages.

## DroneDeploy: 12 records

How it works. A public share link is `www.dronedeploy.com/app2/sites/<site>/maps/<map>?jwt_token=<JWT>`, a non-expiring "PublicShareV2" JWT. The share viewer calls `GET https://www.dronedeploy.com/api/v1/plan/<map>` with the header `x-dd-public-token: <share JWT>` (the `?jwt_token=` query alone gets 403). The plan JSON holds a second JWT (audience `dronedeploy_3d_tiles_prod`, valid 4 days) for `https://3d-tiles-prod.dronedeploy.com/<id>/`. Tiles need it as the header `accept: */*;access_token=<JWT>`, like Cesium ion; without it, 403. CORS is `*` and allows that header. Found by recording the share page's traffic in headless Chrome, then reproduced in plain Node (`scripts/dd-probe.mjs`).

Data. Each map has `mesh_tileset/tileset.json` (b3dm, Draco, WebP textures, one JPEG) and `point_cloud_tileset/tileset.json` (pnts with RGB). Both have an ECEF root transform.

Found (GitHub code search, then HDX):
- **5 GLOBHE humanitarian captures, CC BY 4.0 on HDX**: Zomba, Malawi, after storm Chalane (2021, 0.64 km²); three Nepal earthquake sites (Gairagaun, Chaurpati, Sanphebagar/Kalimati, 2022, 0.24 to 0.64 km²); Cantua Creek flood, California (2023, 1.1 km²). The 5 other GLOBHE datasets on HDX have no DroneDeploy link.
- 1 DroneDeploy staff test site (Michigan, 0.02 km²). Two degraded copies of the same capture (colour bands removed, half the images monochrome) were left out.

Share JWTs are **not** recorded (the repo rules forbid tokens). Each record's `source` names the HDX dataset or the GitHub file that holds the link.

Leads that went nowhere: the progress-photo and panorama share links are not maps (no 3D). Searching GitHub for `dronedeploy.com/app2/sites` found no new maps.

## Bentley iTwin: 9 records

Two anonymous routes to the iTwin Platform reality data API:
1. **CesiumJS Sandcastle share keys.** Sandcastle's iTwin examples set `Cesium.ITwinPlatform.defaultShareKey`. CesiumGS rotates these keys each release with a GitHub Action (`.github/actions/update-tokens`). They are sent as `Authorization: Basic <key>` and scoped to two iTwins. `scripts/itwin-probe.mjs` reads them live from GitHub, so it keeps working after a rotation. They gave Philadelphia 2015 and the GSI_DAM splat set. They cannot list an iTwin's contents (401).
2. **Bentley's iTwin.js demo token.** `GET https://connect-itwinjscodesandbox.bentley.com/api/userToken` returns a 1-hour bearer token for a demo user, with no login. Bentley's own public samples use it (iTwin/appui storybook, presentation-rules-editor). That user sees 14 iTwins, 5 of them holding 18 reality data items.

For each item, `GET /reality-management/reality-data/<id>/readaccess?iTwinId=` returns an Azure SAS container URL on `realityblobprodeussa01.blob.core.windows.net`. It expires at the end of the next day. Tiles fetched with it: 200, CORS `*`. Without it: 409 (public access off).

Recorded:
- **Philadelphia 2015, ContextCapture city mesh**: about 20 GB, 13 km² (Center City). Two copies under two iTwins, both recorded; pick one.
- Exton campus 2019 (Bentley HQ, 3.4 GB, 0.08 km²).
- Singapore iTwin Capture Modeler meshes: two versions (0.74 and 0.13 km²), plus two mobile-mapping point clouds (one pnts with RGB, one glTF points).
- Carro, Lecco, Italy: classified TLS point cloud (glTF points with EXT_mesh_features).
- GSI_DAM: a 3D Tiles 1.1 Gaussian-splat set (KHR_gaussian_splatting, SPZ compression) of a dam in Ohio, about 60 × 50 m.

Skipped: 4 items named "SECURITY-RESEARCH-MESHOPT" (someone's test uploads), 4 GeoJSON layers, an OPC point cloud (Bentley's own format, not 3D Tiles), and a Philadelphia `.3sm` copy still marked "Uploading".

How durable. The demo token endpoint is undocumented and could be closed any time. The Sandcastle keys are meant to be public, but they rotate. Either way, a proxy has to fetch a fresh key and SAS URL at least once a day.

## Dead ends

- **ContextCapture Web Viewer / 3MX shares**: Bentley hosts none. 3MX scenes are self-hosted, and earlier searches (search2/3) covered generic hosting. The ProjectWise ContextShare web viewer needs a Bentley login.
- **Common Crawl** (5 recent indexes): cloud.pix4d.com has only login and store pages; www.dronedeploy.com/app2 has nothing. Single-page apps with tokens in the query are not crawled.
- **Web search**: no share links indexed for any of the three. GitHub code search was the only working source.
- **Cesium ion curated content** (Bentley-owned): not explored. It needs an ion token, which is outside this brief.

## Counts

- Probed: 61 Pix4D demos + 17 Pix4D GitHub links; 8 DroneDeploy shares; 18 + 2 iTwin reality data items.
- Usable: Pix4D 10, DroneDeploy 6 captures (12 records), iTwin 8 datasets (9 records, Philadelphia twice).
- By format: 21 textured-mesh records (Pix4D 10, DroneDeploy 6, iTwin 5: Philadelphia ×2, Exton, Singapore ×2), 9 point-cloud records (DroneDeploy 6, iTwin 3), 1 splat set. All 3D Tiles; no I3S, EPT or COPC.
- Licence: 10 records CC BY (GLOBHE on HDX); the rest are vendor demos or user shares with no stated licence.
- Largest: Philadelphia 2015 (13 km², 20 GB), Pix4D Zuchwil (6.5 km²), DroneDeploy Cantua Creek (1.1 km²), Pix4D Kearny (1.1 km²).

## Scripts

- `pix4d-sign.mjs`: fetches the STS keys for a share and SigV4-signs S3 GET URLs.
- `pix4d-demos.mjs`: walks the demo list (or a TSV of `projectId<TAB>shareToken`), lists outputs, signs and fetches the tileset root, first tile, point cloud, splats and scene reference frame.
- `dd-probe.mjs`: share link → plan API → tiles JWT → mesh and point-cloud tileset + first tile. Writes no token.
- `itwin-demo.mjs`: lists the iTwins and reality data visible to the iTwin.js demo user.
- `itwin-probe.mjs`: Sandcastle share keys + demo token → readaccess SAS → root + first content tile (descends into external tilesets).
- `cc-urls.sh`: Common Crawl CDX lookup (came back empty).
- `build-records.mjs`: probe JSONL → `vendors.json` (Nominatim reverse geocoding, known-URL filter).
- Search used `../search4/scripts/gh-url-grep.mjs` for GitHub code search.
