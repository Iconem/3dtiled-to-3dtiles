# Review of the aggregate sets: round 9 (2026-12-29), then rounds 8 to 1

Written by `round9.mjs`. Round 9 starts from the sets of commit e90510b3 (round 8).

## Round 9: XGRIDS' scenes are all rights reserved

The owner's decision: the "XGrids all rights reserved" that every scene's manifest carries is the licence. The
4 scenes round 8 put in `splats-world` move to `vendor-scans` (vendor demos, not open; the set already holds splat
tilesets), licence "All rights reserved (XGRIDS, stated in each scene’s manifest)", provider XGRIDS (splats-world: 152 → 148; vendor-scans: 339 → 345).

- XGRIDS Lixel CyberColor Gaussian splats — Greater Bay Area Flower Show, Shenzhen (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Guan Temple, Fuyang, Anhui (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Confucius Temple, Xiangtan, Hunan (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Cultural Palace, Shenzhen (map fusion with aerial imagery) (LCC2 sample)

Two of the scenes in a local frame name a real site. They are placed there the way Open Heritage 3D's scans are
(`lon`, `lat`, `alt`: /stream's placement, on top of the LCC upright frame), at the site but not aligned, each with a
`placedBy` that says so, and added to `vendor-scans`:

- XGRIDS Lixel K2 Gaussian splats — Main Quad, Stanford University (LCC2 sample, placed by name): 37.42753, -122.17025, 5.3 m above the ellipsoid. name: the scene is "Stanford University" (local frame, epsg 0); its origin (the scan’s start) put at the centre of the Main Quad’s OpenStreetMap outline, 1.5 m above the ground (Copernicus DEM 36 m + EGM96 −32.2 m), heading 0: at the site, not aligned.
- XGRIDS PortalCam Gaussian splats — the Grotta and its fountain, Havlíčkovy sady, Prague (LCC2 sample, placed by name): 50.06993, 14.44346, 299.6 m above the ellipsoid. name: the scene is "Havlíčkovy sady", its capture "Prague_pool" (local frame, epsg 0); its origin put at the Grotta’s fountain pool (OpenStreetMap), 1.5 m above the ground (Copernicus DEM 253 m + EGM96 +45.1 m), heading 0: at the site, not aligned.

The other 18 stay out: nothing in their names or files says where they are.

## Round 8 and earlier, as round8.mjs wrote them on 2026-12-29

Written by `round8.mjs`. Round 8 starts from the sets of commit 9e22d6bf (round 7).

## Round 8: XGRIDS' LCC2 samples, streamed from their zips

XGRIDS lists 24 LCC2 scenes on its developer site (Sample Data, no licence stated). Each is a ZIP of the LCC2 file set
(`<Name>/<Name>.lcc2` or `meta.lcc2`, `data/3dgs/*.sog`, a collision mesh), every entry deflated, on a CloudFront host
that answers range requests with 206 and sends no CORS headers: the browser reads them through the tile server. The
tile server reads a zip where it lies: the end of the archive, its directory (no sample needs ZIP64), the
manifest entry, then a chunk entry (0.4 to 3 MB each) by one range read when a tile first needs it, inflated alone.
A scene's tileset costs 9 to 167 KB; the first two levels of Flower Shop Kiosk read 2.35 MB of its 70 MB, those of
the 2.5 GB Cultural Palace 5.6 MB.

Every manifest's `description` reads "XGrids all rights reserved" (with the exporter's version): the exporter writes it
into each scene, XGRIDS' page states no licence. Recorded as not stated (the licence-unknown class), as decided; to be
read again if XGRIDS publishes terms.

Added to `splats-world` (4, provider XGRIDS; baked; tiler: the LCC2 manifest names XGRIDS' exporter):

- XGRIDS Lixel CyberColor Gaussian splats — Greater Bay Area Flower Show, Shenzhen (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Guan Temple, Fuyang, Anhui (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Confucius Temple, Xiangtan, Hunan (LCC2 sample)
- XGRIDS Lixel CyberColor Gaussian splats — Cultural Palace, Shenzhen (map fusion with aerial imagery) (LCC2 sample)

Left out (20): the scenes whose manifest has no CRS (`epsg` 0, or 1 for the Venetian) and whose site the name
does not fix (Industrial Piping, Urban Graffiti Corner, Flower Shop Kiosk, Havlíčkovy sady, Stanford University, The
Venetian Resort, Pent House, Train Museum, Wedding Hall, Huanxiu Garden, NWU, Room Tour, Religious Center, Bamboo
Temple, Book Store, Apartment, Church, Conference Hall, Sculpture, Office Showroom). They stream as well; placed
nowhere they would sit at the centre of the Earth. Two of them name a site (Stanford University, Havlíčkovy sady in
Prague) and could be placed by `lon`/`lat` like Open Heritage 3D's scans, at the site but not aligned.

## Round 7 and earlier, as round7.mjs wrote them on 2026-12-27

Written by `round7.mjs`. Round 7 starts from the sets and lists of commit b3068c4d (round 6).

- `drops.jsonl`, `regional.jsonl`: round 7's rows carry `round: 7` (drops: `category: "national-crop"`).
- `density.jsonl`: the density of each of density.md's 599 entries, and of 3 kept crops measured in round 7 (Võhma, Keila, Kīlauea), per url (points/m², and how it was measured).
- `vendor-samples.jsonl`: the 215 entries of the capture-hardware makers, baked, with their set.

## Round 7: density floor

The town-, city- and county-wide lidar that round 5 kept in `open` and `world` and that density.md measured below
16 points/m² (0.25 m spacing) is flagged `regional` (coarse): out of `open` and `world`, kept in `open-regional`
and `world-all`. 243 entries (esri-pointclouds-intensity 88, vendor-scans 58, pointclouds-world 46, esri-pointclouds 44, restricted-meshes 6, japan-pointclouds 1); 288 measured at or above the
floor stay; the 10 not measured are left as they are. Two readings are far too high (Auckland's "Making Space
for Water" layers, 400 and more points/m²; Detroit, 307): above the floor either way, unchanged. The crops of point 2 were
decided first: a crop below the floor is dropped or flagged as a crop, not counted here; a survey that names a programme but
is kept whole (the Estonian towns, the county- and city-wide projects below) goes through the floor like any other entry. The two entries of
`world-sampler` among the 283 (Portland, 6.3; São Paulo, 13.3) are not flagged: the sampler is served alone, never by `open`
or `world`.

<details><summary>The 243 entries, by density</summary>

| entry | set | points/m² | publisher |
|---|---|--:|---|
| Vilnius — TriuksmasOroUosto, point cloud | esri-pointclouds | 0.0 | ArcGIS Online organisation ovkpN2TevleeKZGq |
| Vilnius — TriuksmasPramones, point cloud | esri-pointclouds | 0.0 | ArcGIS Online organisation ovkpN2TevleeKZGq |
| Stockholm — K14 leq dygn tag vag las | esri-pointclouds-intensity | 0.0 | Tyréns ArcGIS Online |
| La Serrada — LasDataScene, point cloud | esri-pointclouds | 0.2 | ArcGIS Online organisation pvrrGGMSSoWUOT1t |
| Gdańsk — wysoka roslinnosc las | esri-pointclouds | 0.2 | ArcGIS Online organisation JhhmtY9jrMLorbTM |
| Badajoz_LasDataset (colour point cloud) | pointclouds-world | 0.3 | Preventas |
| Launceston — Launceston LiDAR las 2013 1 | esri-pointclouds-intensity | 0.3 | City of Launceston |
| Baden — LAS LiDAR Gebaeude over65dB lasd | esri-pointclouds-intensity | 0.3 | ETH Group of Researchers using GIS |
| Nube puntos Lidar 2015 (colour point cloud) | pointclouds-world | 0.6 | Concello de Vigo |
| Eurometropole de Strasbourg LiDAR 2004 colour point cloud (Potree 2) | pointclouds-world | 0.6 | Eurometropole de Strasbourg |
| Rīga — gaisvadi kopa, point cloud | esri-pointclouds | 0.6 | Riga City Council |
| Baden — LAS LiDAR Gebaeude over68dB lasd | esri-pointclouds-intensity | 0.6 | ETH Group of Researchers using GIS |
| Mammoth Lakes — ASO Lidar | vendor-scans | 0.6 | ESRI |
| Toledo_lasd (colour point cloud) | pointclouds-world | 0.7 | Servicios Profesionales - Esri España |
| Yellowhead County — Group 16 Surface Model, point cloud | esri-pointclouds | 0.8 | ArcGIS Online organisation xYjDUN35YwdCEcMm |
| NAIP Colorized JohnsCreek | vendor-scans | 0.8 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Hutchinson Island South — 2019 Coastal Lidar | esri-pointclouds | 0.9 | St. Lucie GIS |
| Clibberswick — HU31NWscene, point cloud | esri-pointclouds-intensity | 0.9 | Shetland Islands Council |
| Christchurch — Chch2019 quickbuilding, point cloud | esri-pointclouds-intensity | 0.9 | University of Maryland |
| Mc Gregor — PointCloud | esri-pointclouds-intensity | 0.9 | ArcGIS Online organisation SNEyrFWxwaiwo1KQ |
| Naperville — LiDAR All Points | esri-pointclouds | 1.0 | Spatial Sciences Institute |
| Helsinki — Suutarila skene, point cloud | esri-pointclouds-intensity | 1.0 | Esri Finland |
| Bilbao — BILBAO LiDAR | vendor-scans | 1.0 | ArcGIS for 3D Cities |
| Queenstown — qtowm all lidar color | vendor-scans | 1.0 | ArcGIS Online organisation wdgKFvvZvYZ3Biji |
| LASDataset_Viladecans_lasd (colour point cloud) | pointclouds-world | 1.1 | Ajuntament de Viladecans |
| Hvaler — Hvaler 3D trær v2, point cloud | esri-pointclouds | 1.1 | Fredrikstad kommune |
| Fairfield — LasColor, point cloud | esri-pointclouds | 1.1 | City of Fairfield, CA |
| Auckland — CL3 BB32 2016 1000 2736 LasD lasd | esri-pointclouds-intensity | 1.1 | ArcGIS Online organisation 9nrie6KNVyjacEqa |
| MADRID_LiDAR (colour point cloud) | pointclouds-world | 1.2 | ArcGIS for 3D Cities |
| BARCELONA_LiDAR (colour point cloud) | pointclouds-world | 1.2 | ArcGIS for 3D Cities |
| Girona — GIRONA LiDAR | vendor-scans | 1.2 | ArcGIS for 3D Cities |
| Baltimore — MD Baltimore 2008 LasDataset, point cloud | esri-pointclouds-intensity | 1.3 | The Evergreen State College |
| NubePuntos_Azca (colour point cloud) | pointclouds-world | 1.4 | Preventas |
| Toledo — Cloud Point, point cloud | esri-pointclouds | 1.4 | Ayuntamiento de Toledo |
| LIDAR 2ª Cobertura | esri-pointclouds | 1.4 | ArcGIS Online organisation xROkCQEi8L0c2OhI |
| Blackfalds — Blackfalds LiDAR 2026 | esri-pointclouds-intensity | 1.4 | Town of Blackfalds |
| Tromsø — Trær, point cloud | restricted-meshes | 1.4 | Tromsø kommune |
| Järvenpää — Korkea kasvillisuus2024 LasDataset lasd edit | esri-pointclouds | 1.6 | Järvenpään kaupunki |
| Helena Valley Northeast — 2012 LewisClarkCounty Helena Lidar selected | vendor-scans | 1.6 | ESRI |
| Zarautz — NubePuntosZarautz | esri-pointclouds | 1.9 | Servicios Profesionales - Esri España |
| Harpursville — Colesville Town Demo, point cloud | esri-pointclouds-intensity | 1.9 | Binghamton University Web Mapping |
| 秩父県土整備事務所管内, point cloud | esri-pointclouds | 2.0 | 埼玉県GIS（地理情報システム） |
| Kerrville — VLA 3D, point cloud | esri-pointclouds-intensity | 2.0 | ArcGIS Online organisation wqgvFuY8FlZhOIIy |
| The Colony — LwsLidar lasd | esri-pointclouds-intensity | 2.0 | City of Lewisville, Texas |
| Leichlingen — LAS Daten | esri-pointclouds-intensity | 2.1 | Esri-Net GmbH |
| Mayfield — Mayfield Subset Colorized LAS | vendor-scans | 2.1 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Liverpool — Liverpool SceneLayer Ed, point cloud | vendor-scans | 2.1 | Learning Services |
| Mill Valley — CA GoldenGate 2010, point cloud | vendor-scans | 2.1 | ArcGIS for 3D Cities |
| Toab — HU31SE scene, point cloud | esri-pointclouds-intensity | 2.3 | Shetland Islands Council |
| Tarnów ALS 2023 colour point cloud (Potree, ObliView) | pointclouds-world | 2.4 | Tarnów municipality |
| Alburnett — Colorized Lidar Linn County 2014 | vendor-scans | 2.4 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Leighton Buzzard — SP9025 P 10737 20201215 20210117 zlas, point cloud | vendor-scans | 2.4 | Esri UK |
| Cambridge — PointCloudSceneLayerContent | esri-pointclouds-intensity | 2.5 | City of Cambridge |
| Bedford — TL0030 P 10754 20200306 20200316 zlas, point cloud | vendor-scans | 2.5 | Esri UK |
| Luton — TL0525 P 10754 20200306 20200316 zlas, point cloud | vendor-scans | 2.5 | Esri UK |
| Solna — Scen, point cloud | esri-pointclouds-intensity | 2.6 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Princeville — LiDAR Point Cloud | esri-pointclouds-intensity | 2.6 | North Carolina State University |
| Tromsø trees colour point cloud 2019 | restricted-meshes | 2.6 | not stated |
| Morgantown — SLPK morgantown LAZ, point cloud | vendor-scans | 2.7 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| IOW_23 (colour point cloud) | pointclouds-world | 2.8 | Ordnance Survey |
| Vercator_IOW_23_classification_export (colour point cloud) | pointclouds-world | 2.8 | Ordnance Survey |
| Smooth Rock Falls — Building, point cloud | esri-pointclouds-intensity | 2.8 | ArcGIS Online organisation dHLrEJQfLlM9z669 |
| Paris — LAS Paris 15 lasd | esri-pointclouds-intensity | 2.8 | ArcGIS Online organisation xSLkUVFsDwlw8OJK |
| Mobile — Mobile LAS | esri-pointclouds-intensity | 2.8 | ArcGIS Living Atlas Team |
| Rugby — SP5575 P 10722 20181130 20181204 zlas, point cloud | vendor-scans | 2.8 | Esri UK |
| Florence — Lidar Collection Lauderdale Colbert | vendor-scans | 2.8 | Esri Imagery Virtual Team |
| Montréal — outremont 2015 arbre, point cloud | esri-pointclouds | 2.9 | ArcGIS Online organisation cDXczVv5LUqant4Y |
| Kista — Scen, point cloud | esri-pointclouds-intensity | 2.9 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Northampton — SP6060 P 10721 20181204 20181204 zlas, point cloud | vendor-scans | 2.9 | Esri UK |
| Givors — Givors Las clip lasd | esri-pointclouds | 3.0 | SIG - urbalyon |
| Branson — Branson Lidar NAIP Imagery | vendor-scans | 3.0 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Bristol_PointCloud_V2_WSL1 (colour point cloud) | pointclouds-world | 3.1 | UWE Spatial |
| Emsdetten — Kreis Steinfurt 3dm 2, point cloud | esri-pointclouds-intensity | 3.1 | Digitaler Kartenschrank der Kreisverwaltung Steinf |
| Sundbyberg — Scen, point cloud | esri-pointclouds-intensity | 3.1 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Bristol — Bristol LiDAR Scene | vendor-scans | 3.1 | Esri Professional Services |
| St Andrews LiDAR | vendor-scans | 3.1 | ArcGIS for 3D Cities |
| milano_LasDataset_2024_WSL1 (colour point cloud) | pointclouds-world | 3.2 | Esri Milano |
| LiDAR Colored Lewisville TX | pointclouds-world | 3.2 | City of Lewisville, Texas |
| Whitesburg — LeafOff2019 Colorized, point cloud | esri-pointclouds | 3.2 | KyGovMaps |
| Österåker — LM NNH Skaren, point cloud | esri-pointclouds-intensity | 3.2 | Esri Sverige |
| Stockholm — Scen, point cloud | esri-pointclouds-intensity | 3.2 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Harpers Ferry — HF Colorized, point cloud | vendor-scans | 3.2 | Chesapeake Geoplatform |
| Westerkappeln — Kreis Steinfurt 3dm 4, point cloud | esri-pointclouds-intensity | 3.3 | Digitaler Kartenschrank der Kreisverwaltung Steinf |
| Sollentuna — Scen, point cloud | esri-pointclouds-intensity | 3.5 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Stockholm — Scen, point cloud | esri-pointclouds-intensity | 3.5 | ArcGIS Online organisation JyR2jgR19XqB8f86 |
| Seattle — SeattleCityPointCloud | esri-pointclouds-intensity | 3.5 | Esri Hydrographic Office |
| Liverpool — LiverpoolPoints EM, point cloud | vendor-scans | 3.5 | Learning Services |
| Ibbenbüren — Kreis Steinfurt 3dm 3, point cloud | esri-pointclouds-intensity | 3.6 | Digitaler Kartenschrank der Kreisverwaltung Steinf |
| Topeka — TopekaSampleLidar2015 | vendor-scans | 3.6 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Cergy — Cergy Lidar | esri-pointclouds | 3.8 | Esri France |
| Birmingham — JeffersonCountyALLidar | vendor-scans | 3.8 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| MilwaukeeCountyDowntownLidarColor | vendor-scans | 3.8 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Indianapolis — IndyElevation, point cloud | esri-pointclouds-intensity | 3.9 | Indiana ArcGIS Online |
| Rocky Mount — RM CityLimit LasD Step2 lasd | esri-pointclouds-intensity | 3.9 | City of Rocky Mount NC |
| Brooklyn — Brooklyn LAS | esri-pointclouds-intensity | 4.0 | ArcGIS Living Atlas Team |
| Redlands LiDAR Colorized | vendor-scans | 4.0 | ArcGIS Living Atlas Team |
| Flintstone — AL LiDARColorized WM | vendor-scans | 4.1 | Chesapeake Geoplatform |
| Denver — Denver LidarPointCloud DRCOG 2020 | vendor-scans | 4.1 | Esri Imagery Virtual Team |
| Point cloud Auckland - Demo | restricted-meshes | 4.1 | Eagle Technology Group Ltd |
| Steinfurt — Kreis Steinfurt 3dm 1, point cloud | esri-pointclouds-intensity | 4.2 | Digitaler Kartenschrank der Kreisverwaltung Steinf |
| Kraków — LIDAR ZIELEN | esri-pointclouds | 4.3 | Zintegrowana Platforma GIS - Gmina Miejska Kraków |
| Vancleave — Jackson County MS LiDAR | esri-pointclouds-intensity | 4.4 | ArcGIS Online organisation POWnQ9B55SeBoOXX |
| South Padre Island — South Padre Island Lidar | vendor-scans | 4.4 | Esri Imagery Virtual Team |
| StLouis_Dec2016_Lidar_Colorizednew | vendor-scans | 4.4 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Monterey — EastForkObey2192661SE, point cloud | esri-pointclouds-intensity | 4.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Warrenton — Warrenton Classified Lidar | esri-pointclouds-intensity | 4.7 | Esri Imagery Virtual Team |
| 飯能県土整備事務所管内, point cloud | esri-pointclouds | 4.8 | 埼玉県GIS（地理情報システム） |
| Mcallen — hidalgo lasd | esri-pointclouds-intensity | 4.8 | ArcGIS Online organisation qr14biwnHA6Vis6l |
| Fort Wayne — FortWayneIAPartialLidar | vendor-scans | 4.8 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Püssi linn — Püssi punktipilv | esri-pointclouds | 5.0 | Maa- ja Ruumiamet |
| Norfolk_Colorized_LAS | vendor-scans | 5.0 | ArcGIS Living Atlas Team |
| Saint Charles — City of StCharles LIdar 2020 | vendor-scans | 5.1 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Glasgow — Glasgow Hillhead 3d point cloud | esri-pointclouds-intensity | 5.2 | LUC |
| Eurometropole de Strasbourg LiDAR 2008 colour point cloud (Potree 2) | pointclouds-world | 5.3 | Eurometropole de Strasbourg |
| Fort Pierce — 2014 Colorized Lidar | esri-pointclouds | 5.3 | St. Lucie GIS |
| Charleston — Charleston LiDAR | restricted-meshes | 5.3 | Clemson University |
| Heidelberg Altstadt colour aerial point cloud (LGL survey) | pointclouds-world | 5.4 | Stadt Heidelberg |
| Oregon 2012 West Metro lidar (Portland west) — NOAA Digital Coast colour EPT | pointclouds-world | 5.4 | NOAA Office for Coastal Management |
| Gulfport — HarrisonCnt colorLAS, point cloud | esri-pointclouds | 5.4 | ArcGIS Online organisation POWnQ9B55SeBoOXX |
| Brøndby Strand — 3D Brøndby Strand med vegetation minus de fem højhuse, point cl | esri-pointclouds-intensity | 5.4 | Brøndby Kommune |
| Greenville — QL2 LiDAR Greenville Winterville ETJ | esri-pointclouds-intensity | 5.5 | East Carolina University |
| Richmond_Colorized_ML_LAS | vendor-scans | 5.5 | ArcGIS Living Atlas Team |
| JeffCity Post Tornado 2019 Lidar Point Cloud CommunityMaps | pointclouds-world | 5.6 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Kiviõli — Kiviõli punktipilv | esri-pointclouds | 5.6 | Maa- ja Ruumiamet |
| Boston — Boston LAS | esri-pointclouds-intensity | 5.6 | ArcGIS Living Atlas Team |
| Cookeville — SpringCreek2136685SE, point cloud | esri-pointclouds-intensity | 5.7 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Mc Henry — GA Colorized LAS | vendor-scans | 5.7 | Chesapeake Geoplatform |
| Gulfport — Harrison County MS LiDAR | esri-pointclouds-intensity | 5.8 | ArcGIS Online organisation POWnQ9B55SeBoOXX |
| Kansas City — KCMO LAS Dataset | esri-pointclouds-intensity | 5.8 | HDR ArcGIS Online |
| MNS_las_Ortho_2021_CAC (colour point cloud) | pointclouds-world | 5.9 | SIG du Cotentin |
| Saitama — 熊谷県土整備事務所管内, point cloud | esri-pointclouds | 6.0 | 埼玉県GIS（地理情報システム） |
| San Francisco — SanFran Area2 SceneLayer, point cloud | vendor-scans | 6.0 | ArcGIS Online organisation tIXNvLw6bzMyLMS6 |
| Greater Sudbury / Grand Sudbury — LiDAR Water | esri-pointclouds-intensity | 6.1 | ArcGIS Online organisation dHLrEJQfLlM9z669 |
| Norfolk Region Lidar 2013 | pointclouds-world | 6.2 | Esri Ocean and Coastal Environments |
| kupittaa_keskusta_karsittu_las (colour point cloud) | pointclouds-world | 6.5 | ArcGIS Online organisation QxGTAUmoi22q4Zqr |
| Monterey — Calfkiller2164645SE, point cloud | esri-pointclouds-intensity | 6.5 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| LittleRock2016ColorNAIP2021 | vendor-scans | 6.5 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Baltimore — BaltCity Colorized, point cloud | vendor-scans | 6.6 | Chesapeake Geoplatform |
| Biloxi — harrison subset, point cloud | esri-pointclouds-intensity | 6.7 | ArcGIS Online organisation POWnQ9B55SeBoOXX |
| TampaPalms2011_fl2011_SWFWMD_hillsborough_J1270553tR0_C0_colorized_las | pointclouds-world | 6.9 | University of South Florida GIS |
| Fort Collins — FtCollins LAS | esri-pointclouds-intensity | 6.9 | ArcGIS Living Atlas Team |
| Norfolk_VA_2013_Lidar_Colorized | vendor-scans | 7.0 | ArcGIS Living Atlas Team |
| Saitama — 本庄県土整備事務所管内, point cloud | esri-pointclouds | 7.1 | 埼玉県GIS（地理情報システム） |
| good-3D DSM point cloud 2018 (Tokyo area), Aero Asahi / Aero Toyota | pointclouds-world | 7.2 | Aero Asahi |
| Norfolk — Norfolk Point Cloud version 2 | vendor-scans | 7.2 | Chesapeake Geoplatform |
| Wakatipu 2021 LiDAR point cloud (Queenstown) | pointclouds-world | 7.4 | Queenstown Lakes District Council ArcGIS Enterpris |
| Narva-Jõesuu — Narva-Jõesuu punktipilv | esri-pointclouds | 7.4 | Maa- ja Ruumiamet |
| Oakland — AlamedaCounty SceneLayer, point cloud | vendor-scans | 7.4 | ArcGIS Online organisation tIXNvLw6bzMyLMS6 |
| Birmingham_LAS_Colorized | vendor-scans | 7.5 | ArcGIS Living Atlas Team |
| BaconRidgeColorLAS | pointclouds-world | 7.6 | Chesapeake Geoplatform |
| Charleston — Charleston LAS Colorized | esri-pointclouds | 7.6 | Esri Ocean and Coastal Environments |
| Point cloud Canterbury (Beta) | restricted-meshes | 7.6 | Eagle Technology Group Ltd |
| LIDAR 3ª Cobertura | esri-pointclouds | 7.7 | ArcGIS Online organisation xROkCQEi8L0c2OhI |
| Sonoma County 2013 lidar — NOAA Digital Coast colour EPT | pointclouds-world | 7.8 | NOAA Office for Coastal Management |
| Jõhvi linn — Jõhvi punktipilv | esri-pointclouds | 7.8 | Maa- ja Ruumiamet |
| Cardiff — Cardiff LiDAR Scene | esri-pointclouds-intensity | 7.8 | ArcGIS Online organisation hQoYDJEEJMaPw8Sy |
| Cookeville — SpringCreek2150685SW, point cloud | esri-pointclouds-intensity | 7.8 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Hod HaSharon colour LiDAR point cloud | vendor-scans | 7.8 | Esri Israel |
| Rīga LiDAR point cloud 2022 with RGB (classified layers) | pointclouds-world | 7.9 | Riga City Council / LĢIA |
| Kraków — zielen 2021, point cloud | esri-pointclouds | 7.9 | Zintegrowana Platforma GIS - Gmina Miejska Kraków |
| Monterey — Calfkiller2164613NW, point cloud | esri-pointclouds-intensity | 8.1 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Central Highlands — scenelayermerged, point cloud | esri-pointclouds-intensity | 8.2 | RMIT University |
| Monterey — Calfkiller2164637NW, point cloud | esri-pointclouds-intensity | 8.2 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Church Creek — DO LiDARColorized3 | vendor-scans | 8.2 | Chesapeake Geoplatform |
| Colorized_DowntownMemphis2024 | vendor-scans | 8.2 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Vilagarcía de Arousa — Lidar IR VilaGarcia ETRS | esri-pointclouds | 8.3 | AGOL da Internet. Xunta de Galicia |
| Christchurch — Christchurch City Center LiDAR 2018 | vendor-scans | 8.5 | ArcGIS for 3D Cities |
| Monterey — Calfkiller2164637NE, point cloud | esri-pointclouds-intensity | 8.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2164637SE, point cloud | esri-pointclouds-intensity | 8.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2164629SW, point cloud | esri-pointclouds-intensity | 8.8 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2178645NW, point cloud | esri-pointclouds-intensity | 8.8 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Cookeville — SpringCreek2150677NE, point cloud | esri-pointclouds-intensity | 8.9 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2164645SW, point cloud | esri-pointclouds-intensity | 8.9 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Sparta — Calfkiller2164621SW, point cloud | esri-pointclouds-intensity | 8.9 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Belfast — Belfast, point cloud | vendor-scans | 8.9 | Esri Ireland |
| Cookeville — SpringCreek2136677NE, point cloud | esri-pointclouds-intensity | 9.0 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2150621NE, point cloud | esri-pointclouds-intensity | 9.0 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Bryan — LAS Master | esri-pointclouds-intensity | 9.1 | ArcGIS Online organisation qr14biwnHA6Vis6l |
| Kopenhagen (colour point cloud) | pointclouds-world | 9.2 | ArcGIS for 3D Cities |
| Cookeville — SpringCreek2150685NW, point cloud | esri-pointclouds-intensity | 9.2 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Norfolk Island 2019 LiDAR | pointclouds-world | 9.4 | QSpatial Live |
| Isna — DadosLiDAR Proenca Oleiros | esri-pointclouds | 9.4 | ArcGIS Online organisation yDJ0v2H03rmzNPRm |
| Monterey — Calfkiller2164645NE, point cloud | esri-pointclouds-intensity | 9.5 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Monterey — Calfkiller2178645SW, point cloud | esri-pointclouds-intensity | 9.5 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Santa Fe — Santa Fe Lidar | esri-pointclouds-intensity | 9.5 | ArcGIS Online organisation 6Miy5NqQWjMYTGFY |
| Saitama — 東松山県土整備事務所管内, point cloud | esri-pointclouds | 9.6 | 埼玉県GIS（地理情報システム） |
| Monterey — EastForkObey2192653NE, point cloud | esri-pointclouds-intensity | 9.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Sparta — Calfkiller2164621NW, point cloud | esri-pointclouds-intensity | 9.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Dąbrowa Górnicza ALS 2024 colour point cloud (Potree, ObliView) | pointclouds-world | 9.8 | Dąbrowa Górnicza |
| Ashburton — Ashburton FPFA1204, point cloud | esri-pointclouds-intensity | 9.8 | Canterbury Regional Council |
| Hawaii National Park — Kilauea Volcano July 2018, point cloud | esri-pointclouds-intensity | 9.8 | Applications Prototype Lab |
| Monterey — EnglandCove2178621SW, point cloud | esri-pointclouds-intensity | 9.8 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Fene — FeneThinLas2, point cloud | esri-pointclouds | 10.1 | AGOL da Internet. Xunta de Galicia |
| Monterey — Calfkiller2150637SE, point cloud | esri-pointclouds-intensity | 10.1 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Toril — Extremadura LAS DATASET | esri-pointclouds | 10.3 | ArcGIS Online organisation X0F61mwMtC5icsku |
| Cookeville — SpringCreek2150677NW, point cloud | esri-pointclouds-intensity | 10.3 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Wülfrath — WULFRATH LiDAR | vendor-scans | 10.3 | ArcGIS for 3D Cities |
| Whitehall — 2019 JeffersonCounty selected, point cloud | vendor-scans | 10.4 | ESRI |
| Sparta — EnglandCove2178613NW, point cloud | esri-pointclouds-intensity | 10.5 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Netanya colour LiDAR point cloud | vendor-scans | 10.5 | Esri Israel |
| Monterey — Calfkiller2164637SW, point cloud | esri-pointclouds-intensity | 10.7 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| complete_WSL8 | pointclouds-world | 10.8 | City of Houston GIS |
| Chicago Lidar Color NAIP | vendor-scans | 10.8 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Cookeville — SpringCreek2150677SW, point cloud | esri-pointclouds-intensity | 10.9 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| AmesThinLas3 (colour point cloud) | pointclouds-world | 11.1 | AGOL da Internet. Xunta de Galicia |
| Roanoke — Roanoke Colorized ML LAS | esri-pointclouds | 11.1 | ArcGIS Living Atlas Team |
| Cookeville — SpringCreek2136677SE, point cloud | esri-pointclouds-intensity | 11.1 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| complete_WSL2 | pointclouds-world | 11.4 | City of Houston GIS |
| Monterey — Calfkiller2164629NW, point cloud | esri-pointclouds-intensity | 11.5 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| União das Freguesias de Pensalvos e Parada de Monteiros — DadosLiDAR VPA | esri-pointclouds | 11.6 | ArcGIS Online organisation yDJ0v2H03rmzNPRm |
| Monterey — EnglandCove2164613NE, point cloud | esri-pointclouds-intensity | 11.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Sparta — EnglandCove2164613SE, point cloud | esri-pointclouds-intensity | 11.6 | ArcGIS Online organisation qJpn8feEWHB40aWm |
| Petaluma — SONOMA AREA1 LiDAR | esri-pointclouds | 11.7 | Dinoco |
| Salt Lake City — Urban SLC lasd | vendor-scans | 11.7 | Esri Professional Services |
| complete_WSL6 | pointclouds-world | 11.8 | City of Houston GIS |
| Jersey City — JerseyCityPointClouds | esri-pointclouds-intensity | 11.9 | Montclair State University |
| União das Freguesias de Lousã e Vilarinho — DadosLiDAR Serras Lousa | esri-pointclouds | 12.2 | ArcGIS Online organisation yDJ0v2H03rmzNPRm |
| Rīga — Tilti, point cloud | esri-pointclouds | 12.4 | Riga City Council |
| Sebastopol — SONOMA AREA2 LiDAR | vendor-scans | 12.4 | ArcGIS for 3D Cities |
| complete_WSL10 | pointclouds-world | 12.5 | City of Houston GIS |
| 能登中部３次元点群データ（発災後、RGB） — colour aerial point cloud | japan-pointclouds | 12.8 | Ishikawa Prefecture |
| Lynchburg — Lynchburg Colorized ML LAS | esri-pointclouds | 13.1 | ArcGIS Living Atlas Team |
| Sydney — liverpoolCBD, point cloud | esri-pointclouds-intensity | 13.1 | ArcGIS Online organisation TUZOXGJ0VXTtmQu3 |
| Lower Hutt — hutt city 2021 lidar | esri-pointclouds-intensity | 13.1 | Eagle Labs |
| Düsseldorf — DUSSELDORF LiDAR | vendor-scans | 13.1 | ArcGIS for 3D Cities |
| Maaamet_lidar_2020 (colour point cloud) | pointclouds-world | 13.2 | Tallinn |
| Karlsruhe photogrammetric point cloud from aerial images, spring 2024 (RGB) | pointclouds-world | 13.3 | Stadt Karlsruhe |
| Clemson — CUF and Surrounding LiDAR Point Cloud WSL1, 2020 | restricted-meshes | 13.3 | Clemson University |
| Waikanae — kapiti coast 2021 lidar | esri-pointclouds-intensity | 13.4 | Eagle Labs |
| ThinLAS_TEO (colour point cloud) | pointclouds-world | 13.5 | AGOL da Internet. Xunta de Galicia |
| Powiat bieruńsko-lędziński ALS 2019 colour point cloud (Potree, ObliView) | pointclouds-world | 13.9 | Starostwo Powiatowe w Bieruniu |
| complete_WSL9 | pointclouds-world | 14.3 | City of Houston GIS |
| Geyserville — SONOMA AREA4 LiDAR | esri-pointclouds | 14.4 | ArcGIS Online organisation 520b4GkOJe5ULZkx |
| Bristol_LAS_RGB__las (colour point cloud) | pointclouds-world | 14.5 | Bluesky International Limited |
| Port Republic — PC2LiDARColorized2 | vendor-scans | 14.5 | Chesapeake Geoplatform |
| Colorized lidar Harris County TX | vendor-scans | 14.5 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Annapolis Neck — Blk27k LiDARColorized | vendor-scans | 14.6 | Chesapeake Geoplatform |
| Chicago Color LiDAR East | vendor-scans | 14.7 | ArcGIS Online organisation QCty4ZXRXx9qyVVL |
| Bratislava_lidar_Bpv (colour point cloud) | pointclouds-world | 15.1 | ArcGIS Online organisation xLgsg0kCC5lIjsBX |
| MEL LiDAR SCoT 2018 colour point cloud (COPC, single file) | pointclouds-world | 15.1 | Metropole Europeenne de Lille |
| Powiat bieruńsko-lędziński ALS 2022 colour point cloud (Potree, ObliView) | pointclouds-world | 15.3 | Starostwo Powiatowe w Bieruniu |
| Cairns_2021_LiDAR_RGB | pointclouds-world | 15.4 | QSpatial Live |
| complete_WSL4 | pointclouds-world | 15.7 | City of Houston GIS |

</details>

## Round 7: crops of national programmes

A crop of a national or state-wide lidar programme (a cut of IGN LiDAR HD, AHN, PNOA, 3DEP…) is not city data. Each
point cloud of `open` and `world` was read for the programme its name, publisher, credits, summary, description and
tags name. 111 are dropped (`drops.jsonl`), the programme being in our sets; 6 are our only copy of their
programme and are flagged regional instead. A city's own commissioned survey (Wrocław's, Lille's, Tallinn's own…) is not a
crop and stays. Nor is a programme's project flown for a county or a city (a 3DEP work unit such as Cook County's), nor
Maa- ja Ruumiamet's town surveys (each town flown on its own), nor dense PNOA lidar published whole over a town or several:
they are kept, then the density floor applies. What stays a crop is a cut of a larger project: a city clip of a state or
multi-county work unit, a campus, a downtown, a forest tract, tiles, strips (the owner's decisions of 2026-12-27).

| programme | dropped | flagged regional | our copy of the programme |
|---|--:|--:|---|
| USGS 3DEP (United States) | 71 | 0 | lidar-usa and lidar-usa-regional: the USGS 3DEP projects |
| AHN (Netherlands) | 13 | 0 | flai: Netherlands — AHN AHN4 2020-2022 |
| IGN LiDAR HD (France) | 12 | 0 | flai: France — IGN Lidar 2021 |
| PNOA / CNIG lidar (Spain) | 7 | 0 | flai: Spain — CNIG Lidar 2008-2015 and 2015-2021 |
| ICGC lidar (Catalonia) | 0 | 3 | none: the crops are flagged regional |
| NLS Finland laser scanning (MML) | 3 | 0 | flai: Finland — NLS 05p 2008-2023 |
| Environment Agency national lidar (England) | 2 | 0 | flai: United Kingdom — DEFRA LIDAR 2005-2022 |
| swissSURFACE3D (swisstopo) | 2 | 0 | flai: Switzerland — swissSURFACE3D 2022, 2023 |
| ACT Elevation Acquisition (Australian Capital Territory) | 0 | 1 | none: the crops are flagged regional |
| DGT LiDAR (Portugal) | 0 | 1 | none: the crops are flagged regional |
| LGIA lidar (Latvia) | 1 | 0 | flai: Latvia — LGIA Lidar 2013-2019 |
| ZBGIS / ÚGKK lidar (Slovakia) | 0 | 1 | none: the crops are flagged regional |

Region-wide blocks, flagged regional (not crops):

- Polaciones — Campaña LiDAR 2018 de Cantabria (parte Oeste). (restricted-meshes)
- Polaciones — Campaña LiDAR 2023 de Cantabria (parte Oeste) (restricted-meshes)
- LiDAR de Cantabria Campañas de 2012 y 2010. (colour point cloud) (restricted-meshes)
- Campaña LiDAR 2018 de Cantabria (parte Este). (colour point cloud) (restricted-meshes)
- Campaña LiDAR 2023 de Cantabria (parte Este) (colour point cloud) (restricted-meshes)

The programme named, but not a crop, kept (54; below the floor: flagged coarse):

| entry | set | points/m² | outcome | why it is not a crop |
|---|---|--:|---|---|
| Tallinn_punktipilv_2023_06_29_09_05 (colour point cloud) | pointclouds-world | 33.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Võhma (colour point cloud) | pointclouds-world | 67.4 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Keila (colour point cloud) | pointclouds-world | 27.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Pärnu_punktipilv_2023_06_29_09_04 (colour point cloud) | pointclouds-world | 31.9 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| AmesThinLas3 (colour point cloud) | pointclouds-world | 11.1 | coarse, regional | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| SanxenxoThinLasClip (colour point cloud) | pointclouds-world | 38.7 | stays | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| LugoThinLas (colour point cloud) | pointclouds-world | 30.4 | stays | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| Maaamet_lidar_2020 (colour point cloud) | pointclouds-world | 13.2 | coarse, regional | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Cambre_thinLAS_clip3D (colour point cloud) | pointclouds-world | 31.8 | stays | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| LASDataset_Viladecans_lasd (colour point cloud) | pointclouds-world | 1.1 | coarse, regional | PNOA (CNIG) lidar over the whole of Viladecans, published by the city |
| Türi punktipilv (colour point cloud) | pointclouds-world | 46.6 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Tallinn punktipilv (colour point cloud) | pointclouds-world | 24.6 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Maardu punktipilv (colour point cloud) | pointclouds-world | 34.4 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Nube puntos Lidar 2015 (colour point cloud) | pointclouds-world | 0.6 | coarse, regional | PNOA 2015 lidar over the whole of Vigo, published by the city |
| BARCELONA_LiDAR (colour point cloud) | pointclouds-world | 1.2 | coarse, regional | CNIG lidar over the whole of Barcelona |
| Tartu colour LiDAR point cloud 2024 (Maa- ja Ruumiamet) | pointclouds-world | 33.8 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Pärnu colour LiDAR point cloud 2024 (Maa- ja Ruumiamet) | pointclouds-world | 33.5 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Estonian towns colour LiDAR point clouds (26 towns, Maa- ja Ruumiamet) | pointclouds-world | 23.9 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Carballo — CarballoNucleoPNOA10 3D, point cloud | esri-pointclouds | 30.6 | stays | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| Fene — FeneThinLas2, point cloud | esri-pointclouds | 10.1 | coarse, regional | PNOA over the whole of the town or municipality, published whole by the Xunta de Galicia |
| Abja-Paluoja — Abja-Paluoja punktipilv | esri-pointclouds | 39.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Antsla linn — Antsla punktipilv | esri-pointclouds | 27.2 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Elva linn — Elva punktipilv | esri-pointclouds | 45.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Haapsalu — Haapsalu punktipilv | esri-pointclouds | 42.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Jõgeva linn — Jõgeva punktipilv | esri-pointclouds | 28.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Jõhvi linn — Jõhvi punktipilv | esri-pointclouds | 7.8 | coarse, regional | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Karksi-Nuia linn — Karksi-Nuia punktipilv | esri-pointclouds | 27.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Kehra — Kehra punktipilv | esri-pointclouds | 38.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Kiviõli — Kiviõli punktipilv | esri-pointclouds | 5.6 | coarse, regional | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Kunda linn — Kunda punktipilv | esri-pointclouds | 32.8 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Lihula linn — Lihula punktipilv | esri-pointclouds | 23.6 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Marana — Kilingi-Nõmme punktipilv | esri-pointclouds | 31.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Narva-Jõesuu — Narva-Jõesuu punktipilv | esri-pointclouds | 7.4 | coarse, regional | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Otepää küla — Otepää punktipilv | esri-pointclouds | 28.2 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Paide linn — Paide punktipilv | esri-pointclouds | 71.6 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Paldiski linn — Paldiski punktipilv | esri-pointclouds | 30.2 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Põltsamaa linn — Põltsamaa punktipilv | esri-pointclouds | 41.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Põlva linn — Põlva punktipilv | esri-pointclouds | 39.2 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Püssi linn — Püssi punktipilv | esri-pointclouds | 5.0 | coarse, regional | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Rakvere linn — Rakvere punktipilv | esri-pointclouds | 29.5 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Räpina linn — Räpina punktipilv | esri-pointclouds | 50.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Rapla — Rapla punktipilv | esri-pointclouds | 26.5 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Saue linn — Saue punktipilv | esri-pointclouds | 42.8 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Sillamäe — Sillamäe punktipilv | esri-pointclouds | 24.8 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Sindi linn — Sindi punktipilv | esri-pointclouds | 35.5 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Suure-Jaani linn — Suure-Jaani punktipilv | esri-pointclouds | 28.0 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Tapa — Tapa punktipilv | esri-pointclouds | 68.0 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Valga linn — Valga punktipilv | esri-pointclouds | 51.7 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Viljandi linn — Viljandi punktipilv | esri-pointclouds | 32.3 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| Võru — Võru punktipilv | esri-pointclouds | 35.5 | stays | a Maa- ja Ruumiamet town survey (each town flown on its own, about 33 points/m²), not a cut of the national scan (the owner’s decision, roun |
| LIDAR 2ª Cobertura | esri-pointclouds | 1.4 | coarse, regional | the second or third PNOA coverage over the whole of Ibiza town |
| LIDAR 3ª Cobertura | esri-pointclouds | 7.7 | coarse, regional | the second or third PNOA coverage over the whole of Ibiza town |
| Hawaii National Park — Kilauea Volcano July 2018, point cloud | esri-pointclouds-intensity | 9.8 | coarse, regional | the USGS emergency survey of Kīlauea’s 2018 eruption (with the State of Hawaii, FEMA, NCALM), whole, not a crop of a 3DEP project; not in li |
| Chicago Lidar Color NAIP | vendor-scans | 10.8 | coarse, regional | the USGS lidar flown for Cook County (the county’s work unit), not a city clip of a larger project |

Grenada's national lidar (`vendor-scans`) keeps its regional flag.

<details><summary>Every crop</summary>

| entry | set | publisher | decision |
|---|---|---|---|
| AHN3 Limburg_WSL1 (colour point cloud) | pointclouds-world | ArcGIS Online organisation JmSyAMvJJkgxqun6 | dropped: AHN (Netherlands) |
| Amsterdam — Project Informal Green Space True Colour, point cloud | esri-pointclouds | Wageningen University | dropped: AHN (Netherlands) |
| Amsterdam Zuidoost — Project Informal Green Space True Colour, point cloud | esri-pointclouds | Wageningen University | dropped: AHN (Netherlands) |
| Capelle Aan Den Ijssel — points slpk capelle, point cloud | restricted-meshes | Gemeente Capelle aan den IJssel | dropped: AHN (Netherlands) |
| Eanjum — Lauwersmeerdijk AHN, point cloud | vendor-scans | Esri Nederland | dropped: AHN (Netherlands) |
| Haarlem — Haarlem Centrum AHN3, point cloud | vendor-scans | Esri Nederland | dropped: AHN (Netherlands) |
| Leiden — Leiden AHN3 LAS | vendor-scans | Esri Nederland | dropped: AHN (Netherlands) |
| Puntenwolk_Almere (colour point cloud) | pointclouds-world | Aeres Hogeschool | dropped: AHN (Netherlands) |
| Rijswijk — AHN3 puntenwolk Oud Rijswijk | vendor-scans | Esri Nederland | dropped: AHN (Netherlands) |
| Rotterdam — PointCloud RotterdamCityCenter | vendor-scans | ArcGIS Tutorials | dropped: AHN (Netherlands) |
| Utrecht — Scene AHN4 c31hz2 classed, point cloud | esri-pointclouds-intensity | ArcGIS Online organisation JmSyAMvJJkgxqun6 | dropped: AHN (Netherlands) |
| Utrecht — Utrecht3D, point cloud | vendor-scans | Esri Nederland | dropped: AHN (Netherlands) |
| utrecht_ahn3_las_WSL3 (colour point cloud) | pointclouds-world | ArcGIS Online organisation JmSyAMvJJkgxqun6 | dropped: AHN (Netherlands) |
| London — LIDAR Point Cloud Olympic Stadium Scene Layer | vendor-scans | Environment Agency | dropped: Environment Agency national lidar (England) |
| London — London Point Cloud Scene Layer Package | esri-pointclouds-intensity | Environment Agency | dropped: Environment Agency national lidar (England) |
| Balaruc-les-Bains — Modélisation 3D autour de l étang de Thau, point cloud | esri-pointclouds-intensity | ArcGIS Online organisation 8uevmRlLsZdoxHk8 | dropped: IGN LiDAR HD (France) |
| Chamaloc — Zone IGN SLPK, point cloud | vendor-scans | Esri France | dropped: IGN LiDAR HD (France) |
| CINTREELIDARHD_3D (colour point cloud) | pointclouds-world | Esri France | dropped: IGN LiDAR HD (France) |
| Élancourt — Las colline RVB | esri-pointclouds | ArcGIS Online organisation xSLkUVFsDwlw8OJK | dropped: IGN LiDAR HD (France) |
| Lidar HD IGN Colorisé (colour point cloud) | pointclouds-world | Esri France | dropped: IGN LiDAR HD (France) |
| Lidar_HD_colorisé (colour point cloud) | pointclouds-world | Communauté d'Agglomération de Lens-Liévin | dropped: IGN LiDAR HD (France) |
| Magny-les-Hameaux — Las Golf C LC | esri-pointclouds | ArcGIS Online organisation xSLkUVFsDwlw8OJK | dropped: IGN LiDAR HD (France) |
| Montigny-le-Bretonneux — Las velodrome C LC | esri-pointclouds | ArcGIS Online organisation xSLkUVFsDwlw8OJK | dropped: IGN LiDAR HD (France) |
| Paris_LidarHD (colour point cloud) | pointclouds-world | Esri France | dropped: IGN LiDAR HD (France) |
| Saint-Jean-Poutge — LIDAR HD Colorise | esri-pointclouds | ArcGIS Online organisation VaDb8J3z3Ko22wet | dropped: IGN LiDAR HD (France) |
| Strasbourg IGN LiDAR HD 2022 over Strasbourg, colourised (Potree 2) | photomeshes-world | web search | dropped: IGN LiDAR HD (France) |
| Tergnier — Chauny2026_point_cloud_3857_slpk (colour point cloud) | pointclouds-world | SIG au collège dans l'Aisne | dropped: IGN LiDAR HD (France) |
| Kuldīga — 3D LGIA LiDAR (c4122-41-11) | esri-pointclouds-intensity | Kuldīgas novada pašvaldība | dropped: LGIA lidar (Latvia) |
| Porvoo — LAS MML 0,5 p points (3.4.2008) (colour point cloud) | pointclouds-world | Suomen ympäristökeskus | dropped: NLS Finland laser scanning (MML) |
| Porvoo — LAS MML 5 p points (3.6.2019) (colour point cloud) | pointclouds-world | Suomen ympäristökeskus | dropped: NLS Finland laser scanning (MML) |
| Vantaa — LAS scene PKS | esri-pointclouds-intensity | Esri Finland | dropped: NLS Finland laser scanning (MML) |
| Álora — PNOA 2024 ALORA las | vendor-scans | Centro de Estudios de Materiales y Control de Obra | dropped: PNOA / CNIG lidar (Spain) |
| Carballo — CarballoCostaPNOA10clip, point cloud | esri-pointclouds | AGOL da Internet. Xunta de Galicia | dropped: PNOA / CNIG lidar (Spain) |
| Cuatro Vientos Lidar (colour point cloud) | pointclouds-world | ArcGIS Online organisation egFcIBBFsWTDSf7s | dropped: PNOA / CNIG lidar (Spain) |
| Madrid — PlazaCastilla LAS RPG lasd | esri-pointclouds | Universidad Politécnica de Madrid | dropped: PNOA / CNIG lidar (Spain) |
| PointCloud_Cantabria_IGN (colour point cloud) | pointclouds-world | Map GeoGeeks from Spain | dropped: PNOA / CNIG lidar (Spain) |
| San Lorenzo de El Escorial — Herreria Arbolado LiDAR | esri-pointclouds | Universidad Politécnica de Madrid | dropped: PNOA / CNIG lidar (Spain) |
| Segovia — LAS PNOA 2017 CIDE Segovia lasd | esri-pointclouds | Preventas | dropped: PNOA / CNIG lidar (Spain) |
| Lauterbrunnen — PCL 102100 CH Jungfaujoch RGB, point cloud | restricted-meshes | Esri R&D Center Zurich | dropped: swissSURFACE3D (swisstopo) |
| LIDAR_2018_Bl_swissSURFACE_farbig (colour point cloud) | pointclouds-world | ArcGIS Online organisation haOUndyXIj3FBEsn | dropped: swissSURFACE3D (swisstopo) |
| 3DEP LiDAR Colorized 2013 | pointclouds-world | Nearmap | dropped: USGS 3DEP (United States) |
| AltonILAreaLidar2014 | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Ames — Ames Colorized Lidar NAIP Subset | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Anderson — CEF Eighteen Mile lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Arnold — Calaveras Big Trees State Park Partial, point cloud | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Atlanta — DoravilleSceneLayerPackage, point cloud | esri-pointclouds-intensity | City of Doraville | dropped: USGS 3DEP (United States) |
| Blackville — CU Edisto Point Cloud Data | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Boulder — USGS LiDAR 2013 Boulder CO | vendor-scans | ArcGIS for 3D Cities | dropped: USGS 3DEP (United States) |
| Carmel — HamiltonCountyInSubsetLidar2024bldgonly | esri-pointclouds | ArcGIS Living Atlas Team | dropped: USGS 3DEP (United States) |
| Central — CEF Issaqueena lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Central — CEF Lawrence Chapel lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Central — CEF Todds Creek lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Central — CEF Twelve Mile lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Charlotte — Classified Lines, point cloud | vendor-scans | Esri Imagery Virtual Team | dropped: USGS 3DEP (United States) |
| Clemson — CEF Other lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| CofStCharles2020Lidar2018ImageryColorized | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| ColorizedBlgsRoundRock | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| ColorizedLAS2006 | pointclouds-world | City of Johns Creek, GA | dropped: USGS 3DEP (United States) |
| Dayton — SkiBlueRestortLidarColor | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Denver — MileHigh USGS 3DEP DRCOG 2020 Lidar | vendor-scans | Esri Imagery Virtual Team | dropped: USGS 3DEP (United States) |
| Evansville — EvansvilleINLidar | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Friendswood — LAS Color Friendswood 2018 USGS TNRIS | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Georgetown — Baruch Hobcaw Point Cloud Data | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Glendale — Glendale 2020 Lidar Colorized With 2021 NAIP | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Grafton — PereMarquetteStatePark2021ColorizedLidarUsingNAIP2023 | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| GreaterRedlandsLAScolorizedMercator | vendor-scans | Esri Geo Experience Center | dropped: USGS 3DEP (United States) |
| Grimes — Grimes3DLidar2008 | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Helena — HelenaMT lidar 2012 | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Helena — Part 1 Zoning Audit - Lidar Point Cloud (USGS 2022) | esri-pointclouds-intensity | Local Government | dropped: USGS 3DEP (United States) |
| Homestead — Dosel de manglar en lidar aéreo, río Shark, Everglades | vendor-scans | ArcGIS Online organisation gTVMpnerZFjZtXQb | dropped: USGS 3DEP (United States) |
| Honolulu — oahu usgs lidar | esri-pointclouds-intensity | ArcGIS Online organisation 2cZSk3EXXiOHcbOl | dropped: USGS 3DEP (United States) |
| Indianapolis — SampleLidarIndianapolisMarionCO | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Johns Creek — NAIPLASTrees, point cloud | esri-pointclouds | City of Johns Creek, GA | dropped: USGS 3DEP (United States) |
| LASfromSLPKRaymoreMOColorNAIP | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Lebanon — Map 3D, point cloud | esri-pointclouds-intensity | TN Dept of Environment and Conservation | dropped: USGS 3DEP (United States) |
| Liberty — CEF Liberty lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Nashville — DowntownNashvilleLidar2022 | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| OmahaLAS | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Orlando — Hosted Point Cloud Scene Layer | vendor-scans | Esri Imagery Virtual Team | dropped: USGS 3DEP (United States) |
| Pendleton — CEF Mill lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redding — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Redlands Lidar 2018 USGS colorized with NAIP | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Rochester — Rochester LPC, point cloud | vendor-scans | Esri Imagery Virtual Team | dropped: USGS 3DEP (United States) |
| Saint Louis — LAS USGS LPC MO Saint Louis Lidar 2017 B17colorRoof | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| San Diego — San Diego Mesa College Lidar Data 2014 | esri-pointclouds-intensity | ArcGIS Online organisation KciNm1Iv5DgViAnE | dropped: USGS 3DEP (United States) |
| San Diego — USGS LPC CA SanDiegoQL2 2014 285850 las | esri-pointclouds-intensity | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | dropped: USGS 3DEP (United States) |
| San Diego — USGS PC SanDiego lownoise v2, point cloud | esri-pointclouds-intensity | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | dropped: USGS 3DEP (United States) |
| San Francisco — Golden Gate Bridge south end - USGS 3DEP LiDAR point cloud (ATS  | esri-pointclouds-intensity | ArcGIS Online organisation EvDRLcHhbHG5BnwT | dropped: USGS 3DEP (United States) |
| Savannah — Savannah LAS 2022 | esri-pointclouds-intensity | ArcGIS Living Atlas Team | dropped: USGS 3DEP (United States) |
| Seneca — CEF Fants Grove lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seneca — CEF Keowee lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seneca — CEF Little River lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seneca — CEF Maxwell lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seneca — CEF Pickens lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seneca — CEF Seneca Creek lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Seward — Nebraska LIDAR | esri-pointclouds-intensity | Applications Prototype Lab | dropped: USGS 3DEP (United States) |
| Shasta — RESD LiDAR Viewer | esri-pointclouds-intensity | ArcGIS Online organisation Wln13o3OPeWvoFEw | dropped: USGS 3DEP (United States) |
| Steelville — SteelvilleLASColorizedFromEPT USGS Service, point cloud | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Tampa — Raymond James Stadium Lidar Colorized | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Tiburon — angel island usgs lidar QL1 2018 | vendor-scans | Esri Imagery Virtual Team | dropped: USGS 3DEP (United States) |
| Townville — CEF Coneross lasd | esri-pointclouds-intensity | Clemson University | dropped: USGS 3DEP (United States) |
| Venice — 3DEP Venice Tiles 3857 lasd | esri-pointclouds-intensity | ArcGIS Online organisation liOmVtyPQnsGcqaw | dropped: USGS 3DEP (United States) |
| Wilmington — NJ Sample Lidar Colorized Point Cloud (colour point cloud) | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Yucaipa — USGS LPC CA SoCal Wildfires 2018 LAScolorSubset, point cloud | vendor-scans | ArcGIS Online organisation QCty4ZXRXx9qyVVL | dropped: USGS 3DEP (United States) |
| Canberra — ACT LiDAR Point cloud viewer | esri-pointclouds-intensity | Esri Australia | regional: ACT Elevation Acquisition (Australian Capital Territory) |
| Valongo — LiDAR DGT 2025 VLG | esri-pointclouds | Câmara Municipal de Valongo | regional: DGT LiDAR (Portugal) |
| Barcelona — Barcelona Lidar | esri-pointclouds-intensity | Map GeoGeeks from Spain | regional: ICGC lidar (Catalonia) |
| el Montmell — Marmellar Lidar aereo 2021 ICGC | esri-pointclouds | Universitat Autònoma de Barcelona | regional: ICGC lidar (Catalonia) |
| ICGC Barcelona Eixample / Sagrada Família colour point cloud (Potree 1.7) | restricted-meshes | Institut Cartogràfic i Geològic de Catalunya | regional: ICGC lidar (Catalonia) |
| Pamiatky (colour point cloud) | pointclouds-world | ArcGIS Online organisation xLgsg0kCC5lIjsBX | regional: ZBGIS / ÚGKK lidar (Slovakia) |

</details>

## Round 7: sample data of capture-hardware makers

From the research of 2026-12-26 (`work/hardware-vendors`, git-ignored). 215 entries:

| maker | set | entries | licence class |
|---|---|--:|---|
| Phoenix LiDAR Systems | pointclouds-world | 157 | unknown |
| Wingtra | pointclouds-world | 34 | open |
| Leica Geosystems | vendor-meshes | 22 | restricted |
| RIEGL Laser Measurement Systems | pointclouds-world | 1 | unknown |
| Wingtra | photomeshes-world | 1 | open |

- **Wingtra** (CC BY 4.0, stated on wingtra.com/data-sets): the Triangle Expressway and Uetliberg lidar clouds (Potree 2),
  the Manegg oblique mesh (3D Tiles, 2024-10-07), and a colour lidar cloud of a construction site cut in 32 Potree parts
  (placed near Lafayette, Louisiana, in Louisiana South ftUS; the place is not stated). The ground-only cloud of the
  Triangle Expressway (a class extract) and the 8 clouds of WingtraCLOUD shares (temporary credentials) are left out.
- **Phoenix LiDAR Systems** (no licence stated): 19 sample clouds, 19 scenes, each of its Potree parts an entry
  (same `project` and `scene`, so they group): 157 entries. The Sandy Creek post-flood cloud (RANGER-U240, the page says
  "We're making this dataset publicly available") is a candidate for `disasters`: in pointclouds-world for now.
- **RIEGL** (no licence stated): the VZ-600i kinematic scan of the Hallstatt area (2025, I3S); its Q1560 layer duplicates
  one already in the sets and is not added.
- **Leica Geosystems** (demo terms, "AS IS"): the CityMapper-2 meshes of Munich (2020), New York (2021) and Tokyo (2023,
  20 tilesets), in vendor-meshes, through /proxy: the bucket answers only with the Referer of Leica's sample viewer and
  sends no CORS (HOST_HEADERS in proxy-live.js, proxy-host-headers.test.js).
- **XGRIDS**: its 24 LCC2 scenes are zips of an LCC2 tree (the manifest and `data/3dgs/*.sog`, deflated); lcc2-live
  reads a `*.lcc2` manifest at its own address and does not open zips, so none is added.
- **GeoSLAM** (now FARO): its sample viewers were Potree pages on samples.geoslam.com (archived in 2023); the host no
  longer resolves and geoslam.com redirects to FARO. No public sample found; nothing added.

## Rounds 6 to 1, as round6.mjs wrote them on 2026-12-26

Written by `round6.mjs`. Round 6 starts from the sets and lists of commit 381ac609 (round 5).

- `disasters.json`: a new set, 234 entries; their moves are in `moves.jsonl` (`to: "disasters"`, round 6).
- `drops.jsonl`, `regional.jsonl`: round 6's rows carry `round: 6`.

## Round 6: regional

- PG&E Diablo Canyon / San Simeon coast 2013 lidar — NOAA Digital Coast colour EPT (pointclouds-world): PG&E’s 2013 lidar of the San Luis Obispo coast (Diablo Canyon to San Simeon, 125 km long, about 12 points/m² counted): too coarse for its extent (the owner’s decision, round 6)

Liechtenstein's national lidar (about 21 points/m²) stays unflagged.

## Round 6: disasters

FEMA's 240 entries are Civil Air Patrol flights after a disaster, processed with Site Scan for
ArcGIS: photogrammetric point clouds and meshes (RGB, no lidar intensity). Each item names its mission in its summary
("produced by Site Scan during CAP_-_Hur_Ian_Sept_2022"); `fema-missions.jsonl` keeps that name and the item's
creation date, and each entry of `disasters.json` has an `event`: its name and date (the event's month, or day), and the
mission. The entries keep their licence text, a US federal government work (public domain in the United States),
so `disasters` is listed with the open sets: `open` and `world` take them (licence classes: open 234).

| event | date | mission | point clouds | meshes | moved from |
|---|---|---|--:|--:|---|
| Nashville tornado | 2020-03-03 | – | 0 | 1 | photomeshes-world 1 |
| Dixie Fire burn area (the fire of 2021, flown in July 2022) | 2021-07 | CAP_-_Testing_CA | 12 | 8 | esri-pointclouds 12, photomeshes-world 8 |
| Polk County tornado (Livingston, Texas) | 2022 | Polk_County_Tornado | 1 | 1 | esri-pointclouds 1, esri-sites 1 |
| Eastern Kentucky floods | 2022-07 | CAP_-_KY_Flooding_July_2022 | 37 | 0 | esri-pointclouds 36, pointclouds-world 1 |
| Hurricane Fiona (Puerto Rico) | 2022-09 | CAP_-_TS_Fiona_Sept_2022 | 24 | 0 | pointclouds-world 18, esri-pointclouds 6 |
| Hurricane Ian (Florida) | 2022-09 | CAP_-_Hur_Ian_Sept_2022 | 69 | 0 | esri-pointclouds 48, pointclouds-world 21 |
| Hurricane Nicole (Florida) | 2022-11 | CAP_-_TS_Nicole_Nov_2022 | 2 | 0 | esri-pointclouds 2 |
| California winter storms and floods | 2023-01 | CAP_-_CA_Storms_Jan_2023 | 22 | 0 | esri-pointclouds 11, pointclouds-world 11 |
| PEMA river survey, Pennsylvania (a training flight) | 2023-05 | CAP_-_Training | 2 | 0 | pointclouds-world 2 |
| Maui wildfires | 2023-08 | CAP_-_HI_Wildfires_Aug_2023 | 1 | 0 | pointclouds-world 1 |
| Pennsylvania storms (York and Lancaster counties) | 2023-08 | CAP_-_PA_Storms_Aug_2023 | 6 | 0 | esri-pointclouds 6 |
| Tropical Storm Hilary (Coachella Valley) | 2023-08 | CAP_-_Hur_Hilary_Aug_2023 | 1 | 0 | esri-pointclouds 1 |
| Hurricane Lee (Puerto Rico and St Croix, before landfall) | 2023-09 | CAP_-_Hur_Lee_Sep_2023 | 21 | 0 | pointclouds-world 15, esri-pointclouds 6 |
| Tornadoes of 26–28 April 2024 (Nebraska, Iowa, Oklahoma) | 2024-04 | CAP_-_Spring_Storms_2024 | 13 | 0 | esri-pointclouds 9, pointclouds-world 3, esri-pointclouds-intensity 1 |
| Southeast Texas floods (San Jacinto River, Lake Houston) | 2024-05 | CAP_-_Spring_Storms_2024 | 10 | 0 | esri-pointclouds 6, pointclouds-world 4 |
| Bartlesville and Barnsdall tornado (Oklahoma) | 2024-05-06 | CAP_-_Spring_Storms_2024 | 3 | 0 | pointclouds-world 2, esri-pointclouds 1 |

Dropped, 6 tests:

- Vacaville — Test 1733 Images Part 1-3D Mesh SLPK (photomeshes-world): FEMA: a test flight (“Test 1733 Images”, Vacaville) in the mission CAP_-_Testing_CA, not an event (round 6)
- Vacaville — Test 1733 Images Part 2-3D Mesh SLPK (photomeshes-world): FEMA: a test flight (“Test 1733 Images”, Vacaville) in the mission CAP_-_Testing_CA, not an event (round 6)
- Vacaville — Test 1733 Images-3D Mesh SLPK (photomeshes-world): FEMA: a test flight (“Test 1733 Images”, Vacaville) in the mission CAP_-_Testing_CA, not an event (round 6)
- Marengo — GoPro Hi Res Test Point Cloud (esri-pointclouds): FEMA: a camera test (“GoPro Hi Res Test”) in the mission CAP_-_Training, not an event (round 6)
- Vacaville — Test 1733 Images Part 1-Point Cloud (esri-pointclouds): FEMA: a test flight (“Test 1733 Images”, Vacaville) in the mission CAP_-_Testing_CA, not an event (round 6)
- Vacaville — Test 1733 Images Part 2-Point Cloud (esri-pointclouds): FEMA: a test flight (“Test 1733 Images”, Vacaville) in the mission CAP_-_Testing_CA, not an event (round 6)

The Dixie Fire burn area was flown in the mission "CAP_-_Testing_CA" and the PEMA river survey in "CAP_-_Training",
but both cover a real area and stay. Livingston's "Rocky Creek" layers are the mission "Polk_County_Tornado", not a
test: they stay.

## Rounds 5 to 1, as round5.mjs wrote them on 2026-12-26

Written by `round5.mjs`. Round 5 starts from the sets and lists of commit ffcd2573 (round 4).

- `regional.jsonl`: the 39 entries that stay `regional`, each with its reason (round 4's list of 629 is in ffcd2573).
- `drops.jsonl`, `moves.jsonl`, `licence-changes.jsonl`: round 5's rows carry `round: 5`.

## Round 5: regional lidar, narrower

The owner keeps town-, city- and county-wide lidar in `open` and `world`: it is the kind of data the sets are for.
`regional` stays only on national or state-wide programmes and on region-wide surveys that are coarse; a region-wide
survey that is dense (about 10 points/m² or more, or 30 cm GSD and finer) stays unflagged. Densities are points counted
(an EPT's `points`, the sum of an I3S layer's node pages) over the baked footprint.

39 stay flagged: pointclouds-world 18, vendor-scans 18, esri-pointclouds-intensity 2, esri-pointclouds 1.

| entry | set | licence | why |
|---|---|---|---|
| Miami — NOAA NGS Topobathy Lidar Hurricane Irma | vendor-scans | restricted | NOAA NGS’s post-Hurricane Irma topobathymetric lidar of the Florida coast (686 km long, 79,000 km²) |
| Kent County — Delaware Lidar Colorized | esri-pointclouds | unknown | Delaware’s statewide lidar (6,500 km², about the whole state), colourised |
| Portland metro (Oregon Lidar Consortium 2014) — NOAA Digital Coast col | pointclouds-world | open | the Oregon Lidar Consortium’s 2014 survey of the Portland metro counties (10,200 km², 6.3 points/m² counted) |
| CLSS national LiDAR 2023 central Slovenia (Ljubljana) (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Punktmoln (colour point cloud) | pointclouds-world | unknown | a 137 km cut of the national lidar (1,580 km²) |
| Yakima / Benton counties 2015 lidar (Tri-Cities) — NOAA Digital Coast  | pointclouds-world | open | a two-county survey (Yakima and Benton, 4,000 km², 2.2 points/m² counted) |
| Western Connecticut Lidar Colorized | pointclouds-world | open | Connecticut’s statewide lidar, half of the state (about 7,000 km²), colourised with NAIP |
| Roggel — Puntenwolk (Point cloud) - Limburg | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Dongjum — Puntenwolk (Point cloud) - Friesland | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| CLSS national LiDAR 2024 Celje region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Eastern Connecticut Lidar Colorized | pointclouds-world | open | Connecticut’s statewide lidar, half of the state (about 7,000 km²), colourised with NAIP |
| Bronckhorst — Puntenwolk (Point cloud) - Gelderland (Oost) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Lidar Point Cloud 2023 Stirling and Argyll (colour point cloud) | pointclouds-world | open | Forestry and Land Scotland’s region-wide forest lidar (Galloway 3,800 km²; Stirling and Argyll 4,200 km²) |
| Nieuw-Beijerland — Puntenwolk (Point cloud) - Zuid-Holland (Zuid) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Dalfsen — Puntenwolk (Point cloud) - Overijssel | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Bizkaia PNOA 2024 colour LiDAR point cloud (province-wide) | pointclouds-world | open | a province-wide block of the national PNOA lidar (Bizkaia, 3,600 km²) |
| Hollands Kroon — Puntenwolk (Point cloud) - Noord-Holland (Noord) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Doorn — Puntenwolk (Point cloud) - Gelderland (West) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| CLSS national LiDAR 2024 Maribor region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| CLSS national LiDAR 2025 Jesenice / Kranj region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Galloway colour LiDAR 2022 (Forestry and Land Scotland) | pointclouds-world | open | Forestry and Land Scotland’s region-wide forest lidar (Galloway 3,800 km²; Stirling and Argyll 4,200 km²) |
| Helmond — Puntenwolk (Point cloud) - Noord-Brabant (Oost) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Breda — Puntenwolk (Point cloud) - Noord-Brabant (West) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Lelystad — Puntenwolk (Point cloud) - Flevoland | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Midlaren — Puntenwolk (Point cloud) - Groningen | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Hijken — Puntenwolk (Point cloud) - Drenthe | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| CLSS national LiDAR 2024 Murska Sobota region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Katwijk — Puntenwolk (Point cloud) - Zuid-Holland (Noord) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Goes — Puntenwolk (Point cloud) - Zeeland | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Utrecht — Puntenwolk (Point cloud) - Utrecht | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Amsterdam Zuidoost — Puntenwolk (Point cloud) - Noord-Holland (Zuid) | vendor-scans | restricted | AHN4, the national height model, of a whole province or half of one (1,700 to 6,900 km²) |
| Grenada_Lidar_Colorized | vendor-scans | restricted | the national lidar of Grenada (1,160 km², the whole country), colourised |
| CLSS national LiDAR 2025 Koper / coast (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| CLSS national LiDAR 2025 Nova Gorica region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Basse-Banio — Topographic data, point cloud | esri-pointclouds-intensity | unknown | a region-wide topographic point cloud at 0.01 points/m² (counted; 500 to 700 km²) |
| Basse-Banio — lidardata | esri-pointclouds-intensity | unknown | a region-wide topographic point cloud at 0.01 points/m² (counted; 500 to 700 km²) |
| CLSS national LiDAR 2025 Postojna region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| CLSS national LiDAR 2024 Slovenj Gradec / Velenje region (colour EPT) | pointclouds-world | unknown | Slovenia’s national cyclical lidar (CLSS), one region of the country (1,500 to 11,500 km²); its bucket gave no point count |
| Northern Ireland coastal colour LiDAR (DAERA 3D Coastal Survey) | pointclouds-world | open | DAERA’s 2021 Northern Ireland 3D Coastal Survey, the coast of the whole province |

Unflagged: 589 (back in `open` or `licence-unknown`, and `world`), by publisher and round 4's reason:

| publisher | entries | round 4's reason |
|---|--:|---|
| Tokyo Metropolitan Government | 62 | Tokyo’s aerial LP / DSM point cloud of a whole ward, city or island group |
| Maa- ja Ruumiamet | 38 | the Estonian Land Board’s lidar of a whole town |
| ArcGIS Online organisation QCty4ZXRXx9qyVVL | 37 | USGS 3DEP, state or county lidar over a city, county or state, colourised with NAIP |
| Shizuoka Prefecture | 36 | Shizuoka Prefecture’s aerial LP point cloud of a whole municipality |
| ArcGIS Online organisation qJpn8feEWHB40aWm | 30 | tiles of Tennessee’s statewide 3DEP lidar |
| ArcGIS for 3D Cities | 14 | city, county or state lidar (Esri’s 3D Cities samples) |
| AGOL da Internet. Xunta de Galicia | 13 | the national PNOA lidar over a whole Galician municipality |
| ArcGIS Living Atlas Team | 13 | USGS 3DEP or city lidar over a city, often colourised with NAIP |
| Chesapeake Geoplatform | 11 | county lidar of Maryland, colourised |
| Esri France | 9 | city lidar or IGN LiDAR HD over a town or district |
| Esri Imagery Virtual Team | 9 | state, county, city or national lidar (or an aerial-image point cloud programme) over a town or region |
| ArcGIS Online organisation JyR2jgR19XqB8f86 | 6 | Sundbyberg’s 2021 city lidar, one tile |
| ArcGIS Online organisation yDJ0v2H03rmzNPRm | 6 | the national lidar (DGT) over a municipality or a mountain range |
| Auckland Council | 6 | Auckland’s regional lidar (post-cyclone survey, or a catchment of the Making Space for Water programme) |
| Riga City Council | 6 | Riga’s 2022 city-wide lidar, or a class of it over the whole city (wires, bridges, trees, rails) |
| web search (agentB) | 6 | a metropolis-wide lidar campaign (Strasbourg, Lille MEL, IGN LiDAR HD) |
| Yamanashi Prefecture | 6 | Yamanashi Prefecture’s aerial point cloud of a whole district |
| ArcGIS Online organisation POWnQ9B55SeBoOXX | 5 | county lidar of the Mississippi coast |
| Eagle Labs | 5 | a city or district lidar (LINZ) |
| Esri UK | 5 | an Environment Agency national lidar tile |
| ESRI | 5 | county, city or regional lidar |
| Ishikawa Prefecture | 5 | Ishikawa Prefecture’s aerial point cloud of a quarter of the Noto peninsula (2024 earthquake) |
| QSpatial Live | 5 | Queensland’s state lidar programme or Norfolk Island’s 2019 lidar |
| 埼玉県GIS（地理情報システム） | 5 | Saitama Prefecture’s point cloud of a whole public-works office district |
| Digitaler Kartenschrank der Kreisverwaltung Steinfurt | 4 | Kreis Steinfurt’s state lidar (3D-Messdaten), a quarter of the county |
| Esri Finland | 4 | city or national (MML) lidar of a Helsinki, Vantaa or Turku district |
| NV5 Geospatial | 4 | aerial lidar over a city (a vendor’s sample of a city-wide flight) |
| Starostwo Powiatowe w Bieruniu (powiat bieruńsko-lędziński), | 4 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| ArcGIS Online | 3 | DAERA |
| ArcGIS Online organisation dHLrEJQfLlM9z669 | 3 | Greater Sudbury’s or a town’s lidar |
| ArcGIS Online organisation JmSyAMvJJkgxqun6 | 3 | AHN, the national height model, of a city, a town or a province |
| ArcGIS Online organisation tIXNvLw6bzMyLMS6 | 3 | county or city lidar |
| ArcGIS Online organisation toXrrFSpKBY8ezFk | 3 | New York City’s 2017 topobathymetric lidar |
| Dąbrowa Górnicza (ObliView by MGGP Aero, dabrowa.obliview.co | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Esri Israel (Systematics) | 3 | a city lidar |
| Esri Professional Services | 3 | a cut of city or state lidar |
| Eurometropole de Strasbourg | 3 | the Eurométropole’s lidar campaign |
| Map GeoGeeks from Spain | 3 | PNOA or ICGC lidar over a city or district |
| Servicios Profesionales - Esri España | 3 | PNOA lidar over a town or city |
| Sopot municipality (ObliView by MGGP Aero, drzewa.um.sopot.p | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Tarnów municipality (ObliView by MGGP Aero, tarnow.obliview. | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Urząd Miasta Łodzi / MODGiK (ObliView by MGGP Aero, ortofoto | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| ArcGIS Online organisation J0VYkvbZzcFWJuHZ | 2 | Angers’ airborne lidar (ENGIE / SIRADE) over the agglomeration or a town |
| ArcGIS Online organisation ovkpN2TevleeKZGq | 2 | Vilnius noise mapping on the city lidar (10 km) |
| ArcGIS Online organisation qr14biwnHA6Vis6l | 2 | county lidar (Brazos, Hidalgo) |
| ArcGIS Online organisation xROkCQEi8L0c2OhI | 2 | a PNOA lidar coverage cut |
| Canterbury Regional Council | 2 | Canterbury’s regional lidar |
| City of Johns Creek, GA | 2 | the 2006 USGS lidar over the whole city |
| City of Lewisville, Texas | 2 | the city-wide lidar |
| Clemson University | 2 | 3DEP lidar over a county area or a city |
| Dinoco | 2 | Sonoma County’s lidar |
| Eagle Technology Group Ltd | 2 | Christchurch or Auckland city lidar |
| Esri Australia | 2 | the ACT Government’s lidar or a shire’s lidar |
| Esri Ocean and Coastal Environments | 2 | city or regional lidar (Charleston 2017, Norfolk 2013) |
| Esri Portugal | 2 | Lisbon’s city lidar over a district |
| Esri Schweiz | 2 | the canton of Lucerne’s lidar |
| ETH Group of Researchers using GIS | 2 | building points from swisstopo lidar over Baden |
| Gdynia municipality (ObliView by MGGP Aero, gdynia.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Järvenpään kaupunki | 2 | Järvenpää’s city-wide lidar |
| Jaworzno (ObliView by MGGP Aero, jaworzno.obliview.com) | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Krosno municipality (ObliView by MGGP Aero, krosno.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Kuldīgas novada pašvaldība | 2 | Kuldīga town lidar (LGIA national lidar) |
| Learning Services | 2 | a cut of Liverpool’s lidar |
| Miasto Wrocław / Wrocławski SIP (ObliView by MGGP Aero, geop | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Ordnance Survey | 2 | the Isle of Wight 2023 lidar |
| Preventas | 2 | PNOA lidar over a city or district |
| Shetland Islands Council | 2 | a national lidar grid tile (Shetland) |
| Šiaulių miesto savivaldybės administracija | 2 | Šiauliai’s city-wide point cloud |
| SIG au collège dans l'Aisne | 2 | IGN LiDAR HD over a town |
| St. Lucie GIS | 2 | St. Lucie County’s lidar |
| Suomen ympäristökeskus | 2 | a pilot area of the national laser scanning (MML) |
| Zabrze municipality (ObliView by MGGP Aero, zabrze.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Zintegrowana Platforma GIS - Gmina Miejska Kraków | 2 | Kraków’s city-wide vegetation from lidar |
| Aeres Hogeschool | 1 | AHN over Almere |
| Aero Asahi (now Aero Toyota) via G空間情報センター (geospatial.jp),  | 1 | an aerial DSM point cloud of the Tokyo area (35 km) |
| Ajuntament de Viladecans | 1 | PNOA lidar (CNIG) over the whole municipality |
| Amt fur Geoinformation Basel-Landschaft | 1 | the canton’s 2024 lidar |
| Applications Prototype Lab | 1 | USGS lidar over Nebraska |
| ARCDATA PRAHA, s.r.o. | 1 | the national lidar (DMR 5G) over Český Krumlov |
| ArcGIS Online organisation 171vCw7NR5jYTBTn | 1 | Kerava’s city-wide tree points from lidar |
| ArcGIS Online organisation 1RToiBhg7YoTfrIn | 1 | lidar of the whole town of Opatija |
| ArcGIS Online organisation 2cZSk3EXXiOHcbOl | 1 | USGS lidar of Oahu |
| ArcGIS Online organisation 3fMQgQDIg4Dc9GWw | 1 | the canton’s lidar over Dübendorf |
| ArcGIS Online organisation 520b4GkOJe5ULZkx | 1 | Sonoma County’s lidar |
| ArcGIS Online organisation 6BlpNMAIwm2EjKih | 1 | the canton of Zug’s 2022 lidar |
| ArcGIS Online organisation 6Miy5NqQWjMYTGFY | 1 | city lidar |
| ArcGIS Online organisation 7cCya5lpv5CmFJHv | 1 | Environment Agency lidar over Cambridge |
| ArcGIS Online organisation 9nrie6KNVyjacEqa | 1 | a tile of Auckland’s 2016 lidar |
| ArcGIS Online organisation cDXczVv5LUqant4Y | 1 | trees from Montréal’s lidar over a borough |
| ArcGIS Online organisation dZfTTPDQrvxsReNS | 1 | lidar of a whole town |
| ArcGIS Online organisation egFcIBBFsWTDSf7s | 1 | PNOA lidar over a district |
| ArcGIS Online organisation haOUndyXIj3FBEsn | 1 | swisstopo’s swissSURFACE3D lidar |
| ArcGIS Online organisation hQoYDJEEJMaPw8Sy | 1 | a cut of Cardiff’s lidar |
| ArcGIS Online organisation JhhmtY9jrMLorbTM | 1 | Gdańsk’s city-wide high vegetation from lidar |
| ArcGIS Online organisation jP5KLSFjBvdbYoEB | 1 | a 6 km cut of Amsterdam’s lidar (AHN) |
| ArcGIS Online organisation liOmVtyPQnsGcqaw | 1 | 3DEP lidar over the town |
| ArcGIS Online organisation MhhE5pgCPypps4To | 1 | city lidar |
| ArcGIS Online organisation pmcEyn9tLWCoX7Dm | 1 | USGS lidar over San Diego |
| ArcGIS Online organisation pvrrGGMSSoWUOT1t | 1 | PNOA lidar over a whole village and its land |
| ArcGIS Online organisation QCty4ZXRXx9qyVVL (keyword: colori | 1 | USGS 3DEP, state or county lidar over a city, county or state, colourised with NAIP |
| ArcGIS Online organisation QxGTAUmoi22q4Zqr | 1 | Turku’s 2021 city laser scanning of a district |
| ArcGIS Online organisation SNEyrFWxwaiwo1KQ | 1 | a tile of Iowa’s state lidar |
| ArcGIS Online organisation TUZOXGJ0VXTtmQu3 | 1 | NSW state lidar over the Liverpool CBD |
| ArcGIS Online organisation wdgKFvvZvYZ3Biji | 1 | the Queenstown lidar over the town |
| ArcGIS Online organisation wDLeIqfs18hKdUWd | 1 | state lidar over the Lumbee river basin (60 km) |
| ArcGIS Online organisation wqgvFuY8FlZhOIIy | 1 | regional lidar (47 km) |
| ArcGIS Online organisation X0F61mwMtC5icsku | 1 | the region’s lidar (9 km) |
| ArcGIS Online organisation xLgsg0kCC5lIjsBX | 1 | Bratislava’s lidar (16 km) |
| ArcGIS Online organisation xSLkUVFsDwlw8OJK | 1 | IGN LiDAR HD over a Paris arrondissement |
| ArcGIS Online organisation xYjDUN35YwdCEcMm | 1 | a county surface model (14 km) |
| ArcGIS Online organisation ydGDX0vDnOdIEchQ | 1 | Wellington’s lidar |
| ArcGIS Tutorials | 1 | AHN over Rotterdam’s city centre |
| Arizona State University | 1 | city lidar of the Tempe urban core |
| Ayuntamiento de Toledo | 1 | the city’s lidar (33 km) |
| Binghamton University Web Mapping | 1 | lidar of a whole town |
| Bluesky International Limited | 1 | aerial lidar of Bristol |
| Brøndby Kommune | 1 | the national lidar (Danish height model) over a district |
| Câmara Municipal de Valongo | 1 | the national lidar (DGT 2025) over the whole municipality |
| Centro de Estudios de Materiales y Control de Obra | 1 | PNOA lidar over a town |
| Chrzanów municipality (ObliView by MGGP Aero, chrzanow.obliv | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| City of Akron GIS | 1 | county lidar (8 km) |
| City of Aspen GIS AGOL | 1 | the city’s lidar |
| City of Cambridge | 1 | tree points from the city-wide lidar |
| City of Doraville | 1 | the 2018 USGS 3DEP statewide lidar of Georgia over the city |
| City of Fairfield, CA | 1 | city-wide lidar (vegetation) |
| City of Launceston | 1 | Launceston’s 2013 city lidar |
| City of Rocky Mount NC | 1 | lidar over the whole city |
| City of Salem, Oregon | 1 | the Oregon Lidar Consortium’s 2023 Willamette lidar |
| Communauté d'Agglomération de Lens-Liévin | 1 | IGN LiDAR HD over the agglomeration |
| Concello de Vigo | 1 | PNOA lidar over the whole city |
| Dijon métropole | 1 | Dijon métropole’s lidar |
| East Carolina University | 1 | QL2 state lidar over Greenville |
| Environment Agency | 1 | Environment Agency lidar over London |
| Esri Geo Experience Center | 1 | USGS 2018 lidar over greater Redlands |
| Esri Hydrographic Office | 1 | Seattle’s city-wide lidar |
| Esri Imagery Virtual Team | 1 | Bavaria’s state lidar over a village |
| Esri Ireland | 1 | a cut of Belfast’s lidar |
| Esri JSAPI | 1 | regional lidar of Barnegat Bay |
| Esri Milano | 1 | the comune of Milan’s 2024 lidar |
| Esri Nederland | 1 | AHN, the national height model, of a whole province or city |
| Esri R&D Center Zurich | 1 | Helsinki’s city lidar of a district |
| Esri Sverige | 1 | Lantmäteriet’s national lidar (NNH) |
| Esri-Net GmbH | 1 | state lidar over Leichlingen |
| Fairfax County GIS | 1 | Fairfax County’s 2022 lidar |
| Fredrikstad kommune | 1 | tree points from the national lidar over a whole municipality |
| GDi Online Zagreb | 1 | lidar of the whole town of Zaprešić |
| Gliwice municipality (ObliView by MGGP Aero, zdjeciaukosne.g | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Grand Belfort | 1 | vegetation from lidar over the whole city |
| HDR ArcGIS Online | 1 | Kansas City’s lidar |
| Indiana ArcGIS Online (INGOV) | 1 | Indianapolis’s 2016 city lidar |
| Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | 1 | four municipalities’ lidar (58 km) |
| Klaipėdos miesto savivaldybės administracija | 1 | Klaipėda’s city-wide point cloud |
| Kołobrzeg (embedded on gis.kolobrzeg.pl) (ObliView by MGGP A | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Kreis Lippe | 1 | state lidar over the whole of Detmold |
| KyGovMaps | 1 | Kentucky’s 2019 leaf-off lidar of south-east Kentucky |
| Leszno municipality (ObliView by MGGP Aero, dane3d.leszno.pl | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Liechtensteinische Landesverwaltung, Amt fuer Tiefbau und Ge | 1 | Liechtenstein’s national lidar |
| Liechtensteinische Landesverwaltung | 1 | Liechtenstein’s national lidar |
| Local Government | 1 | the 2022 USGS 3DEP lidar over the Helena valley |
| LUC | 1 | Scotland’s public lidar (remotesensingdata.gov.scot) over a district |
| Merri-bek City Council (old) | 1 | the council’s aerial lidar of the whole city |
| Město Český Krumlov | 1 | the town’s 2022 laser scanning |
| Metropole Europeenne de Lille | 1 | Lille MEL’s SCoT lidar campaign |
| Miasto Poznań / GEOPOZ (sip.poznan.pl model3d, VC Map) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Miasto Rzeszów (ObliView by MGGP Aero, open-obliview) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Miasto Żory (ObliView by MGGP Aero) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Montclair State University | 1 | Jersey City’s lidar |
| National Emergency Management Agency | 1 | lidar of the whole town of Lismore |
| Nearmap | 1 | 3DEP lidar of a town, colourised |
| NOAA Office for Coastal Management (DAV id 3652) | 1 | a NOAA Digital Coast lidar data set (county or regional) |
| NOAA Office for Coastal Management (DAV id 4703) | 1 | a NOAA Digital Coast lidar data set (county or regional) |
| NOAA Office for Coastal Management (DAV id 8382) | 1 | a NOAA Digital Coast lidar data set (county or regional) |
| North Carolina State University | 1 | state lidar over the town |
| not stated (owner Tromsø kommune) | 1 | Tromsø’s municipal lidar, trees over the whole city |
| PODGiK Poznań / MESIP, produced by MGGP Aero | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Prefeitura de São Paulo (GeoSampa) / M3DC | 1 | São Paulo’s city-wide 2017 lidar |
| Queenstown Lakes District Council ArcGIS Enterprise (gis.qld | 1 | the Whakatipu basin lidar |
| Radom municipality (ObliView by MGGP Aero, radom.obliview.co | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Riga City Council / LĢIA | 1 | Riga’s 2022 city-wide lidar, or a class of it over the whole city (wires, bridges, trees, rails) |
| RMIT University | 1 | regional lidar of the Central Highlands (38 km) |
| Rybnik municipality (ObliView by MGGP Aero, rybnik.obliview. | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| SIG - urbalyon | 1 | the metropolis’s lidar over a town (vegetation) |
| SIG du Cotentin | 1 | a DSM point cloud of the whole agglomeration from its 2021 aerial photographs |
| Spatial Sciences Institute | 1 | a cut of the city’s lidar |
| Stadt Heidelberg (LGL BW data) | 1 | the state survey’s aerial point cloud of the old town |
| Stadt Karlsruhe | 1 | the city’s aerial-image point cloud of all Karlsruhe |
| Stalowa Wola municipality (ObliView by MGGP Aero, stalowawol | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |
| Système d'Information du Territoire à Genève | 1 | the canton of Geneva’s 2019 lidar (SITG) |
| Tallinn | 1 | the Estonian Land Board’s lidar of a whole town |
| The Evergreen State College (TESC) | 1 | Baltimore’s 2008 city lidar |
| TN Dept of Environment and Conservation | 1 | 3DEP lidar over a town |
| Town of Blackfalds | 1 | the town’s lidar |
| Tromsø kommune | 1 | Tromsø’s municipal lidar, trees over the whole city |
| Tyréns ArcGIS Online | 1 | noise levels on Stockholm’s lidar (24 km) |
| University of Maryland | 1 | building points of Christchurch’s 2019 city lidar |
| University of South Florida GIS | 1 | a tile of the water district’s county lidar |
| UWE Spatial | 1 | aerial lidar of Bristol |
| Western Illinois University | 1 | county lidar |
| Złotów (ObliView by MGGP Aero, zlotow.obliview.com) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign |

Kept unflagged though region-wide, being dense or not a programme block: Liechtenstein's national lidar (2018/2019
and 2024, about 21 points/m² counted, 275 km²), the PG&E Diablo Canyon / San Simeon coast survey (11.6 points/m²), the
Sonoma County survey (7.8 points/m², one county), Ishikawa's colour point clouds of the Noto peninsula (2024
earthquake), the Golden Gate 2010 lidar and Canterbury's Ashburton survey (one area each, density not readable).

## Round 5: Madrid's strips of lidar tiles

4 dropped: point clouds cut from the city's lidar by UTM kilometre blocks, extracts like the class extracts
the earlier rounds dropped.

- 11_440_4476_441_4465 (colour point cloud) (pointclouds-world, 30 km)
- 10_439_4486_440_4475 (colour point cloud) (pointclouds-world, 29.9 km)
- 02_431_4472_433_4471 (colour point cloud) (pointclouds-world, 20.8 km)
- Madrid — 438 4474 439 4474 444 4470, point cloud (esri-pointclouds, 7.1 km)

## Round 5: Capelle aan den IJssel

- Capelle Aan Den Ijssel — points slpk capelle, point cloud: esri-pointclouds-intensity → restricted-meshes

Its item states no licence; the municipality's mesh item (in `restricted-meshes` since round 1) says "Alle rechten
voorbehouden. Commercieel hergebruik … is niet toegestaan". Moved by the owner's decision, as Utrecht's mesh was in
round 2.

## Round 5: FEMA's event point clouds and Houston's complete_WSL layers (not flagged; for the owner)

FEMA publishes 240 of the entries (227 point clouds, 13 meshes) on ArcGIS Online, made with Site Scan for ArcGIS (the tag of 239 of them) from aerial imagery after a disaster; their items carry no description. Of the 227 point clouds whose layer was read, 223 carry RGB and no intensity (photogrammetric, not lidar). Events are inferred from the layers' names, places and creation dates (only Hurricane Lee, the Dixie Fire, Maui and the Nashville and Bartlesville tornadoes are named in the layers); dates are the items' creation dates (the flights are a few days earlier). Densities are the points of the layer's node pages over its baked footprint (198 layers counted in full: median 3.0 points/m²).

| event | point clouds | meshes | created | area (km²) | median density (points/m²) | sets |
|---|--:|--:|---|--:|--:|---|
| Hurricane Ian, September 2022 (central Florida; St Johns River flooding into November) | 70 | 0 | 2022-10-06 to 2022-11-17 | 1,310 | 2.6 | esri-pointclouds 50, pointclouds-world 20 |
| Eastern Kentucky floods, July 2022 | 37 | 0 | 2022-08-04 to 2022-09-21 | 996 | 3.2 | esri-pointclouds 36, pointclouds-world 1 |
| Hurricane Fiona, September 2022 (Puerto Rico) | 24 | 0 | 2022-09-22 to 2022-09-29 | 541 | 3.4 | esri-pointclouds 6, pointclouds-world 18 |
| California winter storms and floods, January 2023 | 22 | 0 | 2023-01-15 to 2023-02-02 | 1,073 | 11.2 | esri-pointclouds 11, pointclouds-world 11 |
| Hurricane Lee, September 2023 (pre-landfall, Puerto Rico and St Croix) | 21 | 0 | 2024-01-02 to 2024-01-03 | 577 | 3.4 | esri-pointclouds 6, pointclouds-world 15 |
| Dixie Fire, 2021 (Plumas County, California) | 12 | 8 | 2022-07-13 to 2022-07-25 | 537 | 3.1 | esri-pointclouds 12, photomeshes-world 8 |
| Tornadoes of 26–28 April 2024 (Elkhorn and Omaha, Nebraska–Iowa; Marietta, Sulphur, Holdenville, Oklahoma) | 13 | 0 | 2024-05-02 to 2024-05-05 | 514 | 2.6 | esri-pointclouds-intensity 1, esri-pointclouds 9, pointclouds-world 3 |
| Southeast Texas floods, May 2024 (San Jacinto River, Lake Houston area) | 10 | 0 | 2024-05-13 | 349 | 2.8 | esri-pointclouds 6, pointclouds-world 4 |
| Tests (Vacaville "Test 1733 Images", a GoPro test, Livingston TX) | 4 | 4 | 2022-06-09 to 2023-01-15 | 158 | 8.6 | esri-pointclouds 4, esri-sites 1, photomeshes-world 3 |
| York and Lancaster counties, Pennsylvania, August 2023 (event not named) | 6 | 0 | 2023-08-10 to 2023-08-13 | 313 | 3.1 | esri-pointclouds 6 |
| Tornado of 6 May 2024 (Bartlesville and Barnsdall, Oklahoma) | 3 | 0 | 2024-05-10 | 73 | 3.1 | esri-pointclouds 1, pointclouds-world 2 |
| Pennsylvania river survey (PEMA), May 2023 | 2 | 0 | 2023-05-19 | 105 | 2.8 | pointclouds-world 2 |
| Tropical Storm Hilary, August 2023 (Coachella Valley) | 1 | 0 | 2023-08-24 | 69 | 1.9 | esri-pointclouds 1 |
| Nashville tornado, March 2020 | 0 | 1 | 2020-06-17 | 14 | – | photomeshes-world 1 |
| Sanford, Florida, May 2023 (event not named) | 1 | 0 | 2023-05-17 | 51 | 1.2 | pointclouds-world 1 |
| Maui wildfires, August 2023 | 1 | 0 | 2023-08-10 | 134 | 0.9 | pointclouds-world 1 |
| all | 227 | 13 | | 6,813 | 3.0 | |

Houston: the 8 `complete_WSL` layers (1, 2, 4, 6 to 10; no 3, no 5) of City of Houston GIS, published together on 2022-01-19, are colourised airborne lidar, not imagery: each is a LAS dataset with intensity, returns and classes (ELEVATION, INTENSITY, RGB, CLASS_CODE, FLAGS, RETURNS). They are not one city-wide lidar in parts: each is one neighbourhood of the city's Complete Communities programme ("complete"), named by its LAS dataset: alief westwood (67 km², at least 3.6 points/m²), acres home (50 km², at least 4.6 points/m²), sunnyside (53 km², at least 4.6 points/m²), fortbend houston (43 km², at least 5.7 points/m²), kashmere gardens (39 km², at least 6.1 points/m²), gulfton (25 km², at least 8.2 points/m²), third ward (23 km², at least 10.3 points/m²), near northside (25 km², at least 7.9 points/m²): 324 km² in all. The two missing numbers are presumably the programme's other neighbourhoods (Second Ward, Magnolia Park–Manchester). The items carry no description: the year of the flight is not stated. Counts stop at 400 node pages, hence "at least".

## Rounds 4 to 1, as round4.mjs wrote them on 2026-12-26 (round 4’s regional flags narrowed by round 5)

Written by `round4.mjs`. Round 4 starts from the sets and lists of commit 6898a670.

- `regional.jsonl`: the 629 entries flagged `regional`, each with its reason.
- `licence-changes.jsonl`: round 4's 294 licence texts carry `round: 4`. `drops.jsonl`: round 4's 69 drops carry `round: 4`.

## Round 4: regional lidar

Airborne lidar, or a point cloud from aerial images, of a survey programme that covers a whole town, county, region
or state is the same kind of data as the lidar blankets (flai, the US lidar sets): it lies at low density over every
site in it. Such an entry now carries `regional: true` and a `regionalReason`. The tile server leaves it out of
`open`, `open-nc`, `licence-unknown`, `world`, `world-small` and `world-large`; `open-regional` (when its licence
is open) and `world-all` keep it, and so does its own set served alone. The city page counts it as a blanket.

Not flagged: site-scale scans (a square, a bridge, a campus, a park, a forest tract, a volcano, a glacier), drone
surveys of one site, corridors (roads, rails, rivers, power lines), mobile mapping, research surveys of one district
(Dublin's 2015 scan), anything under 2 km on its longer side.

629 entries flagged: pointclouds-world 155, esri-pointclouds-intensity 131, vendor-scans 124, japan-pointclouds 109, esri-pointclouds 94, restricted-meshes 10, photomeshes-world 6. In the open
sets, 222 are open (they leave `open` for `open-regional`),
273 are of unknown licence, 0 non-commercial; 134 are in the non-open sets.

| publisher | entries | why | sets | widest |
|---|--:|---|---|---|
| Tokyo Metropolitan Government | 62 | Tokyo’s aerial LP / DSM point cloud of a whole ward, city or island group | japan-pointclouds 62 | 小笠原村（父島及び母島）（LP点群） — colour aerial point cloud (57 km) |
| ArcGIS Online organisation QCty4ZXRXx9qyVVL | 39 | USGS 3DEP, state or county lidar over a city, county or state, colourised with NAIP | vendor-scans 36, pointclouds-world 3 | Western Connecticut Lidar Colorized (123 km) |
| Maa- ja Ruumiamet | 38 | the Estonian Land Board’s lidar of a whole town | esri-pointclouds 30, pointclouds-world 8 | Türi punktipilv (colour point cloud) (72 km) |
| Shizuoka Prefecture | 36 | Shizuoka Prefecture’s aerial LP point cloud of a whole municipality | japan-pointclouds 36 | 静岡市（LP点群） — colour aerial point cloud (85 km) |
| ArcGIS Online organisation qJpn8feEWHB40aWm | 30 | tiles of Tennessee’s statewide 3DEP lidar | esri-pointclouds-intensity 30 | Monterey — EastForkObey2192661SE, point cloud (2 km) |
| Esri Nederland | 17 | AHN, the national height model, of a whole province or city | vendor-scans 17 | Roggel — Puntenwolk (Point cloud) - Limburg (120 km) |
| ArcGIS for 3D Cities | 14 | city, county or state lidar (Esri’s 3D Cities samples) | vendor-scans 11, pointclouds-world 3 | Mill Valley — CA GoldenGate 2010, point cloud (107 km) |
| AGOL da Internet. Xunta de Galicia | 13 | the national PNOA lidar over a whole Galician municipality | pointclouds-world 7, esri-pointclouds 6 | AmesThinLas3 (colour point cloud) (14 km) |
| ArcGIS Living Atlas Team | 13 | USGS 3DEP or city lidar over a city, often colourised with NAIP | esri-pointclouds-intensity 5, vendor-scans 5, esri-pointclouds 3 | Norfolk_Colorized_LAS (29 km) |
| Chesapeake Geoplatform | 11 | county lidar of Maryland, colourised | vendor-scans 8, pointclouds-world 3 | Annapolis Neck — Blk27k LiDARColorized (10 km) |
| Esri Imagery Virtual Team | 11 | state, county, city or national lidar (or an aerial-image point cloud programme) over a town or region | vendor-scans 9, esri-pointclouds-intensity 1, pointclouds-world 1 | Miami — NOAA NGS Topobathy Lidar Hurricane Irma (686 km) |
| Esri France | 9 | city lidar or IGN LiDAR HD over a town or district | pointclouds-world 4, vendor-scans 2, esri-pointclouds 1, esri-pointclouds-intensity 1, restricted-meshes 1 | StrasbourgLidar (colour point cloud) (31 km) |
| Ministry of Natural Resources and Spatial Planning / GURS, C | 9 | Slovenia’s national lidar (CLSS), a region | pointclouds-world 9 | CLSS national LiDAR 2023 central Slovenia (Ljubljana) (colou (139 km) |
| ArcGIS Online organisation JyR2jgR19XqB8f86 | 6 | Sundbyberg’s 2021 city lidar, one tile | esri-pointclouds-intensity 6 | Kista — Scen, point cloud (3 km) |
| ArcGIS Online organisation yDJ0v2H03rmzNPRm | 6 | the national lidar (DGT) over a municipality or a mountain range | esri-pointclouds 6 | União das Freguesias de Lousã e Vilarinho — DadosLiDAR Serra (22 km) |
| Auckland Council | 6 | Auckland’s regional lidar (post-cyclone survey, or a catchment of the Making Space for Water programme) | pointclouds-world 6 | Specified Auckland Areas Post Cyclone LiDAR Point Cloud (68 km) |
| Riga City Council | 6 | Riga’s 2022 city-wide lidar, or a class of it over the whole city (wires, bridges, trees, rails) | esri-pointclouds-intensity 4, esri-pointclouds 2 | Rīga — Tilti, point cloud (22 km) |
| web search (agentB) | 6 | a metropolis-wide lidar campaign (Strasbourg, Lille MEL, IGN LiDAR HD) | photomeshes-world 6 | Strasbourg IGN LiDAR HD 2022 over Strasbourg, colourised (Po (53 km) |
| Yamanashi Prefecture | 6 | Yamanashi Prefecture’s aerial point cloud of a whole district | japan-pointclouds 6 | Yamanashi Prefecture point cloud 峡南 Kyonan — colour aerial p (55 km) |
| ArcGIS Online organisation POWnQ9B55SeBoOXX | 5 | county lidar of the Mississippi coast | esri-pointclouds-intensity 4, esri-pointclouds 1 | Bay Saint Louis — Hancock County MS LiDAR (54 km) |
| Eagle Labs | 5 | a city or district lidar (LINZ) | esri-pointclouds-intensity 4, pointclouds-world 1 | Waikanae — kapiti coast 2021 lidar (37 km) |
| ESRI | 5 | county, city or regional lidar | vendor-scans 5 | Mammoth Lakes — ASO Lidar (39 km) |
| Esri UK | 5 | an Environment Agency national lidar tile | vendor-scans 5 | Luton — TL0525 P 10754 20200306 20200316 zlas, point cloud (5 km) |
| Ishikawa Prefecture | 5 | Ishikawa Prefecture’s aerial point cloud of a quarter of the Noto peninsula (2024 earthquake) | japan-pointclouds 5 | 能登北部３次元点群データ（発災後、RGB） — colour aerial point cloud (76 km) |
| QSpatial Live | 5 | Queensland’s state lidar programme or Norfolk Island’s 2019 lidar | restricted-meshes 3, pointclouds-world 2 | Cairns_2021_LiDAR_RGB (19 km) |
| 埼玉県GIS（地理情報システム） | 5 | Saitama Prefecture’s point cloud of a whole public-works office district | esri-pointclouds 5 | 秩父県土整備事務所管内, point cloud (43 km) |
| Digitaler Kartenschrank der Kreisverwaltung Steinfurt | 4 | Kreis Steinfurt’s state lidar (3D-Messdaten), a quarter of the county | esri-pointclouds-intensity 4 | Emsdetten — Kreis Steinfurt 3dm 2, point cloud (52 km) |
| Esri Finland | 4 | city or national (MML) lidar of a Helsinki, Vantaa or Turku district | esri-pointclouds-intensity 2, esri-pointclouds 1, pointclouds-world 1 | Vantaa — LAS scene PKS (31 km) |
| NV5 Geospatial | 4 | aerial lidar over a city (a vendor’s sample of a city-wide flight) | vendor-scans 4 | Baltimore_LiDAR (6 km) |
| Starostwo Powiatowe w Bieruniu (powiat bieruńsko-lędziński), | 4 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 4 | Powiat bieruńsko-lędziński ALS 2019 colour point cloud (Potr (18 km) |
| ArcGIS Online organisation dHLrEJQfLlM9z669 | 3 | Greater Sudbury’s or a town’s lidar | esri-pointclouds-intensity 3 | Lively — LiDAR AboveSurface (16 km) |
| ArcGIS Online organisation JmSyAMvJJkgxqun6 | 3 | AHN, the national height model, of a city, a town or a province | esri-pointclouds-intensity 2, pointclouds-world 1 | AHN3 Limburg_WSL1 (colour point cloud) (32 km) |
| ArcGIS Online organisation tIXNvLw6bzMyLMS6 | 3 | county or city lidar | vendor-scans 3 | San Francisco — SanFran Area2 SceneLayer, point cloud (5 km) |
| ArcGIS Online organisation toXrrFSpKBY8ezFk | 3 | New York City’s 2017 topobathymetric lidar | esri-pointclouds-intensity 3 | Brooklyn — topobathymetric point cloud 3857 (48 km) |
| Dąbrowa Górnicza (ObliView by MGGP Aero, dabrowa.obliview.co | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 3 | Dąbrowa Górnicza ALS 2019 colour point cloud (Potree, ObliVi (25 km) |
| DAERA | 3 | DAERA’s Northern Ireland coastal lidar programme (3D Coastal Survey, post-storm surveys) | pointclouds-world 2, esri-pointclouds-intensity 1 | 2021 NI 3D Coastal Survey - Topographic LiDAR - LiDAR Point  (147 km) |
| Esri Israel (Systematics) | 3 | a city lidar | vendor-scans 3 | Be'er Sheva colour LiDAR point cloud (9 km) |
| Esri Professional Services | 3 | a cut of city or state lidar | vendor-scans 3 | Bristol — Bristol LiDAR Scene (5 km) |
| Eurometropole de Strasbourg | 3 | the Eurométropole’s lidar campaign | pointclouds-world 3 | Eurometropole de Strasbourg LiDAR 2008 colour point cloud (P (32 km) |
| Map GeoGeeks from Spain | 3 | PNOA or ICGC lidar over a city or district | esri-pointclouds 1, esri-pointclouds-intensity 1, pointclouds-world 1 | Barcelona — Barcelona Lidar (18 km) |
| Servicios Profesionales - Esri España | 3 | PNOA lidar over a town or city | pointclouds-world 2, esri-pointclouds 1 | ColorizeCloudMadrid (colour point cloud) (31 km) |
| Sopot municipality (ObliView by MGGP Aero, drzewa.um.sopot.p | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 3 | Sopot ALS 2020 colour point cloud (Potree, ObliView) (7 km) |
| Tarnów municipality (ObliView by MGGP Aero, tarnow.obliview. | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 3 | Tarnów ALS 2023 colour point cloud (Potree, ObliView) (17 km) |
| Urząd Miasta Łodzi / MODGiK (ObliView by MGGP Aero, ortofoto | 3 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 3 | Łódź ALS 2021 colour point cloud (Potree, ObliView) (25 km) |
| ArcGIS Online organisation J0VYkvbZzcFWJuHZ | 2 | Angers’ airborne lidar (ENGIE / SIRADE) over the agglomeration or a town | esri-pointclouds 2 | Angers — LIDAR SLPK VEGE (40 km) |
| ArcGIS Online organisation ovkpN2TevleeKZGq | 2 | Vilnius noise mapping on the city lidar (10 km) | esri-pointclouds 2 | Vilnius — TriuksmasPramones, point cloud (10 km) |
| ArcGIS Online organisation qr14biwnHA6Vis6l | 2 | county lidar (Brazos, Hidalgo) | esri-pointclouds-intensity 2 | Bryan — LAS Master (36 km) |
| ArcGIS Online organisation xROkCQEi8L0c2OhI | 2 | a PNOA lidar coverage cut | esri-pointclouds 2 | LIDAR 2ª Cobertura (8 km) |
| ArcGIS Online organisation zmBQLV64TsFvEpV0 | 2 | regional lidar (51 km) | esri-pointclouds-intensity 2 | Basse-Banio — Topographic data, point cloud (52 km) |
| Canterbury Regional Council | 2 | Canterbury’s regional lidar | esri-pointclouds-intensity 2 | Ashburton — Ashburton FPFA1204, point cloud (80 km) |
| City of Johns Creek, GA | 2 | the 2006 USGS lidar over the whole city | esri-pointclouds 1, pointclouds-world 1 | ColorizedLAS2006 (18 km) |
| City of Lewisville, Texas | 2 | the city-wide lidar | esri-pointclouds-intensity 1, pointclouds-world 1 | LiDAR Colored Lewisville TX (19 km) |
| Clemson University | 2 | 3DEP lidar over a county area or a city | restricted-meshes 2 | Clemson — CUF and Surrounding LiDAR Point Cloud WSL1, 2020 (30 km) |
| Dinoco | 2 | Sonoma County’s lidar | esri-pointclouds 2 | Healdsburg — SONOMA AREA3 LiDAR 1116 (95 km) |
| Eagle Technology Group Ltd | 2 | Christchurch or Auckland city lidar | restricted-meshes 2 | Point cloud Auckland - Demo (10 km) |
| Esri Australia | 2 | the ACT Government’s lidar or a shire’s lidar | esri-pointclouds-intensity 2 | Cabonne — Lidar Scene Full (86 km) |
| Esri Ocean and Coastal Environments | 2 | city or regional lidar (Charleston 2017, Norfolk 2013) | esri-pointclouds 1, pointclouds-world 1 | Norfolk Region Lidar 2013 (25 km) |
| Esri Portugal | 2 | Lisbon’s city lidar over a district | pointclouds-world 1, vendor-scans 1 | Lisbon Benfica colour point cloud (7 km) |
| Esri Schweiz | 2 | the canton of Lucerne’s lidar | vendor-scans 2 | Willisau — KT LU, point cloud (10 km) |
| ETH Group of Researchers using GIS | 2 | building points from swisstopo lidar over Baden | esri-pointclouds-intensity 2 | Baden — LAS LiDAR Gebaeude over65dB lasd (6 km) |
| Forestry and Land Scotland | 2 | Forestry and Land Scotland’s regional lidar | pointclouds-world 2 | Lidar Point Cloud 2023 Stirling and Argyll (colour point clo (91 km) |
| Gdynia municipality (ObliView by MGGP Aero, gdynia.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 2 | Gdynia ALS 2024 colour point cloud (Potree, ObliView) (19 km) |
| Järvenpään kaupunki | 2 | Järvenpää’s city-wide lidar | esri-pointclouds 1, esri-pointclouds-intensity 1 | Järvenpää — Jarvenpaa laz 2019, point cloud (9 km) |
| Jaworzno (ObliView by MGGP Aero, jaworzno.obliview.com) | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 2 | Jaworzno ALS 2019 colour point cloud (Potree, ObliView) (21 km) |
| Krosno municipality (ObliView by MGGP Aero, krosno.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 2 | Krosno ALS 2026 colour point cloud (Potree, ObliView) (10 km) |
| Kuldīgas novada pašvaldība | 2 | Kuldīga town lidar (LGIA national lidar) | esri-pointclouds 1, esri-pointclouds-intensity 1 | Kuldīga — 3D Kuldīgas punktu mākonis (6 km) |
| Learning Services | 2 | a cut of Liverpool’s lidar | vendor-scans 2 | Liverpool — LiverpoolPoints EM, point cloud (8 km) |
| Miasto Wrocław / Wrocławski SIP (ObliView by MGGP Aero, geop | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 2 | Wrocław ALS 2022 colour point cloud (Potree, ObliView) (27 km) |
| Ordnance Survey | 2 | the Isle of Wight 2023 lidar | pointclouds-world 2 | IOW_23 (colour point cloud) (39 km) |
| Preventas | 2 | PNOA lidar over a city or district | pointclouds-world 2 | Badajoz_LasDataset (colour point cloud) (19 km) |
| Shetland Islands Council | 2 | a national lidar grid tile (Shetland) | esri-pointclouds-intensity 2 | Toab — HU31SE scene, point cloud (5 km) |
| Šiaulių miesto savivaldybės administracija | 2 | Šiauliai’s city-wide point cloud | esri-pointclouds-intensity 1, pointclouds-world 1 | Šiauliai — Šiaulių miesto 2021 metų taškų masyvas WM, point  (20 km) |
| SIG au collège dans l'Aisne | 2 | IGN LiDAR HD over a town | esri-pointclouds 1, pointclouds-world 1 | Tergnier — Chauny2026_point_cloud_3857_slpk (colour point cl (4 km) |
| St. Lucie GIS | 2 | St. Lucie County’s lidar | esri-pointclouds 2 | Fort Pierce — 2014 Colorized Lidar (51 km) |
| Suomen ympäristökeskus | 2 | a pilot area of the national laser scanning (MML) | pointclouds-world 2 | Porvoo — LAS MML 5 p points (3.6.2019) (colour point cloud) (3 km) |
| Zabrze municipality (ObliView by MGGP Aero, zabrze.obliview. | 2 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 2 | Zabrze ALS 2024 colour point cloud (Potree, ObliView) (16 km) |
| Zintegrowana Platforma GIS - Gmina Miejska Kraków | 2 | Kraków’s city-wide vegetation from lidar | esri-pointclouds 2 | Kraków — zielen 2021, point cloud (36 km) |
| Aeres Hogeschool | 1 | AHN over Almere | pointclouds-world 1 | Puntenwolk_Almere (colour point cloud) (15 km) |
| Aero Asahi (now Aero Toyota) via G空間情報センター (geospatial.jp),  | 1 | an aerial DSM point cloud of the Tokyo area (35 km) | pointclouds-world 1 | good-3D DSM point cloud 2018 (Tokyo area), Aero Asahi / Aero (35 km) |
| Ajuntament de Viladecans | 1 | PNOA lidar (CNIG) over the whole municipality | pointclouds-world 1 | LASDataset_Viladecans_lasd (colour point cloud) (6 km) |
| Amt fur Geoinformation Basel-Landschaft | 1 | the canton’s 2024 lidar | pointclouds-world 1 | Basel-Landschaft LiDAR 2024 coloured from SWISSIMAGE 2024 (3 (50 km) |
| Applications Prototype Lab | 1 | USGS lidar over Nebraska | esri-pointclouds-intensity 1 | Seward — Nebraska LIDAR (47 km) |
| ARCDATA PRAHA, s.r.o. | 1 | the national lidar (DMR 5G) over Český Krumlov | esri-pointclouds-intensity 1 | Český Krumlov — Krumlov LAS (2 km) |
| ArcGIS Online organisation 171vCw7NR5jYTBTn | 1 | Kerava’s city-wide tree points from lidar | esri-pointclouds 1 | Kerava — Kerava Puut LAS 2024 (9 km) |
| ArcGIS Online organisation 1RToiBhg7YoTfrIn | 1 | lidar of the whole town of Opatija | pointclouds-world 1 | OpatijaOblak_lasd (colour point cloud) (14 km) |
| ArcGIS Online organisation 2cZSk3EXXiOHcbOl | 1 | USGS lidar of Oahu | esri-pointclouds-intensity 1 | Honolulu — oahu usgs lidar (3 km) |
| ArcGIS Online organisation 3fMQgQDIg4Dc9GWw | 1 | the canton’s lidar over Dübendorf | esri-pointclouds-intensity 1 | Dübendorf — LIDAR 2021 191 (5 km) |
| ArcGIS Online organisation 520b4GkOJe5ULZkx | 1 | Sonoma County’s lidar | esri-pointclouds 1 | Geyserville — SONOMA AREA4 LiDAR (55 km) |
| ArcGIS Online organisation 6BlpNMAIwm2EjKih | 1 | the canton of Zug’s 2022 lidar | pointclouds-world 1 | ZG_multisenz_LASD_2022 (colour point cloud) (42 km) |
| ArcGIS Online organisation 6Miy5NqQWjMYTGFY | 1 | city lidar | esri-pointclouds-intensity 1 | Santa Fe — Santa Fe Lidar (3 km) |
| ArcGIS Online organisation 7cCya5lpv5CmFJHv | 1 | Environment Agency lidar over Cambridge | vendor-scans 1 | Cambridge — CambridgeUK Lidar (3 km) |
| ArcGIS Online organisation 9nrie6KNVyjacEqa | 1 | a tile of Auckland’s 2016 lidar | esri-pointclouds-intensity 1 | Auckland — CL3 BB32 2016 1000 2736 LasD lasd (15 km) |
| ArcGIS Online organisation cDXczVv5LUqant4Y | 1 | trees from Montréal’s lidar over a borough | esri-pointclouds 1 | Montréal — outremont 2015 arbre, point cloud (3 km) |
| ArcGIS Online organisation dZfTTPDQrvxsReNS | 1 | lidar of a whole town | esri-pointclouds 1 | Ladomerská Vieska — ZNH LIDAR mesto (9 km) |
| ArcGIS Online organisation egFcIBBFsWTDSf7s | 1 | PNOA lidar over a district | pointclouds-world 1 | Cuatro Vientos Lidar (colour point cloud) (5 km) |
| ArcGIS Online organisation haOUndyXIj3FBEsn | 1 | swisstopo’s swissSURFACE3D lidar | pointclouds-world 1 | LIDAR_2018_Bl_swissSURFACE_farbig (colour point cloud) (8 km) |
| ArcGIS Online organisation hQoYDJEEJMaPw8Sy | 1 | a cut of Cardiff’s lidar | esri-pointclouds-intensity 1 | Cardiff — Cardiff LiDAR Scene (6 km) |
| ArcGIS Online organisation JhhmtY9jrMLorbTM | 1 | Gdańsk’s city-wide high vegetation from lidar | esri-pointclouds 1 | Gdańsk — wysoka roslinnosc las (13 km) |
| ArcGIS Online organisation jP5KLSFjBvdbYoEB | 1 | a 6 km cut of Amsterdam’s lidar (AHN) | esri-pointclouds-intensity 1 | Amsterdam — Cloud of points, point cloud (6 km) |
| ArcGIS Online organisation liOmVtyPQnsGcqaw | 1 | 3DEP lidar over the town | esri-pointclouds-intensity 1 | Venice — 3DEP Venice Tiles 3857 lasd (6 km) |
| ArcGIS Online organisation MhhE5pgCPypps4To | 1 | city lidar | esri-pointclouds-intensity 1 | Lom-Et-Djerem — City of Huntington LiDAR (3 km) |
| ArcGIS Online organisation pmcEyn9tLWCoX7Dm | 1 | USGS lidar over San Diego | esri-pointclouds-intensity 1 | San Diego — USGS PC SanDiego lownoise v2, point cloud (11 km) |
| ArcGIS Online organisation pvrrGGMSSoWUOT1t | 1 | PNOA lidar over a whole village and its land | esri-pointclouds 1 | La Serrada — LasDataScene, point cloud (12 km) |
| ArcGIS Online organisation QCty4ZXRXx9qyVVL (keyword: colori | 1 | USGS 3DEP, state or county lidar over a city, county or state, colourised with NAIP | vendor-scans 1 | Wilmington — NJ Sample Lidar Colorized Point Cloud (colour p (13 km) |
| ArcGIS Online organisation QxGTAUmoi22q4Zqr | 1 | Turku’s 2021 city laser scanning of a district | pointclouds-world 1 | kupittaa_keskusta_karsittu_las (colour point cloud) (5 km) |
| ArcGIS Online organisation SNEyrFWxwaiwo1KQ | 1 | a tile of Iowa’s state lidar | esri-pointclouds-intensity 1 | Mc Gregor — PointCloud (2 km) |
| ArcGIS Online organisation TUZOXGJ0VXTtmQu3 | 1 | NSW state lidar over the Liverpool CBD | esri-pointclouds-intensity 1 | Sydney — liverpoolCBD, point cloud (10 km) |
| ArcGIS Online organisation wdgKFvvZvYZ3Biji | 1 | the Queenstown lidar over the town | vendor-scans 1 | Queenstown — qtowm all lidar color (4 km) |
| ArcGIS Online organisation wDLeIqfs18hKdUWd | 1 | state lidar over the Lumbee river basin (60 km) | vendor-scans 1 | Red Springs — LumbeeRiverLidarPointCloud (61 km) |
| ArcGIS Online organisation wqgvFuY8FlZhOIIy | 1 | regional lidar (47 km) | esri-pointclouds-intensity 1 | Kerrville — VLA 3D, point cloud (47 km) |
| ArcGIS Online organisation X0F61mwMtC5icsku | 1 | the region’s lidar (9 km) | esri-pointclouds 1 | Toril — Extremadura LAS DATASET (9 km) |
| ArcGIS Online organisation xLgsg0kCC5lIjsBX | 1 | Bratislava’s lidar (16 km) | pointclouds-world 1 | Bratislava_lidar_Bpv (colour point cloud) (16 km) |
| ArcGIS Online organisation xSLkUVFsDwlw8OJK | 1 | IGN LiDAR HD over a Paris arrondissement | esri-pointclouds-intensity 1 | Paris — LAS Paris 15 lasd (5 km) |
| ArcGIS Online organisation xYjDUN35YwdCEcMm | 1 | a county surface model (14 km) | esri-pointclouds 1 | Yellowhead County — Group 16 Surface Model, point cloud (14 km) |
| ArcGIS Online organisation ydGDX0vDnOdIEchQ | 1 | Wellington’s lidar | esri-pointclouds-intensity 1 | Wellington — Wellington I3S, point cloud (25 km) |
| ArcGIS Tutorials | 1 | AHN over Rotterdam’s city centre | vendor-scans 1 | Rotterdam — PointCloud RotterdamCityCenter (4 km) |
| Arizona State University | 1 | city lidar of the Tempe urban core | esri-pointclouds-intensity 1 | Tempe — Urban Core Lidar (7 km) |
| Ayuntamiento de Toledo | 1 | the city’s lidar (33 km) | esri-pointclouds 1 | Toledo — Cloud Point, point cloud (33 km) |
| Binghamton University Web Mapping | 1 | lidar of a whole town | esri-pointclouds-intensity 1 | Harpursville — Colesville Town Demo, point cloud (22 km) |
| Bluesky International Limited | 1 | aerial lidar of Bristol | pointclouds-world 1 | Bristol_LAS_RGB__las (colour point cloud) (5 km) |
| Brøndby Kommune | 1 | the national lidar (Danish height model) over a district | esri-pointclouds-intensity 1 | Brøndby Strand — 3D Brøndby Strand med vegetation minus de f (4 km) |
| Câmara Municipal de Valongo | 1 | the national lidar (DGT 2025) over the whole municipality | esri-pointclouds 1 | Valongo — LiDAR DGT 2025 VLG (16 km) |
| Centro de Estudios de Materiales y Control de Obra | 1 | PNOA lidar over a town | vendor-scans 1 | Álora — PNOA 2024 ALORA las (2 km) |
| Chrzanów municipality (ObliView by MGGP Aero, chrzanow.obliv | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Chrzanów ALS 2022 colour point cloud (Potree, ObliView) (15 km) |
| City of Akron GIS | 1 | county lidar (8 km) | esri-pointclouds-intensity 1 | Peninsula — Hines Hill Lidar (9 km) |
| City of Aspen GIS AGOL | 1 | the city’s lidar | esri-pointclouds 1 | Aspen — LASdatasetCLoud, point cloud (12 km) |
| City of Cambridge | 1 | tree points from the city-wide lidar | esri-pointclouds-intensity 1 | Cambridge — PointCloudSceneLayerContent (9 km) |
| City of Doraville | 1 | the 2018 USGS 3DEP statewide lidar of Georgia over the city | esri-pointclouds-intensity 1 | Atlanta — DoravilleSceneLayerPackage, point cloud (6 km) |
| City of Fairfield, CA | 1 | city-wide lidar (vegetation) | esri-pointclouds 1 | Fairfield — LasColor, point cloud (29 km) |
| City of Launceston | 1 | Launceston’s 2013 city lidar | esri-pointclouds-intensity 1 | Launceston — Launceston LiDAR las 2013 1 (4 km) |
| City of Rocky Mount NC | 1 | lidar over the whole city | esri-pointclouds-intensity 1 | Rocky Mount — RM CityLimit LasD Step2 lasd (20 km) |
| City of Salem, Oregon | 1 | the Oregon Lidar Consortium’s 2023 Willamette lidar | pointclouds-world 1 | OLC Willamette 2023 LiDAR Scene (34 km) |
| Communauté d'Agglomération de Lens-Liévin | 1 | IGN LiDAR HD over the agglomeration | pointclouds-world 1 | Lidar_HD_colorisé (colour point cloud) (14 km) |
| Concello de Vigo | 1 | PNOA lidar over the whole city | pointclouds-world 1 | Nube puntos Lidar 2015 (colour point cloud) (26 km) |
| DAERA (Dept. of Agriculture, Environment and Rural Affairs N | 1 | DAERA’s Northern Ireland coastal lidar programme (3D Coastal Survey, post-storm surveys) | pointclouds-world 1 | Northern Ireland coastal colour LiDAR (DAERA 3D Coastal Surv (31 km) |
| Dijon métropole | 1 | Dijon métropole’s lidar | pointclouds-world 1 | LIDAR_SLPK_DIJON (colour point cloud) (24 km) |
| Diputación Foral de Bizkaia (GeoBizkaia) | 1 | PNOA lidar over the whole province | pointclouds-world 1 | Bizkaia PNOA 2024 colour LiDAR point cloud (province-wide) (86 km) |
| East Carolina University | 1 | QL2 state lidar over Greenville | esri-pointclouds-intensity 1 | Greenville — QL2 LiDAR Greenville Winterville ETJ (23 km) |
| Environment Agency | 1 | Environment Agency lidar over London | esri-pointclouds-intensity 1 | London — London Point Cloud Scene Layer Package (5 km) |
| Esri Geo Experience Center | 1 | USGS 2018 lidar over greater Redlands | vendor-scans 1 | GreaterRedlandsLAScolorizedMercator (18 km) |
| Esri Hydrographic Office | 1 | Seattle’s city-wide lidar | esri-pointclouds-intensity 1 | Seattle — SeattleCityPointCloud (27 km) |
| Esri Imagery Virtual Team | 1 | Bavaria’s state lidar over a village | esri-pointclouds 1 | Großweil — Bayern LPC, point cloud (2 km) |
| Esri Ireland | 1 | a cut of Belfast’s lidar | vendor-scans 1 | Belfast — Belfast, point cloud (5 km) |
| Esri JSAPI | 1 | regional lidar of Barnegat Bay | esri-pointclouds 1 | Beach Haven — BARNEGAT BAY LiDAR UTM (11 km) |
| Esri Milano | 1 | the comune of Milan’s 2024 lidar | pointclouds-world 1 | milano_LasDataset_2024_WSL1 (colour point cloud) (19 km) |
| Esri R&D Center Zurich | 1 | Helsinki’s city lidar of a district | pointclouds-world 1 | Helsinki point cloud (colour point cloud) (5 km) |
| Esri Sverige | 1 | Lantmäteriet’s national lidar (NNH) | esri-pointclouds-intensity 1 | Österåker — LM NNH Skaren, point cloud (5 km) |
| Esri-Net GmbH | 1 | state lidar over Leichlingen | esri-pointclouds-intensity 1 | Leichlingen — LAS Daten (3 km) |
| Fairfax County GIS | 1 | Fairfax County’s 2022 lidar | pointclouds-world 1 | Fairfax County LiDAR point cloud 2022 (colorized) (54 km) |
| Fredrikstad kommune | 1 | tree points from the national lidar over a whole municipality | esri-pointclouds 1 | Hvaler — Hvaler 3D trær v2, point cloud (17 km) |
| GDi Online Zagreb | 1 | lidar of the whole town of Zaprešić | pointclouds-world 1 | Zapresic_LAS_color_lasd (colour point cloud) (8 km) |
| Gemeente Capelle aan den IJssel | 1 | the municipality’s point cloud (AHN), whole town | esri-pointclouds-intensity 1 | Capelle Aan Den Ijssel — points slpk capelle, point cloud (7 km) |
| Gliwice municipality (ObliView by MGGP Aero, zdjeciaukosne.g | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Gliwice ALS 2025 colour point cloud (Potree, ObliView) (17 km) |
| Grand Belfort | 1 | vegetation from lidar over the whole city | esri-pointclouds-intensity 1 | Belfort — Vegetation3D, point cloud (5 km) |
| HDR ArcGIS Online | 1 | Kansas City’s lidar | esri-pointclouds-intensity 1 | Kansas City — KCMO LAS Dataset (8 km) |
| Indiana ArcGIS Online (INGOV) | 1 | Indianapolis’s 2016 city lidar | esri-pointclouds-intensity 1 | Indianapolis — IndyElevation, point cloud (3 km) |
| Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | 1 | four municipalities’ lidar (58 km) | pointclouds-world 1 | LASRGB_lasd (colour point cloud) (58 km) |
| Klaipėdos miesto savivaldybės administracija | 1 | Klaipėda’s city-wide point cloud | pointclouds-world 1 | Klaipėda_pointcloud (colour point cloud) (21 km) |
| Kołobrzeg (embedded on gis.kolobrzeg.pl) (ObliView by MGGP A | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Kołobrzeg ALS 2021 colour point cloud (Potree, ObliView) (15 km) |
| Kreis Lippe | 1 | state lidar over the whole of Detmold | pointclouds-world 1 | Detmold — Detmold_gesamt (colour point cloud) (4 km) |
| KyGovMaps | 1 | Kentucky’s 2019 leaf-off lidar of south-east Kentucky | esri-pointclouds 1 | Whitesburg — LeafOff2019 Colorized, point cloud (22 km) |
| Leszno municipality (ObliView by MGGP Aero, dane3d.leszno.pl | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Leszno ALS 2021 colour point cloud (Potree, ObliView) (9 km) |
| Liechtensteinische Landesverwaltung | 1 | Liechtenstein’s national lidar | pointclouds-world 1 | Liechtenstein national airborne LiDAR 2018/2019, RGB-coloure (27 km) |
| Liechtensteinische Landesverwaltung, Amt fuer Tiefbau und Ge | 1 | Liechtenstein’s national lidar | pointclouds-world 1 | Liechtenstein national airborne LiDAR 2024, RGB-coloured (Po (25 km) |
| Local Government | 1 | the 2022 USGS 3DEP lidar over the Helena valley | esri-pointclouds-intensity 1 | Helena — Part 1 Zoning Audit - Lidar Point Cloud (USGS 2022) (76 km) |
| LUC | 1 | Scotland’s public lidar (remotesensingdata.gov.scot) over a district | esri-pointclouds-intensity 1 | Glasgow — Glasgow Hillhead 3d point cloud (2 km) |
| Merri-bek City Council (old) | 1 | the council’s aerial lidar of the whole city | pointclouds-world 1 | VM3D - Public - LIDAR July 2023 - Complete (11 km) |
| Město Český Krumlov | 1 | the town’s 2022 laser scanning | esri-pointclouds-intensity 1 | Český Krumlov — LS data z roku 2022, point cloud (8 km) |
| Metropole Europeenne de Lille | 1 | Lille MEL’s SCoT lidar campaign | pointclouds-world 1 | MEL LiDAR SCoT 2018 colour point cloud (COPC, single file) (47 km) |
| Miasto Poznań / GEOPOZ (sip.poznan.pl model3d, VC Map) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Poznań point cloud 2021 (25 km) |
| Miasto Rzeszów (ObliView by MGGP Aero, open-obliview) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Rzeszów ALS 2022 colour point cloud (Potree, ObliView) (18 km) |
| Miasto Żory (ObliView by MGGP Aero) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Żory ALS 2025 colour point cloud (Potree, ObliView) (13 km) |
| Montclair State University | 1 | Jersey City’s lidar | esri-pointclouds-intensity 1 | Jersey City — JerseyCityPointClouds (8 km) |
| National Emergency Management Agency | 1 | lidar of the whole town of Lismore | pointclouds-world 1 | lismore_lidar_scene_layer (6 km) |
| Nearmap | 1 | 3DEP lidar of a town, colourised | pointclouds-world 1 | 3DEP LiDAR Colorized 2013 (4 km) |
| NOAA Office for Coastal Management (DAV id 3652) | 1 | a NOAA Digital Coast lidar data set (county or regional) | pointclouds-world 1 | PG&E Diablo Canyon / San Simeon coast 2013 lidar — NOAA Digi (93 km) |
| NOAA Office for Coastal Management (DAV id 4703) | 1 | a NOAA Digital Coast lidar data set (county or regional) | pointclouds-world 1 | Sonoma County 2013 lidar — NOAA Digital Coast colour EPT (128 km) |
| NOAA Office for Coastal Management (DAV id 6377) | 1 | a NOAA Digital Coast lidar data set (county or regional) | pointclouds-world 1 | Portland metro (Oregon Lidar Consortium 2014) — NOAA Digital (157 km) |
| NOAA Office for Coastal Management (DAV id 8382) | 1 | a NOAA Digital Coast lidar data set (county or regional) | pointclouds-world 1 | Oregon 2012 West Metro lidar (Portland west) — NOAA Digital  (40 km) |
| NOAA Office for Coastal Management (DAV id 8838) | 1 | a NOAA Digital Coast lidar data set (county or regional) | pointclouds-world 1 | Yakima / Benton counties 2015 lidar (Tri-Cities) — NOAA Digi (124 km) |
| North Carolina State University | 1 | state lidar over the town | esri-pointclouds-intensity 1 | Princeville — LiDAR Point Cloud (5 km) |
| not stated (owner Tromsø kommune) | 1 | Tromsø’s municipal lidar, trees over the whole city | restricted-meshes 1 | Tromsø trees colour point cloud 2019 (12 km) |
| PODGiK Poznań / MESIP, produced by MGGP Aero | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Poznań county ALS 2021 colour point cloud (Potree, MGGP Obli (88 km) |
| Prefeitura de São Paulo (GeoSampa) / M3DC | 1 | São Paulo’s city-wide 2017 lidar | pointclouds-world 1 | São Paulo city LiDAR 2017 (PMSP), colour EPT (75 km) |
| Queenstown Lakes District Council ArcGIS Enterprise (gis.qld | 1 | the Whakatipu basin lidar | pointclouds-world 1 | Wakatipu 2021 LiDAR point cloud (Queenstown) (20 km) |
| Radom municipality (ObliView by MGGP Aero, radom.obliview.co | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Radom ALS 2025 colour point cloud (Potree, ObliView) (16 km) |
| Riga City Council / LĢIA | 1 | Riga’s 2022 city-wide lidar, or a class of it over the whole city (wires, bridges, trees, rails) | pointclouds-world 1 | Rīga LiDAR point cloud 2022 with RGB (classified layers) (26 km) |
| RMIT University | 1 | regional lidar of the Central Highlands (38 km) | esri-pointclouds-intensity 1 | Central Highlands — scenelayermerged, point cloud (38 km) |
| Rybnik municipality (ObliView by MGGP Aero, rybnik.obliview. | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Rybnik ALS 2026 colour point cloud (Potree, ObliView) (17 km) |
| SIG - urbalyon | 1 | the metropolis’s lidar over a town (vegetation) | esri-pointclouds 1 | Givors — Givors Las clip lasd (3 km) |
| SIG du Cotentin | 1 | a DSM point cloud of the whole agglomeration from its 2021 aerial photographs | pointclouds-world 1 | MNS_las_Ortho_2021_CAC (colour point cloud) (56 km) |
| Spatial Sciences Institute | 1 | a cut of the city’s lidar | esri-pointclouds 1 | Naperville — LiDAR All Points (2 km) |
| Stadt Heidelberg (LGL BW data) | 1 | the state survey’s aerial point cloud of the old town | pointclouds-world 1 | Heidelberg Altstadt colour aerial point cloud (LGL survey) (2 km) |
| Stadt Karlsruhe | 1 | the city’s aerial-image point cloud of all Karlsruhe | pointclouds-world 1 | Karlsruhe photogrammetric point cloud from aerial images, sp (20 km) |
| Stalowa Wola municipality (ObliView by MGGP Aero, stalowawol | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Stalowa Wola ALS 2024 colour point cloud (Potree, ObliView) (6 km) |
| State of Delaware | 1 | Delaware’s state lidar, a county | esri-pointclouds 1 | Kent County — Delaware Lidar Colorized (159 km) |
| Système d'Information du Territoire à Genève | 1 | the canton of Geneva’s 2019 lidar (SITG) | pointclouds-world 1 | NUAGES DE POINTS LIDAR 2019 (colour point cloud) (28 km) |
| Tallinn | 1 | the Estonian Land Board’s lidar of a whole town | pointclouds-world 1 | Maaamet_lidar_2020 (colour point cloud) (22 km) |
| The Evergreen State College (TESC) | 1 | Baltimore’s 2008 city lidar | esri-pointclouds-intensity 1 | Baltimore — MD Baltimore 2008 LasDataset, point cloud (3 km) |
| TN Dept of Environment and Conservation | 1 | 3DEP lidar over a town | esri-pointclouds-intensity 1 | Lebanon — Map 3D, point cloud (4 km) |
| Total Digital | 1 | a 137 km national lidar cut | pointclouds-world 1 | Punktmoln (colour point cloud) (137 km) |
| Town of Blackfalds | 1 | the town’s lidar | esri-pointclouds-intensity 1 | Blackfalds — Blackfalds LiDAR 2026 (5 km) |
| Tromsø kommune | 1 | Tromsø’s municipal lidar, trees over the whole city | restricted-meshes 1 | Tromsø — Trær, point cloud (31 km) |
| Tyréns ArcGIS Online | 1 | noise levels on Stockholm’s lidar (24 km) | esri-pointclouds-intensity 1 | Stockholm — K14 leq dygn tag vag las (24 km) |
| University of Maryland | 1 | building points of Christchurch’s 2019 city lidar | esri-pointclouds-intensity 1 | Christchurch — Chch2019 quickbuilding, point cloud (15 km) |
| University of South Florida GIS | 1 | a tile of the water district’s county lidar | pointclouds-world 1 | TampaPalms2011_fl2011_SWFWMD_hillsborough_J1270553tR0_C0_col (5 km) |
| UWE Spatial | 1 | aerial lidar of Bristol | pointclouds-world 1 | Bristol_PointCloud_V2_WSL1 (colour point cloud) (4 km) |
| Western Illinois University | 1 | county lidar | esri-pointclouds 1 | Pearl City — Jo Daviess LAS (15 km) |
| Złotów (ObliView by MGGP Aero, zlotow.obliview.com) | 1 | a Polish city’s or county’s airborne laser scanning (ALS) campaign | pointclouds-world 1 | Złotów ALS 2022 colour point cloud (Potree, ObliView) (5 km) |

## Round 4: questions for the owner (nothing flagged)

### FEMA’s event point clouds: 227 point clouds (222 of 2 km or more)

Point clouds made by Esri Site Scan from Civil Air Patrol and contractor imagery after a disaster (hurricanes, floods, tornadoes): each covers a damaged town or district, often several kilometres wide, but they are derived from oblique aerial photographs of one event, not a lidar programme. Flag as regional, or keep as event surveys?

Sets: esri-pointclouds 148, pointclouds-world 78, esri-pointclouds-intensity 1. Widest:

- San_Jose_Point_Cloud (pointclouds-world, 28.9 km): This PointCloud of San_Jose was produced by Site Scan during CAP_-_CA_Storms_Jan_2023
- Thermal — Coachella Valley Point Cloud (esri-pointclouds, 25.8 km): This PointCloud of Coachella_Valley was produced by Site Scan during CAP_-_Hur_Hilary_Aug_2023
- Santa Barbara — Santa Barbara West Point Cloud (esri-pointclouds, 24.4 km): This PointCloud of Santa_Barbara_West was produced by Site Scan during CAP_-_CA_Storms_Jan_2023
- Carpinteria — Santa Barbara East South Point Cloud (esri-pointclouds, 23.9 km): This PointCloud of Santa_Barbara_East_South was produced by Site Scan during CAP_-_CA_Storms_Jan_2023
- Wauchula — Wauchula gap Point Cloud (esri-pointclouds, 19.1 km): This PointCloud of Wauchula_gap was produced by Site Scan during CAP_-_Hur_Ian_Sept_2022

### Houston’s complete_WSL* layers: 8 point clouds (8 of 2 km or more)

Point clouds of 6 to 11 km over parts of Houston with no title, summary or tag ("g"): most likely cuts of the city’s or county’s lidar, but nothing says so. Flag as regional, keep, or drop?

Sets: pointclouds-world 8. Widest:

- complete_WSL9 (pointclouds-world, 10.8 km): g
- complete_WSL8 (pointclouds-world, 9.2 km): g
- complete_WSL2 (pointclouds-world, 9.2 km): g
- complete_WSL10 (pointclouds-world, 8.9 km): g
- complete_WSL6 (pointclouds-world, 7.7 km): g

## Round 4: licences from the publishers' open-data portals

An entry that states no licence takes the one its publisher's open-data portal states for its data, when the portal
states it for its data in general ("unless stated otherwise"), or by the owner's decision (Madrid, Saitama: their
portals give licences dataset by dataset, or do not list these items). `licenceSource` says the licence comes from the
portal, not from the item. 294 entries, all to open.

| publisher | entries | licence | basis | portal | what it says |
|---|--:|---|---|---|---|
| Ayuntamiento de Madrid | 31 | CC BY 4.0 | owner’s decision | https://datos.madrid.es/pages/condiciones-de-uso | the conditions of use allow reuse for commercial and non-commercial purposes and link CC BY 4.0, the licence of 650 of its 681 datasets |
| Saitama Prefecture | 103 | 公共データ利用規約（第1.0版）(PDL1.0, compatible with CC BY 4.0) | owner’s decision | https://opendata.pref.saitama.lg.jp/pages/terms | 権利表記の記載がない限り「公共データ利用規約（第1.0版）」（PDL1.0）が適用されています |
| Brest métropole | 86 | Licence Ouverte (Etalab) | portal, for its data in general | https://geo.brest-metropole.fr/portal/apps/sites/#/geopaysdebrest/pages/mentions-lgales | les données publiques et non-personnelles publiées sur GéoPaysdeBrest sont mises en libre accès, sous les conditions déterminées par la "Licence Ouverte-Open Licence", sauf mention contraire |
| Métropole Nice Côte d’Azur | 3 | Licence Ouverte (Etalab) | portal, for its data in general | http://opendata.nicecotedazur.org/site/faq | Nice Côte d’Azur a choisi la Licence Ouverte d’ETALAB |
| Nîmes Métropole | 1 | Licence Ouverte 2.0 (Etalab) | portal, for its data in general | https://data.nimes-metropole.fr/pages/mode-emploi/ | licence ouverte / open licence (LO2) par défaut |
| Ville de Cannes | 1 | Licence Ouverte 2.0 (Etalab) | portal, for its data in general | https://data.cannes.fr/pages/licences/ | sauf mention contraire, l’ensemble des données de ce site est publié sous Licence ouverte version 2.0 d’Etalab |
| CRAIG (Auvergne-Rhône-Alpes) | 2 | Licence Ouverte (Etalab) | portal, for its data in general | https://www.craig.fr/services/photomaillage | l’ensemble des données acquises étant diffusées sous licence ouverte |
| Xunta de Galicia | 13 | CC BY-SA 4.0 | portal, for its data in general | https://abertos.xunta.gal/condicions-de-uso | todos os conxuntos de datos, se non se indica o contrario, publícanse baixo … Creative Commons Recoñecemento-Compartir Igual 4.0 |
| Diputación Foral de Bizkaia | 2 | CC BY 4.0 | portal, for its data in general | https://opendatabizkaia.eus/es/info/aviso-legal | con carácter general, si no se dice lo contrario, los conjuntos de datos … se publican bajo los términos de la licencia Creative Commons (CC-BY 4.0) |
| Institut Cartogràfic Valencià | 1 | CC BY 4.0 | portal, for its data in general | https://icv.gva.es/es/condiciones-de-uso-de-la-geoinformacion-icv | la licencia Creative Commons que rige la información geográfica generada por el ICV (salvo que se indique lo contrario) es la de Atribución 4.0 Internacional (CC BY 4.0) |
| Stad Antwerpen | 1 | Gratis Open Data Licentie (free reuse with attribution) | portal, for its data in general | https://www.antwerpen.be/info/gratis-open-data-licentie | iedereen mag deze gegevens gebruiken en publiceren, zonder beperkingen |
| Jönköpings kommun | 1 | open data licence (CC0 or CC BY 4.0, chosen per dataset) | portal, for its data in general | https://data-jonkoping.opendata.arcgis.com/ | licensen innebär att du får använda, sprida, göra om, modifiera och bygga vidare på Jönköping kommuns öppna data, även i kommersiella sammanhang |
| Tallinn | 10 | Tallinn’s Open Spatial Data Simple Licence Agreement (free use, derivatives and  | portal, for its data in general | https://www.tallinnlv.ee/ruumiandmed/ | the Licensee receives the right to use the Data free of charge … may make derivatives … commercial or non-commercial aims and redistribute |
| Šiaulių miesto savivaldybė | 3 | Šiauliai’s open permission to reuse its information free of charge (order A-1275 | portal, for its data in general | https://atviri.siauliai.lt/apie/ | suteikia atvirą leidimą neatlygintinai pakartotinai naudoti informaciją be atskiro institucijos sutikimo |
| Klimadatastyrelsen | 3 | CC BY 4.0 | portal, for its data in general | https://dataforsyningen.dk/terms | Myndigheder der anvender CC BY 4.0 - Kreditering 4.0 International: Klimadatastyrelsen |
| Landeshauptstadt Düsseldorf | 2 | Datenlizenz Deutschland – Zero – 2.0 (dl-de/zero-2-0) | portal, for its data in general | https://opendata.duesseldorf.de/nutzungsbedingungen | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Datenlizenz Deutschland - Zero - Version 2.0 |
| Stadt Leipzig | 1 | Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0) | portal, for its data in general | https://opendata.leipzig.de/pages/usage | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Datenlizenz Deutschland Namensnennung 2.0 |
| Stadt Karlsruhe | 4 | Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0) | portal, for its data in general | https://transparenz.karlsruhe.de/pages/nutzungsbedingungen | Für Veröffentlichungen des Portals gilt - soweit nicht anders gekennzeichnet - die Lizenz "Datenlizenz Deutschland - Namensnennung - Version 2.0" |
| Landeshauptstadt Dresden | 3 | Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0) | portal, for its data in general | https://opendata.dresden.de/informationsportal/nutzungsbedingungen_de.html | Soweit nicht anders gekennzeichnet gilt hier für jeden verzeichneten Datensatz die Lizenz: Datenlizenz Deutschland – Namensnennung – Version 2.0 |
| Stadt Heidelberg | 2 | CC BY 4.0 | portal, for its data in general | https://opendata.datenplattform.heidelberg.de/pages/terms-of-use | Für die Inhalte wie Daten und Dokumente des Open Data Portals gilt, soweit nicht anders gekennzeichnet, im Standardfall die Lizenz Creative Commons Namensnennung 4.0 International |
| Stadt Konstanz | 2 | CC BY 4.0 | portal, for its data in general | https://offenedaten-konstanz.de/nutzungsbedingungen | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Datenlizenz Creative Commons Namensnennung 4.0 International Lizenz |
| Stadt Wuppertal | 1 | CC BY 4.0 | portal, for its data in general | https://offenedaten-wuppertal.de/page/nutzungsbedingungen-kontakt-lizenzen | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Creative Commons Namensnennung 4.0 International Lizenz – CC BY 4.0 |
| Landeshauptstadt Hannover | 1 | CC BY 4.0 | portal, for its data in general | https://www.hannover.de/Leben-in-der-Region-Hannover/Verwaltungen-Kommunen/Die-Verwaltung-der-Landeshauptstadt-Hannover/Dezernate-und-Fachbereiche-der-LHH/Stadtentwicklung-und-Bauen/Fachbereich-Planen-und-Stadtentwicklung/Geoinformation/Open-GeoData/Nutzungsbedingungen | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Creative Commons Namensnennung 4.0 International Lizenz – CC BY 4.0 |
| Stadt Cottbus/Chóśebuz | 1 | Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0) | portal, for its data in general | https://opendataportal.cottbus.de/pages/beteiligung | Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Datenlizenz Deutschland Namensnennung 2.0 |
| Stadt Trier | 2 | Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0) | portal, for its data in general | https://www.trier.de/leben-in-trier/stadtportrait/geoinformationen/geoportal-trier-2d/nutzungsbedingungen/14268.Nutzungsbedingungen-Geoportal--Geodatendienste.html | Für die Datensätze der Stadt Trier gelten soweit nicht anders gekennzeichnet die Lizenzbedingungen Datenlizenz Deutschland Namensnennung Version 2.0 |
| Land Oberösterreich | 14 | CC BY 4.0 | portal, for its data in general | https://www.land-oberoesterreich.gv.at/119786.htm | Open Oberösterreich steht unter einer Creative Commons Namensnennung 4.0 Lizenz, sofern bei den Nutzungsbedingungen der einzelnen Datensätze nichts anderes festgelegt ist |

Read and not counted (their portals give licences dataset by dataset, have no terms, or do not answer): see the
`round 4` rows of `org-terms-searched.json`.

Madrid: 67 entries dropped (engineering works of the city's
GEOPROCESO inventory, tunnels, underpasses, street corridors, a motorway junction); the area surveys stay.
Saitama: the 105 river and district point clouds were never dropped,
only of unknown licence; the 2 road layers the publisher marked deleted (削除) are dropped, and the
398 numbered road routes (r001 to r463) the crawl dropped in search6 stay out: road corridors, like Madrid's streets.
The five public-works office districts (県土整備事務所管内) are flagged regional.
Binghamton University (Rapa Nui) and the University of Vermont stay licence-unknown.

## Rounds 3, 2 and 1, as round3.mjs wrote them on 2026-12-24

Written by `round3.mjs`. Round 3 starts from round 2's sets and lists (commit 8951a77e).

- `drops.jsonl`: every removed entry of the three rounds, with its category and reason (6,102; round 3 took 29 back out of it).
- `restored.jsonl`: the 29 works surveys round 3 put back, each with the reason.
- `moves.jsonl`: entries that changed set by their licence. `licence-changes.jsonl`: licence texts rounds 2 and 3 wrote (round 3's carry `round: 3`).
- `org-terms.json`: the publishers whose terms were found, each with its source URL (`round: 3` for this round's).
- `org-terms-searched.json`: the publishers searched without a result, with what was read and why it does not settle.
- `unsure-resolved.jsonl`, `unidentified-resolved.jsonl`, `unsure.jsonl`: round 2's, unchanged.

No file here names an ArcGIS account: an entry's publisher is its organisation's portal name, or "ArcGIS Online
organisation <id>" (the id is in the service address) when the portal gives none.

Every "open" link below opens the entry in the demo viewer through the public tile server, the way the docs link a
dataset. A removed entry is in no set any more: its link streams it straight from its source.

## Round 3: entries per set

| set | round 2 | licence texts written | moved out | moved in | restored | round 3 |
|---|--:|--:|--:|--:|--:|--:|
| cities | 57 | 2 |  |  |  | 57 |
| esri-sites | 2,607 | 31 |  |  | 3 | 2,610 |
| photomeshes-world | 1,199 | 33 | 3 |  |  | 1,196 |
| restricted-meshes | 240 |  |  | 3 |  | 243 |
| vendor-meshes | 744 |  |  |  | 24 | 768 |
| vendor-scans | 376 |  |  |  | 2 | 378 |

Sets not listed did not change.

## Round 3: licence class per set, round 2 → round 3

Only the sets whose classes changed, then the total over all sets.

| set | open | NC/ND | other terms | unknown | → open | NC/ND | other terms | unknown |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| cities | 32 | 0 | 0 | 25 | 34 | 0 | 0 | 23 |
| esri-sites | 361 | 10 | 0 | 2,236 | 392 | 10 | 0 | 2,208 |
| photomeshes-world | 364 | 0 | 0 | 835 | 394 | 0 | 0 | 802 |
| restricted-meshes | 0 | 0 | 184 | 56 | 0 | 0 | 187 | 56 |
| vendor-meshes | 0 | 3 | 737 | 4 | 0 | 3 | 761 | 4 |
| vendor-scans | 0 | 0 | 376 | 0 | 0 | 0 | 378 | 0 |
| **all sets** | 4,840 | 445 | 1,390 | 5,063 | 4,903 | 445 | 1,419 | 5,000 |

Licence unknown in the open sets and small-scans: 4,982 before, 4,919 after.

## Round 3: licences found, per publisher

66 entries left the "licence unknown" class: 63 to open, 0 to NC/ND, 3 to restricting terms (moved to restricted-meshes).
"Basis": `site`, the publisher's terms for all its open data; `viewer`, what its own 3D viewer's configuration says of
the layer; `catalogue`, its record of that model on the national open-data catalogue.

| publisher | entries | class | licence | basis | sets | source |
|---|--:|---|---|---|---|---|
| Parques Nacionales Naturales de Colombia | 41 | open | CC BY-SA 4.0 | site | esri-sites 31, photomeshes-world 10 | https://portaldatosabiertos-pnnc.hub.arcgis.com/pages/trminos-y-condiciones |
| Kreis Unna | 10 | open | Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0) | viewer | photomeshes-world 10 | https://kreis-unna.virtualcitymap.de/configs/91e36db0-8feb-4fd2-99f2-015cbb7342f2.json |
| Klingenstadt Solingen | 4 | open | Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0) | viewer | photomeshes-world 4 | https://solingen.virtualcitymap.de/configs/d1629412-f4ce-4912-af29-8a89ef8d7db1.json |
| Regionalverband Ruhr | 4 | open | Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0) | viewer | photomeshes-world 4 | https://3d.ruhr/configs/3a29da1d-001b-475e-a093-a201499a250f.json |
| Stadt Kassel | 2 | not open | Not to be used without the permission of Stadt Kassel, private use excepted | viewer | restricted-meshes 2 | https://kassel.virtualcitymap.de/configs/21fca51f-f6ce-48c7-b584-e2f79286405c.json |
| Stadt Remscheid | 2 | open | Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0) | viewer | photomeshes-world 2 | https://remscheid.virtualcitymap.de/configs/fda0127f-3daf-41f9-a13c-5fba0c9d3ecb.json |
| Métropole Européenne de Lille | 1 | open | Licence Ouverte 2.0 (Etalab) | catalogue | cities 1 | https://www.data.gouv.fr/datasets/maquette-3d-2020-mel-1 |
| Stadt Soest | 1 | open | Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0) | viewer | cities 1 | https://soest.virtualcitymap.de/configs/44aaee23-f1e4-4618-9f1e-3a46dd1f0447.json |
| Stadt Braunschweig | 1 | not open | All rights reserved: not to be copied, distributed or changed for commercial purposes without the consent of Stadt Braunschweig | viewer | restricted-meshes 1 | https://braunschweig.virtualcitymap.de/configs/554dc091-3472-4910-a081-2cdfbcbf4963.json |

## Round 3: searched, nothing that settles it

| publisher | entries | result | what was read |
|---|--:|---|---|
| Ayuntamiento de Madrid | 98 | terms exist, not applied: the owner’s call | The city’s open-data portal allows reuse for commercial and non-commercial purposes and its conditions of use link CC BY 4.0; the national catalogue lists the geoportal’s 3D building model and 2023 surface model under CC BY 4.0. But the 98 entries are point clouds and meshes of streets, tunnels and work areas that city staff uploaded to ArcGIS Online: none is a dataset of the portal or of the catalogue, and the geoportal page refused the request (403). Left unknown, as for Bonn and Köln; one row in org-terms.mjs (SITE3) would move them to open. [1](https://datos.madrid.es/pages/condiciones-de-uso) [2](https://datos.gob.es/apidata/catalog/dataset/title/modelo%203D%20madrid) |
| Saitama Prefecture | 105 | unknown | The prefecture's open data portal applies the Public Data License 1.0 to what it lists, but the 3D point clouds published on ArcGIS Online were not found listed there; the hub's terms page gave no readable text; the prefecture site's copyright page asks for approval before reuse. [1](https://opendata.pref.saitama.lg.jp/) [2](https://opendata.pref.saitama.lg.jp/datasets?keyword=%E7%82%B9%E7%BE%A4) [3](https://portal-pref-saitama.hub.arcgis.com/pages/terms) |
| Binghamton University | 150 | unknown | No licence on its public items and none on its hub site: a university's research scans (Rapa Nui), no organisation-wide data terms. [1](https://www.arcgis.com/sharing/rest/search?q=orgid:EEOLw7FvbUFCdg7T&sortField=numViews&sortOrder=desc&num=100&f=json) |
| University of Vermont | 102 | unknown | No organisation-wide data licence found on its items or hub pages. [1](https://www.arcgis.com/sharing/rest/search?q=orgid:YiULsZbgRKmBtdZN&sortField=numViews&sortOrder=desc&num=100&f=json) |
| Other universities (Evergreen State College, Indiana University, Clemson, Rakuno Gakuen, Harvard CGA, USC SSI, University of South Florida, Universidad Complutense de Madrid) | 332 | unknown | Each one's 100 most viewed public items and its hub or open-data site were read (org-sites-deep.mjs): no licence that covers all its data. A university portal holds student and research work with no common terms. |
| Brest métropole | 82 | unknown | No record of the photomesh on data.gouv.fr or on the metropolis's own open-data pages; its other open data are under Licence Ouverte, but nothing says the 3D mesh is part of them. [1](https://www.data.gouv.fr/api/1/datasets/?q=brest%20maquette%203D) |
| Grand Annecy | 71 | unknown | No record of the mesh on the national catalogue and no terms on the hub site. [1](https://www.data.gouv.fr/api/1/datasets/?q=annecy%20maquette%203D) |
| Dijon métropole | 24 | unknown | Its open-data site says every dataset and application has its own licence ("Toutes les données et applications ont leur propre licence"): no blanket term, and the mesh items state none. |
| Métropole Nice Côte d'Azur / Région SUD, Aix-Marseille-Provence, Épinal |  | unknown | Licences are given dataset by dataset; no record found for the photomeshes. [1](https://www.data.gouv.fr/api/1/datasets/?q=maillage%203D%20photomaillage) |
| Comunidad de Madrid | 0 | none in the sets | Its open data page states CC BY 4.0 "con carácter general", but no entry of the sets is published by the Comunidad: the Madrid entries are the Ayuntamiento's (found, see org-terms.json) and a university's. |
| National Land Surveying and Mapping Center, Taiwan (NLSC) | 22 | unknown | The site's open-data declaration (Open Government Data License 1.0) covers the content of www.nlsc.gov.tw. A third-party note of 2026-10 says the 3D Tiles and I3S services are listed as non-value-added services, not as open data; NLSC's own table of services was not readable. Not enough to call them open. [1](https://www.nlsc.gov.tw/cp.aspx?n=13659) |
| Stadt Cottbus | 17 | unknown | The geoportal's terms pages answered 404; GovData has no record of the mesh. |
| Bundesstadt Bonn | 11 | unknown | opendata.bonn.de is CC0 unless stated otherwise, but the 3D mesh is not among its datasets. [1](https://opendata.bonn.de/search/type/dataset) |
| Stadt Köln | 11 | unknown | "3D Stadtmodell Köln" on the open-data catalogue is dl-de/zero-2-0, but the record describes the building model (LoD2); nothing says the photomesh is included. [1](https://ckan.govdata.de/api/3/action/package_search?q=3D%20Stadtmodell%20K%C3%B6ln) |
| Stadt Frankfurt am Main, Landeshauptstadt Düsseldorf, Freie Hansestadt Bremen |  | unknown | Viewers give a credit line only. Bremen's open data are CC BY 4.0 but the mesh is not listed. [1](https://duesseldorf.virtualcitymap.de/public/app.config.json) [2](https://bremen.virtualcitymap.de/app.config.json) |
| Lörrach, Rhein-Kreis Neuss, Rheinisch-Bergischer Kreis, Lüdenscheid, Kreis Mettmann, Leverkusen, Ludwigshafen, Magdeburg, Oberbergischer Kreis, Radolfzell, Siegburg, Wiesbaden, Bamberg, Hohen Neuendor |  | unknown | Each VC Map viewer's configuration was read (viewer-terms.mjs): copyright or credit wording, no named licence for the mesh layer. A template text naming a placeholder company was ignored. [1](https://loerrach.virtualcitymap.de/app.config.json) [2](https://rhein-kreis-neuss.virtualcitymap.de/) [3](https://www.rbk-direkt.de/geoportal/nutzungsbedingungen) [4](https://luedenscheid.virtualcitymap.de/app.config.json) [5](https://kreis-mettmann.virtualcitymap.de/app.config.json) |
| Regionalverband Ruhr: "Bochum 3D Mesh 2024" | 1 | unknown | The viewer's configuration gives dl-de/by-2-0 to its other mesh layers (found), but does not list this one. [1](https://3d.ruhr/app.config.json) |
| Stadt Remscheid: mesh 2025 | 1 | unknown | The viewer gives dl-de/zero-2-0 to the 2019 and 2022 meshes (found); the 2025 one is not listed. [1](https://remscheid.virtualcitymap.de/) |
| Land Oberösterreich | 14 | unknown | Open data of the Land are CC BY 4.0, but the mesh is not among the listed datasets. [1](https://www.land-oberoesterreich.gv.at/opendata.htm) |
| Gemeente Rotterdam | 6 | unknown | The "Rotterdam 3D" record (Public Domain Mark) describes the building model; the photomesh is not covered by it. [1](https://data.overheid.nl/dataset/10230-rotterdam-3d) [2](https://www.3drotterdam.nl/) [3](https://www.rotterdam.nl/rotterdam-in-3d) |
| Polish ObliView hosts (Łódź and others) |  | unknown | The viewers' REGULAMIN pages were not readable by a plain request; Łódź's page names no licence. The national catalogue (dane.gov.pl) did not answer. |
| IPPUC, Curitiba | 31 | unknown | The site says its data are for information only ("caráter meramente informativo"); no licence is named. |
| Xunta de Galicia | 13 | unknown | The legal notice allows reuse of the xunta.gal portal's content with the source cited; it names no licence and is about that portal, not the 3D services. [1](https://www.xunta.gal/aviso-legal-do-portal-da-xunta) |
| Auckland Council | 16 | unknown | The council's terms page refused the request (406). The entries carry a constraint text of their own ("prepared exclusively for…"), which the licence reader keeps as it is. |
| Nottingham City Council | 4 | mixed: left as they are | Of its 100 most viewed public items, 73 state nothing, 8 are under the Open Government Licence, 7 are "for personal use only", and the Metrovista photomeshes are restricted to the council's own apps (those are in restricted-meshes). No term covers its own drone meshes and splats (Council House, Bendigo, Victoria Embankment): they stay unknown. [1](https://www.arcgis.com/sharing/rest/search?q=orgid:yvqphKcf9bBSnjX1&sortField=numViews&sortOrder=desc&num=100&f=json) |
| Ulaanbaatar, Hualien County, Queensland (QSpatial), Tallinn |  | unknown | No terms found for the 3D services on the publishers' portals. |
| Organisations whose portal gives no public name |  | unknown | Nothing to read: no name, no site, items without terms. |

## Round 3: small-scans in the composite sets

`small-scans` keeps every entry and its own endpoint. The composite sets now read it like an open set, entry by
entry: `open` takes its open-licence entries, `open-nc` the Creative Commons NC/ND ones, `licence-unknown` the ones
that state nothing. `world` has no licence rule (it already serves vendor demos, restricted data and the unknown
class), so it takes all of them, the restricted ones included; `world-small`, `world-large` and `world-all` follow.
Now: open 18, NC/ND 0, other restricting terms 93, unknown 154.

## Round 3, list (a): the 177 "unidentified" drops that stayed out

Round 1 removed them because nothing identified them; round 2 read them again one by one and kept them out. Widest first.

| name | place | width | reason | publisher | link |
|---|---|--:|---|---|---|
| Klamath Falls — Lidar OI 2 lasd | Klamath Falls, USA | 1,937 m | unidentified | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FLidar_OI_2_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| San Rafael — B15 B16 IntegratedMesh | San Rafael, CRI | 1,819 m | unidentified | Municipalidad de Escazú | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fw4pn0WDRX2ot3989%252Farcgis%252Frest%252Fservices%252FB15_B16_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| Sungai Seluang — atNs | Sungai Seluang, MYS | 1,755 m | unidentified | ArcGIS Online organisation PSm4cF22fVQYzT2b | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPSm4cF22fVQYzT2b%252Farcgis%252Frest%252Fservices%252FatNs%252FSceneServer%26cache%3Dnone) |
| Crowsnest Pass — LC D2M High Textured Mesh | Crowsnest Pass, CAN | 1,720 m | unidentified | ArcGIS Online organisation xYjDUN35YwdCEcMm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FxYjDUN35YwdCEcMm%252Farcgis%252Frest%252Fservices%252FLC_D2M_High_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Selbyville — PointCloudSceneLayerPackage | Selbyville, USA | 1,703 m | unidentified | ArcGIS Online organisation 4BIAI8PdpGXV095i | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F4BIAI8PdpGXV095i%252Farcgis%252Frest%252Fservices%252FPointCloudSceneLayerPackage%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Acoria — mesh3D 3D Mesh | Acoria, PER | 1,665 m | unidentified | ArcGIS Online organisation T7sgTk6nDPV4rJMR | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT7sgTk6nDPV4rJMR%252Farcgis%252Frest%252Fservices%252Fmesh3D_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Hopkins — Th 169 Textured Mesh | Hopkins, USA | 1,649 m | unidentified | WSB | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaDVuwZJfhoSYo0Ie%252Farcgis%252Frest%252Fservices%252FTh_169_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Gdańsk — I 05 Project1 slpk | Gdańsk, POL | 1,612 m | unidentified | ArcGIS Online organisation JhhmtY9jrMLorbTM | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJhhmtY9jrMLorbTM%252Farcgis%252Frest%252Fservices%252FI_05_Project1_slpk%252FSceneServer%26cache%3Dnone) |
| State College — MyOutputSLPK 1, point cloud | State College, USA | 1,534 m | unidentified | Esri Startup Program | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fq7zPNeKmTWeh7Aor%252Farcgis%252Frest%252Fservices%252FMyOutputSLPK_1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Potsdam — LIDAR 3D BW | Potsdam, USA | 1,519 m | unidentified | Clarkson University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FLNyGjxxQBXWW0vo0%252Farcgis%252Frest%252Fservices%252FLIDAR_3D_BW_WSL3%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jelutong — JHB05 20250518 | Jelutong, MYS | 1,453 m | unidentified | ArcGIS Online organisation ZOkQdkinqWcKV1Xo | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FZOkQdkinqWcKV1Xo%252Farcgis%252Frest%252Fservices%252FJHB05_20250518%252FSceneServer%26cache%3Dnone) |
| Singapore — MyPointCloud | Singapore, SGP | 1,444 m | unidentified | NParks | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs5gdswleLl0QthYa%252Farcgis%252Frest%252Fservices%252Foutput%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sinjhuangzih — B09 F01 Mesh | Sinjhuangzih, TWN | 1,431 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F89UtaIS8RICl3XAp%252Farcgis%252Frest%252Fservices%252FB09_F01_Mesh%252FSceneServer%26cache%3Dnone) |
| Linkou District — 3D textured mesh Textured Mesh | Linkou District, TWN | 1,400 m | unidentified | ArcGIS Online organisation tVmMUEViFfyHBZvj | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtVmMUEViFfyHBZvj%252Farcgis%252Frest%252Fservices%252F3D_textured_mesh_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Indre Østfold — cloud merged, point cloud | Indre Østfold, NOR | 1,371 m | unidentified | ArcGIS Online organisation mRyaNKJHhgaMpANU | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FmRyaNKJHhgaMpANU%252Farcgis%252Frest%252Fservices%252Fcloud_merged%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Rishon Letsiyon — N 20 05 2025 IntegratedMesh | Rishon Letsiyon, ISR | 1,304 m | unidentified | ArcGIS Online organisation eTp6VG2dxucKy9y6 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FeTp6VG2dxucKy9y6%252Farcgis%252Frest%252Fservices%252FN_20_05_2025_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| Ancón — Nube de Puntos Point Cloud | Ancón, PAN | 1,274 m | unidentified | Universidad Tecnológica de Panamá | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fg8UFRtSVbIQ13QqQ%252Farcgis%252Frest%252Fservices%252FNube_de_Puntos_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jelutong — JHB05 20250721 | Jelutong, MYS | 1,242 m | unidentified | ArcGIS Online organisation ZOkQdkinqWcKV1Xo | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FZOkQdkinqWcKV1Xo%252Farcgis%252Frest%252Fservices%252FJHB05_20250721%252FSceneServer%26cache%3Dnone) |
| East District — 3d model final | East District, TWN | 1,234 m | unidentified | ArcGIS Online organisation yqmzFsAzBUNEIWLw | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FyqmzFsAzBUNEIWLw%252Farcgis%252Frest%252Fservices%252F3d_model_final%252FSceneServer%26cache%3Dnone) |
| Calw — Mesh101 | Calw, DEU | 1,162 m | test | Esri JSAPI | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FV6ZHFr6zdgNZuVG0%252Farcgis%252Frest%252Fservices%252FMesh101%252FSceneServer%26cache%3Dnone) |
| Sinjhuangzih — B09 01 3DGS | Sinjhuangzih, TWN | 1,161 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2F89UtaIS8RICl3XAp%2Farcgis%2Frest%2Fservices%2FB09_01_3DGS%2F3DTilesServer%2Ftileset.json) |
| Badajoz — Mesh v4 | Badajoz, ESP | 1,158 m | twin | ArcGIS Online organisation 5xc7QtokHGP3L52z | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F5xc7QtokHGP3L52z%252Farcgis%252Frest%252Fservices%252FMesh_v4%252FSceneServer%26cache%3Dnone) |
| Bokeelia — lidar output slpk | Bokeelia, USA | 1,149 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0MSEUqKaxRlEPj5g%252Farcgis%252Frest%252Fservices%252Flidar_output_slpk%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lone Pine — T32 1 01172018 point cloud | Lone Pine, USA | 1,104 m | unidentified | ArcGIS Online organisation 0TgZAtU5omizWGob | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0TgZAtU5omizWGob%252Farcgis%252Frest%252Fservices%252FT32_1_01172018_point_cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Longjing District — 3D model | Longjing District, TWN | 1,102 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F89UtaIS8RICl3XAp%252Farcgis%252Frest%252Fservices%252F3D_model%252FSceneServer%26cache%3Dnone) |
| Kiryat Gat — 26 12 2023 BNN | Kiryat Gat, ISR | 1,100 m | unidentified | ArcGIS Online organisation 3dwvIJuk8bEEl2XB | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F3dwvIJuk8bEEl2XB%252Farcgis%252Frest%252Fservices%252F26_12_2023_BNN%252FSceneServer%26cache%3Dnone) |
| Franklin — CH LAS Points | Franklin, USA | 1,071 m | unidentified | ArcGIS Online organisation TH5PA42N1vILWgxM | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FTH5PA42N1vILWgxM%252Farcgis%252Frest%252Fservices%252FCH_LAS_Points%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gaussian splat layer WGS — 1.6 GB Gaussian splats | Morgan City, USA | 1,060 m | unidentified | ArcGIS Online organisation Brg1qbmzmFn7JtpX | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FBrg1qbmzmFn7JtpX%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer_WGS%2F3DTilesServer%2Ftileset.json) |
| Großweil — 672 5281 las class | Großweil, DEU | 1,060 m | unidentified | ArcGIS Demoportal Esri Deutschland & Schweiz | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJhD3NyxTJcNiae8J%252Farcgis%252Frest%252Fservices%252F672_5281_las_class%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gaussian splat layer — 1.3 GB Gaussian splats | Kangasala, FIN | 1,043 m | unidentified | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles-eu1.arcgis.com%2F9R0NNGf54a0LP2Tx%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Kiryat Gat — MESH 04032024 | Kiryat Gat, ISR | 960 m | unidentified | ArcGIS Online organisation 3dwvIJuk8bEEl2XB | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F3dwvIJuk8bEEl2XB%252Farcgis%252Frest%252Fservices%252FMESH_04032024%252FSceneServer%26cache%3Dnone) |
| Lompoc — Points 1216 lasd | Lompoc, USA | 894 m | unidentified | Center for Geographic Analysis @Harvard University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FqN3V93cYGMKQCOxL%252Farcgis%252Frest%252Fservices%252FPoints_1216_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bar Harbor — points las | Bar Harbor, USA | 858 m | unidentified | College of the Atlantic GIS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0EOqWPtpCmgQr2ay%252Farcgis%252Frest%252Fservices%252Fpoints_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Montreal — c61789 70723 NAD83, point cloud | Montreal, CAN | 852 m | unidentified | ArcGIS Online organisation Cot8RFbS9HHqGXea | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FCot8RFbS9HHqGXea%252Farcgis%252Frest%252Fservices%252Fc61789_70723_NAD83%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Nalaikh — Gan01 mesh slpk | Nalaikh, MNG | 834 m | unidentified | ArcGIS Online organisation iErGCwr6emXIFjPR | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiErGCwr6emXIFjPR%252Farcgis%252Frest%252Fservices%252FGan01_mesh_slpk%252FSceneServer%26cache%3Dnone) |
| Bogotá — Malla DSM | Bogotá, COL | 812 m | unidentified | Fiscalia General de la Nacion | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Flq8KepGWoqMa93pJ%252Farcgis%252Frest%252Fservices%252FMalla_DSM%252FSceneServer%26cache%3Dnone) |
| Wadena — Final Model DSM Mesh | Wadena, USA | 792 m | unidentified | ArcGIS Online organisation a1cA5pY1R6S7f70F | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fa1cA5pY1R6S7f70F%252Farcgis%252Frest%252Fservices%252FFinal_Model_DSM_Mesh%252FSceneServer%26cache%3Dnone) |
| 's-Hertogenbosch — LIDAR RGB On | 's-Hertogenbosch, NLD | 771 m | unidentified | ArcGIS Online organisation OPBDDktsPZ4DVPSk | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FOPBDDktsPZ4DVPSk%252Farcgis%252Frest%252Fservices%252FLIDAR_RGB_On%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Iwate — R051201 3D メッシュ | Iwate, JPN | 768 m | works-survey | 水土里情報ポータルサイト | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Ft2DiVWqSr8z6f9DT%252Farcgis%252Frest%252Fservices%252FR051201_3D_%25E3%2583%25A1%25E3%2583%2583%25E3%2582%25B7%25E3%2583%25A5%252FSceneServer%26cache%3Dnone) |
| Amersfoort — PN 3D Textured Mesh | Amersfoort, NLD | 768 m | unidentified | Esri Nederland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FemS4w7iyWEQiulAb%252Farcgis%252Frest%252Fservices%252FPN_3D_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Liestal — Gaussian splat layer | Liestal, CHE | 737 m | unidentified | HNIT-BALTIC UAB ArcGIS Online demo paskyra | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FKHzhZXYS8CTaNb84%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Wadena — Final Model 3D Mesh | Wadena, USA | 717 m | unidentified | ArcGIS Online organisation a1cA5pY1R6S7f70F | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fa1cA5pY1R6S7f70F%252Farcgis%252Frest%252Fservices%252FFinal_Model_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Babensham — SB 6 | Babensham, DEU | 702 m | unidentified | ArcGIS Online organisation BBnhpy8H9QlVNqX6 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FBBnhpy8H9QlVNqX6%252Farcgis%252Frest%252Fservices%252FSB_6%252FSceneServer%26cache%3Dnone) |
| Calasparra — Mesh Project | Calasparra, ESP | 695 m | unidentified | Servicios Estratégicos EEAP | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F4rgJpqnfB50qanYz%252Farcgis%252Frest%252Fservices%252FMesh_Project%252FSceneServer%26cache%3Dnone) |
| Armonk — Mesh Project | Armonk, USA | 693 m | unidentified | Livingston Farm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FDv6cgDvVtm8dWeK2%252Farcgis%252Frest%252Fservices%252FMesh_Project%252FSceneServer%26cache%3Dnone) |
| Sarasota — Point Cloud lasd | Sarasota, USA | 666 m | unidentified | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FPoint_Cloud_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| São Paulo — Map1 3D, point cloud | São Paulo, BRA | 615 m | unidentified | Imagem - Inteligência Geográfica inspirando o futuro | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FqFQYQQeTXZSPY7Fs%252Farcgis%252Frest%252Fservices%252FMap1_3D_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gaussian splat layer3 — 7.8 GB Gaussian splats | Stuttgart, DEU | 601 m | unidentified | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FuujCiiEZAflDbdxE%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer3%2F3DTilesServer%2Ftileset.json) |
| Winter Haven — WH Mesh | Winter Haven, USA | 590 m | unidentified | ArcGIS Urban Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FcbDaIA5xFnHBUlC1%252Farcgis%252Frest%252Fservices%252FWH_Mesh%252FSceneServer%26cache%3Dnone) |
| Erdene — Gan02 mesh slpk | Erdene, MNG | 580 m | unidentified | ArcGIS Online organisation iErGCwr6emXIFjPR | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiErGCwr6emXIFjPR%252Farcgis%252Frest%252Fservices%252FGan02_mesh_slpk%252FSceneServer%26cache%3Dnone) |
| Papakura — 2021 04 23 SH22 REV3 v17 | Papakura, NZL | 570 m | unidentified | ArcGIS Online organisation 1lplwYilIlo008hQ | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F1lplwYilIlo008hQ%252Farcgis%252Frest%252Fservices%252F2021_04_23_SH22_REV3_v17%252FSceneServer%26cache%3Dnone) |
| Madrid — VE1706 B, point cloud | Madrid, ESP | 559 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1706_B%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hokkaido — No31 20250915 | Hokkaido, JPN | 553 m | unidentified | RakunoGakuenUniversity | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FvtIFKqGmW1wohBxY%252Farcgis%252Frest%252Fservices%252FNo31_20250915%252FSceneServer%26cache%3Dnone) |
| Melgaço — 2LOD | Melgaço, PRT | 543 m | unidentified | Centro de Informação Geoespacial do Exército | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQX2F446cPokQNF9q%252Farcgis%252Frest%252Fservices%252F2LOD%252FSceneServer%26cache%3Dnone) |
| Royal Oak — DV Lidar 6499 | Royal Oak, USA | 533 m | unidentified | ESRI | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F2Pv4ow3pE6NFC9SW%252Farcgis%252Frest%252Fservices%252FDV_Lidar_6499%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lompoc — clip 1216 lasd | Lompoc, USA | 517 m | unidentified | Center for Geographic Analysis @Harvard University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FqN3V93cYGMKQCOxL%252Farcgis%252Frest%252Fservices%252Fclip_1216_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vilnius — KT 897, point cloud | Vilnius, LTU | 514 m | unidentified | Vilniaus erdvinių duomenų portalas | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FusA3lHW20rGU6glp%252Farcgis%252Frest%252Fservices%252FKT_897%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Emmen — Area H, point cloud | Emmen, NLD | 512 m | unidentified | University of Amsterdam | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FoHH89UxMvHCoKy6q%252Farcgis%252Frest%252Fservices%252FArea_H%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vilniaus miesto — KT 898, point cloud | Vilniaus miesto, LTU | 511 m | unidentified | Vilniaus erdvinių duomenų portalas | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FusA3lHW20rGU6glp%252Farcgis%252Frest%252Fservices%252FKT_898%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Rathangan — Scene Layer package 2023, point cloud | Rathangan, IRL | 507 m | unidentified | Maynooth University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJXsyb7NgEBa6bFlr%252Farcgis%252Frest%252Fservices%252FScene_Layer_package_2023%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ulricehamn — Punktmoln | Ulricehamn, SWE | 502 m | unidentified | Ulricehamns kommun | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FeUaMMZrkA4q5SNiq%252Farcgis%252Frest%252Fservices%252FPunktmoln%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — VE1706 C, point cloud | Madrid, ESP | 501 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1706_C%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jelgava — Gaussian splat layer | Jelgava, LVA | 490 m | unidentified | ArcGIS Online organisation NHstz1UzyOFqK7Bc | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FNHstz1UzyOFqK7Bc%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Owosso — Final Project 3D 3D Mesh | Owosso, USA | 488 m | unidentified | Lansing Community College | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlrXLHENgBJVACLgb%252Farcgis%252Frest%252Fservices%252FFinal_Project_3D_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Owosso — Final Project 3D 3D Point Cloud | Owosso, USA | 486 m | unidentified | Lansing Community College | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlrXLHENgBJVACLgb%252Farcgis%252Frest%252Fservices%252FFinal_Project_3D_3D_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — TC0511 SLPK, point cloud | Madrid, ESP | 483 m | unidentified | ArcGIS Online organisation wKWg6g7Ozgov9sfw | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwKWg6g7Ozgov9sfw%252Farcgis%252Frest%252Fservices%252FTC0511_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bluffton — 20180702 3D Textured Mesh | Bluffton, USA | 473 m | unidentified | Town of Bluffton Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FemqdvAOVfTSmahz0%252Farcgis%252Frest%252Fservices%252F20180702_3D_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Rufisque — Project UAS 2, point cloud | Rufisque, SEN | 468 m | unidentified | Spatial Sciences Institute | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FZIL9uO234SBBPGL7%252Farcgis%252Frest%252Fservices%252FProject_UAS_2_WSL2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Barcelona — LAS 52 SLPK | Barcelona, ESP | 468 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_52_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Haymarket — DSM Point Cloud | Haymarket, USA | 465 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0MSEUqKaxRlEPj5g%252Farcgis%252Frest%252Fservices%252FDSM_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hellín — GaussianSplats | Hellín, ESP | 463 m | unidentified | Preventas Europa | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles-eu1.arcgis.com%2F21i95OqxwQHqBRbA%2Farcgis%2Frest%2Fservices%2FGaussianSplats%2F3DTilesServer%2Ftileset.json) |
| Riverton — 146thLiDAR | Riverton, USA | 460 m | unidentified | HDR ArcGIS Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F04HiymDgLlsbhaV4%252Farcgis%252Frest%252Fservices%252F146thLiDAR%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Redlands — 5-15-2020 Point Cloud | Redlands, USA | 456 m | unidentified | Esri Information Design Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FmSjbjtHmNutpM9lf%252Farcgis%252Frest%252Fservices%252F5_15_2020_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| San Francisco — Gaussian splat layer | San Francisco, USA | 455 m | unidentified | McElhanney_EPN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FMMFJbI2shQQBiHzE%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Mudanjiang City — S2 SLPK 2024 Site Drone | Mudanjiang City, CHN | 452 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FXOvkSqDDbi6QLE5s%252Farcgis%252Frest%252Fservices%252FMuling_River_Bridge__v_26__WSL3%252FSceneServer%26cache%3Dnone) |
| Tucson — UA3DMesh | Tucson, USA | 448 m | unidentified | ArcGIS Online organisation 7pXSKI7IPfaZORZE | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F7pXSKI7IPfaZORZE%252Farcgis%252Frest%252Fservices%252FUA3DMesh%252FSceneServer%26cache%3Dnone) |
| Badalona — LAS SLPK | Badalona, ESP | 447 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| 3d model |  | 446 m | unidentified | ArcGIS Online organisation TRbKbEKVKCF4tDjK | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FTRbKbEKVKCF4tDjK%252Farcgis%252Frest%252Fservices%252F3d_model%252FSceneServer%26cache%3Dnone) |
| Madrid — VE1706 F, point cloud | Madrid, ESP | 443 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1706_F%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bluffton — 20180501 3D Textured Mesh | Bluffton, USA | 437 m | unidentified | Town of Bluffton Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FemqdvAOVfTSmahz0%252Farcgis%252Frest%252Fservices%252F20180501_3D_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| York — 90m point cloud las | York, GBR | 425 m | unidentified | York St John University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJj3gNLzA2RLIlpEN%252Farcgis%252Frest%252Fservices%252F90m_point_cloud_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — E2 NUBE PUNTOS | Madrid, ESP | 424 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FE2_NUBE_PUNTOS%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Redlands — scene Point Cloud | Redlands, USA | 422 m | unidentified | Esri Information Design Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FmSjbjtHmNutpM9lf%252Farcgis%252Frest%252Fservices%252Fscene_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arraijan — Gaussian splat layer | Arraijan, PAN | 405 m | unidentified | Universidad de Panamá | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FMZOCm6mM4GK0yUsP%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Andifli — 3D Mesh D2M 3D Mesh | Andifli, TUR | 401 m | unidentified | ArcGIS Online organisation 5hM12kUbM5soE48F | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F5hM12kUbM5soE48F%252Farcgis%252Frest%252Fservices%252F3D_Mesh_D2M_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Bluffton — 20180227 3D Textured Mesh | Bluffton, USA | 398 m | unidentified | Town of Bluffton Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FemqdvAOVfTSmahz0%252Farcgis%252Frest%252Fservices%252F20180227_3D_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| Badalona — LAS 44 SLPK | Badalona, ESP | 395 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_44_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ashdod — 04 11 2025 3D Mesh SLPK | Ashdod, ISR | 374 m | unidentified | ArcGIS Online organisation 4nb8L1ONIe8CUdRO | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F4nb8L1ONIe8CUdRO%252Farcgis%252Frest%252Fservices%252F04_11_2025_3D_Mesh_SLPK%252FSceneServer%26cache%3Dnone) |
| Ishikawa — PointCloud 3 L wm | Ishikawa, JPN | 371 m | unidentified | NiX | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlUrQ7xaYhQueLtyH%252Farcgis%252Frest%252Fservices%252FPointCloud_3_L_wm%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Exeter — 3D 3d mesh | Exeter, GBR | 371 m | unidentified | University of Exeter | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FN6Nhpnxaedla81he%252Farcgis%252Frest%252Fservices%252F3D_3d_mesh%252FSceneServer%26cache%3Dnone) |
| Barcelona — LAS 43 SLPK | Barcelona, ESP | 370 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_43_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| União das Freguesias de Idanha-a-Nova e Alcafozes — area2, point cloud | União das Freguesias de Idanha-a-Nova e  | 364 m | unidentified | Universidade NOVA de Lisboa - SIG | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNhGxI95gS5tRVltr%252Farcgis%252Frest%252Fservices%252Farea2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sant Adrià de Besòs — LAS 50 SLPK | Sant Adrià de Besòs, ESP | 358 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_50_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — PE1903, point cloud | Madrid, ESP | 351 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FPE1903%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Barcelona — LAS 37 SLPK | Barcelona, ESP | 348 m | unidentified | Universitat Autònoma de Barcelona | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FfwF8e4aLR6TRWtqM%252Farcgis%252Frest%252Fservices%252FLAS_37_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jácana — YDS2A Mesh | Jácana, PRI | 348 m | unidentified | Villanova University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FyCVH8H4hXcgEqeRw%252Farcgis%252Frest%252Fservices%252FYDS2A_Mesh%252FSceneServer%26cache%3Dnone) |
| Barcelona — LAS 15 | Barcelona, ESP | 346 m | unidentified | Universitat Autònoma de Barcelona | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FfwF8e4aLR6TRWtqM%252Farcgis%252Frest%252Fservices%252FLAS_15%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| União das Freguesias de Idanha-a-Nova e Alcafozes — area4, point cloud | União das Freguesias de Idanha-a-Nova e  | 346 m | unidentified | Universidade NOVA de Lisboa - SIG | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNhGxI95gS5tRVltr%252Farcgis%252Frest%252Fservices%252Farea4%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bradford — Gaussian splat layer | Bradford, GBR | 345 m | unidentified | City of Bradford Metropolitan District Council | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FrHGNstl3otnMz0Zr%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| União das Freguesias de Idanha-a-Nova e Alcafozes — area3, point cloud | União das Freguesias de Idanha-a-Nova e  | 329 m | unidentified | Universidade NOVA de Lisboa - SIG | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNhGxI95gS5tRVltr%252Farcgis%252Frest%252Fservices%252Farea3%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| San Marcos — LIDAR Scene 3412 | San Marcos, USA | 329 m | unidentified | Palomar College | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FrvD4Y1nm1VbVDxJv%252Farcgis%252Frest%252Fservices%252FLIDAR_Scene_3412%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Santa Ana — CC 20171129 mesh | Santa Ana, USA | 327 m | unidentified | OC Public Works | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FUXmFoWC7yDHcDN5Q%252Farcgis%252Frest%252Fservices%252FCC_20171129_mesh%252FSceneServer%26cache%3Dnone) |
| Haymarket — RGB Point Cloud (m) | Haymarket, USA | 320 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0MSEUqKaxRlEPj5g%252Farcgis%252Frest%252Fservices%252FRGBPointCloudPER_PointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Santa Ana — CC20171114 mesh | Santa Ana, USA | 317 m | unidentified | OC Public Works | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FUXmFoWC7yDHcDN5Q%252Farcgis%252Frest%252Fservices%252FCC20171114_mesh%252FSceneServer%26cache%3Dnone) |
| Facatativá — SCENE LIDAR | Facatativá, COL | 314 m | unidentified | ArcGIS Online organisation EWJUstPISWocoX0H | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FEWJUstPISWocoX0H%252Farcgis%252Frest%252Fservices%252FSCENE_LIDAR%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Harbin City — SLPK | Harbin City, CHN | 313 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FXOvkSqDDbi6QLE5s%252Farcgis%252Frest%252Fservices%252FMayan_River_Bridge_WSL2%252FSceneServer%26cache%3Dnone) |
| Armavir — Site 2 | Armavir, ARM | 312 m | unidentified | Children of Armenia Charitable Fund | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FBVcs0lALbSUmGbIK%252Farcgis%252Frest%252Fservices%252FSite_2%252FSceneServer%26cache%3Dnone) |
| Camp Pendleton — P4 27 | Camp Pendleton, USA | 312 m | unidentified | Spatial Sciences Institute | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FZIL9uO234SBBPGL7%252Farcgis%252Frest%252Fservices%252FP4_27%252FSceneServer%26cache%3Dnone) |
| Armavir — Site 3 | Armavir, ARM | 305 m | unidentified | Children of Armenia Charitable Fund | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FBVcs0lALbSUmGbIK%252Farcgis%252Frest%252Fservices%252FSite_3%252FSceneServer%26cache%3Dnone) |
| Nyhamnsläge — BB941 3d mesh | Nyhamnsläge, SWE | 303 m | unidentified | ArcGIS Online organisation gNk8M7PwzoxRrImj | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgNk8M7PwzoxRrImj%252Farcgis%252Frest%252Fservices%252FBB941_3d_mesh%252FSceneServer%26cache%3Dnone) |
| Madrid — E5 NUBE PUNTOS | Madrid, ESP | 302 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FE5_NUBE_PUNTOS%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Yucaipa — BDP1 3D Mesh | Yucaipa, USA | 300 m | unidentified | ArcGIS Online organisation tDrUQdD8ewC2u2F4 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtDrUQdD8ewC2u2F4%252Farcgis%252Frest%252Fservices%252FBDP1_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Andijk — LWS2 WSL1 | Andijk, NLD | 295 m | unidentified | ArcGIS Online organisation 29Ooly2Kuw0F8EBb | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F29Ooly2Kuw0F8EBb%252Farcgis%252Frest%252Fservices%252FLWS2_WSL1%252FSceneServer%26cache%3Dnone) |
| União das Freguesias de Idanha-a-Nova e Alcafozes — area1, point cloud | União das Freguesias de Idanha-a-Nova e  | 294 m | unidentified | Universidade NOVA de Lisboa - SIG | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNhGxI95gS5tRVltr%252Farcgis%252Frest%252Fservices%252Farea1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Houston — 22 011257 | Houston, USA | 293 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252F22_011257%252FSceneServer%26cache%3Dnone) |
| Madrid — VE1803, point cloud | Madrid, ESP | 287 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1803%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — VE1902, point cloud | Madrid, ESP | 286 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1902%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sinjhuangzih — B09 S01 3DGS | Sinjhuangzih, TWN | 284 m | unidentified | ArcGIS Online organisation 89UtaIS8RICl3XAp | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2F89UtaIS8RICl3XAp%2Farcgis%2Frest%2Fservices%2FB09_S01_3DGS%2F3DTilesServer%2Ftileset.json) |
| Tokeland — Project B 3D DSM Mesh | Tokeland, USA | 278 m | unidentified | The Evergreen State College (TESC) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0IbpLwS460cn4psv%252Farcgis%252Frest%252Fservices%252FProject_B_3D_DSM_Mesh%252FSceneServer%26cache%3Dnone) |
| Armavir — Site 1 | Armavir, ARM | 271 m | unidentified | Children of Armenia Charitable Fund | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FBVcs0lALbSUmGbIK%252Farcgis%252Frest%252Fservices%252FSite_1%252FSceneServer%26cache%3Dnone) |
| Salt Lake City — 47G PointCloud | Salt Lake City, USA | 254 m | unidentified | TransformXD | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F4sm59ropIKr9KMBe%252Farcgis%252Frest%252Fservices%252F47G_PointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Münster — Scene Layer, point cloud | Münster, DEU | 252 m | unidentified | UNI-MS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FW47q82gM5Y2xNen1%252Farcgis%252Frest%252Fservices%252FScene_Layer%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Londonderry Derry — Gaussian splat layer | Londonderry Derry, GBR | 252 m | unidentified | Esri Ireland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FpMnvm7HXxTmNXxGi%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Sant Adrià de Besòs — LAS 54 SLPK | Sant Adrià de Besòs, ESP | 250 m | works-survey | Autoritat del Transport Metropolità | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaGlCwmlLujfdInI8%252Farcgis%252Frest%252Fservices%252FLAS_54_SLPK%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Baltimore — Drone RGB PointCloud | Baltimore, USA | 247 m | unidentified | ArcGIS Online organisation 0MSEUqKaxRlEPj5g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0MSEUqKaxRlEPj5g%252Farcgis%252Frest%252Fservices%252FDrone_RGB_PointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Redlands — jmt1a1b 4326, point cloud | Redlands, USA | 247 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpmcEyn9tLWCoX7Dm%252Farcgis%252Frest%252Fservices%252Fjmt1a1b_4326%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Pearland — PD | Pearland, USA | 240 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252FPD%252FSceneServer%26cache%3Dnone) |
| Brindisi — TZ00012901, point cloud | Brindisi, ITA | 236 m | unidentified | ArcGIS Online organisation lY0By1TVrNVXFf6Y | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlY0By1TVrNVXFf6Y%252Farcgis%252Frest%252Fservices%252FTZ00012901%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Potsdam — Sceneyyy, point cloud | Potsdam, USA | 236 m | unidentified | Clarkson University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FLNyGjxxQBXWW0vo0%252Farcgis%252Frest%252Fservices%252FSceneyyy_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Redlands — gc area1 rgb, point cloud | Redlands, USA | 234 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpmcEyn9tLWCoX7Dm%252Farcgis%252Frest%252Fservices%252Fgc_area1_rgb%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ocean City — Dam3 NAL DSM Mesh | Ocean City, USA | 229 m | unidentified | The Evergreen State College (TESC) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0IbpLwS460cn4psv%252Farcgis%252Frest%252Fservices%252FDam3_NAL_DSM_Mesh%252FSceneServer%26cache%3Dnone) |
| Madrid — VI1010, point cloud | Madrid, ESP | 228 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVI1010%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — VI1004, point cloud | Madrid, ESP | 224 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVI1004%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ocean City — Dam3 NAL 3D Mesh | Ocean City, USA | 221 m | unidentified | The Evergreen State College (TESC) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0IbpLwS460cn4psv%252Farcgis%252Frest%252Fservices%252FDam3_NAL_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Tokeland — Project B 3D 3D Point Cloud | Tokeland, USA | 216 m | unidentified | The Evergreen State College (TESC) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0IbpLwS460cn4psv%252Farcgis%252Frest%252Fservices%252FProject_B_3D_3D_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jinhu Township — K0207 25 15 15 | Jinhu Township, TWN | 209 m | unidentified | ArcGIS Online organisation tVmMUEViFfyHBZvj | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtVmMUEViFfyHBZvj%252Farcgis%252Frest%252Fservices%252FK0207_25_15_15%252FSceneServer%26cache%3Dnone) |
| Taoyuan City — 33 V2 | Taoyuan City, TWN | 203 m | unidentified | ArcGIS Online organisation xwWVj9OHG4mgSUyb | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FxwWVj9OHG4mgSUyb%252Farcgis%252Frest%252Fservices%252F33_V2%252FSceneServer%26cache%3Dnone) |
| Redlands — jmt1a 4326, point cloud | Redlands, USA | 186 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpmcEyn9tLWCoX7Dm%252Farcgis%252Frest%252Fservices%252Fjmt1a_4326%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Winschoten — TM254202 1, point cloud | Winschoten, NLD | 185 m | unidentified | ArcGIS Online organisation q0GeIr1g2dxULjyp | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252Fq0GeIr1g2dxULjyp%252Farcgis%252Frest%252Fservices%252FTM254202_1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Pearland — FS1 | Pearland, USA | 176 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252FFS1%252FSceneServer%26cache%3Dnone) |
| Redlands — d2m 3d mesh 3D Mesh | Redlands, USA | 174 m | unidentified | ArcGIS Online organisation EJxDulg3fAmftguX | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FEJxDulg3fAmftguX%252Farcgis%252Frest%252Fservices%252Fd2m_3d_mesh_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Manvel — 22008515 SLPK | Manvel, USA | 171 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252F22008515_SLPK%252FSceneServer%26cache%3Dnone) |
| Pearland — m300 high res | Pearland, USA | 171 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252Fm300_high_res%252FSceneServer%26cache%3Dnone) |
| Düsseldorf — Gaussian splat layer | Düsseldorf, DEU | 166 m | unidentified | Greenland Prod | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FtHBOvAsUcASAVjdJ%2Farcgis%2Frest%2Fservices%2FGaussian_splat_layer%2F3DTilesServer%2Ftileset.json) |
| Santa Ana — CAN2022vGIS | Santa Ana, USA | 164 m | unidentified | OC Public Works | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FUXmFoWC7yDHcDN5Q%252Farcgis%252Frest%252Fservices%252FCAN2022vGIS%252FSceneServer%26cache%3Dnone) |
| Mudanjiang City — SLPK | Mudanjiang City, CHN | 161 m | unidentified | ArcGIS Online organisation XOvkSqDDbi6QLE5s | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FXOvkSqDDbi6QLE5s%252Farcgis%252Frest%252Fservices%252FCER_Huli_Riv_Bridge_3_WSL2%252FSceneServer%26cache%3Dnone) |
| Lillestrøm — Mesh Project 25833 | Lillestrøm, NOR | 147 m | unidentified | Beredskapsportal | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FWZAkb9sLC2arWRZ2%252Farcgis%252Frest%252Fservices%252FMesh_Project_25833%252FSceneServer%26cache%3Dnone) |
| Madrid — VI1006, point cloud | Madrid, ESP | 142 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVI1006%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Wörthsee — 3dMesh 3D Mesh | Wörthsee, DEU | 142 m | unidentified | Imagem - Inteligência Geográfica inspirando o futuro | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FqFQYQQeTXZSPY7Fs%252Farcgis%252Frest%252Fservices%252F3dMesh_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Pearland — 22001639 SLPK | Pearland, USA | 141 m | unidentified | City of Pearland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FiJ6DPCVBtManqbJU%252Farcgis%252Frest%252Fservices%252F22001639_SLPK%252FSceneServer%26cache%3Dnone) |
| Karlstad — las point cloud 3D Mesh | Karlstad, SWE | 133 m | unidentified | ArcGIS Online organisation cnClA21cmX6tIKV5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FcnClA21cmX6tIKV5%252Farcgis%252Frest%252Fservices%252Flas_point_cloud_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Redlands — jmt3a 4326, point cloud | Redlands, USA | 132 m | unidentified | ArcGIS Online organisation pmcEyn9tLWCoX7Dm | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpmcEyn9tLWCoX7Dm%252Farcgis%252Frest%252Fservices%252Fjmt3a_4326%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Karlstad — las point cloud Point Cloud | Karlstad, SWE | 131 m | unidentified | ArcGIS Online organisation cnClA21cmX6tIKV5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FcnClA21cmX6tIKV5%252Farcgis%252Frest%252Fservices%252Flas_point_cloud_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Las Vegas — Drone Mesh | Las Vegas, USA | 129 m | unidentified | City of Las Vegas | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FF1v0ufATbBQScMtY%252Farcgis%252Frest%252Fservices%252FDrone_Mesh%252FSceneServer%26cache%3Dnone) |
| Somis — SP 06 30 26 f21 3D Mesh 3D Mesh | Somis, USA | 129 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_30_26_f21_3D_Mesh_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| West Bay — 3D VDT WebAux gnd | West Bay, CYM | 128 m | unidentified | ArcGIS Online organisation 8W4PxGWakTzbdhCB | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F8W4PxGWakTzbdhCB%252Farcgis%252Frest%252Fservices%252F3D_VDT_WebAux_gnd%252FSceneServer%26cache%3Dnone) |
| Madrid — VE1802, point cloud | Madrid, ESP | 122 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1802%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Brig-Glis — Project UAS 2, point cloud | Brig-Glis, CHE | 119 m | unidentified | Spatial Sciences Institute | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FZIL9uO234SBBPGL7%252Farcgis%252Frest%252Fservices%252FProject_UAS_2_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — PI0503, point cloud | Madrid, ESP | 118 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FPI0503%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Somis — SP 06 29 26 f22 v2 3D Mesh | Somis, USA | 117 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f22_v2_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Madrid — VI0408 10mm, point cloud | Madrid, ESP | 116 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVI0408_10mm%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bolton — hw rgb pointclouds | Bolton, USA | 109 m | unidentified | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252Fhw_rgb_pointclouds_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — VE0811, point cloud | Madrid, ESP | 104 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE0811%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Madrid — VE1706 E, point cloud | Madrid, ESP | 98 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1706_E%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ocean City — Dam2 NAL DSM Mesh | Ocean City, USA | 95 m | unidentified | The Evergreen State College (TESC) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0IbpLwS460cn4psv%252Farcgis%252Frest%252Fservices%252FDam2_NAL_DSM_Mesh%252FSceneServer%26cache%3Dnone) |
| Madrid — VE1903, point cloud | Madrid, ESP | 86 m | unidentified | Ayuntamiento de Madrid | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FUrtTdLP2PYSxwtI6%252Farcgis%252Frest%252Fservices%252FVE1903%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Pademangan — Scene WSL2 | Pademangan, IDN | 83 m | unidentified | ArcGIS Online organisation CJgMBrXqoikTa11r | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FCJgMBrXqoikTa11r%252Farcgis%252Frest%252Fservices%252FScene_WSL2%252FSceneServer%26cache%3Dnone) |
| Somis — SP 06 29 26 f22 v2 3D Point Cloud | Somis, USA | 78 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f22_v2_3D_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Cursi — TZ00001293, point cloud | Cursi, ITA | 74 m | unidentified | ArcGIS Online organisation lY0By1TVrNVXFf6Y | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlY0By1TVrNVXFf6Y%252Farcgis%252Frest%252Fservices%252FTZ00001293%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Somis — SP 06 29 26 f20 f21 v2 3D Mesh | Somis, USA | 67 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f20_f21_v2_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Melpignano — TZ00001258, point cloud | Melpignano, ITA | 55 m | unidentified | ArcGIS Online organisation qjQ2Bz6XRd1GLYW8 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FqjQ2Bz6XRd1GLYW8%252Farcgis%252Frest%252Fservices%252FTZ00001258%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Demi-Quartier — 9 23 2025 las | Demi-Quartier, FRA | 52 m | unidentified | Esri Humanitarian GIS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fb6K13qSICJnvAnes%252Farcgis%252Frest%252Fservices%252F9_23_2025_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Belize — 3d model | Belize, BLZ | 45 m | unidentified | ArcGIS Online organisation z7w2VqxCLzCwZuqB | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fz7w2VqxCLzCwZuqB%252Farcgis%252Frest%252Fservices%252F3d_model%252FSceneServer%26cache%3Dnone) |
| Somis — SP 06 29 26 f20 3D Mesh | Somis, USA | 43 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f20_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Somis — SP 06 29 26 f20 f21 v2 3D Point Cloud | Somis, USA | 38 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f20_f21_v2_3D_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Somis — 06 29 26 f22 3DMesh 3D Mesh | Somis, USA | 33 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252F06_29_26_f22_3DMesh_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Somis — SP 06 29 26 f20 3D Point Cloud | Somis, USA | 27 m | unidentified | Loyola Marymount University | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FT3FSmui8zLfsD6P1%252Farcgis%252Frest%252Fservices%252FSP_06_29_26_f20_3D_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |

## Round 3, list (b): the 211 class extracts without a class name in their reason

Each is one class (ground, buildings, vegetation, wires…) cut from a point cloud. The question was where the cloud
comes from:

- **176 from a public lidar programme** (national, state, county or city lidar, like IGN's LiDAR HD): 84 name the programme in their title or summary, 92 are read from the publisher's practice and the footprint;
- **35 from the publisher's own project scan** (a drone, mobile-mapping or corridor survey): 15 say so, 20 are read from the publisher and the footprint.

The split is a reading of titles, summaries, publishers and footprints, not of each file's lineage: "read from" rows are the weaker ones.

| name | width | from | basis | why | publisher | link |
|---|--:|---|---|---|---|---|
| Halden — Saugbrugs2, point cloud | 2,311 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | ArcGIS Online organisation 11d3pK26AR5cueFZ | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F11d3pK26AR5cueFZ%252Farcgis%252Frest%252Fservices%252FSaugbrugs2_WSL3%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vysoké Tatry — Lidar vegetacia | 614 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation dZfTTPDQrvxsReNS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FdZfTTPDQrvxsReNS%252Farcgis%252Frest%252Fservices%252FLidar_vegetacia%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gränichen — Gränichen Punktwolke Vegetation | 435 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation gQRywaGfHWDDVIqO | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgQRywaGfHWDDVIqO%252Farcgis%252Frest%252Fservices%252FGr%25C3%25A4nichen_Punktwolke_Vegetation%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Würenlos — Würenlos GP Im Buech VegetationPoints 20230927, point cloud | 414 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation gQRywaGfHWDDVIqO | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgQRywaGfHWDDVIqO%252Farcgis%252Frest%252Fservices%252FW%25C3%25BCrenlos_GP_Im_Buech_VegetationPoints_20230927%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Würenlos — Würenlos GP Im Buech BuildingPoints 20230927, point cloud | 408 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation gQRywaGfHWDDVIqO | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgQRywaGfHWDDVIqO%252Farcgis%252Frest%252Fservices%252FW%25C3%25BCrenlos_GP_Im_Buech_BuildingPoints_20230927%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Würenlos — Würenlos GP Im Buech Punktwolke Vegetation | 407 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation gQRywaGfHWDDVIqO | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgQRywaGfHWDDVIqO%252Farcgis%252Frest%252Fservices%252FW%25C3%25BCrenlos_GP_Im_Buech_Punktwolke_Vegetation%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tsuen Wan — Transmission Tower CSDI, point cloud | 41,523 m | public lidar | named in its title or summary | Hong Kong: a class of the government's territory-wide lidar (CSDI) | ArcGIS Online organisation PVmjzzOU2FGQqnst | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPVmjzzOU2FGQqnst%252Farcgis%252Frest%252Fservices%252FTransmission_Tower%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Wethersfield — CRCOG Building classified Lidar Not Colorized | 68,821 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FCRCOG%2520Building%2520classified%2520Lidar%2520Not%2520Colorized%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Saint Louis — StLouis Dec2016 Lidar Colorized buildings | 56,969 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FStLouis_Dec2016_Lidar_Colorized_buildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fairfax — Fairfax Lidar 2018 Building Sides | 54,826 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FFairfax_Lidar_2018_Building_Sides%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Marion — Lidar Buildings Linn Co HiRes Colorize | 50,092 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FLidar_Buildings_Linn_Co_HiRes_Colorize%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Columbia — CityOfColumbiaLASColorBldg, point cloud | 23,454 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FCityOfColumbiaLASColorBldg%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Des Moines — DesMoinesTreeClassificationPointCloud | 21,468 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FDesMoinesTreeClassificationPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Pacific — Colorized Lidar Bldgs Shaw Nature Reserve | 11,367 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FColorized_Lidar_Bldgs_Shaw_Nature_Reserve%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bay Lake — VegetationDisney, point cloud | 10,939 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FVegetationDisney%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| City of Radford — LAS Radford Leaf Off Buildings | 10,736 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FLAS_Radford_Leaf_Off_Buildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Boring — OregonMetroSampleLasBuildings, point cloud | 9,904 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FOregonMetroSampleLasBuildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oak Glen — BLDG USGS LPC CA SoCal Wildfires 2018 LAS NAIP | 8,982 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBLDG_USGS_LPC_CA_SoCal_Wildfires_2018_LAS_NAIP%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Brattleboro — BatttleboroBuildingColor2017HighRes, point cloud | 7,130 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBatttleboroBuildingColor2017HighRes%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Creston — Creston Iowa Lidar Buildings Color | 7,121 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FCreston_Iowa_Lidar_Buildings_Color%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Knoxville — Knoxville Downtown Bldg Colorized Lidar | 6,567 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FKnoxville_Downtown_Bldg_Colorized_Lidar%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arnold — Bdlg Calaveras Big Trees State Park Partial, point cloud | 6,125 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBdlg_Calaveras_Big_Trees_State_Park_Partial%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Nashville — Lidar Buildings Brown County IN 2017 colorized | 6,090 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FLidar_Buildings_Brown_County_IN_2017_colorized%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Omaha — DouglasCoNE Bldg Color, point cloud | 6,030 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FDouglasCoNE_Bldg_Color%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| South Royalton — ConnecticutRiverTreeCanopy, point cloud | 5,683 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FConnecticutRiverTreeCanopy%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Asheville — BLDG Ashville Tes tArea Lidar Detailed | 5,545 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBLDG_Ashville_Tes_tArea_Lidar_Detailed%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Des Moines — New Tree Point Classification DL, point cloud | 5,131 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FNew_Tree_Point_Classification_DL%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Laramie — LaramieBuildingColorizeLidar | 5,094 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FLaramieBuildingColorizeLidar%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Roanoke — Buildings Roanoke Subset, point cloud | 4,630 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBuildings_Roanoke_Subset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Providence — BrownUniversityAreaLidarBldg | 3,885 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBrownUniversityAreaLidarBldg%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Los Angeles — Bldgs Pts Downtown LA Colorized And Classified, point cloud | 3,638 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FBldgs%2520Pts%2520Downtown%2520LA%2520Colorized%2520And%2520Classified%2520%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arlington — FairfaxCoLidarSubset LeafOff buildings | 3,444 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FFairfaxCoLidarSubset_LeafOff_buildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hellerup — LAS Color Tuborg Havn Blg | 1,365 m | public lidar | read from the publisher and the footprint | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FLAS_Color_Tuborg_Havn_Blg%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Philadelphia — Philadelphia LAS 2014 BLG subset USGS | 1,042 m | public lidar | named in its title or summary | subsets of public lidar (USGS, state, county and city collections), one class kept | ArcGIS Online organisation QCty4ZXRXx9qyVVL | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQCty4ZXRXx9qyVVL%252Farcgis%252Frest%252Fservices%252FPhiladelphia_LAS_2014_BLG_subset_USGS%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Allston — cambridge wire buffer scene, point cloud | 2,828 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | ArcGIS Online organisation tIXNvLw6bzMyLMS6 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtIXNvLw6bzMyLMS6%252Farcgis%252Frest%252Fservices%252Fcambridge_wire_buffer_scene%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Austin — austin las wm ground | 3,549 m | public lidar | read from the publisher and the footprint | a class of a city or district council's lidar | ArcGIS Online organisation wdgKFvvZvYZ3Biji | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwdgKFvvZvYZ3Biji%252Farcgis%252Frest%252Fservices%252Faustin_las_wm_ground%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Queenstown — qtowm lidar bldgs color | 3,290 m | public lidar | read from the publisher and the footprint | a class of a city or district council's lidar | ArcGIS Online organisation wdgKFvvZvYZ3Biji | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwdgKFvvZvYZ3Biji%252Farcgis%252Frest%252Fservices%252Fqtowm_lidar_bldgs_color%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Almena — Rusk County Lidar Ground Point Cloud | 284,338 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FRusk_County_Lidar_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ashland — BayfieldCountyBuildingPointCloud | 95,963 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBayfieldCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Star Lake — VilasCountyGroundPointCloud2022 | 87,458 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FVilasCountyGroundPointCloud2024%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Eagle River — VilasCountyBuildingPointCloud2022 | 87,213 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FVilasCountyBuildingPointCloud2024%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Egg Harbor — Door County High Vegetation Point Cloud | 86,482 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FDoor_County_High_Vegetation_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Baileys Harbor — Door County Ground Point Cloud | 86,148 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FDoor_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Egg Harbor — Door County Building Point Cloud | 86,075 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FDoor_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Medford — TaylorCountyHighVegetationPointCloud | 70,652 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FTaylorCountyHighVegetationPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Medford — TaylorCountyGroundPointCloud | 70,637 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FTaylorCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Galesville — TrempealeauCountyGroundPointCloud | 69,504 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FTrempealeauCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Galesville — TrempealeauCountyBuildingPointCloud | 69,485 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FTrempealeauCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Black River Falls — JacksonCountyGroundLidarPointCloud | 69,263 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FJacksonCountyGroundLidarPoints%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Black River Falls — JacksonCountyBuildingPointCloud | 69,087 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FJacksonCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Phillips — Price County Ground Point Cloud | 68,688 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPrice_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ladysmith — Rusk County Lidar Building Point Cloud | 68,615 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FRusk_County_Lidar_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Phillips — Price County Building Point Cloud | 68,592 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPrice_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bayfield — BayfieldCountyHighVegetationPointCloudNorth | 62,317 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBayfieldCountyHighVegetationPointCloudNorth%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bayfield — BayfieldCountyGroundPointCloudNorth | 62,305 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBayfieldCountyGroundPointCloudNorth%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Saint Croix Falls — PolkCountyGroundPointCloud | 58,948 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPolkCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Saint Croix Falls — PolkCountyHighVegetationPointCloud | 58,945 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPolkCountyHighVegetationPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sparta — Monroe County Ground Point Cloud | 54,488 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMonroe_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sparta — Monroe County Building Point Cloud | 54,051 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMonroe_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hager City — Pierce County Ground Point Cloud | 54,038 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPierce_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hager City — Pierce County HighVegetation Point Cloud | 54,029 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPierce_County_HighVegetation_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Stevens Point — PortageCountyBuildingPointCloud | 50,413 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FPortageCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Wisconsin Rapids — WoodCountyGroundPointCloud | 49,692 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FWoodCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vesper — WoodCountyBuildingPointCloud | 49,680 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FWoodCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Eastman — Crawford County Ground Point Cloud | 49,539 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FCrawford_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Eastman — Crawford County HighVegetation Point Cloud | 49,518 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FCrawford_County_HighVegetation_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Dexter — MowerCountyGroundPointCloud | 49,377 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMowerCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Cable — BayfieldCountyHighVegetationPointCloudSouth | 49,373 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBayfieldCountyHighVegetationPointCloudSouth%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Cable — BayfieldCountyGroundPointCloudSouth | 49,369 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBayfieldCountyGroundPointCloudSouth%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Grand Meadow — MowerCountyBuildingPointCloud | 49,362 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMowerCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Barron — Barron County Ground Point Cloud | 49,263 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBarron_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Darlington — Lafayette County Ground Point Cloud | 49,252 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FLafayette_County_Ground_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Darlington — Lafayette County Building Point Cloud | 49,226 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FLafayette_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Rice Lake — Barron County Building Point Cloud | 49,214 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FBarron_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Eastman — Crawford County Building Point Cloud | 48,206 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FCrawford_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Muscoda — RichlandCountyHighVegetationPointCloud | 44,486 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FRichlandCountyHighVegetationPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Muscoda — RichlandCountyGroundPointCloud | 44,378 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FRichlandCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| McHenry — McHenryCountyGroundPointCloud | 44,241 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMcHenryCountyGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Woodstock — McHenryCountyBuildingPointCloud | 44,227 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FMcHenryCountyBuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Le Sueur — LeSueurCounty GroundPointCloud | 40,369 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FLeSueurCounty_GroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Le Sueur — LeSueurCounty HighVegetationPointCloud | 40,368 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FLeSueurCounty_HighVegetationPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hilbert — CalumetCountyHighVegetationHeightsPointCloud | 40,089 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FCalumetCountyHighVegetationHeightsPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hilbert — Calumet County Building Point Cloud | 40,068 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FCalumet_County_Building_Point_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kewaunee — KewauneeCountyGroundPoint Cloud | 39,953 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FKewauneeCountyGroundPoint_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kewaunee — KewauneeCountyHighVegetationPoint Cloud | 39,952 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FKewauneeCountyHighVegetationPoint_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Algoma — KewauneeCountyBuildingPoint Cloud | 39,884 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FKewauneeCountyBuildingPoint_Cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Cleveland — LeSueurCounty BuildingPointCloud | 39,449 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FLeSueurCounty_BuildingPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lac du Flambeau — VilasCountyGroundPointCloud2013 | 20,162 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FVilasCountyGroundPointCloud2013%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lac du Flambeau — VilasCountyBuildingPointCloud2013 | 19,850 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FVilasCountyBuildingPointCloud2013%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Red Wing — GoodhueNAIPGroundPointCloud | 7,560 m | public lidar | named in its title or summary | county-wide lidar of Wisconsin, Minnesota and Illinois counties, one class per layer | ArcGIS Online organisation wDLeIqfs18hKdUWd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwDLeIqfs18hKdUWd%252Farcgis%252Frest%252Fservices%252FGoodhueNAIPGroundPointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tinn — Hoy vegetasjon UTM33 27022024, point cloud | 11,722 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FHoy_vegetasjon_UTM33_27022024%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ålesund — Ålesund vegetasjon 02052024, point cloud | 7,784 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F%25C3%2585lesund_vegetasjon_02052024%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Trondheim — 639355 01 Sobstadvegen3 5 vegetasjon, point cloud | 7,189 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F639355_01_Sobstadvegen3_5_vegetasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lillestrøm — 641719 01 Jogstad vegetasjon, point cloud | 6,696 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F641719_01_Jogstad_vegetasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kinn — Vegetasjon redigert, point cloud | 6,677 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_redigert%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kragerø — Vegetasjon red 26012023, point cloud | 4,526 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_red_26012023%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tromsø — Tromsdalen vegetasjon tilpasset 220322, point cloud | 4,399 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FTromsdalen_vegetasjon_tilpasset_220322%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Horten — Vegetasjon, NDH Vestfold 5pkt 2016, point cloud | 4,285 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_424_Horten2_20180605_144629%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Horten — Vegetasjon, NDH Vestfold 5pkt 2016, point cloud | 2,958 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_424_Horten_havn_20180514_105359%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kristiansand — Vegetasjon Lauvaasen red 17062024 las | 2,593 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_Lauvaasen_red_17062024_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arendal — Vegetasjon klippet 31012020 lasd | 2,251 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_klippet_31012020_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tønsberg — 639222 01 vegetasjon, point cloud | 2,207 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F639222_01_vegetasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hemsedal — Rudningen vegetation tilpasset 1 lasd | 2,079 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FRudningen_vegetation_tilpasset_1_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arendal — Vegetasjon RGB Solberg 2, point cloud | 1,666 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_RGB_Solberg_2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Skien — Vegetasjon punktsky Mosaikk 02122024 | 1,621 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FVegetasjon_punktsky__Mosaikk_02122024%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Grimstad — 620783 vegetation las | 1,611 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F620783_vegetation_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Grimstad — 633644 01 01 Skog, point cloud | 911 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F633644_01_01_Skog%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Grimstad — S633644 01 01 Skog 4 gml, point cloud | 521 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252FS633644_01_01_Skog_4_gml%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Grimstad — 633644 01 01 Skog 2 ny, point cloud | 512 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Asplan Viak AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F633644_01_01_Skog_2_ny%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oslo — Vegetasjon punktsky | 1,023 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Bymiljøetaten | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F6Zl7StNfHYXR0QK8%252Farcgis%252Frest%252Fservices%252FVegetasjon_punktsky%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hartwick — NAIP nonbuilding lasd | 7,684 m | public lidar | named in its title or summary | classes cut from county-wide public lidar | Chesapeake Geoplatform | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr1R8Ngr5TIxz8w0M%252Farcgis%252Frest%252Fservices%252FNAIP_nonbuilding_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Port Republic — PointCloud 8366067 trees2 | 5,298 m | public lidar | read from the publisher and the footprint | classes cut from county-wide public lidar | Chesapeake Geoplatform | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr1R8Ngr5TIxz8w0M%252Farcgis%252Frest%252Fservices%252FPointCloud_8366067_trees2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Port Republic — PointCloud 8366067 buildings | 4,556 m | public lidar | read from the publisher and the footprint | classes cut from county-wide public lidar | Chesapeake Geoplatform | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr1R8Ngr5TIxz8w0M%252Farcgis%252Frest%252Fservices%252FPointCloud_8366067_buildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Burlington Flats — NAIP TransmissionLines grey lasd | 4,084 m | public lidar | named in its title or summary | classes cut from county-wide public lidar | Chesapeake Geoplatform | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr1R8Ngr5TIxz8w0M%252Farcgis%252Frest%252Fservices%252FNAIP_TransmissionLines_grey_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Knoxville — WA LiDAR Colorized Trees 3D | 2,823 m | public lidar | read from the publisher and the footprint | classes cut from county-wide public lidar | Chesapeake Geoplatform | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr1R8Ngr5TIxz8w0M%252Farcgis%252Frest%252Fservices%252FWA_LiDAR_Colorized_Trees_3D%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Red Wing — FullDatasetRoofsHighVeg, point cloud | 16,668 m | public lidar | read from the publisher and the footprint | classes cut from county-wide public lidar | City of Red Wing Online Maps | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F7ddsbiDMSCjGzyYI%252Farcgis%252Frest%252Fservices%252FFullDatasetRoofsHighVeg%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Helsinki — Kaisaniemi LAS TreePointClassification | 1,001 m | public lidar | named in its title or summary | Finland: vegetation cut from the city's or the national lidar for a plan area | Esri Finland | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F4PuGhqdWG1FwH2Yk%252Farcgis%252Frest%252Fservices%252FKaisaniemi_LAS_TreePointClassification_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Saint Andrew's — Power Lines and Poles middle region, point cloud | 17,254 m | public lidar | read from the publisher and the footprint | Grenada: wires and poles over the island's lidar | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FPower_Lines_and_Poles_middle_region%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Saint George's — St George wires and poles wgs, point cloud | 4,103 m | public lidar | read from the publisher and the footprint | Grenada: wires and poles over the island's lidar | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FSt__George_wires_and_poles_wgs%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vang — Vegetasjon tilpasset Børrelia 230515, point cloud | 2,222 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Fredensborg Fritid AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FjoLAKAr9opXZIfnF%252Farcgis%252Frest%252Fservices%252FVegetasjon_tilpasset_B%25C3%25B8rrelia_230515%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Hamar — Vegetasjon, NDH Stange 5pkt 2016, point cloud | 668 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Geodata (intern) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FB5WI0qAXhZmNRPHC%252Farcgis%252Frest%252Fservices%252FVegetasjon_429_20171127_134636%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Jevnaker — vegetasjon clp02, point cloud | 10,003 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Geodata AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F2JyTvMWQSnM2Vi8q%252Farcgis%252Frest%252Fservices%252Fvegetasjon_clp02%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kangasala — Puusto lasd | 1,250 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F9R0NNGf54a0LP2Tx%252Farcgis%252Frest%252Fservices%252FPuusto_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sastamala — Kasvillisuus011124 lasd | 1,087 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F9R0NNGf54a0LP2Tx%252Farcgis%252Frest%252Fservices%252FKasvillisuus011124_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sastamala — aarnontie scene kasvillisuus muutalueet lasd | 941 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F9R0NNGf54a0LP2Tx%252Farcgis%252Frest%252Fservices%252Faarnontie_scene_kasvillisuus_muutalueet_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kangasala — kla public LASpuusto, point cloud | 622 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F9R0NNGf54a0LP2Tx%252Farcgis%252Frest%252Fservices%252Fkla_public_LASpuusto%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Sastamala — aarnontie scene kasvillisuus kaavaalue, point cloud | 338 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Kangasala, Lempäälä, Sastamala ja Hämeenkyrö | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F9R0NNGf54a0LP2Tx%252Farcgis%252Frest%252Fservices%252Faarnontie_scene_kasvillisuus_kaavaalue%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Nibe — Huse, point cloud | 896 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | Limfjordsrådet | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F1PSnmNDZsplHdhAh%252Farcgis%252Frest%252Fservices%252FHuse%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Bodø — Bodø demo, Vegetasjon, Laserdatamosaikk (2011, 2017) | 3,662 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Min kommune | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPdUYt91ohJfR04kk%252Farcgis%252Frest%252Fservices%252FVegetasjon_mosaikk_Bodo_demo_20200329_232328%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Herøy — BruLASiFarger, point cloud | 1,817 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Min kommune | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPdUYt91ohJfR04kk%252Farcgis%252Frest%252Fservices%252FBruLASiFarger%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Arendal — Eydehavn vegetasj LasDataset3 lasd | 5,711 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Norconsult ArcGIS Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252Fgugky7Lw7jXLeqF5%252Farcgis%252Frest%252Fservices%252FEydehavn_vegetasj_LasDataset3_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lansing — LiDAR Bridges | 1,057 m | public lidar | named in its title or summary | bridges from the state's 2014-2017 lidar collection | North Carolina Department of Transportation | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNuWFvHYDMVmmxMeM%252Farcgis%252Frest%252Fservices%252FBridge_PntCld_Scene_Layer%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Karasjok — vegetasjon las | 4,088 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | RambollGlobal ArcGIS Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNqGokVvI0NQ6O9Jf%252Farcgis%252Frest%252Fservices%252Fvegetasjon_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Karasjok — RDM ledning las | 3,346 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | RambollGlobal ArcGIS Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNqGokVvI0NQ6O9Jf%252Farcgis%252Frest%252Fservices%252FRDM_ledning_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ålesund — E39 Vegsund Breivika Vegetasjon, point cloud | 6,319 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Statens vegvesen - ArcGIS Online | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FOmqj1DhF7kfdN8lE%252Farcgis%252Frest%252Fservices%252FE39_Vegsund_Breivika_Vegetasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Stjørdal — Vegetasjon 500 m – TRFK RiVEG, point cloud | 220,926 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FTRFK_RiVEG_10253780_Vegetasjon500mRGB%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Målselv — buktamoen vegetation pointcloud | 15,989 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252Fbuktamoen_vegetation_pointcloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinkjer — Klippet vegetasjon Malm las | 8,248 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FKlippet_vegetasjon_Malm_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Målselv — Buktamoen vegetasjon Nord, point cloud | 6,741 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBuktamoen_vegetasjon_Nord%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Verdal — Masterplan Ørin vegetasjon2, Bygning, Laserdatamosaikk (2008, 2009, 2014, 2015, 2 | 6,167 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBygning_mosaikk_Masterplan_Orin_veg_20250704_104151%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Verdal — Masterplan Ørin vegetasjon2, Ledning, Laserdatamosaikk (2008, 2009, 2014, 2015, 2 | 6,151 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FLedning_mosaikk_Masterplan_Orin_veg_20250704_104151%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gratangen — Gratangen Vegetasjon Sentinel2 RGB, point cloud | 6,148 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FGratangen_Vegetasjon_Sentinel2_RGB%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kviteseid — Vrådal massetak, Vegetasjon, Laserdatamosaikk (2011, 2017, 2024) | 5,572 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FVegetasjon_mosaikk_Vradal_massetak_20250820_124055%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gratangen — hellarbogen brattberg bygg pointcloud | 5,507 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252Fhellarbogen_brattberg_bygg_pointcloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Verdal — Masterplan Ørin vegetasjon2, Bru, Laserdatamosaikk (2008, 2009, 2014, 2015, 2015, | 5,208 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBru_mosaikk_Masterplan_Orin_veg_20250704_104151%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Målselv — Buktamoen vegetasjon utenfor uttak UTM33, point cloud | 4,997 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBuktamoen_vegetasjon_utenfor_uttak_UTM33%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinkjer — Steinkjer vegetasjon RGB local EPSG5972, point cloud | 4,885 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FSteinkjer_vegetasjon_RGB_local_EPSG5972%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kviteseid — Vrådal massetak, Ledning, Laserdatamosaikk (2011, 2017, 2024) | 4,434 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FLedning_mosaikk_Vradal_massetak_20250820_124055%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kviteseid — Vrådal massetak, Bygning, Laserdatamosaikk (2011, 2017, 2024) | 4,290 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBygning_mosaikk_Vradal_massetak_20250820_124055%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinkjer — vegetasjon punktsky steinkjer sentrum | 4,108 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252Fvegetasjon_punktsky_steinkjer_sentrum%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Melhus — Vegetasjon uten vegmodell RGB EPSG25832, point cloud | 4,083 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FVegetasjon_uten_vegmodell_RGB_EPSG25832%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Melhus — Soeberg vegetation cleaned for ArcGIS EPSG25832 las | 4,083 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FSoeberg_vegetation_cleaned_for_ArcGIS_EPSG25832_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinkjer — vegetasjon las | 3,938 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252Fvegetasjon_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Målselv — Buktamoen 0 Y203 Vegetasjon kilde, point cloud | 3,926 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBuktamoen_0_Y203_Vegetasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Osen — vegetasjon halvferdig uttak las | 3,431 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252Fvegetasjon_halvferdig_uttak_las%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Kviteseid — Vrådal massetak, Bru, Laserdatamosaikk (2011, 2017, 2024) | 3,319 m | public lidar | named in its title or summary | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FBru_mosaikk_Vradal_massetak_20250820_124055%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinkjer — Vegetasjon dagens situasjon, point cloud | 2,702 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FVegetasjon_dagens_situasjon%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Verdal — Vegetasjon Hello industriområde, point cloud | 1,526 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FblDfORldOovg9f6A%252Farcgis%252Frest%252Fservices%252FVegetasjon_Hello_industriomr%25C3%25A5de%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gjøvik — LKU Vegetasjon 20m, point cloud | 98,148 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_20m%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lillehammer — LKU Vegetasjon Nord 150M, point cloud | 43,245 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_Nord_150M%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Søndre Land — LKU Vegetasjon Midt 150M, point cloud | 34,236 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_Midt_150M%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gran — LKU Vegetasjon SØR 150M, point cloud | 22,963 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_S%25C3%2598R_150M%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Lillehammer — LKU Vegetasjon 123Område, point cloud | 12,109 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_123Omr%25C3%25A5de%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gjøvik — LKU Vegetasjon 78, point cloud | 8,447 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_78%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gran — LKU Vegetasjon 14, point cloud | 7,691 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon__14%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gjøvik — LKU Vegetasjon 456, point cloud | 7,278 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_456%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gran — LKU Vegetasjon 13, point cloud | 5,660 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_13%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Søndre Land — LKU Vegetasjons 12, point cloud | 4,771 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjons_12%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Gjøvik — LKU Vegetasjon 910, point cloud | 4,648 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_910%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Søndre Land — LKU Vegetasjon 11, point cloud | 3,580 m | public lidar | read from the publisher and the footprint | Norway: a class cut from the national lidar (Kartverket's "Laserdatamosaikk" / NDH projects) for a planning project | Sweco Norge AS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd195iIs6VJ0AHGL0%252Farcgis%252Frest%252Fservices%252FLKU_Vegetasjon_11%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Queenstown — QLDC LiDAR | 1,905 m | public lidar | named in its title or summary | a class of a city or district council's lidar | Tend Tree Consultancy | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252Ffmr3nGZRGUm3hVAY%252Farcgis%252Frest%252Fservices%252FQLDC_LiDAR_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Münster — Lidar CanopyHeight | 347 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | UNI-MS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FW47q82gM5Y2xNen1%252Farcgis%252Frest%252Fservices%252FLidar_CanopyHeight_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Münster — Lidar CanopyHeight | 323 m | public lidar | read from the publisher and the footprint | a class over a plan area, most likely from the national or state lidar (none is named) | UNI-MS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FW47q82gM5Y2xNen1%252Farcgis%252Frest%252Fservices%252FLidar_CanopyHeight_WSL2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Breukelen — powerline, point cloud | 3,280 m | public lidar | read from the publisher and the footprint | power lines over 3 km, most likely from the national lidar (AHN) | University of Amsterdam | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FoHH89UxMvHCoKy6q%252Farcgis%252Frest%252Fservices%252Fpowerline_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vantaa — Pistepilvi Katrineberg puusto, point cloud | 959 m | public lidar | read from the publisher and the footprint | Finland: vegetation cut from the city's or the national lidar for a plan area | Vantaan kaupunki | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F4t4OELwas4vH6rxg%252Farcgis%252Frest%252Fservices%252FPistepilvi_Katrineberg_puusto_%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Vantaa — Pistepilvi Katrineberg puusto osa 2, point cloud | 669 m | public lidar | named in its title or summary | Finland: vegetation cut from the city's or the national lidar for a plan area | Vantaan kaupunki | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F4t4OELwas4vH6rxg%252Farcgis%252Frest%252Fservices%252FPistepilvi_Katrineberg_puusto_osa_2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Steinberg am See — trees point cloud | 913 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | ArcGIS for Renewables | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl483wZ43iEK8alrh%252Farcgis%252Frest%252Fservices%252Ftrees_point_cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Szeged — Epuletek rgb, point cloud | 1,231 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | ArcGIS Online organisation 3VGinO7ONOphrAD3 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F3VGinO7ONOphrAD3%252Farcgis%252Frest%252Fservices%252FEpuletek_rgb%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tucson — Poles and Wires, point cloud | 3,307 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | ArcGIS Online organisation 7cCya5lpv5CmFJHv | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F7cCya5lpv5CmFJHv%252Farcgis%252Frest%252Fservices%252FAISPECO_Poles_and_Wires_from_Deep_Learning%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Ramsele — 104002 Towers - fullres, point cloud | 21,820 m | own scan | read from the publisher and the footprint | a power line corridor scan | ArcGIS Online organisation r63sBl0cMpnKIoeW | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fr63sBl0cMpnKIoeW%252Farcgis%252Frest%252Fservices%252FTowers_-_fullres%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — Other2, point cloud | 215 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FOther2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — Trees2, point cloud | 206 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FTrees2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — Houses1, point cloud | 191 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FHouses1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — Pole2, point cloud | 145 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FPole2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — Wire1, point cloud | 85 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FWire1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oakville — House1, point cloud | 22 m | own scan | read from the publisher and the footprint | one site scanned and cut by class (houses, poles, cranes, a ship) | ArcGIS Online organisation s3nI0hogMSSOtyW5 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fs3nI0hogMSSOtyW5%252Farcgis%252Frest%252Fservices%252FHouse1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Akeley — Walker Ground 011325, point cloud | 7,904 m | own scan | read from the publisher and the footprint | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FWalker_Ground_011325%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Akeley — Building Walker 5cm011325, point cloud | 7,766 m | own scan | read from the publisher and the footprint | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FBuilding_Walker_5cm011325%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Akeley — Signs Walker 0cm011325, point cloud | 6,997 m | own scan | read from the publisher and the footprint | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FSigns_Walker_0cm011325%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Walker — Steps Walker 0cm011325, point cloud | 5,690 m | own scan | read from the publisher and the footprint | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FSteps_Walker_0cm011325%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Walker — HighVegetation Tiled lasd | 5,342 m | own scan | read from the publisher and the footprint | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FHighVegetation_Tiled_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Light Poles LAS Dataset | 2,187 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FLight_Poles_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Electric Transformers LAS Dataset | 2,166 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FElectric_Transformers_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Manholes LAS Dataset | 2,056 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FManholes_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Fire Hydrants LAS Dataset | 2,054 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FFire_Hydrants_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Traffic Lights LAS Dataset | 1,996 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FTraffic_Lights_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Fargo — Cabinet LAS Dataset | 1,514 m | own scan | named in its title or summary | street assets (poles, hydrants, signs, cabinets) from its own mobile mapping | Cooperative Network Services | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjuvie9NFXORsK38U%252Farcgis%252Frest%252Fservices%252FCabinet_LAS_Dataset%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| near Tuggeranong — Lidar of powerline corridor (colour point cloud) | 10,530 m | own scan | named in its title or summary | a power line corridor scan | Esri Australia | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FvHnIGBHHqDR6y0CR%252Farcgis%252Frest%252Fservices%252FLidar_of_powerline_corridor%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| San Bernardino — Telco Towers LAS | 89 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FTelco_Towers_LAS%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Wilson — Trees LasDataset2, point cloud | 60 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | Esri Imagery Virtual Team | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuujCiiEZAflDbdxE%252Farcgis%252Frest%252Fservices%252FTrees_LasDataset2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oxelösund — Buildings, point cloud | 1,060 m | own scan | named in its title or summary | one site scanned and cut by class (houses, poles, cranes, a ship) | Esri Sverige | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fhrh7HJqpzvUrwY6X%252Farcgis%252Frest%252Fservices%252FBuildings%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oxelösund — Lights and electrics, point cloud | 1,006 m | own scan | named in its title or summary | one site scanned and cut by class (houses, poles, cranes, a ship) | Esri Sverige | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fhrh7HJqpzvUrwY6X%252Farcgis%252Frest%252Fservices%252FLights_and_electrics%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oxelösund — Water front cranes, point cloud | 378 m | own scan | named in its title or summary | one site scanned and cut by class (houses, poles, cranes, a ship) | Esri Sverige | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fhrh7HJqpzvUrwY6X%252Farcgis%252Frest%252Fservices%252FWater_front_cranes%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Oxelösund — Ship, point cloud | 126 m | own scan | named in its title or summary | one site scanned and cut by class (houses, poles, cranes, a ship) | Esri Sverige | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fhrh7HJqpzvUrwY6X%252Farcgis%252Frest%252Fservices%252FShip%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Shizuoka — ドローンレーザ計測データ 樹木建物, point cloud | 1,463 m | own scan | named in its title or summary | a drone survey of one site, cut by class | ESRIジャパン株式会社 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwlVTGRSYTzAbjjiC%252Farcgis%252Frest%252Fservices%252Fatami_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ドローンレーザ計測データ 地面, point cloud | 1,338 m | own scan | named in its title or summary | a drone survey of one site, cut by class | ESRIジャパン株式会社 | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwlVTGRSYTzAbjjiC%252Farcgis%252Frest%252Fservices%252Fatami_WSL2%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Camacha — arvores segmentadas las MontPereiro | 359 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | IFCN, IP-RAM | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FpZ8QBsjS7VXTiWR1%252Farcgis%252Frest%252Fservices%252Farvores_segmentadas_las_MontPereiro%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tokyo — UAV点群10％ その他 | 298 m | own scan | named in its title or summary | a drone survey of one site, cut by class | NiX | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlUrQ7xaYhQueLtyH%252Farcgis%252Frest%252Fservices%252FUAV%25E7%2582%25B9%25E7%25BE%25A410%25EF%25BC%2585_%25E3%2581%259D%25E3%2581%25AE%25E4%25BB%2596%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Tokyo — UAV点群10％ 主要建物 | 195 m | own scan | named in its title or summary | a drone survey of one site, cut by class | NiX | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FlUrQ7xaYhQueLtyH%252Farcgis%252Frest%252Fservices%252FUAV%25E7%2582%25B9%25E7%25BE%25A410%25EF%25BC%2585_%25E4%25B8%25BB%25E8%25A6%2581%25E5%25BB%25BA%25E7%2589%25A9%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Christchurch — Tree Management Bottle Lake Forest, point cloud | 738 m | own scan | read from the publisher and the footprint | a drone survey of one site, cut by class | Southern Drone Solutions Ltd | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252F4BBJmKdo2Bkzkv4D%252Farcgis%252Frest%252Fservices%252FTree_Management_Bottle_Lake_Forest_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Orange Beach — BEAR POINT GROUND LIDAR | 1,781 m | own scan | read from the publisher and the footprint | no lidar programme named and a footprint the size of one project | thompson ENGINEERING | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FbnZobnVM7VBvYrGG%252Farcgis%252Frest%252Fservices%252FBEAR_POINT_GROUND_LIDAR%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |

## Round 3, list (c): works surveys, by publisher (71 publishers with 10 or more)

3,011 works surveys were removed in rounds 1 and 2, from 395 publishers; these 71 hold 2,249 of them.
"Restored": entries round 3 put back because they are named places, not works. "Look": may hold more real sites, nothing restored.
The samples are the widest of what stays removed; the link opens the first.

| publisher | removed | restored | samples | note | link |
|---|--:|--:|---|---|---|
| ArcGIS Online organisation 16bJC7RxuVlaaJep | 393 |  | 231014 Pointcloud BRVT_WSL1 · L1_P_WSL1 · Tân Hải — Nga 3 Long Son WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252F16bJC7RxuVlaaJep%252Farcgis%252Frest%252Fservices%252F231014_Pointcloud_BRVT_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| CSI Technology | 257 |  | Wuqi District — 宏全國際-梧棲廠 3D 網格 · Liuying District — 台鋼 3D 網格 · Xianxi Township — 台電儲能示範場 3D 網格 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FMVtbQ5kSGOi4OLA3%252Farcgis%252Frest%252Fservices%252F%25E5%25AE%258F%25E5%2585%25A8%25E5%259C%258B%25E9%259A%259B_%25E6%25A2%25A7%25E6%25A3%25B2%25E5%25BB%25A0_3D_%25E7%25B6%25B2%25E6%25A0%25BC%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation tnOfENiE73ExFSwc | 107 |  | A8 Alpnach Sarnen epsg3857 · Münchenbuchsee — 20251104 WP Kirchlindach · Pfaffnau — 20250925 WP Pfaffnau |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FtnOfENiE73ExFSwc%252Farcgis%252Frest%252Fservices%252FA8_Alpnach_Sarnen_epsg3857%252FSceneServer%26cache%3Dnone) |
| Esri Imagery Virtual Team | 66 |  | Tucson — Corridor Mesh 3DL1 · Corridor_LPC · AISPECO BAAM UtilityCorridor GaussianSplat — 6.4 GB Gaussian |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FuujCiiEZAflDbdxE%2Farcgis%2Frest%2Fservices%2FCorridor_Mesh_3DL1%2F3DTilesServer%2Ftileset.json) |
| 水土里情報ポータルサイト | 63 |  | Iwate — sukawa f 12 3D 3D メッシュ · Iwate — sukawa m H4 3D 3D メッシュ · sukawa f 13 3D 3D メッシュ |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Ft2DiVWqSr8z6f9DT%252Farcgis%252Frest%252Fservices%252Fsukawa_f_12_3D_3D_%25E3%2583%25A1%25E3%2583%2583%25E3%2582%25B7%25E3%2583%25A5%252FSceneServer%26cache%3Dnone) |
| Arch Aerial LLC | 62 |  | Abilene — AALLC HFSinclair AbileneTerminal 2024 12 03 3D Mod · Carrollton — AALLC UrbanInfraConstruction ValwoodParkway 3D  · Paint Rock — AALLC WWM MXP CS 4 Eden 2024 12 04 3D Model |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fcjub2dHOzA9lxVSd%252Farcgis%252Frest%252Fservices%252FAALLC_HFSinclair_AbileneTerminal_2024_12_03___3D_Model%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation KUQ8Tv4RZ9auEdRi | 58 |  | Quilty — Armada Hotel 3D Model · Beaufort — Digital Twin 2 · 240742 North Devon 10 | look: its "North Devon" tiles may be one coast survey cut in tiles: look before restoring | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FKUQ8Tv4RZ9auEdRi%252Farcgis%252Frest%252Fservices%252FArmada_Hotel_3D_Model%252FSceneServer%26cache%3Dnone) |
| Delta Research Center | 54 |  | 中正橋_20240103_WSL1 · 中正大橋_20240201_WSL1 · 中正大橋_RTK_20240206_WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FCFy2S3ZrL4W0PiAW%252Farcgis%252Frest%252Fservices%252F%25E4%25B8%25AD%25E6%25AD%25A3%25E6%25A9%258B_20240103_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| BGQS Consulting | 51 |  | Madibeng — 26 04 14 Northam Conveyor 3D Mesh Clip · Merafong City — 24-10-30 D12 3D Mesh Clip · Rustenburg — 26 03 04 LG2CP1 WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FsJIDDP0Ub4m8ztJT%252Farcgis%252Frest%252Fservices%252F26_04_14_Northam_Conveyor_3D_Mesh_Clip%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation 89UtaIS8RICl3XAp | 38 |  | HW1_140_160 · Sanyi Township — HW 140 160 HU, point cloud · HW1_275_295 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F89UtaIS8RICl3XAp%252Farcgis%252Frest%252Fservices%252FHW1_140_160%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| DNREC GIS | 38 |  | Camden Wyoming — CowMarsh lasd · Frankford — s095ColorLAS lasd classified and simplified · Newark — PencaderColorLAS lasd |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJSw5FPLGACZknOZv%252Farcgis%252Frest%252Fservices%252FCowMarsh_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation DzuZynFno0gCO9Xd | 38 |  | Bærum — Steinskogen 260902 3D Mesh · Bærum — Steinskogen 260508 3D Mesh · Oslo — Bondkall 20250529 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FDzuZynFno0gCO9Xd%252Farcgis%252Frest%252Fservices%252FSteinskogen_260902_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation 7cCya5lpv5CmFJHv | 35 | 1 | Portcoast Industrial Gaussian — 1.5 GB Gaussian splats · Christmas — PainthAir Corridor 3Dmesh clip · Christmas — PanthAir Corridor PointCloud | restored: a Munich city mesh; its six other Munich meshes and point clouds stay removed (look: they may be the same flight) | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles-eu1.arcgis.com%2F7cCya5lpv5CmFJHv%2Farcgis%2Frest%2Fservices%2FPortcoast_Industrial_Gaussian%2F3DTilesServer%2Ftileset.json) |
| GFT | 34 |  | Piedmont — TuckMapping LiDAR · Wilmerding — pamap lidar tile · Westernport — MDSHA135 Site3 3DMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F0hWR1h1PHFoPztOo%252Farcgis%252Frest%252Fservices%252FTuckMapping_LiDAR%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Centro de Estudios de Materiales y Control de Obra | 33 |  | M_507 (colour point cloud) · Villamanta — M 530, point cloud · M_523_A (colour point cloud) |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FNyUiFr3e40L3Jp0U%252Farcgis%252Frest%252Fservices%252FM_507%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| TasPorts | 31 |  | Burnie Ocean Breakwater 202502 · Burnie Island Breakwater Above Deck 202510 · Burnie Berth 7 Above Deck 202603 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252F30sU5GTE59NRUgJ8%252Farcgis%252Frest%252Fservices%252FBurnie_Ocean_Breakwater_202502%252FSceneServer%26cache%3Dnone) |
| Applications Prototype Lab | 29 |  | Redlands — 20190228 Matrice Crosshatch Oblique 3d mesh · Redlands — 20190315 Matrice Survey Oblique 3d mesh · Redlands — 20181221 Matrice Survey Nadir 3d mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F6DIQcwlPy8knb6sg%252Farcgis%252Frest%252Fservices%252F20190228_Matrice_Cro_Obl_3d_mesh%252FSceneServer%26cache%3Dnone) |
| DX JAPAN | 29 | 6 | 黒岩堰地区 · Yamagata — 羽黒町川代地区災害現場 · Yamagata — 3DMAP G WSL1 | restored: named places of Tsuruoka and Sakata: an aquarium, a museum, a historic farm, Mount Yudono | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E9%25BB%2592%25E5%25B2%25A9%25E5%25A0%25B0%25E5%259C%25B0%25E5%258C%25BA%252FSceneServer%26cache%3Dnone) |
| ASM | 27 |  | Stony Creek — CF w16 3D Mesh · Stony Creek — CF w16 3D Point Cloud · Jarratt — Area3 w43 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FOM959ILmZ2lI4EK1%252Farcgis%252Frest%252Fservices%252FCF_w16_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Arkansas Department of Transportation | 26 |  | Pocahontas — Sonar 20230918 193445 Line1 lasd · Biggers — c20231017 145147 LasDataset lasd · Scranton — 05600 Lidar lasd |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F7cbqsWqMe170dJ3k%252Farcgis%252Frest%252Fservices%252FSonar_20230918_193445___Line1_lasd%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Amain Engineering Development Limited | 26 |  | Chung Hom Kok — 15NE-C/C78, 15NE-C/C79 (2026) · Causeway Bay — 11SW DCR227 2022 · Kennedy Town — Forbes Street 2026, point cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252FNkttkHAba8hdEx2R%252Farcgis%252Frest%252Fservices%252Ftest_UnnamedMission_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| s3.us-east-2.wasabisys.com | 25 |  | Yeşilova — Yüksek dağ · Kahramankazan — KurtBoğazı · Manavgat — Crystal Admiral Beach Resort Spa Hotel Manavgat A |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Fs3.us-east-2.wasabisys.com%2Fconstrukted-assets%2Fa9alyx2wcyu%2Ftileset.json) |
| ArcGIS Online organisation QIOGIemeT8z8ccYX | 25 |  | Central Highlands — 16M Conveyor - Gaussian Splat · Central Highlands — A3 Evaporator Fans Detail - Gaussian Spl · Central Highlands — SC01 Conveyor - Point Cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles-ap1.arcgis.com%2FQIOGIemeT8z8ccYX%2Farcgis%2Frest%2Fservices%2F16M_Conveyor___Gaussian_Splat_1e32e2%2F3DTilesServer%2Ftileset.json) |
| Ridge and Partners GIS | 24 | 3 | Coventry — UniversityofWarwick ArthurVick PostFire Integrate · Braunton — LiveWest BrauntonCrossFarm IntegratedMesh · Oxford — 25 11 2025 splat | restored: two university campuses and a park | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FKLUb72OYS3kzsmTW%252Farcgis%252Frest%252Fservices%252FUniversityofWarwick_ArthurVick_PostFire_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| Alpha AI Technology Limited | 23 |  | HLY 22 APR 2025_WSL1 · Hong Lok Yuen — Hong Lok Yuen March Final Version 2 WSL1 · Hong Lok Yuen — hong lok yuen optimized alpha ai |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252FoREypXAmFKeUbHLf%252Farcgis%252Frest%252Fservices%252FHLY_22_APR_2025_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation tIXNvLw6bzMyLMS6 | 22 |  | Huntley — 4002 D9922-002 BillingsMT 3D AI TERRESTRIAL, point · Salem — 4004 Four Corners 2B AI Point Cloud · Salem — 3976 C4B9D 003 Aerial1AHa 3D AI TERRESTRIAL Li v2, p |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtIXNvLw6bzMyLMS6%252Farcgis%252Frest%252Fservices%252F4002_D9922_002_BillingsMT_3D_AI_TERRESTRIAL%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ARCDATA PRAHA, s.r.o. | 21 |  | Prescott — phoenix zLAZ proj, point cloud · Brno — Hady Lom Textured Mesh · 3DTiles_Benatky (3D Tiles mesh) |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fgq83QRPZyW6Vjlnn%252Farcgis%252Frest%252Fservices%252Fphoenix_zLAZ_proj%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Esri France | 20 |  | Narbonne — SNCFLidar1 · Val d'Arcomie — Pont de Garabit - 48 · Savigny-lès-Beaune — A6 Savigny Les Beaunes, point cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fd3voDfTFbHOCRwVR%252Farcgis%252Frest%252Fservices%252FSNCFLidar1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| NV5 Geospatial | 20 |  | Ontario — Riverside006, point cloud · Saint Peter — MnDOT SLPK, point cloud · New Orleans — ACuren UAS Point Cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F41TSzUbTxELRIXMD%252Farcgis%252Frest%252Fservices%252FRiverside006%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Université Laval | 19 |  | Sainte-Foy — CSL Oblique EVOII E24, point cloud · Quebec — VND MD4-1000 E24, point cloud · Quebec — LCT&CMT EVOII E24, point cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FRkhyeW7cqOfSjlQG%252Farcgis%252Frest%252Fservices%252FCSL_Oblique_EVOII_E24%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation Gzd5XdFXtWWDeGah | 19 |  | Lynchburg — Commons Roof Request 3D Mesh · Altavista — Lodge Construction July 2 3D Mesh · Lynchburg — 800 Graves Mill rd 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FGzd5XdFXtWWDeGah%252Farcgis%252Frest%252Fservices%252FCommons_Roof_Request_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Profiling Evil | 19 | 1 | West Springfield — conriv · Albuquerque — West Mesa · Beaumont | restored: the United States Capitol | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgJHCwmTZyKSKOzsj%252Farcgis%252Frest%252Fservices%252Fconriv%252FSceneServer%26cache%3Dnone) |
| Louisiana Department of Environmental Quality | 18 |  | Lafayette — Rigid Homewood 10 18 2023 3D Mesh WSL1 · Milton — Rigid LAS · Franklinton — Choctaw Road 2D 3D WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F9rICeNyq0Isx42vD%252Farcgis%252Frest%252Fservices%252FRigid_Homewood_10_18_2023_3D_Mesh_WSL1%252FSceneServer%26cache%3Dnone) |
| Montgomery County, MD | 18 |  | Silver Spring — Flash Georgia Ave Pt1 · Silver Spring — Flash Georgia Ave Pt2 · Derwood — Flash Veirs Mill Road |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FhdlG36cOubTzNDBb%252Farcgis%252Frest%252Fservices%252FFlash_Georgia_Ave_Pt1%252FSceneServer%26cache%3Dnone) |
| OC Public Works | 18 |  | Irvine — Hicks Basin 3D Mesh · Silverado — Modjeska Grade Road 20200522 1 · Irvine — Agua Chinon 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FUXmFoWC7yDHcDN5Q%252Farcgis%252Frest%252Fservices%252FHicks_Basin_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Digital E Consulting LLC | 18 | 6 | Mulberry — Range 20250829 mesh · New Hill — Wake, point cloud · Miami Beach — Normandie 3D | restored: Miami districts, each a whole neighbourhood | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FRange_20250829_mesh%252FSceneServer%26cache%3Dnone) |
| HPC Industrial | 17 |  | Robinson — Tank Farm Section 4 and 5 3D Mesh · Robinson — Tank Farm Section 4 and 5 Point Cloud · Robinson — Tank Farm 4 and 5 clipped 3D Mesh Clip |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FuSCnwHE1Q10IPUuF%252Farcgis%252Frest%252Fservices%252FTank_Farm_Section_4_and_5_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation PKwGUTGbDmnJz15I | 17 |  | Belleville — IL 13 Corridor · Lemont — Lemont IL Corridor · Raleigh — Harrisburg Airport 3D Model |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPKwGUTGbDmnJz15I%252Farcgis%252Frest%252Fservices%252FIL_13_Corridor%252FSceneServer%26cache%3Dnone) |
| Geodata AS | 17 |  | Alta — E45 dense point cloud · Jevnaker — Punktsky p1 p9 part2 · Jevnaker — S 19049 E16 asbygdaolum P03 200902 IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F2JyTvMWQSnM2Vi8q%252Farcgis%252Frest%252Fservices%252FE45_dense_point_cloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| AirWorks Solutions Ops | 17 |  | Stephenville — StephenvilleTX NE PointCloud VegBuff · Stephenville — StephenvilleTX SE Classified PointCloud · Ponder — PonderTX VegBuff PointCloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FQmuNrTCnY2EFlCq9%252Farcgis%252Frest%252Fservices%252FStephenvilleTX_NE_PointCloud_VegBuff%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation W83ZJWdj5f1f4WwG | 16 |  | Normandy Park — 2504 0422 Manion Photogrammetry 3D Mesh · Greenbank — 2605 0623 Photogrammetry 3D Mesh · Camano Island — 2001 0074 03 Brutus Photogrammetry 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FW83ZJWdj5f1f4WwG%252Farcgis%252Frest%252Fservices%252F2504_0422_Manion_Photogrammetry_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation KW17JmMsgLshtD2K | 16 |  | Nuestra Señora del Rosario de Baruta — Golf Club 3D Mesh · Nuestra Señora del Rosario de Baruta — Golf Club Point Cloud · San Felipe — PB 10 SLPK Mesh | look: Hacienda Santa Teresa is a named estate; the others are plots | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FKW17JmMsgLshtD2K%252Farcgis%252Frest%252Fservices%252FGolf_Club_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| TPF Engenharia | 15 |  | Araraquara — CLOUD 310 30 8 LAS v5 wgs84 · Paulista — TPF CorredorCompleto LT Campo Norte, point cloud · Araraquara — Araraquara SLPK, point cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FdXZLSzC33uzjAmXl%252Farcgis%252Frest%252Fservices%252FCLOUD_310_30_8_LAS_v5_wgs84%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| LanammeUCR-OGEO | 15 |  | Cañas — Barranca_Limonal_Tramo_3C_3D_WSL1 · Puntarenas — Barranca_Limonal_Tramo_2D_WSL1 · Chacarita — Barranca_Limonal_Tramo_1D_Arreglado_WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FfmSQ8msgdHtWpzxh%252Farcgis%252Frest%252Fservices%252FBarranca_Limonal_Tramo_3C_3D_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation jyq1iaZPJzCNSQkc | 14 |  | Guarapuava — PrefeituraGuarapuava PointCloud 1 · Florianópolis — Setor A P Cloud, point cloud · Nazaré Paulista — Hotel Nazare Paulista SP IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fjyq1iaZPJzCNSQkc%252Farcgis%252Frest%252Fservices%252FPrefeituraGuarapuava_PointCloud_1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation bHDjSD7Xn3oBTaZG | 14 |  | Papar — WP04 05 06 · Papar — WP04 12 · Papar — WP04 14 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FbHDjSD7Xn3oBTaZG%252Farcgis%252Frest%252Fservices%252FALEX_05_06%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation poOcx60xJtGtoR7g | 14 | 5 | Antiguos Mineros del Norte — becerra lv2 lightning3dtiles sl · Mesh Project water slpk · La Paz — ventana metashape | restored: the pools and dunes of Cuatro Ciénegas | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fbecerra_lv2_lightning3dtiles_slpk%252FSceneServer%26cache%3Dnone) |
| מועצה אזורית תמר | 13 |  | Dead Sea road / Hamei Zohar mesh 2021 · Southern District — מחצבות 2024 · Southern District — EVEN SID 06 21 Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FF0rcylxhkMNyhsp7%252Farcgis%252Frest%252Fservices%252FROAD_2_HMAY_ZOAR_3d_mesh%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| City of Woburn Engineering | 13 |  | Woburn — Washington Salem Drainage2023 IntegratedMesh · Woburn — CommunityGardensArea IntegratedMesh · Woburn — ArlingtonRdLakeAve Corridor IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FePzCWD2awZlZQ5jd%252Farcgis%252Frest%252Fservices%252FWashington_Salem_Drainage2023_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| ArcGIS Demoportal Esri Deutschland & Schweiz | 13 |  | Oerlinghausen — lippe tunnel web, point cloud · San Bernardino — Utilities ElectricTransmission IntegratedMe · Siero — Tagebau Crosshatch IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJhD3NyxTJcNiae8J%252Farcgis%252Frest%252Fservices%252Flippe_tunnel_web%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| GeoForm ehf | 13 |  | Reykjavík — Kjalarnes 2025 vegur, point cloud · Siglufirði — strakagong, point cloud · Reykjavík — askogar pointcloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FDpP8PgSz266eIxKC%252Farcgis%252Frest%252Fservices%252FKjalarnes_2025_vegur_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation M1FC6DlTKXUMzftK | 13 |  | Daliao District — A06 · Daliao District — A03 · Daliao District — A12 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FM1FC6DlTKXUMzftK%252Farcgis%252Frest%252Fservices%252FA06%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation aOheALb2023wpN4v | 12 |  | La Vista — LaVista84thStreetConstructionVerificationDecember · La Vista — LaVista84thStreetConstructionVerificationDecember · Valley — LakeShane 01 PointCloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FaOheALb2023wpN4v%252Farcgis%252Frest%252Fservices%252FLaVista84thStreetConstructionVerificationDecember2026_PointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| PT Pelindo Terminal Petikemas | 12 |  | Semarang Utara — Semarang 2023 Oktober · Sungai Kunyit — kijing cy 2411 nc · Semarang Utara — tpsm 2310 nc |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252FHxWmySJIt7y5Zyhb%252Farcgis%252Frest%252Fservices%252FSemarang_2023_Oktober%252FSceneServer%26cache%3Dnone) |
| Stavangerregionen Havn IKS | 12 |  | Sola — Risavika Område 4 Project slpk · Randaberg — Mekjarvik7 2 IntegratedMesh · Randaberg — Mekjarvik7 1 mesh IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FmEATkMxeARXqLEIS%252Farcgis%252Frest%252Fservices%252FRisavika___Omr%25C3%25A5de_4__Project_slpk%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online for AEC | 12 |  | Mira Mesa — Aperture_Sept2021_mesh · Mira Mesa — Aperture_Sept2020_Mesh · San Diego — Aperture ProgressFlight221 WGS84 IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FtgUWep3BZhLoHKNh%252Farcgis%252Frest%252Fservices%252FAperture_Sept2021_mesh%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| KCI Asset Management / Geospatial Solutions | 12 |  | Ellicott City — more ortho, Gaussian splats · Lilburn — Wydella 200-3D Mesh SLPK · Lilburn — WydellaMesh WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2Ftiles.arcgis.com%2Ftiles%2FtYbyA2CnUcjfSnwp%2Farcgis%2Frest%2Fservices%2Fmore_ortho%2F3DTilesServer%2Ftileset.json) |
| ArcGIS Online organisation cSxHy61S0viSuy0h | 12 |  | Winterthur — 1D Winterthur Wildbachstrasse 3D-Mesh · Winterthur — Schulhaus Eulachpark-Leon Jon Louis 3D-Mesh · Winterthur — Zirkus Monti High Resulation 3D-Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FcSxHy61S0viSuy0h%252Farcgis%252Frest%252Fservices%252F1D_Winterthur_Wildbachstrasse_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| Asplan Viak AS | 11 |  | Bergen — 537057 02 Bjorndalsbrotet vegetasjon justert2022082 · Tinn — Gaustad laser klass 26012026 · Time — 634529 01 02 KalbergMasseuttak Punktsky 20211125 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwhQdER0woF1J7Iqk%252Farcgis%252Frest%252Fservices%252F537057_02_Bjorndalsbrotet_vegetasjon_justert20220823%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| Pix4D SA | 11 |  | Agia Kyriaki — Episkopiko highway · Renens — Rue du Léman tunnel · Prilly — Chemin Du Viaduct Project CRS VERSION 2 WSL1 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FV5DtJ8iCqtSyM3OM%252Farcgis%252Frest%252Fservices%252FEpiskopiko_highway%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation hLNDTK5wuSZ71AQA | 11 |  | Courtepin — B5554 Glaisi re Textured Mesh · Grandvillard — Tâna juin 2018 · Forel — B5558 En Albin Textured Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FhLNDTK5wuSZ71AQA%252Farcgis%252Frest%252Fservices%252FB5554_Glaisi_re_Textured_Mesh%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation MnjMR0pSpytDVH0a | 11 |  | Cheshire — Leighton Hospital March 2026 · Crewe — Leighton Hospital Nov 25 WSL1 · Cheshire — LeightonJuly26 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FMnjMR0pSpytDVH0a%252Farcgis%252Frest%252Fservices%252FLeighton_Hospital_March_2026%252FSceneServer%26cache%3Dnone) |
| Nearmap | 11 | 6 | Waterbury — RGB LAS Crosby · Waterbury — Costco Crosby Mesh SPS WSL1 · Massapequa — Classified Point Cloud | restored: landmarks and a downtown | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FRGB_LAS_Crosby_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation SMX5BErCXLM7eDtY | 11 |  | Saint George's — powerline, point cloud · Helsinki — wire model, point cloud · Amsterdam — wire model, point cloud |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FSMX5BErCXLM7eDtY%252Farcgis%252Frest%252Fservices%252Fpowerline%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| OHLAColombia | 10 |  | Bogotá, D.C. — O 1CO401 20260202 IntegratedMesh · Bogotá — O 1CO401 20251213 IntegratedMesh · Bogotá, D.C. — O 1CO401 20251001 IntegratedMesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPwvsZBdeFSXRy38I%252Farcgis%252Frest%252Fservices%252FO_1CO401_20260202_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| FlyEsri | 10 |  | Bulverde — Bulverde Airport 1T8 Drainage Study PointCloud · Bulverde — Bulverde Airport 1T8 Drainage Study IntegratedMes · San Bernardino — Cell Tower in 3D 3D Mesh |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FawtWdqghDC9EQIeb%252Farcgis%252Frest%252Fservices%252FBulverde_Airport_1T8_Drainage_Study_PointCloud%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ARQI Solutions | 10 |  | Narok West — Mara Talek WSL2 · Kieni — Elephant Cliff Resort · Narok West — Mara Talek, point cloud | look: Mara Talek is a named place (Maasai Mara); the others are plots | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fp5OnjrfZDXMxVK54%252Farcgis%252Frest%252Fservices%252FMara_Talek_WSL2%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation wKWg6g7Ozgov9sfw | 10 |  | Poveda de la Sierra — NURIA all 3D model 1956 ws84 · Poveda de la Sierra — NURIA topo all 3D model 20240530 · Poveda de la Sierra — MJOSE all topo 3DModel 20221006 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FwKWg6g7Ozgov9sfw%252Farcgis%252Frest%252Fservices%252FNURIA_all_3D_model_1956_ws84%252FSceneServer%26cache%3Dnone) |
| Rummel Klepper & Kahl | 10 |  | Clyde — I40 Pigeon River 3D · Sylva — R-5600 (September 2025) · Stafford — FredEx Sta480 3d mesh Dec2021 |  | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FnWsjONL9B4B0DLnV%252Farcgis%252Frest%252Fservices%252FI40_Pigeon_River_3D%252FSceneServer%26cache%3Dnone) |
| ArcGIS Online organisation 11d3pK26AR5cueFZ | 10 |  | Halden — Tistedalen, point cloud · Halden — Enerbakken, point cloud · Halden — 3d Bryggepromenaden, point cloud | look: Bryggepromenaden and Tistedalen (Halden) are named places among its planning scans | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252F11d3pK26AR5cueFZ%252Farcgis%252Frest%252Fservices%252FTistedalen_WSL8%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| ArcGIS Online organisation 0muVxdtgxSmTME3d | 10 | 1 | Si Racha — 3D model · Si Racha — EEC Flight 05 3D Model WSL1 · Thung Sukhla — EEC Flight04 3D | restored: central Bangkok (Pathum Wan), over a kilometre wide | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252F0muVxdtgxSmTME3d%252Farcgis%252Frest%252Fservices%252F3D_model%252FSceneServer%26cache%3Dnone) |

