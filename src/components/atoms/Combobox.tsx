"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { Input, type ControlVariantProps } from "@/components/atoms/Input";
import {
  dropdownFocus,
  inScrollX,
  OptionList,
  useDropdown,
  useTouch,
  type Option,
} from "@/components/atoms/Select";
import { cn } from "@/lib/utils";

export type AddChoice = {
  label: string;
  onAdd: (typed: string, field: HTMLInputElement | null) => void;
};

/**
 * A text field with suggestions: any typed text stands, and `options` are offered in a
 * list under it (an option's `value` is the text it types; a `label` that differs is
 * shown beside it and is searched too). A click or an arrow key lists them all; typing narrows the list to the
 * ones that hold the typed text, shown strong in each. `onChange` gets the text, typed
 * or picked. To pick from a fixed list only, use `Select`; from a list that grows,
 * `SearchSelect`.
 *
 * `strict`: still typed and searched, but only an option stands. On blur, text that is an
 * option's `value` (case and outer spaces aside) becomes that value; any other is cleared.
 *
 * `add`: a last row under the suggestions, there whatever is typed, that calls `onAdd` with the
 * text and the field, for a form that creates a new choice. ArrowUp goes straight to it from
 * the top of the list.
 *
 * `onPick` gets a suggestion picked from the list in place of `onChange`, for a caller that
 * tells a pick from typed text.
 *
 * `history`: the options are what was typed before, found as in a search box: no list on a
 * click and no chevron, only the ones that hold the typed text. With `onForget` each row has a
 * 「✕」 (Shift+Delete on the highlighted one) that takes it out.
 *
 * Keyboard: arrows move, Enter picks the highlighted suggestion, Escape closes the list.
 *
 * On a touch screen the first tap lists the options without the on-screen keyboard: the
 * keyboard coming up moves the page under the list as it opens. A tap on the field while
 * the list is open brings the keyboard, to type. A pick, or a tap anywhere else, closes
 * the list and leaves the field.
 */
export function Combobox({
  options,
  value,
  onChange,
  onPick = onChange,
  strict,
  add,
  history,
  onForget,
  className,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange"> &
  ControlVariantProps & {
    options: Option[];
    value: string;
    onChange: (value: string) => void;
    onPick?: (value: string) => void;
    strict?: boolean;
    add?: AddChoice;
    history?: boolean;
    onForget?: (value: string) => void;
  }) {
  const id = useId();
  const control = useRef<HTMLInputElement>(null);
  /** `null` while the list is closed. `active` is -1 until an arrow or the pointer picks
   *  a row; `narrow` once the text was typed since the list opened. */
  const [list, setList] = useState<{ active: number; narrow: boolean } | null>(
    null,
  );
  const text = value.trim().toLowerCase();
  const found =
    (list?.narrow || history) && text
      ? options.filter((option) =>
          [option.value, option.label ?? ""].some((s) =>
            s.toLowerCase().includes(text),
          ),
        )
      : history
        ? []
        : options;
  const shown = add ? [...found, { value: add.label }] : found;
  const open = list !== null && shown.length > 0;
  /** On touch: the field is being focused again to bring up the keyboard. */
  const refocus = useRef(false);
  const touch = useTouch();
  /** The field is in a `ScrollX`, as of its last focus: the list opens only on a focused field. */
  const [boxed, setBoxed] = useState(false);
  // A press anywhere else closes the list and leaves the field: iOS keeps a text field in
  // focus when a tap lands on nothing that takes focus. Also while no option matches.
  const popup = useDropdown(
    open,
    control,
    () => control.current?.blur(),
    list !== null,
  );

  // The keyboard put away with the list still open leaves the field focused: the next tap
  // must bring the keyboard back the way the second tap does, or iOS pans the page under
  // the list as it comes up.
  const listed = list !== null;
  useEffect(() => {
    const view = window.visualViewport;
    if (!listed || !touch || !view || history) return;
    const keyboard = () => window.innerHeight - view.height > 120;
    let up = keyboard();
    const onResize = () => {
      const now = keyboard();
      const el = control.current;
      if (up && !now && el && document.activeElement === el)
        el.inputMode = "none";
      up = now;
    };
    view.addEventListener("resize", onResize);
    return () => view.removeEventListener("resize", onResize);
  }, [listed, touch, history]);

  const choose = (index: number) => {
    // On touch a pick ends the field: no keyboard comes up after it. Blur first: the
    // blur's own fix-up of the text must not land after the pick.
    if (matchMedia("(pointer: coarse)").matches) control.current?.blur();
    setList(null);
    if (add && index === found.length)
      return add.onAdd(value.trim(), control.current);
    if (shown[index]) onPick(shown[index].value);
  };

  const forget = (option: string) => {
    setList({ active: -1, narrow: true });
    onForget?.(option);
  };

  return (
    // The `form` variant's top margin is the wrapper's; the other variants have none.
    <span
      className={cn(
        "relative block",
        (props.variant ?? "form") === "form" && "mt-2",
      )}
      // On the wrapper: a caller's `onFocus` goes to the field and would replace one there.
      onFocus={(event) => setBoxed(inScrollX(event.currentTarget))}
    >
      <Input
        ref={control}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={
          open && list.active >= 0 ? `${id}-${list.active}` : undefined
        }
        autoComplete="off"
        value={value}
        className={cn(
          "mt-0",
          !history && "pr-10",
          props.variant !== "paper" && dropdownFocus,
          className,
        )}
        onChange={(event) => {
          onChange(event.target.value);
          setList({ active: -1, narrow: true });
        }}
        onPointerDown={(event) => {
          // A tap that focuses the field lists the options, with no keyboard yet.
          if (
            !history &&
            event.pointerType === "touch" &&
            document.activeElement !== control.current
          )
            event.currentTarget.inputMode = "none";
        }}
        // Not on focus: a Dialog focuses its first field as it opens.
        onClick={(event) => {
          if (history) return;
          const el = event.currentTarget;
          if (list && el.inputMode === "none") {
            // A second tap types: iOS shows the keyboard only for a focus in the tap.
            el.inputMode = props.inputMode ?? "text";
            refocus.current = true;
            el.blur();
            el.focus();
            refocus.current = false;
            return;
          }
          setList(list ?? { active: -1, narrow: false });
        }}
        onBlur={() => {
          if (refocus.current) return;
          setList(null);
          if (!strict) return;
          const match =
            options.find((o) => o.value.trim().toLowerCase() === text)?.value ??
            "";
          if (match !== value) onChange(match);
        }}
        onKeyDown={(event) => {
          const { key } = event;
          if (key === "ArrowDown" || key === "ArrowUp") {
            if (!shown.length) return;
            event.preventDefault();
            const step = key === "ArrowDown" ? 1 : -1;
            if (add && step < 0 && (!open || list.active <= 0))
              return setList({
                active: shown.length - 1,
                narrow: !!list?.narrow,
              });
            setList(
              open
                ? {
                    ...list,
                    active: Math.max(
                      0,
                      Math.min(shown.length - 1, list.active + step),
                    ),
                  }
                : { active: 0, narrow: false },
            );
          } else if (
            key === "Delete" &&
            event.shiftKey &&
            onForget &&
            open &&
            found[list.active]
          ) {
            event.preventDefault();
            forget(found[list.active].value);
          } else if (key === "Enter" && open && list.active >= 0) {
            // Otherwise Enter is the form's, as in any text field.
            event.preventDefault();
            choose(list.active);
          } else if (key === "Escape" && open) {
            // Inside a Dialog, Escape closes the list and leaves the form open.
            event.preventDefault();
            event.stopPropagation();
            setList(null);
          }
        }}
        {...props}
      />
      {!history && (
        <ChevronDown
          size={16}
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-text-secondary transition-transform duration-(--motion-base) ease-(--ease-enter)",
            open && "rotate-180",
          )}
        />
      )}
      {open && (
        <OptionList
          id={id}
          ref={popup}
          // The text that a pick types is the row; a label that differs (a SKU) sits beside it.
          options={shown.map(({ value, label, detail }) => ({
            value,
            detail,
            hint: label === value ? undefined : label,
          }))}
          value={value}
          active={list.active}
          mark={list.narrow || history ? value.trim() : ""}
          inline={touch && !boxed}
          onActive={(active) => setList({ ...list, active })}
          onChoose={choose}
          onRemove={onForget && forget}
        />
      )}
    </span>
  );
}

