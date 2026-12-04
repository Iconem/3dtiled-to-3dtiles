// lean=1 on mesh streams (gltf-lean.js): normals and unused texture coordinates dropped, faces that meet share corners.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Document, NodeIO } from '@gltf-transform/core';
import { leanGlb } from '../core/gltf-lean.js';

/** A box as I3S sends one: 12 triangles, each with its own 3 corners (36 vertices), normals and texture coordinates. */
async function box({ textured = false } = {}) {
  const doc = new Document(), buf = doc.createBuffer();
  const c = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]];
  const pos = [], nor = [], uv = [];
  for (const [a, b, cc, d] of faces) for (const i of [a, b, cc, a, cc, d]) { pos.push(...c[i]); nor.push(0, 0, 1); uv.push(0, 0); }
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buf))
    .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv)).setBuffer(buf));
  const mat = doc.createMaterial();
  if (textured) mat.setBaseColorTexture(doc.createTexture().setMimeType('image/png').setImage(new Uint8Array([137, 80, 78, 71])));
  prim.setMaterial(mat);
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(prim)));
  return Buffer.from(await new NodeIO().writeBinary(doc));
}
const primOf = async (glb) => (await new NodeIO().readBinary(new Uint8Array(glb))).getRoot().listMeshes()[0].listPrimitives()[0];

test('lean: a box loses its normals and unused coordinates, and its 36 corners become 8', async () => {
  const glb = await box(), lean = await leanGlb(glb);
  const p = await primOf(lean);
  assert.deepEqual(p.listSemantics(), ['POSITION']);
  assert.equal(p.getAttribute('POSITION').getCount(), 8);
  assert.equal(p.getIndices().getCount(), 36, 'every triangle kept');
  assert.ok(lean.length < glb.length / 2);
});

test('lean: a textured mesh keeps its texture coordinates', async () => {
  const p = await primOf(await leanGlb(await box({ textured: true })));
  assert.deepEqual(p.listSemantics().sort(), ['POSITION', 'TEXCOORD_0']);
});

test('lean: a tile with nothing to drop comes back as it is', async () => {
  const once = await leanGlb(await box());
  assert.equal(await leanGlb(once), once);
});
