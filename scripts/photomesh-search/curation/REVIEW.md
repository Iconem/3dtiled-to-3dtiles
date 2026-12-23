# Review of the aggregate sets: round 2 (2026-12-23), then round 1

Written by `round2.mjs`. Round 2 starts from round 1's sets (commit 39086771).

- `drops.jsonl`: every removed entry of both rounds, with its category and reason (6,131).
- `unsure-resolved.jsonl`: round 1's 3,681 "unsure, kept" entries, each with its final status.
- `unidentified-resolved.jsonl`: round 1's 205 "unidentified" drops, checked again.
- `unsure.jsonl`: what is left to review (2).
- `moves.jsonl`: entries that changed set by their licence, both rounds. `licence-changes.jsonl`: licence texts round 2 wrote.
- `org-terms.json`: the organisations whose own terms were found, each with its source URL.

No file here names an ArcGIS account: an entry's publisher is its organisation's portal name, or "ArcGIS Online
organisation <id>" (the id is in the service address) when the portal gives none.

## Round 2: entries per set

Round 1: the sets of commit 39086771. "Removed": dropped by round 2. "Restored": entries round 1 had removed.

| set | round 1 | removed | to small-scans | moved out | moved in | restored | round 2 |
|---|--:|--:|--:|--:|--:|--:|--:|
| buildings-3d | 76 | 1 |  |  |  |  | 75 |
| esri-pointclouds | 1,891 | 691 | 27 |  | 3 | 2 | 1,178 |
| esri-pointclouds-intensity | 606 | 190 | 1 |  | 1 |  | 416 |
| esri-sites | 3,526 | 923 | 2 | 19 | 10 | 15 | 2,607 |
| photomeshes-world | 1,267 | 69 |  | 1 |  | 2 | 1,199 |
| pointclouds-world | 353 | 46 |  |  |  |  | 307 |
| restricted-meshes | 257 | 24 | 1 | 14 | 22 |  | 240 |
| small-scans | 0 |  |  |  | 83 | 182 | 265 |
| splats-world | 201 | 58 | 6 | 2 | 13 |  | 148 |
| vendor-meshes | 1,183 | 399 | 40 |  |  |  | 744 |
| vendor-scans | 751 | 365 | 6 | 13 |  | 9 | 376 |

Removed by round 2, by reason: unidentified 1,309, works-survey 806, lidar-extract 350, test 162, twin 129, bim-cad 6, object 4.

## Round 2: licence class per set, round 1 → round 2

NC/ND: a Creative Commons licence with a non-commercial or no-derivatives clause (served by `open-nc`, not by `open`).

| set | open | NC/ND | other terms | unknown | → open | NC/ND | other terms | unknown |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| aerometrex | 0 | 0 | 0 | 11 | 0 | 0 | 0 | 11 |
| buildings-3d | 45 | 0 | 0 | 31 | 44 | 0 | 0 | 31 |
| cities | 30 | 0 | 0 | 27 | 32 | 0 | 0 | 25 |
| esri-3d | 0 | 0 | 0 | 2 | 0 | 0 | 0 | 2 |
| esri-pointclouds | 204 | 0 | 0 | 1,687 | 200 | 2 | 0 | 976 |
| esri-pointclouds-intensity | 22 | 0 | 0 | 584 | 25 | 0 | 0 | 391 |
| esri-sites | 235 | 0 | 0 | 3,291 | 361 | 10 | 0 | 2,236 |
| flai | 113 | 0 | 0 | 0 | 113 | 0 | 0 | 0 |
| funes | 0 | 2 | 0 | 0 | 0 | 2 | 0 | 0 |
| heritage-meshes | 5 | 0 | 0 | 30 | 5 | 0 | 0 | 30 |
| japan-pointclouds | 109 | 0 | 0 | 0 | 109 | 0 | 0 | 0 |
| lidar-usa | 841 | 0 | 0 | 0 | 841 | 0 | 0 | 0 |
| lidar-usa-regional | 2,236 | 0 | 0 | 0 | 2,236 | 0 | 0 | 0 |
| openheritage3d | 14 | 427 | 0 | 0 | 14 | 427 | 0 | 0 |
| photomeshes-world | 326 | 0 | 0 | 941 | 364 | 0 | 0 | 835 |
| plateau | 315 | 0 | 0 | 0 | 315 | 0 | 0 | 0 |
| pointclouds-world | 125 | 0 | 0 | 228 | 133 | 0 | 0 | 174 |
| restricted-meshes | 1 | 13 | 174 | 69 | 0 | 0 | 184 | 56 |
| small-scans | 0 | 0 | 0 | 0 | 18 | 0 | 93 | 154 |
| splats-world | 6 | 0 | 0 | 195 | 19 | 1 | 0 | 128 |
| vendor-meshes | 0 | 3 | 1,176 | 4 | 0 | 3 | 737 | 4 |
| vendor-scans | 13 | 0 | 738 | 0 | 0 | 0 | 376 | 0 |
| vexcel | 0 | 0 | 0 | 10 | 0 | 0 | 0 | 10 |
| world-sampler | 11 | 0 | 0 | 0 | 11 | 0 | 0 | 0 |
| **all sets** | 4,651 | 445 | 2,088 | 7,110 | 4,840 | 445 | 1,390 | 5,063 |

## Round 2: organisation-wide terms

257 entries left the "licence unknown" class: 235 to open, 22 to restricting terms. The rule and what was refused are in `org-terms.mjs`.

