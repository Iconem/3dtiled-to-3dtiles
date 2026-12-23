#!/usr/bin/env node
/**
 * relevance.mjs — step 5: is each scan worth showing? Reads every entry (features.mjs) and decides keep, drop or
 * "unsure, kept", with a reason category. Read by apply.mjs; run alone, it prints the counts.
 *
 *   node relevance.mjs [--list=<category>] [--set=<set>] [--sample=<n>]
 *
 * Worth showing: a monument, a heritage or archaeological site, a city or district captured by a public body, a
 * landscape or natural site, a campus or a public space, at least ~20 m wide. Not worth showing: works and engineering
 * surveys (construction progress, stockpiles, quarries, plants, inspections of a road, a bridge, a roof, a mast),
 * objects and vehicles, BIM/CAD exports, interiors, tests, samples and software demos, twins and repeats of one
 * capture, class extracts of a point cloud (ground only, buildings only, vegetation…: always, in any set), private houses, scans no title or description identifies.
 *
 * The decision reads the title, summary, description, tags, owner and organisation, and the baked footprint. Words that
 * name heritage keep an entry whatever else its title says; an owner decided as a whole is in OWNERS below (as a hash of its username).
 */
import crypto from 'node:crypto';
import { features } from './features.mjs';
import { args } from './lib.mjs';

/** Sets whose every entry is a public body's survey or a curated source: read for size, twins and dead services only. */
const CURATED = new Set(['lidar-usa', 'lidar-usa-regional', 'flai', 'plateau', 'japan-pointclouds', 'openheritage3d', 'buildings-3d', 'world-sampler', 'cities', 'heritage-meshes', 'funes', 'aerometrex', 'vexcel']);
const MIN_M = 20;

