import type { ReactNode } from "react";

/** The head of a page: its name and at the right the page's one primary action (จดบันทึก).
 *  The action drops under the name when the row is too narrow. */
export function PageHeading({
  title,
  action,
}: {
  title: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <h1 className="m-0 min-w-0 text-h1">{title}</h1>
      {action}
    </header>
  );
}