/**
 * A `Select` that is searched, for a list that grows (lots, materials, products): the same
 * `options`, `value` and `onChange` (an option's `value`, never the typed text). Typing
 * narrows the list by label and hint; only a pick, or a typed label on leaving the field,
 * changes the value; any other text is dropped then. The option whose value is `""` is the
 * an explicit empty choice (e.g. unspecified); clearing the text chooses it, as its row does.
 */
export function SearchSelect({
  options,
  value,
  onChange,
  placeholder,
  ...props
}: Omit<ComponentProps<typeof Combobox>, "strict" | "onPick" | "add">) {
  /** The text being typed; `null` while the field reads the chosen option. */
  const [typed, setTyped] = useState<string | null>(null);
  const labelOf = (option: Option) => option.label ?? option.value;
  const none = options.find((option) => option.value === "");
  const chosen = value && options.find((option) => option.value === value);
  const commit = (text: string) => {
    const key = text.trim().toLowerCase();
    const hit = key
      ? options.find((option) => labelOf(option).trim().toLowerCase() === key)
      : none;
    setTyped(null);
    if (hit && hit.value !== value) onChange(hit.value);
  };
  return (
    <span
      className="contents"
      onBlur={() => typed !== null && commit(typed)}
      onKeyDown={(event) => {
        // Enter with no row picked: commit the typed text, rather than submit the old value.
        if (event.key !== "Enter" || event.defaultPrevented || typed === null)
          return;
        event.preventDefault();
        commit(typed);
      }}
    >
      <Combobox
        {...props}
        data-value={value}
        placeholder={placeholder ?? (none && labelOf(none))}
        // ponytail: a row is its label, so two options of one label read as one; give the
        // rows their own keys if a list ever holds such a pair.
        options={options.map((option) => ({
          value: labelOf(option),
          label: option.hint,
        }))}
        value={typed ?? (chosen ? labelOf(chosen) : value)}
        // A click on a chosen field types over it.
        onFocus={(event) => event.target.select()}
        onChange={setTyped}
        onPick={commit}
      />
    </span>
  );
}
