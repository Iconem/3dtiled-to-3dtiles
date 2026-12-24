/**
 * mesh-tile.js — the CPU half of a live mesh tile (I3S, 3MX, OSGB): fetched bytes → GLB, with no network and no cached
 * context, so that it runs the same on the server's thread (i3s-live.js, threemx-live.js, osgb-live.js) and on a tile worker
 * (tile-tasks-mesh.js, behind TILED_WORKERS).
 */
import { generator } from '../core/generator.js';
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core';
import { decodeDefaultGeometry, geodeticToEnuYUp } from '../i3s-to-3dtiles/src/i3sParse.js';
import { decodeLepccRgb, decodeLepccIntensity } from '../i3s-to-3dtiles/src/lepccDecode.js';
import { buildGlb } from '../i3s-to-3dtiles/src/glbBuild.js';
import { decodeCTM } from '../threemx-to-3dtiles/src/ctm-decode.js';
import { parseOsgb, osgbUnits } from '../osgb-to-3dtiles/src/osgb-reader.js';
import { osgbTexture } from '../osgb-to-3dtiles/src/osgb-image.js';
import { curvedLocalizer, curvedTileLocalizer } from '../core/geo.js';
import { geoidHeight } from '../core/geoid.js';

// A projected layer's exact placement, per layer frame (its CRS and root origin): built once per process or worker.
const localizers = new Map();
function projectedLocalizer({ crs, origin, transform, geoid, zUnit = 1 }) {
  const key = `${crs}|${origin.join(',')}|${geoid ? 'geoid' : ''}|${zUnit}`;
  if (!localizers.has(key)) localizers.set(key, curvedLocalizer(origin, crs, transform, 'i3s', { undulation: geoid ? geoidHeight : undefined, zUnit }));
  return localizers.get(key);
}

/**
 * One I3S node's geometry buffer → GLB bytes, or null when it holds no vertices.
 * @param buf the node's uncompressed geometry (DefaultGeometrySchema, or LEPCC for point clouds)
 * @param spec plain data from the layer's context: { schema, isGeographic, zUnit (metres per unit of height, in degrees), center (the node's OBB centre),
 *             originEcef, EAST, NORTH, UP (the shared ENU frame), isPoint, wantsRgb, geoid (heights above sea level: add
 *             the EGM96 geoid height) }, and for a layer in a projected CRS `projected`: { crs, origin, transform (the
 *             layer's root frame), sc (the node's box in the CRS), geoid }
 * @param getTexture async () => { bytes, mimeType } | undefined — asked once the geometry is known to be there
 * @param getRgb async () => the node's LEPCC RGB attribute bytes, or null — asked only when the geometry has no colour
 * @param getAttributes async () => the bytes of the scalar attributes `spec.attributes` names ({ _INTENSITY?, _CLASSIFICATION? }),
 *             a point cloud's only. `spec.attributes` is { _INTENSITY?: { encoding }, _CLASSIFICATION?: { valueType } },
 *             as the layer's attributeStorageInfo declares them.
 */
