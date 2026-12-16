/**
 * epsg.js — EPSG codes this repo knows without a network: proj4 definitions (the table and the families derived by
 * rule, read by geo.js) and a compact list of common codes with their names, for the CRS fields of the desktop app
 * and the tilers. No imports: the desktop view bundles it as it is.
 */

// proj4 only knows EPSG:4326/3857 by itself. These are the projected CRSs the national open-LiDAR
// catalogues use (flai-ai/open-lidar-data declares one per dataset, and its COPC files carry NO CRS
// VLR at all), taken from epsg.io. OSGB36 (27700) uses the 7-parameter Helmert instead of the OSTN15
// grid proj4js cannot load: metres-level, plenty for placing a dataset on a globe.
export const EPSG_DEFS = {
  2039: '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=-24.0024,-17.1032,-17.8444,-0.33077,-1.85269,1.66969,5.4248 +units=m +no_defs',
  2056: '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs',
  2154: '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  2958: '+proj=utm +zone=17 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  2169: '+proj=tmerc +lat_0=49.8333333333333 +lon_0=6.16666666666667 +k=1 +x_0=80000 +y_0=100000 +ellps=intl +towgs84=-265.8867,76.9851,20.2667,0.33746,3.09264,-2.53861,0.4598 +units=m +no_defs',
  2176: '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.999923 +x_0=5500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // PL-2000 zone 5
  2177: '+proj=tmerc +lat_0=0 +lon_0=18 +k=0.999923 +x_0=6500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  2178: '+proj=tmerc +lat_0=0 +lon_0=21 +k=0.999923 +x_0=7500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // PL-2000 zone 7
  2179: '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.999923 +x_0=8500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // PL-2000 zone 8
  2230: '+proj=lcc +lat_0=32.1666666666667 +lon_0=-116.25 +lat_1=33.8833333333333 +lat_2=32.7833333333333 +x_0=2000000.0001016 +y_0=500000.0001016 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=us-ft +no_defs',   // NAD83 / California zone 6 (ftUS)
  3089: '+proj=lcc +lat_0=36.3333333333333 +lon_0=-85.75 +lat_1=37.0833333333333 +lat_2=38.6666666666667 +x_0=1500000 +y_0=999999.999898399 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=us-ft +no_defs',   // NAD83 / Kentucky Single Zone (ftUS)
  2193: '+proj=tmerc +lat_0=0 +lon_0=173 +k=0.9996 +x_0=1600000 +y_0=10000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  2180: '+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3006: '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3059: '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.9996 +x_0=500000 +y_0=-6000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3067: '+proj=utm +zone=35 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3301: '+proj=lcc +lat_0=57.5175539305556 +lon_0=24 +lat_1=59.3333333333333 +lat_2=58 +x_0=500000 +y_0=6375000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3346: '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.9998 +x_0=500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3948: '+proj=lcc +lat_0=48 +lon_0=3 +lat_1=47.25 +lat_2=48.75 +x_0=1700000 +y_0=7200000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3794: '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.9999 +x_0=500000 +y_0=-5000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  3812: '+proj=lcc +lat_0=50.797815 +lon_0=4.35921583333333 +lat_1=49.8333333333333 +lat_2=51.1666666666667 +x_0=649328 +y_0=665262 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  4083: '+proj=utm +zone=28 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  5514: '+proj=krovak +lat_0=49.5 +lon_0=24.8333333333333 +alpha=30.2881397527778 +k=0.9999 +x_0=0 +y_0=0 +ellps=bessel +towgs84=589,76,480,0,0,0,0 +units=m +no_defs',
  6344: '+proj=utm +zone=15 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  6670: '+proj=tmerc +lat_0=33 +lon_0=131 +k=0.9999 +x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  6673: '+proj=tmerc +lat_0=36 +lon_0=134.333333333333 +k=0.9999 +x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // JGD2011 / Japan plane V (Kobe)
  3826: '+proj=tmerc +lat_0=0 +lon_0=121 +k=0.9999 +x_0=250000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // TWD97 / TM2 zone 121
  3414: '+proj=tmerc +lat_0=1.36666666666667 +lon_0=103.833333333333 +k=1 +x_0=28001.642 +y_0=38744.572 +ellps=WGS84 +units=m +no_defs',   // SVY21 / Singapore TM
  9377: '+proj=tmerc +lat_0=4 +lon_0=-73 +k=0.9992 +x_0=5000000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',   // MAGNA-SIRGAS 2018 / Origen-Nacional (Colombia)
  6674: '+proj=tmerc +lat_0=36 +lon_0=136 +k=0.9999 +x_0=0 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  6991: '+proj=tmerc +lat_0=31.7343936111111 +lon_0=35.2045169444444 +k=1.0000067 +x_0=219529.584 +y_0=626907.39 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  7791: '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  7792: '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  31255: '+proj=tmerc +lat_0=0 +lon_0=13.3333333333333 +k=1 +x_0=0 +y_0=-5000000 +ellps=bessel +towgs84=577.326,90.129,463.919,5.137,1.474,5.297,2.4232 +units=m +no_defs',
  32137: '+proj=lcc +lat_0=31.6666666666667 +lon_0=-98.5 +lat_1=33.9666666666667 +lat_2=32.1333333333333 +x_0=600000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  27700: '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs',
  28992: '+proj=sterea +lat_0=52.1561605555556 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.4171,50.3319,465.5524,1.9342,-1.6677,9.1019,4.0725 +units=m +no_defs',
  29902: '+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +a=6377340.189 +rf=299.3249646 +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs',
  31370: '+proj=lcc +lat_0=90 +lon_0=4.36748666666667 +lat_1=51.1666672333333 +lat_2=49.8333339 +x_0=150000.013 +y_0=5400088.438 +ellps=intl +towgs84=-106.8686,52.2978,-103.7239,0.3366,-0.457,1.8422,-1.2747 +units=m +no_defs',
};

