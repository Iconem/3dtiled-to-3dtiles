/**
 * How every tileset.json and glTF we write names its maker: `asset.generator = '3dtiled-to-3dtiles <tool> <version>'`,
 * e.g. '3dtiled-to-3dtiles copc 0.1.0'. One scheme, so a tile found anywhere says which of our tools made it
 * and from which release, the way other tilers are recognised by theirs.
 *
 * Tilesets we only pass through (proxy, repair, export, rename) keep their own generator, so the original tiler
 * stays visible; ours goes to `asset.extras.generator` instead (passThroughAsset).
 *
 * The version is the root package.json's (the repo's release), or this package's own when the root is not ours
 * (a copy of packages/ alone). Both ship with the desktop app and the Docker image. No heavy imports here.
 */
import fs from 'node:fs';

export const TOOLKIT = '3dtiled-to-3dtiles';

function readVersion() {
  for (const rel of ['../../package.json', './package.json']) {
    try {
      const pkg = JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), 'utf8'));
      if (rel === './package.json' || pkg.name === TOOLKIT) return String(pkg.version || '0.0.0');
    } catch { /* next */ }
  }
  return '0.0.0';
}

export const VERSION = readVersion();

/** '3dtiled-to-3dtiles <tool> <version>'. `tool` is a short id: 'copc', 'merge', 'buildings', 'osgb'… */
export const generator = (tool) => `${TOOLKIT} ${tool} ${VERSION}`;

/** A tileset asset we write ourselves: version 1.1 unless given, our generator, then any extra fields (extras…). */
export const tilesetAsset = (tool, extra = {}) => ({ version: '1.1', generator: generator(tool), ...extra });

/** A tileset we pass through: their asset and generator unchanged, ours added as asset.extras.generator. */
export function passThroughAsset(asset, tool) {
  const a = asset && typeof asset === 'object' ? asset : { version: '1.1' };
  return { ...a, extras: { ...(a.extras || {}), generator: generator(tool) } };
}

/** True when an asset.generator string is one of ours. */
export const isOurGenerator = (g) => typeof g === 'string' && g.startsWith(TOOLKIT + ' ');
