"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import { Input } from "@/components/atoms/Input";
import { Stat } from "@/components/atoms/Stat";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import { EditCell } from "@/components/molecules/EditCell";
import { Cell } from "@/components/organisms/branch/BranchStock";
import type { RowEdit } from "@/components/organisms/shared/useRowEdit";
import { centralPlace, placeLabel, type Database } from "@/lib/store";
import { Quantity } from "@/lib/units";
import { cn } from "@/lib/utils";

/** Several projects' balances of one item in one cell, so the table keeps its width however
 *  many projects there are: their total, pressed to open each project's on the right edge.
 *  While the row is edited (`editing`) the drawer has the fields, of the same draft as the
 *  row's. `actions`: the row's 「แก้ไข」 / ✓ ✕; `allocate`: a project's 「จัดสรร」. */
export function ProjectsCell({
  db,
  name,
  code,
  held,
  projects,
  edit,
  editing,
  actions,
  allocate,
}: {
  db: Database;
  name: string;
  code?: string;
  held: Record<string, Quantity>;
  projects: string[];
  edit: RowEdit;
  editing: boolean;
  actions?: ReactNode;
  allocate?: (project: string) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const total = Quantity.sum(projects.map((place) => held[place]));
  const word = search.trim().toLowerCase();
  // The ones that hold some first, else in the order of the menu.
  const shown = projects
    .filter((place) =>
      placeLabel(db.config, place).toLowerCase().includes(word),
    )
    .sort((a, b) => Number(held[a].isZero()) - Number(held[b].isZero()));
  const close = () => {
    setOpen(false);
    setSearch("");
  };
  return (
    <Cell right tone={total.isNegative() ? "danger" : undefined}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`ยอดแยกตามโปรเจกต์ ${name}`}
        className={cn(
          "-my-1.5 -mr-1 inline-flex min-h-9 max-w-full cursor-pointer items-center justify-end gap-1 rounded-md pl-1 text-right font-medium text-accent hover:bg-accent-subtle pointer-coarse:min-h-11",
          editing && "border border-border bg-surface px-1.5",
        )}
        onClick={() => setOpen(true)}
      >
        {editing ? "แก้ยอด" : total.isZero() ? "—" : total.format()}
        <ChevronRight size={14} aria-hidden className="shrink-0" />
      </button>
      {open &&
        // Out of the table, whose cells style what is in them; its keys still reach the row.
        createPortal(
          <Dialog
            side
            title={name}
            subtitle={[code, "ยอดแยกตามโปรเจกต์"].filter(Boolean).join(" · ")}
            onClose={close}
          >
            <div className="flex min-h-0 flex-1 flex-col gap-4 px-6.5 py-4 max-md:px-4">
              <div className="grid grid-cols-2 gap-3">
                <Stat
                  className="border-transparent bg-accent-subtle"
                  label="โปรเจกต์รวม"
                  value={total.format()}
                />
                <Stat
                  label={placeLabel(db.config, centralPlace)}
                  value={held[centralPlace].format()}
                />
              </div>
              <Input
                type="search"
                variant="filter"
                aria-label="ค้นหาโปรเจกต์"
                placeholder="ค้นหาโปรเจกต์"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                // Enter saves the row from its fields, not from here.
                onKeyDown={(event) =>
                  event.key === "Enter" && event.stopPropagation()
                }
              />
              <ul
                aria-label="ยอดแยกตามโปรเจกต์"
                className="scroll-area m-0 min-h-0 list-none divide-y divide-border overflow-y-auto rounded-lg border border-border p-0"
              >
                {shown.map((place) => (
                  <li
                    key={place}
                    className="flex min-h-14 items-center gap-3 px-3.5 py-2"
                  >
                    <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                      {placeLabel(db.config, place)}
                    </span>
                    {editing ? (
                      <EditCell
                        editing
                        type="number"
                        label={`ยอดคงเหลือ${placeLabel(db.config, place)} ${name}`}
                        value={edit.draft[place] ?? ""}
                        onChange={(value) => edit.set(place, value)}
                      />
                    ) : (
                      <>
                        <span
                          className={cn(
                            "text-right font-semibold whitespace-nowrap tabular-nums",
                            held[place].isZero() &&
                              "font-normal text-text-secondary",
                            held[place].isNegative() && "text-danger",
                          )}
                        >
                          {held[place].format()}
                        </span>
                        {allocate?.(place)}
                      </>
                    )}
                  </li>
                ))}
                {shown.length === 0 && (
                  <li className="px-3.5 py-8 text-center text-text-secondary">
                    ไม่พบโปรเจกต์ที่ค้นหา
                  </li>
                )}
              </ul>
            </div>
            <footer className="flex items-center justify-between gap-3 border-t border-border bg-bg px-6.5 py-3 max-md:px-4">
              <Caption>
                มีของ {projects.filter((p) => !held[p].isZero()).length} จาก{" "}
                {projects.length} โปรเจกต์
              </Caption>
              {actions}
            </footer>
          </Dialog>,
          document.body,
        )}
    </Cell>
  );
}