export async function i3sNodeGlb(buf, spec, getTexture, getRgb, getAttributes) {
  const { originEcef, EAST, NORTH, UP } = spec;
  const g = decodeDefaultGeometry(buf, spec.schema);
  if (!g.vertexCount) return null;

  let positions = g.position;
  let normals = g.normal;
  if (spec.isGeographic) {
    // Uncompressed DefaultGeometrySchema stores per-vertex offsets relative to the node OBB centre;
    // LEPCC (g.absolutePosition) decodes straight to absolute (lon, lat, height) — see
    // decodeDefaultGeometry's doc comment in i3sParse.js.
    // heights in feet (zUnit, the centre is in metres already): on a copy, the buffer may be a cached one
    let source = g.position;
    if (spec.zUnit && spec.zUnit !== 1) { source = source.slice(); for (let k = 2; k < g.vertexCount * 3; k += 3) source[k] *= spec.zUnit; }
    positions = geodeticToEnuYUp(source, g.vertexCount, g.absolutePosition ? null : spec.center, originEcef, EAST, NORTH, UP, spec.geoid ? geoidHeight : undefined);   // glTF (E, U, −N)
    // A geographic layer's normals are in Earth-centred axes (ECEF), as the I3S spec puts them for global scenes:
    // checked on Dresden's LOD3 layer, where read as east-north-up they shaded flat roofs as if tilted by 90° minus
    // the latitude (39°), and rotated into the frame they match the geometry on all but a handful of triangles.
    // So: ECEF → the root's east-north-up frame (the same basis the positions are put in), then the glTF axes.
    if (g.normal) {
      normals = new Float32Array(g.vertexCount * 3);
      const [e0, e1, e2] = EAST, [n0, n1, n2] = NORTH, [u0, u1, u2] = UP;
      for (let i = 0, k = 0; i < g.vertexCount; i++, k += 3) {
        const x = g.normal[k], y = g.normal[k + 1], z = g.normal[k + 2];
        normals[k] = x*e0 + y*e1 + z*e2; normals[k + 1] = x*u0 + y*u1 + z*u2; normals[k + 2] = -(x*n0 + y*n1 + z*n2);
      }
    }
  } else if (spec.projected) {
    // A projected layer: each vertex (the node centre plus its offset, in the CRS) goes through proj4 to the layer's root
    // frame, curved exactly as COPC's points are, on a grid over the node's box (core/geo.js). Then the glTF axes.
    const toLocal = projectedLocalizer(spec.projected);
    if (toLocal) {
      const at = spec.projected.sc ? curvedTileLocalizer(toLocal, spec.projected.sc) : toLocal;
      const c = g.absolutePosition || !spec.center ? [0, 0, 0] : spec.center;
      const src = g.position, p = new Float64Array(3);
      positions = new Float32Array(g.vertexCount * 3);
      for (let k = 0; k < g.vertexCount * 3; k += 3) {
        at(c[0] + src[k], c[1] + src[k + 1], c[2] + src[k + 2], p);
        positions[k] = p[0]; positions[k + 1] = p[2]; positions[k + 2] = -p[1];
      }
      // the CRS axes are east and north up to the grid convergence, a few degrees at most: the normals only change axes
      if (g.normal) {
        normals = new Float32Array(g.vertexCount * 3);
        for (let i = 0; i < g.vertexCount; i++) {
          normals[i*3] = g.normal[i*3]; normals[i*3+1] = g.normal[i*3+2]; normals[i*3+2] = -g.normal[i*3+1];
        }
      }
    }
  }
  // Root-caused the "I3S mesh needs brightness ~2048 to look right" report against the real Rancho
  // Mesh dataset: its geometry buffer stores an all-ZERO normal for every vertex (verified — positions
  // decode to real, sane values from the SAME buffer, ruling out an offset/decode bug; this is a
  // genuine characteristic of this Drone2Map/photogrammetry export). A zero-length normal makes the
  // lighting dot product (N·L) zero for every light direction under ANY dynamic lighting model — only
  // a thin ambient/emissive sliver shows through, and cranking the app's own brightness multiplier just
  // amplifies that sliver rather than fixing the shading. glTF's own spec answer for "no usable
  // normals" is to OMIT the attribute entirely: a conformant loader (Cesium, three.js) then computes
  // correct flat per-face normals itself. Detect and drop degenerate all-zero normal data instead of
  // embedding it — the alternative (shading it "shadeless"/unlit) is also valid and already exposed as
  // a toggle in the sidebar, but per-face normals let real dynamic lighting work correctly too.
  if (normals && normals.every((v) => v === 0)) normals = undefined;

  const texture = await getTexture();

  // PointCloud RGB: a separate per-node attribute resource, not part of DefaultGeometrySchema (mesh
  // layers' inline `g.color` already covers their case). `nodes/<res>/attributes/<key>` — NO trailing
  // `/0`/page segment (see lepccDecode.js's header comment: that extra segment is what silently 404'd
  // this for a while). Missing/undecodable per-node resource degrades to no color, not a crash — same
  // "gate, don't crash" philosophy as Draco/textures.
  let colors = g.color;
  if (!colors && spec.wantsRgb) {
    try {
      const rgbBuf = await getRgb();
      const rgb = rgbBuf && decodeLepccRgb(rgbBuf);
      if (rgb && rgb.vertexCount === g.vertexCount) colors = rgb.colors;
    } catch (e) { if (e.transient) throw e; /* no RGB for this node — render uncolored */ }
  }

  // PointCloud intensity and classification, when the tile URL asked for them (`&attributes=`) and the layer has them:
  // per-node resources like the RGB, in the order of the points. One that is missing or does not decode is left out.
  let attributes, extras;
  if (spec.isPoint && spec.attributes && getAttributes) {
    const bufs = await getAttributes();
    attributes = i3sPointAttributes(bufs, spec.attributes, g.vertexCount);
    // `colorless`: the tile has no colour of its own to show (no RGB, or one colour for every point), so a client may
    // shade it by an attribute it carries instead of drawing it white.
    // `layer`: a short name of the layer, the same in all its tiles, so a client can fit an intensity range per layer.
    if (Object.keys(attributes).length) extras = { ...(hasOwnColours(colors, g.vertexCount) ? {} : { colorless: true }), ...(spec.layerId ? { layer: spec.layerId } : {}) };
    else attributes = undefined;
  }

  return buildGlb({ mode: spec.isPoint ? 'POINTS' : 'TRIANGLES', positions, normals, colors, uvs: g.uv0, texture, attributes, extras });
}

