/**
 * Potree lab — test point-cloud datasets one at a time, with the point-rendering controls that
 * 3DTilesRendererJS added in #1742 (released in 0.5.4), plus #1792's adaptive size for 3D Tiles (./vendor).
 *
 * Two ways to load the same Potree dataset, switchable, so they can be compared directly:
 *
 *   potree   PotreePlugin reads cloud.js in the browser. Points get ADAPTIVE size: each point is sized
 *            by the deepest active octree node containing it, resolved in the vertex shader from a
 *            texture of the active node hierarchy.
 *   stream   This repo's /stream middleware turns the same cloud.js into 3D Tiles (POINTS GLB).
 *            PointCloudEffectsPlugin still converts the material, so shape + EDL apply — but a GLB
 *            carries no point spacing, so sizing is either fixed, or (toggle) derived per TILE from
 *            its geometric error, or (adaptive) per POINT from the deepest active tile containing it:
 *            the active-node texture keyed from each tile's implicit (level, x, y, z), which
 *            3DTilesRendererJS PR #1792 adds for implicit ADD octrees (vendored in ./vendor until it
 *            is released).
 *
 *   copc     CopcPlugin (./copcPlugin.js): a .copc.laz read in the browser by range requests, with no
 *            server, on upstream's PotreePlugin (same tiles, same adaptive size). Chunks are decoded
 *            in workers (`&workers=0` decodes on the page, to compare). `&place=globe` puts the cloud
 *            on the WGS84 ellipsoid from the CRS the file declares (./copcPlacement.js); the lab has
 *            no globe, so it then turns that place back to its own frame (Y up, metres) and says
 *            where it is in the HUD.
 *
 *   tileset  Any 3D Tiles URL as is — typically an /aggregate mosaic of point clouds (filter it with
 *            &only= so it stays regional) — with the same effects and sizing as `stream`.
 *
 * `stream` also takes a COPC (.copc.laz) url; `&crs=EPSG:<n>` is passed through for files that
 * declare no CRS (flai's open LiDAR).
 *
 * State lives in the query string so any view is shareable:
 *   /potree-lab?url=<cloud.js|.copc.laz|tileset.json>&mode=potree|copc|stream|tileset&shape=round&edl=0.4&scale=1&sizing=adaptive|tile|fixed
 *   &color=elevation|intensity|classification|returnNumber|numberOfReturns|pointSourceId|userData|gpsTime
 *   (potree and copc modes: ./colorModes.js)
 *
 * Dataset list = built-in public samples + the manifests uploaded in the viewer (Aggregate row, kept in
 * this browser's localStorage) + (dev server only) the Iconem share-link manifest at
 * .local/aggregate-sets/iconem-full.json, served loopback-only by vite.config.ts.
 */
import { Scene, WebGLRenderer, PerspectiveCamera, Box3, Sphere, Vector2, Vector3, Raycaster } from 'three';
import { PivotPointMesh } from '3d-tiles-renderer/src/three/renderer/controls/PivotPointMesh.js';
import { installFilteredRaycast, pickPoint, pointerNdc } from '@/lib/picking';
import { TilesRenderer, EnvironmentControls, GlobeControls, OBJECT_FRAME } from '3d-tiles-renderer';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { DebugTilesPlugin, GLTFExtensionsPlugin, ImplicitTilingPlugin, ReorientationPlugin } from '3d-tiles-renderer/plugins';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { PotreePlugin } from '@/lib/potreePlugin';
import { CopcPlugin } from './copcPlugin.js';
import { COLOR_MODES, createColorState, paint, setColorMode } from './colorModes.js';
import { PointCloudEffectsPlugin } from './vendor/PointCloudEffectsPlugin.js';
import { MW } from '@/lib/formats';

const POTREE_REPO = 'https://raw.githubusercontent.com/potree/potree/refs/heads/develop/pointclouds/';
const BUILTIN = {
  'sample · Lion Takanawa': `${POTREE_REPO}lion_takanawa/cloud.js`,
  'sample · Lion (normals)': `${POTREE_REPO}lion_takanawa_normals/cloud.js`,
  'sample · Vol Total': `${POTREE_REPO}vol_total/cloud.js`,
  'COPC · Autzen stadium (10.6 M points)': 'https://s3.amazonaws.com/hobu-lidar/autzen-classified.copc.laz',
  'flai COPC · Belgium Namur (EPSG:3812)': 'https://open-lidar-data.s3.eu-central-1.amazonaws.com/data/BE/SPW/NAMUR_2021-2022/overview/overview.copc.laz#crs=EPSG:3812',
  'aggregate · Open Heritage 3D (Potree 2.0 via /stream)': `${MW}/aggregate/tileset.json?set=openheritage3d`,
};
// Presets that only make sense in one mode switch to it when picked.
const MODE_OF = (u) => (/\/aggregate\/|tileset\.json/.test(u) ? 'tileset' : null);

