"""mea_build_part.py: build search3/parts/mea.json from the curated selection below, taking location, size, CORS and
texture from the probe results (mesh-rows.json, written by mea_rows.py). Run from search3/mea.
SEL entry: (url-substring, iso3, city, name, provider, vendor, licence, year|None, notes)."""
import json, os, sys, urllib.parse
sys.stdout.reconfigure(encoding='utf-8')
rows = json.load(open('mesh-rows.json', encoding='utf-8'))
VD = 'vendor demo, not declared open data'
NS = 'not stated'
SRC_AGOL = 'ArcGIS Online anonymous search, MEA bbox harvest (Scene/3DTiles Service), probed'
SRC_ORG = 'ArcGIS Online org listing of an org already found in MEA (item has no extent), probed'
SRC_WS = 'layer of a public MEA Web Scene, probed'
SRC_QA = 'Qatar CGIS Khazna Enterprise portal (khazna.gisqatar.org.qa), found via an AGOL item root; anonymous portal search + REST listing'
SG = 'Tamar regional council'
DAL = 'Dept. of Agriculture, Land Reform and Rural Development (DALRRD)'
SU = 'Stellenbosch University facilities management'
WB = 'World Bank (GeoWB org)'
EI = 'Esri Israel (Systematics)'
MX = 'Maxar (Vantor) HD 3D, published by Maxar staff'
SEL = [
 # Israel
 ('/BS_MESH_2023/', 'ISR', 'Beit Shemesh', 'Beit Shemesh municipal 3D mesh 2023', 'Beit Shemesh municipality (capture Pinkas / Trig group)', False, NS, 2023, 'city-wide; item snippet: 3 cm/pixel'),
 ('מודל_תלת_מימדי_רקע', 'ISR', 'Beit Shemesh', 'Beit Shemesh 3D background model 2022', 'Beit Shemesh municipality', False, NS, 2022, 'no nodePages, ITM (EPSG 2039); a second copy "מודל רקע_ITM" exists on the same org'),
 ('/hod_hasharon_2023/', 'ISR', 'Hod HaSharon', 'Hod HaSharon municipal 3D mesh 2024', 'Hod HaSharon municipality', False, NS, 2024, 'whole municipality'),
 ('RQWNqXGAp7bCmIsb/arcgis/rest/services/scenePackage_v17/', 'ISR', 'Kfar Saba', 'Kfar Saba city 3D mesh', 'Kfar Saba (listed by Esri Israel as the Kfar Saba 3D model)', False, NS, 2020, 'city-wide'),
 ('/hadar_GEO_WGS84/', 'ISR', 'Haifa', 'Haifa Hadar district mesh (Technion Simplex)', 'Technion GIS centre', False, NS, 2021, 'no nodePages'),
 ('אוניברסיטת_בר_אילן/3DTilesServer', 'ISR', 'Ramat Gan', 'Bar-Ilan University 3D Tiles mesh', EI, True, 'demo use only (item licence: for demonstrations only)', 2024, 'ArcGIS 3DTilesServer'),
 ('/technion_v17/', 'ISR', 'Haifa', 'Technion campus mesh', 'Technion GIS centre', False, NS, 2020, ''),
 ('/ShchaniaScene_WSL1/', 'ISR', 'Shchania', 'Shchania village mesh', 'Misgav regional council GIS (Medva)', False, NS, 2023, ''),
 ('/100925_Kishuruot_Herzelia_3DModel/', 'ISR', 'Herzliya', 'Herzliya Kishuriot 3D model 2025', 'Trig GIS', True, NS, 2025, ''),
 ('/HaMoshava_StadiumRailway_Station/', 'ISR', 'Petah Tikva', 'Petah Tikva HaMoshava stadium and station mesh', EI, True, NS, 2025, ''),
 ('/Jeru_031217/', 'ISR', 'Jerusalem', 'Jerusalem full model sample 2017', 'Ofek Aerial Photography', True, VD, 2017, 'Ofek also serves Jerusalem 2021/2022 meshes from oapgis.ofekonline.com, unreachable from here (see fail records)'),
 ('/ESRI_Sample/', 'ISR', 'Jerusalem', 'Jerusalem big extent sample 2018', 'Ofek Aerial Photography', True, VD, 2018, ''),
 ('/CC_V12_96Tiles_v17/', 'ISR', 'Or Akiva', 'Or Akiva mesh 2019', 'Ofek Aerial Photography', True, VD, 2019, ''),
 ('/N_20_05_2025_IntegratedMesh/', 'ISR', "Be'er Ya'akov", "Be'er Ya'akov Site Scan mesh 2025", 'Nuriot / SHER GIS', False, NS, 2025, 'Site Scan drone mesh'),
 ('/Ketura3D/', 'ISR', 'Ketura', 'Kibbutz Ketura 3D capture May 2023', 'Kibbutz Ketura', False, NS, 2023, 'drone mesh of the kibbutz'),
 ('עין_בוקק_חמי_זוהר', 'ISR', 'Ein Bokek', 'Dead Sea: Ein Bokek / Hamei Zohar / Neve Zohar mesh 2026', SG, False, NS, 2026, 'part of a 2026 Dead Sea series by the same owner'),
 ('עין_גדי2026', 'ISR', 'Ein Gedi', 'Dead Sea: Ein Gedi mesh 2026', SG, False, NS, 2026, '2026 Dead Sea series'),
 ('מפעלי_ים_המלח2026', 'ISR', 'Sodom', 'Dead Sea Works mesh 2026', SG, False, NS, 2026, 'plant and evaporation ponds; 2026 Dead Sea series'),
 ('עין_חצבה__שטחים', 'ISR', 'Ein Hatzeva', 'Ein Hatzeva village and fields mesh 2026', SG, False, NS, 2026, '2026 Dead Sea series'),
 ('עין_תמר__נאות_הכיכר', 'ISR', 'Neot HaKikar', 'Ein Tamar / Neot HaKikar mesh 2026', SG, False, NS, 2026, '2026 Dead Sea series'),
 ('/הר_עמשא/', 'ISR', 'Har Amasa', 'Har Amasa village mesh 2026', SG, False, NS, 2026, '2026 Dead Sea series'),
 ('/neot_hakikar_84/', 'ISR', 'Neot HaKikar', 'Neot HaKikar mesh 2020', SG + ' (Trig capture)', False, NS, 2020, 'earlier 2020-21 series'),
 ('/ROAD_2_HMAY_ZOAR_3d_mesh/', 'ISR', 'Hamei Zohar', 'Dead Sea road / Hamei Zohar mesh 2021', SG, False, NS, 2021, ''),
 ('/ein_gedi_84/', 'ISR', 'Ein Gedi', 'Ein Gedi mesh 2021', SG, False, NS, 2021, ''),
 ('/har_amasa_84/', 'ISR', 'Har Amasa', 'Har Amasa mesh 2021', SG, False, NS, 2021, ''),
 ('/ein_hatzeva_84/', 'ISR', 'Ein Hatzeva', 'Ein Hatzeva mesh 2021', SG, False, NS, 2021, ''),
 ('/ein_bokek_84/', 'ISR', 'Ein Bokek', 'Ein Bokek hotels mesh 2021', SG, False, NS, 2021, ''),
 ('כפר_נוקדים_Gaussian_Splat', 'PSE', 'Kfar Eldad / Nokdim', 'Kfar Nokdim Gaussian splat', EI, True, VD, 2026, 'West Bank settlement'),
 ('גבעת_זאב_GS', 'PSE', "Giv'at Ze'ev", "Giv'at Ze'ev Gaussian splat (GS)", EI, True, VD, None, "West Bank settlement; sibling item 'גבעת זאב Gaussian Splat' is already known"),
 ('/Beit_Shemesh_Park_GaussianSplatLayer', 'ISR', 'Beit Shemesh', 'Beit Shemesh park Gaussian splat', 'Esri Israel org (user raamhu)', True, VD, 2026, ''),
 ('ברנר_21_GS', 'ISR', 'Rehovot', 'Brenner 21 Gaussian splat', EI, True, VD, None, 'single building'),
 ('מסגד_סידנא_עלי', 'ISR', 'Herzliya', 'Sidna Ali mosque Gaussian splat', EI, True, VD, None, 'single landmark'),
 # Palestine
 ('/Hebron/SceneServer', 'PSE', 'Hebron', 'Hebron mesh 2026', 'Geoformation', False, NS, 2026, ''),
 # Qatar
 ('/Hosted/AL_Bayt_Stadium/', 'QAT', 'Al Khor', 'Al Bayt stadium area mesh', 'Qatar CGIS (Khazna portal)', False, NS, None, 'EPSG 2932'),
 ('/Hosted/974Stadium_WSL1/', 'QAT', 'Doha', 'Stadium 974 / Ras Abu Aboud mesh', 'Qatar CGIS (Khazna portal)', False, NS, None, 'EPSG 2932'),
 ('/Hosted/Khalifa_Stadium/', 'QAT', 'Doha', 'Khalifa International Stadium area mesh', 'Qatar CGIS (Khazna portal)', False, NS, None, 'EPSG 2932'),
 ('/Hosted/ONAIZA_CGIS_WSL1/', 'QAT', 'Doha', 'Onaiza district mesh', 'Qatar CGIS (Khazna portal)', False, NS, None, 'EPSG 2932'),
 # Saudi Arabia
 ('/rest/services/Mesh/SceneServer', 'SAU', 'Jeddah', 'Jeddah mesh', 'ArcGIS user Daliaeldaly12', False, NS, 2025, 'untitled "Mesh" item; Web Mercator'),
 ('/Ras_Tanura/', 'SAU', 'Ras Tanura', 'Ras Tanura refinery and port satellite mesh', MX, True, VD, 2026, 'satellite-derived'),
 ('/Rabigh_Oasis_3D_Model/', 'SAU', 'Rabigh', 'Rabigh oasis 3D model (textured 3DObject)', 'Pregeo', False, NS, 2026, 'textured 3DObject layer, not IntegratedMesh'),
 # UAE
 ('/Dubai_Downtown/3DTilesServer', 'ARE', 'Dubai', 'Dubai Downtown Gaussian splat (PropVR)', 'PropVR', True, VD, 2025, 'largest city splat found in scope'),
 ('ysxvcmMhuh9P9scM/arcgis/rest/services/Scene_WSL1/', 'ARE', 'Dubai', 'Dubai Expo / Investments Park mesh (dpexpo)', 'ArcGIS user m_clouds', False, NS, 2020, 'web scene layer title "dpexpo"'),
 # Egypt
 ('/Giza_Pyramids/', 'EGY', 'Giza', 'Giza pyramids satellite mesh', MX, True, VD, 2025, 'satellite-derived'),
 ('OesGQ9lCC4iHd7Hh/arcgis/rest/services/DSM_Mesh/', 'EGY', 'Marsa Alam', 'Red Sea coast DSM mesh (Esri Egypt)', 'Esri Egypt', True, VD, 2026, '2.5D DSM mesh, likely satellite; rural coast, not a city'),
 # Iran
 ('/Mehrabad_International_Airport/', 'IRN', 'Tehran', 'Tehran Mehrabad airport satellite mesh', MX, True, VD, 2026, 'satellite-derived'),
 ('/Fordow_Feb_2026/', 'IRN', 'Fordow', 'Fordow site satellite mesh Feb 2026', MX, True, VD, 2026, 'one of six Fordow epochs'),
 ('/Fordow_15cm_Mesh/', 'IRN', 'Fordow', 'Fordow site 15 cm satellite mesh', MX, True, VD, 2025, ''),
 ('/June_28_2025_Mesh/', 'IRN', 'Fordow', 'Fordow site satellite mesh 28 June 2025', MX, True, VD, 2025, ''),
 ('/Fordow_Post_Mesh/', 'IRN', 'Fordow', 'Fordow site satellite mesh (post-strike)', MX, True, VD, 2025, ''),
 ('/Fordow_June_30/', 'IRN', 'Fordow', 'Fordow site satellite mesh 30 June 2025', MX, True, VD, 2025, ''),
 ('/Natanz_Mesh/', 'IRN', 'Natanz', 'Natanz site satellite mesh', MX, True, VD, 2025, ''),
 ('/Isfahan_Post_Mesh/', 'IRN', 'Isfahan', 'Isfahan site satellite mesh (post)', MX, True, VD, 2025, ''),
 ('/Isfahan_Mesh/', 'IRN', 'Isfahan', 'Isfahan site satellite mesh', MX, True, VD, 2025, ''),
 ('/Sejzi_WSL2/', 'IRN', 'Isfahan', 'Sejzi (Isfahan) mesh', 'Toronto Metropolitan University user', False, NS, 2024, 'UTM 39N; duplicate Sejzi_01_WSL2'),
 # Libya
 ('/BSG_2024_August_Mesh_ArcGISReality/', 'LBY', 'Derna', 'Derna mesh August 2024 (post-flood)', 'Esri (ArcGIS Reality demo)', True, VD, 2024, 'pairs with the 2022 mesh'),
 ('/BSG_2022_July_Mesh_ArcGISReality/', 'LBY', 'Derna', 'Derna mesh July 2022 (pre-flood)', 'Esri (ArcGIS Reality demo)', True, VD, 2022, ''),
 ('/Tripoli_3D/', 'LBY', 'Tripoli', 'Tripoli 3D sample mesh', 'Esri sample', True, VD, 2017, 'identical copy lby_tripoli_sample exists'),
 # Liberia
 ('/Block_22_and_23_Monrovia/', 'LBR', 'Monrovia', 'Monrovia blocks 22-23 mesh', WB, False, NS, 2025, 'series of 9 Monrovia block meshes'),
 ('/Block_31_and_32_Monrovia/', 'LBR', 'Monrovia', 'Monrovia blocks 31-32 mesh', WB, False, NS, 2025, ''),
 ('/Block_24_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 24 mesh', WB, False, NS, 2025, ''),
 ('/Block_25_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 25 mesh', WB, False, NS, 2025, ''),
 ('/Block_18_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 18 mesh', WB, False, NS, 2025, ''),
 ('/Block_12_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 12 mesh', WB, False, NS, 2025, ''),
 ('/Block_17_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 17 mesh', WB, False, NS, 2025, ''),
 ('/Block_19_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 19 mesh', WB, False, NS, 2025, ''),
 ('/Block_13_Monrovia/', 'LBR', 'Monrovia', 'Monrovia block 13 mesh', WB, False, NS, 2025, ''),
 # Nigeria, Kenya, Morocco
 ('/Benin_model_20/', 'NGA', 'Benin City', 'Benin City textured model (MOWAA)', 'Museum of West African Art (MOWAA)', False, NS, 2024, 'textured 3DObject, "model of Benin with 20 textures, 3 M polygons": possibly modelled, not photogrammetry'),
 ('/Abuja_Stadium_3D/', 'NGA', 'Abuja', 'Abuja national stadium mesh', 'ArcGIS user whago_place', False, NS, 2025, 'UTM 32N; an Esri Dubai copy also exists'),
 ('/LCC_3D_Map/', 'KEN', 'Limuru', 'Limuru LCC 3D map', 'ArcGIS user Brianbabu', False, NS, 2026, ''),
 ('/Baricho_Water_Treatment_Plant/', 'KEN', 'Malindi', 'Baricho water treatment plant mesh', WB, False, NS, 2025, 'infrastructure site'),
 ('/casabldgs1/3DTilesServer', 'MAR', 'Casablanca', 'Casablanca textured buildings 3D Tiles', 'ArcGIS user rexhansenafo', False, NS, 2025, 'textured glb leaves; unclear whether photo-textured buildings or a mesh; duplicate casabldgsUNCIMTest'),
 # South Africa
 ('/BlackSky_Capetown_WSL1/', 'ZAF', 'Cape Town', 'Cape Town BlackSky satellite mesh', 'BlackSky via Esri (demo org)', True, VD, 2024, 'satellite-derived, coarse'),
 ('/Building_Johannesburg/', 'ZAF', 'Johannesburg', 'Johannesburg textured buildings (Esri 3D)', 'Esri', True, 'Esri Master License Agreement', 2015, 'textured 3DObject buildings, not a mesh'),
 ('/Matiyane_Scene_WSL1/', 'ZAF', 'Matiyane', 'Matiyane village mesh', DAL, False, NS, 2024, 'rural settlement; another copy "Matiyane" exists'),
 ('/Merweville_Scene_WSL1/', 'ZAF', 'Merweville', 'Merweville Karoo town mesh', DAL, False, NS, 2024, ''),
 ('/Tooseng_Village_Scene_WSL1/', 'ZAF', 'Tooseng', 'Tooseng village mesh', DAL, False, NS, 2024, ''),
 ('/VCW_Web_Scene_WSL3/', 'ZAF', 'Victoria West', 'Victoria West mesh tile SW F20', DAL, False, NS, 2025, 'town split over VCW_Web_Scene_WSL1-8'),
 ('/VCW_Web_Scene_WSL5/', 'ZAF', 'Victoria West', 'Victoria West mesh tile NE F25', DAL, False, NS, 2025, ''),
 ('/VCW_Web_Scene_WSL4/', 'ZAF', 'Victoria West', 'Victoria West mesh tile W F17-F18', DAL, False, NS, 2025, ''),
 ('/VCW_Web_Scene_WSL2/', 'ZAF', 'Victoria West', 'Victoria West mesh tile F12', DAL, False, NS, 2025, ''),
 ('/VCW_Web_Scene_WSL7/', 'ZAF', 'Victoria West', 'Victoria West mesh tile NW F15', DAL, False, NS, 2025, ''),
 ('/VCW_Web_Scene_WSL8/', 'ZAF', 'Victoria West', 'Victoria West mesh tile S F10', DAL, False, NS, 2025, ''),
 ('/VCW_Web_Scene_WSL1/', 'ZAF', 'Victoria West', 'Victoria West mesh tile F13', DAL, False, NS, 2025, ''),
 ('/Fairbreeze_Scene_WSL1/', 'ZAF', 'Tongaat', 'Fairbreeze settlement mesh', DAL, False, NS, 2024, ''),
 ('/Genazzano_Scene_WSL1/', 'ZAF', 'Tongaat', 'Genazzano settlement mesh', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL14/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL14)', DAL, False, NS, 2024, 'Nelson Mandela Bay disaster housing areas, 17 layers; the >=1 km2 ones listed'),
 ('Gqeberha_HDA__WSL16/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL16)', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL15/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL15)', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL4/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL4)', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL7/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL7)', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL17/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL17)', DAL, False, NS, 2024, ''),
 ('Gqeberha_HDA__WSL11/', 'ZAF', 'Gqeberha', 'Gqeberha disaster housing site mesh (WSL11)', DAL, False, NS, 2024, ''),
 ('/Elsenburg_3D_Mesh_WSL1/', 'ZAF', 'Stellenbosch', 'Elsenburg campus mesh', SU, False, NS, 2025, 'one of ~20 SU campus meshes; the >=1 km2 ones listed'),
 ('/MountainSouth_3D_Mesh_WSL1/', 'ZAF', 'Stellenbosch', 'Stellenbosch Mountain South mesh', SU, False, NS, 2025, ''),
 ('/Vergenoeg_3D_Mesh_WSL1/', 'ZAF', 'Stellenbosch', 'Stellenbosch Vergenoeg mesh', SU, False, NS, 2025, ''),
 ('/WelgevallenDam_3D_Mesh_WSL1/', 'ZAF', 'Stellenbosch', 'Stellenbosch Welgevallen mesh', SU, False, NS, 2025, ''),
 ('/Academia_3D_Mesh/', 'ZAF', 'Stellenbosch', 'Stellenbosch Academia mesh', SU, False, NS, 2025, ''),
 ('/Hockey_3D_Mesh_WSL1/', 'ZAF', 'Stellenbosch', 'Stellenbosch Hockey mesh', SU, False, NS, 2025, ''),
 ('/OudeLibertas_Gaussian_Splats/', 'ZAF', 'Stellenbosch', 'Oude Libertas Gaussian splat', SU, False, NS, 2026, ''),
 ('/SA_FlyingLabs_SA_FlyingLabs_IntegratedMesh/', 'ZAF', 'Alexandra (Johannesburg)', 'Alexandra township mesh (SA Flying Labs)', 'South Africa Flying Labs / WeRobotics', False, NS, 2024, 'informal settlement drone capture'),
 ('/Zutari_Tuks_Med_ESRi/', 'ZAF', 'Pretoria', 'University of Pretoria medical campus mesh', 'Zutari / University of Pretoria', False, NS, 2022, 'UTM 35S'),
 ('/new_city_models/', 'ZAF', 'Soweto', 'Soweto textured city models', 'ArcGIS user (myesac)', False, NS, 2025, 'textured 3DObject'),
]
PC = [
 ('https://tiles.arcgis.com/tiles/b6zSqPB0TQc3mBgU/arcgis/rest/services/HodHasharonLidar/SceneServer/layers/0', 'ISR', 'Hod HaSharon', 'Hod HaSharon colour LiDAR point cloud', EI, True, VD, None, 34.91917, 32.14339, 62.4, 'I3S PointCloud: RGB, ELEVATION, INTENSITY'),
 ('https://tiles.arcgis.com/tiles/b6zSqPB0TQc3mBgU/arcgis/rest/services/BeerShevaLidar/SceneServer/layers/0', 'ISR', "Be'er Sheva", "Be'er Sheva colour LiDAR point cloud", EI, True, VD, None, 34.79561, 31.27257, 64.4, 'I3S PointCloud: RGB, class codes, returns'),
 ('https://tiles.arcgis.com/tiles/b6zSqPB0TQc3mBgU/arcgis/rest/services/Netanya_LIDAR/SceneServer/layers/0', 'ISR', 'Netanya', 'Netanya colour LiDAR point cloud', EI, True, VD, None, 34.84538, 32.31081, 1.67, 'ITM (EPSG 2039)'),
 ('https://tiles.arcgis.com/tiles/tIXNvLw6bzMyLMS6/arcgis/rest/services/Wingtra_1_Office_Park_Model_B/SceneServer/layers/0', 'SSD', 'Juba', 'Juba office park Wingtra colour point cloud', 'AirWorks', True, VD, None, 31.37458, 5.0996, 4.7, 'drone photogrammetry point cloud; location suspicious (US vendor sample, may be mis-georeferenced to Juba): check visually; sibling "Wingtra Office Park New Aerial Model" 4.6 km2'),
 ('https://tiles.arcgis.com/tiles/QWTIBrIwJUnIdXND/arcgis/rest/services/Makkah_WSL1/SceneServer/layers/0', 'SAU', 'Mecca', 'Makkah colour point cloud', 'MIT user (ahhabib_MIT)', False, NS, None, 39.82543, 21.42352, 0.92, 'Web Mercator; small'),
]
FAILS = ['Jerusalem_2021_Part1_Z', 'Jerusalem_2021_Part2_Z', 'Jerusalem_2021_Part3_Z', 'Jerusalem_2021_Part4_1_Z', 'Jerusalem_2021_Part4_2_Z',
         'Jerusalem_2021_Part5_1_Z', 'Jerusalem_2021_Part5_2_Z', 'Jerusalem_2021_Part6_Z', 'Jerusalem_2021_Part7_Z', 'Jerusalem_2022_Area1_North',
         'Jerusalem_2022_Area2_North', 'Jerusalem_2022_Area2_South', 'Jerusalem_2022_Part3_North', 'Area3South', 'Jerusalem_2022_Area4_East',
         'Jerusalem_2022_Area5_SW', 'JerusalemArea6_South', 'Jerusalem_Area7', 'Kriyat_Atidim_2024_V2']
