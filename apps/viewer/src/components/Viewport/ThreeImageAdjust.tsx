/**
 * The side panel's image controls (lib/imageAdjust.ts) in 3DTRjs: a full-screen pass over the finished frame.
 *
 * Mounted only while a control is off its default, so the plain path stays exactly R3F's own render. Mounted, its
 * useFrame at priority 1 takes the render over: the scene goes into a multisampled half-float target (linear light,
 * like three's working space), then one quad encodes it to sRGB, adjusts it and writes it to the canvas. The canvas
 * is transparent (R3F's alpha: true), so colours are un-premultiplied for the maths and alpha passes through.
 */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useViewerStore } from '@/state/store';
import { IMAGE_ADJUST_GLSL, adjustUniforms, isIdentityAdjust } from '@/lib/imageAdjust';

function AdjustPass() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  const adj = useViewerStore((s) => s.imageAdjust);

  const pass = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const u = adjustUniforms(adj);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        tScene: { value: target.texture },
        ...Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])),
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        uniform sampler2D tScene;
        varying vec2 vUv;
        ${IMAGE_ADJUST_GLSL}
        void main() {
          vec4 c = texture2D(tScene, vUv);
          if (c.a <= 0.0) { gl_FragColor = vec4(0.0); return; }
          vec3 lin = clamp(c.rgb / c.a, 0.0, 1.0);
          vec3 srgb = mix(lin * 12.92, 1.055 * pow(lin, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lin));
          gl_FragColor = vec4(imageAdjust(srgb) * c.a, c.a);
        }`,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      blending: THREE.NoBlending,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    return { target, material, quad, scene, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { pass.target.dispose(); pass.material.dispose(); pass.quad.geometry.dispose(); invalidate(); }, [pass, invalidate]);
  useEffect(() => { pass.target.setSize(Math.max(1, Math.round(size.width * dpr)), Math.max(1, Math.round(size.height * dpr))); invalidate(); }, [pass, size, dpr, invalidate]);
  useEffect(() => {
    for (const [k, v] of Object.entries(adjustUniforms(adj))) pass.material.uniforms[k].value = v;
    invalidate();
  }, [pass, adj, invalidate]);

  useFrame(({ gl: r, scene, camera }) => {
    const prev = r.getRenderTarget();
    r.setRenderTarget(pass.target);
    r.render(scene, camera);
    r.setRenderTarget(prev);
    r.render(pass.scene, pass.camera);
  }, 1);

  return null;
}

/** The image pass, present only while some control is off its default. */
export default function ThreeImageAdjust() {
  const active = useViewerStore((s) => !isIdentityAdjust(s.imageAdjust));
  return active ? <AdjustPass /> : null;
}
