/**
 * Manual image controls (side panel "Image"): exposure, brightness, contrast, saturation and gamma, applied to the
 * finished frame by both renderers with the same maths (3DTRjs: a full-screen pass, ThreeImageAdjust.tsx; CesiumJS:
 * a PostProcessStage, CesiumViewer.tsx). At the defaults no pass runs at all, so nothing changes until a slider moves.
 *
 * Order: exposure in linear light (×2^stops), then on the display (sRGB) values brightness (added), contrast (around
 * mid grey), saturation (towards Rec. 709 luma) and gamma (c^(1/gamma): above 1 lightens the mid-tones).
 */
export interface ImageAdjust {
  exposure: number;
  brightness: number;
  contrast: number;
  saturation: number;
  gamma: number;
}

export const IMAGE_IDENTITY: ImageAdjust = { exposure: 0, brightness: 0, contrast: 1, saturation: 1, gamma: 1 };

export const isIdentityAdjust = (a: ImageAdjust) =>
  (Object.keys(IMAGE_IDENTITY) as (keyof ImageAdjust)[]).every((k) => a[k] === IMAGE_IDENTITY[k]);

/** Slider ranges, shared by the panel and the URL reader (out-of-range URL values are clamped). */
export const IMAGE_RANGES: Record<keyof ImageAdjust, { min: number; max: number; step: number; label: string; title: string }> = {
  exposure: { min: -3, max: 3, step: 0.1, label: 'Exposure', title: 'Stops of light: each +1 doubles it, in linear light, before the rest.' },
  brightness: { min: -0.5, max: 0.5, step: 0.01, label: 'Brightness', title: 'Added to every displayed value: lifts or lowers blacks and whites alike.' },
  contrast: { min: 0, max: 3, step: 0.05, label: 'Contrast', title: 'Spreads values away from mid grey (above 1) or towards it (below 1).' },
  saturation: { min: 0, max: 3, step: 0.05, label: 'Saturation', title: '0: greys (Rec. 709 luma); 1: the colours as they are; above 1: stronger.' },
  gamma: { min: 0.2, max: 3, step: 0.05, label: 'Gamma', title: 'Mid-tones: above 1 lightens them, below 1 darkens them; black and white stay.' },
};

export const clampAdjust = (k: keyof ImageAdjust, v: number) => Math.min(IMAGE_RANGES[k].max, Math.max(IMAGE_RANGES[k].min, v));

/**
 * GLSL shared by both renderers: `vec3 imageAdjust(vec3 srgb)` on display values in 0..1, with uniforms
 * uExposure (a linear gain, 2^stops), uBrightness, uContrast, uSaturation, uGamma.
 */
export const IMAGE_ADJUST_GLSL = /* glsl */ `
uniform float uExposure;
uniform float uBrightness;
uniform float uContrast;
uniform float uSaturation;
uniform float uGamma;
vec3 iaToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 iaToSrgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 imageAdjust(vec3 c) {
  if (uExposure != 1.0) c = iaToSrgb(clamp(iaToLinear(c) * uExposure, 0.0, 1.0));
  c += uBrightness;
  c = (c - 0.5) * uContrast + 0.5;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / uGamma));
  return c;
}
`;

/** Uniform values for the shader above. */
export const adjustUniforms = (a: ImageAdjust) => ({
  uExposure: Math.pow(2, a.exposure),
  uBrightness: a.brightness,
  uContrast: a.contrast,
  uSaturation: a.saturation,
  uGamma: a.gamma,
});
