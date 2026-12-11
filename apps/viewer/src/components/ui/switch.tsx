import * as React from 'react';
import { cn } from '@/lib/utils';

// shadcn's Switch look, on a plain button with role="switch" (no Radix switch package in this app).
function Switch({ className, checked, onCheckedChange, disabled, ...props }: Omit<React.ComponentProps<'button'>, 'onChange'> & {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-slot="switch"
      data-state={checked ? 'checked' : 'unchecked'}
      disabled={disabled}
      onClick={() => onCheckedChange?.(!checked)}
      className={cn(
        'peer inline-flex h-[1.15rem] w-8 shrink-0 items-center rounded-full border border-transparent shadow-xs outline-none transition-colors',
        'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-input dark:bg-input/80',
        className,
      )}
      {...props}
    >
      <span
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block size-4 rounded-full bg-background ring-0 transition-transform',
          checked ? 'translate-x-[calc(100%-2px)] dark:bg-primary-foreground' : 'translate-x-0 dark:bg-foreground',
        )}
      />
    </button>
  );
}

export { Switch };
