"use client";

import { Workspace } from "@/components/pages/Workspace";
import { AccountGate } from "@/components/AccountGate";
import { useSession } from "@/lib/session";

/* The workspace lives in the layout, not the page, so its state survives
 * switching between /branch/[...path] routes. Any branch account opens it: a branch, or a
 * booth's point (`pt-<n>`); the server scopes what each may read and write. */
export default function BranchLayout({ children }: LayoutProps<"/branch">) {
  const { account } = useSession();
  return (
    <AccountGate allow={account?.role === "branch" ? [account.id] : []}>
      {(account) => (
        <>
          <Workspace key={account.id} account={account} />
          {children}
        </>
      )}
    </AccountGate>
  );
}