const q = new URLSearchParams(location.search);
/** The two modes that read the source in the browser through a plugin (adaptive size from the octree). */
const inPlugin = () => params.mode === 'potree' || params.mode === 'copc';
const params = {
  dataset: '',
  url: q.get('url') || BUILTIN['sample · Lion Takanawa'],
  mode: ['stream', 'tileset', 'copc'].includes(q.get('mode')) ? q.get('mode') : 'potree',
  enable: true,
  errorTarget: Number(q.get('error') ?? 1),
  pointScale: Number(q.get('scale') ?? 1),
  pointShape: q.get('shape') || 'round',
  // potree and copc modes: the attribute the points are coloured by (./colorModes.js)
  colorBy: q.get('color') in COLOR_MODES ? q.get('color') : 'rgb',
  // copc mode: on the WGS84 ellipsoid from the file's CRS, and the number of decode workers (0: on the page)
  place: q.get('place') === 'globe',
  workers: q.has('workers') ? Math.max(0, Number(q.get('workers')) || 0) : undefined,
  minPointSize: Number(q.get('min') ?? 2),
  edl: (q.get('edl') ?? '0.4') !== '0',
  edlStrength: Number(q.get('edl') ?? 0.4) || 0.4,
  edlRadius: 1.4,
  controls: ['globe', 'orbit'].includes(q.get('controls')) ? q.get('controls') : 'env',
  // inertia half-life in seconds (3DTRjs controls: dampingFactor IS that time constant); 0 = none
  damping: Number(q.get('damping') ?? 0.05),
  // loading: parallel downloads per origin / parses per frame, and the tile cache in MB
  maxDownloads: Number(q.get('dl') ?? 25),
  maxParse: Number(q.get('parse') ?? 5),
  cacheMB: Number(q.get('cache') ?? 400),
  debugColorMode: q.get('debug') || 'none',
  displayBoxBounds: q.get('boxes') === '1',
  // stream mode sizing: adaptive = per point from the deepest active tile (implicit ADD octrees, #1792),
  // tile = each tile's points from its own geometric error, fixed = one world size (m) for every point
  sizing: ['adaptive', 'tile', 'fixed'].includes(q.get('sizing')) ? q.get('sizing') : (q.get('geSize') === '0' ? 'fixed' : 'tile'),
  geFactor: Number(q.get('geFactor') ?? 1.7),
  fixedSize: Number(q.get('fixed') ?? 0.05),
};

// Surfaced for headless verification (scripts/cdp-screenshot.mjs --print-eval) and for poking at in devtools.
const LAB = (window.LAB = { errors: [], visibleTiles: 0, visiblePoints: 0, rootLoaded: false });
addEventListener('error', (e) => LAB.errors.push(String(e.message)));
addEventListener('unhandledrejection', (e) => LAB.errors.push(String(e.reason?.message ?? e.reason)));