| name | entries | class | licence | basis | source |
|---|---|---|---|---|---|
| City of Oklahoma City | 70 | open | Open data: no legal encumbrances on use or reuse (City of Oklahoma City Open Data Policy) | site | https://open-okc.hub.arcgis.com/pages/disclaimer |
| OC Public Works (Orange County, California) | 32 | open | CC0 or CC BY-SA | items | https://www.arcgis.com/sharing/rest/search?q=orgid:UXmFoWC7yDHcDN5Q&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Moreton Bay | 30 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:152ojN3Ts9H3cdtl&sortField=numViews&sortOrder=desc&num=100&f=json |
| Stellenbosch University (SUFM) | 22 | restricted | All rights reserved | portal | https://www.arcgis.com/sharing/rest/portals/ebkxxNZzyEryhBeM?f=json |
| Bristol City Council | 13 | open | Open Government Licence | items | https://www.arcgis.com/sharing/rest/search?q=orgid:a4vR8lmmksFixzmB&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Houston | 8 | open | Public domain | site | https://houston-mycity.opendata.arcgis.com |
| Region Gotland | 7 | open | CC0 1.0 | site | https://dataportal-gotland.opendata.arcgis.com |
| Landkreis Cham | 6 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:jtEBHlNWIdHEL4kx&sortField=numViews&sortOrder=desc&num=100&f=json |
| Arakawa-Karyu River Office (MLIT) | 5 | open | CC BY 4.0 compatible (Japan’s Public Data License) | site | https://gis-opendata-arage.hub.arcgis.com |
| City of Launceston | 5 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:yeXpdyjk3azbqItW&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Alpharetta | 5 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:j3REJGFXNug7wAsB&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Aspen | 4 | open | CC BY 4.0 | site | https://mapaspen-cityofaspen.opendata.arcgis.com |
| Kreis Steinfurt | 4 | open | Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0) | site | https://gis-Kreis-Steinfurt.opendata.arcgis.com |
| Trnavský samosprávny kraj | 3 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:WhQc2QZAmyA40edq&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Johns Creek | 3 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:bqfNVPUK3HOnCFmA&sortField=numViews&sortOrder=desc&num=100&f=json |
| District of Squamish | 3 | open | Open Government Licence | items | https://www.arcgis.com/sharing/rest/search?q=orgid:YCM10gnCAvCoAhpj&sortField=numViews&sortOrder=desc&num=100&f=json |
| Grand Belfort | 3 | open | Licence Ouverte (Etalab) | items | https://www.arcgis.com/sharing/rest/search?q=orgid:MUYyq09nvsUK8PSJ&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Cambridge | 3 | open | Public domain | items | https://www.arcgis.com/sharing/rest/search?q=orgid:WnzC35krSYGuYov4&sortField=numViews&sortOrder=desc&num=100&f=json |
| Infraestructura de Datos Espaciales de Cundinamarca | 2 | open | CC BY 4.0 | site | https://ider.cundinamarca.gov.co |
| Canterbury Regional Council | 2 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:RNxkQaMWQcgbiF98&sortField=numViews&sortOrder=desc&num=100&f=json |
| Lincoln County, Wyoming | 2 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:mAJPyaZkZWzjRIy7&sortField=numViews&sortOrder=desc&num=100&f=json |
| Galway County Council | 2 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:mJI7JYqAOKXPG7Hh&sortField=numViews&sortOrder=desc&num=100&f=json |
| Communauté d’Agglomération de Lens-Liévin | 2 | open | Licence Ouverte (Etalab) | items | https://www.arcgis.com/sharing/rest/search?q=orgid:BRw7qlbbcVM2z8ab&sortField=numViews&sortOrder=desc&num=100&f=json |
| Pardubický kraj | 2 | open | CC0 | items | https://www.arcgis.com/sharing/rest/search?q=orgid:S6UQzkU4EoJgYA53&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Maple Ridge | 1 | open | Open Government Licence – Maple Ridge | site | https://gis-mapleridge.opendata.arcgis.com |
| Wellington City Council | 1 | open | CC BY 4.0 | site | https://data-WCC.opendata.arcgis.com |
| Commonwealth of Kentucky (KyGovMaps) | 1 | open | CC0 | site | https://opendata-kygeonet.opendata.arcgis.com |
| Hawke’s Bay Regional Council | 1 | open | CC BY 4.0 | site | https://hbrcopendata-hbrc.opendata.arcgis.com |
| City of Fredericton | 1 | open | Open Government Licence – City of Fredericton | site | https://data-Fredericton.opendata.arcgis.com |
| Town of Mountain Village | 1 | open | CC BY 4.0 | site | https://town-of-mountain-village-open-data-TMV.hub.arcgis.com |
| City and County of Denver | 1 | open | CC BY 3.0 | site | https://denvergov-geospatialdenver.opendata.arcgis.com |
| Statutární město Jihlava | 1 | open | CC BY-SA | items | https://www.arcgis.com/sharing/rest/search?q=orgid:yyjDpIHsxn6gXsED&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Washington, DC | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:neT9SoYxizqTHZPH&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Port Adelaide Enfield | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:o2uOINLfbzW2zEYE&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of Hobart | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:NHqdsnvwfSTg42I8&sortField=numViews&sortOrder=desc&num=100&f=json |
| Skellefteå kommun | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:wf0vVTiJ6EsaRnoH&sortField=numViews&sortOrder=desc&num=100&f=json |
| City of High Point | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:NP9XRUGtccDdwVYa&sortField=numViews&sortOrder=desc&num=100&f=json |
| Mono County and the Town of Mammoth Lakes | 1 | open | CC BY-SA | items | https://www.arcgis.com/sharing/rest/search?q=orgid:rQj5FcfuWPllzwY8&sortField=numViews&sortOrder=desc&num=100&f=json |
| Suffolk County | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:JsDD4qdG5r2a7hR5&sortField=numViews&sortOrder=desc&num=100&f=json |
| Palmerston North City Council | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:Fv0Tvc98QEDvQyjL&sortField=numViews&sortOrder=desc&num=100&f=json |
| Forestry and Land Scotland | 1 | open | Open Government Licence | items | https://www.arcgis.com/sharing/rest/search?q=orgid:JF5BD4Y14a3LnPcJ&sortField=numViews&sortOrder=desc&num=100&f=json |
| KiwiRail | 1 | open | CC BY | items | https://www.arcgis.com/sharing/rest/search?q=orgid:eqX2HMCD3H8MUs6Q&sortField=numViews&sortOrder=desc&num=100&f=json |
| National Geospatial-Intelligence Agency | 1 | open | Public domain in the United States (US federal government work, 17 U.S.C. § 105) | law | https://www.govinfo.gov/app/details/USCODE-2023-title17/USCODE-2023-title17-chap1-sec105 |

## Round 2: the doubtful entries, resolved

- drop: unidentified: 1,309
- keep: 969
- drop: works-survey: 806
- drop: lidar-extract: 211
- drop: test: 162
- drop: twin: 129
- small-scans: 83
- drop: bim-cad: 6
- drop: object: 4
- review: 2

Kept ones stay in these sets: esri-sites 334, vendor-meshes 264, vendor-scans 121, esri-pointclouds 87, photomeshes-world 82, splats-world 45, restricted-meshes 14, pointclouds-world 12, esri-pointclouds-intensity 9, plateau 1.

## Round 2: left to review (2)

| set | name | width | reason | org |
|---|---|---|---|---|
| esri-pointclouds-intensity | Central Highlands — scenelayermerged, point cloud | 38,354 m | could not be judged from its title, description and footprint | RMIT University |
| pointclouds-world | Punktmoln (colour point cloud) | 136,869 m | could not be judged from its title, description and footprint | Total Digital |

## Round 2: what round 1's 205 "unidentified" drops were

Round 1 removed them because nothing identified them: a code or a tool's default name, no description. Read again
one by one with their place name and footprint: 168 drop (unidentified), 28 keep, 7 drop (works-survey), 1 drop (twin), 1 drop (test).
By set: esri-sites 89, esri-pointclouds 65, splats-world 20, vendor-scans 13, esri-pointclouds-intensity 11, vendor-meshes 3, restricted-meshes 2, photomeshes-world 2.

Restored (a real site after all):