/**
 * `EPSG:<n>` → a proj4 definition. Also derives the UTM families by rule: WGS84 (326xx north,
 * 327xx south) and ETRS89 (258xx), CGCS2000 Gauss-Krüger (4491-4554), and the local ones of Sweden, Finland and Germany. Anything else (WKT, a proj string) passes through unchanged.
 */
export function crsDefinition(crs) {
  // `EPSG:<horizontal>+<vertical>`: the horizontal part, as proj4 has no vertical datums (vertical.js reads the other)
  const m = /^\s*EPSG:(\d+)(\+(?:EPSG:)?\d+)?\s*$/i.exec(String(crs));
  if (!m) return crs;
  if (m[2]) crs = `EPSG:${m[1]}`;
  const code = +m[1];
  if (EPSG_DEFS[code]) return EPSG_DEFS[code];
  if (code >= 32601 && code <= 32660) return `+proj=utm +zone=${code - 32600} +datum=WGS84 +units=m +no_defs`;
  if (code >= 32701 && code <= 32760) return `+proj=utm +zone=${code - 32700} +south +datum=WGS84 +units=m +no_defs`;
  // CGCS2000 Gauss-Krüger, what Chinese photogrammetry exports (an OSGB metadata.xml) are in: the 6° zones 13-23
  // (4491-4501) and the 3° zones 25-45 (4513-4533) carry the zone number in the easting, 4502-4512 and 4534-4554
  // are named by central meridian.
  const gk = (lon0, x0) => `+proj=tmerc +lat_0=0 +lon_0=${lon0} +k=1 +x_0=${x0} +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  if (code >= 4491 && code <= 4501) return gk((code - 4478) * 6 - 3, (code - 4478) * 1e6 + 5e5);
  if (code >= 4502 && code <= 4512) return gk(75 + 6 * (code - 4502), 5e5);
  if (code >= 4513 && code <= 4533) return gk(3 * (code - 4488), (code - 4488) * 1e6 + 5e5);
  if (code >= 4534 && code <= 4554) return gk(75 + 3 * (code - 4534), 5e5);
  if (code >= 25828 && code <= 25838) return `+proj=utm +zone=${code - 25800} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  // the transverse Mercators of cities and counties: SWEREF99 (3007-3018), ETRS-GKn of Finland (3873-3885, the zone in
  // the easting), and Germany's DHDN Gauss-Krüger zones 2-5 (31466-31469, and their withdrawn codes 31462-31465)
  if (code >= 3007 && code <= 3018) return gk([12, 13.5, 15, 16.5, 18, 14.25, 15.75, 17.25, 18.75, 20.25, 21.75, 23.25][code - 3007], 150000);
  if (code >= 3873 && code <= 3885) return gk(code - 3854, (code - 3854) * 1e6 + 5e5);
  if (code >= 31462 && code <= 31469) {
    const zone = code <= 31465 ? code - 31460 : code - 31464;
    return `+proj=tmerc +lat_0=0 +lon_0=${zone * 3} +k=1 +x_0=${zone * 1e6 + 5e5} +y_0=0 +ellps=bessel +towgs84=598.1,73.7,418.2,0.202,0.045,-2.455,6.7 +units=m +no_defs`;
  }
  return crs;                                   // EPSG:4326 / 3857 — proj4 knows them already
}

