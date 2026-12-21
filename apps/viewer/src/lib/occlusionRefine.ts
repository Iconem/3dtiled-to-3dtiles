/**
 * Occlusion-aware refinement for 3d-tiles-renderer: what walls hide is kept at the level it has, and not refined.
 *
 * Design and sources: apps/docs/content/docs/guide/planning/occlusion-design.mdx (Cesium for Unreal's rules, the colour
 * pass of ebeaufay/threedtiles, MIT, and gkjohnson's plan in NASA-AMMOS/3DTilesRendererJS#790).
 *
 * 1. The ID pass (OcclusionIdPass). Every `stride` frames while something changes, the tiles the renderer shows are
 *    drawn once more into a small target, each with its number as its colour, by ONE material: no tile material and
 *    no geometry is touched. The target is read back without stalling (a pixel buffer and a fence), one read at a time.
 *    The pass runs before the main render, so it first has three make the buffers of what it draws (see `list`).
 *    With points it takes two steps, so that the points of one surface do not hide each other (see `drawQueue`).
 *    The renderer's clipping planes, and a tile material's own, cut in the pass as they do in the picture.
 *    Boxes (see `drawBoxes`): a tile's bounding box is drawn against the depth of the pass inside a GPU occlusion
 *    query, which tells whether any of it shows. A tile of points is occluded only when its box is hidden too. With
 *    the option `boxes`, the box of every tile in view that no read has judged yet is tested as well: the box verdict.
 * 2. The verdicts (OcclusionJudge). A tile's pixels are those of everything drawn below it, itself included: with
 *    REPLACE a refined tile is not drawn, with ADD it is drawn among its children, and either way the question is
 *    whether the region shows. One read with a pixel makes a tile VISIBLE; `occludedAfter` reads in a row without any
 *    make it OCCLUDED; a tile no read has seen is UNKNOWN.
 * 3. The cap (OcclusionRefinePlugin). `tiles.calculateTileViewError` is wrapped, and the error of an occluded tile
 *    that would refine is lowered to the error target: the traversal stops there, the tile is drawn, its children are
 *    neither loaded nor kept. In mode 'measure' (the default) nothing is lowered: the plugin counts what would be.
 * 4. The box verdict (option `boxes`, with the cap): a tile's box is known before its model is. A tile no read has
 *    judged, whose box is hidden, is held back: left out of the traversal when its parent refines by ADD (the parent's
 *    points stay; the tile is not loaded), kept at its own level when its parent refines by REPLACE (it has to fill its
 *    place: it loads, and nothing below it does). A REPLACE tile whose children's boxes are all hidden does not
 *    refine. One answer that the box shows opens it again; `occludedAfter` hidden answers in a row close it.
 *    Only meshes hide a box here: these boxes are tested before the points of the pass are drawn. A wall of points is
 *    discs with gaps, and in the pass a disc reaches over its own wall (measured: finer points of a wall in plain
 *    sight went missing). `boxPoints` lets points hide boxes too, for trials.
 *
 * Never capped: a tile with nothing of its own to draw (an empty group tile, an external tileset), a tile whose model
 * has nothing this pass can draw (Gaussian splats, a nested renderer's leaf), a tile that failed to load.
 * Splats neither occlude nor are occluded here: their plugin draws every tile's splats in one sorted mesh.
 *
 * This file imports three only, so that the verdicts and the wrapper are tested in Node (scripts/occlusion-refine.test.mjs).
 */
import * as THREE from 'three';

export type OcclusionMode = 'measure' | 'cap';
export const UNKNOWN = 0, VISIBLE = 1, OCCLUDED = 2;
/** What the wrapper decided for a tile that wants to refine. */
export const KEEP = 0, HIDDEN = 1, WAITING = 2, LOCKED = 3;

export interface OcclusionOptions {
  renderer: THREE.WebGLRenderer;
  /** 'measure' counts what a cap would save and changes nothing; 'cap' stops occluded tiles from refining. */
  mode?: OcclusionMode;
  /** Size of the ID target against the drawing buffer, for meshes. */
  scale?: number;
  /** The same when points are drawn: a point is one pixel of the target at least, so a coarse target fills their gaps. */
  pointsScale?: number;
  /** A pass every this many frames, while the view or the tiles change. */
  stride?: number;
  /** Reads in a row without a pixel before a tile is occluded. */
  occludedAfter?: number;
  /** Pixels of the target, over the tile and all drawn below it, for it to be visible. */
  minPixels?: number;
  /** Cesium's option: a tile no read has seen yet does not refine before one has (level by level, fewer loads, slower). */
  delayRefinement?: boolean;
  /** A tile that closed twice from one place stays closed until the camera moved this share of its radius… */
  reopenMove?: number;
  /** …or turned by this many degrees. */
  reopenTurnDeg?: number;
  /** Does this object hide what is behind it? Default: opaque, not alpha-tested, depth-writing. */
  occluders?: (object: any, material: any) => boolean;
  /**
   * The box verdict: also test the box of every tile in view that no read has judged yet (an occlusion query each).
   * With 'cap', a tile whose box is hidden is held back before it loads (see the top of the file). With 'measure',
   * nothing is held: the models that arrive with their box hidden are counted.
   */
  boxes?: boolean;
  /** With `boxes`: a tile with a hidden box is left out also when its parent refines by REPLACE. Nothing is drawn in its place. */
  boxMask?: boolean;
  /** With `boxes`, for trials: points hide the box of a tile that is not loaded too. Not safe: see the top of the file. */
  boxPoints?: boolean;
  /** For trials. False: a tile of points is occluded on its pixels alone, whatever its box (what the first version did). */
  pointBox?: boolean;
  /** For trials. False: the pass draws the points of a tile that still refines at their full size. */
  shrinkPoints?: boolean;
  /**
   * For trials. Points sized per point from the octree (Potree's adaptive size: a native Potree leaf, or the viewer's
   * 'Adaptive (Potree)' mode) are drawn in the pass at their least size by default, one pixel of the target. True: at
   * the size the viewer gives each of them, found by the same walk of the active-nodes texture, and never larger than
   * the size their own tile ends at once it has refined (see `pointShrink`).
   */
  realPointSize?: boolean;
  /** After every read. */
  onStats?: (stats: OcclusionStats) => void;
  /** Left out, the plugins of one WebGLRenderer share one pass (a renderer nested in another's tile). */
  pass?: OcclusionIdPass;
}

export interface OcclusionStats {
  mode: OcclusionMode;
  /** False with several cameras, or none. */
  active: boolean;
  /** The last traversal. */
  frame: {
    index: number;
    /** Tiles in view that want to refine. */
    wantRefine: number;
    /** Of these, occluded: a cap stops them (in 'cap', it did). */
    hidden: number;
    /** The topmost of them: hidden subtrees. */
    hiddenTops: number;
    /** Held back until a first read ('delayRefinement'). */
    waiting: number;
    /** Kept closed by the re-open rule. */
    locked: number;
    /** Errors really lowered ('cap' only). */
    capped: number;
    /** With `boxes`: tiles in view held back by their box (in 'measure': that would be), and those of them left out. */
    boxHeld: number;
    boxLeftOut: number;
  };
  /** The last read. */
  read: {
    pass: number; width: number; height: number;
    /** Tiles and objects drawn in the pass. */
    drawn: number; objects: number;
    /** Drawn tiles of which nothing shows, themselves and all drawn below them, and their bytes against all drawn. */
    zeroPixel: number; zeroPixelBytes: number; drawnBytes: number;
    /** Tiles with a verdict (drawn ones and their ancestors), and how they stand. */
    judged: number; visible: number; occluded: number; pending: number;
    /** Loaded tiles below the hidden subtrees' tops, and their bytes: what a cap lets the cache drop. */
    hiddenLoaded: number; hiddenLoadedBytes: number;
    passMs: number; readMs: number; readFrames: number; decodeMs: number;
  };
  total: {
    frames: number; passes: number; reads: number;
    /** Models loaded, and those loaded below a tile that was hidden at the time: loads a cap avoids. */
    loads: number; loadBytes: number; avoidableLoads: number; avoidableBytes: number;
    /** The same counted when the download starts. */
    downloads: number; avoidableDownloads: number;
    /** Sums over the frames, for averages. */
    hiddenFrames: number; cappedFrames: number; waitingFrames: number;
    /** VISIBLE to OCCLUDED and back, summed over the tiles; closings and re-openings of refined tiles ('cap'). */
    flips: number; collapses: number; reopens: number;
    passMs: number; readMs: number; decodeMs: number;
    /** Boxes tested, and those with nothing showing. */
    boxQueries: number; boxHidden: number;
    /** Tiles of points with no pixel that stayed visible because their box shows. */
    boxKept: number;
    /** With `boxes`: models that arrived with their box hidden, their bytes, those of them not below a hidden tile, and models that arrived before their box was tested. */
    boxHiddenLoads: number; boxHiddenBytes: number; boxOnlyLoads: number; boxUnreadLoads: number;
    /** With `boxes`: tiles held back, summed over the frames; boxes that closed, and that opened again. */
    boxHeldFrames: number; boxCloses: number; boxReopens: number;
  };
}