| set | name | width | status | reason | org |
|---|---|---|---|---|---|
| esri-sites | Pulí — 3D MODEL wgsL slpk | 1,862 m | keep | a city, a district, a campus or a public place its title names | Synergiaarchitecture |
| esri-sites | Escondido — Site2 2019 3D Textured Mesh | 1,697 m | keep | a landscape or a natural site its title names | ArcGIS Online organisation HANf4uKGGsYebv1i |
| esri-sites | Králíky — SLPK 3D WGS84 | 1,644 m | keep | a city, a district, a campus or a public place its title names | Pardubický kraj |
| esri-sites | Diego de Almagro — SI S11 | 1,622 m | keep | a monument or a heritage site | Dirección de Estudios Aplicados de Antropología |
| photomeshes-world | Curitiba — Mesh2019 Art 04 | 1,586 m | keep | a city, a district, a campus or a public place its title names | ArcGIS Online organisation KRhZvFzDZZs1Q2Sy |
| photomeshes-world | San Mateo — 3D Mesh | 1,562 m | keep | a monument or a heritage site | Remote Sensing and Data Science |
| esri-pointclouds | San Mateo — Point Cloud | 1,520 m | keep | a monument or a heritage site | Remote Sensing and Data Science |
| esri-sites | Belmopan — UB - 3D | 1,372 m | keep | a city, a district, a campus or a public place its title names | TBSL |
| esri-sites | Vila Nova da Caparica — 3D FCT 2021 | 1,290 m | keep | a city, a district, a campus or a public place its title names | ArcGIS Online organisation y5hssBjSQcppLghl |
| vendor-scans | 455135 2026 GS — 1.7 GB Gaussian splats | 1,272 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 456135 2026 GS — 2.2 GB Gaussian splats | 1,259 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 454135 2026 GS — 1.6 GB Gaussian splats | 1,247 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 454137 2026 GS — 1.8 GB Gaussian splats | 1,246 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 454136 2026 GS — 1.9 GB Gaussian splats | 1,243 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| esri-sites | Diego de Almagro — SI S05 S06 S13 | 1,236 m | keep | a monument or a heritage site | Dirección de Estudios Aplicados de Antropología |
| vendor-scans | 455136 2026 GS — 2.1 GB Gaussian splats | 1,236 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 455137 2026 GS — 2.1 GB Gaussian splats | 1,234 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 456136 2026 GS — 2.1 GB Gaussian splats | 1,232 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| vendor-scans | 456137 2026 GS — 2.2 GB Gaussian splats | 1,220 m | keep | a city, a district, a campus or a public place its title names | Esri Nederland |
| esri-sites | Jordan — 11 NW 24D | 1,154 m | keep | a city, a district, a campus or a public place its title names | Geospatial Lab |
| esri-sites | Tsim Sha Tsui — 11 SW 4D | 1,146 m | keep | a city, a district, a campus or a public place its title names | Geospatial Lab |
| esri-sites | Brownsville — 20260611 Pad 3D Mesh SLPK | 1,088 m | keep | a monument or a heritage site | SpaceX |
| esri-sites | Kwun Tong — 11 NE 18D | 751 m | keep | a city, a district, a campus or a public place its title names | Geospatial Lab |
| esri-sites | Kwun Tong — 11 NE 18C | 750 m | keep | a city, a district, a campus or a public place its title names | Geospatial Lab |
| esri-sites | Haifa District — RH 3d mesh | 479 m | keep | a landscape or a natural site its title names | Ramat Hanadiv Maps and Apps |
| esri-sites | Diego de Almagro — SI S12 | 297 m | keep | a monument or a heritage site | Dirección de Estudios Aplicados de Antropología |
| esri-pointclouds | Philadelphia — DF UAV 20180719 v2, point cloud | 251 m | keep | a monument or a heritage site | Center for Digital Heritage and Geospatial Information |
| esri-sites | Diego de Almagro — SI-S07 | 218 m | keep | a monument or a heritage site | Dirección de Estudios Aplicados de Antropología |

Still removed:

