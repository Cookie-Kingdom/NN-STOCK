// Samples for the project Stock stories, built by the real `mutate`.
import { sampleDb } from "@/components/organisms/workspace/storyWorkspace";
import { confirmCount, entries, mutate, type Database } from "@/lib/store";

/** บูธจบแล้ว with stock left: the sample's Central World booth (pt-2, ended 2026-11-14) counted
 *  5 more boxes than the system held during its days, and the Owner confirmed the count, so
 *  the booth still holds them. */
export const endedBoothDb: Database = (() => {
  const owner = { role: "owner" as const };
  const db = mutate(
    sampleDb,
    owner,
    "stockCount",
    { place: "pt-2", item: "m1", qty: "5", reason: "นับผิดรอบก่อน" },
    "",
    "2026-11-12",
  );
  return confirmCount(db, owner, entries(db, "stockCount").at(-1)!.id);
})();
