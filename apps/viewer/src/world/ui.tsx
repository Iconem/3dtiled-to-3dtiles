/** The page's controls: shadcn's look on Base UI, sized for a finger under a coarse pointer. */
import { Check, ChevronDown } from 'lucide-react';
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