| set | name | width | category | org |
|---|---|---|---|---|
| vendor-scans | Klamath Falls — Lidar OI 2 lasd | 1,937 m | unidentified | Esri Imagery Virtual Team |
| esri-sites | San Rafael — B15 B16 IntegratedMesh | 1,819 m | unidentified | Municipalidad de Escazú |
| esri-sites | Sungai Seluang — atNs | 1,755 m | unidentified | ArcGIS Online organisation PSm4cF22fVQYzT2b |
| esri-sites | Crowsnest Pass — LC D2M High Textured Mesh | 1,720 m | unidentified | ArcGIS Online organisation xYjDUN35YwdCEcMm |
| esri-pointclouds | Selbyville — PointCloudSceneLayerPackage | 1,703 m | unidentified | ArcGIS Online organisation 4BIAI8PdpGXV095i |
| esri-sites | Acoria — mesh3D 3D Mesh | 1,665 m | unidentified | ArcGIS Online organisation T7sgTk6nDPV4rJMR |
| esri-sites | Hopkins — Th 169 Textured Mesh | 1,649 m | unidentified | WSB |
| esri-sites | Gdańsk — I 05 Project1 slpk | 1,612 m | unidentified | ArcGIS Online organisation JhhmtY9jrMLorbTM |
| esri-pointclouds-intensity | State College — MyOutputSLPK 1, point cloud | 1,534 m | unidentified | Esri Startup Program |
| esri-pointclouds-intensity | Potsdam — LIDAR 3D BW | 1,519 m | unidentified | Clarkson University |
| restricted-meshes | Jelutong — JHB05 20250518 | 1,453 m | unidentified | ArcGIS Online organisation ZOkQdkinqWcKV1Xo |
| esri-pointclouds-intensity | Singapore — MyPointCloud | 1,444 m | unidentified | NParks |
| esri-sites | Sinjhuangzih — B09 F01 Mesh | 1,431 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp |
| esri-sites | Linkou District — 3D textured mesh Textured Mesh | 1,400 m | unidentified | ArcGIS Online organisation tVmMUEViFfyHBZvj |
| esri-pointclouds | Indre Østfold — cloud merged, point cloud | 1,371 m | unidentified | ArcGIS Online organisation mRyaNKJHhgaMpANU |
| esri-sites | Rishon Letsiyon — N 20 05 2025 IntegratedMesh | 1,304 m | unidentified | ArcGIS Online organisation eTp6VG2dxucKy9y6 |
| esri-pointclouds | Ancón — Nube de Puntos Point Cloud | 1,274 m | unidentified | Universidad Tecnológica de Panamá |
| restricted-meshes | Jelutong — JHB05 20250721 | 1,242 m | unidentified | ArcGIS Online organisation ZOkQdkinqWcKV1Xo |
| esri-sites | East District — 3d model final | 1,234 m | unidentified | ArcGIS Online organisation yqmzFsAzBUNEIWLw |
| vendor-meshes | Calw — Mesh101 | 1,162 m | test | Esri JSAPI |
| splats-world | Sinjhuangzih — B09 01 3DGS | 1,161 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp |
| esri-sites | Badajoz — Mesh v4 | 1,158 m | twin | ArcGIS Online organisation 5xc7QtokHGP3L52z |
| esri-pointclouds | Bokeelia — lidar output slpk | 1,149 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g |
| esri-pointclouds-intensity | Lone Pine — T32 1 01172018 point cloud | 1,104 m | unidentified | ArcGIS Online organisation 0TgZAtU5omizWGob |
| esri-sites | Longjing District — 3D model | 1,102 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp |
| esri-sites | Kiryat Gat — 26 12 2023 BNN | 1,100 m | unidentified | ArcGIS Online organisation 3dwvIJuk8bEEl2XB |
| esri-pointclouds-intensity | Franklin — CH LAS Points | 1,071 m | unidentified | ArcGIS Online organisation TH5PA42N1vILWgxM |
| splats-world | Gaussian splat layer WGS — 1.6 GB Gaussian splats | 1,060 m | unidentified | ArcGIS Online organisation Brg1qbmzmFn7JtpX |
| vendor-scans | Großweil — 672 5281 las class | 1,060 m | unidentified | ArcGIS Demoportal Esri Deutschland & Schweiz |
| splats-world | Gaussian splat layer — 1.3 GB Gaussian splats | 1,043 m | unidentified | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö |
| esri-sites | Kiryat Gat — MESH 04032024 | 960 m | unidentified | ArcGIS Online organisation 3dwvIJuk8bEEl2XB |
| esri-pointclouds-intensity | Lompoc — Points 1216 lasd | 894 m | unidentified | Center for Geographic Analysis @Harvard University |
| esri-pointclouds | Bar Harbor — points las | 858 m | unidentified | College of the Atlantic GIS |
| esri-pointclouds | Montreal — c61789 70723 NAD83, point cloud | 852 m | unidentified | ArcGIS Online organisation Cot8RFbS9HHqGXea |
| esri-sites | Nalaikh — Gan01 mesh slpk | 834 m | unidentified | ArcGIS Online organisation iErGCwr6emXIFjPR |
| esri-sites | Bogotá — Malla DSM | 812 m | unidentified | Fiscalia General de la Nacion |
| esri-sites | Wadena — Final Model DSM Mesh | 792 m | unidentified | ArcGIS Online organisation a1cA5pY1R6S7f70F |
| esri-pointclouds | 's-Hertogenbosch — LIDAR RGB On | 771 m | unidentified | ArcGIS Online organisation OPBDDktsPZ4DVPSk |
| esri-sites | Iwate — R051201 3D メッシュ | 768 m | works-survey | 水土里情報ポータルサイト |
| esri-sites | Amersfoort — PN 3D Textured Mesh | 768 m | unidentified | Esri Nederland |
| splats-world | Liestal — Gaussian splat layer | 737 m | unidentified | HNIT-BALTIC UAB ArcGIS Online demo paskyra |
| esri-sites | Wadena — Final Model 3D Mesh | 717 m | unidentified | ArcGIS Online organisation a1cA5pY1R6S7f70F |
| esri-sites | Babensham — SB 6 | 702 m | unidentified | ArcGIS Online organisation BBnhpy8H9QlVNqX6 |
| vendor-meshes | Calasparra — Mesh Project | 695 m | unidentified | Servicios Estratégicos EEAP |
| esri-sites | Armonk — Mesh Project | 693 m | unidentified | Livingston Farm |
| vendor-scans | Sarasota — Point Cloud lasd | 666 m | unidentified | Esri Imagery Virtual Team |
| esri-pointclouds | São Paulo — Map1 3D, point cloud | 615 m | unidentified | Imagem - Inteligência Geográfica inspirando o futuro |
| splats-world | Gaussian splat layer3 — 7.8 GB Gaussian splats | 601 m | unidentified | Esri Imagery Virtual Team |
| esri-sites | Winter Haven — WH Mesh | 590 m | unidentified | ArcGIS Urban Team |
| esri-sites | Erdene — Gan02 mesh slpk | 580 m | unidentified | ArcGIS Online organisation iErGCwr6emXIFjPR |
| esri-sites | Papakura — 2021 04 23 SH22 REV3 v17 | 570 m | unidentified | ArcGIS Online organisation 1lplwYilIlo008hQ |
| esri-pointclouds | Madrid — VE1706 B, point cloud | 559 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Hokkaido — No31 20250915 | 553 m | unidentified | RakunoGakuenUniversity |
| esri-sites | Melgaço — 2LOD | 543 m | unidentified | Centro de Informação Geoespacial do Exército |
| vendor-scans | Royal Oak — DV Lidar 6499 | 533 m | unidentified | ESRI |
| esri-pointclouds-intensity | Lompoc — clip 1216 lasd | 517 m | unidentified | Center for Geographic Analysis @Harvard University |
| esri-pointclouds | Vilnius — KT 897, point cloud | 514 m | unidentified | Vilniaus erdvinių duomenų portalas |
| esri-pointclouds-intensity | Emmen — Area H, point cloud | 512 m | unidentified | University of Amsterdam |
| esri-pointclouds | Vilniaus miesto — KT 898, point cloud | 511 m | unidentified | Vilniaus erdvinių duomenų portalas |
| esri-pointclouds | Rathangan — Scene Layer package 2023, point cloud | 507 m | unidentified | Maynooth University |
| esri-pointclouds | Ulricehamn — Punktmoln | 502 m | unidentified | Ulricehamns kommun |
| esri-pointclouds | Madrid — VE1706 C, point cloud | 501 m | unidentified | Ayuntamiento de Madrid |
| splats-world | Jelgava — Gaussian splat layer | 490 m | unidentified | ArcGIS Online organisation NHstz1UzyOFqK7Bc |
| esri-sites | Owosso — Final Project 3D 3D Mesh | 488 m | unidentified | Lansing Community College |
| esri-pointclouds | Owosso — Final Project 3D 3D Point Cloud | 486 m | unidentified | Lansing Community College |
| esri-pointclouds | Madrid — TC0511 SLPK, point cloud | 483 m | unidentified | ArcGIS Online organisation wKWg6g7Ozgov9sfw |
| esri-sites | Bluffton — 20180702 3D Textured Mesh | 473 m | unidentified | Town of Bluffton Online |
| esri-pointclouds | Rufisque — Project UAS 2, point cloud | 468 m | unidentified | Spatial Sciences Institute |
| vendor-scans | Barcelona — LAS 52 SLPK | 468 m | works-survey | Autoritat del Transport Metropolità |
| esri-pointclouds | Haymarket — DSM Point Cloud | 465 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g |
| vendor-scans | Hellín — GaussianSplats | 463 m | unidentified | Preventas Europa |
| esri-pointclouds | Riverton — 146thLiDAR | 460 m | unidentified | HDR ArcGIS Online |
| esri-pointclouds | Redlands — 5-15-2020 Point Cloud | 456 m | unidentified | Esri Information Design Team |
| splats-world | San Francisco — Gaussian splat layer | 455 m | unidentified | McElhanney_EPN |
| esri-sites | Mudanjiang City — S2 SLPK 2024 Site Drone | 452 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s |
| esri-sites | Tucson — UA3DMesh | 448 m | unidentified | ArcGIS Online organisation 7pXSKI7IPfaZORZE |
| vendor-scans | Badalona — LAS SLPK | 447 m | works-survey | Autoritat del Transport Metropolità |
| esri-sites | 3d model | 446 m | unidentified | ArcGIS Online organisation TRbKbEKVKCF4tDjK |
| esri-pointclouds | Madrid — VE1706 F, point cloud | 443 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Bluffton — 20180501 3D Textured Mesh | 437 m | unidentified | Town of Bluffton Online |
| esri-pointclouds | York — 90m point cloud las | 425 m | unidentified | York St John University |
| esri-pointclouds | Madrid — E2 NUBE PUNTOS | 424 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds | Redlands — scene Point Cloud | 422 m | unidentified | Esri Information Design Team |
| splats-world | Arraijan — Gaussian splat layer | 405 m | unidentified | Universidad de Panamá |
| vendor-meshes | Andifli — 3D Mesh D2M 3D Mesh | 401 m | unidentified | ArcGIS Online organisation 5hM12kUbM5soE48F |
| esri-sites | Bluffton — 20180227 3D Textured Mesh | 398 m | unidentified | Town of Bluffton Online |
| vendor-scans | Badalona — LAS 44 SLPK | 395 m | works-survey | Autoritat del Transport Metropolità |
| esri-sites | Ashdod — 04 11 2025 3D Mesh SLPK | 374 m | unidentified | ArcGIS Online organisation 4nb8L1ONIe8CUdRO |
| esri-pointclouds | Ishikawa — PointCloud 3 L wm | 371 m | unidentified | NiX |
| esri-sites | Exeter — 3D 3d mesh | 371 m | unidentified | University of Exeter |
| vendor-scans | Barcelona — LAS 43 SLPK | 370 m | works-survey | Autoritat del Transport Metropolità |
| esri-pointclouds | União das Freguesias de Idanha-a-Nova e Alcafozes — area2, point cloud | 364 m | unidentified | Universidade NOVA de Lisboa - SIG |
| vendor-scans | Sant Adrià de Besòs — LAS 50 SLPK | 358 m | works-survey | Autoritat del Transport Metropolità |
| esri-pointclouds | Madrid — PE1903, point cloud | 351 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds-intensity | Barcelona — LAS 37 SLPK | 348 m | unidentified | Universitat Autònoma de Barcelona |
| esri-sites | Jácana — YDS2A Mesh | 348 m | unidentified | Villanova University |
| esri-pointclouds | Barcelona — LAS 15 | 346 m | unidentified | Universitat Autònoma de Barcelona |
| esri-pointclouds | União das Freguesias de Idanha-a-Nova e Alcafozes — area4, point cloud | 346 m | unidentified | Universidade NOVA de Lisboa - SIG |
| splats-world | Bradford — Gaussian splat layer | 345 m | unidentified | City of Bradford Metropolitan District Council |
| esri-pointclouds | União das Freguesias de Idanha-a-Nova e Alcafozes — area3, point cloud | 329 m | unidentified | Universidade NOVA de Lisboa - SIG |
| esri-pointclouds | San Marcos — LIDAR Scene 3412 | 329 m | unidentified | Palomar College |
| esri-sites | Santa Ana — CC 20171129 mesh | 327 m | unidentified | OC Public Works |
| esri-pointclouds | Haymarket — RGB Point Cloud (m) | 320 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g |
| esri-sites | Santa Ana — CC20171114 mesh | 317 m | unidentified | OC Public Works |
| esri-pointclouds | Facatativá — SCENE LIDAR | 314 m | unidentified | ArcGIS Online organisation EWJUstPISWocoX0H |
| esri-sites | Harbin City — SLPK | 313 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s |
| esri-sites | Armavir — Site 2 | 312 m | unidentified | Children of Armenia Charitable Fund |
| esri-sites | Camp Pendleton — P4 27 | 312 m | unidentified | Spatial Sciences Institute |
| esri-sites | Armavir — Site 3 | 305 m | unidentified | Children of Armenia Charitable Fund |
| esri-sites | Nyhamnsläge — BB941 3d mesh | 303 m | unidentified | ArcGIS Online organisation gNk8M7PwzoxRrImj |
| esri-pointclouds | Madrid — E5 NUBE PUNTOS | 302 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Yucaipa — BDP1 3D Mesh | 300 m | unidentified | ArcGIS Online organisation tDrUQdD8ewC2u2F4 |
| esri-sites | Andijk — LWS2 WSL1 | 295 m | unidentified | ArcGIS Online organisation 29Ooly2Kuw0F8EBb |
| esri-pointclouds | União das Freguesias de Idanha-a-Nova e Alcafozes — area1, point cloud | 294 m | unidentified | Universidade NOVA de Lisboa - SIG |
| esri-sites | Houston — 22 011257 | 293 m | unidentified | City of Pearland |
| esri-pointclouds | Madrid — VE1803, point cloud | 287 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds | Madrid — VE1902, point cloud | 286 m | unidentified | Ayuntamiento de Madrid |
| splats-world | Sinjhuangzih — B09 S01 3DGS | 284 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp |
| esri-sites | Tokeland — Project B 3D DSM Mesh | 278 m | unidentified | The Evergreen State College (TESC) |
| esri-sites | Armavir — Site 1 | 271 m | unidentified | Children of Armenia Charitable Fund |
| esri-pointclouds | Salt Lake City — 47G PointCloud | 254 m | unidentified | TransformXD |
| esri-pointclouds | Münster — Scene Layer, point cloud | 252 m | unidentified | UNI-MS |
| vendor-scans | Londonderry Derry — Gaussian splat layer | 252 m | unidentified | Esri Ireland |
| vendor-scans | Sant Adrià de Besòs — LAS 54 SLPK | 250 m | works-survey | Autoritat del Transport Metropolità |
| esri-pointclouds | Baltimore — Drone RGB PointCloud | 247 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g |
| esri-pointclouds | Redlands — jmt1a1b 4326, point cloud | 247 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm |
| esri-sites | Pearland — PD | 240 m | unidentified | City of Pearland |
| esri-pointclouds | Brindisi — TZ00012901, point cloud | 236 m | unidentified | ArcGIS Online organisation lY0By1TVrNVXFf6Y |
| esri-pointclouds-intensity | Potsdam — Sceneyyy, point cloud | 236 m | unidentified | Clarkson University |
| esri-pointclouds | Redlands — gc area1 rgb, point cloud | 234 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm |
| esri-sites | Ocean City — Dam3 NAL DSM Mesh | 229 m | unidentified | The Evergreen State College (TESC) |
| esri-pointclouds | Madrid — VI1010, point cloud | 228 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds | Madrid — VI1004, point cloud | 224 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Ocean City — Dam3 NAL 3D Mesh | 221 m | unidentified | The Evergreen State College (TESC) |
| esri-pointclouds | Tokeland — Project B 3D 3D Point Cloud | 216 m | unidentified | The Evergreen State College (TESC) |
| esri-sites | Jinhu Township — K0207 25 15 15 | 209 m | unidentified | ArcGIS Online organisation tVmMUEViFfyHBZvj |
| esri-sites | Taoyuan City — 33 V2 | 203 m | unidentified | ArcGIS Online organisation xwWVj9OHG4mgSUyb |
| esri-pointclouds | Redlands — jmt1a 4326, point cloud | 186 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm |
| esri-pointclouds | Winschoten — TM254202 1, point cloud | 185 m | unidentified | ArcGIS Online organisation q0GeIr1g2dxULjyp |
| esri-sites | Pearland — FS1 | 176 m | unidentified | City of Pearland |
| esri-sites | Redlands — d2m 3d mesh 3D Mesh | 174 m | unidentified | ArcGIS Online organisation EJxDulg3fAmftguX |
| esri-sites | Manvel — 22008515 SLPK | 171 m | unidentified | City of Pearland |
| esri-sites | Pearland — m300 high res | 171 m | unidentified | City of Pearland |
| splats-world | Düsseldorf — Gaussian splat layer | 166 m | unidentified | Greenland Prod |
| esri-sites | Santa Ana — CAN2022vGIS | 164 m | unidentified | OC Public Works |
| esri-sites | Mudanjiang City — SLPK | 161 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s |
| esri-sites | Lillestrøm — Mesh Project 25833 | 147 m | unidentified | Beredskapsportal |
| esri-pointclouds | Madrid — VI1006, point cloud | 142 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Wörthsee — 3dMesh 3D Mesh | 142 m | unidentified | Imagem - Inteligência Geográfica inspirando o futuro |
| esri-sites | Pearland — 22001639 SLPK | 141 m | unidentified | City of Pearland |
| esri-sites | Karlstad — las point cloud 3D Mesh | 133 m | unidentified | ArcGIS Online organisation cnClA21cmX6tIKV5 |
| esri-pointclouds | Redlands — jmt3a 4326, point cloud | 132 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm |
| esri-pointclouds | Karlstad — las point cloud Point Cloud | 131 m | unidentified | ArcGIS Online organisation cnClA21cmX6tIKV5 |
| esri-sites | Las Vegas — Drone Mesh | 129 m | unidentified | City of Las Vegas |
| esri-sites | Somis — SP 06 30 26 f21 3D Mesh 3D Mesh | 129 m | unidentified | Loyola Marymount University |
| esri-sites | West Bay — 3D VDT WebAux gnd | 128 m | unidentified | ArcGIS Online organisation 8W4PxGWakTzbdhCB |
| esri-pointclouds | Madrid — VE1802, point cloud | 122 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds | Brig-Glis — Project UAS 2, point cloud | 119 m | unidentified | Spatial Sciences Institute |
| esri-pointclouds | Madrid — PI0503, point cloud | 118 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Somis — SP 06 29 26 f22 v2 3D Mesh | 117 m | unidentified | Loyola Marymount University |
| esri-pointclouds | Madrid — VI0408 10mm, point cloud | 116 m | unidentified | Ayuntamiento de Madrid |
| vendor-scans | Bolton — hw rgb pointclouds | 109 m | unidentified | Esri Imagery Virtual Team |
| esri-pointclouds | Madrid — VE0811, point cloud | 104 m | unidentified | Ayuntamiento de Madrid |
| esri-pointclouds | Madrid — VE1706 E, point cloud | 98 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Ocean City — Dam2 NAL DSM Mesh | 95 m | unidentified | The Evergreen State College (TESC) |
| esri-pointclouds | Madrid — VE1903, point cloud | 86 m | unidentified | Ayuntamiento de Madrid |
| esri-sites | Pademangan — Scene WSL2 | 83 m | unidentified | ArcGIS Online organisation CJgMBrXqoikTa11r |
| esri-pointclouds | Somis — SP 06 29 26 f22 v2 3D Point Cloud | 78 m | unidentified | Loyola Marymount University |
| esri-pointclouds | Cursi — TZ00001293, point cloud | 74 m | unidentified | ArcGIS Online organisation lY0By1TVrNVXFf6Y |
| esri-sites | Somis — SP 06 29 26 f20 f21 v2 3D Mesh | 67 m | unidentified | Loyola Marymount University |
| esri-pointclouds-intensity | Melpignano — TZ00001258, point cloud | 55 m | unidentified | ArcGIS Online organisation qjQ2Bz6XRd1GLYW8 |
| esri-pointclouds | Demi-Quartier — 9 23 2025 las | 52 m | unidentified | Esri Humanitarian GIS |
| esri-sites | Belize — 3d model | 45 m | unidentified | ArcGIS Online organisation z7w2VqxCLzCwZuqB |
| esri-sites | Somis — SP 06 29 26 f20 3D Mesh | 43 m | unidentified | Loyola Marymount University |
| esri-pointclouds | Somis — SP 06 29 26 f20 f21 v2 3D Point Cloud | 38 m | unidentified | Loyola Marymount University |
| esri-sites | Somis — 06 29 26 f22 3DMesh 3D Mesh | 33 m | unidentified | Loyola Marymount University |
| esri-pointclouds | Somis — SP 06 29 26 f20 3D Point Cloud | 27 m | unidentified | Loyola Marymount University |

