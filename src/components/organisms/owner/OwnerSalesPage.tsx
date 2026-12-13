"use client";

import { Notice } from "@/components/molecules/Notice";
import { SaleSheet } from "@/components/organisms/shared/SaleSheet";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { ProjectSalesBoard } from "./ProjectSalesBoard";

/** The Owner's Sales of a project (mockup Sales): with a point picked in the top bar, that
 *  point's sale sheet, jotted for the point (`SaleSheet`, 「Owner · แทน <point>」); with none,
 *  the board over every point of the project (`ProjectSalesBoard`). */
export function OwnerSalesPage({
  ws,
  project,
  point,
}: {
  ws: Workspace;
  /** A project's page: the project's id. */
  project?: string;
  /** One point of the project; none: all of them. */
  point?: string;
}) {
  if (point) return <SaleSheet key={point} ws={ws} point={point} />;
  if (project) return <ProjectSalesBoard ws={ws} project={project} />;
  return (
    <Notice tone="warning">เลือกโปรเจกต์ที่เมนูด้านซ้ายเพื่อดูยอดขาย</Notice>
  );
}