const renderer = new WebGLRenderer({ antialias: true });
LAB.renderer = renderer;                         // headless checks stop the loop to time the loader alone
renderer.setPixelRatio(devicePixelRatio);
renderer.setClearColor(0x111111);
document.body.appendChild(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
camera.position.set(4, 2, 8);

/**
 * Camera controls, switchable: 3DTRjs's EnvironmentControls (the default — a local scene with a
 * fallback ground plane) and GlobeControls (orbit on the WGS84 ellipsoid: only meaningful for
 * ECEF-placed content, which the lab recentres, so it is here to compare feel), or three's own
 * OrbitControls (a fixed target, no pick-to-pivot).
 */
let controls = null;
let radius = 10;                                 // of the loaded dataset's bounding sphere
let tiles = null, effects = null;                // declared before the first makeControls() below reads them
let colorState = createColorState();             // colour-by of the tile set on screen (potree and copc modes)

/** A raycaster with the lab's point tolerance, aimed through a screen point (NDC). */
function rayAt(ndc) {
  const ray = new Raycaster();
  ray.params.Points.threshold = radius / 200;
  ray.setFromCamera(ndc, camera);
  return ray;
}

/**
 * Where the user is looking, for handing one control scheme's focus to the next: the orbit target or
 * the 3DTRjs pivot when one is active, else the point of the dataset under the screen centre, else a
 * point on the view axis at the distance of the dataset (recentred at the origin).
 */
function currentPivot() {
  const p = new Vector3();
  if (controls?.target) return p.copy(controls.target);
  if (controls?.getPivotPoint && controls.getPivotPoint(p)) return p;
  if (tiles) {
    const hit = pickPoint(rayAt(new Vector2(0, 0)), tiles.group, null);
    if (hit) return p.copy(hit.point);
  }
  const dir = camera.getWorldDirection(new Vector3());
  return p.copy(camera.position).addScaledVector(dir, Math.max(camera.position.length(), radius / 10));
}

/** Switch control schemes in place: the camera stays where it is and the new scheme adopts the current focus. */
function makeControls(kind) {
  const pivot = currentPivot();
  controls?.dispose();
  if (kind === 'orbit') {
    controls = new OrbitControls(camera, renderer.domElement);
    // the target on the current view axis: OrbitControls' first update then re-aims at a point the
    // camera already looks at, so the view does not jump
    controls.target.copy(pivot);
  } else {
    controls = kind === 'globe' ? new GlobeControls(scene, camera, renderer.domElement) : new EnvironmentControls(scene, camera, renderer.domElement);
    controls.cameraRadius = 0;
    if (kind !== 'globe') controls.useFallbackPlane = true;
    if (kind === 'globe' && tiles) controls.setEllipsoid(controls.ellipsoid, tiles.group);
    controls.pivotPoint.copy(pivot);
    // the lab is Y-up and the camera's up is already right: do not let the controls re-derive it
    controls.up.copy(camera.up);
    installFilteredRaycast(controls, () => tiles?.group ?? null, () => scene);
  }
  applyControlsRange();
  applyDamping();
}

/**
 * Middle-drag: dolly toward the point under the cursor at drag start (drag down = in). Pointer
 * events, not mouse events: the 3DTRjs controls preventDefault() their pointerdown, which suppresses
 * the compatibility mouse events. The controls themselves ignore the middle button.
 */
{
  let dragging = false, lastY = 0;
  const pivot = new Vector3();
  const pivotMesh = new PivotPointMesh();
  pivotMesh.raycast = () => {};
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 1) return;
    const hit = tiles ? pickPoint(rayAt(pointerNdc(e, renderer.domElement)), tiles.group, null) : null;
    pivot.copy(hit ? hit.point : currentPivot());
    if (controls.pivotPoint) controls.pivotPoint.copy(pivot);
    pivotMesh.position.copy(pivot);
    pivotMesh.scale.setScalar(radius / 400);
    pivotMesh.updateMatrixWorld();
    scene.add(pivotMesh);
    dragging = true; lastY = e.clientY;
    e.preventDefault();
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dy = e.clientY - lastY;
    lastY = e.clientY;
    const toCam = camera.position.clone().sub(pivot);
    const scale = Math.exp(-dy * 0.005);
    if (scale < 1 && toCam.length() * scale < radius / 1000) return;
    const delta = toCam.multiplyScalar(scale - 1);
    camera.position.add(delta);
    if (controls.target) controls.target.add(delta);       // OrbitControls: keep the view direction
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button !== 1 || !dragging) return;
    dragging = false;
    pivotMesh.removeFromParent();
  });
}
/**
 * 3DTRjs controls damp with factor = 2^(−dt / dampingFactor), so dampingFactor is a half-life in
 * seconds (their default 0.15 s glides long after the pointer stops). three's OrbitControls damp
 * per frame with velocity *= (1 − dampingFactor); map the same half-life onto it at 60 fps.
 */
function applyDamping() {
  if (!controls) return;
  const t = params.damping;
  controls.enableDamping = t > 0;
  controls.dampingFactor = controls.isOrbitControls ? Math.min(1, 1 - Math.pow(2, -1 / 60 / Math.max(t, 1e-3))) : t;
}
/** Double-click: pivot on the picked point (lib/picking: no hidden or back-facing surface) and move halfway to it — every control scheme. */
renderer.domElement.addEventListener('dblclick', (e) => {
  if (!tiles) return;
  const hit = pickPoint(rayAt(pointerNdc(e, renderer.domElement)), tiles.group, null);
  if (!hit) return;
  if (controls.pivotPoint) controls.pivotPoint.copy(hit.point);           // 3DTRjs controls
  const from = camera.position.clone(), to = camera.position.clone().lerp(hit.point, 0.5);
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 350);
    const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    camera.position.lerpVectors(from, to, ease);
    if (controls.target) controls.target.copy(hit.point);           // OrbitControls
    camera.lookAt(hit.point);
    if (k < 1) requestAnimationFrame(step);
  };
  step();
});
function applyControlsRange() {
  if (!controls) return;
  controls.minDistance = radius / 50;
  controls.maxDistance = radius * 20;
  if (controls.raycaster) controls.raycaster.params.Points.threshold = radius / 200;
}
makeControls(params.controls);