## Round 1 (2026-12-22): licence and relevance of every entry

Written by `apply.mjs`. Every removed entry is in `drops.jsonl`, every entry kept with a doubt in `unsure.jsonl`
(largest first), every entry moved to a non-open set in `moves.jsonl`.

### Relevance: entries removed, by set and reason

| set | before | bim-cad | dead | interior | lidar-extract | object | private | test | tiny | twin | unidentified | works-survey | dropped | moved out | moved in | after |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| cities | 58 |  |  |  |  |  |  |  |  |  |  |  |  | 1 |  | 57 |
| esri-3d | 10 |  |  |  |  |  |  |  |  | 5 |  |  | 5 | 3 |  | 2 |
| esri-pointclouds | 2,633 | 7 | 14 | 27 | 353 | 1 | 3 | 35 | 33 | 29 | 65 | 174 | 741 | 1 |  | 1,891 |
| esri-pointclouds-intensity | 785 | 1 | 2 | 2 | 87 |  |  | 12 | 3 | 13 | 11 | 48 | 179 |  |  | 606 |
| esri-sites | 4,306 | 12 | 6 | 11 |  | 13 | 9 | 39 |  | 32 | 89 | 553 | 764 | 16 |  | 3,526 |
| photomeshes-world | 1,444 | 9 | 4 |  |  |  |  | 1 |  | 59 | 2 | 12 | 87 | 90 |  | 1,267 |
| pointclouds-world | 421 |  |  |  | 4 |  |  | 2 |  | 11 |  |  | 17 | 51 |  | 353 |
| restricted-meshes | 195 |  |  |  |  |  |  |  | 2 | 3 | 2 | 13 | 20 |  | 82 | 257 |
| splats-world | 336 |  | 1 |  |  |  | 1 | 2 | 4 | 15 | 20 | 37 | 80 | 55 |  | 201 |
| vendor-meshes | 2,307 | 3 | 24 | 2 |  | 4 |  | 8 | 3 | 77 | 3 | 1042 | 1166 |  | 42 | 1,183 |
| vendor-scans | 1,174 | 1 | 1 | 1 | 105 | 5 |  | 14 | 25 | 32 | 13 | 319 | 516 |  | 93 | 751 |
| **all sets** | 17,869 | 33 | 52 | 43 | 549 | 23 | 13 | 113 | 70 | 276 | 205 | 2198 | 3,575 | 217 | | 14,294 |

