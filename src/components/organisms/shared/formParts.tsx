// What the note form (Composer) and the PO document share: fields laid out in named
// sections, the 「ตัวเลขสรุป」 figures, and the footer that counts what is still not jotted.
import { Children, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { Spinner } from "@/components/atoms/Spinner";
import { controlVariants } from "@/components/atoms/Input";
import { Caption } from "@/components/atoms/Text";
import { FormError } from "@/components/molecules/FormError";
import { FormGrid } from "@/components/molecules/FormGrid";
import { thaiDay } from "@/lib/format";
import type { Field } from "@/lib/forms";
import { missingText } from "@/lib/store";
import { cn } from "@/lib/utils";

/** A date as a dialog's subtitle says it, with its year. */
export const fullDay = (date: string) =>
  thaiDay(date, { day: "numeric", month: "short", year: "numeric" });

type Group = "when" | "detail" | "money" | "extra";
/** Which section a field sits in: its `group` (forms.ts) when it says, else a rule over the
 *  field itself. */
const groupOf = (f: Field): Group =>
  f.group
    ? f.group
    : f.key === "dispatchId"
      ? "when"
      : f.unit === "บาท" || f.key === "status" || f.key === "payer"
        ? "money"
        : f.more || f.type === "file" || f.type === "textarea"
          ? "extra"
          : "detail";

/** One section: a small heading (none on the first) over a stable grid, three columns from
 *  lg up, two when `narrow` (a narrow dialog or a half-width form), one on phones. `quiet` is
 *  the lighter look of the optional last section. */
export function Section({
  title,
  hint,
  quiet,
  narrow,
  children,
  below,
}: {
  title?: string;
  hint?: string;
  quiet?: boolean;
  narrow?: boolean;
  children: ReactNode;
  /** Fields one per row under the grid: the attachment and the note of 「เพิ่มเติม」. */
  below?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      {title && (
        <h3
          className={cn(
            "m-0 flex flex-wrap items-baseline gap-x-2 text-label text-text-secondary",
            quiet && "font-normal",
          )}
        >
          {title}
          {hint && <Caption className="font-normal">{hint}</Caption>}
        </h3>
      )}
      {Children.toArray(children).length > 0 && (
        <FormGrid
          data-cols={narrow ? 2 : 3}
          className={cn(
            "group/grid my-0 items-start gap-x-4 gap-y-3.5",
            !narrow && "lg:grid-cols-3",
          )}
        >
          {children}
        </FormGrid>
      )}
      {below && (
        <FormGrid data-cols={2} className="my-0 grid-cols-1 gap-y-3.5">
          {below}
        </FormGrid>
      )}
    </section>
  );
}

/** The fields of a form as sections: the date, lot and branch controls (`when`) and the
 *  details in one grid under no heading, then the money, and the optional fields under a
 *  quieter heading. `render` is told which field is the first one to type in. A form laid
 *  out as its paper (fields with a `section`) shows `when` under `whenTitle`, then each
 *  section in field order. */
export function FieldSections({
  whenTitle = "ข้อมูลเอกสาร",
  when,
  shown,
  narrow,
  render,
}: {
  whenTitle?: string;
  when: ReactNode;
  shown: Field[];
  narrow?: boolean;
  render: (f: Field, first: boolean) => ReactNode;
}) {
  // A form laid out as its paper (PO เนื้อ / PO รมควัน): its own titled sections, in field order.
  if (shown.some((f) => f.section)) {
    const titles = [...new Set(shown.map((f) => f.section ?? ""))];
    const firstField = shown[0];
    return (
      <>
        <Section title={whenTitle} narrow={narrow}>
          {when}
        </Section>
        {titles.map((title) => (
          <Section key={title} title={title} narrow={narrow}>
            {shown
              .filter((f) => (f.section ?? "") === title)
              .map((f) => render(f, f === firstField))}
          </Section>
        ))}
      </>
    );
  }
  const of = (group: Group) => shown.filter((f) => groupOf(f) === group);
  // The first field after the `when` controls, in the order the sections show them.
  const first = [...of("detail"), ...of("money"), ...of("extra")][0];
  const list = (group: Group) =>
    of(group)
      // A note (textarea) leads its section: two columns wide, beside the fields after it.
      .toSorted(
        (a, b) => Number(b.type === "textarea") - Number(a.type === "textarea"),
      )
      .map((f) => render(f, f === first));
  const extra = of("extra");
  // A form that places its fields itself (an expense): its 「เพิ่มเติม」 holds more than a file
  // and a note, so the short fields share the grid and the file and the note get a row each.
  const placed = shown.some((f) => f.group);
  const long = (f: Field) => f.type === "file" || f.type === "textarea";
  return (
    <>
      <Section narrow={narrow}>
        {when}
        {list("when")}
        {list("detail")}
      </Section>
      {of("money").length > 0 && (
        <Section title="เงิน" narrow={narrow}>
          {list("money")}
        </Section>
      )}
      {extra.length > 0 && (
        <Section
          quiet
          narrow={narrow}
          title={
            placed
              ? "เพิ่มเติม"
              : extra.some((f) => f.type === "file")
                ? "เอกสารแนบ และหมายเหตุ"
                : "ข้อมูลเพิ่มเติม และหมายเหตุ"
          }
          hint="ไม่บังคับ จดเพิ่มทีหลังได้"
          below={
            placed &&
            extra.some(long) &&
            extra
              .filter(long)
              .toSorted(
                (a, b) =>
                  Number(a.type === "textarea") - Number(b.type === "textarea"),
              )
              .map((f) => render(f, f === first))
          }
        >
          {placed
            ? extra.filter((f) => !long(f)).map((f) => render(f, f === first))
            : list("extra")}
        </Section>
      )}
    </>
  );
}

/** A locked form's fieldset (`disabled`): its fields read as plain values in their boxes,
 *  not greyed out, and a picker shows no arrow it would open with. */
export const lockedFields =
  "[&_:is(input,textarea,[role=combobox],[aria-haspopup=dialog]):disabled]:cursor-default [&_:is([role=combobox],[aria-haspopup=dialog]):disabled_svg]:hidden [&_[role=combobox]:disabled~svg]:hidden";

/** A locked field's value: a grey box the size of the control, plain text, so a click puts
 *  no caret in it but a drag selects the text to copy. Empty shows a dash. An `<output>`, so
 *  the `<label>` of the `FormField` around it names it; not a live region. */
export function LockedValue({
  children,
  rows,
  file,
}: {
  children: ReactNode;
  /** A note: as tall as its `Textarea` of this many rows (lines, the padding and border). */
  rows?: number;
  /** A file: as tall as `FileUploadField`'s box, so 「แก้ไข」 does not resize the form. */
  file?: boolean;
}) {
  return (
    <output
      aria-live="off"
      className={cn(
        controlVariants({ variant: "form" }),
        "cursor-default bg-bg break-words text-text-secondary select-text",
        rows && "whitespace-pre-wrap",
        file && "flex min-h-15.5 items-center",
      )}
      style={rows ? { minHeight: `calc(${rows}lh + 22px)` } : undefined}
    >
      {children === "" || children == null ? "—" : children}
    </output>
  );
}

export type Figure = {
  label: string;
  value: string;
  tone?: "success" | "warning" | "danger" | "accent";
  /** Starts a new block: a rule above it. */
  rule?: boolean;
};
export type Figures = { rows: Figure[]; note?: string };

/** 「ตัวเลขสรุป」: the figures the web works out from what is typed, as one strip of label and
 *  value pairs (a `rule` starts a new group, after a divider). */
export function FiguresPanel({
  figures,
  rail,
  className,
}: {
  figures: Figures;
  /** A column beside the fields (the expense form): one figure a line, not a strip. */
  rail?: boolean;
  className?: string;
}) {
  return (
    <aside
      aria-label="ตัวเลขสรุป"
      className={cn("flex flex-col gap-1.5 bg-bg", className)}
    >
      <dl
        aria-live="polite"
        className={cn(
          "m-0 flex",
          rail
            ? "flex-col gap-2.5"
            : "flex-wrap items-baseline gap-x-5 gap-y-1.5",
        )}
      >
        {figures.rows.map((row) => (
          <div
            key={row.label}
            className={cn(
              "flex items-baseline gap-2",
              rail && "justify-between gap-3",
              row.rule &&
                (rail
                  ? "border-t border-border pt-2.5"
                  : "border-l border-border pl-5"),
            )}
          >
            <dt className="text-body-sm text-text-secondary">{row.label}</dt>
            <dd
              className={cn(
                "m-0 font-semibold tabular-nums",
                row.tone === "success" && "text-success",
                row.tone === "warning" && "text-warning",
                row.tone === "danger" && "text-danger",
                row.tone === "accent" && "text-accent",
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {figures.note && (
        <p className="m-0 text-caption text-warning">{figures.note}</p>
      )}
    </aside>
  );
}

/** The footer: what is still not jotted on the left (live), the actions on the right. A save
 *  error sits directly above it, outside the scroll area, so a refused save is always seen. */
export function FormFooter({
  stack,
  missing,
  blocked,
  error,
  children,
}: {
  /** A narrow dialog: the count takes its own line above the actions (always so on phones). */
  stack?: boolean;
  /** Empty core fields; `undefined` when the form has none. */
  missing?: number;
  /** Why 「บันทึก」 is off, said in place of the count. */
  blocked?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <>
      {error && (
        <div className="border-t border-border px-6.5 py-3 max-md:px-4">
          <FormError error={error} className="my-0" />
        </div>
      )}
      <footer className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-2 border-t border-border bg-bg px-6.5 py-4 max-md:px-4 max-md:py-3">
        <p
          aria-live="polite"
          className={cn(
            "m-0 mr-auto text-body-sm empty:hidden max-md:w-full",
            stack && "w-full",
          )}
        >
          {blocked ? (
            <span className="font-medium text-warning">{blocked}</span>
          ) : missing ? (
            <>
              <span className="font-medium text-warning">
                {missingText} {missing} ช่อง
              </span>
              <span className="text-text-secondary">
                {" "}
                บันทึกก่อนแล้วเติมทีหลังได้
              </span>
            </>
          ) : missing === 0 ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-success">
              <Check size={16} aria-hidden />
              จดครบแล้ว
            </span>
          ) : null}
        </p>
        {children}
      </footer>
    </>
  );
}

export const SaveButton = ({
  saving,
  disabled,
}: {
  saving: boolean;
  disabled?: boolean;
}) => (
  <Button
    tone="success"
    type="submit"
    variant="primary"
    disabled={saving || disabled}
  >
    {saving && <Spinner />}
    {saving ? "กำลังบันทึก" : "บันทึก"}
  </Button>
);
