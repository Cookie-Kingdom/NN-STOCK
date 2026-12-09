import { describe, expect, it } from "vitest";
import { defaults, fields } from "@/lib/forms";
import {
  entries,
  mutate,
  meatTypes,
  purchaseLots,
  seed,
  shipments,
  type Actor,
} from "@/lib/store";
import { smokeOrderPrintRows } from "@/components/organisms/shared/documentRows";
import { sampleData } from "@/lib/store/demo";
import {
  directMeatDb,
  rawCookedDb,
  rawCookedStockDb,
} from "../../.storybook/fixtures";

const owner: Actor = { role: "owner" };
const day = "2026-09-09";
const options = (kind: Parameters<typeof fields>[0], key: string, kept = {}) =>
  fields(kind, seed, owner, undefined, kept).find(
    (field) => field.key === key,
  )!;

describe("raw/cooked form boundaries", () => {
  it("a name may repeat across raw and cooked, never within one stage", () => {
    const before = meatTypes(seed.config);
    const add = (stage: string) =>
      mutate(
        seed,
        owner,
        "config",
        {
          meatTypes: JSON.stringify([
            ...before,
            { id: "meat-same", name: "เนื้อรมควัน", unit: "กก.", stage },
          ]),
        },
        "",
        day,
      );
    expect(
      meatTypes(add("raw").config).find((row) => row.id === "meat-same"),
    ).toMatchObject({ stage: "raw", code: "RM-0002" });
    expect(() => add("cooked")).toThrow("มีรายการนี้อยู่แล้ว");
  });
  it("a new cooked Settings row receives the next CM code without changing existing RM codes", () => {
    const before = meatTypes(seed.config);
    const db = mutate(
      seed,
      owner,
      "config",
      {
        meatTypes: JSON.stringify([
          ...before,
          {
            id: "meat-cooked-new",
            name: "เนื้อปรุงสุกใหม่",
            unit: "กก.",
            stage: "cooked",
          },
        ]),
      },
      "",
      day,
    );
    expect(
      meatTypes(db.config).find((row) => row.id === "meat-cooked-new"),
    ).toMatchObject({ stage: "cooked", code: "CM-0002" });
    for (const row of before)
      expect(meatTypes(db.config).find((now) => now.id === row.id)).toEqual(
        row,
      );
  });
  it("shows both SO choices with one option, names the stages, and defaults only new forms", () => {
    expect(options("smokeOrder", "meatType")).toMatchObject({
      label: "เนื้อที่ส่งไปรมควัน",
      options: [{ value: "meat", label: "RM-0001 · เนื้อ" }],
    });
    expect(options("smokeOrder", "outputMeatType")).toMatchObject({
      label: "เนื้อที่จะได้รับกลับ",
      core: true,
      options: [{ value: "meat-cooked", label: "CM-0001 · เนื้อรมควัน" }],
    });
    expect(defaults("smokeOrder", seed.config)).toMatchObject({
      meatType: "meat",
      outputMeatType: "meat-cooked",
    });
    expect(defaults("receive", seed.config)).toEqual({
      meatType: "meat-cooked",
    });
    const incomplete = mutate(
      seed,
      owner,
      "smokeOrder",
      {
        meatType: "meat",
        rawKg: "100",
        outputMeatType: "",
      },
      "",
      day,
    );
    expect(
      entries(incomplete, "smokeOrder")[0].values.missing?.split(","),
    ).toContain("outputMeatType");
  });

  it("offers raw purchases and cooked direct stock while keeping a legacy raw selection", () => {
    expect(
      options("purchase", "meatType").options?.map((row) => row.value),
    ).toEqual(["meat"]);
    for (const kind of ["meatStock", "receive"] as const) {
      expect(
        options(kind, "meatType").options?.map((row) => row.value),
      ).toEqual(["meat-cooked"]);
      expect(
        options(kind, "meatType", { meatType: "meat" }).options?.map(
          (row) => row.value,
        ),
      ).toContain("meat");
    }
    // The transfer form no longer offers a meat without PO (2026-12-09).
    expect(
      fields("transfer", seed, owner).some((field) => field.key === "meatType"),
    ).toBe(false);
  });

  it("editing a legacy SO keeps its historical output and does not require migration", () => {
    let db = sampleData(day);
    const order = entries(db, "smokeOrder")[0];
    expect(order.values.missing?.split(",") ?? []).not.toContain(
      "outputMeatType",
    );
    expect(options("smokeOrder", "outputMeatType", order.values)).toMatchObject(
      { core: false },
    );
    db = mutate(
      db,
      owner,
      "entryEdit",
      {
        targetId: order.id,
        values: JSON.stringify({ rawKg: "120" }),
      },
      "",
      day,
    );
    expect(entries(db, "smokeOrder")[0].values.outputMeatType).toBeFalsy();
    expect(shipments(db)[0].values.outputMeatType).toBeFalsy();
  });

  it("dispatch choices follow the raw input even though a shipment produces cooked meat", () => {
    let db = rawCookedDb(day);
    for (const meatType of ["meat", "meat-wagyu"])
      db = mutate(
        db,
        owner,
        "purchase",
        { meatType, orderedKg: "100", price: "300" },
        "",
        day,
      );
    db = mutate(
      db,
      owner,
      "smokeOrder",
      {
        meatType: "meat-wagyu",
        outputMeatType: "meat-cooked",
        rawKg: "100",
      },
      "",
      day,
    );
    const allowed = fields("dispatch", db, owner, shipments(db)[0].id).find(
      (row) => row.key === "poLines",
    )!.options;
    expect(allowed?.map((row) => row.value)).toEqual(
      purchaseLots(db)
        .filter((lot) => lot.values.meatType === "meat-wagyu")
        .map((lot) => lot.id),
    );
  });

  it("prints both codes and names, and never invents cooked output for a legacy SO", () => {
    const rows = smokeOrderPrintRows(seed, undefined, {
      date: day,
      values: { meatType: "meat", outputMeatType: "meat-cooked" },
    });
    expect(rows).toContainEqual(["เนื้อที่ส่งไปรมควัน", "RM-0001 · เนื้อ"]);
    expect(rows).toContainEqual([
      "เนื้อที่จะได้รับกลับ",
      "CM-0001 · เนื้อรมควัน",
    ]);
    expect(
      smokeOrderPrintRows(seed, undefined, {
        date: day,
        values: { meatType: "meat" },
      }),
    ).toContainEqual(["เนื้อที่จะได้รับกลับ", "RM-0001 · เนื้อ"]);
  });

  it("shared fixtures use cooked direct stock and keep two traced SOs", () => {
    expect(
      entries(directMeatDb(day, true), "meatStock")[0].values.meatType,
    ).toBe("meat-cooked");
    expect(
      entries(directMeatDb(day, true), "transfer")[0].values.meatType,
    ).toBe("meat-cooked");
    const db = rawCookedStockDb(day);
    expect(shipments(db)).toHaveLength(2);
    expect(
      shipments(db).every((lot) => lot.values.outputMeatType === "meat-cooked"),
    ).toBe(true);
  });
});