/**
 * A proj4 definition for `EPSG:<n>` or a bare `<n>`, or null: crsDefinition's, then a few more families whose
 * definition follows from the code (NAD83 and ED50 UTM, GDA94 and GDA2020 MGA, SIRGAS 2000 UTM south, the French
 * CC zones), then proj4's own 4326 and 3857. Others need epsg.io (`https://epsg.io/<n>.proj4`).
 */
export function proj4ForCode(v) {
  const m = /^\s*(?:EPSG:)?(\d+)\s*$/i.exec(String(v));
  if (!m) return null;
  const code = +m[1];
  const known = crsDefinition(`EPSG:${code}`);
  if (known !== `EPSG:${code}`) return known;
  const utm = (z, rest) => `+proj=utm +zone=${z} ${rest} +units=m +no_defs`;
  if (code >= 26901 && code <= 26923) return utm(code - 26900, '+datum=NAD83');
  if (code >= 23028 && code <= 23038) return utm(code - 23000, '+ellps=intl +towgs84=-87,-98,-121,0,0,0,0');
  if (code >= 28348 && code <= 28358) return utm(code - 28300, '+south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0');
  if (code >= 7846 && code <= 7859) return utm(code - 7800, '+south +ellps=GRS80');
  if (code >= 31978 && code <= 31985) return utm(code - 31960, '+south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0');
  if (code >= 3942 && code <= 3950) {
    const k = code - 3942;
    return `+proj=lcc +lat_0=${42 + k} +lon_0=3 +lat_1=${41.25 + k} +lat_2=${42.75 + k} +x_0=1700000 +y_0=${1200000 + 1000000 * k} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  }
  if (code === 4326) return '+proj=longlat +datum=WGS84 +no_defs';
  if (code === 3857) return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs';
  return null;
}

// Common codes, by hand: [code, name, words a search may use]. The families after it are generated.
const COMMON = [
  [4326, 'WGS 84', 'lon lat geographic gps'], [4979, 'WGS 84 (3D)', 'geographic ellipsoidal height'], [4978, 'WGS 84 geocentric', 'ecef'],
  [3857, 'WGS 84 / Pseudo-Mercator', 'web mercator google'], [3395, 'WGS 84 / World Mercator', ''],
  [3413, 'WGS 84 / NSIDC Sea Ice Polar Stereographic North', 'arctic'], [3031, 'WGS 84 / Antarctic Polar Stereographic', 'antarctica'],
  [4258, 'ETRS89', 'europe geographic'], [3035, 'ETRS89-extended / LAEA Europe', ''], [3034, 'ETRS89-extended / LCC Europe', ''],
  [2154, 'RGF93 v1 / Lambert-93', 'france lambert93 l93'], [9794, 'RGF93 v2b / Lambert-93', 'france lambert93 l93'],
  [27572, 'NTF (Paris) / Lambert zone II', 'france lambert 2 etendu'], [27571, 'NTF (Paris) / Lambert zone I', 'france'],
  [27573, 'NTF (Paris) / Lambert zone III', 'france'], [27574, 'NTF (Paris) / Lambert zone IV', 'france corse'],
  [2975, 'RGR92 / UTM zone 40S', 'reunion'], [2972, 'RGFG95 / UTM zone 22N', 'guyane'], [5490, 'RGAF09 / UTM zone 20N', 'antilles guadeloupe martinique'],
  [4471, 'RGM04 / UTM zone 38S', 'mayotte'], [3163, 'RGNC91-93 / Lambert New Caledonia', 'nouvelle caledonie'], [3297, 'RGPF / UTM zone 6S', 'polynesie tahiti'],
  [2056, 'CH1903+ / LV95', 'switzerland suisse'], [21781, 'CH1903 / LV03', 'switzerland suisse'],
  [31370, 'Belgian 1972 / Belgian Lambert 72', 'belgium'], [3812, 'ETRS89 / Belgian Lambert 2008', 'belgium'],
  [2169, 'Luxembourg 1930 / Gauss', 'luxembourg'], [28992, 'Amersfoort / RD New', 'netherlands rijksdriehoek'],
  [27700, 'OSGB36 / British National Grid', 'uk england'], [29902, 'TM65 / Irish Grid', 'ireland'], [2157, 'IRENET95 / Irish Transverse Mercator', 'ireland itm'],
  [31467, 'DHDN / 3-degree Gauss-Kruger zone 3', 'germany'], [31468, 'DHDN / 3-degree Gauss-Kruger zone 4', 'germany'],
  [31287, 'MGI / Austria Lambert', 'austria'], [3416, 'ETRS89 / Austria Lambert', 'austria'],
  [5514, 'S-JTSK / Krovak East North', 'czechia slovakia'], [2180, 'ETRS89 / Poland CS92', 'poland'], [2177, 'ETRS89 / Poland CS2000 zone 6', 'poland'],
  [23700, 'HD72 / EOV', 'hungary'], [3765, 'HTRS96 / Croatia TM', 'croatia'], [3794, 'Slovenia 1996 / Slovene National Grid', 'slovenia'],
  [3844, 'Pulkovo 1942(58) / Stereo70', 'romania'], [2100, 'GGRS87 / Greek Grid', 'greece'],
  [3003, 'Monte Mario / Italy zone 1', 'italy'], [3004, 'Monte Mario / Italy zone 2', 'italy'],
  [6707, 'RDN2008 / UTM zone 32N', 'italy'], [6708, 'RDN2008 / UTM zone 33N', 'italy'], [6709, 'RDN2008 / UTM zone 34N', 'italy'],
  [3763, 'ETRS89 / Portugal TM06', 'portugal'], [4083, 'REGCAN95 / UTM zone 28N', 'canary islands spain'],
  [3006, 'SWEREF99 TM', 'sweden'], [3067, 'ETRS89 / TM35FIN(E,N)', 'finland'], [3059, 'LKS92 / Latvia TM', 'latvia'],
  [3346, 'LKS94 / Lithuania TM', 'lithuania'], [3301, 'Estonian Coordinate System of 1997', 'estonia'],
  [4269, 'NAD83', 'north america geographic'], [4267, 'NAD27', ''], [5070, 'NAD83 / Conus Albers', 'usa'],
  [3310, 'NAD83 / California Albers', 'usa'], [2263, 'NAD83 / New York Long Island (ftUS)', 'usa'],
  [3978, 'NAD83 / Canada Atlas Lambert', 'canada'], [3347, 'NAD83 / Statistics Canada Lambert', 'canada'],
  [4674, 'SIRGAS 2000', 'south america brazil geographic'],
  [4283, 'GDA94', 'australia geographic'], [7844, 'GDA2020', 'australia geographic'], [3577, 'GDA94 / Australian Albers', 'australia'],
  [3112, 'GDA94 / Geoscience Australia Lambert', 'australia'], [2193, 'NZGD2000 / New Zealand Transverse Mercator 2000', 'new zealand nztm'],
  [4490, 'CGCS2000', 'china geographic'], [6668, 'JGD2011', 'japan geographic'],
  [5186, 'Korea 2000 / Central Belt 2010', 'korea'], [5179, 'Korea 2000 / Unified CS', 'korea'],
  [3826, 'TWD97 / TM2 zone 121', 'taiwan'], [2326, 'Hong Kong 1980 Grid System', 'hong kong'], [3414, 'SVY21 / Singapore TM', 'singapore'],
  [2039, 'Israel 1993 / Israeli TM Grid', 'israel'], [22391, 'Carthage / Nord Tunisie', 'tunisia'], [26191, 'Merchich / Nord Maroc', 'morocco'],
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX'];

let list = null;
/**
 * The bundled codes, `{ code: 'EPSG:<n>', name, words }`, common ones first then the families (UTM zones of WGS 84,
 * ETRS89, NAD83, ED50 and SIRGAS 2000; MGA zones; CGCS2000 Gauss-Kruger; the CC zones; Japan's plane systems).
 */
export function epsgList() {
  if (list) return list;
  const out = COMMON.map(([n, name, words]) => ({ code: `EPSG:${n}`, name, words }));
  const add = (from, to, name, words = '') => { for (let n = from; n <= to; n++) out.push({ code: `EPSG:${n}`, name: name(n), words }); };
  add(32601, 32660, (n) => `WGS 84 / UTM zone ${n - 32600}N`);
  add(32701, 32760, (n) => `WGS 84 / UTM zone ${n - 32700}S`);
  add(25828, 25838, (n) => `ETRS89 / UTM zone ${n - 25800}N`, 'europe');
  add(26901, 26923, (n) => `NAD83 / UTM zone ${n - 26900}N`, 'usa canada');
  add(23028, 23038, (n) => `ED50 / UTM zone ${n - 23000}N`, 'europe');
  add(31978, 31985, (n) => `SIRGAS 2000 / UTM zone ${n - 31960}S`, 'brazil south america');
  add(28348, 28358, (n) => `GDA94 / MGA zone ${n - 28300}`, 'australia utm');
  add(7846, 7859, (n) => `GDA2020 / MGA zone ${n - 7800}`, 'australia utm');
  add(4491, 4501, (n) => `CGCS2000 / Gauss-Kruger zone ${n - 4478}`, 'china');
  add(4502, 4512, (n) => `CGCS2000 / Gauss-Kruger CM ${75 + 6 * (n - 4502)}E`, 'china');
  add(4513, 4533, (n) => `CGCS2000 / 3-degree Gauss-Kruger zone ${n - 4488}`, 'china');
  add(4534, 4554, (n) => `CGCS2000 / 3-degree Gauss-Kruger CM ${75 + 3 * (n - 4534)}E`, 'china');
  add(3942, 3950, (n) => `RGF93 v1 / CC${n - 3900}`, 'france conique conforme');
  add(6669, 6687, (n) => `JGD2011 / Japan Plane Rectangular CS ${ROMAN[n - 6669]}`, 'japan');
  return (list = out);
}

/** What a CRS text is: `local`, `epsg` (`EPSG:<n>` or a bare number), `proj4` (`+proj=…`), `wkt`, or `other`. */
export function crsKind(v) {
  const s = String(v ?? '').trim();
  if (/^local$/i.test(s)) return 'local';
  if (/^(?:EPSG:)?\d+$/i.test(s)) return 'epsg';
  if (/^\+\w+/.test(s)) return 'proj4';
  if (/^[A-Z][A-Z0-9_]*\[/i.test(s)) return 'wkt';
  return 'other';
}

/**
 * The entries a query matches: every word of it must appear in the code, the name or the search words, with
 * punctuation ignored ("2154", "lambert 93", "utm 31n"). An empty query returns the common codes.
 */
export function searchEpsg(query, limit = 60) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const words = norm(String(query ?? '')).split(' ').filter(Boolean).filter((w) => w !== 'epsg');
  const all = epsgList();
  if (!words.length) return all.slice(0, Math.min(limit, COMMON.length));
  const hits = [];
  for (const e of all) {
    const code = e.code.slice(5), hay = ` ${norm(e.name)} ${e.words} `;
    // each word matches the start of a word of the name, or (3 digits or more) the start of the code:
    // "utm 31" finds the zones 31, not 31978
    if (words.every((w) => hay.includes(` ${w}`) || (w.length >= 3 && /^\d+$/.test(w) && code.startsWith(w)))) hits.push(e);
    if (hits.length >= limit) break;
  }
  return hits;
}
