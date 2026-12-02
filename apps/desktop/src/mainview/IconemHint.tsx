/**
 * Under the dataset field, for an Iconem platform share link: the platform's own alignment of it, when that is a pure
 * height move. No platform login: the entry is looked up in the set manifests this app already has (its sets folder,
 * the shared one), which scripts/iconem-share-links.mjs fills with each dataset's shift and its scene's offsets. Apply
 * sets `&dz=` (a move along local up, for a dataset that is on the globe already); a shift that turns or moves the
 * dataset sideways is only mentioned.
 */
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Hint } from './components/bits';
import { pickerAvailable, pickerRpc } from './host';
import { metres, platformHeight, type PlatformPlacement } from './urls';

const isIconem = (src: string) => {
  try { return /(^|\.)iconem\.com$/i.test(new URL(src.trim()).hostname); } catch { return false; }
};

export function IconemHeightHint({ src, params, onParams }: { src: string; params: string; onParams: (params: string) => void }) {
  const [found, setFound] = useState<{ src: string; p: PlatformPlacement | null } | null>(null);
  const want = isIconem(src) && pickerAvailable() ? src.trim() : '';

  useEffect(() => {
    if (!want) return;
    let live = true;
    const t = setTimeout(() => {
      void pickerRpc!.request.setPlacement({ url: want }).then((p) => { if (live) setFound({ src: want, p }); }).catch(() => {});
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [want]);

  const looked = want && found?.src === want;
  // not in any set of this app: a dataset newer than the manifest, or no Iconem set imported
  if (looked && found!.p === null) return <Hint id="iconem-height" className="mt-2">Not in this app's Iconem set: refresh the set to see how the platform aligns it.</Hint>;
  const move = looked ? platformHeight(found!.p) : null;
  if (!move) return null;
  if ('other' in move) return <Hint id="iconem-height" className="mt-2">The Iconem platform also turns or moves this dataset sideways: not applied here.</Hint>;

  const q = new URLSearchParams(params);
  const applied = Number(q.get('dz')) === move.dz;
  const setDz = (v: number | null) => {
    if (v == null) q.delete('dz'); else q.set('dz', String(v));
    onParams(q.toString());
  };
  return (
    <div id="iconem-height" data-dz={move.dz} data-applied={applied ? 'true' : 'false'} className="mt-2 flex flex-wrap items-center gap-2">
      <Hint>{applied ? `Moved by ${metres(move.dz)} in height, as on the Iconem platform.` : `The Iconem platform moves this dataset by ${metres(move.dz)} in height.`}</Hint>
      <Button id="iconem-height-apply" size="sm" variant="outline" onClick={() => setDz(applied ? null : move.dz)}>{applied ? 'Undo' : 'Apply'}</Button>
    </div>
  );
}
