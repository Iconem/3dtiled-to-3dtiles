/** The page's controls: shadcn's look on Base UI, sized for a finger under a coarse pointer. */
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Drawer } from '@base-ui/react/drawer';
import { Select } from '@base-ui/react/select';
import { Toggle } from '@base-ui/react/toggle';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { cn } from '@/lib/utils';

export interface Option<T extends string> { value: T; label: string }

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Option<T>[]; onChange: (v: T) => void;
}) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => v[0] && onChange(v[0] as T)}
      className="grid w-full auto-cols-fr grid-flow-col rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <Toggle key={o.value} value={o.value}
          className={cn('h-7 rounded-md px-2 text-xs whitespace-nowrap text-muted-foreground outline-none transition-colors pointer-coarse:h-9 pointer-coarse:text-sm',
            'hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-pressed:bg-background data-pressed:font-medium data-pressed:text-foreground data-pressed:shadow-sm')}>
          {o.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Option<T>[]; onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground pointer-coarse:text-sm">{label}</span>
      <Select.Root items={options} value={value} onValueChange={(v) => v && onChange(v as T)}>
        <Select.Trigger aria-label={label}
          className="flex h-8 w-40 items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 text-xs outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10 pointer-coarse:w-48 pointer-coarse:text-sm">
          <Select.Value />
          <Select.Icon><ChevronDown className="size-4 text-muted-foreground" /></Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Positioner sideOffset={4} alignItemWithTrigger={false} className="z-50">
            <Select.Popup className="max-h-(--available-height) w-(--anchor-width) overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md outline-none">
              <Select.List>
                {options.map((o) => (
                  <Select.Item key={o.value} value={o.value}
                    className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs outline-none select-none data-highlighted:bg-accent pointer-coarse:py-2.5 pointer-coarse:text-sm">
                    <Select.ItemText>{o.label}</Select.ItemText>
                    <Select.ItemIndicator><Check className="size-3.5" /></Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.List>
            </Select.Popup>
          </Select.Positioner>
        </Select.Portal>
      </Select.Root>
    </div>
  );
}

const NARROW = matchMedia('(max-width: 767px)');
/** Whether the page is laid out for a phone: the sheet instead of the side panel. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(NARROW.matches);
  useEffect(() => {
    const on = () => setNarrow(NARROW.matches);
    NARROW.addEventListener('change', on);
    return () => NARROW.removeEventListener('change', on);
  }, []);
  return narrow;
}

/**
 * A bottom sheet that never closes: it rests with `peek` in sight, and is dragged up (from anywhere on it) to the rest.
 * The map behind stays live. Its two heights are measured, so a longer credit line or another font still fits.
 */
export function Sheet({ label, open, onOpenChange, peek, onPeek, children }: {
  label: string; open: boolean; onOpenChange: (open: boolean) => void; peek: ReactNode; onPeek: (height: number) => void; children: ReactNode;
}) {
  // state, not refs: the drawer's portal mounts them after this component's first effect has run
  const [top, setTop] = useState<HTMLDivElement | null>(null), [all, setAll] = useState<HTMLDivElement | null>(null);
  const [heights, setHeights] = useState<[number, number]>([112, 400]);
  useLayoutEffect(() => {
    if (!top || !all) return;
    const measure = () => {
      const pad = parseFloat(getComputedStyle(all).paddingBottom);
      const low = Math.round(top.offsetHeight + pad), high = Math.min(all.offsetHeight, Math.round(innerHeight * 0.85));
      setHeights((h) => (h[0] === low && h[1] === high ? h : [low, high]));
      onPeek(low);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(top);
    ro.observe(all);
    addEventListener('resize', measure);
    return () => { ro.disconnect(); removeEventListener('resize', measure); };
  }, [top, all, onPeek]);
  const [low, high] = heights;
  return (
    <Drawer.Root open modal={false} disablePointerDismissal swipeDirection="down" snapPoints={[low, high]} snapPoint={open ? high : low}
      onSnapPointChange={(p) => onOpenChange(p === high)} onOpenChange={(_, details) => { details.cancel(); onOpenChange(false); }}>
      <Drawer.Portal>
        <Drawer.Viewport className="pointer-events-none fixed inset-0 z-20 flex items-end">
          <Drawer.Popup aria-label={label} initialFocus={false} style={{ height: high }}
            className="pointer-events-auto w-full touch-none overflow-hidden rounded-t-2xl border-t bg-background shadow-[0_-4px_24px_rgb(0_0_0/0.25)] outline-none transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] [transform:translateY(calc(var(--drawer-snap-point-offset)+var(--drawer-swipe-movement-y)))] data-swiping:select-none data-swiping:duration-0 motion-reduce:duration-0">
            <div ref={setAll} className="flex flex-col gap-3 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div ref={setTop} className="flex flex-col gap-2.5">
                <button type="button" aria-expanded={open} aria-label={open ? 'Hide the controls' : 'Show the controls'} onClick={() => onOpenChange(!open)}
                  className="-mx-3 flex h-6 items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                  <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
                </button>
                {peek}
              </div>
              <div className="flex flex-col gap-3" inert={!open}>{children}</div>
            </div>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