def find(sub):
    for r in rows:
        if sub in r['url'] or sub in urllib.parse.unquote(r['url']): return r
    return None
out, missing = [], []
for sub, cc, city, name, prov, vend, lic, year, notes in SEL:
    r = find(sub)
    if not r: missing.append(sub); continue
    fmt = 'i3s' if r['format'] == 'i3s' else '3dtiles'
    u = urllib.parse.unquote(r['url'])
    src = SRC_QA if 'khazna' in u else SRC_AGOL
    if any(k in u for k in ('Beit_Shemesh_Park', 'OudeLibertas', 'כפר_נוקדים', 'אוניברסיטת')): src = SRC_ORG
    if any(k in u for k in ('ברנר', 'מסגד', 'גבעת_זאב_GS')): src = SRC_WS
    tech = ('I3S %s %s' % (r.get('layerType') or '', r.get('version') or '')) if fmt == 'i3s' else (r.get('t3notes') or '3D Tiles')
    out.append(dict(name=name, country=cc, city=city, format=fmt, url=r['url'], cors=bool(r.get('cors')), needs='',
        textured=r.get('textured'), licence=lic, vendor=vend, provider=prov, year=year or r.get('year'), lon=r.get('lon'), lat=r.get('lat'),
        approxKm2=r.get('approxKm2'), tested='ok', source=src,
        notes='; '.join(x for x in [tech, 'item: %s (owner %s)' % (r.get('title') or '', r.get('owner') or '-'), notes] if x)))
