import type { ComponentProps, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-fast) ease-(--ease-standard) outline-none [--button-color:var(--color-accent)] [--button-hover:var(--color-accent-hover)] [--button-subtle:var(--color-accent-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring not-disabled:not-aria-disabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** `.primary` */
        primary:
          "gap-2 rounded-md border border-(--button-color) bg-(--button-color) text-body font-medium text-accent-fg hover:bg-(--button-hover) disabled:hover:bg-(--button-color)",
        /** A soft tint keeps secondary actions below solid primary actions. */
        secondary:
          "gap-2 rounded-md border border-(--button-color)/25 bg-(--button-subtle) text-body font-medium text-(--button-color) hover:bg-(--button-color)/15 disabled:hover:bg-(--button-subtle)",
        /** `.danger-button` */
        danger:
          "gap-2 rounded-md border border-danger/30 bg-danger-subtle text-body font-medium text-danger-strong hover:bg-danger/10",
        /** `.table-action` */
        table:
          "min-w-22 gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-body-sm text-(--button-color) hover:bg-surface-sunken",
        /** `.secondary.table-action` — the table look keeps `.secondary`'s 44px height and weight */
        "table-secondary":
          "min-h-11 min-w-22 gap-1.5 rounded-md border border-border bg-bg px-3 py-1.5 text-body-sm font-medium text-(--button-color) hover:bg-surface-sunken",
        /** `.text-button`: a small bordered button, never bare text. */
        text: "min-h-9 gap-1 rounded-md border border-(--button-color)/25 bg-(--button-subtle) px-3 py-1.5 text-body-sm font-medium text-(--button-color) hover:bg-(--button-color)/15",
        /** A bordered button too; the colour can be overridden (e.g. a red 「ลบ」). */
        link: "min-h-9 gap-1 rounded-md border border-current/25 px-3 py-1.5 text-(--button-color) hover:bg-surface-sunken hover:text-(--button-hover)",
      },
      tone: {
        accent: "",
        success:
          "[--button-color:var(--color-success-strong)] [--button-hover:var(--color-success-strong)] [--button-subtle:var(--color-success-subtle)]",
        danger:
          "[--button-color:var(--color-danger-strong)] [--button-hover:var(--color-danger-strong)] [--button-subtle:var(--color-danger-subtle)]",
      },
      size: {
        /** `.primary` / `.secondary` default: 44px */
        md: "min-h-11 px-4 py-2.5",
        /** `.inline-table-action .primary|.secondary`: 36px, 44px under a finger */
        sm: "min-h-9 px-3 py-2 pointer-coarse:min-h-11",
        /** `.next-action .primary`: 48px */
        lg: "min-h-12 px-4 py-2.5",
        /** no box — for table / text / link variants; still 44px tall under a finger */
        inline: "pointer-coarse:min-h-11 pointer-coarse:min-w-11",
      },
    },
  },
);

type ButtonVariant = NonNullable<
  VariantProps<typeof buttonVariants>["variant"]
>;

const boxedVariants: ButtonVariant[] = ["primary", "secondary", "danger"];

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    /** Rendered before children at 16px unless the icon sets its own `size-*` class. */
    icon?: ReactNode;
  };

/**
 * `tone` expresses meaning (accent: general, success: confirm, danger: cancel);
 * `variant="primary"` gives an action solid emphasis independently of its meaning.
 * The only button in the app. `variant` picks the look: `primary`, `secondary` and
 * `danger` are boxed and default to a 44px touch target, while `table`, `text` and
 * `link` sit inline in a table row or a sentence. `size` overrides the height
 * and `icon` renders a 16px glyph before the label.
 */
export function Button({
  className,
  variant = "secondary",
  size,
  tone = "accent",
  icon,
  type,
  children,
  ...props
}: ButtonProps) {
  const resolvedSize =
    size ?? (boxedVariants.includes(variant ?? "secondary") ? "md" : "inline");
  return (
    <button
      type={type ?? "button"}
      className={cn(
        buttonVariants({ variant, tone, size: resolvedSize }),
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}
