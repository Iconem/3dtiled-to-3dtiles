/**
 * <ScreenGallery> — all the screens of the desktop app as a grid of small pictures that open large in the lightbox:
 *
 *   <ScreenGallery screens={[
 *     { name: 'stream', title: 'Stream live', alt: '…', caption: '…' },   // img/desktop/stream-light.png and -dark.png
 *     { name: 'preview.jpg', title: 'Preview in Cesium', alt: '…', caption: '…' },   // one picture for both themes
 *   ]} />
 *
 * The grid shows the WebP thumbnails docs-media.mjs makes next to the pictures (img-thumbs/, git-ignored); the full
 * pictures are only fetched by the lightbox.
 */
import type { StaticImageData } from 'next/image';
import { ScreenGrid } from './screen-grid';

const load = (context: (file: string) => unknown, file: string) => (context(`./${file}`) as { default: StaticImageData }).default;
const full = require.context('../../content/docs/guide/img/desktop', false, /\.(png|jpg)$/);
const thumb = require.context('../../content/docs/guide/img-thumbs/desktop', false, /\.webp$/);

/** `crop: 'bottom'` when what matters is at the foot of the picture: the grid shows the top of it otherwise. */
export type Screen = { name: string; title: string; alt: string; caption: string; crop?: 'bottom' };

export function ScreenGallery({ screens }: { screens: Screen[] }) {
  return (
    <ScreenGrid
      screens={screens.map(({ name, title, alt, caption, crop }) => {
        const single = name.includes('.');
        const light = single ? name : `${name}-light.png`;
        const dark = single ? undefined : `${name}-dark.png`;
        const small = (file: string) => load(thumb, file.replace(/\.\w+$/, '.webp')).src;
        const picture = load(full, light);
        return {
          title, alt, caption, crop,
          src: picture.src, width: picture.width, height: picture.height,
          dark: dark && load(full, dark).src,
          thumb: small(light),
          thumbDark: dark && small(dark),
        };
      })}
    />
  );
}
