"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { IconButton } from "@/components/atoms/IconButton";
import {
  controlVariants,
  type ControlVariantProps,
} from "@/components/atoms/Input";
import { cn } from "@/lib/utils";

/** One choice of a `Select` or a `Combobox`; `label` is what is shown, the value when left
 *  out. `hint` is a quiet second text at the end of its row, e.g. a SKU; `detail` a
 *  second line under the label. */
export type Option = {
  value: string;
  label?: string;
  hint?: string;
  detail?: string;
};

const labelOf = (option: Option) => option.label ?? option.value;

const coarse = "(pointer: coarse)";
/** True on a touch screen (phone, iPad): there a dropdown's list sits in the page under
 *  its box, unless the box is in a `ScrollX` (see `inScrollX`). False on the server. */
export const useTouch = () =>
  useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(coarse);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(coarse).matches,
    () => false,
  );

/** True when `el` is in a `ScrollX`: its sideways scroll also clips what runs out below
 *  it, so a list there goes in the top layer, even on a touch screen. Read as the list
 *  opens, never during a render. */
export const inScrollX = (el: Element | null) =>
  !!el?.closest("[data-scroll-x]");

/** The focused and the open look of a dropdown: the accent border inside a soft halo. */
export const dropdownFocus =
  "focus:border-accent focus:outline-3 focus:outline-offset-0 focus:outline-accent/20 aria-expanded:border-accent aria-expanded:outline-3 aria-expanded:outline-offset-0 aria-expanded:outline-accent/20";

/**
 * Shows the list of an open dropdown in the top layer (so a dialog never clips it) and
 * keeps it under its `anchor`, or above it when there is more room there. On a touch
 * screen the list is not in the top layer: it sits in the page right under the box (see
 * `OptionList`'s `inline`), so a scroll or the keyboard moves both as one; in a `ScrollX`
 * it is in the top layer all the same, as the table box would clip it. A press
 * anywhere but the anchor and the list calls `onAway`: iOS focuses no button on a tap,
 * so a blur alone never closes a `Select` there. Returns the ref of the list.
 */
