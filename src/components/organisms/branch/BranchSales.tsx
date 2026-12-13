"use client";

import { SaleSheet } from "@/components/organisms/shared/SaleSheet";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";

/** A point's own Sales (mockup Sales): the sale sheet of the account's point (`SaleSheet`),
 *  with its latest sales, their edit and delete. */
export function BranchSales({
  ws,
}: {
  ws: Workspace;
  /** A project's page: the project's id (the account's own). */
  project?: string;
  /** The account's own point. */
  point?: string;
}) {
  return <SaleSheet ws={ws} point={ws.account.branch ?? ""} />;
}