Restored entries (29):

| set | name | width | licence class | publisher | link |
|---|---|--:|---|---|---|
| vendor-scans | Pathum Wan — BKK Point Cloud 3D | 1,122 m | not open | ArcGIS Online organisation 0muVxdtgxSmTME3d | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-ap1.arcgis.com%252F0muVxdtgxSmTME3d%252Farcgis%252Frest%252Fservices%252FBKK_Point_Cloud_3D%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| vendor-meshes | München — Munich Mesh 5cm | 1,348 m | not open | ArcGIS Online organisation 7cCya5lpv5CmFJHv | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252F7cCya5lpv5CmFJHv%252Farcgis%252Frest%252Fservices%252FMunich_Mesh_5cm%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Antiguos Mineros del Norte — mezquites rio2b | 1,459 m | not open | ArcGIS Online organisation poOcx60xJtGtoR7g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fmezquites_rio2b%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Cuatro Ciénegas — dunas v2 | 1,354 m | not open | ArcGIS Online organisation poOcx60xJtGtoR7g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fdunas_v2%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Antiguos Mineros del Norte — becerra v4 | 1,332 m | not open | ArcGIS Online organisation poOcx60xJtGtoR7g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fbecerra_v4%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Antiguos Mineros del Norte — poza azul | 1,116 m | not open | ArcGIS Online organisation poOcx60xJtGtoR7g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fpoza_azul%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Antiguos Mineros del Norte — pozas azules slpk | 1,038 m | not open | ArcGIS Online organisation poOcx60xJtGtoR7g | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FpoOcx60xJtGtoR7g%252Farcgis%252Frest%252Fservices%252Fpoza_azul_slpk%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Miami Beach — Normandie Isle D May 2024 | 1,152 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FNormandie_Isle_D___May_2024%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Miami — Shorecrest 3D Mesh | 731 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FShorecrest_3D_Mesh%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Miami — Shorecrest 3D | 619 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FShorecrest_3D%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Miami — East Little Havana 3D Model V2 | 607 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FEast_Little_Havana_3D_Model_V2%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | North Bay Village — NVB V3 | 458 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FNVB_V3%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Miami — Wynwood V1 | 371 m | not open | Digital E Consulting LLC | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FJLFFzWH5zlcBPpfO%252Farcgis%252Frest%252Fservices%252FWynwood_V1%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Yamagata — 加茂水族館 | 1,296 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E5%258A%25A0%25E8%258C%2582%25E6%25B0%25B4%25E6%2597%258F%25E9%25A4%25A8%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Yamagata — 月山高原ひまわり畑 | 1,188 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E6%259C%2588%25E5%25B1%25B1%25E9%25AB%2598%25E5%258E%259F%25E3%2581%25B2%25E3%2581%25BE%25E3%2582%258F%25E3%2582%258A%25E7%2595%2591%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Yamagata — 月山高原ひまわり畑 220810 | 1,150 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E6%259C%2588%25E5%25B1%25B1%25E9%25AB%2598%25E5%258E%259F%25E3%2581%25B2%25E3%2581%25BE%25E3%2582%258F%25E3%2582%258A%25E7%2595%2591_220810%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Yamagata — 土門拳記念館3D | 1,028 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E5%259C%259F%25E9%2596%2580%25E6%258B%25B3%25E8%25A8%2598%25E5%25BF%25B5%25E9%25A4%25A83D%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Yamagata — 松ヶ岡開墾場 | 750 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252F%25E6%259D%25BE%25E3%2583%25B6%25E5%25B2%25A1%25E9%2596%258B%25E5%25A2%25BE%25E5%25A0%25B4%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | yudonosan | 730 m | not open | DX JAPAN | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252Fl2AxbKqkn4xraKMd%252Farcgis%252Frest%252Fservices%252Fyudonosan%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Pittsburgh Downtown WSL1 | 2,460 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FPittsburgh__Downtown_WSL1%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Orlando — Epcot | 1,035 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FEpcot%252FSceneServer%26cache%3Dnone) |
| vendor-scans | Salt Lake City — Utah Capitol Building, point cloud | 566 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FUtah_Capitol_Building_WSL1%252FSceneServer%252Flayers%252F0%26cache%3Dnone) |
| vendor-meshes | Washington — USCapitol | 529 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FUSCapitol%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | New York — StatueOfLiberty | 479 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FStatueOfLiberty%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Los Angeles — GriffithObservatoryLA | 415 m | not open | Nearmap | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FPPOw4MFrWXxogKXh%252Farcgis%252Frest%252Fservices%252FGriffithObservatoryLA%252FSceneServer%26cache%3Dnone) |
| vendor-meshes | Washington — USCapitol | 1,261 m | not open | Profiling Evil | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles.arcgis.com%252Ftiles%252FgJHCwmTZyKSKOzsj%252Farcgis%252Frest%252Fservices%252FUSCapitol%252FSceneServer%26cache%3Dnone) |
| esri-sites | Bristol — UWE FrenchayCampus3DModel04032026 IntegratedMesh | 1,063 m | unknown | Ridge and Partners GIS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FKLUb72OYS3kzsmTW%252Farcgis%252Frest%252Fservices%252FUWE_FrenchayCampus3DModel04032026_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| esri-sites | Oldham — CoalshawGreenPark CoalshawGreenPark IntegratedMesh | 566 m | unknown | Ridge and Partners GIS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FKLUb72OYS3kzsmTW%252Farcgis%252Frest%252Fservices%252FCoalshawGreenPark_CoalshawGreenPark_IntegratedMesh%252FSceneServer%26cache%3Dnone) |
| esri-sites | Bristol — UWEGlensideCampusMarch2026 UWEGlensideMarch2026 IntegratedMesh | 473 m | unknown | Ridge and Partners GIS | [open](https://demo.3dtiled.iconem.com/?renderer=3dtrjs&load=https%3A%2F%2F3dtiled.iconem.com%2Fstream%2Ftileset.json%3Fformat%3Di3s%26url%3Dhttps%253A%252F%252Ftiles-eu1.arcgis.com%252FKLUb72OYS3kzsmTW%252Farcgis%252Frest%252Fservices%252FUWEGlensideCampusMarch2026_UWEGlensideMarch2026_IntegratedMesh%252FSceneServer%26cache%3Dnone) |

## Rounds 2 and 1, as round2.mjs wrote them on 2026-12-23

The counts below are round 2's: round 3 changed the lists since (see above).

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
