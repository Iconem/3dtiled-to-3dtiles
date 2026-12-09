import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { useViewerStore } from '@/state/store';
import { IMAGE_IDENTITY, IMAGE_RANGES, isIdentityAdjust, type ImageAdjust } from '@/lib/imageAdjust';
import { SidebarCollapsibleSection } from './SidebarSection';

const KEYS = Object.keys(IMAGE_RANGES) as (keyof ImageAdjust)[];
const show = (k: keyof ImageAdjust, v: number) => (k === 'exposure' || k === 'brightness') && v > 0 ? `+${v}` : String(v);

/**
 * Manual image controls, the same in both renderers (lib/imageAdjust.ts): applied to the whole 3D view, after it is
 * drawn. At the defaults no pass runs. Double-click a label to reset that slider alone.
 */
export default function ImageSection() {
  const adj = useViewerStore((s) => s.imageAdjust);
  const setAdj = useViewerStore((s) => s.setImageAdjust);
  const identity = isIdentityAdjust(adj);
  return (
    <SidebarCollapsibleSection title="Color correction" defaultOpen={false}>
      {KEYS.map((k) => {
        const r = IMAGE_RANGES[k];
        const changed = adj[k] !== IMAGE_IDENTITY[k];
        return (
          <div key={k} className="flex items-center justify-between" data-testid={`image-${k}`}>
            <Label className="text-xs" title={`${r.title} Double-click to reset.`} onDoubleClick={() => setAdj({ [k]: IMAGE_IDENTITY[k] })}>
              {r.label}
            </Label>
            <div className="flex w-36 items-center gap-2">
              <Slider min={r.min} max={r.max} step={r.step} value={[adj[k]]} onValueChange={([v]) => setAdj({ [k]: Number(v.toFixed(3)) })} aria-label={r.label} />
              <span className={`w-9 text-right text-xs tabular-nums ${changed ? '' : 'text-muted-foreground'}`}>{show(k, adj[k])}</span>
            </div>
          </div>
        );
      })}
      <Button size="sm" variant="ghost" className="h-7 self-end text-xs" disabled={identity} onClick={() => setAdj(IMAGE_IDENTITY)} data-testid="image-reset">
        <RotateCcw className="size-3.5" /> Reset
      </Button>
    </SidebarCollapsibleSection>
  );
}