// ?transform=meshopt on the lab's own URL: stream mode asks /stream for meshopt-compressed tiles (a third of the bytes)
const MESHOPT = new URLSearchParams(location.search).get('transform') === 'meshopt';
function streamUrl(src) {
  if (params.mode === 'tileset') return src;
  // "<url>#crs=EPSG:n" carries a CRS for sources that declare none
  const [bare, frag = ''] = src.split('#');
  const crs = new URLSearchParams(frag).get('crs');
  const format = /\.copc\.laz$/i.test(bare) ? 'copc' : 'potree';
  return `${MW}/stream/tileset.json?format=${format}&url=${encodeURIComponent(bare)}&cache=none${crs ? `&crs=${encodeURIComponent(crs)}` : ''}${MESHOPT ? '&transform=meshopt' : ''}`;
}

/** Point size for a /stream tile. GE of a Potree-derived tile is its point spacing, so reuse it. */
function sizeFor(tile) {
  return params.sizing === 'tile' ? tile.geometricError * params.geFactor * params.pointScale : params.fixedSize * params.pointScale;
}

/**
 * A world size in metres for a tile's points. GLTFLoader marks glTF points as not attenuated (the
 * glTF spec's 1 px), which 3d-tiles-renderer honours since 0.5.4, so the size would be read as pixels:
 * turn attenuation on. The plugin keeps each octree material's original size and attenuation and
 * restores them whenever its settings change, so update that record too.
 */
function setWorldSize(material, size) {
  const original = effects._octreeMaterials?.get(material);
  if (original) { original.size = size; original.sizeAttenuation = true; }
  material.size = size;
  if (!material.sizeAttenuation) { material.sizeAttenuation = true; material.needsUpdate = true; }
}

function applyStreamSizes() {
  if (!tiles || inPlugin()) return;
  effects.adaptivePointSize = params.sizing === 'adaptive';
  effects.pointScale = params.pointScale;
  if (params.sizing === 'adaptive') return;        // the plugin sizes the points itself
  tiles.forEachLoadedModel((model, tile) => {
    model.traverse((o) => { if (o.isPoints && o.material?.isPointCloudMaterial) setWorldSize(o.material, sizeFor(tile)); });
  });
}

