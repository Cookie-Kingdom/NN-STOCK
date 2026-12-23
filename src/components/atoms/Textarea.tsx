import type { ComponentProps } from "react";
import {
  controlVariants,
  type ControlVariantProps,
} from "@/components/atoms/Input";
import { cn } from "@/lib/utils";

/**
 * Multi-line control, sharing Input's variants so a note and a field match. It stays
 * vertically resizable, never less than two lines high.
 */
export function Textarea({
  variant,
  className,
  ...props
}: ComponentProps<"textarea"> & ControlVariantProps) {
  return (
    <textarea
      className={cn(
        controlVariants({ variant }),
        // Two lines, the padding and the border.
        "min-h-[calc(2lh+1.375rem)] resize-y",
        className,
      )}
      {...props}
    />
  );
}
