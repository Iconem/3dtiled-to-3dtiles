// The vertical unit a CRS advertises, and what the placement does with it: used when stated, never guessed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { verticalUnitOf, i3sVerticalUnit, verticalCodeUnit, wktHeightsAreGravity } from './vertical.js';
import { georefFromCrs, crsToEcef, curvedLocalizer, unwrapCompoundWkt, ecefToLlh } from './geo.js';
import { geoidHeight } from './geoid.js';
import { buildEcefTransform } from '../copc-to-3dtiles/src/georef.js';

const FT_US = 0.3048006096012192;
// Oregon Lambert in international feet, as Autzen's COPC writes it
const OREGON = 'PROJCS["NAD83(HARN) / Oregon GIC Lambert (ft)",GEOGCS["NAD83(HARN)",DATUM["NAD83_High_Accuracy_Reference_Network",SPHEROID["GRS 1980",6378137,298.257222101],TOWGS84[0,0,0,0,0,0,0]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",41.75],PARAMETER["central_meridian",-120.5],PARAMETER["standard_parallel_1",43],PARAMETER["standard_parallel_2",45.5],PARAMETER["false_easting",1312335.958],PARAMETER["false_northing",0],UNIT["foot",0.3048]]';
const vert1 = (unit, datum = 'North American Vertical Datum 1988', type = 2005) => `VERT_CS["height",VERT_DATUM["${datum}",${type}],${unit}AXIS["Gravity-related height",UP]]`;
const compound = (v, h = OREGON) => `COMPD_CS["h + v",${h},${v}]`;
const FEET = compound(vert1('UNIT["US survey foot",0.3048006096012192],'));
const METRES = compound(vert1('UNIT["metre",1],'));
const AT = [637290, 851209, 427];

test('the vertical unit is read from WKT1, WKT2, Esri WKT, PROJJSON, proj strings and EPSG codes', () => {
  assert.equal(verticalUnitOf(FEET), FT_US);
  assert.equal(verticalUnitOf(METRES), 1);
  assert.equal(verticalUnitOf(`${OREGON},VERTCS["NAVD88_height_(ftUS)",VDATUM["North_American_Vertical_Datum_1988"],PARAMETER["Vertical_Shift",0.0],PARAMETER["Direction",1.0],UNIT["Foot_US",0.3048006096012192]]`), FT_US);
  assert.equal(verticalUnitOf('COMPOUNDCRS["x",PROJCRS["y",CS[Cartesian,2],LENGTHUNIT["metre",1]],VERTCRS["NAVD88 height (ft)",VDATUM["North American Vertical Datum 1988"],CS[vertical,1],AXIS["gravity-related height (H)",up,LENGTHUNIT["foot",0.3048]]]]'), 0.3048);
  assert.equal(verticalUnitOf('PROJCRS["3D",CS[Cartesian,3],AXIS["(E)",east,ORDER[1],LENGTHUNIT["metre",1]],AXIS["(N)",north,ORDER[2],LENGTHUNIT["metre",1]],AXIS["ellipsoidal height (h)",up,ORDER[3],LENGTHUNIT["foot",0.3048]]]'), 0.3048);
  const json = (unit) => ({ type: 'CompoundCRS', components: [{ type: 'ProjectedCRS' }, { type: 'VerticalCRS', name: 'NAVD88 height', coordinate_system: { axis: [{ direction: 'up', unit }] } }] });
  assert.equal(verticalUnitOf(json({ type: 'LinearUnit', name: 'US survey foot', conversion_factor: FT_US })), FT_US);
  assert.equal(verticalUnitOf(json('metre')), 1);
  assert.equal(verticalUnitOf('+proj=lcc +units=us-ft +vunits=us-ft'), 1200 / 3937);
  assert.equal(verticalUnitOf('+proj=lcc +vto_meter=0.3048'), 0.3048);
  assert.equal(verticalCodeUnit('6360'), 1200 / 3937);
  assert.equal(verticalCodeUnit(5703), null);
});

test('no vertical unit stated: none is guessed, also for a horizontal CRS in feet', () => {
  for (const crs of [OREGON, '+proj=lcc +units=us-ft', 'EPSG:2992', compound(vert1('')), null, undefined]) assert.equal(verticalUnitOf(crs), null);
  assert.equal(verticalUnitOf(compound(vert1('UNIT["none",0],'))), null);
  const t = georefFromCrs(AT, OREGON);
  assert.ok(Math.abs(Math.hypot(t[8], t[9], t[10]) - 1) < 1e-12, 'z read as metres');
  assert.ok(Math.abs(ecefToLlh(t[12], t[13], t[14])[2] - 427) < 1e-3);
});

test('heights above sea level: every vertical datum but an ellipsoidal one', () => {
  assert.equal(wktHeightsAreGravity(FEET), true);
  assert.equal(wktHeightsAreGravity(OREGON), false);
  assert.equal(wktHeightsAreGravity(compound(vert1('UNIT["metre",1],', 'D', 2002))), false);
  assert.equal(wktHeightsAreGravity(compound(vert1('UNIT["metre",1],', 'Ellipsoid'))), false);
  assert.equal(wktHeightsAreGravity(`${OREGON},VERTCS["WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],UNIT["Meter",1.0]]`), false);
});

