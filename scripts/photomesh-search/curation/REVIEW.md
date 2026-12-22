# Review of 2026-12-22: licence and relevance of every entry

Written by `apply.mjs`. Every removed entry is in `drops.jsonl`, every entry kept with a doubt in `unsure.jsonl`
(largest first), every entry moved to a non-open set in `moves.jsonl`.

## Relevance: entries removed, by set and reason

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

## Licence class per set, before → after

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

## The 50 largest removed entries

| set | name | width | category | reason | owner |
|---|---|---|---|---|---|
| esri-pointclouds | Kent County — Delaware LAS Building 2017 Leaf Off | 158,429 m | twin | same footprint as "Kent County — Delaware Lidar Colorized" (esri-pointclouds): one class of a survey whose oth | FirstMap@De |
| vendor-scans | Ullared — 100615 Hor Bre Wire Conductor Lidar | 64,040 m | twin | same footprint as "Ullared — lidarTowers" (esri-pointclouds-intensity): a repeat or a copy by the same owner | EFLA_Engineers_8 |
| esri-pointclouds | Saint Patrick's — Grenada PCSLKP Bldg Colorized, point cloud | 60,911 m | twin | same footprint as "Grenada_Lidar_Colorized" (pointclouds-world): a repeat or a copy by the same owner | acrawford_CSOGRD |
| esri-pointclouds-intensity | Manitowoc — Manitowoc Couny High Veg Point Cloud | 49,668 m | twin | same footprint as "Manitowoc — HighVegC, point cloud" (esri-pointclouds): one class of a survey whose other la | cheyennemueller_Manitowoc |
| pointclouds-world | MEL LiDAR SCoT 2018 colour point cloud (Potree 2) | 46,551 m | twin | same footprint as "MEL LiDAR SCoT 2018 colour point cloud (COPC, single file)" (pointclouds-world): the same c | Metropole Europeenne de Lille |
| vendor-scans | Netanya — Coastal, point cloud | 33,705 m | twin | same footprint as "Netanya — SharonSeaCliff, point cloud" (esri-pointclouds-intensity): a repeat or a copy by  | russell_jsapi |
| vendor-meshes | Innere Stadt — 5-0-0_Vienna_3DMesh | 32,212 m | twin | same footprint as "Innere Stadt — 4-2-0_Vienna_3DMesh" (vendor-meshes): a repeat or a copy by the same owner | Public_Item_Editor |
| esri-pointclouds-intensity | Scheulder — AHN3 Limburg, point cloud | 31,851 m | twin | same footprint as "AHN3 Limburg_WSL1 (colour point cloud)" (pointclouds-world): a repeat or a copy by the same | Zeylm101_uni_utrecht |
| esri-3d | Vienna integrated mesh | 31,479 m | twin | same footprint as "Vienna_T3D1 (3D Tiles mesh)" (photomeshes-world): a repeat or a copy by the same owner | Scene_Layers |
| esri-pointclouds | Norfolk — Norfolk Colorized ML LAS | 29,110 m | twin | same footprint as "Norfolk_Colorized_LAS" (pointclouds-world): a repeat or a copy by the same owner | cmccabe_content |
| vendor-meshes | Kraus Demo2 PM Build 3 (Skyline demo) | 28,314 m | twin | same footprint as "Kraus Demo2 PM Build 2 0 — Skyline cloud (Skyline site)" (vendor-meshes): a repeat or a cop | Skyline Software (SkylineGlobe Server public demo cloud) |
| pointclouds-world | Tallinn colour LiDAR point cloud 2024 (Maa- ja Ruumiamet) | 28,225 m | twin | same footprint as "Tallinn punktipilv (colour point cloud)" (pointclouds-world): a repeat or a copy by the sam | AndresKasekampMA |
| vendor-meshes | Yosemite National Park — SIM 4326 US Yosemite Valley i3s18converted | 28,026 m | twin | same footprint as "Yosemite National Park — SIM 4326 US Yosemite Valley i3s17" (vendor-meshes): a repeat or a  | zrhdata_publish |
| esri-pointclouds | Rīga — Zemā veģetācija, point cloud | 25,833 m | twin | same footprint as "Rīga LiDAR point cloud 2022 with RGB (classified layers)" (pointclouds-world): a repeat or  | GeoRiga |
| esri-pointclouds-intensity | Saint Albans — K42 Vegetation, point cloud | 25,826 m | twin | same footprint as "Saint Albans — K42 333F Grow In Estimate, point cloud" (esri-pointclouds-intensity): one cl | andrew.flynn |
| esri-pointclouds | Rīga — Jumti, point cloud | 25,358 m | twin | same footprint as "Rīga — Zemā veģetācija, point cloud" (esri-pointclouds): a repeat or a copy by the same own | GeoRiga |
| pointclouds-world | Moss municipality colour LiDAR (Moss3D_Ny, vegetation/buildings/bridges) | 24,444 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | MossGeo |
| esri-pointclouds | Moss — Moss3D Ny, Bru, Laserdatamosaikk (2007, 2008, 2008, 2011, 2012, 2014, 2015, 2015, 2021, 2021, 2021) | 21,838 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | MossGeo |
| photomeshes-world | Wuppertal 3D mesh (older) | 21,442 m | twin | same footprint as "Wuppertal 3D mesh 2024" (photomeshes-world): a repeat or a copy by the same owner | Stadt Wuppertal / cismet |
| pointclouds-world | Klaipėda city colour point cloud | 20,975 m | twin | same footprint as "Klaipėda_pointcloud (colour point cloud)" (pointclouds-world): a repeat or a copy by the sa | Klaipeda |
| vendor-meshes | Geofly Stuttgart 7cm WSL1 | 20,721 m | twin | same footprint as "Stuttgart — Stuttgart 7cm Clip" (vendor-meshes): a repeat or a copy by the same owner | ffischer_str |
| esri-pointclouds | Tinn — KDP Gausta, Vegetasjon, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 20,130 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | frode.edvardsen_tinn_kommune |
| esri-pointclouds | Tinn — KDP Gausta, Bygning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 19,472 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | frode.edvardsen_tinn_kommune |
| esri-pointclouds-intensity | Tinn — KDP Gausta, Ledning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 19,219 m | twin | same footprint as "Tinn — KDP Gausta, Bygning, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 201 | frode.edvardsen_tinn_kommune |
| pointclouds-world | Gdynia ALS 2020 colour point cloud (Potree, ObliView) | 18,792 m | twin | same footprint as "Gdynia ALS 2020 colour point cloud (Potree, ObliView)" (pointclouds-world): a repeat or a c | Gdynia municipality (ObliView by MGGP Aero, gdynia.obliview.com) |
| vendor-scans | Johns Creek — Building Colorized Johns Creek GA, point cloud | 18,654 m | twin | same footprint as "NAIP Colorized JohnsCreek" (pointclouds-world): one class of a survey whose other layer is  | acrawford_community |
| vendor-scans | Alton — Lidar Building Point Cloud Alton IL | 18,546 m | twin | same footprint as "AltonILAreaLidar2014" (pointclouds-world): one class of a survey whose other layer is kept | acrawford_community |
| vendor-meshes | Sioux Falls — SiouxFalls 3DMesh | 18,434 m | twin | same footprint as "Sioux Falls — Sioux Falls 3D Mesh - Nearmap" (vendor-meshes): a repeat or a copy by the sam | [email]_geoxc_demox |
| esri-pointclouds-intensity | Rīga — Jumti, point cloud | 18,416 m | twin | same footprint as "Rīga — gaisvadi kopa, point cloud" (esri-pointclouds): a repeat or a copy by the same owner | GeoRiga |
| pointclouds-world | Vestby municipality colour LiDAR (3 classes) | 18,358 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email]_vestby_kom |
| esri-pointclouds-intensity | Vestby — Vestby-kom vegetasjon, Ledning, Laserdatamosaikk (2007, 2008, 2014, 2015, 2015, 2017, 2021, 2021, 202 | 18,348 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email]_vestby_kom |
| photomeshes-world | Oita — beppu2013 3d | 18,330 m | twin | same footprint as "Oita — beppu2013 3d 2" (photomeshes-world): a repeat or a copy by the same owner | kiri_gis |
| vendor-scans | Round Rock — Colorized Lidar Round Rock TX 2020 imagery 2017 Lidar | 18,289 m | twin | same footprint as "ColorizedBlgsRoundRock" (pointclouds-world): a repeat or a copy by the same owner | acrawford_community |
| vendor-scans | Redlands — RedlandsCityLASColorizedNAVD88, point cloud | 18,154 m | twin | same footprint as "GreaterRedlandsLAScolorizedMercator" (pointclouds-world): a repeat or a copy by the same ow | [email]_geoxc |
| esri-pointclouds | Duluth — BuildingRooftopLAS | 17,785 m | twin | same footprint as "ColorizedLAS2006" (pointclouds-world): one class of a survey whose other layer is kept | JohnsCreekGA |
| esri-pointclouds | Tinn — KDP Gausta, Bru, Laserdatamosaikk (2008, 2010, 2012, 2012, 2017, 2017, 2017, 2018) | 17,628 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | frode.edvardsen_tinn_kommune |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Vegetasjon, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 17,136 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email] |
| esri-pointclouds | Bodø — Bru, Laserdatamosaikk (2011, 2017, 2023) Byutviklingsområdet. | 16,283 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | Sveinung.Bertnes.Raheim |
| photomeshes-world | Bruchsal — Mesh Sommer 20cm 2 5 D WGS | 15,988 m | dead | the service no longer answers without a token (Token Required.) | ArcGIS Online: [email] |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Ledning, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 15,944 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email] |
| esri-pointclouds | Nome — Fen april 24, Vegetasjon, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2021, 2022) | 15,912 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | olemariusgu |
| photomeshes-world | Leverkusen 3D Mesh 2024 | 15,820 m | twin | same footprint as "Leverkusen 3D Mesh" (photomeshes-world): a repeat or a copy by the same owner | web search (agentA) |
| esri-pointclouds | Vestby — Vestby-kom vegetasjon, Bru, Laserdatamosaikk (2007, 2008, 2014, 2015, 2015, 2017, 2021, 2021, 2021, 2 | 15,607 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email]_vestby_kom |
| photomeshes-world | Cannes — Photomaillage CACPL WSL1 | 15,548 m | twin | same footprint as "Cannes — PM3D CAPL version1 WGS84" (photomeshes-world): a repeat or a copy by the same owne | flaganne |
| pointclouds-world | Keski-Suomi wind-farm area colourised point cloud (demo) | 15,386 m | test | a test, a sample or a software demo by its title ("demo") | lehtonen_demo |
| esri-pointclouds | Bjørnafjorden — BOLC, Vegetasjon, Laserdatamosaikk (2010, 2012, 2015, 2016) | 15,356 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | KommuneJorn |
| esri-pointclouds-intensity | Nome — Fen april 24, Ledning, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2021, 2022) | 15,185 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | olemariusgu |
| vendor-scans | Volda — FV60 Tomasggard Røyrhus, Bru, Laserdatamosaikk (2012, 2013, 2015, 2017, 2018) | 15,165 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | [email] |
| esri-pointclouds | Nome — Fesnfeltet, Vegetasjon, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2022) | 14,334 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | bjornar_europan |
| esri-pointclouds | Nome — Fesnfeltet, Bygning, Laserdatamosaikk (2008, 2010, 2015, 2016, 2016, 2016, 2022) | 14,130 m | lidar-extract | one class (buildings, vegetation, bridges, lines) cut from Norway’s national lidar for a planning project | bjornar_europan |

