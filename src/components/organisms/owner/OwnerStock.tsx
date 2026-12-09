"use client";

import { useMemo, useState } from "react";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { inventoryOverview } from "@/lib/store";
import { InventoryHistory } from "./InventoryHistory";
import { InventoryOverview } from "./InventoryOverview";

const sections = {
  overview: "ภาพรวม Stock",
  history: "ประวัติรายการ",
} as const;
type Section = keyof typeof sections;

/** Inventory as the Owner sees it: the meat, the ingredients and the materials at every place,
 *  in two sections picked at the top, each at its own address: 「ภาพรวม Stock」 (every item at
 *  every place) and 「ประวัติรายการ」 (a month's moves in and out at one place). An item's
 *  name on the overview opens the history searched for it. */
export function OwnerStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const section = ws.stockSection as Section;
  // Reads the whole log: worked out once per db and day, not on every keystroke.
  const rows = useMemo(() => inventoryOverview(db, today), [db, today]);
  const [itemId, setItemId] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="ส่วนของหน้า Inventory"
        className="self-start"
        value={section}
        onChange={(next) => {
          // The tab opens the history unsearched; an item's name opens it searched for the item.
          setItemId("");
          ws.setStockSection(next);
        }}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "overview" && (
        <InventoryOverview
          ws={ws}
          rows={rows}
          onItem={(id) => {
            setItemId(id);
            ws.setStockSection("history");
          }}
        />
      )}
      {section === "history" && (
        <InventoryHistory ws={ws} rows={rows} itemId={itemId} />
      )}
    </div>
  );
}
