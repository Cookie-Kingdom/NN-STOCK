"use client";

import { useEffect, useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A table's sideways scroll. iOS shows no scrollbar, so the edge a table runs on past fades
 * out (`data-more-start` / `data-more-end`, kept by a scroll listener) and comes back sharp
 * once it is scrolled to. A mask, not a coloured overlay: it fades into whatever is behind,
 * in either theme, and nothing moves, so reduced motion needs nothing.
 *
 * The box also clips what runs out below it, so it is marked `data-scroll-x`: a dropdown
 * in it puts its list in the top layer, even on a touch screen (`inScrollX`).
 */
export function ScrollX({ className, ...props }: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      el.toggleAttribute("data-more-start", el.scrollLeft > 1);
      el.toggleAttribute(
        "data-more-end",
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      );
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // The box or the table changing width (a resize, rows coming in).
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  return (
    <div
      ref={ref}
      data-scroll-x
      className={cn(
        "overflow-x-auto [--fade-end:0px] [--fade-start:0px] data-more-end:[--fade-end:2.5rem] data-more-start:[--fade-start:2.5rem] [&[data-more-end],&[data-more-start]]:[mask-image:linear-gradient(to_right,transparent,#000_var(--fade-start),#000_calc(100%-var(--fade-end)),transparent)]",
        className,
      )}
      {...props}
    />
  );
}
