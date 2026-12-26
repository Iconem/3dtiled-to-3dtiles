#!/usr/bin/env node
/**
 * round4.mjs — the fourth round of the review (2026-12-26): regional lidar flagged one entry at a time, the owner's
 * licence decisions for Madrid, Saitama and the European public bodies with an open-data portal, Madrid's works dropped.
 *
 *   node scripts/photomesh-search/curation/round4.mjs            # dry run: counts and lists only
 *   node scripts/photomesh-search/curation/round4.mjs --write    # set files, the .jsonl lists, regional.jsonl, REVIEW.md
 *
 * Every decision is taken on the set files of commit BEFORE4 (the commit before this round), so a second run decides the
 * same; the edits are made on the current files, entry by entry (matched by url), so what was written since (the tiler
 * fields of scripts/tilers/merge-tilers.mjs) stays, and a second run changes nothing. What it does:
 *   1. regional: an entry of the open and non-open sets that is airborne lidar or an aerial-DSM point cloud from a
 *      survey programme covering a whole town, county, region or state gets `regional: true` and a short
 *      `regionalReason` (REGIONAL below, read publisher by publisher from titles, summaries and footprints, 2 km or more
 *      on the longer side). aggregate-live.js leaves them out of open, open-nc, licence-unknown, world and its halves;
 *      open-regional and world-all keep them; the city page counts them as blankets. Site-scale scans (a square, a
 *      bridge, a campus, a park, a drone survey of one site), corridors (roads, rails, rivers, power lines) and mobile
 *      mapping are not flagged. FEMA's imagery-derived event point clouds and Houston's complete_WSL* layers are left
 *      as questions for the owner (QUESTIONS);
 *   2. licence: an entry that states nothing takes the licence its publisher's open-data portal states for its data
 *      (PORTALS: Madrid and Saitama by the owner's decision, the European public bodies whose portal states an open
 *      licence for its data in general), `licenceSource` saying it comes from the portal, not from the item;
 *   3. drops: Madrid's engineering works, tunnels, underpasses and street corridors (MADRID_DROP), and two Saitama road
 *      layers the publisher marked deleted, leave the sets (drops.jsonl, round 4);
 *   4. REVIEW.md: round 4's counts, the flagged entries by publisher, the questions, the portals read.
 * Rapa Nui (Binghamton University) and the University of Vermont stay licence-unknown (the owner's decision).
 * Round 5 (round5.mjs) narrows step 1 to national and state-wide programmes and coarse region-wide surveys: run it
 * after this script, which on its own would put back all 629 flags.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, strip } from './lib.mjs';
import { setAt, fileAt } from './base.mjs';
import { featureOf } from './features.mjs';
import { withLicence } from './shared.mjs';
import { licenceClass, licenceNonCommercial } from '../../../packages/tile-server/aggregate-licence.js';

const DAY = '2026-12-26';
const BEFORE4 = '6898a670';               // the sets and lists round 4 starts from
const DIR = 'scripts/photomesh-search/curation';
const OPEN_FILES = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world', 'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'funes', 'small-scans'];
const NON_OPEN_FILES = ['vendor-meshes', 'vendor-scans', 'restricted-meshes', 'aerometrex', 'vexcel'];
const FILES = [...OPEN_FILES, ...NON_OPEN_FILES];
const MIN_M = 2000;                       // a town: nothing under 2 km on its longer side is flagged
const n = (x) => x.toLocaleString('en-US');
const cls = (l) => (licenceNonCommercial(l) ? 'nc' : licenceClass(l));

// ── 1. regional lidar ───────────────────────────────────────────────────────────────────────────────────────
// [publisher (its provider text), name (null: every point cloud of 2 km or more it publishes in these sets), why].
// First match wins. Read from titles, summaries, footprints; "programme lidar" = a state, national, county or city
// collection (USGS 3DEP, AHN, PNOA, IGN LiDAR HD, Maa- ja Ruumiamet, MML, LGIA, CLSS, a city's own flight…).
const REGIONAL = [
  // Japan: prefectural aerial LP point clouds, one per city, ward or district
  [/^Tokyo Metropolitan Government/, null, 'Tokyo’s aerial LP / DSM point cloud of a whole ward, city or island group'],
  [/^Shizuoka Prefecture/, null, 'Shizuoka Prefecture’s aerial LP point cloud of a whole municipality'],
  [/^Yamanashi Prefecture/, null, 'Yamanashi Prefecture’s aerial point cloud of a whole district'],
  [/^Ishikawa Prefecture/, null, 'Ishikawa Prefecture’s aerial point cloud of a quarter of the Noto peninsula (2024 earthquake)'],
  [/^埼玉県GIS/, /県土整備事務所管内/, 'Saitama Prefecture’s point cloud of a whole public-works office district'],
  [/^Aero Asahi/, null, 'an aerial DSM point cloud of the Tokyo area (35 km)'],
  // Estonia, Finland, Latvia, Lithuania
  [/^Maa- ja Ruumiamet|^Tallinn\b/, /punktipilv|lidar|LiDAR/, 'the Estonian Land Board’s lidar of a whole town'],
  [/^Esri Finland/, /Helsinki LAS|Suutarila|LAS scene PKS|Turku_keskusta/, 'city or national (MML) lidar of a Helsinki, Vantaa or Turku district'],
  [/^Esri R&D Center Zurich/, /Helsinki point cloud/, 'Helsinki’s city lidar of a district'],
  [/^org:QxGTAUmoi22q4Zqr|QxGTAUmoi22q4Zqr/, /kupittaa/i, 'Turku’s 2021 city laser scanning of a district'],
  [/^Kangasala/, null, 'four municipalities’ lidar (58 km)'],
  [/^Järvenpään kaupunki/, null, 'Järvenpää’s city-wide lidar'],
  [/171vCw7NR5jYTBTn/, /Kerava Puut/, 'Kerava’s city-wide tree points from lidar'],
  [/^Suomen ympäristökeskus/, /LAS MML/, 'a pilot area of the national laser scanning (MML)'],
  [/^Kuldīgas novada/, null, 'Kuldīga town lidar (LGIA national lidar)'],
  [/^Riga City Council/, null, 'Riga’s 2022 city-wide lidar, or a class of it over the whole city (wires, bridges, trees, rails)'],
  [/^Šiaulių miesto/, null, 'Šiauliai’s city-wide point cloud'],
  [/^Klaipėdos miesto/, null, 'Klaipėda’s city-wide point cloud'],
  [/ovkpN2TevleeKZGq/, /Triuksmas/, 'Vilnius noise mapping on the city lidar (10 km)'],
  // Netherlands (AHN), Belgium, Denmark, Norway, Sweden
  [/^Esri Nederland/, /Puntenwolk \(Point cloud\)|Utrecht3D/, 'AHN, the national height model, of a whole province or city'],
  [/^Aeres Hogeschool/, /Puntenwolk_Almere/, 'AHN over Almere'],
  [/JmSyAMvJJkgxqun6/, /AHN|Yerseke/, 'AHN, the national height model, of a city, a town or a province'],
  [/^Gemeente Capelle/, null, 'the municipality’s point cloud (AHN), whole town'],
  [/jP5KLSFjBvdbYoEB/, /Amsterdam — Cloud of points/, 'a 6 km cut of Amsterdam’s lidar (AHN)'],
  [/^ArcGIS Tutorials/, /RotterdamCityCenter/, 'AHN over Rotterdam’s city centre'],
  [/^Total Digital/, /Punktmoln/, 'a 137 km national lidar cut'],
  [/^Brøndby Kommune/, null, 'the national lidar (Danish height model) over a district'],
  [/^Fredrikstad kommune/, /Hvaler/, 'tree points from the national lidar over a whole municipality'],
  [/^Tromsø kommune|Tromsø kom/, /Trær|trees/, 'Tromsø’s municipal lidar, trees over the whole city'],
  [/^Esri Sverige/, /LM NNH/, 'Lantmäteriet’s national lidar (NNH)'],
  [/JyR2jgR19XqB8f86/, /Scen, point cloud/, 'Sundbyberg’s 2021 city lidar, one tile'],
  [/^Tyréns/, /K14/, 'noise levels on Stockholm’s lidar (24 km)'],
  // United Kingdom, Ireland
  [/^ArcGIS Online \| DAERA|^DAERA/, null, 'DAERA’s Northern Ireland coastal lidar programme (3D Coastal Survey, post-storm surveys)'],
  [/^Forestry and Land Scotland/, null, 'Forestry and Land Scotland’s regional lidar'],
  [/^Ordnance Survey/, /IOW_23/, 'the Isle of Wight 2023 lidar'],
  [/^Esri UK/, /zlas/, 'an Environment Agency national lidar tile'],
  [/^Environment Agency/, /London Point Cloud Scene Layer Package/, 'Environment Agency lidar over London'],
  [/^Shetland Islands Council/, null, 'a national lidar grid tile (Shetland)'],
  [/^LUC/, /Glasgow Hillhead/, 'Scotland’s public lidar (remotesensingdata.gov.scot) over a district'],
  [/^Learning Services/, /Liverpool/, 'a cut of Liverpool’s lidar'],
  [/^UWE Spatial|^Bluesky International/, /Bristol/, 'aerial lidar of Bristol'],
  [/^Esri Professional Services/, /Bristol LiDAR Scene|Urban SLC|NS Alabama Lidar Coverage/, 'a cut of city or state lidar'],
  [/hQoYDJEEJMaPw8Sy/, /Cardiff LiDAR/, 'a cut of Cardiff’s lidar'],
  [/7cCya5lpv5CmFJHv/, /CambridgeUK Lidar/, 'Environment Agency lidar over Cambridge'],
  [/^Esri Ireland/, /Belfast/, 'a cut of Belfast’s lidar'],
  // France
  [/^web search \(agentB\)/, /LiDAR/, 'a metropolis-wide lidar campaign (Strasbourg, Lille MEL, IGN LiDAR HD)'],
  [/^Eurometropole de Strasbourg/, /LiDAR/, 'the Eurométropole’s lidar campaign'],
  [/^Metropole Europeenne de Lille/, /LiDAR/, 'Lille MEL’s SCoT lidar campaign'],
  [/^Dijon métropole/, /LIDAR/, 'Dijon métropole’s lidar'],
  [/^Communauté d'Agglomération d/, /Lidar_HD/, 'IGN LiDAR HD over the agglomeration'],
  [/^SIG du Cotentin/, /MNS_las/, 'a DSM point cloud of the whole agglomeration from its 2021 aerial photographs'],
  [/^Système d'Information du Ter/, /LIDAR 2019/, 'the canton of Geneva’s 2019 lidar (SITG)'],
  [/^Esri France/, /Cergy Lidar|LidarLyon2015|Lidar HD IGN|Paris_LidarHD|StrasbourgLidar|CINTREELIDARHD|GPSO données LiDAR|Chatenay Malabry|Zone IGN SLPK/, 'city lidar or IGN LiDAR HD over a town or district'],
  [/^SIG au collège dans l'Aisne/, /Compiègne Lidar|Chauny2026/, 'IGN LiDAR HD over a town'],
  [/^SIG - urbalyon/, /Givors/, 'the metropolis’s lidar over a town (vegetation)'],
  [/^Grand Belfort/, /Vegetation3D/, 'vegetation from lidar over the whole city'],
  [/J0VYkvbZzcFWJuHZ/, /LIDAR/, 'Angers’ airborne lidar (ENGIE / SIRADE) over the agglomeration or a town'],
  [/xSLkUVFsDwlw8OJK/, /LAS Paris 15/, 'IGN LiDAR HD over a Paris arrondissement'],
  // Germany, Switzerland, Austria, Liechtenstein, Poland, Czechia, Slovakia, Slovenia, Croatia
  [/^Digitaler Kartenschrank der Kr/, /Kreis Steinfurt 3dm/, 'Kreis Steinfurt’s state lidar (3D-Messdaten), a quarter of the county'],
  [/^Kreis Lippe/, /Detmold_gesamt/, 'state lidar over the whole of Detmold'],
  [/^Esri-Net GmbH/, /LAS Daten/, 'state lidar over Leichlingen'],
  [/^Stadt Heidelberg/, /aerial point cloud/, 'the state survey’s aerial point cloud of the old town'],
  [/^Stadt Karlsruhe/, /photogrammetric point cloud/, 'the city’s aerial-image point cloud of all Karlsruhe'],
  [/^Esri Imagery Virtual Team/, /Bayern LPC/, 'Bavaria’s state lidar over a village'],
  [/^Amt fur Geoinformation Basel/, null, 'the canton’s 2024 lidar'],
  [/haOUndyXIj3FBEsn/, /swissSURFACE/, 'swisstopo’s swissSURFACE3D lidar'],
  [/6BlpNMAIwm2EjKih/, /ZG_multisenz/, 'the canton of Zug’s 2022 lidar'],
  [/3fMQgQDIg4Dc9GWw/, /LIDAR 2021/, 'the canton’s lidar over Dübendorf'],
  [/^ETH Group of Researchers/, /LAS LiDAR Gebaeude/, 'building points from swisstopo lidar over Baden'],
  [/^Esri Schweiz/, /KT LU|Willisau_LIDAR/, 'the canton of Lucerne’s lidar'],
  [/^Liechtensteinische/, null, 'Liechtenstein’s national lidar'],
  [/ObliView|^Starostwo Powiatowe|^PODGiK|^Miasto Poznań/, /ALS|point cloud 2021/, 'a Polish city’s or county’s airborne laser scanning (ALS) campaign'],
  [/^Zintegrowana Platforma GIS - G/, /ZIELEN|zielen/i, 'Kraków’s city-wide vegetation from lidar'],
  [/JhhmtY9jrMLorbTM/, /wysoka roslinnosc/, 'Gdańsk’s city-wide high vegetation from lidar'],
  [/^ARCDATA PRAHA/, /Krumlov LAS/, 'the national lidar (DMR 5G) over Český Krumlov'],
  [/^Město Český Krumlov/, /LS data/, 'the town’s 2022 laser scanning'],
  [/dZfTTPDQrvxsReNS/, /LIDAR mesto/, 'lidar of a whole town'],
  [/xLgsg0kCC5lIjsBX/, /Bratislava_lidar/, 'Bratislava’s lidar (16 km)'],
  [/^Ministry of Natural Resource/, /CLSS/, 'Slovenia’s national lidar (CLSS), a region'],
  [/^GDi Online Zagreb/, /Zapresic/, 'lidar of the whole town of Zaprešić'],
  [/1RToiBhg7YoTfrIn/, /Opatija/, 'lidar of the whole town of Opatija'],
  // Spain, Portugal, Italy
  [/^AGOL da Internet\. Xunta de G/, /PNOA|Thin|thin|Lidar IR/, 'the national PNOA lidar over a whole Galician municipality'],
  [/^Concello de Vigo/, /Lidar 2015/, 'PNOA lidar over the whole city'],
  [/^Ajuntament de Viladecans/, null, 'PNOA lidar (CNIG) over the whole municipality'],
  [/^Diputación Foral de Bizkaia/, /PNOA/, 'PNOA lidar over the whole province'],
  [/^Map GeoGeeks from Spain/, /Lidar|IGN/, 'PNOA or ICGC lidar over a city or district'],
  [/^Centro de Estudios de Materi/, /PNOA/, 'PNOA lidar over a town'],
  [/^Preventas/, /Badajoz|Azca/, 'PNOA lidar over a city or district'],
  [/egFcIBBFsWTDSf7s/, /PNOA|Cuatro Vientos/, 'PNOA lidar over a district'],
  [/xROkCQEi8L0c2OhI/, /Cobertura/, 'a PNOA lidar coverage cut'],
  [/X0F61mwMtC5icsku/, /Extremadura/, 'the region’s lidar (9 km)'],
  [/pvrrGGMSSoWUOT1t/, /LasDataScene/, 'PNOA lidar over a whole village and its land'],
  [/^Ayuntamiento de Toledo/, null, 'the city’s lidar (33 km)'],
  [/^Servicios Profesionales - Es/, /Zarautz|ColorizeCloudMadrid|Toledo_lasd/, 'PNOA lidar over a town or city'],
  [/^ArcGIS for 3D Cities/, /BARCELONA_LiDAR|Kopenhagen|MADRID_LiDAR|BILBAO LiDAR|St Andrews LiDAR|GoldenGate 2010|GIRONA LiDAR|DUSSELDORF LiDAR|USGS LiDAR 2013|Bathymetric LiDAR|Christchurch City Center|SONOMA AREA2|WULFRATH|SAN SIMEON/, 'city, county or state lidar (Esri’s 3D Cities samples)'],
  [/^Câmara Municipal de Valongo/, /LiDAR DGT/, 'the national lidar (DGT 2025) over the whole municipality'],
  [/yDJ0v2H03rmzNPRm/, /DadosLiDAR (?!Monsanto)/, 'the national lidar (DGT) over a municipality or a mountain range'],
  [/^Esri Portugal/, /Benfica|LiDAR RGB - Lisboa/, 'Lisbon’s city lidar over a district'],
  [/^Esri Milano/, null, 'the comune of Milan’s 2024 lidar'],
  // United States: USGS 3DEP and state, county or city collections
  [/^ArcGIS Living Atlas Team/, null, 'USGS 3DEP or city lidar over a city, often colourised with NAIP'],
  [/^Esri Geo Experience Center/, /GreaterRedlands/, 'USGS 2018 lidar over greater Redlands'],
  [/^Esri Ocean and Coastal/, null, 'city or regional lidar (Charleston 2017, Norfolk 2013)'],
  [/^Esri Hydrographic Office/, /SeattleCityPointCloud/, 'Seattle’s city-wide lidar'],
  [/^Esri Imagery Virtual Team/, /Warrenton Classified|Rochester LPC|Denver Lidar|VeriDaas|South Padre Island Lidar|Lauderdale Colbert|Hosted Point Cloud Scene Layer|Grenada_Lidar|NOAA NGS Topobathy|Colorized Red Wing|Hexagon Houston PhoDAR/, 'state, county, city or national lidar (or an aerial-image point cloud programme) over a town or region'],
  [/^ESRI$|^ESRI \(/, /LewisClarkCounty|Detroit Lida|ASO Lidar|JeffersonCounty selected/, 'county, city or regional lidar'],
  [/QCty4ZXRXx9qyVVL/, /^(?!.*(Tuborg|Zoo North Campus|VT Campus|Statefarm|Glendale 2020|Calaveras Big Trees|PereMarquette|SkiBlue))/, 'USGS 3DEP, state or county lidar over a city, county or state, colourised with NAIP'],
  [/POWnQ9B55SeBoOXX/, null, 'county lidar of the Mississippi coast'],
  [/^Fairfax County GIS/, null, 'Fairfax County’s 2022 lidar'],
  [/^State of Delaware/, null, 'Delaware’s state lidar, a county'],
  [/^Chesapeake Geoplatform/, null, 'county lidar of Maryland, colourised'],
  [/^NOAA Office for Coastal Mana/, null, 'a NOAA Digital Coast lidar data set (county or regional)'],
  [/^City of Johns Creek/, null, 'the 2006 USGS lidar over the whole city'],
  [/^City of Lewisville/, null, 'the city-wide lidar'],
  [/^City of Rocky Mount/, /CityLimit/, 'lidar over the whole city'],
  [/^City of Salem, Oregon/, null, 'the Oregon Lidar Consortium’s 2023 Willamette lidar'],
  [/^City of Fairfield, CA/, null, 'city-wide lidar (vegetation)'],
  [/^City of Doraville/, null, 'the 2018 USGS 3DEP statewide lidar of Georgia over the city'],
  [/^City of Aspen/, null, 'the city’s lidar'],
  [/^City of Akron/, /Hines Hill/, 'county lidar (8 km)'],
  [/^City of Cambridge/, /PointCloudSceneLayerContent/, 'tree points from the city-wide lidar'],
  [/^City of Launceston/, null, 'Launceston’s 2013 city lidar'],
  [/^Town of Blackfalds/, null, 'the town’s lidar'],
  [/^Indiana ArcGIS Online/, /IndyElevation/, 'Indianapolis’s 2016 city lidar'],
  [/^KyGovMaps/, null, 'Kentucky’s 2019 leaf-off lidar of south-east Kentucky'],
  [/^Local Government/, /Zoning Audit/, 'the 2022 USGS 3DEP lidar over the Helena valley'],
  [/^Applications Prototype Lab/, /Nebraska LIDAR/, 'USGS lidar over Nebraska'],
  [/^Montclair State University/, /JerseyCityPointClouds/, 'Jersey City’s lidar'],
  [/^Binghamton University/, /Colesville Town/, 'lidar of a whole town'],
  [/^East Carolina University/, /QL2 LiDAR Greenville/, 'QL2 state lidar over Greenville'],
  [/^North Carolina State Univers/, /Princeville/, 'state lidar over the town'],
  [/^Western Illinois University/, /Jo Daviess/, 'county lidar'],
  [/^The Evergreen State College/, /MD Baltimore 2008/, 'Baltimore’s 2008 city lidar'],
  [/^Clemson University/, /CUF and Surrounding|Charleston LiDAR/, '3DEP lidar over a county area or a city'],
  [/^University of South Florida/, /SWFWMD/, 'a tile of the water district’s county lidar'],
  [/^University of Maryland/, /Chch2019/, 'building points of Christchurch’s 2019 city lidar'],
  [/^TN Dept of Environment/, /Map 3D/, '3DEP lidar over a town'],
  [/qJpn8feEWHB40aWm/, null, 'tiles of Tennessee’s statewide 3DEP lidar'],
  [/qr14biwnHA6Vis6l/, null, 'county lidar (Brazos, Hidalgo)'],
  [/toXrrFSpKBY8ezFk/, null, 'New York City’s 2017 topobathymetric lidar'],
  [/wDLeIqfs18hKdUWd/, /Lumbee/, 'state lidar over the Lumbee river basin (60 km)'],
  [/wqgvFuY8FlZhOIIy/, /VLA 3D/, 'regional lidar (47 km)'],
  [/520b4GkOJe5ULZkx/, /SONOMA/, 'Sonoma County’s lidar'],
  [/^Dinoco/, /SONOMA/, 'Sonoma County’s lidar'],
  [/2cZSk3EXXiOHcbOl/, /oahu usgs lidar/, 'USGS lidar of Oahu'],
  [/6Miy5NqQWjMYTGFY/, /Santa Fe Lidar/, 'city lidar'],
  [/MhhE5pgCPypps4To/, /City of Huntington LiDAR/, 'city lidar'],
  [/liOmVtyPQnsGcqaw/, /3DEP Venice/, '3DEP lidar over the town'],
  [/pmcEyn9tLWCoX7Dm/, /USGS PC SanDiego/, 'USGS lidar over San Diego'],
  [/SNEyrFWxwaiwo1KQ/, /one tile|PointCloud/, 'a tile of Iowa’s state lidar'],
  [/tIXNvLw6bzMyLMS6/, /cambridge classified|AlamedaCounty|SanFran Area2/, 'county or city lidar'],
  [/wdgKFvvZvYZ3Biji/, /qtowm all lidar/, 'the Queenstown lidar over the town'],
  [/^Esri JSAPI/, /BARNEGAT BAY/, 'regional lidar of Barnegat Bay'],
  [/^Spatial Sciences Institute/, /Naperville/, 'a cut of the city’s lidar'],
  [/^St\. Lucie GIS/, null, 'St. Lucie County’s lidar'],
  [/^HDR ArcGIS Online/, /KCMO/, 'Kansas City’s lidar'],
  [/^Nearmap/, /3DEP LiDAR Colorized/, '3DEP lidar of a town, colourised'],
  [/^NV5 Geospatial/, /Austin, point cloud|BB PA LiDAR|PalmSprings|Baltimore_LiDAR/, 'aerial lidar over a city (a vendor’s sample of a city-wide flight)'],
  [/^National Emergency Managemen/, /lismore/, 'lidar of the whole town of Lismore'],
  [/^Arizona State University/, /Urban Core Lidar/, 'city lidar of the Tempe urban core'],
  // Canada, Australia, New Zealand, Israel, Brazil, elsewhere
  [/dHLrEJQfLlM9z669/, /LiDAR Water|LiDAR AboveSurface|Building, point cloud/, 'Greater Sudbury’s or a town’s lidar'],
  [/cDXczVv5LUqant4Y/, /outremont/, 'trees from Montréal’s lidar over a borough'],
  [/xYjDUN35YwdCEcMm/, /Surface Model/, 'a county surface model (14 km)'],
  [/^Esri Australia/, /ACT LiDAR|Lidar Scene Full/, 'the ACT Government’s lidar or a shire’s lidar'],
  [/^Eagle Technology Group/, /Point cloud (Canterbury|Auckland)/, 'Christchurch or Auckland city lidar'],
  [/^Eagle Labs/, /hutt city|hamilton 2019|kapiti coast 2021|AKL 2018|canterbury_christchurch/, 'a city or district lidar (LINZ)'],
  [/^Canterbury Regional Council/, /Christchurch LiDAR|Ashburton FPFA/, 'Canterbury’s regional lidar'],
  [/^Auckland Council/, null, 'Auckland’s regional lidar (post-cyclone survey, or a catchment of the Making Space for Water programme)'],
  [/^Queenstown Lakes District/, null, 'the Whakatipu basin lidar'],
  [/9nrie6KNVyjacEqa/, /CL3 BB32/, 'a tile of Auckland’s 2016 lidar'],
  [/ydGDX0vDnOdIEchQ/, /Wellington I3S/, 'Wellington’s lidar'],
  [/^Merri-bek City Council/, null, 'the council’s aerial lidar of the whole city'],
  [/^QSpatial Live/, /Norfolk Island|Cairns_2021|glasshouse mountains|Noosa Clip|Brisbane CBD/, 'Queensland’s state lidar programme or Norfolk Island’s 2019 lidar'],
  [/^RMIT University/, /scenelayermerged/, 'regional lidar of the Central Highlands (38 km)'],
  [/TUZOXGJ0VXTtmQu3/, /liverpoolCBD/, 'NSW state lidar over the Liverpool CBD'],
  [/^Esri Israel/, /LiDAR point cloud/, 'a city lidar'],
  [/^Prefeitura de São Paulo/, null, 'São Paulo’s city-wide 2017 lidar'],
  [/zmBQLV64TsFvEpV0/, /lidardata|Topographic data/, 'regional lidar (51 km)'],
];
// questions for the owner: listed, not flagged
const QUESTIONS = [
  { key: 'fema', title: 'FEMA’s event point clouds', test: (e) => /FEMA/.test(e.provider ?? ''),
    note: 'Point clouds made by Esri Site Scan from Civil Air Patrol and contractor imagery after a disaster (hurricanes, floods, tornadoes): each covers a damaged town or district, often several kilometres wide, but they are derived from oblique aerial photographs of one event, not a lidar programme. Flag as regional, or keep as event surveys?' },
  { key: 'houston', title: 'Houston’s complete_WSL* layers', test: (e) => /^City of Houston GIS/.test(e.provider ?? '') && /complete_WSL/.test(e.name),
    note: 'Point clouds of 6 to 11 km over parts of Houston with no title, summary or tag ("g"): most likely cuts of the city’s or county’s lidar, but nothing says so. Flag as regional, keep, or drop?' },
];

// ── 2. licences from the publishers' open-data portals ──────────────────────────────────────────────────────
// [publisher (provider text), licence name, the body, the portal page that states it, a short quote, basis].
// basis `owner`: counted by the owner's decision (2026-12-26) although the portal names its licences dataset by
// dataset; `portal`: the portal states it for the body's data in general (default, "unless stated otherwise").
const PORTALS = [
  [/^Ayuntamiento de Madrid/, 'CC BY 4.0', 'Ayuntamiento de Madrid', 'https://datos.madrid.es/pages/condiciones-de-uso', 'the conditions of use allow reuse for commercial and non-commercial purposes and link CC BY 4.0, the licence of 650 of its 681 datasets', 'owner'],
  [/^埼玉県GIS/, '公共データ利用規約（第1.0版）(PDL1.0, compatible with CC BY 4.0)', 'Saitama Prefecture', 'https://opendata.pref.saitama.lg.jp/pages/terms', '権利表記の記載がない限り「公共データ利用規約（第1.0版）」（PDL1.0）が適用されています', 'owner'],
  [/^Brest [mM]étropole|^Brest Metropole/, 'Licence Ouverte (Etalab)', 'Brest métropole', 'https://geo.brest-metropole.fr/portal/apps/sites/#/geopaysdebrest/pages/mentions-lgales', 'les données publiques et non-personnelles publiées sur GéoPaysdeBrest sont mises en libre accès, sous les conditions déterminées par la "Licence Ouverte-Open Licence", sauf mention contraire', 'portal'],
  [/^Métropole Nice Côte d'Azur/, 'Licence Ouverte (Etalab)', 'Métropole Nice Côte d’Azur', 'http://opendata.nicecotedazur.org/site/faq', 'Nice Côte d’Azur a choisi la Licence Ouverte d’ETALAB', 'portal'],
  [/^Nîmes Métropole/, 'Licence Ouverte 2.0 (Etalab)', 'Nîmes Métropole', 'https://data.nimes-metropole.fr/pages/mode-emploi/', 'licence ouverte / open licence (LO2) par défaut', 'portal'],
  [/^Ville de Cannes/, 'Licence Ouverte 2.0 (Etalab)', 'Ville de Cannes', 'https://data.cannes.fr/pages/licences/', 'sauf mention contraire, l’ensemble des données de ce site est publié sous Licence ouverte version 2.0 d’Etalab', 'portal'],
  [/^CRAIG/, 'Licence Ouverte (Etalab)', 'CRAIG (Auvergne-Rhône-Alpes)', 'https://www.craig.fr/services/photomaillage', 'l’ensemble des données acquises étant diffusées sous licence ouverte', 'portal'],
  [/^AGOL da Internet\. Xunta de G/, 'CC BY-SA 4.0', 'Xunta de Galicia', 'https://abertos.xunta.gal/condicions-de-uso', 'todos os conxuntos de datos, se non se indica o contrario, publícanse baixo … Creative Commons Recoñecemento-Compartir Igual 4.0', 'portal'],
  [/^Diputación Foral de Bizkaia/, 'CC BY 4.0', 'Diputación Foral de Bizkaia', 'https://opendatabizkaia.eus/es/info/aviso-legal', 'con carácter general, si no se dice lo contrario, los conjuntos de datos … se publican bajo los términos de la licencia Creative Commons (CC-BY 4.0)', 'portal'],
  [/^Institut Cartogràfic Valencià/, 'CC BY 4.0', 'Institut Cartogràfic Valencià', 'https://icv.gva.es/es/condiciones-de-uso-de-la-geoinformacion-icv', 'la licencia Creative Commons que rige la información geográfica generada por el ICV (salvo que se indique lo contrario) es la de Atribución 4.0 Internacional (CC BY 4.0)', 'portal'],
  [/^Stad Antwerpen/, 'Gratis Open Data Licentie (free reuse with attribution)', 'Stad Antwerpen', 'https://www.antwerpen.be/info/gratis-open-data-licentie', 'iedereen mag deze gegevens gebruiken en publiceren, zonder beperkingen', 'portal'],
  [/^Jönköpings kommun/, 'open data licence (CC0 or CC BY 4.0, chosen per dataset)', 'Jönköpings kommun', 'https://data-jonkoping.opendata.arcgis.com/', 'licensen innebär att du får använda, sprida, göra om, modifiera och bygga vidare på Jönköping kommuns öppna data, även i kommersiella sammanhang', 'portal'],
  [/^Tallinn\b/, 'Tallinn’s Open Spatial Data Simple Licence Agreement (free use, derivatives and commercial use with attribution)', 'Tallinn', 'https://www.tallinnlv.ee/ruumiandmed/', 'the Licensee receives the right to use the Data free of charge … may make derivatives … commercial or non-commercial aims and redistribute', 'portal'],
  [/^Šiaulių miesto/, 'Šiauliai’s open permission to reuse its information free of charge (order A-1275, 2015)', 'Šiaulių miesto savivaldybė', 'https://atviri.siauliai.lt/apie/', 'suteikia atvirą leidimą neatlygintinai pakartotinai naudoti informaciją be atskiro institucijos sutikimo', 'portal'],
  [/^Klimadatastyrelsen/, 'CC BY 4.0', 'Klimadatastyrelsen', 'https://dataforsyningen.dk/terms', 'Myndigheder der anvender CC BY 4.0 - Kreditering 4.0 International: Klimadatastyrelsen', 'portal'],
  [/^Landeshauptstadt Düsseldorf/, 'Datenlizenz Deutschland – Zero – 2.0 (dl-de/zero-2-0)', 'Landeshauptstadt Düsseldorf', 'https://opendata.duesseldorf.de/nutzungsbedingungen', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Datenlizenz Deutschland - Zero - Version 2.0', 'portal'],
  [/^Stadt Leipzig\b/, 'Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0)', 'Stadt Leipzig', 'https://opendata.leipzig.de/pages/usage', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Datenlizenz Deutschland Namensnennung 2.0', 'portal'],
  [/^Stadt Karlsruhe\b/, 'Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0)', 'Stadt Karlsruhe', 'https://transparenz.karlsruhe.de/pages/nutzungsbedingungen', 'Für Veröffentlichungen des Portals gilt - soweit nicht anders gekennzeichnet - die Lizenz "Datenlizenz Deutschland - Namensnennung - Version 2.0"', 'portal'],
  [/^Amt für Geodaten u\. Kataster - Landeshauptstadt Dresden|^Landeshauptstadt Dresden/, 'Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0)', 'Landeshauptstadt Dresden', 'https://opendata.dresden.de/informationsportal/nutzungsbedingungen_de.html', 'Soweit nicht anders gekennzeichnet gilt hier für jeden verzeichneten Datensatz die Lizenz: Datenlizenz Deutschland – Namensnennung – Version 2.0', 'portal'],
  [/^Stadt Heidelberg(?! \(LGL)/, 'CC BY 4.0', 'Stadt Heidelberg', 'https://opendata.datenplattform.heidelberg.de/pages/terms-of-use', 'Für die Inhalte wie Daten und Dokumente des Open Data Portals gilt, soweit nicht anders gekennzeichnet, im Standardfall die Lizenz Creative Commons Namensnennung 4.0 International', 'portal'],
  [/^Stadt Konstanz/, 'CC BY 4.0', 'Stadt Konstanz', 'https://offenedaten-konstanz.de/nutzungsbedingungen', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Datenlizenz Creative Commons Namensnennung 4.0 International Lizenz', 'portal'],
  [/^Stadt Wuppertal/, 'CC BY 4.0', 'Stadt Wuppertal', 'https://offenedaten-wuppertal.de/page/nutzungsbedingungen-kontakt-lizenzen', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Creative Commons Namensnennung 4.0 International Lizenz – CC BY 4.0', 'portal'],
  [/^Landeshauptstadt Hannover/, 'CC BY 4.0', 'Landeshauptstadt Hannover', 'https://www.hannover.de/Leben-in-der-Region-Hannover/Verwaltungen-Kommunen/Die-Verwaltung-der-Landeshauptstadt-Hannover/Dezernate-und-Fachbereiche-der-LHH/Stadtentwicklung-und-Bauen/Fachbereich-Planen-und-Stadtentwicklung/Geoinformation/Open-GeoData/Nutzungsbedingungen', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Creative Commons Namensnennung 4.0 International Lizenz – CC BY 4.0', 'portal'],
  [/^Stadt Cottbus/, 'Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0)', 'Stadt Cottbus/Chóśebuz', 'https://opendataportal.cottbus.de/pages/beteiligung', 'Für die Datensätze gilt, soweit nicht anders gekennzeichnet, die Lizenz: Datenlizenz Deutschland Namensnennung 2.0', 'portal'],
  [/^Stadt Trier/, 'Datenlizenz Deutschland – Namensnennung – 2.0 (dl-de/by-2-0)', 'Stadt Trier', 'https://www.trier.de/leben-in-trier/stadtportrait/geoinformationen/geoportal-trier-2d/nutzungsbedingungen/14268.Nutzungsbedingungen-Geoportal--Geodatendienste.html', 'Für die Datensätze der Stadt Trier gelten soweit nicht anders gekennzeichnet die Lizenzbedingungen Datenlizenz Deutschland Namensnennung Version 2.0', 'portal'],
  [/^Amt der Oö\. Landesregierung/, 'CC BY 4.0', 'Land Oberösterreich', 'https://www.land-oberoesterreich.gv.at/119786.htm', 'Open Oberösterreich steht unter einer Creative Commons Namensnennung 4.0 Lizenz, sofern bei den Nutzungsbedingungen der einzelnen Datensätze nichts anderes festgelegt ist', 'portal'],
];
// Read in round 4 and not counted: written to org-terms-searched.json with `round: 4` (entries: null, counted there by nothing).
const SEARCHED = [
  ['French cities and départements whose portal gives a licence dataset by dataset', 'per-dataset licences, not for these items', [],
    'Annecy, Dijon, Épinal, Région Sud, Aix-Marseille-Provence (a policy sentence, no licence), Rouen, Nancy, Cotentin, Aisne, Belfort, Allier and Lyon: no sentence that puts all of the body’s data under one open licence.'],
  ['Eurométropole de Strasbourg; Métropole Européenne de Lille', 'lead, not applied', [],
    'Their own lidar and photomesh datasets are listed under Licence Ouverte 2.0 on their portals; the aggregate entries are mostly flagged regional. Not applied in round 4: each entry would need matching to the listed dataset.'],
  ['Rennes Métropole', 'ODbL only, not counted open', [], 'The portal’s default is ODbL; ODbL alone is not counted open here.'],
  ['Dutch, Swedish, Lithuanian, Polish and Spanish cities without a portal-wide licence', 'per-dataset licences or own terms', [],
    'Rotterdam, ’s-Hertogenbosch, Den Haag, Ulricehamn, Vilnius, Kraków (statutory terms of its public-information bulletin, not a data portal), Vigo, Salamanca, San Bartolomé de Tirajana (own terms), Poznań, Wrocław, Gdynia and Łódź.'],
  ['Gemeente Capelle aan den IJssel', 'restricted on the items, not applied', [],
    'Its mesh and point cloud items say “Alle rechten voorbehouden” (all rights reserved); still licence-unknown in an open set: the owner’s call.'],
  ['Klaipėdos miesto savivaldybės administracija', 'suppliers’ copyright, not counted open', [],
    'Its 3D items say the copyright belongs to their suppliers.'],
  ['Regionalverband Ruhr / Stadt Bochum; Stadt Linz; Marktgemeinde St. Johann in Tirol', 'open with a caveat, not counted', ['https://opendata.ruhr/faq', 'https://www.data.gv.at/info/open-data-prinzipien'],
    'Ruhr’s FAQ says its data are “weitestgehend” (largely) under dl-de/zero-2-0, and its terms leave the licence to each provider; Linz and St. Johann publish on data.gv.at, whose open-data principle names CC BY 4.0 but does not bind every dataset.'],
  ['German cities whose portal gives a licence dataset by dataset, or none', 'per-dataset licences or no portal', [],
    'Köln, Bremen, Wiesbaden, Ulm, Nürnberg (CC BY 4.0 on every city dataset in practice, not stated on the portal), Freiburg (dl-de/by-2-0 only for data tagged OpenData; its 3D meshes are not tagged), Bergisch Gladbach (no licence named), Koblenz (CC BY-SA 4.0 for its geodata services, downloads of maps and aerial images forbidden), Passau, Straubing, Friedrichshafen, Kreis Lippe (no portal found), Landratsamt Calw (private non-commercial use only); Lübeck and Salzburg did not answer. Heidelberg’s entry from LGL data is left: the data are the state’s.'],
  ['Binghamton University (Rapa Nui); University of Vermont', 'unknown, the owner’s decision', [], 'Left licence-unknown on 2026-12-26.'],
];
const portalLicence = ([, licence, body, url, , basis]) => ({
  licence: `${licence}: ${body}’s open-data portal licence for its data (${url})${basis === 'owner' ? ', counted for its ArcGIS items by the owner’s decision of 2026-12-26' : ''}; the item itself states none`,
  source: `organisation open-data portal: ${url}`,
});

// ── 3. drops ────────────────────────────────────────────────────────────────────────────────────────────────
// Madrid: engineering works (bridges, footbridges, underpasses: the GEOPROCESO inventory codes VE, VI, PE, PI),
// tunnels, street corridors and a motorway junction. Area surveys (AZCA, Cuatro Torres, Atocha, Calderón, the
// Plaza Mayor, the ZONA meshes) stay.
const MADRID_DROP = [
  [/GEOPROCES|GEOOPROCES|GEWOPROCES/, 'a structure of the city’s inventory of bridges, footbridges and underpasses (engineering works)'],
  [/TUNEL/, 'a road tunnel'],
  [/bajo |BAJO/, 'an underpass'],
  [/NudoNorte/, 'a motorway junction'],
  [/AVILUSTRACION|AVANDALUCIA|ALFONSOXIII|ALEUTIANAS|PASEO VERDE|Francisco Silvela/, 'a street corridor'],
];
const SAITAMA_DROP = /削除/;

// ── run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const base = new Map(FILES.map((s) => [s, setAt(BEFORE4, s)]));
const flagged = [], questions = Object.fromEntries(QUESTIONS.map((q) => [q.key, []])), relicensed = [], drops = [], unmatched = new Map(), small = [];
const decide = new Map();   // set → Map(url → { regional?, licence?, drop? })
for (const [set, json] of base) {
  const d = new Map(); decide.set(set, d);
  for (const e of json.entries) {
    const f = featureOf(set, e), prov = e.provider ?? '', text = `${prov} ${e.url}`;
    const x = {};
    // drops first
    if (/^Ayuntamiento de Madrid/.test(prov)) { const m = MADRID_DROP.find(([rx]) => rx.test(e.name)); if (m) x.drop = { category: 'works-survey', reason: `Madrid: ${m[1]} (round 4: the owner drops Madrid’s tunnels, street corridors and engineering works)` }; }
    if (/^埼玉県GIS/.test(prov) && SAITAMA_DROP.test(e.name)) x.drop = { category: 'works-survey', reason: 'a prefectural road route survey the publisher marked deleted (削除)' };
    if (x.drop) { drops.push({ set, name: e.name, url: e.url, ...x.drop, round: 4, kind: f.kind, widthM: f.size.long != null ? Math.round(f.size.long) : null, org: prov.replace(/ \(ArcGIS Online.*$/, '') }); d.set(e.url, x); continue; }
    // regional
    if (f.kind === 'pointcloud' && !e.regional) {
      const q = QUESTIONS.find((q) => q.test(e));
      if (q) questions[q.key].push({ set, e, f });
      else {
        const r = REGIONAL.find(([p, nm]) => (p.test(prov) || p.test(text)) && (!nm || nm.test(e.name)));
        if (r) {
          if ((f.size.long ?? 0) < MIN_M) small.push(`${set}: ${e.name} (${Math.round(f.size.long ?? 0)} m)`);
          else { x.regional = r[2]; unmatched.set(r, (unmatched.get(r) ?? 0) + 1); flagged.push({ set, name: e.name, url: e.url, reason: r[2], provider: prov, widthM: Math.round(f.size.long), licence: cls(e.licence) }); }
        }
      }
    }
    // licence
    if (licenceClass(e.licence) === 'unknown') {
      const p = PORTALS.find(([rx]) => rx.test(prov));
      if (p) { const L = portalLicence(p); x.licence = L; relicensed.push({ set, name: e.name, url: e.url, from: 'unknown', to: cls(L.licence), licence: L.licence, source: L.source, round: 4 }); }
    }
    if (Object.keys(x).length) d.set(e.url, x);
  }
}
// the licence class an entry has after round 4
for (const fl of flagged) { const r = relicensed.find((x) => x.set === fl.set && x.url === fl.url); if (r) fl.licence = r.to; }
const unused = REGIONAL.filter((r) => !unmatched.get(r)).map((r) => `${r[0]} ${r[1] ?? ''}`);
const portalUnused = PORTALS.filter(([rx]) => !relicensed.some((x) => rx.test(base.get(x.set).entries.find((e) => e.url === x.url)?.provider ?? ''))).map(([rx]) => String(rx));
const bad = relicensed.filter((r) => r.to !== 'open');
if (bad.length) throw new Error(`a portal licence text does not read as open: ${bad[0].licence}`);

// ── counts ──────────────────────────────────────────────────────────────────────────────────────────────────
const by = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); };
const pubOf = (p) => p.replace(/ \(ArcGIS Online.*$/, '').replace(/^ArcGIS Online \| /, '');
console.log(`regional: ${flagged.length} entries flagged (${flagged.filter((x) => OPEN_FILES.includes(x.set)).length} in the open sets: ${flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'open').length} open, ${flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'unknown').length} licence unknown, ${flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'nc').length} NC; ${flagged.filter((x) => NON_OPEN_FILES.includes(x.set)).length} in the non-open sets)`);
console.log(by(flagged, (x) => x.set).map(([k, v]) => `  ${k} ${v}`).join('\n'));
console.log(`questions: ${QUESTIONS.map((q) => `${q.key} ${questions[q.key].length} (${questions[q.key].filter((x) => (x.f.size.long ?? 0) >= MIN_M).length} of 2 km or more)`).join(', ')}`);
console.log(`licences: ${relicensed.length} entries (${by(relicensed, (r) => PORTALS.find(([rx]) => rx.test(base.get(r.set).entries.find((e) => e.url === r.url)?.provider ?? ''))?.[2]).map(([k, v]) => `${k} ${v}`).join(', ')})`);
console.log(`drops: ${drops.length} (${by(drops, (d) => d.org).map(([k, v]) => `${k} ${v}`).join(', ')})`);
if (small.length) console.log(`under 2 km, not flagged though a rule names them: ${small.length}\n  ${small.join('\n  ')}`);
if (unused.length) console.log(`regional rules that matched nothing: ${unused.join('; ')}`);
if (portalUnused.length) console.log(`portals that matched nothing: ${portalUnused.join('; ')}`);

// ── write ───────────────────────────────────────────────────────────────────────────────────────────────────
/** The entry with round 4's decision applied: the regional flag before `tiler` / `url`, the licence where it was. */
function apply(e, x) {
  let out = e;
  if (x.licence && licenceClass(e.licence) === 'unknown') out = withLicence(out, x.licence);
  if (x.regional && !out.regional) {
    const o = {}; let done = false;
    for (const [k, v] of Object.entries(out)) { if (!done && (k === 'tiler' || k === 'url')) { o.regional = true; o.regionalReason = x.regional; done = true; } o[k] = v; }
    if (!done) { o.regional = true; o.regionalReason = x.regional; }
    out = o;
  }
  return out;
}
if (args.write) {
  const stat = {};
  for (const set of FILES) {
    const d = decide.get(set); if (!d.size) continue;
    const file = path.join(setDir, `${set}.json`), text = fs.readFileSync(file, 'utf8'), eol = text.includes('\r\n') ? '\r\n' : '\n', json = JSON.parse(text), lines = text.split(eol);
    const h = lines.findIndex((l) => /^\s*"entries": \[/.test(l)), body = lines.slice(h + 1, h + 1 + json.entries.length);
    if (!body.every((l, i) => l.replace(/,$/, '') === `    ${inline(json.entries[i])}`)) throw new Error(`${set}: not one entry per line`);
    const kept = [];
    let changed = 0, dropped = 0;
    json.entries.forEach((e, i) => {
      const x = d.get(e.url);
      if (x?.drop) { dropped++; return; }
      const a = x ? apply(e, x) : e;
      if (a !== e) changed++;
      kept.push(a === e ? body[i].replace(/,$/, '') : `    ${inline(a)}`);
    });
    if (!changed && !dropped) continue;
    let head = lines.slice(0, h + 1);
    if (dropped) {
      const b = json.entries.length, a = kept.length;
      head = head.map((l) => (l.startsWith('  "label": ') && l.includes(n(b)) ? l.replace(n(b), n(a)) : l));
    }
    const out = [...head, ...kept.map((l, i) => (i < kept.length - 1 ? `${l},` : l)), ...lines.slice(h + 1 + json.entries.length)].join(eol);
    const back = JSON.parse(out);
    if (back.entries.length !== json.entries.length - dropped) throw new Error(`${set}: wrote ${back.entries.length} entries`);
    fs.writeFileSync(file, out);
    stat[set] = { changed, dropped };
  }
  console.log('set files:', Object.entries(stat).map(([k, v]) => `${k} ${v.changed} changed${v.dropped ? `, ${v.dropped} dropped` : ''}`).join('; '));

  const jsonl = (t) => t.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const at = (file) => jsonl(fileAt(BEFORE4, `${DIR}/${file}`));
  const jl = (file, rows) => fs.writeFileSync(path.join(here, file), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
  jl('drops.jsonl', [...at('drops.jsonl'), ...drops]);
  jl('licence-changes.jsonl', [...at('licence-changes.jsonl'), ...relicensed]);
  const searched = JSON.parse(fileAt(BEFORE4, `${DIR}/org-terms-searched.json`));
  const rows = [...searched, ...SEARCHED.map(([publisher, result, where, note]) => ({ publisher, entries: null, result, where, note, round: 4 }))];
  fs.writeFileSync(path.join(here, 'org-terms-searched.json'), '[\n' + rows.map((r) => '  ' + JSON.stringify(r)).join(',\n') + '\n]\n');
  jl('regional.jsonl', flagged.map(({ provider, ...r }) => ({ ...r, publisher: pubOf(provider) })));

  // ── REVIEW.md ───────────────────────────────────────────────────────────────────────────────────────────
  const cell = (t, max = 110) => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim().slice(0, max);
  const byReason = new Map();
  for (const x of flagged) { const k = `${pubOf(x.provider)}|${x.reason}`; const g = byReason.get(k) ?? { pub: pubOf(x.provider), reason: x.reason, list: [] }; g.list.push(x); byReason.set(k, g); }
  const groups = [...byReason.values()].sort((a, b) => b.list.length - a.list.length || a.pub.localeCompare(b.pub));
  const qRows = QUESTIONS.map((q) => { const l = questions[q.key].sort((a, b) => (b.f.size.long ?? 0) - (a.f.size.long ?? 0)); return { q, l, sets: by(l, (x) => x.set), wide: l.filter((x) => (x.f.size.long ?? 0) >= MIN_M).length }; });
  const portalRows = PORTALS.map((p) => ({ p, k: relicensed.filter((r) => p[0].test(base.get(r.set).entries.find((e) => e.url === r.url)?.provider ?? '')) }));
  const earlier = fileAt(BEFORE4, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, '## Rounds 3, 2 and 1, as round3.mjs wrote them on 2026-12-24');
  const md = `# Review of the aggregate sets: round 4 (${DAY}), then rounds 3, 2 and 1

Written by \`round4.mjs\`. Round 4 starts from the sets and lists of commit ${BEFORE4}.

- \`regional.jsonl\`: the ${n(flagged.length)} entries flagged \`regional\`, each with its reason.
- \`licence-changes.jsonl\`: round 4's ${n(relicensed.length)} licence texts carry \`round: 4\`. \`drops.jsonl\`: round 4's ${drops.length} drops carry \`round: 4\`.

## Round 4: regional lidar

Airborne lidar, or a point cloud from aerial images, of a survey programme that covers a whole town, county, region
or state is the same kind of data as the lidar blankets (flai, the US lidar sets): it lies at low density over every
site in it. Such an entry now carries \`regional: true\` and a \`regionalReason\`. The tile server leaves it out of
\`open\`, \`open-nc\`, \`licence-unknown\`, \`world\`, \`world-small\` and \`world-large\`; \`open-regional\` (when its licence
is open) and \`world-all\` keep it, and so does its own set served alone. The city page counts it as a blanket.

Not flagged: site-scale scans (a square, a bridge, a campus, a park, a forest tract, a volcano, a glacier), drone
surveys of one site, corridors (roads, rails, rivers, power lines), mobile mapping, research surveys of one district
(Dublin's 2015 scan), anything under 2 km on its longer side.

${n(flagged.length)} entries flagged: ${by(flagged, (x) => x.set).map(([k, v]) => `${k} ${n(v)}`).join(', ')}. In the open
sets, ${n(flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'open').length)} are open (they leave \`open\` for \`open-regional\`),
${n(flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'unknown').length)} are of unknown licence, ${n(flagged.filter((x) => OPEN_FILES.includes(x.set) && x.licence === 'nc').length)} non-commercial; ${n(flagged.filter((x) => NON_OPEN_FILES.includes(x.set)).length)} are in the non-open sets.

| publisher | entries | why | sets | widest |
|---|--:|---|---|---|
${groups.map((g) => `| ${cell(g.pub, 60)} | ${g.list.length} | ${cell(g.reason, 140)} | ${by(g.list, (x) => x.set).map(([k, v]) => `${k} ${v}`).join(', ')} | ${cell(g.list.sort((a, b) => b.widthM - a.widthM)[0].name, 60)} (${n(Math.round(g.list[0].widthM / 1000))} km) |`).join('\n')}

## Round 4: questions for the owner (nothing flagged)

${qRows.map(({ q, l, sets, wide }) => `### ${q.title}: ${l.length} point clouds (${wide} of 2 km or more)

${q.note}

Sets: ${sets.map(([k, v]) => `${k} ${v}`).join(', ')}. Widest:

${l.slice(0, 5).map((x) => `- ${cell(x.e.name, 90)} (${x.set}, ${n(Math.round((x.f.size.long ?? 0) / 100) / 10)} km): ${cell(strip(x.f.it?.snippet ?? ''), 120) || 'no summary'}`).join('\n')}`).join('\n\n')}

## Round 4: licences from the publishers' open-data portals

An entry that states no licence takes the one its publisher's open-data portal states for its data, when the portal
states it for its data in general ("unless stated otherwise"), or by the owner's decision (Madrid, Saitama: their
portals give licences dataset by dataset, or do not list these items). \`licenceSource\` says the licence comes from the
portal, not from the item. ${n(relicensed.length)} entries, all to open.

| publisher | entries | licence | basis | portal | what it says |
|---|--:|---|---|---|---|
${portalRows.map(({ p, k }) => `| ${p[2]} | ${k.length} | ${cell(p[1], 80)} | ${p[5] === 'owner' ? 'owner’s decision' : 'portal, for its data in general'} | ${p[3]} | ${cell(p[4], 200)} |`).join('\n')}

Read and not counted (their portals give licences dataset by dataset, have no terms, or do not answer): see the
\`round 4\` rows of \`org-terms-searched.json\`.

Madrid: ${drops.filter((d) => /Madrid/.test(d.org)).length} entries dropped (engineering works of the city's
GEOPROCESO inventory, tunnels, underpasses, street corridors, a motorway junction); the area surveys stay.
Saitama: the ${n(base.get('esri-pointclouds').entries.filter((e) => /^埼玉県GIS/.test(e.provider ?? '')).length + base.get('pointclouds-world').entries.filter((e) => /^埼玉県GIS/.test(e.provider ?? '')).length)} river and district point clouds were never dropped,
only of unknown licence; the ${drops.filter((d) => /埼玉/.test(d.org)).length} road layers the publisher marked deleted (削除) are dropped, and the
398 numbered road routes (r001 to r463) the crawl dropped in search6 stay out: road corridors, like Madrid's streets.
The five public-works office districts (県土整備事務所管内) are flagged regional.
Binghamton University (Rapa Nui) and the University of Vermont stay licence-unknown.

${earlier}`;
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}
