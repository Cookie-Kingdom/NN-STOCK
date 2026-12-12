"use client";

import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import { AccountingPage } from "@/components/organisms/owner/AccountingPage";
import { BranchSales } from "@/components/organisms/branch/BranchSales";
import { BranchMeatStock } from "@/components/organisms/branch/BranchStock";
import { CostBreakdownPage } from "@/components/organisms/owner/CostBreakdownPage";
import { FeasibilityPage } from "@/components/organisms/owner/FeasibilityPage";
import { InvestmentPage } from "@/components/organisms/owner/InvestmentPage";
import { StaffPage } from "@/components/organisms/owner/StaffPage";
import { FinancePage } from "@/components/organisms/owner/FinancePage";
import { LotsPage } from "@/components/organisms/owner/LotsPage";
import { MenuPage } from "@/components/organisms/owner/MenuPage";
import { OverviewPage } from "@/components/organisms/owner/OverviewPage";
import { ProjectOverviewPage } from "@/components/organisms/owner/ProjectOverviewPage";
import { OwnerMeatStock } from "@/components/organisms/owner/OwnerMeatStock";
import { OwnerSalesPage } from "@/components/organisms/owner/OwnerSalesPage";
import { OwnerStock } from "@/components/organisms/owner/OwnerStock";
import { SettingsPage } from "@/components/organisms/owner/SettingsPage";
import { UnderMaintenance } from "@/components/molecules/UnderMaintenance";
import { DailyLog } from "@/components/organisms/shared/DailyLog";
import {
  useWorkspace,
  type Workspace as Ws,
} from "@/components/organisms/workspace/useWorkspace";
import { WorkspaceShell } from "@/components/templates/WorkspaceShell";
import type { Account } from "@/lib/accounts";
import {
  devTools,
  paragonProject,
  underMaintenance,
  type Tab,
} from "@/lib/nav";

// Developer only (`devTools`): NODE_ENV is inlined, so a production build leaves the page out.
const MaintenancePage =
  process.env.NODE_ENV !== "production"
    ? dynamic(() =>
        import("@/components/organisms/owner/MaintenancePage").then(
          (mod) => mod.MaintenancePage,
        ),
      )
    : undefined;

const ParagonFinance = ({ ws }: { ws: ReturnType<typeof useWorkspace> }) => (
  <FinancePage ws={ws} project={paragonProject} />
);

/** The one workspace of every account: the shell, and the page of the tab in view. Which
 *  tabs an account has is `navFor` (nav.ts); a page not built yet shows "Under Maintenance"
 *  (`underMaintenance`). A branch's Stock is its own view, with the count inputs. */
export function Workspace({ account }: { account: Account }) {
  const ws = useWorkspace(account);
  const branch = account.role === "branch";
  const built: Partial<Record<Tab, ComponentType<{ ws: Ws }>>> = {
    overview: OverviewPage,
    feasibility: FeasibilityPage,
    investment: InvestmentPage,
    projectOverview: ProjectOverviewPage,
    log: DailyLog,
    projectLog: DailyLog,
    lots: LotsPage,
    meatStock: branch ? BranchMeatStock : OwnerMeatStock,
    stock: OwnerStock,
    // A branch jots its sales; the Owner reads every branch's.
    sales: branch ? BranchSales : OwnerSalesPage,
    finance: FinancePage,
    paragonFinance: ParagonFinance,
    accounting: AccountingPage,
    menu: MenuPage,
    costBreakdown: CostBreakdownPage,
    staff: StaffPage,
    settings: SettingsPage,
    // Developer only, `pnpm dev` on local SQLite.
    ...(devTools && MaintenancePage && { maintenance: MaintenancePage }),
  };
  const Page = underMaintenance(account, ws.tab) ? undefined : built[ws.tab];
  return (
    <WorkspaceShell ws={ws}>
      {Page ? <Page key={ws.tab} ws={ws} /> : <UnderMaintenance key={ws.tab} />}
    </WorkspaceShell>
  );
}