## 50 entries kept with a doubt (the largest; 3,681 in all, in unsure.jsonl)

| set | name | width | reason | owner |
|---|---|---|---|---|
| esri-pointclouds | Upper Black Eddy — 176578 MH1 9, point cloud | 327,318 m | a code name, kept for its size | jmaney_powereng |
| vendor-scans | Almena — Rusk County Lidar Ground Point Cloud | 284,338 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Stjørdal — Vegetasjon 500 m – TRFK RiVEG, point cloud | 220,926 m | a firm’s capture, wide | [email] |
| vendor-meshes | Chengdu city-wide textured buildings (mapv demo data) | 169,448 m | a firm’s capture that names a place | unknown, Aliyun OSS bucket jdvop (mapv-data), generated by cesium.marsgis.cn tool |
| vendor-meshes | NJ 3D Mesh (NV5) â€” Atlantic City, Newark, Jersey City, Trenton, Camden | 160,355 m | a firm’s capture that names a place | [email] |
| vendor-meshes | Tsawwassen — SIM__3857__CA_Vancouver__Vricon3D | 149,258 m | a firm’s capture that names a place | zrhdata_publish |
| pointclouds-world | Punktmoln (colour point cloud) | 136,869 m | a code name, kept for its size | td_johandaniels |
| vendor-scans | Gjøvik — LKU Vegetasjon 20m, point cloud | 98,148 m | a firm’s capture, wide | [email] |
| vendor-scans | Ashland — BayfieldCountyBuildingPointCloud | 95,963 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Cayucos — SAN SIMEON LiDAR | 93,290 m | 93.3 km wide, kept despite: a test, a sample or a software demo by its summary or tags ("test") | 3DCitiesSMorrish |
| vendor-scans | Star Lake — VilasCountyGroundPointCloud2022 | 87,458 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Eagle River — VilasCountyBuildingPointCloud2022 | 87,213 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Egg Harbor — Door County High Vegetation Point Cloud | 86,482 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Baileys Harbor — Door County Ground Point Cloud | 86,148 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Egg Harbor — Door County Building Point Cloud | 86,075 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Autumn S03 1B Pass1 UPID 7 Line 1 v1 las | 81,389 m | a firm’s capture, wide | j.oxtoby_APEMLTD1 |
| photomeshes-world | Loddon — Waranga Western Channel LiDAR | 72,843 m | 72.8 km wide, kept despite: an inspection or engineering survey ("Channel") | [email]_gmwater |
| vendor-scans | Medford — TaylorCountyHighVegetationPointCloud | 70,652 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Medford — TaylorCountyGroundPointCloud | 70,637 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Galesville — TrempealeauCountyGroundPointCloud | 69,504 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Galesville — TrempealeauCountyBuildingPointCloud | 69,485 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Black River Falls — JacksonCountyGroundLidarPointCloud | 69,263 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Black River Falls — JacksonCountyBuildingPointCloud | 69,087 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Wethersfield — CRCOG Building classified Lidar Not Colorized | 68,821 m | a firm’s capture, wide | acrawford_community |
| vendor-scans | Phillips — Price County Ground Point Cloud | 68,688 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Ladysmith — Rusk County Lidar Building Point Cloud | 68,615 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Phillips — Price County Building Point Cloud | 68,592 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-meshes | Hazerswoude-Dorp — BRO GTM Zuid Holland hekdiagram WGS integrated mesh | 62,676 m | 62.7 km wide, kept despite: a survey of an infrastructure ("BRO") | Esri_NL_Content |
| photomeshes-world | Pijnacker — BRO GTM ZH 4326 5773 integrated mesh | 62,524 m | 62.5 km wide, kept despite: a survey of an infrastructure ("BRO") | Ellen_Content |
| vendor-scans | Bayfield — BayfieldCountyHighVegetationPointCloudNorth | 62,317 m | a firm’s capture that names a place | RiestererB_AyresAGO |
| vendor-scans | Bayfield — BayfieldCountyGroundPointCloudNorth | 62,305 m | a firm’s capture that names a place | RiestererB_AyresAGO |
| vendor-scans | Red Springs — LumbeeRiverLidarPointCloud | 60,719 m | a firm’s capture that names a place | RiestererB_AyresAGO |
| esri-pointclouds | New Town — LiDARColorized package web | 60,221 m | a firm’s capture, wide | headless.airspacelink |
| vendor-scans | Saint Croix Falls — PolkCountyGroundPointCloud | 58,948 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Saint Croix Falls — PolkCountyHighVegetationPointCloud | 58,945 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Saint Louis — StLouis Dec2016 Lidar Colorized buildings | 56,969 m | a firm’s capture, wide | acrawford_community |
| vendor-scans | Fairfax — Fairfax Lidar 2018 Building Sides | 54,826 m | a firm’s capture that names a place | acrawford_community |
| vendor-scans | Sparta — Monroe County Ground Point Cloud | 54,488 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Sparta — Monroe County Building Point Cloud | 54,051 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Hager City — Pierce County Ground Point Cloud | 54,038 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Hager City — Pierce County HighVegetation Point Cloud | 54,029 m | a firm’s capture, wide | RiestererB_AyresAGO |
| pointclouds-world | Saitama Prefecture road and river point clouds (377 I3S layers, e.g. route 254) | 52,146 m | a code name, kept for its size | kendo_on_cr001 |
| vendor-scans | Alburnett — Colorized Lidar Linn County 2014 | 51,461 m | a firm’s capture, wide | acrawford_community |
| vendor-meshes | Sprockhövel — Essen 2023 Mesh | 50,693 m | a firm’s capture that names a place | kklimek_str |
| vendor-scans | Stevens Point — PortageCountyBuildingPointCloud | 50,413 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Marion — Lidar Buildings Linn Co HiRes Colorize | 50,092 m | a firm’s capture, wide | acrawford_community |
| vendor-scans | Wisconsin Rapids — WoodCountyGroundPointCloud | 49,692 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Vesper — WoodCountyBuildingPointCloud | 49,680 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Eastman — Crawford County Ground Point Cloud | 49,539 m | a firm’s capture, wide | RiestererB_AyresAGO |
| vendor-scans | Eastman — Crawford County HighVegetation Point Cloud | 49,518 m | a firm’s capture, wide | RiestererB_AyresAGO |
