"use client";

import { Workspace } from "@/components/pages/Workspace";
import { AccountGate } from "@/components/AccountGate";

/* The workspace lives in the layout, not the page, so its state survives
 * switching between /manager/[...path] routes. */
export default function ManagerLayout({ children }: LayoutProps<"/manager">) {
  return (
    <AccountGate allow={["manager"]}>
      {(account) => (
        <>
          <Workspace account={account} />
          {children}
        </>
      )}
    </AccountGate>
  );
}
