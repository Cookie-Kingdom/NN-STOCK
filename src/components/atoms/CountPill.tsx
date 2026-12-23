import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Count of things not recorded yet, in red so it stands out. It uses the `destructive`
 * pair (light: red-600 on white, 4.8:1; dark: coral on charcoal-950), whose text colour is
 * made for that fill, and the number still carries the meaning. It sits on the corner of a
 * (relatively positioned) icon button. Render it only when the count is above zero; a pill
 * reading 0 is noise.
 */
export function CountPill({ className, ...props }: ComponentProps<"span">) {
  return (
    <span
      className={cn(
        "absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-surface bg-destructive px-1 text-caption leading-none font-bold text-destructive-foreground tabular-nums",
        className,
      )}
      {...props}
    />
  );
}
