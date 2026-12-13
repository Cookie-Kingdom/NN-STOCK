"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { pagePath } from "@/lib/nav";
import { useDatabase, useDatabaseLoaded } from "@/lib/persistence";
import { useSession } from "@/lib/session";
import { projectOfPoint } from "@/lib/store";

export default function BranchIndex() {
  // A branch or booth signs in to its home page (`homeTab` in lib/accounts.ts) of the project
  // its point is in: a booth's is not the delivery one, so the project list must be loaded.
  const { account } = useSession();
  const db = useDatabase();
  const loaded = useDatabaseLoaded();
  const router = useRouter();
  useEffect(() => {
    if (!account || !loaded) return;
    const project = projectOfPoint(db.config, account.branch ?? "");
    router.replace(pagePath(account, account.homeTab, project?.slug));
  }, [account, loaded, db, router]);
  return null;
}
