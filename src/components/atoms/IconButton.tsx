import type { ComponentProps, ReactNode } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const iconButtonVariants = cva(
  "grid shrink-0 cursor-pointer place-items-center rounded-md transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-fast) ease-(--ease-standard) outline-none hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring not-disabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40",
  {
    variants: {
      tone: {
        accent: "text-accent",
        success: "text-success-strong hover:bg-success-subtle",
        danger: "text-danger-strong hover:bg-danger-subtle",
      },
      size: {
        /** `.icon-button`: 44px touch target */
        md: "min-h-11 min-w-11",
        /** `.sidebar-account .icon-button`: 34px, muted; 44px under a finger */
        sm: "min-h-8.5 min-w-8.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: { size: "md" },
  },
);

type IconButtonProps = Omit<ComponentProps<"button">, "children"> &
  VariantProps<typeof iconButtonVariants> & {
    /** Required accessible name — becomes `aria-label` and `title`. */
    label: string;
    icon: ReactNode;
  };

/**
 * Icon-only button with a 44px touch target (34px for `sm`, used in the sidebar).
 * `label` is required and becomes both `aria-label` and the hover `title`, so the
 * action keeps a name even though nothing visible says what it does.
 */
export function IconButton({
  label,
  icon,
  size,
  tone = "accent",
  className,
  type = "button",
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(iconButtonVariants({ size, tone }), className)}
      {...props}
    >
      {icon}
    </button>
  );
}
