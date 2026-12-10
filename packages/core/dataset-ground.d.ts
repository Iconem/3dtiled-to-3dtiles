export interface GroundSample { lon: number; lat: number; h: number; top?: number; cell?: number; n: number }
export const GROUND_GRID: number;
export const OPEN_THIN_M: number;
export const OPEN_SLOPE: number;
export const OPEN_MIN: number;
export const OPEN_SHARE: number;
export interface GroundOffset { dz: number; used: number; open: number; by: 'open ground' | 'low bins'; spread: number }
export function datasetGroundSamples(
  tilesetUrl: string,
  opts?: { grid?: number; budget?: number; fetch?: typeof fetch; frame?: ArrayLike<number> | null },
): Promise<GroundSample[] | null>;
export function offsetFromSamples(
  samples: GroundSample[],
  terrain: (number | null)[],
  terrainTop?: (number | null)[] | null,
): GroundOffset | null;
export function sceneOffsetFromSamples(
  parts: { samples: GroundSample[] | null; terrain: (number | null)[] | null; lift?: number }[],
): (GroundOffset & { datasets: number }) | null;