function initTiles() {
  if (tiles) { scene.remove(tiles.group); tiles.dispose(); }
  LAB.rootLoaded = false;
  const effectOpts = {
    pointShape: params.pointShape,
    minPointSize: params.minPointSize,
    debugColorMode: params.debugColorMode,
    edlStrength: params.edl ? params.edlStrength : 0,
    edlRadius: params.edlRadius,
  };

  // `copc` reads the file in the browser (CopcPlugin, no server); any other source asked for in that mode is not one
  if (params.mode === 'copc' && !/\.copc\.laz/i.test(params.url)) params.mode = 'potree';
  if (params.mode === 'potree' && /\.copc\.laz|tileset\.json|\/aggregate\//i.test(params.url)) params.mode = 'stream';
  if (inPlugin()) {
    tiles = new TilesRenderer();
    const [bare, frag = ''] = params.url.split('#');
    effects = params.mode === 'copc'
      // "<url>#crs=<proj string or WKT>" stands for the CRS of a file that declares none
      ? new CopcPlugin({ url: bare, pointScale: params.pointScale, ...effectOpts, workers: params.workers, placement: params.place ? 'globe' : 'local', crs: new URLSearchParams(frag).get('crs') })
      : new PotreePlugin({ url: bare, pointScale: params.pointScale, ...effectOpts });
    tiles.registerPlugin(effects);
    tiles.group.rotation.x = -Math.PI / 2;           // Potree is Z-up
    // colour by an attribute: each tile is painted as it arrives
    colorState = createColorState(params.colorBy);
    const state = colorState;
    tiles.addEventListener('load-model', ({ scene: model }) => {
      if (state.mode === 'rgb') return;
      model.traverse((o) => {
        if (!o.isPoints || !o.geometry.attributes.position?.count) return;
        if (paint(o, state)) { state.painted = true; state.missing = false; } else if (!state.painted) state.missing = true;
      });
    });
  } else {
    tiles = new TilesRenderer(streamUrl(params.url));
    tiles.registerPlugin(new ImplicitTilingPlugin());
    tiles.registerPlugin(new GLTFExtensionsPlugin({ meshoptDecoder: MeshoptDecoder }));   // &transform=meshopt tiles
    // /stream may emit a georeferenced (ECEF) root; recentre + orient so both modes frame the same way.
    tiles.registerPlugin(new ReorientationPlugin({ recenter: true }));
    effects = new PointCloudEffectsPlugin({ ...effectOpts, adaptivePointSize: params.sizing === 'adaptive', pointScale: params.pointScale });
    tiles.registerPlugin(effects);
    tiles.addEventListener('load-model', ({ scene: model, tile }) => {
      if (params.sizing === 'adaptive') return;
      model.traverse((o) => { if (o.isPoints && o.material?.isPointCloudMaterial) setWorldSize(o.material, sizeFor(tile)); });
    });
  }
  tiles.registerPlugin(new DebugTilesPlugin({ displayBoxBounds: params.displayBoxBounds }));
  tiles.errorTarget = params.errorTarget;
  applyLoading();
  tiles.setCamera(camera);
  scene.add(tiles.group);
  if (params.controls === 'globe') controls.setEllipsoid(controls.ellipsoid, tiles.group);
  LAB.tiles = tiles;                               // devtools / headless inspection
  LAB.url = params.url;                            // potree mode keeps it in the plugin (tiles.rootURL is null)
  LAB.mode = params.mode;

  // Frame whatever loaded: datasets range from metres to kilometres, so everything scales off the bounds.
  // A bounding SPHERE, not a box: in stream mode ReorientationPlugin rotates the group, and the
  // world-axis box around a rotated box is inflated (up to √3×), which framed georeferenced sites
  // several times too far away. A sphere is rotation-invariant, so both modes frame identically.
  tiles.addEventListener('load-root-tileset', () => {
    const sphere = new Sphere();
    // A COPC placed on the globe is in earth-centred coordinates: bring its place back to the lab's
    // frame (Y up), as ReorientationPlugin does for a georeferenced /stream.
    const placed = effects.placement?.placed ? effects.placement : null;
    if (placed) {
      tiles.ellipsoid.getObjectFrame(placed.lat * Math.PI / 180, placed.lon * Math.PI / 180, 0, 0, 0, 0, tiles.group.matrix, OBJECT_FRAME);
      tiles.group.matrix.invert().decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    }
    LAB.placement = effects.placement ?? null;
    tiles.group.updateMatrixWorld();
    // A COPC octree is a cube as wide as the cloud, far taller than it: frame the points (the header's
    // box, through the root tile's transform), not the cube.
    const header = params.mode === 'copc' ? effects.loader?.copc?.header : null;
    if (header && tiles.root?.engineData?.transform) new Box3(new Vector3(...header.min), new Vector3(...header.max)).getBoundingSphere(sphere).applyMatrix4(tiles.root.engineData.transform);
    else tiles.getBoundingSphere(sphere);
    sphere.applyMatrix4(tiles.group.matrixWorld);
    tiles.group.position.sub(sphere.center);
    radius = sphere.radius || 10;
    tiles.group.updateMatrixWorld();                 // pick up the recentring before measuring again
    const box = new Box3();                          // only for the fallback plane height below
    tiles.getBoundingBox(box);
    box.applyMatrix4(tiles.group.matrixWorld);
    camera.position.set(0.6, 0.4, 1).normalize().multiplyScalar(radius * 2.5);
    camera.lookAt(0, 0, 0);
    camera.near = radius / 1000;
    camera.far = radius * 100;
    camera.updateProjectionMatrix();
    applyControlsRange();
    if (controls.fallbackPlane) controls.fallbackPlane.constant = -box.min.y;
    LAB.rootLoaded = true;
  });
  tiles.addEventListener('load-error', (e) => LAB.errors.push(`load-error: ${e.error?.message ?? e.error} (${e.url ?? ''})`));
  syncUrl();
}

/**
 * How fast tiles arrive. The queues are shared defaults (25 downloads per origin, 5 parses per
 * frame): what feels slow in motion is usually the PARSE budget — each tile's points are decoded on
 * the main thread, so a frame that parses 5 big tiles stalls. The cache keeps parsed tiles around
 * when the camera comes back.
 */
function applyLoading() {
  if (!tiles) return;
  tiles.downloadQueue.maxJobsPerOrigin = params.maxDownloads;
  tiles.parseQueue.maxJobs = params.maxParse;
  tiles.lruCache.maxBytesSize = params.cacheMB * 1024 * 1024;
  tiles.lruCache.minBytesSize = Math.min(tiles.lruCache.minBytesSize, tiles.lruCache.maxBytesSize);
}

function syncUrl() {
  const s = new URLSearchParams({ url: params.url, mode: params.mode, shape: params.pointShape,
    edl: params.edl ? String(params.edlStrength) : '0', scale: String(params.pointScale), error: String(params.errorTarget) });
  if (!inPlugin()) { s.set('sizing', params.sizing); if (params.sizing === 'fixed') s.set('fixed', String(params.fixedSize)); }
  if (inPlugin() && params.colorBy !== 'rgb') s.set('color', params.colorBy);
  if (params.mode === 'copc' && params.place) s.set('place', 'globe');
  if (params.mode === 'copc' && params.workers !== undefined) s.set('workers', String(params.workers));
  if (params.debugColorMode !== 'none') s.set('debug', params.debugColorMode);
  if (params.displayBoxBounds) s.set('boxes', '1');
  if (params.controls !== 'env') s.set('controls', params.controls);
  if (params.damping !== 0.05) s.set('damping', String(params.damping));
  if (params.maxDownloads !== 25) s.set('dl', String(params.maxDownloads));
  if (params.maxParse !== 5) s.set('parse', String(params.maxParse));
  if (params.cacheMB !== 400) s.set('cache', String(params.cacheMB));
  history.replaceState(null, '', `?${s}`);
}

// ── GUI ─────────────────────────────────────────────────────────────────────────────────────────
const gui = new GUI({ title: 'Potree lab' });
const datasets = { ...BUILTIN };

/**
 * lil-gui's `controller.options(list)` does not update in place: it DESTROYS the controller and returns
 * a new one, appended at the end of its parent, without the old onChange. So swap in the returned
 * controller, re-attach the handler and put it back where the old one was.
 */
function replaceOptions(ctl, list, onChange) {
  const el = ctl.domElement;
  const next = el.nextSibling;
  const parentEl = el.parentElement;
  const fresh = ctl.options(list).onChange(onChange);
  if (parentEl) parentEl.insertBefore(fresh.domElement, next);
  return fresh;
}

function onDatasetChange(name) {
  if (!(name in datasets)) return;
  params.url = datasets[name];
  const mode = MODE_OF(params.url);
  if (mode) { params.mode = mode; modeCtl.updateDisplay(); streamFolder.show(true); }
  else if (params.mode === 'tileset') { params.mode = 'stream'; modeCtl.updateDisplay(); }
  showModeCtls();
  urlCtl.updateDisplay();
  initTiles();
}
let datasetCtl = gui.add(params, 'dataset', Object.keys(datasets)).name('dataset').onChange(onDatasetChange);
const urlCtl = gui.add(params, 'url').name('source url').onFinishChange(initTiles);
const modeCtl = gui.add(params, 'mode', { 'PotreePlugin (adaptive size)': 'potree', 'CopcPlugin (COPC in the browser, no server)': 'copc', '/stream 3D Tiles + effects': 'stream', 'any 3D Tiles url + effects': 'tileset' })
  .name('load as').onChange(() => { streamFolder.show(!inPlugin()); scaleCtl.name(inPlugin() ? 'point scale' : 'size multiplier'); showModeCtls(); initTiles(); });
const placeCtl = gui.add(params, 'place').name('place on globe (file CRS)').onChange(initTiles);

gui.add(params, 'controls', { 'EnvironmentControls (3DTRjs)': 'env', 'GlobeControls (3DTRjs)': 'globe', 'OrbitControls (three)': 'orbit' })
  .name('controls').onChange((v) => { makeControls(v); syncUrl(); });
gui.add(params, 'damping', 0, 0.5, 0.01).name('inertia (s)').onChange(() => { applyDamping(); syncUrl(); });

const tilesFolder = gui.addFolder('tiles');
tilesFolder.add(params, 'enable').name('update tiles');
tilesFolder.add(params, 'errorTarget', 0.5, 16, 0.1).name('error target').onChange((v) => { tiles.errorTarget = v; syncUrl(); });
tilesFolder.add(params, 'maxDownloads', 1, 64, 1).name('parallel downloads').onChange(() => { applyLoading(); syncUrl(); });
tilesFolder.add(params, 'maxParse', 1, 32, 1).name('parses / frame').onChange(() => { applyLoading(); syncUrl(); });
tilesFolder.add(params, 'cacheMB', 50, 2000, 50).name('tile cache (MB)').onChange(() => { applyLoading(); syncUrl(); });

const points = gui.addFolder('points');
const scaleCtl = points.add(params, 'pointScale', 0.1, 4, 0.05).name(inPlugin() ? 'point scale' : 'size multiplier').onChange((v) => {
  if (inPlugin()) effects.pointScale = v; else applyStreamSizes();
  syncUrl();
});
const colorCtl = points.add(params, 'colorBy', Object.fromEntries(Object.entries(COLOR_MODES).map(([k, v]) => [v, k]))).name('colour by').onChange((v) => {
  setColorMode(colorState, v, (cb) => tiles.forEachLoadedModel((model) => model.traverse(cb)));
  colorState.painted = v !== 'rgb' && !colorState.missing;
  syncUrl();
});
/** The controls of one mode only: colour by an attribute (potree, copc), placement from the CRS (copc). */
function showModeCtls() {
  colorCtl.show(inPlugin());
  placeCtl.show(params.mode === 'copc');
}
showModeCtls();
points.add(params, 'pointShape', ['square', 'round', 'sphere']).name('shape').onChange((v) => { effects.pointShape = v; syncUrl(); });
points.add(params, 'minPointSize', 0, 8, 0.5).name('min size (px)').onChange((v) => { effects.minPointSize = v; });
points.add(params, 'edl').name('eye-dome lighting').onChange((v) => { effects.edlStrength = v ? params.edlStrength : 0; syncUrl(); });
points.add(params, 'edlStrength', 0.05, 2, 0.01).name('edl strength').onChange((v) => { if (params.edl) effects.edlStrength = v; syncUrl(); });
points.add(params, 'edlRadius', 1, 4, 0.01).name('edl radius').onChange((v) => { effects.edlRadius = v; });

const streamFolder = gui.addFolder('stream mode sizing');
streamFolder.add(params, 'sizing', { 'adaptive, per point (#1792)': 'adaptive', 'per tile, from its GE': 'tile', 'fixed world size': 'fixed' })
  .name('point size').onChange(() => { showSizingCtls(); applyStreamSizes(); syncUrl(); });
const geFactorCtl = streamFolder.add(params, 'geFactor', 0.25, 4, 0.05).name('GE → size factor').onChange(applyStreamSizes);
const fixedSizeCtl = streamFolder.add(params, 'fixedSize', 0.001, 1, 0.001).name('fixed size (m)').onChange(applyStreamSizes);
function showSizingCtls() {
  geFactorCtl.show(params.sizing === 'tile');
  fixedSizeCtl.show(params.sizing === 'fixed');
}
showSizingCtls();
streamFolder.show(!inPlugin());

const debug = gui.addFolder('debug');
debug.add(params, 'debugColorMode', ['none', 'node', 'depth', 'tile']).name('color by').onChange((v) => { effects.debugColorMode = v; syncUrl(); });
debug.add(params, 'displayBoxBounds').name('bounding boxes').onChange((v) => {
  tiles.getPluginByName('DEBUG_TILES_PLUGIN').displayBoxBounds = v; syncUrl();
});

function listDatasets() {
  const match = Object.entries(datasets).find(([, u]) => u === params.url);
  params.dataset = match ? match[0] : '';
  datasetCtl = replaceOptions(datasetCtl, Object.keys(datasets), onDatasetChange);
  datasetCtl.updateDisplay();
  document.getElementById('hud').dataset.listed = String(Object.keys(datasets).length - Object.keys(BUILTIN).length);
}

// Manifests uploaded in the viewer (its Aggregate row): the viewer keeps each file in localStorage under
// `3dtiled:manifest:<set>` (lib/aggregate.ts), and this page shares its origin. Their Potree and COPC
// entries are listed one by one, and each manifest as its mosaic; the file is sent to the server again
// first, since a restarted server no longer holds the set.
const UPLOAD_PREFIX = '3dtiled:manifest:';
function listUploadedManifests() {
  let n = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(UPLOAD_PREFIX)) continue;
      const text = localStorage.getItem(key) ?? '';
      let m; try { m = JSON.parse(text); } catch { continue; }
      const entries = Array.isArray(m) ? m : m?.entries ?? [];
      const label = (!Array.isArray(m) && m?.label) || 'uploaded manifest';
      const clouds = entries.filter((e) => e?.url && (e.format === 'potree' || e.format === 'copc'));
      if (!clouds.length) continue;
      fetch(`${MW}/aggregate/set`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text }).catch(() => {});
      datasets[`${label} · mosaic of ${clouds.length} point clouds`] = `${MW}/aggregate/tileset.json?set=${key.slice(UPLOAD_PREFIX.length)}&nest=geodetic&format=potree,copc`;
      for (const e of clouds) if (e.format === 'potree' || /\.copc\.laz/i.test(e.url)) datasets[`${label} · ${[e.project, e.name].filter(Boolean).join(' / ') || e.url}`] = e.url;
      n += clouds.length;
    }
  } catch { /* storage refused (private window): the built-in list stands */ }
  return n;
}
if (listUploadedManifests()) listDatasets();