test('a metre vertical unit changes nothing, bit for bit', () => {
  assert.deepEqual(georefFromCrs(AT, METRES), georefFromCrs(AT, OREGON));
  assert.deepEqual(crsToEcef(METRES)(...AT), crsToEcef(OREGON)(...AT));
});

test('feet: the root transform scales z, and a point lands at its height in metres, frame and curved', () => {
  const undulation = geoidHeight;
  const t = georefFromCrs(AT, FEET, 'test', { undulation });
  assert.ok(Math.abs(Math.hypot(t[8], t[9], t[10]) - FT_US) < 1e-12);
  const at = (p) => ecefToLlh(...[0, 1, 2].map((k) => t[k] * p[0] + t[4 + k] * p[1] + t[8 + k] * p[2] + t[12 + k]));
  const [lon, lat, h] = at([0, 0, 1000]);                      // 1000 ft above the origin
  assert.ok(Math.abs(h - ((427 + 1000) * FT_US + geoidHeight(lon, lat))) < 1e-3, `height ${h}`);
  const local = curvedLocalizer(AT, FEET, t, 'test', { undulation });
  assert.equal(local.zUnit, FT_US);
  const p = [];
  local(AT[0] + 100, AT[1] - 50, AT[2] + 1000, p);             // the local frame stays in the source's units
  [100, -50, 1000].forEach((v, k) => assert.ok(Math.abs(p[k] - v) < 0.02, `axis ${k}: ${p[k]}`));
  const e = crsToEcef(FEET, { undulation })(...AT);
  [0, 1, 2].forEach((k) => assert.ok(Math.abs(e[k] - t[12 + k]) < 1e-3));
});

test("Esri's PROJCS[…],VERTCS[…] is read through its horizontal part", () => {
  assert.equal(unwrapCompoundWkt(`${OREGON},VERTCS["v",VDATUM["d"],UNIT["Foot_US",0.3048006096012192]]`), OREGON);
});

test('the offline COPC converter places a file as the live stream does: unit and geoid', async (t) => {
  t.mock.method(console, 'log', () => {});
  const { transform } = await buildEcefTransform({ info: { wkt: FEET } }, 'unused', AT);
  assert.deepEqual(transform, georefFromCrs(AT, FEET, 'test', { undulation: geoidHeight }));
});

test('EPSG codes: a compound one, and a horizontal and a vertical one together', () => {
  const US = 1200 / 3937;
  assert.equal(verticalUnitOf('EPSG:2263+6360'), US); assert.equal(verticalUnitOf('EPSG:2263+EPSG:8228'), 0.3048);
  assert.equal(verticalUnitOf('EPSG:32650+5773'), null, 'EGM96 height is in metres');
  assert.equal(verticalUnitOf('EPSG:8767'), US); assert.equal(verticalUnitOf('EPSG:8700'), 0.3048); assert.equal(verticalUnitOf('EPSG:7415'), null);
  // the pair is placed by its horizontal part, its heights in the unit of the other
  const at = [6300000, 1850000, 1000], T = georefFromCrs(at, 'EPSG:2230+6360', 'test'), [lon, lat, h] = ecefToLlh(T[12], T[13], T[14]);
  assert.ok(Math.abs(h - 304.8006) < 1e-3, `${h}`); assert.ok(lon < -116.9 && lon > -117.5 && lat > 32.6 && lat < 33.2, `${lon}, ${lat}`);
  assert.ok(Math.abs(Math.hypot(T[0], T[1], T[2]) - US) < 1e-4, 'x is in US feet as well');
});

test('I3S: metres for a layer in degrees, as the specification says; else the unit the layer states', () => {
  const US = 1200 / 3937, sr = (o) => ({ spatialReference: o });
  assert.equal(i3sVerticalUnit(sr({ wkid: 4326, vcsWkid: 8228 }), true), 0.3048, 'in degrees, a vertical CRS in feet is used');
  assert.equal(i3sVerticalUnit({ ...sr({ wkid: 4326, vcsWkid: 3855 }), heightModelInfo: { heightUnit: 'foot' } }, true), 1, 'a label beside a CRS in metres is not');
  assert.equal(i3sVerticalUnit({ ...sr({ wkid: 4326 }), heightModelInfo: { heightUnit: 'us-foot' } }, true), 1);
  assert.equal(i3sVerticalUnit(sr({ wkid: 2230, vcsWkid: 6360 }), false), US);
  assert.equal(i3sVerticalUnit(sr({ wkid: 2230, vcsWkid: 105703 }), false), US, "Esri's own code");
  assert.equal(i3sVerticalUnit({ ...sr({ wkid: 2230 }), heightModelInfo: { heightUnit: 'feet' } }, false), 0.3048);
  assert.equal(i3sVerticalUnit(sr({ wkid: 2230, wkt: 'PROJCS["p",UNIT["Foot_US",0.3048006096]],VERTCS["v",VDATUM["d"],UNIT["Foot",0.3048]]' }), false), 0.3048);
  assert.equal(i3sVerticalUnit(sr({ wkid: 2230 }), false), 1, 'a horizontal unit says nothing about heights');
  assert.equal(i3sVerticalUnit(sr({ wkid: 25832, vcsWkid: 5773 }), false), 1);
});