### Licence class per set, before → after

Before: the sets of commit db4f3c7a under the rule of that commit's texts. After: the entries left in each set.

| set | open | not open | unknown | → open | not open | unknown |
|---|--:|--:|--:|--:|--:|--:|
| aerometrex | 0 | 0 | 11 | 0 | 0 | 11 |
| buildings-3d | 44 | 0 | 32 | 45 | 0 | 31 |
| cities | 28 | 1 | 29 | 30 | 0 | 27 |
| esri-3d | 0 | 0 | 10 | 0 | 0 | 2 |
| esri-pointclouds | 7 | 0 | 2,626 | 204 | 0 | 1,687 |
| esri-pointclouds-intensity | 5 | 0 | 780 | 22 | 0 | 584 |
| esri-sites | 32 | 13 | 4,261 | 235 | 0 | 3,291 |
| flai | 99 | 0 | 14 | 113 | 0 | 0 |
| funes | 0 | 2 | 0 | 0 | 2 | 0 |
| heritage-meshes | 4 | 0 | 31 | 5 | 0 | 30 |
| japan-pointclouds | 109 | 0 | 0 | 109 | 0 | 0 |
| lidar-usa | 841 | 0 | 0 | 841 | 0 | 0 |
| lidar-usa-regional | 2,236 | 0 | 0 | 2,236 | 0 | 0 |
| openheritage3d | 14 | 427 | 0 | 14 | 427 | 0 |
| photomeshes-world | 283 | 35 | 1,126 | 326 | 0 | 941 |
| plateau | 315 | 0 | 0 | 315 | 0 | 0 |
| pointclouds-world | 27 | 53 | 341 | 125 | 0 | 228 |
| restricted-meshes | 3 | 99 | 93 | 3 | 185 | 69 |
| splats-world | 0 | 71 | 265 | 6 | 0 | 195 |
| vendor-meshes | 0 | 2,301 | 6 | 0 | 1,179 | 4 |
| vendor-scans | 0 | 1,174 | 0 | 13 | 738 | 0 |
| vexcel | 0 | 0 | 10 | 0 | 0 | 10 |
| world-sampler | 11 | 0 | 0 | 11 | 0 | 0 |
| **all sets** | 4,058 | 4,176 | 9,635 | 4,653 | 2,531 | 7,110 |

### The 50 largest removed entries

