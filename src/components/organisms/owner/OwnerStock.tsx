"use client";

import { useMemo, useState } from "react";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  branches,
  inventoryOverview,
  usageSummary,
  type Material,
} from "@/lib/store";
import { InventoryHistory } from "./InventoryHistory";
import { InventoryOverview } from "./InventoryOverview";
import { InventoryUsage } from "./InventoryUsage";
import { MinLevelDialog } from "./MinLevelDialog";

const sections = {
  overview: "ภาพรวม Stock",
  history: "ประวัติรายการ",
  usage: "ใช้จริงเทียบสูตร",
} as const;
type Section = keyof typeof sections;

/** Inventory as the Owner sees it: the meat, the ingredients and the materials at every place,
 *  in three sections picked at the top, each at its own address: 「ภาพรวม Stock」 (what is
 *  there, what to refill, every item at every place), 「ประวัติรายการ」 (an item's moves) and
 *  「ใช้จริงเทียบสูตร」 (what a branch used against the recipe between its two latest counts).
 *  An item's name on the overview opens its history; 「ตั้งขั้นต่ำ」 on either opens the
 *  minimum's dialog. */
export function OwnerStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const section = ws.stockSection as Section;
  // Each reads the whole log: worked out once per db and day, not on every keystroke.
  const { rows, usage } = useMemo(
    () => ({
      rows: inventoryOverview(db, today),
      usage: branches.map((branch) => usageSummary(db, branch)),
    }),
    [db, today],
  );
  const overspend = usage
    .flatMap((u) => u.rows)
    .reduce((a, r) => a + Math.max(0, r.value ?? 0), 0);
  const [itemId, setItemId] = useState("");
  const [min, setMin] = useState<{ item: Material; place: string } | null>(
    null,
  );
  const onMin = (item: Material, place: string) => setMin({ item, place });
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="ส่วนของหน้า Inventory"
        className="self-start"
        value={section}
        onChange={ws.setStockSection}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "overview" && (
        <InventoryOverview
          ws={ws}
          rows={rows}
          overspend={overspend}
          onItem={(id) => {
            setItemId(id);
            ws.setStockSection("history");
          }}
          onMin={onMin}
        />
      )}
      {section === "history" && (
        <InventoryHistory
          ws={ws}
          rows={rows}
          itemId={itemId}
          onItem={setItemId}
          onMin={onMin}
        />
      )}
      {section === "usage" && <InventoryUsage usage={usage} />}
      {min && (
        <MinLevelDialog
          ws={ws}
          item={min.item}
          place={min.place}
          onClose={() => setMin(null)}
        />
      )}
    </div>
  );
}