/** Whether rgba bytes hold more than one colour. */
function hasOwnColours(colors, n) {
  if (!colors || !n) return false;
  const r = colors[0], g = colors[1], b = colors[2];
  for (let i = 4, end = n * 4; i < end; i += 4) if (colors[i] !== r || colors[i + 1] !== g || colors[i + 2] !== b) return true;
  return false;
}

/**
 * A point-cloud node's scalar attributes as glTF custom attributes: `_INTENSITY` (uint16, from a LEPCC intensity blob,
 * or raw uint16 / uint8 values) and `_CLASSIFICATION` (uint8, the raw CLASS_CODE bytes; the low byte of wider values).
 * An attribute whose bytes are missing, do not decode or do not hold `count` values is left out.
 * @param {{_INTENSITY?:Uint8Array|null, _CLASSIFICATION?:Uint8Array|null}} bufs
 * @param {{_INTENSITY?:{encoding?:string, valueType?:string}, _CLASSIFICATION?:{encoding?:string, valueType?:string}}} info
 */
export function i3sPointAttributes(bufs, info, count) {
  const out = {};
  // raw little-endian values, one or two bytes each (a wider or a float type is not read)
  const raw = (b, valueType, Out) => {
    const size = /8$/.test(valueType) ? 1 : /16$/.test(valueType) ? 2 : 0;
    if (!/^u?int/i.test(valueType) || !size || b.length < count * size) return null;
    const a = new Out(count);
    if (size === 1) a.set(b.subarray(0, count));
    else for (let i = 0, o = 0; i < count; i++, o += 2) a[i] = b[o] | (b[o + 1] << 8);   // a Uint8Array keeps the low byte
    return a;
  };
  try {
    const b = bufs?._INTENSITY, a = info?._INTENSITY;
    if (b && a) {
      const v = /lepcc/i.test(a.encoding || '') || b.toString('latin1', 0, 10) === 'Intensity ' ? decodeLepccIntensity(asNodeBuffer(b)).intensity : raw(b, a.valueType || 'UInt16', Uint16Array);
      if (v && v.length === count) out._INTENSITY = v;
    }
  } catch { /* this node goes without its intensity */ }
  const b = bufs?._CLASSIFICATION, a = info?._CLASSIFICATION;
  if (b && a && !a.encoding) { const v = raw(b, a.valueType || 'UInt8', Uint8Array); if (v) out._CLASSIFICATION = v; }
  return out;
}
const asNodeBuffer = (b) => (Buffer.isBuffer(b) ? b : Buffer.from(b.buffer, b.byteOffset, b.byteLength));

// Parse a .3mxb → { nodes, payload:Map<resourceId,{format,data}> }.
export function parse3mxb(buf) {
  if (buf.toString('latin1', 0, 5) !== '3MXBO') throw new Error('not a 3MXBO file');
  let hs = buf.readUInt32LE(5), jsonEnd = 9 + hs;
  if (jsonEnd > buf.length) {                  // some files (e.g. hand-authored roots) carry a bogus size
    const txt = buf.toString('latin1'); const s = txt.indexOf('{'); let d = 0, e = -1;
    for (let i = s; i < txt.length; i++) { const c = txt[i]; if (c === '{') d++; else if (c === '}' && --d === 0) { e = i; break; } }
    jsonEnd = e + 1;
  }
  const header = JSON.parse(buf.toString('utf8', 9, jsonEnd));
  const payload = new Map();
  let off = jsonEnd;
  // Each resource def carries id/type/format and, for geometryBuffer, a `texture` ref → its textureBuffer
  // id (the texture is NOT listed in node.resources, only referenced here). Keep all fields + the bytes.
  for (const r of header.resources || []) { payload.set(r.id, { id: r.id, type: r.type, format: r.format, texture: r.texture, data: r.size ? buf.subarray(off, off + r.size) : null }); off += (r.size || 0); }
  return { nodes: header.nodes || [], payload };
}


