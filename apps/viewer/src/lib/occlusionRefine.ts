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
 * 2. The verdicts (OcclusionJudge). A tile's pixels are those of everything drawn below it, itself included: with
 *    REPLACE a refined tile is not drawn, with ADD it is drawn among its children, and either way the question is
 *    whether the region shows. One read with a pixel makes a tile VISIBLE; `occludedAfter` reads in a row without any
 *    make it OCCLUDED; a tile no read has seen is UNKNOWN.
 * 3. The cap (OcclusionRefinePlugin). `tiles.calculateTileViewError` is wrapped, and the error of an occluded tile
 *    that would refine is lowered to the error target: the traversal stops there, the tile is drawn, its children are
 *    neither loaded nor kept. In mode 'measure' (the default) nothing is lowered: the plugin counts what would be.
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
  /** Closings from about one place, and that place: camera position and direction. */
  collapses = 0;
  pose: number[] | null = null;
  waitFrom = -1;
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

  /** `drawn[i]` had `pixels[i]` pixels in pass `pass`. A tile no pass draws under any more goes back to UNKNOWN. */
  judge(pass: number, drawn: any[], pixels: ArrayLike<number>) {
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
        if (s.emptyReads >= occludedAfter) {
          if (s.state === VISIBLE) this.flips++;
          s.state = OCCLUDED;
          occluded++;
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
  // x: size in target pixels (times 1 / depth when y is 1), z and w: the least and the most, in target pixels (w 0: none)
  uniform vec4 uPoint;
  // x: how far back a point stands in the depth pre-pass, in its own sizes (0: where it is); y: the world size of one
  // target pixel at distance 1
  uniform vec2 uBack;
  void main() {
    #include <batching_vertex>
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    float s = uPoint.x;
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
  }`;
const ID_FRAGMENT = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uId;
  // 1: the real draw cuts the corners of a point (a disc): the gaps between discs let through what is behind
  uniform float uRound;
  void main() {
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
  /** Passes drawn, reads still on their way. */
  index = 0;
  reading = false;
  dirty = true;
  frame = 0;
  private lastPassFrame = -Infinity;
  private scene = new THREE.Scene();
  private driver: THREE.Mesh;
  private camera: THREE.Camera | null = null;
  private view = new Float64Array(32);
  private queue: { object: any; id: number; level: number }[] = [];
  /** Points are drawn: the pass is in two steps (see `drawQueue`). */
  private surface = false;
  private proxies: THREE.Mesh[] = [];
  private instanced: THREE.InstancedMesh[] = [];
  private buffer = new Uint8Array(4);
  private counts = new Uint32Array(1);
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
      blending: THREE.NoBlending, toneMapped: false, fog: false, lights: false,
    });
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
    this.driver.geometry.dispose();
    if (passes.get(this.renderer) === this) passes.delete(this.renderer);
  }

  /** The groups of the member renderers: one nested in another's tile is drawn by its own plugin. */
  private groups = new Set<any>();

  /** Called by each member after its update; the first one draws for all (the nested ones update inside its update). */
  tick(plugin: OcclusionRefinePlugin) {
    if (plugin !== this.members[0] || this.disposed) return;
    this.frame++;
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
    let points = false;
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
      this.collect(scene, id, level);
      if (queue.length === from) continue;                       // nothing this pass can draw: no verdict for it
      for (let i = from; i < queue.length; i++) if (queue[i].object.isPoints) { points = true; break; }
      tiles.push(d);
    }
    if (tiles.length >= 1 << 24) return;                         // one colour a tile: 16 million
    if (!tiles.length) {
      // nothing shown: every verdict lapses, and there is nothing to read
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
    this.lastPassFrame = frame;
    this.dirty = false;
    this.reading = true;
    const t1 = performance.now();
    renderer.readRenderTargetPixelsAsync(this.target, 0, 0, width, height, this.buffer).then(() => {
      this.reading = false;
      if (this.disposed) return;
      const readMs = performance.now() - t1, t2 = performance.now();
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
      members[0]?.requestFrame();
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
    return n + k * 65536;
  }

  private unlist(listed: number) {
    const { proxies, instanced, scene, driver } = this, n = listed % 65536, k = (listed - n) / 65536;
    for (let i = 0; i < n; i++) { scene.remove(proxies[i]); proxies[i].geometry = driver.geometry; }
    for (let i = 0; i < k; i++) { scene.remove(instanced[i]); instanced[i].geometry = driver.geometry; instanced[i].instanceMatrix = NO_INSTANCES; instanced[i].instanceColor = null; }
  }

  /** The meshes and points of a tile's model. Splats are left out, and so is a member renderer nested in it. */
  private collect(root: any, id: number, level: number) {
    if (root.visible === false || this.groups.has(root)) return;
    if ((root.isMesh || root.isPoints) && root.geometry?.attributes?.position && !isSplat(root)) this.queue.push({ object: root, id, level });
    const children = root.children;
    for (let i = 0; i < children.length; i++) this.collect(children[i], id, level);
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
      material.colorWrite = false;
      for (const item of queue) { uBack.set(item.object.isPoints ? 1 : 0, unit); this.draw(renderer, scene, camera, item, true); }
      material.colorWrite = true;
      uBack.set(0, unit);
      for (const item of queue.slice().sort((a, b) => a.level - b.level)) this.draw(renderer, scene, camera, item, false);
    }
    material.depthWrite = true;
  }

  private draw(renderer: any, scene: any, camera: any, { object, id }: { object: any; id: number }, depthWrite: boolean) {
    const material = this.material, uId = material.uniforms.uId.value, uPoint = material.uniforms.uPoint.value;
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
      if (u?.uActiveNodes?.value) uPoint.set(0, 0, Math.max(least, scale), most);          // sized per point from the octree: its least
      else if (own?.sizeAttenuation && camera.isPerspectiveCamera) uPoint.set(size * height * 0.5 * (own.isPointCloudMaterial ? camera.projectionMatrix.elements[5] : 1) * scale, 1, least, most);
      else if (own?.sizeAttenuation && own.isPointCloudMaterial) uPoint.set(size * height * 0.5 * camera.projectionMatrix.elements[5] * scale, 0, least, most);
      else uPoint.set(size * ratio * scale, 0, least, 0);
    }
    // the renderer's point material draws discs (or spheres) unless told 'square'; a plain PointsMaterial draws squares
    material.uniforms.uRound.value = object.isPoints && own?.isPointCloudMaterial && own.pointShape !== 'square' ? 1 : 0;
    material.side = own?.side ?? THREE.FrontSide;
    material.depthWrite = depthWrite && (this.members[0]?.occluders ?? DEFAULT_OCCLUDER)(object, own);
    material.uniformsNeedUpdate = true;
    object.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    renderer.renderBufferDirect(camera, scene, object.geometry, material, object, null);
  }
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
  onStats?: (stats: OcclusionStats) => void;
  judge: OcclusionJudge;
  pass: OcclusionIdPass | null;
  stats: OcclusionStats;
  /** Tiles whose model has nothing the pass draws, and tiles that failed: never capped. */
  private undrawable = new WeakSet<object>();
  private failed = new WeakSet<object>();
  private tops: any[] = [];
  private lastTops: any[] = [];
  private pose = [0, 0, 0, 0, 0, -1];
  private poseFrame = -1;
  private renderer: THREE.WebGLRenderer | null;
  /** The wrapper in place. A wrapper another plugin wrapped over, or removed, stays behind as a plain call through. */
  private link: Link | null = null;
  private links: Link[] = [];

  constructor({ renderer, mode = 'measure', scale = 1 / 8, pointsScale = 1 / 2, stride = 2, occludedAfter = 3, minPixels = 1, delayRefinement = false,
    reopenMove = 0.1, reopenTurnDeg = 5, occluders = DEFAULT_OCCLUDER, onStats, pass }: OcclusionOptions) {
    this.renderer = renderer ?? null;
    this.mode = mode;
    this.scale = scale;
    this.pointsScale = pointsScale;
    this.stride = Math.max(1, stride);
    this.delayRefinement = delayRefinement;
    this.reopenMove = reopenMove;
    this.reopenTurnDeg = reopenTurnDeg;
    this.occluders = occluders;
    this.onStats = onStats;
    this.judge = new OcclusionJudge(occludedAfter, minPixels);
    this.pass = pass ?? null;
    this.stats = OcclusionRefinePlugin.emptyStats(mode);
  }

  static emptyStats(mode: OcclusionMode): OcclusionStats {
    return {
      mode, active: false,
      frame: { index: 0, wantRefine: 0, hidden: 0, hiddenTops: 0, waiting: 0, locked: 0, capped: 0 },
      read: { pass: 0, width: 0, height: 0, drawn: 0, objects: 0, zeroPixel: 0, zeroPixelBytes: 0, drawnBytes: 0, judged: 0, visible: 0, occluded: 0, pending: 0,
        hiddenLoaded: 0, hiddenLoadedBytes: 0, passMs: 0, readMs: 0, readFrames: 0, decodeMs: 0 },
      total: { frames: 0, passes: 0, reads: 0, loads: 0, loadBytes: 0, avoidableLoads: 0, avoidableBytes: 0, downloads: 0, avoidableDownloads: 0,
        hiddenFrames: 0, cappedFrames: 0, waitingFrames: 0, flips: 0, collapses: 0, reopens: 0, passMs: 0, readMs: 0, decodeMs: 0 },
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
    f.wantRefine = f.hidden = f.hiddenTops = f.waiting = f.locked = f.capped = 0;
    this.tops.length = 0;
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
    t.hiddenFrames += f.hidden; t.cappedFrames += f.capped; t.waitingFrames += f.waiting;
    const swap = this.lastTops;
    this.lastTops = this.tops;
    this.tops = swap;
    this.pass?.tick(this);
  };

  private onVisibility = () => { if (this.pass) this.pass.dirty = true; };

  private onLoad = ({ scene, tile }: any) => {
    const t = this.stats.total, bytes = this.bytesOf(tile);
    t.loads++; t.loadBytes += bytes;
    if (this.underHidden(tile)) { t.avoidableLoads++; t.avoidableBytes += bytes; }
    let drawable = false;
    scene?.traverse((o: any) => { if ((o.isMesh || o.isPoints) && !isSplat(o)) drawable = true; });
    if (!drawable) this.undrawable.add(tile);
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

  /** After the renderer's own error for a tile: count, and in 'cap' lower the error of a tile that must not refine. */
  private decide(tile: any, target: any) {
    const tiles = this.tiles;
    if (!target.inView || !(target.error > tiles.errorTarget) || !this.active) return;
    // a leaf has nothing to refine into (the camera inside one gives it an infinite error all the same)
    if (!kids(tile).length) return;
    const f = this.stats.frame, frame = tiles.frameCount;
    f.wantRefine++;
    const verdict = this.verdict(tile, frame);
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
    f.capped++;
    target.error = tiles.errorTarget;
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
      if (!cap || !s!.pose) return KEEP;
      // Closed, and now its own, coarser model shows a pixel: it opens again. If it then closes again from the same
      // place, model and children disagree, and it would go round for ever (the cycle of #741): it stays closed until
      // the camera has moved.
      if (!this.nearPose(s!, tile)) { s!.pose = null; s!.collapses = 0; return KEEP; }
      if (s!.collapses >= 2) return LOCKED;
      if (s!.cappedFrame >= frame - 1) this.stats.total.reopens++;
      return KEEP;
    }
    if (this.delayRefinement && !refinedLast(tile, frame)) {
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
    const j = judge.judge(pass, drawn, pixels);
    t.flips += judge.flips - before;
    r.pass = pass; r.width = meta.width; r.height = meta.height; r.objects = meta.objects;
    r.drawn = drawn.length; r.judged = j.judged; r.visible = j.visible; r.occluded = j.occluded; r.pending = j.pending;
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
    return j.pending;
  }
}

/** Frames a tile waits for its first read under 'delayRefinement' before it refines anyway. */
const WAIT_FRAMES = 120;

/** One wrapper put on the renderer: what it replaced (`had`: as the instance's own property), and whether it still decides. */
type Link = { fn: (tile: any, target: any) => void; had: boolean; own: any; live: boolean };