export function useDropdown(
  open: boolean,
  anchor: RefObject<HTMLElement | null>,
  onAway: () => void,
  /** When `onAway` is listened for, if not only while the list is shown. */
  watch = open,
) {
  const list = useRef<HTMLDivElement>(null);
  const away = useRef(onAway);
  useLayoutEffect(() => {
    away.current = onAway;
  });
  useEffect(() => {
    if (!watch) return;
    const press = (event: Event) => {
      const at = event.target as Node;
      if (!anchor.current?.contains(at) && !list.current?.contains(at))
        away.current();
    };
    // touchstart too: a real iPhone or iPad does not always send pointerdown up to the document.
    const opts = { capture: true, passive: true };
    document.addEventListener("pointerdown", press, opts);
    document.addEventListener("touchstart", press, opts);
    return () => {
      document.removeEventListener("pointerdown", press, opts);
      document.removeEventListener("touchstart", press, opts);
    };
  }, [watch, anchor]);
  /** An inline list has been brought into view since it opened. */
  const seen = useRef(false);
  // No dependency list: the list is placed again after every render while it is open,
  // because typing in a Combobox changes its height.
  useLayoutEffect(() => {
    const el = list.current;
    const control = anchor.current;
    if (!open || !el || !control) {
      seen.current = false;
      return;
    }
    // Once per render (the active row moved), never on a scroll; inside the list only:
    // scrollIntoView would also scroll the page under an inline list.
    const row = el.querySelector<HTMLElement>("[data-active]");
    if (row && row.offsetTop < el.scrollTop) el.scrollTop = row.offsetTop;
    else if (
      row &&
      row.offsetTop + row.offsetHeight > el.scrollTop + el.clientHeight
    )
      el.scrollTop = row.offsetTop + row.offsetHeight - el.clientHeight;
    if (!el.popover) {
      // Once as it opens: what scrolls it (a form's body, the page) moves the whole list
      // into view, clear of the form's action row below it.
      if (!seen.current) el.scrollIntoView({ block: "nearest" });
      seen.current = true;
      return;
    }
    if (!el.matches(":popover-open")) el.showPopover();
    const place = () => {
      const box = control.getBoundingClientRect();
      // The part of the page on screen: on iOS the keyboard shrinks and pans the visual
      // viewport, while the rects and `fixed` stay in the layout viewport.
      const view = window.visualViewport;
      const viewTop = view?.offsetTop ?? 0;
      const viewBottom = viewTop + (view?.height ?? window.innerHeight);
      const gap = 6;
      const below = viewBottom - box.bottom - gap - 12;
      const above = box.top - viewTop - gap - 12;
      el.style.minWidth = `${box.width}px`;
      // scrollHeight is the whole list whatever its max-height: lifting the max-height to
      // measure would throw the list's own scroll back to the top.
      const need = Math.min(el.scrollHeight, 220);
      const up = below < need && above > below;
      el.style.maxHeight = `${Math.max(Math.min(up ? above : below, 336), 96)}px`;
      el.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - el.offsetWidth - 8))}px`;
      // `top` either way: `bottom` would be measured from the layout viewport, which the
      // iOS keyboard does not shrink.
      el.style.top = `${up ? Math.max(viewTop + 8, box.top - gap - el.offsetHeight) : box.bottom + gap}px`;
    };
    place();
    const onScroll = (event: Event) => event.target !== el && place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", onScroll, true);
    // iOS opens and closes the keyboard without a window resize.
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  });
  return list;
}

/**
 * The list of an open dropdown: one row per option, the chosen one in the accent colour
 * with a check, the `active` one (under the pointer or the arrow keys) tinted. Focus
 * stays on the control, which names the active row with `aria-activedescendant`
 * (`${id}-${index}`). `mark` is the typed text, shown strong inside each label.
 */
export function OptionList({
  id,
  ref,
  options,
  value,
  active,
  mark = "",
  inline = false,
  onActive,
  onChoose,
  onRemove,
}: {
  id: string;
  ref: RefObject<HTMLDivElement | null>;
  options: Option[];
  value: string;
  active: number;
  mark?: string;
  /** In the page under the control, in place of the top layer: the control's wrapper
   *  is `relative`. A touch screen's, at one height: as it opens, its scroll box brings
   *  it into view (`useDropdown`); not in a `ScrollX`, which would clip it. */
  inline?: boolean;
  onActive: (index: number) => void;
  onChoose: (index: number) => void;
  /** Each row ends with a 「✕」 that takes its option out of the list. */
  onRemove?: (value: string) => void;
}) {
  return (
    <div
      ref={ref}
      id={id}
      role="listbox"
      popover={inline ? undefined : "manual"}
      className={cn(
        inline
          ? "absolute top-full left-0 z-50 mt-1.5 max-h-84 min-w-full"
          : "fixed inset-auto m-0",
        "w-max max-w-[calc(100vw-1rem)] animate-fade-in [scrollbar-width:thin] [scrollbar-color:var(--color-border-strong)_transparent] overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1.5 text-left font-normal text-popover-foreground shadow-lg",
      )}
      // Focus stays on the control: a blur is what closes the list.
      onMouseDown={(event) => event.preventDefault()}
      // Inside a `<label>`, a click would go on to press the control again.
      onClick={(event) => event.preventDefault()}
    >
      {options.map((option, index) => {
        const label = labelOf(option);
        const at = mark ? label.toLowerCase().indexOf(mark.toLowerCase()) : -1;
        const chosen = option.value === value;
        return (
          <div
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={chosen}
            data-active={index === active || undefined}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-body-sm max-md:text-body pointer-coarse:text-body data-active:bg-accent-subtle",
              chosen && "font-medium text-accent",
            )}
            onMouseMove={() => index !== active && onActive(index)}
            onClick={() => onChoose(index)}
          >
            <span className="min-w-0">
              {at < 0 ? (
                <span>{label}</span>
              ) : (
                <span className={cn(!chosen && "text-text-secondary")}>
                  {label.slice(0, at)}
                  <span className="font-medium text-text-primary">
                    {label.slice(at, at + mark.length)}
                  </span>
                  {label.slice(at + mark.length)}
                </span>
              )}
              {option.detail && (
                <span className="block max-w-80 truncate text-caption font-normal text-text-secondary">
                  {option.detail}
                </span>
              )}
            </span>
            {option.hint && (
              <span className="ml-auto shrink-0 text-caption font-normal text-text-secondary tabular-nums">
                {option.hint}
              </span>
            )}
            {chosen && <Check size={16} aria-hidden className="shrink-0" />}
            {onRemove && (
              <IconButton
                size="sm"
                tone="danger"
                tabIndex={-1}
                label={`ลบ ${label} จากรายการที่จำไว้`}
                icon={<X size={16} />}
                className="-my-1"
                onClick={(event) => {
                  event.stopPropagation();
                  event.preventDefault();
                  onRemove(option.value);
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * A dropdown to pick one of `options`, sharing Input's variants so it lines up with a
 * text field on the same row. `onChange` gets the chosen value. The option whose value
 * is `""` is a real choice (e.g. all rows); `placeholder` only labels an empty field. For a field that also
 * takes typed text, use `Combobox`.
 *
 * Keyboard: Enter, Space or an arrow opens the list; arrows, Home and End move; Enter
 * picks; Escape closes; typing the start of a label jumps to it.
 */
export function Select({
  variant,
  className,
  options,
  placeholder,
  value,
  onChange,
  ...props
}: Omit<ComponentProps<"button">, "value" | "onChange" | "children"> &
  ControlVariantProps & {
    options: Option[];
    placeholder?: string;
    value: string;
    onChange: (value: string) => void;
  }) {
  const id = useId();
  const control = useRef<HTMLButtonElement>(null);
  /** The row under the pointer or the arrow keys; `null` while the list is closed. */
  const [active, setActive] = useState<number | null>(null);
  const typed = useRef({ text: "", at: 0 });
  const open = active !== null && options.length > 0;
  const touch = useTouch();
  /** The control is in a `ScrollX`, as of the last time the list opened. */
  const [boxed, setBoxed] = useState(false);
  const list = useDropdown(open, control, () => setActive(null));
  const chosen = options.findIndex((option) => option.value === value);
  const show = () => {
    setBoxed(inScrollX(control.current));
    setActive(Math.max(chosen, 0));
  };
  const choose = (index: number) => {
    setActive(null);
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event;
    const last = options.length - 1;
    if (key === "Escape") {
      if (!open) return;
      // Inside a Dialog, Escape closes the list and leaves the form open.
      event.preventDefault();
      event.stopPropagation();
      setActive(null);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else show();
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      if (!open) show();
      else
        setActive(
          Math.max(0, Math.min(last, active + (key === "ArrowDown" ? 1 : -1))),
        );
    } else if (open && (key === "Home" || key === "End")) {
      event.preventDefault();
      setActive(key === "Home" ? 0 : last);
    } else if (
      key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const fresh = event.timeStamp - typed.current.at > 600;
      const text = (fresh ? "" : typed.current.text) + key.toLowerCase();
      typed.current = { text, at: event.timeStamp };
      const hit = options.findIndex((option) =>
        labelOf(option).toLowerCase().startsWith(text),
      );
      if (hit < 0) return;
      if (open) setActive(hit);
      else choose(hit);
    }
  };

  return (
    // The `form` variant's top margin is the wrapper's, as in a Combobox.
    <span
      className={cn(
        "relative",
        variant === "filter" ? "inline-flex" : "block",
        (variant ?? "form") === "form" && "mt-2",
      )}
    >
      <button
        ref={control}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        data-value={value}
        className={cn(
          controlVariants({ variant }),
          "group/select mt-0 flex cursor-pointer items-center justify-between gap-2 text-left",
          variant === "filter" && "inline-flex",
          dropdownFocus,
          !value && "text-text-secondary",
          className,
        )}
        onClick={() => (open ? setActive(null) : show())}
        onKeyDown={onKeyDown}
        // Firefox presses a button on the keyup of Space.
        onKeyUp={(event) => event.key === " " && event.preventDefault()}
        onBlur={() => setActive(null)}
        {...props}
      >
        <span className="min-w-0 truncate">
          {chosen < 0 ? value || placeholder : labelOf(options[chosen])}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className="shrink-0 text-text-secondary transition-transform duration-(--motion-base) ease-(--ease-enter) group-aria-expanded/select:rotate-180"
        />
      </button>
      {open && (
        <OptionList
          id={id}
          ref={list}
          options={options}
          value={value}
          active={active}
          inline={touch && !boxed}
          onActive={setActive}
          onChoose={choose}
        />
      )}
    </span>
  );
}