/**
 * What one node of a parsed .3mxb is built from: its geometry buffers in order, each with the texture it names
 * ([{ data, textureId, texture: { format, data } | null }]), or null when the file has no such node. Views into the
 * file's bytes: the node's part is all a tile worker needs, not the whole file (its siblings' meshes and pictures).
 */
export function threemxNodeResources({ nodes, payload }, nodeIdx) {
  const node = nodes[nodeIdx];
  if (!node) return null;
  const out = [];
  for (const id of node.resources || []) {
    const r = payload.get(id);
    if (!r || r.format !== 'ctm' || !r.data) continue;      // geometryBuffer only
    // texture: follow the geometryBuffer's `texture` ref → its textureBuffer resource (jpg/png).
    const t = r.texture ? payload.get(r.texture) : null;
    out.push({ data: r.data, textureId: r.texture ?? null, texture: t && t.data && (t.format === 'jpg' || t.format === 'png') ? { format: t.format, data: t.data } : null });
  }
  return out;
}

// A 3MX node can carry MULTIPLE geometryBuffer resources (each its own CTM, optionally its own texture)
// — render one primitive per geometry. The texture is NOT in node.resources; the geometryBuffer's
// `texture` field references its textureBuffer id (resolved from the payload).
export async function threemxNodeGlb(bytes, nodeIdx) {
  return threemxResourcesGlb(threemxNodeResources(parse3mxb(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)), nodeIdx));
}

/** The geometry buffers of one 3MX node (threemxNodeResources) → GLB, or null when there is none. */
export async function threemxResourcesGlb(resources) {
  if (!resources) return null;

  const doc = new Document();
  doc.getRoot().getAsset().generator = generator('3mx');
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh();
  const texCache = new Map();                               // textureBuffer id → glTF Texture (dedup)
  let primCount = 0;

  for (const r of resources) {
    const g = decodeCTM(Buffer.isBuffer(r.data) ? r.data : Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength));
    // 3MX mesh verts are SRS Z-up (E,N,U) relative to SRSOrigin, but 3D Tiles glTF content is Y-up
    // (Cesium auto-rotates +Y→+Z). Swizzle (E,N,U)→(E,U,−N) so after that rotation the mesh lands back
    // in the (E,N,U) frame the root ENU transform + bounding box expect (else it sits 90° vertical).
    const srcPos = g.positions instanceof Float32Array ? g.positions : new Float32Array(g.positions);
    const swPos = new Float32Array(srcPos.length);
    for (let i = 0; i < srcPos.length; i += 3) { swPos[i] = srcPos[i]; swPos[i + 1] = srcPos[i + 2]; swPos[i + 2] = -srcPos[i + 1]; }
    const pos = doc.createAccessor().setType('VEC3').setArray(swPos).setBuffer(buffer);
    const idx = doc.createAccessor().setType('SCALAR').setArray(g.indices instanceof Uint32Array ? g.indices : new Uint32Array(g.indices)).setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute('POSITION', pos).setIndices(idx);

    const texRes = r.texture;
    if (g.uvs && texRes) {
      // 3MX/OpenCTM UVs use a bottom-left origin (V up); glTF uses top-left (V down) → flip V (v→1−v),
      // else textures map upside-down / mis-indexed vs the Bentley viewer.
      const srcUv = g.uvs instanceof Float32Array ? g.uvs : new Float32Array(g.uvs);
      const flipUv = new Float32Array(srcUv.length);
      for (let k = 0; k < srcUv.length; k += 2) { flipUv[k] = srcUv[k]; flipUv[k + 1] = 1 - srcUv[k + 1]; }
      const uv = doc.createAccessor().setType('VEC2').setArray(flipUv).setBuffer(buffer);
      prim.setAttribute('TEXCOORD_0', uv);
      let tex = texCache.get(r.textureId);
      if (!tex) {
        tex = doc.createTexture().setImage(texRes.data instanceof Uint8Array ? texRes.data : new Uint8Array(texRes.data))
          .setMimeType(texRes.format === 'png' ? 'image/png' : 'image/jpeg');
        texCache.set(r.textureId, tex);
      }
      prim.setMaterial(doc.createMaterial().setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(1));
    }
    mesh.addPrimitive(prim);
    primCount++;
  }
  if (!primCount) return null;
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  return new NodeIO().setVertexLayout(VertexLayout.SEPARATE).writeBinary(doc);
}