for u, cc, city, name, prov, vend, lic, year, lon, lat, km2, notes in PC:
    out.append(dict(name=name, country=cc, city=city, format='i3s', url=u, cors=True, needs='', textured='rgb-points', licence=lic,
        vendor=vend, provider=prov, year=year, lon=lon, lat=lat, approxKm2=km2, tested='ok',
        source=SRC_AGOL + ' (PointCloud, RGB attribute checked)', notes=notes))
for s in FAILS:
    out.append(dict(name='Ofek mesh ' + s, country='ISR', city='Tel Aviv (Kiryat Atidim)' if 'Atidim' in s else 'Jerusalem', format='i3s',
        url='https://oapgis.ofekonline.com/arcgis/rest/services/%s/SceneServer/layers/0' % s, cors=None, needs='', textured=True, licence=NS,
        vendor=True, provider='Ofek Aerial Photography', year=2024 if '2024' in s else (2021 if '2021' in s else 2022), lon=None, lat=None,
        approxKm2=None, tested='fail:connection refused/timeout from this host and from WebFetch (77.137.4.36), likely geo-restricted',
        source=SRC_WS + ' (IntegratedMeshLayer in public Ofek web scenes)',
        notes='city-wide Jerusalem 2021/2022 IntegratedMesh series on an Ofek ArcGIS Server; retry from an Israeli IP'))
json.dump(out, open(os.path.join('..', 'parts', 'mea.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(out), 'records; missing selectors:', missing)
