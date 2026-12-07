# search4: vendor demo servers + locked cities (2026-12-07)

Outputs in this folder:
- `vendors.json`: 314 records, all opened and probed (`tested: ok`), none in the known list (3,850 URLs: known-urls.txt, search2/found.json, search3/parts/*.json and every URL in the repo's aggregate-sets/*.json, see `known.txt`).
- `locked.json`: 14 records (6 block characterisations, 8 alternative routes).
- `scripts/`: new scripts, with usage in each header. `work/`: raw listings and probe output.

## Counts

vendors.json: 314 records = 166 `vendor: true` + 148 `vendor: false` (public agencies, universities and schools found by the same searches; licence "not stated").
- 9 records are I3S twins of datasets already known in their 3D Tiles form (Esri Scene_Layers Vienna, Boston, Cambridge, Stuttgart, Linz, Munich, Utrecht, Zürich; Acapulco is a "likely" twin). Their notes say "same dataset as known <url>". Drop them if one format per dataset is enough.
- By format: 265 I3S textured meshes or 3D objects, 27 3D Tiles meshes (all Construkted), 22 I3S point clouds with an RGB attribute.
- By platform: ArcGIS Online keyword search 276, Construkted Reality 27, Esri distributor org directories 11.
- By country: USA 151, CRI 27, TUR 24, DEU 17, COL 16, CAN 10, GBR 7, CHE 6, AUT 5, GRL 5, FRA 5, CHL 5, NLD 5, VEN 4, NOR 4, JPN 2, POL 2, AUS 2, ESP 2, MEX 2, SWE 2, FIN 2, BRA 2, then one each for PER, CZE, IRQ, THA, IRL, URY and Pitcairn (PN).
- By size: 103 records of 10 km² or more, 31 of 100 km² or more.
- Keywords that paid off: photogrammetry 48 (mostly Kentucky DOT airport terrain meshes), Site Scan 44, Agisoft 21, Nearmap 20, "3D Mesh" 18, "malla 3D" 9, ArcGIS Reality 7, SURE 6, Leica 6, oblique 6, Vexcel 5, Vricon 4, UltraCam 4, Bluesky 4, Aerowest 4, Aerometrex 4, Hexagon 3.

## Notable finds (vendor demos, not declared open data unless noted)

| km² | where | what | host / owner |
|---|---|---|---|
| 11,266 (bbox) | Vancouver, CAN | Vricon satellite mesh, I3S | Esri Zurich R&D org (zrhdata_publish) |
| 3,054 ×3, 2,586 ×3 | Langlade and Fond du Lac counties, Wisconsin, USA | county LiDAR point clouds with an RGB attribute (ground / vegetation / building splits) | Ayres Associates (RiestererB_AyresAGO); RGB attribute present, colour not decoded |
| 1,022 / 1,017 | Vienna, AUT | Vexcel Osprey 3D mesh, SURE 5.0 and 4.2 builds | Esri str demo org (Public_Item_Editor) |
| 657 | Yosemite, USA | Vricon mesh | c_api_publisher |
| 485 / 484 / 104 | Boston, USA | Nearmap existing-buildings meshes 2022 and 2023 | Esri Urban sandbox |
| 356 | Sioux Falls, USA | Nearmap mesh | Esri geoxc demo |
| 297 | Utqiaġvik (Barrow), USA | NEON RGB point cloud | smescarzaga2 |
| 209 | Kraków, POL | city mesh 2023 (part 2) | pacanab1 |
| 175 | Deeside, Wales, GBR | UltraCam Eagle M1 DSM mesh | Esri str (khoppe_str) |
| 137 | Marseille, FRA | ArcGIS Reality mesh | Esri France |
| 129 + 80 | Cambridge, Ontario, CAN | ArcGIS Reality meshes, south and north | tothvic |
| 107 | Linz, AUT | UltraCam DSM mesh | Esri str |
| 107 | New York (Midtown), USA | Nearmap mesh | Tam_3D |
| 103 + 45 | Bingham Canyon, USA | BlackSky satellite ArcGIS Reality meshes | Esri str |
| 99 | Yeşilova, TUR | drone mesh | Construkted public upload |
| 76 | Stuttgart, DEU | Maxar mesh | Esri geoxc demo |
| 56 / 52 / 24 | Barcelona / San Diego / Acapulco | Airbus Pléiades Neo and Maxar satellite DSM meshes | bconnolly_IVT5 |
| 22 / 16 | Munich, DEU | Leica CityMapper-2 mesh, SURE | Esri str |
| 18 / 12 / 11 / 9 | Frankfurt, DEU | Aerowest meshes (SURE 4.4.1, 5.0, UrbanMapper) | Esri Scene_Layers + Esri str |
| 17.6 | Warsaw, POL | SURE 5 DSM mesh | Esri str |
| 15 / 10 / 10 | Miami Beach / Denver / San Diego | Aerometrex meshes | Esri staff orgs |

Public agencies found on the way (vendor:false): Kelowna city mesh 2023 and 2025 (580 km² each); GEUS Greenland meshes (Kangilleq 1,007 km², Nunngarut 168, Black Angel 147, plus 99); Cologne parts 2 and 3 (41 + 70 km²); Telluride / Mountain Village (127 km²); Cambridge MA 2023 (91 km²); St. Gallen 2021 mesh (27 km²); Japanese river point clouds (Ayase and Naka rivers, 351 + 131 km², RGB); Kentucky DOT (KYTC) airport meshes (about 25, 5 to 17 km² each); Costa Rica LanammeUCR road-corridor meshes (27 records); Colombian municipal meshes (Manizales and Chía, IGAC Circasia).

Construkted Reality: 1,309 public assets now (was ~1,000 last time). 529 have a georeferenced root, 113 new ones are 0.5 km² or more, and 27 new ones of 2 km² or more passed the probe (textured, CORS open, on Wasabi). Most are Turkish drone captures: Antalya hotels, solar farms, factories.

## Locked cities (locked.json)

No VPN, proxy or other workaround was used. All checks ran from here once each.
- **Jerusalem, Ofek ArcGIS Server** (oapgis.ofekonline.com = 77.137.4.36): TCP SYN to 80, 443, 6080, 6443, 8080 and 8443 times out without a reset. The firewall drops foreign IPs before TLS, so there is no block page. maps.ofekonline.com (77.137.4.38) behaves the same. The bare domain ofekonline.com is now on Namecheap parking.
- **Jerusalem, new: Ofek SkylineGlobe Server** (oapsgs.ofekonline.com). Found in Ofek_GIS's public web scenes "Jeru_2024_3D_Public" and "…_Muni_APP". It lists the 2024 Jerusalem city mesh as 28 SGS b3dm tilesets plus 11 SGS I3S layers, and two more sites (A25, TelAvivUnivsery). The host is behind Cloudflare: TLS works, then HTTP 403 with Cloudflare's "Sorry, you have been blocked" page on every path, including `/` and plain HTTP. That is a firewall rule, most likely by country, not a challenge. The URLs carry a 32-hex path key that the public scene gives every visitor. I left it out of all outputs; locked.json names the scene items that hold it.
- **Jerusalem municipality** (www / gisviewer.jerusalem.muni.il): Akamai edge, HTTP 403 "Access Denied". jergis.jerusalem.muni.il does not resolve, nor does demo.gisnet.co.il/3d-jerusalem.
- **Israeli government portals**: govmap.gov.il, mapi.gov.il and data.gov.il are reachable. No 3D mesh endpoint found on them. www.gov.il answers a Cloudflare browser challenge.
- **Jerusalem alternatives that do answer** (all small): Jeru_3cm_v17 (0.27 km² mesh, the same sample as Esri's QA copy SIM__…IL_Jerusalem__Systematics), Kiryat Menachem mesh 2018 (0.58 km²), Givat Shaul / Har Nof textured 3D objects 2023 (2.7 km²), plus the already-known Ofek AGOL samples (Jeru_031217, ESRI_Sample). None replaces the citywide 2021/2022/2024 series. Same org: Haifa Hef3D textured 3D objects (280 km²).
- **Korea, V-World** (xdworld / www / map.vworld.kr): the TLS 1.3 handshake succeeds (*.vworld.kr cert, GlobalSign). Then the server asks for renegotiation twice and replies "502 Bad Gateway" or closes empty. cdn.vworld.kr drops TCP. So a reverse proxy refuses foreign clients after the handshake. Alternatives: the Esri Korea Seoul meshes were already known; new is Esri France's "seoul1" (57 km², textured 3D objects).
- **Istanbul, IBB**: cbs., sehirharitasi. and kentrehberi.ibb.gov.tr (212.174.15.26), www.ibb.istanbul and data.ibb.gov.tr all drop TCP on 80 and 443. The whole IBB network is geofenced, even the open-data portal, so no endpoint URL for the 3D mesh could be read. The Istanbul scene items on ArcGIS Online (rekoksal, Lareathiel) are private. The only open Istanbul 3D found is Esri Türkiye's Levent planning scenario (textured 3D objects, 1.9 km²), not a reality mesh.

## What worked

- ArcGIS Online keyword search for vendor, sensor and software names, plus generic mesh / point-cloud words in local languages (`agol-kw-scenes.mjs`). I searched without a bbox and dropped known URLs, then filtered on layer type and extent (`layer-type.mjs`). This found many big Esri staff and vendor demos that the earlier bbox harvests missed (their items have global extents).
- Org services directories (`org-dir-new.mjs`): listing tiles*.arcgis.com/tiles/<org>/arcgis/rest/services shows every hosted service, not only the items that search returns. Two uses: Israeli orgs (Jerusalem pieces) and Esri distributor orgs.
- Resolving distributor orgs from their subdomain (`org-resolve.mjs`): 24 of ~130 guesses resolved (Esri Japan, Canada, Australia, Thailand, India, Schweiz, France, Austria, NL, UK, Sverige, Ireland, Finland, Geodata NO, Portugal, Polska, Arcdata CZ, Bulgaria, GDi Hungary, Imagem BR, Chile, Aeroterra AR, Esri China HK). Plus the content accounts Esri_KR/JP/SE/DE/NL/ID_Content and Esri Türkiye's training org.
- Construkted's WordPress assets API: a fresh full listing plus a check of each asset's root tileset.
- Public web scenes as a map of private infrastructure. That is how the Ofek SGS host and its Jerusalem 2024 layer list surfaced.

## What was dry

- New SkylineGlobe servers: GitHub code search (9 queries) gave only the already-known hosts. One awstats hit (181.119.64.150:8080) does not answer. Guessing ~190 site names on cloud.skylineglobe.com found no new site with records; only the 7 known ones answer.
- Distributor orgs: they hold mostly small drone demos. Only 11 of their layers passed the size and texture filters (kept: Greenland mesh 99 km², Appleby mesh 18 km², Oslo meshes 3.8 + 2.1 km², and a few 1 to 5 km² drone meshes). Dropped for having no RGB attribute: Helsinki LAS 854 km², Lucerne LiDAR 75 km², Lyon LiDAR 2015 37 km².
- Not covered for lack of time: Bentley iTwin / ContextShare, Pix4Dcloud, DroneDeploy, Propeller, Nira, Agisoft Cloud, Cesium ion stories (ion assets need an access token, i.e. `needs: token`), vcmap and 3DCityDB demo instances (vcmap-scan.mjs exists from search2), and national drone firms per country.
- Lost by the filter: layers whose extent is only in a projected CRS are not located by the probe, so build-records drops them (e.g. Kiryat Yam mesh, two Esri Türkiye meshes near Balıkesir and Ankara, some Construkted assets with local boxes).

## Caveats for the merge

- The Vricon Vancouver extent (11,266 km²) is the layer's bounding box, not checked coverage.
- The Ayres county point clouds and the other `rgb-points` records have an RGB attribute in the I3S layer, but I did not decode the colours. The Wisconsin county LiDAR may hold zero RGB.
- `vendor:false` comes from a name heuristic on the owner (city, county, _GIS, edu, DOT…). Check the borderline ones.
- Licence is "vendor demo, not declared open data" unless the item's licenseInfo said otherwise. When the item states its own terms, they are quoted after it.
