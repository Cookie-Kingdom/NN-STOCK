"use client";

import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import { AccountingPage } from "@/components/organisms/owner/AccountingPage";
import { BranchSales } from "@/components/organisms/branch/BranchSales";
import { CostBreakdownPage } from "@/components/organisms/owner/CostBreakdownPage";
import { FeasibilityPage } from "@/components/organisms/owner/FeasibilityPage";
import { InvestmentPage } from "@/components/organisms/owner/InvestmentPage";
import { StaffPage } from "@/components/organisms/owner/StaffPage";
import { FinancePage } from "@/components/organisms/owner/FinancePage";
import { LotsPage } from "@/components/organisms/owner/LotsPage";
import { MenuPage } from "@/components/organisms/owner/MenuPage";
import { OverviewPage } from "@/components/organisms/owner/OverviewPage";
import { OwnerSalesPage } from "@/components/organisms/owner/OwnerSalesPage";
import { OwnerStock } from "@/components/organisms/owner/OwnerStock";
import { SettingsPage } from "@/components/organisms/owner/SettingsPage";
import { UnderMaintenance } from "@/components/molecules/UnderMaintenance";
import { DailyLog } from "@/components/organisms/shared/DailyLog";
import { ProjectStock } from "@/components/organisms/shared/ProjectStock";
import {
  useWorkspace,
  type Workspace as Ws,
} from "@/components/organisms/workspace/useWorkspace";
import { WorkspaceShell } from "@/components/templates/WorkspaceShell";
import type { Account } from "@/lib/accounts";
import { devTools, pages, type Tab } from "@/lib/nav";

// Developer only (`devTools`): NODE_ENV is inlined, so a production build leaves the page out.
const MaintenancePage =
  process.env.NODE_ENV !== "production"
    ? dynamic(() =>
        import("@/components/organisms/owner/MaintenancePage").then(
          (mod) => mod.MaintenancePage,
        ),
      )
    : undefined;

type PageProps = { ws: Ws; project?: string; point?: string };

/** The one workspace of every account: the shell, and the page of the tab in view. Which
 *  tabs an account has is `navFor` / `projectTabs` (nav.ts). A project's page gets the
 *  project's id and the point picked; one at a slug no project holds shows "Under
 *  Maintenance". */
export function Workspace({ account }: { account: Account }) {
  const ws = useWorkspace(account);
  const branch = account.role === "branch";
  const built: Partial<Record<Tab, ComponentType<PageProps>>> = {
    overview: OverviewPage,
    feasibility: FeasibilityPage,
    investment: InvestmentPage,
    // The shop's Overview, narrowed to the project (`project`).
    projectOverview: OverviewPage,
    log: DailyLog,
    projectLog: DailyLog,
    lots: LotsPage,
    meatStock: ProjectStock,
    stock: OwnerStock,
    // A branch jots its sales; the Owner reads every point's.
    sales: branch ? BranchSales : OwnerSalesPage,
    finance: FinancePage,
    accounting: AccountingPage,
    menu: MenuPage,
    costBreakdown: CostBreakdownPage,
    staff: StaffPage,
    settings: SettingsPage,
    // Developer only, `pnpm dev` on local SQLite.
    ...(devTools && MaintenancePage && { maintenance: MaintenancePage }),
  };
  const inProject = !!pages[ws.tab].project;
  const Page = inProject && !ws.project ? undefined : built[ws.tab];
  const key = `${ws.tab}:${ws.projectSlug}`;
  return (
    <WorkspaceShell ws={ws}>
      {Page ? (
        <Page
          key={key}
          ws={ws}
          {...(inProject && {
            project: ws.project?.id,
            point: ws.point || undefined,
          })}
        />
      ) : (
        <UnderMaintenance key={key} />
      )}
    </WorkspaceShell>
  );
}
