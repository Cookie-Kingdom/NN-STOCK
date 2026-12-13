"use client";

import { useState } from "react";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { StockCount } from "@/components/organisms/shared/StockCount";
import { StockTransfers } from "@/components/organisms/shared/StockTransfers";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";

type StockTab = "move" | "count";

/** A project's Stock page (Owner and a point's account, mockup 2026-12-13): two tabs,
 *  「จัดสรรและรับสินค้า」 (`StockTransfers`) and 「นับสต๊อก」 (`StockCount`), over the project's
 *  points or the one `point` picked (a branch: its own). The old Stock views (`OwnerMeatStock`,
 *  the daily sheet) are no longer on it. */
export function ProjectStock({
  ws,
  project,
  point,
  tab: initial = "move",
}: {
  ws: Workspace;
  /** The project's id. */
  project?: string;
  /** One point of the project; none: all of them. */
  point?: string;
  /** The tab open first (stories). */
  tab?: StockTab;
}) {
  const [tab, setTab] = useState<StockTab>(initial);
  // A point's account sees only its own point.
  const own = ws.account.role === "branch" ? ws.account.branch : point;
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="หน้าสต๊อก"
        className="self-start"
        value={tab}
        onChange={setTab}
        options={[
          { value: "move", label: "จัดสรรและรับสินค้า" },
          { value: "count", label: "นับสต๊อก" },
        ]}
      />
      {/* Both stay mounted, so what is typed survives a tab switch; keyed by the point, so a
          point picked in the top bar starts them on it. */}
      <div hidden={tab !== "move"}>
        <StockTransfers
          key={own}
          ws={ws}
          project={project}
          point={own || undefined}
        />
      </div>
      <div hidden={tab !== "count"}>
        <StockCount
          key={own}
          ws={ws}
          project={project}
          point={own || undefined}
        />
      </div>
    </div>
  );
}