| set | name | width | category | reason |
|---|---|---|---|---|
| esri-pointclouds | Kent County — Delaware LAS Building 2017 Leaf Off | 158,429 m | twin | same footprint as "Kent County — Delaware Lidar Colorized" (esri-pointclouds): one class of a survey whose oth |
| vendor-scans | Ullared — 100615 Hor Bre Wire Conductor Lidar | 64,040 m | twin | same footprint as "Ullared — lidarTowers" (esri-pointclouds-intensity): a repeat or a copy by the same owner |
| esri-pointclouds | Saint Patrick's — Grenada PCSLKP Bldg Colorized, point cloud | 60,911 m | twin | same footprint as "Grenada_Lidar_Colorized" (pointclouds-world): a repeat or a copy by the same owner |
| esri-pointclouds-intensity | Manitowoc — Manitowoc Couny High Veg Point Cloud | 49,668 m | twin | same footprint as "Manitowoc — HighVegC, point cloud" (esri-pointclouds): one class of a survey whose other la |
| pointclouds-world | MEL LiDAR SCoT 2018 colour point cloud (Potree 2) | 46,551 m | twin | same footprint as "MEL LiDAR SCoT 2018 colour point cloud (COPC, single file)" (pointclouds-world): the same c |
| vendor-scans | Netanya — Coastal, point cloud | 33,705 m | twin | same footprint as "Netanya — SharonSeaCliff, point cloud" (esri-pointclouds-intensity): a repeat or a copy by  |
| vendor-meshes | Innere Stadt — 5-0-0_Vienna_3DMesh | 32,212 m | twin | same footprint as "Innere Stadt — 4-2-0_Vienna_3DMesh" (vendor-meshes): a repeat or a copy by the same owner |
| esri-pointclouds-intensity | Scheulder — AHN3 Limburg, point cloud | 31,851 m | twin | same footprint as "AHN3 Limburg_WSL1 (colour point cloud)" (pointclouds-world): a repeat or a copy by the same |
| esri-3d | Vienna integrated mesh | 31,479 m | twin | same footprint as "Vienna_T3D1 (3D Tiles mesh)" (photomeshes-world): a repeat or a copy by the same owner |
| esri-pointclouds | Norfolk — Norfolk Colorized ML LAS | 29,110 m | twin | same footprint as "Norfolk_Colorized_LAS" (pointclouds-world): a repeat or a copy by the same owner |
| vendor-meshes | Kraus Demo2 PM Build 3 (Skyline demo) | 28,314 m | twin | same footprint as "Kraus Demo2 PM Build 2 0 — Skyline cloud (Skyline site)" (vendor-meshes): a repeat or a cop |
| pointclouds-world | Tallinn colour LiDAR point cloud 2024 (Maa- ja Ruumiamet) | 28,225 m | twin | same footprint as "Tallinn punktipilv (colour point cloud)" (pointclouds-world): a repeat or a copy by the sam |
| vendor-meshes | Yosemite National Park — SIM 4326 US Yosemite Valley i3s18converted | 28,026 m | twin | same footprint as "Yosemite National Park — SIM 4326 US Yosemite Valley i3s17" (vendor-meshes): a repeat or a  |
| esri-pointclouds | Rīga — Zemā veģetācija, point cloud | 25,833 m | twin | same footprint as "Rīga LiDAR point cloud 2022 with RGB (classified layers)" (pointclouds-world): a repeat or  |
| esri-pointclouds-intensity | Saint Albans — K42 Vegetation, point cloud | 25,826 m | twin | same footprint as "Saint Albans — K42 333F Grow In Estimate, point cloud" (esri-pointclouds-intensity): one cl |
| esri-pointclouds | Rīga — Jumti, point cloud | 25,358 m | twin | same footprint as "Rīga — Zemā veģetācija, point cloud" (esri-pointclouds): a repeat or a copy by the same own |
| pointclouds-world | Moss municipality colour LiDAR (Moss3D_Ny, vegetation/buildings/bridges) | 24,444 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Moss — Moss3D Ny, Bru, Laserdatamosaikk (2007, 2008, 2008, 2011, 2012, 2014, 2015, 2015, 2021, 2021, 2021) | 21,838 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| photomeshes-world | Wuppertal 3D mesh (older) | 21,442 m | twin | same footprint as "Wuppertal 3D mesh 2024" (photomeshes-world): a repeat or a copy by the same owner |
| pointclouds-world | Klaipėda city colour point cloud | 20,975 m | twin | same footprint as "Klaipėda_pointcloud (colour point cloud)" (pointclouds-world): a repeat or a copy by the sa |
| vendor-meshes | Geofly Stuttgart 7cm WSL1 | 20,721 m | twin | same footprint as "Stuttgart — Stuttgart 7cm Clip" (vendor-meshes): a repeat or a copy by the same owner |
| esri-pointclouds | Tinn — KDP Gausta, Vegetasjon, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 20,130 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Tinn — KDP Gausta, Bygning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 19,472 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds-intensity | Tinn — KDP Gausta, Ledning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 19,219 m | twin | same footprint as "Tinn — KDP Gausta, Bygning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 201 |
| pointclouds-world | Gdynia ALS 2020 colour point cloud (Potree, ObliView) | 18,792 m | twin | same footprint as "Gdynia ALS 2020 colour point cloud (Potree, ObliView)" (pointclouds-world): a repeat or a c |
| vendor-scans | Johns Creek — Building Colorized Johns Creek GA, point cloud | 18,654 m | twin | same footprint as "NAIP Colorized JohnsCreek" (pointclouds-world): one class of a survey whose other layer is  |
| vendor-scans | Alton — Lidar Building Point Cloud Alton IL | 18,546 m | twin | same footprint as "AltonILAreaLidar2014" (pointclouds-world): one class of a survey whose other layer is kept |
| vendor-meshes | Sioux Falls — SiouxFalls 3DMesh | 18,434 m | twin | same footprint as "Sioux Falls — Sioux Falls 3D Mesh - Nearmap" (vendor-meshes): a repeat or a copy by the sam |
| esri-pointclouds-intensity | Rīga — Jumti, point cloud | 18,416 m | twin | same footprint as "Rīga — gaisvadi kopa, point cloud" (esri-pointclouds): a repeat or a copy by the same owner |
| pointclouds-world | Vestby municipality colour LiDAR (3 classes) | 18,358 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds-intensity | Vestby — Vestby-kom vegetasjon, Ledning, Laserdatamosaikk (2007, 2008, 2014, 2015, 2015, 2017, 2021, 2021, 202 | 18,348 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| photomeshes-world | Oita — beppu2013 3d | 18,330 m | twin | same footprint as "Oita — beppu2013 3d 2" (photomeshes-world): a repeat or a copy by the same owner |
| vendor-scans | Round Rock — Colorized Lidar Round Rock TX 2020 imagery 2017 Lidar | 18,289 m | twin | same footprint as "ColorizedBlgsRoundRock" (pointclouds-world): a repeat or a copy by the same owner |
| vendor-scans | Redlands — RedlandsCityLASColorizedNAVD88, point cloud | 18,154 m | twin | same footprint as "GreaterRedlandsLAScolorizedMercator" (pointclouds-world): a repeat or a copy by the same ow |
| esri-pointclouds | Duluth — BuildingRooftopLAS | 17,785 m | twin | same footprint as "ColorizedLAS2006" (pointclouds-world): one class of a survey whose other layer is kept |
| esri-pointclouds | Tinn — KDP Gausta, Bru, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 17,628 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Vegetasjon, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 17,136 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Bodø — Bru, Laserdatamosaikk (2011, 2017, 2023) Byutviklingsområdet. | 16,283 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| photomeshes-world | Bruchsal — Mesh Sommer 20cm 2 5 D WGS | 15,988 m | dead | the service no longer answers without a token (Token Required.) |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Ledning, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 15,944 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Nome — Fen april 24, Vegetasjon, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2021, 2022) | 15,912 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| photomeshes-world | Leverkusen 3D Mesh 2024 | 15,820 m | twin | same footprint as "Leverkusen 3D Mesh" (photomeshes-world): a repeat or a copy by the same owner |
| esri-pointclouds | Vestby — Vestby-kom vegetasjon, Bru, Laserdatamosaikk (2007, 2008, 2014, 2015, 2015, 2017, 2021, 2021, 2021, 2 | 15,607 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| photomeshes-world | Cannes — Photomaillage CACPL WSL1 | 15,548 m | twin | same footprint as "Cannes — PM3D CAPL version1 WGS84" (photomeshes-world): a repeat or a copy by the same owne |
| pointclouds-world | Keski-Suomi wind-farm area colourised point cloud (demo) | 15,386 m | test | a test, a sample or a software demo by its title ("demo") |
| esri-pointclouds | Bjørnafjorden — BOLC, Vegetasjon, Laserdatamosaikk (2010, 2012, 2015, 2016) | 15,356 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds-intensity | Nome — Fen april 24, Ledning, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2021, 2022) | 15,185 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Bru, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 15,165 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Nome — Fesnfeltet, Vegetasjon, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2022) | 14,334 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |
| esri-pointclouds | Nome — Fesnfeltet, Bygning, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2022) | 14,130 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project |