// \b reads only ASCII letters as a word ("Ústí" would hold the word "st"): boundaries are tested on any letter or digit
const B0 = String.raw`(?<![\p{L}\p{N}])`, B1 = String.raw`(?![\p{L}\p{N}])`;
const ub = (src) => src.replace(/\\b(?=[(\[\\A-Za-z])/g, B0).replace(/\\b/g, B1);
const rx = (parts, flags = 'iu') => new RegExp(ub(parts.join('|')), flags);
// \b fails on non-Latin letters and on names_joined_by_underscores: titles are read with _ and - as spaces
const HERITAGE = rx([
  String.raw`\b(church|chapel|cathedral|basilica|abbey|priory|monaster\w*|convent\w*|temple|shrine|mosque|synagogue|pagoda|stupa|castle|citadel|fortress|fort|tower of|alcazaba|alc[aá]zar|torre|palazzo|ruins?|archaeolog\w*|archeolog\w*|heritage|monuments?|memorial|cemetery|cemeteries|burying ground|graveyard|tombs?|necropolis|pyramids?|moai|ahu|petroglyphs?|historic\w*|museum|palace|lighthouse|windmill|watermill|old town|amphitheat\w+|acropolis|mausoleum|obelisk|aqueduct|battlefield|mission|pueblo|mound|cairn|dolmen|menhir|hillfort|unesco|world heritage)\b`,
  String.raw`\b(kirche|kapelle|dom|kloster|schloss|burg|burgruine|ruine|festung|denkmal|altstadt|friedhof|rathaus|museum)\b`,
  String.raw`\b([ée]glise|chapelle|cath[ée]drale|abbaye|prieur[ée]|ch[âa]teau|forteresse|citadelle|patrimoine|vestiges?|mus[ée]e|phare|coll[ée]giale|remparts?|cimeti[èe]re|beffroi|site arch[ée]ologique)\b`,
  String.raw`\b(iglesia|capilla|catedral|monasterio|convento|castillo|castelo|fortaleza|ruinas|arqueol[oó]gic\w+|patrimonio|museo|museu|palacio|pal[aá]cio|faro|pukar[aá]|huaca|igreja|mosteiro|chiesa|castello|duomo|rovine|zona arqueol[oó]gica|templo|pir[aá]mide)\b`,
  String.raw`\b(kirke|kyrka|kirkko|slott|borg|festning|ruin|kloster|kerk|kasteel|molen|vesting|kostel|hrad|z[aá]mek|zamek|ko[śs]ci[oó][łl]|baznīca|pils|linnus|kirik|mõis)\b`,
  String.raw`\b(церква|церковь|собор|монастир|монастырь|замок|фортеця|крепость|храм|кремль|музей)\b`,
  String.raw`古宅|反射炉|城跡|城址|遺跡|古墳|史跡|神社|寺院|[^\s]寺\b|天守|文化財|博物館|開拓の村|世界遺産|寺$|城$|古迹|遗址|寺庙|古蹟|老街|廟`,
]);
const NATURE = rx([
  String.raw`\b(national park|state park|nature reserve|wildlife (area|refuge)|ecological reserve|glacier|volcano|crater|landslide|landslip|rockfall|cliffs?|coast\w*|beach|canyon|gorge|caves?|island|lake|waterfall|falls|wetlands?|estuary|dunes?|forest|mountain|summit|reef|geolog\w+|outcrop|shoreline|lagoon|marsh|creek|river|preserve|arboretum|botanic\w*|garden|park|trail|campus|university|college|school|stadium|estadio|mercado|market|plaza|square|harbou?r|marina|village|town|downtown|city|cbd|district|neighbou?rhood|zoo)\b`,
  String.raw`\b(parque|reserva|playa|praia|isla|ilha|lago|r[ií]o|cascada|volc[aá]n|glaciar|sendero|plaza|pra[çc]a|pueblo|ciudad|cidade|centro|barrio|universidad\w*|campus|jard[ií]n|bosque|sierra|cerro|laguna|humedal|acantilado)\b`,
  String.raw`\b(parc|plage|[îi]le|lac|rivi[èe]re|falaise|for[êe]t|jardin|place|ville|village|centre[- ]ville|quartier|universit[ée]|port|cap|montagne|gorges|grotte|dune)\b`,
  String.raw`\b(stadt|innenstadt|dorf|platz|insel|see|wald|berg|gletscher|garten|hafen|universit[äa]t|zentrum|sentrum|kommune|kommun|by|bydel|torg|havn|hamn|fjell|skog|strand|vatn|øy|gemeente|stad|dorp|plein|bos|eiland|miasto|rynek|centrum)\b`,
  String.raw`公園|河川|川$|湖|島|山$|海岸|市$|町$|村$|大学|キャンパス|駅|庭園|滝|渓谷|國家公園|校園|大學`,
]);
const TEST = rx([
  String.raw`(^|[^a-z])(tests?\d*|teste|testing|tested|copy|copia|kopie|untitled|dummy|samples?|delete|deleteme|tmp|temp|trial|try\d*|prueba\w*|essai|versuch|probe|practice|exercise|ejercicio|tutorial|lesson|workshop|training|homework|assignment|lab\d+|poc|proof of concept|example|ejemplo|beispiel|exemple|demo\d*|démo|demonstration|benchmark|regression|debug|draft|borrador)([^a-z]|$)`,
  String.raw`[a-z0-9]Test([^a-z]|$)`, String.raw`テスト|試作|测试|測試|サンプル`,
], 'u');
const TEST_I = new RegExp(TEST.source.replace('[a-z0-9]Test([^a-z]|$)|', ''), 'iu');
const CONSTRUCTION = rx([
  String.raw`\b(constructions?|construcci[oó]n|constru[çc][ãa]o|jobsite|job site|site ?progress|progress|as[- ]?built|earthworks?|excavat\w+|grading|stock ?piles?|volumes?|volumetr\w+|cut ?(and|&)? ?fill|foundations?|site ?plan|development site|subdivision|phase ?\d+|pre[- ]?con\w*|post[- ]?con\w*|demolition|demo site|build(ing)? site|worksite|works|contractor|utbygging\w*|anlegg\w*|byggeplass|baustelle|bauphase|bauabschnitt|chantier|travaux|terrassement|obras?|avance de obra|canteiro|bouwplaats|budowa|stavba|rakennus\w*|työmaa)\b`,
  String.raw`工事|施工|造成|建設|工程|工地|完工|施工中`,
]);
const INDUSTRY = rx([
  String.raw`\b(quarry|quarries|pit|mines?|mining|landfill|dump|tailings|tsf|gravel|sand ?pit|borrow|aggregate|asphalt|concrete plant|cement|plant|factory|refinery|tank ?farm|tanks?|substation|transmission|power ?lines?|powerlines?|pylons?|pipelines?|cell ?tower|telecom|gsm|antenna|mast|solar|pv|photovoltai\w+|wind ?(farm|turbine)s?|turbines?|warehouse|depot|logistics|silo|sawmill|wwtp|wastewater|treatment plant|pump ?station|lift station|well ?pad|rig|drill\w*|compressor|oil|gas)\b`,
  String.raw`\b(steinbruch|kiesgrube|tagebau|deponie?|deponi|massetak|pukkverk|carri[èe]re|gravi[èe]re|d[ée]charge|cantera|mina|vertedero|relleno sanitario|pedreira|aterro|kopalnia|żwirownia|kraftwerk|umspannwerk|usine|f[aá]brica|planta|bedrijventerrein|gruva|t[äa]kt|louhos)\b`,
  String.raw`採石|鉱山|処分場|工場|廠$|三廠|二廠|一廠|變電|礦`,
]);
const INSPECTION = rx([
  String.raw`\b(inspect\w*|inspe[cç]\w+|roof\w*|rooftop|toiture|dach|facade|fa[çc]ade|fassade|culverts?|drain\w*|ditch\w*|channel|sewer|storm ?water|retaining wall|embankment|levee|dike|dyke|spillway|erosion control|patching|pavement|resurfacing|repair|crack\w*|survey ?control|topo(graphic)? survey|as[- ]found|utility|utilities|encroachment|right[- ]of[- ]way|row|easement|alignment|corridor|interchange|intersection|roundabout|overpass|underpass|bypass|widening|realignment)\b`,
  String.raw`点検|橋梁点検|邊坡|崩塌|法面|擁壁`,
]);
const INFRA = rx([String.raw`\b(bridges?|bru|bro|br[üu]cke|pont|puente|ponte|viaduct\w*|tunnel\w*|dam|barrage|presa|weir|lock|road|rd|highway|hwy|freeway|motorway|autobahn|route|ruta|carretera|rodovia|street|ave|avenue|blvd|rail\w*|runway|taxiway|airport|airfield|aerodrome|heliport|parking|car ?park|fv\.? ?\d+|e\d{1,3}|rv\.? ?\d+|i[- ]?\d{2,3}|us[- ]?\d{2,3}|sr[- ]?\d+|ky ?\d+|md ?\d+)\b`, String.raw`橋|道路|高架|國道|隧道|トンネル|ダム|堤防`]);
const OBJECT = rx([
  String.raw`\b(cars?|trucks?|vehicles?|excavators?|bulldozer|dragline|machine|machinery|tractor|trailer|aircraft|airplane|helicopter|manhole|christmas tree|power poles|hydrant|transformer|generator|wreck)\b`,
  String.raw`\b(accident|crash|collision|crime ?scene|forensic\w*|homicide|incident scene|fatal\w*|ois|shooting|fire scene|arson)\b`,
]);
const BIM = rx([String.raw`\b(bim|revit|ifc|dwg|dgn|sketchup|skp|3ds ?max|cityengine|procedural|multipatch|extru\w+|visuali[sz]ation of (a|the) (possible|proposed|planned)|3d-visualisering av en mulig|masterplan|master plan|illustrasjon|desk model|synthetic|simulat\w+|simulatie|mockup|mock[- ]up)\b`]);
const BIM_TITLE = rx([String.raw`\b(cad|proposed|proposal|concept\w*|design|lod[12]|planlagt|entwurf|rendering)\b`]);
const INTERIOR = rx([String.raw`\b(interiors?|indoors?|inside|office|room|basement|floor ?\d+|\d+(st|nd|rd|th) floor|hallway|corridor inside|lobby|kitchen|garage|attic|cellar|matterport|navvis|slam|geoslam|handheld|backpack|apartment|flat|suite|classroom|gym|auditorium|hangar|safe ?room)\b`, String.raw`室内|屋内|內部`]);
const PRIVATE = rx([String.raw`\b((my|our|his|her) (house|home|yard|backyard|property|farm|place)|residence|residential (lot|property)|backyard|back yard|cabin|homestead|house survey|family|hytte|einfamilienhaus|wohnhaus|enebolig|eiendom|tomt)\b`]);
const HOUSE = rx([String.raw`\b(house|home|property|ranch|farm|casa|maison|cottage|villa|finca|chalet)\b`]);
// a title that names nothing: a tool's default name, a date stamp, a code
const GENERIC_TOKEN = /^(3d|dsm|dtm|las|lasd|slpk|wsl\d*|mesh\w*|textured|integrated|tiled|model\w*|scene\w*|layer\w*|points?|clouds?|pointcloud\w*|lidar|gaussian|splats?|gs|project\d*|export|output|merged?|clip\w*|final|new|group\d*|part\d*|area\d*|zone\d*|block\d*|site\d*|flight\d*|mission\d*|unnamed\w*|untitled|default|package|drone|uav|uas|rgb|color\w*|colou?ri[sz]ed|high|medium|low|res|resolution|quality|ultra|optimi[sz]ed|v\d+|\d+(cm|mm|m|pts?)|epsg\d*|wgs\d*|utm\d*\w?|nad\d*|egm\d*|nuage|de|nube|puntos|malla|punktwolke|punktsky|punktmoln|rutnät|maillage|メッシュ|ポイント|クラウド|モデル|網格|點雲|[a-z]?\d+[a-z]?|[a-z]{1,2})$/i;
const GENERIC = { test: (t) => { const toks = t.split(/[\s_\-.,()]+/).filter(Boolean); return toks.length > 0 && toks.every((x) => GENERIC_TOKEN.test(x)); } };
const CODE = /^(?=.*\d)[A-Za-z]{0,4}\d[\w\-. ]*$/;

/**
 * Owners decided as a whole, read on their items: [owners, decision, category, reason]. The repository is public, so an
 * owner is written as the first 12 hex digits of the SHA-256 of its lowercased ArcGIS username, never as the username.
 */
const ownerHash = (o) => crypto.createHash('sha256').update(String(o ?? '').toLowerCase()).digest('hex').slice(0, 12);
const OWNERS = [
  // firms' works and client surveys: what is not a city, a campus or heritage goes
  [new Set(['0414ded23e8e', '0463100c67d7', '0b742c35ff2e', '114e21627d29', '127f1fdb6d7e', '13db3a75b522', '1a142d8fbea6', '1cb80b88c91a', '207ca59dfbce', '246e2a590e9d', '28253cb20b40', '28358204229d', '293e038af91c', '2fc415b5bbf0', '30d32a6ae7e0', '30ecc230ff5c', '3294cf13cab4', '38efa5f6fb24', '3f0ef66080bc', '4312b547197e', '49a5ce4d44de', '4a1bee8c07a4', '4b7823ec1ffe', '640fc135fe1d', '67b37db7a6f0', '6f1b44edaaf7', '73363f685461', '7a34e1ebc821', '7c04f6c61465', '7f5e7a759f19', '829a2f38b3d0', '83c2db3c236b', '85a3ade2f6eb', '86c65adbcb45', '8740e031d4b3', '9e7c24a40a4f', 'a4917c5c488a', 'ac6fe0246570', 'af929e304d36', 'b03089b817bd', 'b3ea2c84e91e', 'b406d4edd851', 'bd4b8aa11241', 'bedb5b003a22', 'cfc223083d3d', 'e35d8f6805ac', 'e6bdd4711043', 'ebeb89c2cc85', 'ec9aaa5aeb3f', 'ed2db307b249', 'eda19f13a7af', 'ee2923d31194', 'eef336fc7ac7', 'f291ddd000da', 'f4809eb49db6', 'f4b236f81594', 'f4bf2a6d06bb', 'faf7efe538cc']), 'firm'],
  // student and course accounts: coursework unless it names a place worth showing
  [new Set(['089d80d4d4aa','a214ecd99f97']), 'drop', 'interior', 'school rooms scanned for a course (cut point clouds)'],
  [new Set(['3a6e28285210']), 'drop', 'bim-cad', 'a desk model built from OpenStreetMap footprints and estimated heights, not a capture (the item says so)'],
];
const FIRM_ORG = /\b(consult\w*|engineer\w*|ingenier\w*|engenharia|ingénierie|ingenieur\w*|surveying|surveyors?|geomatics?|mining|construction|contractors?|builders?|drone ?(services|solutions|tech\w*)|aerial|solutions|technolog\w*|inc|llc|ltd|limited|gmbh|pty|corp|s\.?a\.?s?|s\.?r\.?o|a\.?s|ab|oy|bv|b\.v|plc|co\.?,? ?ltd|有限公司|株式会社|industrial|terminal|pelindo|energy|power|utilities|telecom|properties|realty|development)\b/iu;
const PUBLIC_ORG = /\b(city|county|town|township|village|borough|municipal\w*|council|government|gov|state of|province|department|ministry|agency|authority|commission|district|university|college|school|institute|museum|national|federal|survey|parks?|kommune|kommun|fylkeskommune|stadt|landkreis|kreis|gemeinde|kanton|land|amt|ville|m[ée]tropole|agglom[ée]ration|communaut[ée]|d[ée]partement|r[ée]gion|ayuntamiento|municipalidad|gobierno|junta|xunta|diputaci[oó]n|prefeitura|governo|comune|provincia|gemeente|provincie|rijkswaterstaat|urz[aą]d|miasto|powiat|universi\w+|hochschule|[ée]cole|県|市|町|村|大学|省|庁|政府)\b|\.gov|\.edu|_edu\b/iu;

const norm = (s) => String(s ?? '').replace(/[_\-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
const TOOL_TEXT = /^(this (is an? )?(integrated mesh|point ?cloud|mesh|layer)[^.]*(site scan|drone2map|reality|dji terra|metashape|pix4d)[^.]*\.?|generated with [\w ]+|textured mesh created by [\w ]+|transferred from pix4dcloud|3d (mesh|point cloud|網格|メッシュ)|dsm mesh|(3d )?mesh( clip)?|point cloud|gaussian splats?|lod version[\d.]+|pix4dcloud dataset \d+|scene layer package|[\w.]+\.(las|lasd|laz|slpk))$/i;

/**
 * A per-class extract of a point cloud: one class (ground, buildings, vegetation, wires, bridges…) cut from a lidar
 * survey, never the scan itself. Always dropped, in any set (owner's rule of 2026-12-23). A strong class word in the
 * title is enough ("Ground Point Cloud", "Vegetasjon", "Bldgs", "class 6"); a plural one ("buildings", "trees") from
 * 500 m wide; an ambiguous one ("building", "tree", "bridge", "water") only on a survey of 2 km and more whose title
 * also says lidar or point cloud. A heritage word, a park or a named landmark keeps the usual rules.
 * Returns the reason, or null.
 */
const P = String.raw`(?<![\p{L}\p{N}])`, S = String.raw`(?![\p{L}\p{N}])`;
const CLASS_STRONG = new RegExp(`${P}(ground|bare ?earth|non ?ground|off ?ground|(high|medium|low|hi|med) ?veg\\w*|vegetation|vegetasjon|végétation|vegetaci[oó]n|veg|vegbuff|kasvillisuus|puusto|maanpinta|canopy|bldgs?|bygning\\w*|bakke|skog|rakennukset|edificios|roofs|wires?|conductors?|power ?lines?|ledning\\w*|bruer|class ?\\d+|classes? \\d+|(cut|leave) trees|sursol)${S}`, 'iu');
const CLASS_PLURAL = new RegExp(`${P}(buildings|towers|bridges|trees)${S}`, 'iu');
const CLASS_WEAK = new RegExp(`${P}(building|tree|tower|bridge|bru|water|roof)${S}`, 'iu');
const CLASS_CTX = new RegExp(`${P}(lidar|las|lasd|laz|als|laser\\w*|point ?clouds?|punktsky|punktmoln|nuage|nube|classif\\w*|klass\\w*)${S}`, 'iu');
const CLASS_NOT = /state park|national park|making space for water|water (facility|tower|works)|golden gate|firth of forth|tokyo tower|ground ?(zero|level|floor)|(camp|fair|play|battle|show|parade|burial|sports?) ?grounds?|tower (bridge|of)|canopy walk|tree ?(house|top)|high ground|common ground|(med|with|and|incl\w*) vegetation/i;
const CLASS_SETS = new Set(['lidar-usa', 'lidar-usa-regional', 'flai', 'japan-pointclouds', 'openheritage3d', 'world-sampler']);
export function classExtract(f) {
  if (f.kind !== 'pointcloud' || CLASS_SETS.has(f.set)) return null;
  const t = norm(f.it?.title ?? f.e.name), L = f.size?.long ?? 0;
  if (CLASS_NOT.test(t) || HERITAGE.test(t)) return null;
  const m = t.match(CLASS_STRONG) ?? (L >= 500 ? t.match(CLASS_PLURAL) : null) ?? (L >= 2000 && CLASS_CTX.test(t) ? t.match(CLASS_WEAK) : null)
    ?? (/laserdatamosaikk|, mosaikk \(|generert fra følgende laserprosjekt/i.test(`${t} ${f.it?.snippet ?? ''} ${f.it?.description ?? ''}`) ? ['a class of the national lidar mosaic'] : null);
  return m ? `one class cut from a point cloud ("${m[0].trim()}"), not the scan itself` : null;
}

export function decide(f, ctx) {
  const { set, e, it, rec, size, kind } = f;
  const title = norm(it?.title ?? e.name), name = norm(e.name);
  const blurb = [it?.snippet, it?.description].filter((t) => t && !TOOL_TEXT.test(t.trim())).map(norm).join(' ¦ ');
  const tags = norm((it?.tags ?? []).join(', '));
  const text = `${title} ¦ ${name.replace(/^[^—]*— /, '')} ¦ ${blurb} ¦ ${tags}`;
  const owner = it?.owner ?? '', org = f.org ?? '';
  const L = size.long;
  const drop = (category, reason) => ({ decision: 'drop', category, reason });
  const keep = (why) => ({ decision: 'keep', why });
  const unsure = (why) => ({ decision: 'unsure', why });

  // 1. no longer public
  if (rec && !it && rec.service?.error && /token required|not available|does not exist|invalid url|not found/i.test(String(rec.service.error))) return drop('dead', `the service no longer answers without a token (${rec.service.error})`);
  // 2. twins and repeats (computed over all entries: ctx.twinOf)
  const tw = ctx.twinOf.get(f);
  if (tw) return drop('twin', `same footprint as "${tw.e.name}" (${tw.set}): ${tw.why}`);
  if (set === 'buildings-3d' || set === 'plateau') return TEST.test(title) && !/demo3\./.test(e.url) ? unsure('a title that reads as a test') : keep('buildings set');
  const heritage = HERITAGE.test(text);
  // 2b. a class extract of a point cloud (ground only, buildings only, vegetation…): always dropped, in any set
  const cls = classExtract(f);
  if (cls) return drop('lidar-extract', cls);
  // 3. size
  if (L != null && L < MIN_M && set === 'openheritage3d') return keep('heritage scan of a curated source (a small footprint is its nature)');
  if (L != null && L < MIN_M) return CURATED.has(set) || heritage ? unsure(`footprint ${L.toFixed(0)} m wide, under ${MIN_M} m: kept as heritage or a curated source`) : drop('tiny', `footprint ${L.toFixed(0)} m wide, under ${MIN_M} m`);
  if (CURATED.has(set)) return keep('curated source');
  // 4. tests, samples, software demos
  const saysTest = /^\W*(tests?|testing|tmp|temp|prueba|poc|テスト|測試|test data|just a test|this is a test)\W*$/i.test(it?.snippet ?? '') || (it?.tags ?? []).some((t) => /^(tests?|testing|tmp|prueba)$/i.test(t.trim()));
  const testTitle = it ? TEST.test(title) : /(^|[^a-z])(tests?|testing|untitled|dummy|tmp|temp)([^a-z]|$)/i.test(title);
  if ((testTitle || saysTest) && !heritage && !(L > 3000 && kind === 'mesh')) return drop('test', `a test, a sample or a software demo by its ${testTitle ? `title ("${(title.match(TEST) ?? ['test'])[0].trim()}")` : 'summary or tags ("test")'}`);
  const own = OWNERS.find(([set]) => set.has(ownerHash(owner)));
  if (own && own[1] === 'drop') return drop(own[2], own[3]);
  if (heritage) return keep('heritage words');
  // Esri's own staff and distributor accounts publish demo captures of cities as well as works surveys: no default for them
  const esri = /esri|_str$|_IVT\d*$|geoxc|applications prototype|living atlas|imagery virtual|arcgis (for|tutorials|demoportal)|skyline|mars3d|pix4d|dronedeploy|tencent|minedata/i.test(`${owner} ${org} ${it ? '' : e.provider ?? ''}`);
  const firm = !esri && ((own && own[1] === 'firm') || (FIRM_ORG.test(org) && !PUBLIC_ORG.test(org)) || /vendor/.test(set) && !PUBLIC_ORG.test(`${org} ${owner}`));
  const publicBody = PUBLIC_ORG.test(`${org} ${owner}`) && !(own && own[1] === 'firm');
  const place = String(e.scene ?? '').toLowerCase();
  const named = place.length >= 4 && title.toLowerCase().includes(place);
  const nature = NATURE.test(text) || named;
  const tt = `${title} ¦ ${blurb} ¦ ${tags}`;
  const ts = `${title} ¦ ${norm(it?.snippet)}`;
  if (BIM.test(ts) || BIM_TITLE.test(title)) return drop('bim-cad', `a design model or a simulation, not a capture ("${(ts.match(BIM) ?? title.match(BIM_TITLE))[0]}")`);
  if (OBJECT.test(title) && (L == null || L < 150)) return drop('object', `an object, a vehicle or an incident scene ("${title.match(OBJECT)[0]}")`);
  if (/\b(accident|crash|crime ?scene|forensic\w*|homicide|ois|arson)\b/i.test(tt)) return drop('object', `an incident scene ("${tt.match(/\b(accident|crash|crime ?scene|forensic\w*|homicide|ois|arson)\b/i)[0]}")`);
  if (INTERIOR.test(title) && (L == null || L < 300)) return drop('interior', `an interior or a handheld scan with no heritage interest ("${title.match(INTERIOR)[0]}")`);
  const tb = `${title} ¦ ${blurb}`;
  if (CONSTRUCTION.test(tb)) return drop('works-survey', `a construction or works survey ("${tb.match(CONSTRUCTION)[0]}")`);
  const soft = publicBody && NATURE.test(title);
  if (soft && (INDUSTRY.test(title) || INSPECTION.test(title))) return unsure('a public body’s capture of a named place, with a works word in its title');
  if (INDUSTRY.test(title) || INDUSTRY.test(tags)) return drop('works-survey', `an industrial site survey ("${(title.match(INDUSTRY) ?? tags.match(INDUSTRY))[0]}")`);
  if (INSPECTION.test(title) || INSPECTION.test(tags)) return drop('works-survey', `an inspection or engineering survey ("${(title.match(INSPECTION) ?? tags.match(INSPECTION))[0]}")`);
  const big = L != null && L >= 2000;
  if (firm) {
    if (big && kind === 'mesh' || nature && L >= 300 || named) return unsure('a firm’s capture that names a place');
    if (INFRA.test(title)) return drop('works-survey', `a firm’s survey of an infrastructure ("${title.match(INFRA)[0]}")`);
    return L != null && L < 1500 ? drop('works-survey', 'a firm’s site survey: no monument, city, campus or landscape named') : unsure('a firm’s capture, wide');
  }
  if (HOUSE.test(title) && L < 200 && !publicBody && !org && !nature) return drop('private', `a private house or property ("${title.match(HOUSE)[0]}")`);
  if (PRIVATE.test(title) && L < 400 && !publicBody) return drop('private', `a private house or property ("${title.match(PRIVATE)[0]}")`);
  const generic = GENERIC.test(title) || (CODE.test(title) && !/[a-z]{4}/i.test(title.replace(/wgs|utm|epsg|nad|egm|mesh|lasd?|slpk|wsl/gi, '')));
  if (generic && ctx.series.get(seriesKey(f)) >= 5 && kind === 'mesh' && L >= 800) return keep('one tile of a series by the same owner');
  if (generic && !blurb) {
    if (L != null && L < 2000 && !(publicBody && kind === 'mesh' && L >= 500)) return drop('unidentified', `nothing identifies it: a code or a tool’s default name ("${title}"), no description`);
    return unsure('a code name, kept for its size');
  }
  if (INFRA.test(title) && !nature) return publicBody ? unsure('an infrastructure captured by a public body') : drop('works-survey', `a survey of an infrastructure ("${title.match(INFRA)[0]}")`);
  if (publicBody || nature || big) return keep(nature ? 'names a place' : publicBody ? 'public body' : 'wide');
  return unsure('nothing says what it is');
}

/** Twins: two entries of one kind whose footprints coincide (centre within 3 % of the size, both sides within 3 %): one is kept. */
export function twins(F) {
  const twinOf = new Map();
  const RANK = ['cities', 'heritage-meshes', 'photomeshes-world', 'esri-3d', 'esri-sites', 'pointclouds-world', 'splats-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'restricted-meshes', 'vendor-meshes', 'vendor-scans'];
  const cand = F.filter((f) => f.size.centre && f.size.short != null && !['lidar-usa', 'lidar-usa-regional', 'flai', 'plateau', 'japan-pointclouds', 'openheritage3d', 'world-sampler', 'buildings-3d'].includes(f.set));
  const grid = new Map();
  for (const f of cand) { const k = `${Math.round(f.size.centre[0] * 200)},${Math.round(f.size.centre[1] * 200)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(f); }
  const near = (f) => { const [cx, cy] = [Math.round(f.size.centre[0] * 200), Math.round(f.size.centre[1] * 200)]; const o = []; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) o.push(...(grid.get(`${cx + dx},${cy + dy}`) ?? [])); return o; };
  // of two layers of one survey, the whole cloud is kept rather than one class of it, the coloured one rather than the other
  const CLASS = /\b(ground|bare ?earth|buildings?|(high|medium|low) ?veg\w*|vegetation|vegetasjon|bygning\w*|terreng|bakke|noise|water|unclassified|class ?\d+)\b/i;
  const title = (x) => `${x.it?.title ?? ''} ${x.e.name}`.replace(/([a-z])([A-Z])/g, '$1 $2');
  const part = (x) => (CLASS.test(title(x)) ? 1 : 0), grey = (x) => (/colou?r|rgb/i.test(title(x)) ? 0 : 1);
  const better = (a, b) => (RANK.indexOf(a.set) - RANK.indexOf(b.set)) || (part(a) - part(b)) || (grey(a) - grey(b)) || ((b.it?.modified ?? 0) - (a.it?.modified ?? 0)) || (a.e.format === '3dtiles' ? -1 : 1);
  for (const f of cand) {
    if (twinOf.has(f)) continue;
    for (const g of near(f)) {
      if (g === f || twinOf.has(g) || g.kind !== f.kind) continue;
      const d = Math.hypot((f.size.centre[0] - g.size.centre[0]) * 111320 * Math.cos(f.size.centre[1] * Math.PI / 180), (f.size.centre[1] - g.size.centre[1]) * 111320);
      const tol = 0.03 * Math.max(f.size.long, 30);
      if (d > tol || Math.abs(f.size.long - g.size.long) > tol || Math.abs(f.size.short - g.size.short) > tol) continue;
      const sameOwner = (f.it?.owner && f.it.owner === g.it?.owner) || (f.orgId && f.orgId === g.orgId) || f.host === g.host;
      const sameName = norm(f.it?.title ?? f.e.name).toLowerCase().replace(/\b(wsl\d+|3d ?tiles?|slpk|i3s|\d+)\b/g, '') === norm(g.it?.title ?? g.e.name).toLowerCase().replace(/\b(wsl\d+|3d ?tiles?|slpk|i3s|\d+)\b/g, '');
      if (!sameOwner && !sameName) continue;
      // two epochs of one place are two datasets: a year or a date that differs between the titles
      const dates = (x) => (`${x.it?.title ?? ''} ${x.e.name} ${x.e.date ?? ''}`.match(/(?<!\d)(?:19[3-9]\d|20[0-3]\d)(?:[-_.]?[01]\d(?:[-_.]?[0-3]\d)?)?(?!\d)/g) ?? []).map((d) => d.replace(/\D/g, '')).sort().join(',');
      if (dates(f) !== dates(g) && dates(f) && dates(g)) continue;
      // two classes of one survey (ground, buildings, vegetation) are two parts of it, not twice the same data
      const cls = (x) => (title(x).match(CLASS)?.[0] ?? '').toLowerCase().replace(/\s/g, '');
      if (part(f) && part(g) && cls(f) !== cls(g)) continue;
      const [k, l] = better(f, g) <= 0 ? [f, g] : [g, f];
      twinOf.set(l, { ...k, why: f.e.format !== g.e.format ? 'the same capture as I3S and as 3D Tiles' : part(l) ? 'one class of a survey whose other layer is kept' : 'a repeat or a copy by the same owner' });
      if (l === f) break;
    }
  }
  return twinOf;
}

/** Tiles of one capture: the same owner, the same title once its digits are taken out. */
export const seriesKey = (f) => `${f.it?.owner ?? f.host}|${f.kind}|${norm(f.it?.title ?? f.e.name).replace(/\d+/g, '#').replace(/\b[A-Z]\b/g, '@')}`;

export function review() {
  const F = features();
  const series = new Map();
  for (const f of F) series.set(seriesKey(f), (series.get(seriesKey(f)) || 0) + 1);
  const ctx = { twinOf: twins(F), series };
  // a keyword is weak evidence against a scan of a whole town or valley: from WIDE_M up, a drop by keyword becomes a doubt
  // (kept and listed), but a title that says test and a desk model stay dropped
  const WIDE_M = 3000;
  return F.map((f) => {
    const d = decide(f, ctx);
    const byKeyword = d.decision === 'drop' && ['works-survey', 'test', 'bim-cad', 'object', 'interior', 'private'].includes(d.category)
      && !/desk model|by its title \("(tests?\d*|testing|demo|delete\w*|dummy)"\)/i.test(d.reason);
    if (byKeyword && (f.size.long ?? 0) >= WIDE_M) return { f, decision: 'unsure', why: `${(f.size.long / 1000).toFixed(1)} km wide, kept despite: ${d.reason}` };
    return { f, ...d };
  });
}

if (process.argv[1]?.endsWith('relevance.mjs')) {
  const R = review();
  const by = {};
  for (const r of R) { const k = r.decision === 'drop' ? `drop:${r.category}` : r.decision; (by[k] ??= {})[r.f.set] = (by[k][r.f.set] || 0) + 1; }
  for (const [k, v] of Object.entries(by).sort()) console.log(k.padEnd(20), String(Object.values(v).reduce((a, b) => a + b, 0)).padStart(6), JSON.stringify(v).replace(/"/g, ''));
  if (args.list) {
    let L = R.filter((r) => (r.category ?? r.decision) === args.list && (!args.set || r.f.set === args.set));
    if (args.sample) L = L.sort(() => Math.random() - 0.5).slice(0, +args.sample);
    for (const r of L) console.log(`${r.f.set.replace(/esri-|-world|-meshes/g, '')}|${Math.round(r.f.size.long ?? 0)}|${r.f.it?.owner ?? r.f.e.provider ?? ''}|${(r.f.org ?? '').slice(0, 25)}|${(r.f.it?.title ?? r.f.e.name).slice(0, 60)}|${(r.f.it?.snippet || r.f.it?.description || '').slice(0, 50)}|${(r.reason ?? r.why).slice(0, 70)}`);
  }
}
