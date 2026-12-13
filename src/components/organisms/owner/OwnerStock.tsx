"use client";

import { useMemo } from "react";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { inventoryOverview } from "@/lib/store";
import { InventoryHistory } from "./InventoryHistory";
import { InventoryOrders } from "./InventoryOrders";
import { InventoryOverview } from "./InventoryOverview";

const sections = {
  overview: "ภาพรวม Stock",
  orders: "สั่งซื้อและรับของ",
  history: "ประวัติรายการ",
} as const;
type Section = keyof typeof sections;

/** Inventory as the Owner sees it: the meat, the ingredients and the materials at every place,
 *  in three sections picked at the top, each at its own address: 「ภาพรวม Stock」 (every item at
 *  every place), 「สั่งซื้อและรับของ」 (the supply POs, 2026-12-13) and 「ประวัติรายการ」 (a
 *  month's moves in and out at one place). */
export function OwnerStock({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const section = ws.stockSection as Section;
  // Reads the whole log: worked out once per db and day, not on every keystroke.
  const rows = useMemo(() => inventoryOverview(db, today), [db, today]);
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="ส่วนของหน้าคลังสินค้า"
        className="self-start"
        value={section}
        onChange={ws.setStockSection}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "overview" && <InventoryOverview ws={ws} rows={rows} />}
      {section === "orders" && <InventoryOrders ws={ws} rows={rows} />}
      {section === "history" && <InventoryHistory ws={ws} rows={rows} />}
    </div>
  );
}