### 50 entries kept with a doubt (the largest; 3,681 in all, in unsure.jsonl)

| set | name | width | reason |
|---|---|---|---|
| esri-pointclouds | Upper Black Eddy — 176578 MH1 9, point cloud | 327,318 m | a code name, kept for its size |
| vendor-scans | Almena — Rusk County Lidar Ground Point Cloud | 284,338 m | a firm’s capture, wide |
| vendor-scans | Stjørdal — Vegetasjon 500 m – TRFK RiVEG, point cloud | 220,926 m | a firm’s capture, wide |
| vendor-meshes | Chengdu city-wide textured buildings (mapv demo data) | 169,448 m | a firm’s capture that names a place |
| vendor-meshes | NJ 3D Mesh (NV5) â€” Atlantic City, Newark, Jersey City, Trenton, Camden | 160,355 m | a firm’s capture that names a place |
| vendor-meshes | Tsawwassen — SIM__3857__CA_Vancouver__Vricon3D | 149,258 m | a firm’s capture that names a place |
| pointclouds-world | Punktmoln (colour point cloud) | 136,869 m | a code name, kept for its size |
| vendor-scans | Gjøvik — LKU Vegetasjon 20m, point cloud | 98,148 m | a firm’s capture, wide |
| vendor-scans | Ashland — BayfieldCountyBuildingPointCloud | 95,963 m | a firm’s capture, wide |
| vendor-scans | Cayucos — SAN SIMEON LiDAR | 93,290 m | 93.3 km wide, kept despite: a test, a sample or a software demo by its summary or tags ("test") |
| vendor-scans | Star Lake — VilasCountyGroundPointCloud2022 | 87,458 m | a firm’s capture, wide |
| vendor-scans | Eagle River — VilasCountyBuildingPointCloud2022 | 87,213 m | a firm’s capture, wide |
| vendor-scans | Egg Harbor — Door County High Vegetation Point Cloud | 86,482 m | a firm’s capture, wide |
| vendor-scans | Baileys Harbor — Door County Ground Point Cloud | 86,148 m | a firm’s capture, wide |
| vendor-scans | Egg Harbor — Door County Building Point Cloud | 86,075 m | a firm’s capture, wide |
| vendor-scans | Autumn S03 1B Pass1 UPID 7 Line 1 v1 las | 81,389 m | a firm’s capture, wide |
| photomeshes-world | Loddon — Waranga Western Channel LiDAR | 72,843 m | 72.8 km wide, kept despite: an inspection or engineering survey ("Channel") |
| vendor-scans | Medford — TaylorCountyHighVegetationPointCloud | 70,652 m | a firm’s capture, wide |
| vendor-scans | Medford — TaylorCountyGroundPointCloud | 70,637 m | a firm’s capture, wide |
| vendor-scans | Galesville — TrempealeauCountyGroundPointCloud | 69,504 m | a firm’s capture, wide |
| vendor-scans | Galesville — TrempealeauCountyBuildingPointCloud | 69,485 m | a firm’s capture, wide |
| vendor-scans | Black River Falls — JacksonCountyGroundLidarPointCloud | 69,263 m | a firm’s capture, wide |
| vendor-scans | Black River Falls — JacksonCountyBuildingPointCloud | 69,087 m | a firm’s capture, wide |
| vendor-scans | Wethersfield — CRCOG Building classified Lidar Not Colorized | 68,821 m | a firm’s capture, wide |
| vendor-scans | Phillips — Price County Ground Point Cloud | 68,688 m | a firm’s capture, wide |
| vendor-scans | Ladysmith — Rusk County Lidar Building Point Cloud | 68,615 m | a firm’s capture, wide |
| vendor-scans | Phillips — Price County Building Point Cloud | 68,592 m | a firm’s capture, wide |
| vendor-meshes | Hazerswoude-Dorp — BRO GTM Zuid Holland hekdiagram WGS integrated mesh | 62,676 m | 62.7 km wide, kept despite: a survey of an infrastructure ("BRO") |
| photomeshes-world | Pijnacker — BRO GTM ZH 4326 5773 integrated mesh | 62,524 m | 62.5 km wide, kept despite: a survey of an infrastructure ("BRO") |
| vendor-scans | Bayfield — BayfieldCountyHighVegetationPointCloudNorth | 62,317 m | a firm’s capture that names a place |
| vendor-scans | Bayfield — BayfieldCountyGroundPointCloudNorth | 62,305 m | a firm’s capture that names a place |
| vendor-scans | Red Springs — LumbeeRiverLidarPointCloud | 60,719 m | a firm’s capture that names a place |
| esri-pointclouds | New Town — LiDARColorized package web | 60,221 m | a firm’s capture, wide |
| vendor-scans | Saint Croix Falls — PolkCountyGroundPointCloud | 58,948 m | a firm’s capture, wide |
| vendor-scans | Saint Croix Falls — PolkCountyHighVegetationPointCloud | 58,945 m | a firm’s capture, wide |
| vendor-scans | Saint Louis — StLouis Dec2016 Lidar Colorized buildings | 56,969 m | a firm’s capture, wide |
| vendor-scans | Fairfax — Fairfax Lidar 2018 Building Sides | 54,826 m | a firm’s capture that names a place |
| vendor-scans | Sparta — Monroe County Ground Point Cloud | 54,488 m | a firm’s capture, wide |
| vendor-scans | Sparta — Monroe County Building Point Cloud | 54,051 m | a firm’s capture, wide |
| vendor-scans | Hager City — Pierce County Ground Point Cloud | 54,038 m | a firm’s capture, wide |
| vendor-scans | Hager City — Pierce County HighVegetation Point Cloud | 54,029 m | a firm’s capture, wide |
| pointclouds-world | Saitama Prefecture road and river point clouds (377 I3S layers, e.g. route 254) | 52,146 m | a code name, kept for its size |
| vendor-scans | Alburnett — Colorized Lidar Linn County 2014 | 51,461 m | a firm’s capture, wide |
| vendor-meshes | Sprockhövel — Essen 2023 Mesh | 50,693 m | a firm’s capture that names a place |
| vendor-scans | Stevens Point — PortageCountyBuildingPointCloud | 50,413 m | a firm’s capture, wide |
| vendor-scans | Marion — Lidar Buildings Linn Co HiRes Colorize | 50,092 m | a firm’s capture, wide |
| vendor-scans | Wisconsin Rapids — WoodCountyGroundPointCloud | 49,692 m | a firm’s capture, wide |
| vendor-scans | Vesper — WoodCountyBuildingPointCloud | 49,680 m | a firm’s capture, wide |
| vendor-scans | Eastman — Crawford County Ground Point Cloud | 49,539 m | a firm’s capture, wide |
| vendor-scans | Eastman — Crawford County HighVegetation Point Cloud | 49,518 m | a firm’s capture, wide |