/**
 * One unit of an .osgb file (a PagedLOD's own mesh, or the meshes outside any: see osgbUnits) → GLB, or null when it
 * holds no triangles. One glTF primitive per osg::Geometry, its texture embedded: the JPEG/PNG file the exporter put in
 * the .osgb passes through untouched, DDS/S3TC and raw pixels are re-encoded (osgb-image.js).
 */
export async function osgbUnitGlb(bytes, unitIdx) {
  return osgbParsedUnitGlb(osgbUnits(parseOsgb(bytes))[unitIdx]);
}

/** The same from a unit already parsed (osgbUnits): a file is parsed once for its fragment and its unit tiles. Reads the unit, changes nothing in it. */
export async function osgbParsedUnitGlb(unit) {
  if (!unit || !unit.meshes.length) return null;

  const doc = new Document();
  doc.getRoot().getAsset().generator = generator('osgb');
  const buffer = doc.createBuffer();
  const mesh = doc.createMesh();
  const materials = new Map();                              // osg::Image → glTF material (a texture shared by meshes is written once)
  const plain = () => doc.createMaterial().setMetallicFactor(0).setRoughnessFactor(1);
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);   // an OSG colour is a display value, a glTF factor is linear

  for (const g of unit.meshes) {
    const n = g.positions.length / 3;
    // OSG is Z-up, glTF Y-up: (x, y, z) → (x, z, −y), which a 3D Tiles client's own Y-up → Z-up rotation undoes, so the
    // mesh lands back in the frame the tile's bounding volume and the root transform are written in.
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = g.positions[i]; pos[i + 1] = g.positions[i + 2]; pos[i + 2] = -g.positions[i + 1]; }
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(g.indices).setBuffer(buffer));
    if (g.normals) {
      const nor = new Float32Array(n * 3);
      for (let i = 0; i < nor.length; i += 3) {
        const x = g.normals[i], y = g.normals[i + 2], z = -g.normals[i + 1], l = Math.hypot(x, y, z) || 1;
        nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l;
      }
      if (nor.some((v) => v !== 0)) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nor).setBuffer(buffer));
    }
    if (g.colors) prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(g.colors).setNormalized(true).setBuffer(buffer));

    let material = g.image && g.uvs ? materials.get(g.image) : null;
    if (g.image && g.uvs && material === undefined) {
      const tex = osgbTexture(g.image);
      material = tex ? plain().setBaseColorTexture(doc.createTexture().setImage(new Uint8Array(tex.bytes.buffer, tex.bytes.byteOffset, tex.bytes.byteLength)).setMimeType(tex.mimeType)) : null;
      if (tex?.transcoded && tex.mimeType === 'image/png') material.setAlphaMode('MASK');   // re-encoded as PNG only when a pixel is transparent
      materials.set(g.image, material);
    }
    if (material) {
      // OpenGL's v = 0 is the bottom row of the picture, glTF's the top one
      const uv = new Float32Array(n * 2);
      for (let k = 0; k < uv.length; k += 2) { uv[k] = g.uvs[k]; uv[k + 1] = 1 - g.uvs[k + 1]; }
      prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer));
    }
    // An explicit matte material in every case: glTF's default one is fully metallic and renders black (see glbBuild.js).
    // An untextured mesh takes the diffuse colour of its OSG material (ContextCapture's grey for faces no photo saw).
    if (!material) {
      const d = g.diffuse && g.diffuse.some((v) => v !== 1) ? g.diffuse : null, key = d ? d.join() : 'plain';
      material = materials.get(key);
      if (!material) materials.set(key, material = d ? plain().setBaseColorFactor([toLinear(d[0]), toLinear(d[1]), toLinear(d[2]), d[3]]) : plain());
    }
    prim.setMaterial(material);
    mesh.addPrimitive(prim);
  }
  doc.createScene().addChild(doc.createNode().setMesh(mesh));
  return new NodeIO().setVertexLayout(VertexLayout.SEPARATE).writeBinary(doc);
}
