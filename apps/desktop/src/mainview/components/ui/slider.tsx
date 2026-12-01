import { Slider as SliderPrimitive } from "@base-ui/react/slider"
import { cn } from "@/lib/utils"

/** One thumb on a track (shadcn's Slider on Base UI), with an optional tick per step below the track. */
function Slider({ className, ticks, min = 0, max = 100, ...props }: SliderPrimitive.Root.Props<number> & { ticks?: number[] }) {
  return (
    <SliderPrimitive.Root data-slot="slider" className={cn("w-full", className)} min={min} max={max} {...props}>
      <SliderPrimitive.Control className="relative flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.Track data-slot="slider-track" className="relative h-1 w-full grow rounded-full bg-muted">
          <SliderPrimitive.Indicator data-slot="slider-range" className="h-full rounded-full bg-primary" />
          {ticks?.map((t) => (
            <span key={t} aria-hidden className="pointer-events-none absolute top-2 h-1.5 w-px -translate-x-1/2 bg-border"
              style={{ left: `${((t - min) / Math.max(1, max - min)) * 100}%` }} />
          ))}
          <SliderPrimitive.Thumb data-slot="slider-thumb" className="block size-3.5 shrink-0 rounded-full border border-primary bg-background shadow-sm ring-ring/50 transition-[color,box-shadow] select-none hover:ring-3 focus-visible:ring-3 focus-visible:outline-hidden" />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  )
}

export { Slider }