// Iconem datasets: dev-only manifest of share links (see file header). Absent in production builds.
fetch('/local-sets/iconem-full.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((m) => {
    if (!m?.entries) return;
    for (const e of m.entries.filter((x) => x.format === 'potree')) datasets[`Iconem · ${e.project} / ${e.name}`] = e.url;
    listDatasets();
  })
  .catch(() => {});

// ── HUD + loop ──────────────────────────────────────────────────────────────────────────────────
const hud = document.getElementById('hud');
function updateHud() {
  let pts = 0, vis = 0;
  tiles.forEachLoadedModel((model, tile) => {
    if (!tiles.visibleTiles.has(tile)) return;
    vis++;
    model.traverse((o) => { if (o.isPoints) pts += o.geometry.attributes.position.count; });
  });
  LAB.visibleTiles = vis;
  LAB.visiblePoints = pts;
  const cs = params.mode === 'copc' && effects?.loader?.stats;
  const perM = (ms) => (cs.points ? (ms / cs.points * 1e6).toFixed(0) : 0);
  const workers = cs ? effects.loader.workerCount : 0;
  const pl = params.mode === 'copc' && params.place ? effects?.placement : null;
  const range = colorState.ranges[colorState.mode];
  const fmt = (v) => (Number.isInteger(v) || Math.abs(v) >= 100 ? v.toFixed(0) : v.toPrecision(3));
  hud.textContent = `${cs ? `CopcPlugin · no server · ${cs.requests} requests, ${(cs.bytes / 1048576).toFixed(1)} MB, ${cs.pages} hierarchy pages, decode ${perM(cs.decodeMs)} ms per M points ${workers ? `in ${workers} worker${workers > 1 ? 's' : ''}` : `on the page${effects.loader.workerNote ? ` (${effects.loader.workerNote})` : ''}`}, page held ${perM(cs.mainMs)} ms per M points` : inPlugin() ? 'PotreePlugin · adaptive size' : `${params.mode === 'tileset' ? '3D Tiles url' : '/stream 3D Tiles'} · ${{ adaptive: 'adaptive size', tile: 'size from tile GE', fixed: 'fixed size' }[params.sizing]}`}`
    + ` · ${vis} tiles · ${pts.toLocaleString('en-US')} points · ${tiles.downloadQueue.currJobs ?? 0}↓ ${tiles.parseQueue.currJobs ?? 0}⚙ · cache ${(tiles.lruCache.cachedBytes / 1048576).toFixed(0)} MB`
    + (pl ? (pl.placed ? ` · placed at ${Math.abs(pl.lat).toFixed(5)}°${pl.lat < 0 ? 'S' : 'N'} ${Math.abs(pl.lon).toFixed(5)}°${pl.lon < 0 ? 'W' : 'E'}, ${pl.height.toFixed(0)} m (${pl.crsName}: 1 unit = ${pl.unit.toFixed(4)} m, grid north ${pl.convergence.toFixed(2)}° from true north; ${pl.note})` : ` · not placed, drawn in its own coordinates: ${pl.note}`) : '')
    + (inPlugin() && colorState.mode !== 'rgb' ? (colorState.missing ? ` · no ${COLOR_MODES[colorState.mode]} in this source: file colours` : ` · colour: ${COLOR_MODES[colorState.mode]}${range ? ` ${fmt(range[0])} to ${fmt(range[1])}` : ''}`) : '')
    + (hud.dataset.listed ? ` · ${hud.dataset.listed} datasets from manifests` : '')
    + (LAB.errors.length ? ` · ${LAB.errors.length} error(s)` : '');
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();

let frame = 0;
renderer.setAnimationLoop(() => {
  controls.update();
  if (params.enable) {
    tiles.setCamera(camera);
    tiles.setResolutionFromRenderer(camera, renderer);
    tiles.update();
  }
  renderer.render(scene, camera);
  if (++frame % 15 === 0) updateHud();
});

initTiles();