class TileState {
  state = UNKNOWN;
  emptyReads = 0;
  /** The last pass that drew something below this tile, and the pixels it had there. */
  pass = -1;
  pixels = 0;
  /** The last pass that drew the tile itself, and its own pixels. */
  ownPass = -1;
  own = 0;
  acc = 0;
  accPass = -1;
  /** The frame the wrapper last found it hidden. */
  hiddenFrame = -1;
  cappedFrame = -1;
  /** Its error before the cap lowered it. */
  error = 0;
  /** Closings from about one place, and that place: camera position and direction. */
  collapses = 0;
  pose: number[] | null = null;
  waitFrom = -1;
}

/** What is known of a tile's box. */
class BoxState {
  /** The pass of the last answer (-1: none yet), and the answer. */
  pass = -1;
  shows = true;
  /** Hidden answers in a row, and the verdict they make: one showing answer is VISIBLE, `occludedAfter` hidden ones OCCLUDED. */
  run = 0;
  state = UNKNOWN;
  /** The traversal that last asked for it, and the first of this run of traversals. */
  want = -1;
  since = -1;
}

/** The verdicts, from the pixel counts of each pass. No rendering in here. */
export class OcclusionJudge {
  states = new Map<any, TileState>();
  /** The last pass judged. */
  pass = -1;
  occludedAfter: number;
  minPixels: number;
  flips = 0;
  private touched: any[] = [];

  constructor(occludedAfter = 3, minPixels = 1) {
    this.occludedAfter = occludedAfter;
    this.minPixels = minPixels;
  }

  get(tile: any): TileState {
    let s = this.states.get(tile);
    if (!s) this.states.set(tile, (s = new TileState()));
    return s;
  }

  stateOf(tile: any): number {
    return this.states.get(tile)?.state ?? UNKNOWN;
  }

  forget(tile: any) {
    this.states.delete(tile);
  }

  /**
   * `drawn[i]` had `pixels[i]` pixels in pass `pass`. A tile no pass draws under any more goes back to UNKNOWN.
   * `confirm` has a say before a tile becomes, or stays, occluded: true (it is), false (something of it shows after
   * all: visible), undefined (not known yet: the verdict waits).
   */
  judge(pass: number, drawn: any[], pixels: ArrayLike<number>, confirm?: (tile: any) => boolean | undefined) {
    const { touched, occludedAfter, minPixels } = this;
    touched.length = 0;
    for (let i = 0; i < drawn.length; i++) {
      const n = pixels[i];
      const own = this.get(drawn[i]);
      own.ownPass = pass;
      own.own = n;
      for (let t = drawn[i]; t; t = t.parent) {
        const s = t === drawn[i] ? own : this.get(t);
        if (s.accPass !== pass) { s.accPass = pass; s.acc = 0; touched.push(t); }
        s.acc += n;
      }
    }
    let visible = 0, occluded = 0, pending = 0;
    for (const t of touched) {
      const s = this.states.get(t)!;
      s.pass = pass;
      s.pixels = s.acc;
      s.waitFrom = -1;
      if (s.acc >= minPixels) {
        if (s.state === OCCLUDED) this.flips++;
        s.state = VISIBLE;
        s.emptyReads = 0;
        visible++;
      } else {
        s.emptyReads++;
        const sure = s.emptyReads >= occludedAfter ? (confirm ? confirm(t) : true) : undefined;
        if (sure === true) {
          if (s.state === VISIBLE) this.flips++;
          s.state = OCCLUDED;
          occluded++;
        } else if (sure === false) {
          // its empty reads stay counted: the verdict stands on the next read too, with no further wait
          if (s.state === OCCLUDED) this.flips++;
          s.state = VISIBLE;
          visible++;
        } else pending++;      // keeps the verdict it had: one empty read is not enough to change it
      }
    }
    // out of the view, or nothing drawn below it any more: no verdict outlives the pass it came from
    this.states.forEach((s, t) => {
      if (s.pass === pass) return;
      if (s.pose || s.waitFrom >= 0) { s.state = UNKNOWN; s.emptyReads = 0; }   // the re-open rule and the wait keep their notes
      else this.states.delete(t);
    });
    this.pass = pass;
    return { judged: touched.length, visible, occluded, pending };
  }
}

const usedLast = (t: any, frame: number) => !!t.traversal && t.traversal.used && t.traversal.lastFrameVisited >= frame - 1;
/** Were any of its children used by the last traversal? Read before this frame's traversal reaches them. */
/** A leaf of the tileset JSON may come without a `children` array at all. */
const NONE: any[] = [];
const kids = (t: any): any[] => t.children || NONE;
const refinedLast = (t: any, frame: number) => { for (const c of kids(t)) if (usedLast(c, frame)) return true; return false; };

const DEFAULT_OCCLUDER = (_object: any, m: any) => !m || (!m.transparent && !(m.alphaTest > 0) && m.depthWrite !== false && m.opacity !== 0);
const isSplat = (o: any) => o.name === 'GaussianSplatTileMesh' || o.isSplatMesh === true;

const ID_VERTEX = /* glsl */`
  #include <common>
  #include <batching_pars_vertex>
  #include <skinning_pars_vertex>
  #include <logdepthbuf_pars_vertex>
  #include <clipping_planes_pars_vertex>
  // x: size in target pixels (times 1 / depth when y is 1), z and w: the least and the most, in target pixels (w 0: none)
  uniform vec4 uPoint;
  // x: how far back a point stands in the depth pre-pass, in its own sizes (0: where it is); y: the world size of one
  // target pixel at distance 1
  uniform vec2 uBack;
  #ifdef LOD_SIZING
    // 3d-tiles-renderer's PointCloudMaterial sizes a point by the deepest active node of the octree around it: the
    // same walk of its hierarchy texture (adapted there from "getLOD" in potree's pointcloud.vs)
    uniform highp usampler2D uActiveNodes;
    uniform mat4 uNodeTransform;
    // x: the depth of this tile in the octree; y: how much smaller its points are once it has refined
    uniform vec2 uLevel;
    uint onesBelow( uint mask, int index ) {
      uint below = mask & ( ( 1u << uint( index ) ) - 1u ), count = 0u;
      for ( int i = 0; i < 8; i ++ ) count += ( below >> uint( i ) ) & 1u;
      return count;
    }
    float activeDepth( vec3 p ) {
      int width = textureSize( uActiveNodes, 0 ).x, node = 0, depth = 0;
      vec3 offset = vec3( 0.0 );
      for ( ; depth < 20; depth ++ ) {
        uvec4 value = texelFetch( uActiveNodes, ivec2( node % width, node / width ), 0 );
        float size = 1.0 / pow( 2.0, float( depth ) );
        vec3 index = floor( ( p - offset ) / size + 0.5 );
        int octant = int( 4.0 * index.x + 2.0 * index.y + index.z );
        if ( ( value.r & ( 1u << uint( octant ) ) ) == 0u ) break;
        node += int( value.g * 256u + value.b + onesBelow( value.r, octant ) );
        offset += size * 0.5 * index;
      }
      return float( depth );
    }
  #endif
  void main() {
    #include <batching_vertex>
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    float s = uPoint.x;
    #ifdef LOD_SIZING
      s = min( s / pow( 2.0, activeDepth( ( uNodeTransform * vec4( position, 1.0 ) ).xyz ) ), s / pow( 2.0, uLevel.x ) * uLevel.y );
    #endif
    if ( uPoint.y > 0.5 ) s /= max( - mvPosition.z, 1e-6 );
    s = max( s, uPoint.z );
    if ( uPoint.w > 0.0 ) s = min( s, uPoint.w );
    gl_PointSize = s;
    if ( uBack.x > 0.0 ) {
      vec4 back = mvPosition;
      if ( isPerspectiveMatrix( projectionMatrix ) ) back.xyz *= 1.0 + s * uBack.x * uBack.y;   // along its ray: the same pixel
      else back.z -= s * uBack.x * uBack.y;
      gl_Position = projectionMatrix * back;
    }
    #include <logdepthbuf_vertex>
    #include <clipping_planes_vertex>
  }`;
