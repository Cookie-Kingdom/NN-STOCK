import { transferDb } from "../../.storybook/fixtures";
import { expect, it, vi } from "vitest";
import { noteLine } from "@/components/organisms/shared/noteText";
import { today } from "@/lib/format";
import { entries, pendingTransfers } from "@/lib/store";

const db = transferDb(today());

it("a receipt reads 「รับของ <MV> · รับ m จาก n」", () => {
  const receipt = entries(db, "transferReceive")[0];
  expect(noteLine(db, receipt)).toMatch(
    /^รับของ MV-\d{4}-\d{4} · รับ 8 จาก 10$/,
  );
});

it("ศาลาแดง waits for the 20 kg sent today; the draft to มีนบุรี waits for nobody", () => {
  expect(pendingTransfers(db, "ศาลาแดง").map((e) => e.values.qty)).toEqual([
    "20",
  ]);
  expect(pendingTransfers(db, "มีนบุรี")).toEqual([]);
});

it("an edit in place of a past day's receipt offers its note, the Owner's check and 「เหตุผลที่แก้」", async () => {
  // persistence reads the Supabase env at import; local mode needs none.
  vi.stubEnv("NEXT_PUBLIC_LOCAL_DB", "1");
  const { inlineFields } =
    await import("@/components/organisms/shared/NoteEditFields");
  const receipt = entries(db, "transferReceive")[0];
  expect(inlineFields(db, receipt)?.map((f) => f.key)).toEqual([
    "toDate",
    "note",
    "checkNote",
    "changeReason",
  ]);
  // Today's draft asks for no reason, and shows no hidden field.
  const draft = entries(db, "transfer").find((e) => e.values.draft === "1")!;
  expect(inlineFields(db, draft)?.map((f) => f.key)).not.toContain(
    "changeReason",
  );
});