const ID_FRAGMENT = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  #include <clipping_planes_pars_fragment>
  uniform vec3 uId;
  // 1: the real draw cuts the corners of a point (a disc): the gaps between discs let through what is behind
  uniform float uRound;
  void main() {
    #include <clipping_planes_fragment>
    if ( uRound > 0.5 ) {
      vec2 o = gl_PointCoord * 2.0 - 1.0;
      if ( dot( o, o ) > 1.0 ) discard;
    }
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4( uId, 1.0 );
  }`;

const passes = new WeakMap<object, OcclusionIdPass>();
/** Listed by a render(), never drawn. */
const UPLOAD_ONLY = new THREE.MeshBasicMaterial({ visible: false });
const NO_INSTANCES = new THREE.InstancedBufferAttribute(new Float32Array(0), 16);
const _size = new THREE.Vector2();
const _sphere = new THREE.Sphere();

/** One ID target, one material and one read at a time for every plugin of a WebGLRenderer. */
export class OcclusionIdPass {
  renderer: THREE.WebGLRenderer;
  members: OcclusionRefinePlugin[] = [];
  target: THREE.WebGLRenderTarget;
  material: THREE.ShaderMaterial;
  /** The same with the octree walk, for points sized per point (`realPointSize`). It shares the uniforms of `material`. */
  lod: THREE.ShaderMaterial;
  /** Passes drawn, reads still on their way. */
  index = 0;
  reading = false;
  dirty = true;
  frame = 0;
  private lastPassFrame = -Infinity;
  /** The member whose updates drive the pass, and the updates of others since its last. */
  private lead: OcclusionRefinePlugin | null = null;
  private idle = 0;
  private scene = new THREE.Scene();
  private driver: THREE.Mesh;
  private camera: THREE.Camera | null = null;
  private view = new Float64Array(32);
  private queue: { object: any; id: number; level: number; shrink: number }[] = [];
  /** Points are drawn: the pass is in two steps (see `drawQueue`). */
  private surface = false;
  private proxies: THREE.Mesh[] = [];
  private instanced: THREE.InstancedMesh[] = [];
  private buffer = new Uint8Array(4);
  private counts = new Uint32Array(1);
  /** A cube of side 2, placed on each box to test. */
  private box: THREE.Mesh;
  private boxes: { plugin: OcclusionRefinePlugin; tile: any; matrix: THREE.Matrix4; early: boolean }[] = [];
  private matrices: THREE.Matrix4[] = [];
  /** Occlusion queries on their way, and query objects to use again. */
  private asked: { query: WebGLQuery; plugin: OcclusionRefinePlugin; tile: any; pass: number }[] = [];
  private spare: WebGLQuery[] = [];
  private clear = new THREE.Color();
  private disposed = false;

  static for(renderer: THREE.WebGLRenderer): OcclusionIdPass {
    let p = passes.get(renderer);
    if (!p) passes.set(renderer, (p = new OcclusionIdPass(renderer)));
    return p;
  }

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      format: THREE.RGBAFormat, type: THREE.UnsignedByteType, colorSpace: THREE.NoColorSpace,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true, stencilBuffer: false, samples: 0,
    });
    this.material = new THREE.ShaderMaterial({
      name: 'OcclusionId', vertexShader: ID_VERTEX, fragmentShader: ID_FRAGMENT,
      uniforms: { uId: { value: new THREE.Vector3() }, uPoint: { value: new THREE.Vector4(1, 0, 1, 0) }, uBack: { value: new THREE.Vector2() }, uRound: { value: 0 } },
      blending: THREE.NoBlending, toneMapped: false, fog: false, lights: false, clipping: true,
    });
    this.lod = new THREE.ShaderMaterial({
      name: 'OcclusionIdLod', vertexShader: ID_VERTEX, fragmentShader: ID_FRAGMENT, defines: { LOD_SIZING: '' },
      uniforms: { ...this.material.uniforms, uActiveNodes: { value: null }, uNodeTransform: { value: new THREE.Matrix4() }, uLevel: { value: new THREE.Vector2(0, 1) } },
      blending: THREE.NoBlending, toneMapped: false, fog: false, lights: false, clipping: true,
    });
    this.box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), this.material);
    this.box.matrixAutoUpdate = false;
    // Drawn inside a render() of our own scene, so that three's state is the one it expects, and from one object's
    // onBeforeRender, so that the list and the order are ours (Lensflare draws this way). The object itself draws nothing.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    geometry.setDrawRange(0, 0);
    this.driver = new THREE.Mesh(geometry, this.material);
    this.driver.frustumCulled = false;
    this.driver.onBeforeRender = (renderer: any, scene: any, camera: any) => this.drawQueue(renderer, scene, camera);
    this.scene.add(this.driver);
    this.scene.matrixWorldAutoUpdate = false;
  }

  add(plugin: OcclusionRefinePlugin) { if (!this.members.includes(plugin)) this.members.push(plugin); this.dirty = true; }

  remove(plugin: OcclusionRefinePlugin) {
    const i = this.members.indexOf(plugin);
    if (i >= 0) this.members.splice(i, 1);
    if (!this.members.length) this.dispose();
  }

  dispose() {
    this.disposed = true;
    this.target.dispose();
    this.material.dispose();
    this.lod.dispose();
    this.driver.geometry.dispose();
    this.box.geometry.dispose();
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    for (const a of this.asked) gl.deleteQuery(a.query);
    for (const q of this.spare) gl.deleteQuery(q);
    this.asked.length = this.spare.length = 0;
    if (passes.get(this.renderer) === this) passes.delete(this.renderer);
  }

  /** The groups of the member renderers: one nested in another's tile is drawn by its own plugin. */
  private groups = new Set<any>();

  /** Called by each member after its update; the first one draws for all (the nested ones update inside its update). */
  tick(plugin: OcclusionRefinePlugin) {
    if (this.disposed) return;
    // The first member leads. If its renderer stops updating while others go on (hidden, or left without a camera),
    // one of those takes over, until the first comes back.
    const first = this.members[0];
    if (plugin === first || !this.lead || !this.members.includes(this.lead)) this.lead = first;
    if (plugin !== this.lead) {
      if (++this.idle <= 2 * this.members.length + 8) return;
      this.lead = plugin;
    }
    this.idle = 0;
    this.frame++;
    this.answers();
    const camera: any = plugin.camera;
    if (!camera) return;
    if (this.viewChanged(camera)) this.dirty = true;
    if (!this.dirty) return;
    // not yet: another frame has to come (the canvas may render on demand)
    if (this.reading || this.frame - this.lastPassFrame < plugin.stride) { if (!this.reading) plugin.requestFrame(); return; }
    this.run(camera);
  }

  private viewChanged(camera: any): boolean {
    const a = camera.matrixWorld.elements, b = camera.projectionMatrix.elements, v = this.view;
    let changed = camera !== this.camera;
    for (let i = 0; i < 16; i++) {
      if (v[i] !== a[i] || v[16 + i] !== b[i]) changed = true;
      v[i] = a[i]; v[16 + i] = b[i];
    }
    this.camera = camera;
    return changed;
  }

  private run(camera: any) {
    const { renderer, queue, members } = this;
    const t0 = performance.now();
    this.groups.clear();
    for (const m of members) if (m.tiles) this.groups.add(m.tiles.group);
    // what each member shows, nearest first: the depth test then rejects most of what is hidden
    queue.length = 0;
    const drawn: { plugin: OcclusionRefinePlugin; tile: any }[] = [];
    let points = false, meshes = false;
    for (const m of members) {
      if (!m.active || !shown(m.tiles.group)) continue;
      const before = drawn.length;
      m.tiles.visibleTiles.forEach((tile: any) => { if (tile.engineData?.scene) drawn.push({ plugin: m, tile }); });
      if (drawn.length > before) m.tiles.group.updateWorldMatrix(true, false);
    }
    drawn.sort((a, b) => (a.tile.traversal?.distanceFromCamera ?? 0) - (b.tile.traversal?.distanceFromCamera ?? 0));
    const tiles: { plugin: OcclusionRefinePlugin; tile: any }[] = [];
    for (const d of drawn) {
      const id = tiles.length + 1, from = queue.length;
      const scene = d.tile.engineData.scene;
      scene.updateWorldMatrix(false, true);
      let level = 0;
      for (let t = d.tile.parent; t; t = t.parent) level++;
      this.collect(scene, id, level, d.plugin.pointShrink(d.tile));
      if (queue.length === from) continue;                       // nothing this pass can draw: no verdict for it
      for (let i = from; i < queue.length; i++) { if (queue[i].object.isPoints) points = true; else meshes = true; }
      tiles.push(d);
    }
    if (tiles.length >= 1 << 24) return;                         // one colour a tile: 16 million
    this.collectBoxes(camera, points, meshes);
    if (!tiles.length) {
      // nothing shown: every verdict lapses, and there is nothing to read; nothing drawn hides no box
      for (const b of this.boxes) b.plugin.onBox(b.tile, -1, true);
      this.boxes.length = 0;
      queue.length = 0;
      this.dirty = false;
      this.lastPassFrame = this.frame;
      const pass = ++this.index;
      for (const m of members) if (m.tiles) m.onRead(pass, [], [], { width: 0, height: 0, objects: 0, passMs: 0, readMs: 0, decodeMs: 0, readFrames: 0 });
      return;
    }

    renderer.getDrawingBufferSize(_size);
    this.surface = points;
    const scale = points ? Math.max(members[0].pointsScale, members[0].scale) : members[0].scale;
    const width = Math.max(1, Math.round(_size.x * scale)), height = Math.max(1, Math.round(_size.y * scale));
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    this.pointUnits = { height: _size.y, scale: height / _size.y, ratio: renderer.getPixelRatio() };

    const previous = renderer.getRenderTarget(), alpha = renderer.getClearAlpha(), auto = renderer.autoClear, xr = renderer.xr.enabled, sort = renderer.sortObjects;
    renderer.getClearColor(this.clear);
    renderer.xr.enabled = false;
    renderer.autoClear = false;
    renderer.sortObjects = false;
    const listed = this.list();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    try {
      renderer.clear(true, true, false);
      renderer.render(this.scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(this.clear, alpha);
      renderer.autoClear = auto;
      renderer.xr.enabled = xr;
      renderer.sortObjects = sort;
      this.unlist(listed);
    }
    const objects = queue.length;
    queue.length = 0;

    const bytes = width * height * 4;
    if (this.buffer.length !== bytes) this.buffer = new Uint8Array(bytes);
    const pass = ++this.index, frame = this.frame, passMs = performance.now() - t0;
    for (const a of this.asked) if (a.pass < 0) a.pass = pass;
    this.lastPassFrame = frame;
    this.dirty = false;
    this.reading = true;
    const t1 = performance.now();
    renderer.readRenderTargetPixelsAsync(this.target, 0, 0, width, height, this.buffer).then(() => {
      this.reading = false;
      if (this.disposed) return;
      const readMs = performance.now() - t1, t2 = performance.now();
      this.answers();
      if (this.counts.length < tiles.length + 1) this.counts = new Uint32Array(Math.max(tiles.length + 1, this.counts.length * 2));
      const counts = this.counts.fill(0, 0, tiles.length + 1);
      // the id is in the three colour bytes; the read is little-endian RGBA
      const px = new Uint32Array(this.buffer.buffer, 0, width * height);
      for (let i = 0; i < px.length; i++) { const id = px[i] & 0xffffff; if (id <= tiles.length) counts[id]++; }
      const decodeMs = performance.now() - t2;
      let pending = 0;
      for (const m of members) {
        if (!m.tiles) continue;
        const mine: any[] = [], pixels: number[] = [];
        for (let i = 0; i < tiles.length; i++) if (tiles[i].plugin === m) { mine.push(tiles[i].tile); pixels.push(counts[i + 1]); }
        pending += m.onRead(pass, mine, pixels, { width, height, objects: m === members[0] ? objects : 0, passMs, readMs, decodeMs, readFrames: this.frame - frame });
      }
      // a verdict needs several reads, and the cap one more traversal: keep going until they stand
      if (pending > 0) this.dirty = true;
      (this.lead ?? members[0])?.requestFrame();
    }, () => { this.reading = false; this.dirty = true; });
  }

  private pointUnits = { height: 1, scale: 1, ratio: 1 };

  /**
   * `renderBufferDirect` binds a geometry's buffers and does not make them: three makes them when a render() lists the
   * object. A tile shown this very frame has not been through the main render yet. Drawn so, it leaves no pixel, and
   * three keeps the empty vertex set-up for good: the tile then reads as hidden for ever. So each geometry of the pass
   * is listed in our own render() first, on a stand-in with a material that is not visible: its buffers are made (or
   * found made), and the stand-in is never drawn.
   */
  private list(): number {
    const { queue, proxies, instanced, scene } = this;
    let n = 0, k = 0;
    for (const { object } of queue) {
      let proxy: any;
      if (object.isInstancedMesh) {
        proxy = instanced[k++] ??= new THREE.InstancedMesh(undefined, UPLOAD_ONLY, 0);
        proxy.instanceMatrix = object.instanceMatrix;
        proxy.instanceColor = object.instanceColor;
      } else proxy = proxies[n++] ??= new THREE.Mesh(undefined, UPLOAD_ONLY);
      proxy.geometry = object.geometry;
      proxy.frustumCulled = false;
      proxy.matrixAutoUpdate = false;
      scene.add(proxy);
    }
    if (this.boxes.length) {
      const proxy = proxies[n++] ??= new THREE.Mesh(undefined, UPLOAD_ONLY);
      proxy.geometry = this.box.geometry;
      proxy.frustumCulled = false;
      proxy.matrixAutoUpdate = false;
      scene.add(proxy);
    }
    return n + k * 65536;
  }

  private unlist(listed: number) {
    const { proxies, instanced, scene, driver } = this, n = listed % 65536, k = (listed - n) / 65536;
    for (let i = 0; i < n; i++) { scene.remove(proxies[i]); proxies[i].geometry = driver.geometry; }
    for (let i = 0; i < k; i++) { scene.remove(instanced[i]); instanced[i].geometry = driver.geometry; instanced[i].instanceMatrix = NO_INSTANCES; instanced[i].instanceColor = null; }
  }

  /** The meshes and points of a tile's model. Splats are left out, and so is a member renderer nested in it. */
  private collect(root: any, id: number, level: number, shrink: number) {
    if (root.visible === false || this.groups.has(root)) return;
    if ((root.isMesh || root.isPoints) && root.geometry?.attributes?.position && !isSplat(root)) this.queue.push({ object: root, id, level, shrink });
    const children = root.children;
    for (let i = 0; i < children.length; i++) this.collect(children[i], id, level, shrink);
  }

  /**
   * Meshes alone: one step, nearest tile first, the depth test keeps the nearest id at each pixel.
   *
   * With points, two steps. With ADD a tile's points lie on the same surface as its parents', which would win the depth
   * test: the tile would read as hidden, and stop refining where it shows. So first the depth alone, each point standing
   * back by its own size (points of one surface do not hide each other; a wall still hides the room behind it). Then the
   * ids, tested against that depth and not written to it, coarse tiles first: at each pixel of the visible surface the
   * finest tile drawn there has the last word, and its parents are judged by what is drawn below them.
   */
  private drawQueue(renderer: any, scene: any, camera: any) {
    const { material, queue } = this, uBack = material.uniforms.uBack.value;
    if (!this.surface) {
      uBack.set(0, 0);
      for (const item of queue) this.draw(renderer, scene, camera, item, true);
    } else {
      const unit = 2 / (this.pointUnits.height * this.pointUnits.scale * camera.projectionMatrix.elements[5]);
      // the meshes' depth, then the boxes that only a mesh may hide, then the points' depth
      material.colorWrite = false;
      uBack.set(0, unit);
      for (const item of queue) if (!item.object.isPoints) this.draw(renderer, scene, camera, item, true);
      this.drawBoxes(renderer, scene, camera, true);
      material.colorWrite = false;
      uBack.set(1, unit);
      for (const item of queue) if (item.object.isPoints) this.draw(renderer, scene, camera, item, true);
      material.colorWrite = true;
      uBack.set(0, unit);
      for (const item of queue.slice().sort((a, b) => a.level - b.level)) this.draw(renderer, scene, camera, item, false);
    }
    this.drawBoxes(renderer, scene, camera, false);
    this.boxes.length = 0;
    material.depthWrite = true;
    material.clippingPlanes = null;
    this.lod.depthWrite = true;
    this.lod.clippingPlanes = null;
    this.lod.uniforms.uActiveNodes.value = null;
  }

  /**
   * The boxes the members want tested this pass: for each, where its cube goes. A box the camera is in, or close to,
   * is not asked about: its faces are behind the camera or cut by the near plane, and something of it surely shows.
   *
   * `early`: the box of a tile that is held back before it loads. When the pass has points, it is tested before they
   * are drawn (see `drawQueue`), and with no mesh in the pass at all it is not tested: nothing can hide it.
   */
  private collectBoxes(camera: any, points: boolean, meshes: boolean) {
    const { boxes, matrices } = this, near = 2 * (camera.near ?? 0);
    boxes.length = 0;
    const wanted: any[] = [];
    this.members.forEach((member) => {
      if (!member.tiles) return;
      wanted.length = 0;
      const confirming = member.boxCandidates(wanted);
      if (!wanted.length) return;
      // a renderer that is not shown, or has no camera of its own: every one of its boxes is taken as showing
      if (!member.active || !shown(member.tiles.group)) { for (const tile of wanted) member.onBox(tile, -1, true); return; }
      member.tiles.group.updateWorldMatrix(true, false);
      const group = member.tiles.group.matrixWorld;
      for (let k = 0; k < wanted.length; k++) {
        const tile = wanted[k], held = k >= confirming, early = held && points && !member.boxPoints;
        const matrix = matrices[boxes.length] ??= new THREE.Matrix4();
        // not tested (too many, no volume, or points alone to hide it): taken as showing
        if (boxes.length >= MAX_BOXES || (early && !meshes) || !boxMatrix(tile, group, matrix, held && points ? member.boxMargin(tile) : 0)) { member.onBox(tile, -1, true); continue; }
        // the camera in the box, or within a tenth of its size or twice the near plane of it
        _point.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(_local.copy(matrix).invert());
        let outside = false;
        for (let i = 0; i < 3; i++) {
          const half = _half.setFromMatrixColumn(matrix, i).length();
          if (Math.abs(_point.getComponent(i)) > 1.1 + near / Math.max(half, 1e-9)) outside = true;
        }
        if (!outside) { member.onBox(tile, -1, true); continue; }
        boxes.push({ plugin: member, tile, matrix, early });
      }
    });
  }

  /**
   * Each box in an occlusion query of its own, against the depth the pass has written, with no colour and no depth
   * written: the answer, one or two frames later, is whether any fragment passed. Both faces are drawn.
   */
  private drawBoxes(renderer: any, scene: any, camera: any, early: boolean) {
    const { boxes, material, box } = this;
    if (!boxes.some((b) => b.early === early)) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    material.uniforms.uBack.value.x = 0;
    material.uniforms.uRound.value = 0;
    material.colorWrite = false;
    material.depthWrite = false;
    material.side = THREE.DoubleSide;
    material.clippingPlanes = null;
    material.uniformsNeedUpdate = true;
    for (const b of boxes) {
      if (b.early !== early) continue;
      box.matrixWorld.copy(b.matrix);
      box.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, box.matrixWorld);
      const query = this.spare.pop() ?? gl.createQuery();
      if (!query) break;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
      renderer.renderBufferDirect(camera, scene, box.geometry, material, box, null);
      gl.endQuery(gl.ANY_SAMPLES_PASSED);
      this.asked.push({ query, plugin: b.plugin, tile: b.tile, pass: -1 });
    }
    material.colorWrite = true;
  }

  /** The answers that have come in. */
  private answers() {
    const { asked } = this;
    if (!asked.length || this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    let kept = 0;
    for (const a of asked) {
      if (a.pass >= 0 && gl.getQueryParameter(a.query, gl.QUERY_RESULT_AVAILABLE)) {
        const shows = gl.getQueryParameter(a.query, gl.QUERY_RESULT) > 0;
        if (a.plugin.tiles) a.plugin.onBox(a.tile, a.pass, shows);
        this.spare.push(a.query);
      } else asked[kept++] = a;
    }
    asked.length = kept;
  }

  private draw(renderer: any, scene: any, camera: any, { object, id, level, shrink }: { object: any; id: number; level: number; shrink: number }, depthWrite: boolean) {
    let material = this.material;
    const uId = material.uniforms.uId.value, uPoint = material.uniforms.uPoint.value;
    const { height, scale, ratio } = this.pointUnits;
    const own = Array.isArray(object.material) ? object.material[0] : object.material;
    uId.set((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255);
    if (object.isPoints) {
      // the size the real draw gives a point, in target pixels: never more, or the pass would hide what shows
      const u = own?.uniforms, least = (u?.uMinPointSize?.value ?? 0) * scale, most = (u?.uMaxPointSize?.value ?? 0) * scale;
      let size = own?.size ?? 1;
      // The viewer draws an ADD tile's points smaller inside the boxes of its visible children (lib/addRefinePointSize.ts).
      // The pass takes the least of these sizes for the whole tile: larger, the tile would close gaps that are open.
      const sized = u?.uChildCount?.value | 0;
      for (let i = 0; i < sized; i++) size = Math.min(size, u.uChildSize.value[i]);
      // and a tile that still wants to refine draws them at the size they will have once it has (see `pointShrink`)
      if (!u?.uActiveNodes?.value) size *= shrink;
      // sized per point from the octree: at that size (`realPointSize`, the walk is in the shader), or at its least
      const octree = !!u?.uActiveNodes?.value;
      if (octree && this.members[0]?.realPointSize && own.sizeAttenuation) {
        material = this.lod;
        material.colorWrite = this.material.colorWrite;
        material.uniforms.uActiveNodes.value = u.uActiveNodes.value;
        material.uniforms.uNodeTransform.value.copy(u.uNodeTransform.value);
        material.uniforms.uLevel.value.set(level, shrink);
        uPoint.set(size * height * 0.5 * camera.projectionMatrix.elements[5] * scale, camera.isPerspectiveCamera ? 1 : 0, least, most);
      } else if (octree) uPoint.set(0, 0, Math.max(least, scale), most);
      else if (own?.sizeAttenuation && camera.isPerspectiveCamera) uPoint.set(size * height * 0.5 * (own.isPointCloudMaterial ? camera.projectionMatrix.elements[5] : 1) * scale, 1, least, most);
      else if (own?.sizeAttenuation && own.isPointCloudMaterial) uPoint.set(size * height * 0.5 * camera.projectionMatrix.elements[5] * scale, 0, least, most);
      else uPoint.set(size * ratio * scale, 0, least, 0);
    }
    // the renderer's point material draws discs (or spheres) unless told 'square'; a plain PointsMaterial draws squares
    material.uniforms.uRound.value = object.isPoints && own?.isPointCloudMaterial && own.pointShape !== 'square' ? 1 : 0;
    material.side = own?.side ?? THREE.FrontSide;
    // the tile's own clipping planes, if the renderer has local clipping on (its global planes apply by themselves)
    material.clippingPlanes = own?.clippingPlanes ?? null;
    material.clipIntersection = !!own?.clipIntersection;
    material.depthWrite = depthWrite && (this.members[0]?.occluders ?? DEFAULT_OCCLUDER)(object, own);
    material.uniformsNeedUpdate = true;
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    renderer.renderBufferDirect(camera, scene, object.geometry, material, object, null);
  }
}

/** Boxes tested in one pass, at most. */
const MAX_BOXES = 1024;
const _local = new THREE.Matrix4(), _point = new THREE.Vector3(), _centre = new THREE.Vector3(), _half = new THREE.Vector3();

/**
 * Where a cube of side 2 has to go to be the bounding box of a tile (a sphere: the cube around it), made larger by
 * `margin` on every side. False without a volume.
 */
function boxMatrix(tile: any, group: THREE.Matrix4, out: THREE.Matrix4, margin = 0): boolean {
  const volume = tile.engineData?.boundingVolume, obb = volume?.obb ?? volume?.regionObb;
  if (obb?.box && !obb.box.isEmpty()) {
    obb.box.getCenter(_centre);
    obb.box.getSize(_half).multiplyScalar(0.5).addScalar(margin);
    out.makeScale(Math.max(_half.x, 1e-6), Math.max(_half.y, 1e-6), Math.max(_half.z, 1e-6)).setPosition(_centre).premultiply(obb.transform).premultiply(group);
    return true;
  }
  const sphere = volume?.sphere;
  if (sphere) {
    out.makeScale(sphere.radius + margin, sphere.radius + margin, sphere.radius + margin).setPosition(sphere.center).premultiply(group);
    return true;
  }
  return false;
}

function shown(o: any): boolean {
  for (; o; o = o.parent) if (o.visible === false) return false;
  return true;
}

export class OcclusionRefinePlugin {
  name = 'OCCLUSION_REFINE_PLUGIN';
  tiles: any = null;
  mode: OcclusionMode;
  scale: number;
  pointsScale: number;
  stride: number;
  delayRefinement: boolean;
  reopenMove: number;
  reopenTurnDeg: number;
  occluders: (object: any, material: any) => boolean;
  boxes: boolean;
  boxMask: boolean;
  boxPoints: boolean;
  pointBox: boolean;
  shrinkPoints: boolean;
  realPointSize: boolean;
  onStats?: (stats: OcclusionStats) => void;
  judge: OcclusionJudge;
  pass: OcclusionIdPass | null;
  stats: OcclusionStats;
  /** Tiles whose model has nothing the pass draws, and tiles that failed: never capped. */
  private undrawable = new WeakSet<object>();
  private failed = new WeakSet<object>();
  /** With delayRefinement: the view (see viewEpoch) each tile was last read visible from. */
  private seenFrom = new WeakMap<object, number>();
  private epoch = 0;
  private epochFrame = -1;
  private epochPose = [NaN, NaN, NaN, NaN, NaN, NaN];
  /** Tiles whose model has points. */
  private pointTiles = new WeakSet<object>();
  /** The last answer about a tile's box: the pass it was asked in, and whether anything of it showed. */
  private boxOf = new WeakMap<object, BoxState>();
  /** With `boxes`: the tiles the last traversal wants a box answer for. */
  private wanted: any[] = [];
  private tops: any[] = [];
  private lastTops: any[] = [];
  private pose = [0, 0, 0, 0, 0, -1];
  private poseFrame = -1;
  private renderer: THREE.WebGLRenderer | null;
  /** The wrapper in place. A wrapper another plugin wrapped over, or removed, stays behind as a plain call through. */
  private link: Link | null = null;
  private links: Link[] = [];

  constructor({ renderer, mode = 'measure', scale = 1 / 8, pointsScale = 1 / 2, stride = 2, occludedAfter = 3, minPixels = 1, delayRefinement = false,
    reopenMove = 0.1, reopenTurnDeg = 5, occluders = DEFAULT_OCCLUDER, boxes = false, boxMask = false, boxPoints = false, pointBox = true, shrinkPoints = true, realPointSize = false, onStats, pass }: OcclusionOptions) {
    this.renderer = renderer ?? null;
    this.mode = mode;
    this.scale = scale;
    this.pointsScale = pointsScale;
    this.stride = Math.max(1, stride);
    this.delayRefinement = delayRefinement;
    this.reopenMove = reopenMove;
    this.reopenTurnDeg = reopenTurnDeg;
    this.occluders = occluders;
    this.boxes = boxes;
    this.boxMask = boxMask;
    this.boxPoints = boxPoints;
    this.pointBox = pointBox;
    this.shrinkPoints = shrinkPoints;
    this.realPointSize = realPointSize;
    this.onStats = onStats;
    this.judge = new OcclusionJudge(occludedAfter, minPixels);
    this.pass = pass ?? null;
    this.stats = OcclusionRefinePlugin.emptyStats(mode);
  }

  static emptyStats(mode: OcclusionMode): OcclusionStats {
    return {
      mode, active: false,
      frame: { index: 0, wantRefine: 0, hidden: 0, hiddenTops: 0, waiting: 0, locked: 0, capped: 0, boxHeld: 0, boxLeftOut: 0 },
      read: { pass: 0, width: 0, height: 0, drawn: 0, objects: 0, zeroPixel: 0, zeroPixelBytes: 0, drawnBytes: 0, judged: 0, visible: 0, occluded: 0, pending: 0,
        hiddenLoaded: 0, hiddenLoadedBytes: 0, passMs: 0, readMs: 0, readFrames: 0, decodeMs: 0 },
      total: { frames: 0, passes: 0, reads: 0, loads: 0, loadBytes: 0, avoidableLoads: 0, avoidableBytes: 0, downloads: 0, avoidableDownloads: 0,
        hiddenFrames: 0, cappedFrames: 0, waitingFrames: 0, flips: 0, collapses: 0, reopens: 0, passMs: 0, readMs: 0, decodeMs: 0,
        boxQueries: 0, boxHidden: 0, boxKept: 0, boxHiddenLoads: 0, boxHiddenBytes: 0, boxOnlyLoads: 0, boxUnreadLoads: 0,
        boxHeldFrames: 0, boxCloses: 0, boxReopens: 0 },
    };
  }

  /** One camera only: with several, a tile is hidden only if it is for each, and that takes a pass for each. */
  get camera(): any { const c = this.tiles?.cameras; return c && c.length === 1 ? c[0] : null; }
  get active(): boolean { return !!this.tiles && !!this.camera; }

  init(tiles: any) {
    this.tiles = tiles;
    this.install();
    tiles.addEventListener('update-before', this.onBefore);
    tiles.addEventListener('update-after', this.onAfter);
    tiles.addEventListener('load-model', this.onLoad);
    tiles.addEventListener('dispose-model', this.onDisposeModel);
    tiles.addEventListener('tile-visibility-change', this.onVisibility);
    tiles.addEventListener('tile-download-start', this.onDownload);
    tiles.addEventListener('load-error', this.onError);
    if (!this.pass && this.renderer) this.pass = OcclusionIdPass.for(this.renderer);
    this.pass?.add(this);
  }

  dispose() {
    const tiles = this.tiles;
    if (!tiles) return;
    tiles.removeEventListener('update-before', this.onBefore);
    tiles.removeEventListener('update-after', this.onAfter);
    tiles.removeEventListener('load-model', this.onLoad);
    tiles.removeEventListener('dispose-model', this.onDisposeModel);
    tiles.removeEventListener('tile-visibility-change', this.onVisibility);
    tiles.removeEventListener('tile-download-start', this.onDownload);
    tiles.removeEventListener('load-error', this.onError);
    // On top: what was there before us goes back, through any wrapper of ours left below. Under another plugin's
    // wrapper: ours cannot be taken out of the middle of a chain, so it stays as a call through.
    if (this.link) this.link.live = false;
    for (let l = this.linkOf(tiles.calculateTileViewError); l; l = this.linkOf(tiles.calculateTileViewError)) {
      if (!l.had) { delete tiles.calculateTileViewError; break; }
      tiles.calculateTileViewError = l.own;
    }
    this.link = null;
    this.links.length = 0;
    this.pass?.remove(this);
    this.judge.states.clear();
    this.tiles = null;
  }

  /** Ask the host for another frame (R3F's TilesRenderer listens; a nested renderer forwards it). */
  requestFrame() { this.tiles?.dispatchEvent({ type: 'needs-update' }); }

  /**
   * Wrap the instance's calculateTileViewError, over whatever is there: the class's method, or another plugin's
   * wrapper (lib/mapProjection.ts scales the error on the flat map). The cap has to be the last word on the error, so
   * the wrapper is put back on top before each update if another plugin wrapped over it, or took it away on its own
   * dispose; the one left below then only calls through.
   */
  private install() {
    const tiles = this.tiles;
    if (this.link) this.link.live = false;
    const previous = tiles.calculateTileViewError;
    const link: Link = {
      had: Object.prototype.hasOwnProperty.call(tiles, 'calculateTileViewError'), own: previous, live: true,
      fn: (tile: any, target: any) => {
        previous.call(tiles, tile, target);
        if (link.live) this.decide(tile, target);
      },
    };
    this.link = link;
    this.links.push(link);
    tiles.calculateTileViewError = link.fn;
  }

  private linkOf(fn: any): Link | undefined { return this.links.find((l) => l.fn === fn); }

  private onBefore = () => {
    const tiles = this.tiles, f = this.stats.frame;
    if (tiles.calculateTileViewError !== this.link?.fn) this.install();
    f.wantRefine = f.hidden = f.hiddenTops = f.waiting = f.locked = f.capped = f.boxHeld = f.boxLeftOut = 0;
    this.tops.length = 0;
    this.wanted.length = 0;
    this.poseFrame = -1;
  };

  /** Where the camera is and looks, read once a traversal (other listeners may still move it before). */
  private cameraPose(): number[] {
    const p = this.pose, frame = this.tiles.frameCount, camera = this.camera;
    if (this.poseFrame === frame || !camera) return p;
    this.poseFrame = frame;
    const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[9], e[10]) || 1;
    p[0] = e[12]; p[1] = e[13]; p[2] = e[14];
    p[3] = -e[8] / l; p[4] = -e[9] / l; p[5] = -e[10] / l;
    return p;
  }

  private onAfter = () => {
    const { stats } = this, f = stats.frame, t = stats.total;
    stats.active = this.active;
    f.index = this.tiles.frameCount;
    t.frames++;
    t.hiddenFrames += f.hidden; t.cappedFrames += f.capped; t.waitingFrames += f.waiting; t.boxHeldFrames += f.boxHeld;
    // a box verdict needs its answers: the pass goes on until they stand
    if (this.pass && this.boxPending() > 0) this.pass.dirty = true;
    const swap = this.lastTops;
    this.lastTops = this.tops;
    this.tops = swap;
    this.pass?.tick(this);
  };

  private onVisibility = () => { if (this.pass) this.pass.dirty = true; };

  private onLoad = ({ scene, tile }: any) => {
    const t = this.stats.total, bytes = this.bytesOf(tile);
    t.loads++; t.loadBytes += bytes;
    const under = this.underHidden(tile);
    if (under) { t.avoidableLoads++; t.avoidableBytes += bytes; }
    if (this.boxes) {
      // was its box hidden when it arrived, as of an answer no older than a few passes?
      const box = this.boxOf.get(tile);
      if (!box || box.pass < 0 || box.pass < (this.pass?.index ?? 0) - BOX_AGE) t.boxUnreadLoads++;
      else if (!box.shows) { t.boxHiddenLoads++; t.boxHiddenBytes += bytes; if (!under) t.boxOnlyLoads++; }
    }
    let drawable = false, points = false;
    scene?.traverse((o: any) => { if ((o.isMesh || o.isPoints) && !isSplat(o)) drawable = true; if (o.isPoints) points = true; });
    if (!drawable) this.undrawable.add(tile);
    if (points) this.pointTiles.add(tile);
    if (this.pass) this.pass.dirty = true;
  };

  private onDownload = ({ tile }: any) => {
    const t = this.stats.total;
    t.downloads++;
    if (this.underHidden(tile)) t.avoidableDownloads++;
  };

  private onError = ({ tile }: any) => { if (tile) this.failed.add(tile); };

  private onDisposeModel = ({ tile }: any) => {
    const s = this.judge.states.get(tile);
    if (s && !s.pose) this.judge.forget(tile);
  };

  private bytesOf(tile: any): number {
    return this.tiles?.resourceTracker?.getBytes?.(tile) || tile.internal?.bytesUsed || 0;
  }

  /** Is an ancestor hidden, as of the last two traversals? */
  private underHidden(tile: any): boolean {
    const frame = this.tiles.frameCount;
    for (let p = tile.parent; p; p = p.parent) {
      const s = this.judge.states.get(p);
      if (s && s.hiddenFrame >= frame - 1) return true;
    }
    return false;
  }

  /**
   * The boxes to test in this pass, for the tiles of `drawn` that are this plugin's.
   *
   * 1. A tile of points that is, or is about to be, occluded. A tile's points are a sample of what is there: where a
   *    near wall of points has gaps, the few points of a coarse tile may all fall behind discs while its finer points
   *    would show through. Its box shows through any gap, so the tile is occluded only if its box is hidden as well.
   * 2. With `boxes`: every tile the last traversal found in view that no read has judged (see `wantBox`).
   *
   * Returns how many of them, the first ones, are of the first kind.
   */
  boxCandidates(out: any[]): number {
    const tiles = this.tiles, judge = this.judge;
    if (!tiles) return 0;
    // judged tiles: the drawn ones and those above them (a parent its children replace is judged by them)
    judge.states.forEach((s, tile) => { if (s.emptyReads >= judge.occludedAfter - 1 && this.needsBox(tile)) out.push(tile); });
    const confirming = out.length;
    for (const tile of this.wanted) out.push(tile);
    return confirming;
  }

  /**
   * With `boxPoints`: how much larger than it is the box of a tile of points is tested before the tile loads: twice the
   * spacing of the points one level up. In the pass a point is a disc that faces the screen. On a wall seen at a
   * grazing angle, a disc covers the wall well beyond its own centre, and with it the box of the next tile along the
   * same wall: that tile would read hidden in plain sight. The margin brings the box's face out in front of most
   * discs (not all: see the measurements). A mesh hides exactly: no margin.
   */
  boxMargin(tile: any): number {
    const parent = tile.parent;
    if (!this.pointTiles.has(tile) && !(parent && this.pointTiles.has(parent))) return 0;
    const spacing = parent && parent.geometricError > 0 && Number.isFinite(parent.geometricError) ? parent.geometricError : tile.geometricError;
    return spacing > 0 && Number.isFinite(spacing) ? BOX_MARGIN * spacing : 0;
  }

  /** A tile of points that can be capped: its verdict also needs its box. (A leaf's verdict caps nothing.) */
  needsBox(tile: any): boolean {
    return this.pointBox && this.pointTiles.has(tile) && kids(tile).length > 0;
  }

  /**
   * An answer: did anything of this tile's box show in that pass? (-1: not asked: the camera is in it or close to it,
   * or there are too many to ask about. It is taken as showing.)
   */
  onBox(tile: any, pass: number, shows: boolean) {
    const t = this.stats.total, at = pass < 0 ? (this.pass?.index ?? 0) + 1 : pass;
    if (pass >= 0) { t.boxQueries++; if (!shows) t.boxHidden++; }
    let b = this.boxOf.get(tile);
    if (!b) this.boxOf.set(tile, (b = new BoxState()));
    else if (at < b.pass) return;
    b.pass = at;
    b.shows = shows;
    const before = b.state;
    if (shows) { b.run = 0; b.state = VISIBLE; }
    else if (++b.run >= this.judge.occludedAfter) b.state = OCCLUDED;
    if (b.state === before || !this.boxes) return;
    if (b.state === OCCLUDED) t.boxCloses++;
    else if (before === OCCLUDED) t.boxReopens++;
    // the traversal has to hear of it: a box that shows opens its tile on the next update
    if (this.mode === 'cap') this.requestFrame();
  }

  /**
   * This traversal wants to know about the tile's box. A tile asked about again after a while (it left the view, or a
   * read had judged it) starts afresh: the answer it had was for another view.
   */
  private wantBox(tile: any, frame: number): BoxState {
    let b = this.boxOf.get(tile);
    if (!b) this.boxOf.set(tile, (b = new BoxState()));
    if (b.want !== frame) {
      // (never asked for by a traversal, but answered a moment ago for a tile of points: that answer stands)
      const fresh = b.want < 0 && b.pass >= 0 && b.pass >= (this.pass?.index ?? 0) - BOX_AGE;
      if (!fresh && b.want < frame - BOX_GAP) { b.state = UNKNOWN; b.run = 0; }
      if (b.want < frame - BOX_GAP) b.since = frame;
      b.want = frame;
      this.wanted.push(tile);
    }
    return b;
  }

  /**
   * Is the tile held back by its box? Yes while the box is hidden. A tile that is not loaded yet also waits for the
   * first answer, for a few frames (the answer takes one pass): its file is then not asked for before its box is known.
   * Never a tile whose file is on its way: held back, the download would be dropped, and started again when the box
   * shows (measured on a point cloud: 20 % of the downloads, for nothing).
   */
  private boxHolds(tile: any, b: BoxState, frame: number): boolean {
    const loading = tile.internal?.loadingState;
    if (loading === LOADING || loading === PARSING) return false;
    if (b.state !== UNKNOWN) return b.state === OCCLUDED;
    if (tile.engineData?.scene) return false;
    return b.run > 0 || frame - b.since <= BOX_WAIT;
  }

  /** Wanted boxes whose verdict still needs an answer. */
  private boxPending(): number {
    let n = 0;
    for (const tile of this.wanted) {
      const b = this.boxOf.get(tile)!;
      if (b.state === UNKNOWN || (b.state === VISIBLE && b.run > 0)) n++;
    }
    return n;
  }

  /**
   * A tile with a hidden box is left out of the traversal (not loaded, not drawn, nothing below it visited) when
   * nothing has to fill its place: its parent refines by ADD and goes on drawing its own points there. Under a
   * REPLACE parent it is kept at its own level instead (see `decide`), unless `boxMask` says to leave it out too.
   */
  private leftOut(tile: any): boolean {
    const parent = tile.parent;
    return this.boxMask || (parent ? parent.refine : tile.refine) === 'ADD';
  }

  /** Can its error be lowered? Not that of a tile with nothing to stand for its children, or that an ADD parent would then skip. */
  private cappable(tile: any): boolean {
    if (!tile.internal?.hasRenderableContent || this.failed.has(tile) || this.undrawable.has(tile)) return false;
    const parent = tile.parent;
    return !(parent && parent.refine === 'ADD' && !parent.internal?.hasUnrenderableContent && tile.geometricError > 0 && parent.geometricError <= tile.geometricError);
  }

  /**
   * A REPLACE tile that wants to refine, by its children's boxes: HIDDEN when all are hidden (it stays as it is, and
   * none of them loads), WAITING while none is known to show and some have no answer yet, KEEP as soon as one shows,
   * is loaded, or is judged by its pixels. (With ADD each child is left out by itself.)
   */
  private childBoxes(tile: any, frame: number): number {
    let waiting = false;
    for (const c of kids(tile)) {
      if (this.judge.stateOf(c) !== UNKNOWN) return KEEP;
      const b = this.wantBox(c, frame);
      if (b.state === VISIBLE) return KEEP;
      if (b.state === OCCLUDED) continue;
      if (!this.boxHolds(c, b, frame)) return KEEP;
      waiting = true;
    }
    return waiting ? WAITING : HIDDEN;
  }

  /**
   * How much smaller the pass draws the points of a tile than the viewer does: 1, or target / error for a tile that
   * still wants to refine.
   *
   * A point is drawn as a disc that faces the screen, as wide as the spacing of its level. On a wall seen at a grazing
   * angle, a coarse disc covers the wall well behind its own centre: the finer points there fail the depth test against
   * it, their tiles read as hidden and stop refining, and the coarse discs stay for good (measured: 2 % of the pixels
   * of a corridor of points). The final picture has no such disc: once the tile has refined, its points are as small
   * as the finest level's. So a tile that wants to refine hides only what it will still hide then. Size goes with the
   * geometric error, and the finest level's error on screen is the target.
   */
  pointShrink(tile: any): number {
    if (!this.tiles || !this.shrinkPoints || !kids(tile).length) return 1;
    const s = this.judge.states.get(tile), frame = this.tiles.frameCount, target = this.tiles.errorTarget;
    const error = s && s.cappedFrame >= frame - 1 ? s.error : tile.traversal?.error;
    return error > target ? target / error : 1;      // an infinite error (the camera inside the tile): the least size
  }

  /** After the renderer's own error for a tile: count, and in 'cap' lower the error of a tile that must not refine. */
  private decide(tile: any, target: any) {
    const tiles = this.tiles;
    if (!target.inView || !this.active) return;
    const f = this.stats.frame, frame = tiles.frameCount, cap = this.mode === 'cap';
    // A child of an ADD parent that already meets the error target in its region: the renderer's traversal skips it
    // right after this (markUsedTiles, the rule cesium has too). It is not loaded whatever its box says, so it is not
    // asked about and not counted as held back (measured on San Pietro: half the cloud nodes "held back" were these).
    const parent = tile.parent;
    if (parent && parent.refine === 'ADD' && !parent.internal?.hasUnrenderableContent && tile.geometricError > 0
      && target.error * (parent.geometricError / tile.geometricError) <= tiles.errorTarget) return;
    // The box verdict, for a tile no read has judged: its pixels, once it is drawn, have the last word. Not for a tile
    // of points the pass is drawing: its pixels and its box are already being put together (see `boxCandidates`).
    let boxed = false;
    const judged = this.judge.states.get(tile);
    if (this.boxes && this.pass && (!judged || (judged.state === UNKNOWN && !(judged.pass === this.judge.pass && this.needsBox(tile))))
      && this.boxHolds(tile, this.wantBox(tile, frame), frame)) {
      f.boxHeld++;
      if (cap && this.leftOut(tile)) { f.boxLeftOut++; target.inView = false; return; }
      boxed = cap;
    }
    // a leaf has nothing to refine into (the camera inside one gives it an infinite error all the same)
    if (!(target.error > tiles.errorTarget) || !kids(tile).length) return;
    f.wantRefine++;
    let verdict = this.verdict(tile, frame);
    if (verdict === KEEP && cap && this.boxes && this.cappable(tile)) {
      if (boxed) verdict = HIDDEN;
      else if (tile.refine !== 'ADD') verdict = this.childBoxes(tile, frame);
    }
    if (verdict === KEEP) return;
    const s = this.judge.get(tile);
    if (verdict === WAITING) f.waiting++;
    else if (verdict === LOCKED) f.locked++;
    else {
      f.hidden++;
      s.hiddenFrame = frame;
      const above = tile.parent && this.judge.states.get(tile.parent);
      if (!above || above.hiddenFrame !== frame) { f.hiddenTops++; this.tops.push(tile); }
    }
    if (this.mode !== 'cap') return;
    s.cappedFrame = frame;
    s.error = target.error;
    f.capped++;
    target.error = tiles.errorTarget;
  }

  /** A number that changes when the camera moves or turns. */
  private viewEpoch(): number {
    const frame = this.tiles.frameCount;
    if (this.epochFrame === frame) return this.epoch;
    this.epochFrame = frame;
    const p = this.cameraPose(), q = this.epochPose;
    let moved = false;
    for (let i = 0; i < 6; i++) { if (p[i] !== q[i]) moved = true; q[i] = p[i]; }
    if (moved) this.epoch++;
    return this.epoch;
  }

  /** KEEP: refine as usual. HIDDEN, WAITING, LOCKED: do not. */
  verdict(tile: any, frame: number): number {
    const internal = tile.internal;
    // nothing of its own to stand for its children (an empty group, an external tileset), nothing the pass can see
    if (!internal?.hasRenderableContent || this.failed.has(tile) || this.undrawable.has(tile)) return KEEP;
    // A child of an ADD tile is skipped, not drawn, when error × parent / child ≤ target: with a parent no coarser
    // than the child, the capped error would make it vanish.
    const parent = tile.parent;
    if (parent && parent.refine === 'ADD' && !parent.internal?.hasUnrenderableContent && tile.geometricError > 0 && parent.geometricError <= tile.geometricError) return KEEP;
    const s = this.judge.states.get(tile), state = s ? s.state : UNKNOWN;
    const cap = this.mode === 'cap';
    if (state === OCCLUDED) {
      // closed already (its children may still stand in for it while its own model loads), or never opened
      if (!cap || s!.cappedFrame >= frame - 1 || !refinedLast(tile, frame)) return HIDDEN;
      // Open: it closes one level at a time, from the bottom (Cesium's rule). Each level, once drawn in the place of
      // its children, has to be read hidden itself before the level above closes over it.
      for (const c of kids(tile)) if (usedLast(c, frame) && !this.settled(c, frame)) return KEEP;
      const near = this.nearPose(s!, tile);
      s!.collapses = near ? s!.collapses + 1 : 1;
      s!.pose = this.cameraPose().slice();
      this.stats.total.collapses++;
      return HIDDEN;
    }
    if (state === VISIBLE) {
      if (this.delayRefinement) this.seenFrom.set(tile, this.viewEpoch());
      if (!cap || !s!.pose) return KEEP;
      // Closed, and now its own, coarser model shows a pixel: it opens again. If it then closes again from the same
      // place, model and children disagree, and it would go round for ever (the cycle of #741): it stays closed until
      // the camera has moved.
      if (!this.nearPose(s!, tile)) { s!.pose = null; s!.collapses = 0; return KEEP; }
      if (s!.collapses >= 2) return LOCKED;
      if (s!.cappedFrame >= frame - 1) this.stats.total.reopens++;
      return KEEP;
    }
    // Not a tile already read visible from this very view. A REPLACE tile at the edge of the view, with no child in
    // it, is taken off the screen by the renderer as soon as it refines: nothing is drawn of it or below it, its verdict
    // lapses, and waiting again would draw it and take it away every other frame, for as long as the camera stands.
    if (this.delayRefinement && !refinedLast(tile, frame) && this.seenFrom.get(tile) !== this.viewEpoch()) {
      // never for ever: a tile that is not drawn after a while (its load may be stuck behind others) refines
      const w = this.judge.get(tile);
      if (w.waitFrom < 0) w.waitFrom = frame;
      if (frame - w.waitFrom <= WAIT_FRAMES) return WAITING;
    }
    return KEEP;
  }

  /** A used child that the level above may close over: not open itself, and read hidden on its own pixels. */
  private settled(c: any, frame: number): boolean {
    // kept for the cache only, off screen: nothing to read, nothing to wait for
    if (c.traversal && !c.traversal.inFrustum) return true;
    if (this.failed.has(c)) return true;
    if (!c.internal?.hasRenderableContent) {
      for (const g of kids(c)) if (usedLast(g, frame) && !this.settled(g, frame)) return false;
      return true;
    }
    if (refinedLast(c, frame)) return false;
    const s = this.judge.states.get(c);
    return !!s && s.state === OCCLUDED && s.ownPass === this.judge.pass;
  }

  private nearPose(s: TileState, tile: any): boolean {
    const a = s.pose;
    if (!a) return false;
    const b = this.cameraPose();
    let radius = Infinity;
    const volume = tile.engineData?.boundingVolume;
    if (volume?.getSphere) { volume.getSphere(_sphere); radius = _sphere.radius; }
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > this.reopenMove * radius) return false;
    const cos = a[3] * b[3] + a[4] * b[4] + a[5] * b[5];
    return cos >= Math.cos(this.reopenTurnDeg * Math.PI / 180);
  }

  /** From the pass: this renderer's drawn tiles and their pixels. Returns how many verdicts still need a read. */
  onRead(pass: number, drawn: any[], pixels: number[], meta: { width: number; height: number; objects: number; passMs: number; readMs: number; decodeMs: number; readFrames: number }): number {
    const { stats, judge } = this, r = stats.read, t = stats.total;
    const before = judge.flips;
    // a tile of points with no pixel: occluded only if its box, asked about in this pass or just before, is hidden too
    const j = judge.judge(pass, drawn, pixels, (tile) => {
      if (!this.needsBox(tile)) return true;
      const box = this.boxOf.get(tile);
      if (!box || box.pass < pass - BOX_LAG) return undefined;
      if (box.shows) t.boxKept++;
      return !box.shows;
    });
    t.flips += judge.flips - before;
    r.pass = pass; r.width = meta.width; r.height = meta.height; r.objects = meta.objects;
    const waiting = j.pending + this.boxPending();
    r.drawn = drawn.length; r.judged = j.judged; r.visible = j.visible; r.occluded = j.occluded; r.pending = waiting;
    r.passMs = meta.passMs; r.readMs = meta.readMs; r.decodeMs = meta.decodeMs; r.readFrames = meta.readFrames;
    r.zeroPixel = r.zeroPixelBytes = r.drawnBytes = 0;
    for (let i = 0; i < drawn.length; i++) {
      const bytes = this.bytesOf(drawn[i]);
      r.drawnBytes += bytes;
      // by what shows of it and below it: with ADD a parent's own points may all lie under its children's
      if ((judge.states.get(drawn[i])?.pixels ?? 0) < judge.minPixels) { r.zeroPixel++; r.zeroPixelBytes += bytes; }
    }
    r.hiddenLoaded = r.hiddenLoadedBytes = 0;
    const below = (tile: any) => {
      for (const c of kids(tile)) {
        if (c.engineData?.scene) { r.hiddenLoaded++; r.hiddenLoadedBytes += this.bytesOf(c); }
        below(c);
      }
    };
    for (const top of this.lastTops) below(top);
    t.passes++; t.reads++; t.passMs += meta.passMs; t.readMs += meta.readMs; t.decodeMs += meta.decodeMs;
    this.onStats?.(stats);
    this.tiles?.dispatchEvent({ type: 'occlusion-stats', stats });
    return waiting;
  }
}

/** An answer about a box may come after the pixels of its pass: the one of this many passes before still counts. */
const BOX_LAG = 2;
/** Passes an answer about a box stays good for, when a model arrives. */
const BOX_AGE = 4;
/** Traversals a tile may go unasked about before what is known of its box is dropped. */
const BOX_GAP = 4;
/** The margin of a box of points, in spacings of the level above (see `boxMargin`). */
const BOX_MARGIN = 2;
/** 3d-tiles-renderer's loading states of a tile whose file is being downloaded or parsed. */
const LOADING = 2, PARSING = 3;
/** Frames a tile that is not loaded waits for the first answer about its box before it loads anyway. */
const BOX_WAIT = 20;
/** Frames a tile waits for its first read under 'delayRefinement' before it refines anyway. */
const WAIT_FRAMES = 120;

/** One wrapper put on the renderer: what it replaced (`had`: as the instance's own property), and whether it still decides. */
type Link = { fn: (tile: any, target: any) => void; had: boolean; own: any; live: boolean };
