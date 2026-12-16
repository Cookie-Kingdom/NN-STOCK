import { describe, expect, it, vi } from "vitest";
import { poPaperHtml } from "@/components/molecules/DocumentPrintButton";
import {
  paperLinesKey,
  purchaseOrderRows,
  smokeOrderPrintRows,
} from "@/components/organisms/shared/documentRows";
import {
  editDiff,
  fieldText,
  lotMeat,
  noteAmount,
  noteLine,
} from "@/components/organisms/shared/noteText";
import { fields } from "@/lib/forms";
import {
  entries,
  mutate,
  seed,
  type Actor,
  type Database,
  type Values,
} from "@/lib/store";

// The logo loader reaches Supabase; the markup does not need it.
vi.mock("@/lib/attachment-store", () => ({ useLogoSrc: () => undefined }));

const owner: Actor = { role: "owner" };
const day = "2026-09-09";
const types = JSON.stringify([
  { id: "meat", code: "RM-0001", name: "เนื้อ", stage: "raw" },
  { id: "meat-wagyu", code: "RM-0002", name: "วากิว", stage: "raw" },
  { id: "meat-cooked", code: "CM-0001", name: "เนื้อรมควัน", stage: "cooked" },
  {
    id: "meat-wagyu-cooked",
    code: "CM-0002",
    name: "วากิวรมควัน",
    stage: "cooked",
  },
]);
const last = (d: Database) => d.entries.at(-1)!;
let db = mutate(seed, owner, "config", { meatTypes: types }, "", day);
db = mutate(
  db,
  owner,
  "purchase",
  {
    supplier: "Foodiva",
    items: JSON.stringify([
      { meatType: "meat", orderedKg: "100", price: "500" },
      { meatType: "meat-wagyu", orderedKg: "50", price: "1000" },
    ]),
  },
  "",
  day,
);
const po = last(db).lotId;
db = mutate(
  db,
  owner,
  "smokeOrder",
  {
    items: JSON.stringify([
      { meatType: "meat", outputMeatType: "meat-cooked", rawKg: "80" },
      {
        meatType: "meat-wagyu",
        outputMeatType: "meat-wagyu-cooked",
        rawKg: "40",
      },
    ]),
  },
  "",
  day,
);
const so = last(db).lotId;
const purchase = entries(db, "purchase", po)[0];
const order = entries(db, "smokeOrder", so)[0];
const field = (kind: Parameters<typeof fields>[0], key: string, lotId = "") =>
  fields(kind, db, owner, lotId).find((f) => f.key === key);

describe("multi-line PO forms", () => {
  it("edits a PO's lines in one field, the single-line fields only without lines", () => {
    const list = fields("purchase", db, owner);
    expect(list.find((f) => f.key === "items")?.type).toBe("orderLines");
    const orderedKg = list.find((f) => f.key === "orderedKg")!;
    expect(orderedKg.when?.({})).toBe(true);
    expect(orderedKg.when?.({ items: "[]" })).toBe(false);
    expect(field("smokeOrder", "items")?.columns?.map((f) => f.key)).toEqual([
      "meatType",
      "outputMeatType",
      "rawKg",
    ]);
  });

  it("asks a round, a receipt and a transfer for the line of a PO รมควัน with several", () => {
    for (const kind of ["dispatch", "receive", "transfer"] as const)
      expect(field(kind, "lineId", so)?.options?.map((o) => o.label)).toEqual([
        "1. เนื้อ → เนื้อรมควัน",
        "2. วากิว → วากิวรมควัน",
      ]);
    // One line: mutate picks it, no question.
    const one = mutate(
      db,
      owner,
      "smokeOrder",
      { items: JSON.stringify([{ meatType: "meat", rawKg: "10" }]) },
      "",
      day,
    );
    expect(
      fields("dispatch", one, owner, last(one).lotId).some(
        (f) => f.key === "lineId",
      ),
    ).toBe(false);
  });

  it("offers a dispatch each PO เนื้อ line of the raw kinds its PO รมควัน sends", () => {
    const options = field("dispatch", "poLines", so)!.options!;
    expect(options.filter((o) => o.value === po).map((o) => o.line)).toEqual([
      "L1",
      "L2",
    ]);
    // An edit narrows them to its own line's raw kind.
    const kept = fields("dispatch", db, owner, so, { lineId: "L2" })
      .find((f) => f.key === "poLines")!
      .options!.filter((o) => o.value === po);
    expect(kept.map((o) => o.line)).toEqual(["L2"]);
  });

  it("takes a Foodiva invoice's kg and price per line on a PO of several lines", () => {
    const terms = field("meatInvoice", "lineTerms", po)!;
    expect(terms.options?.map((o) => o.value)).toEqual(["L1", "L2"]);
    expect(field("meatInvoice", "orderedKg", po)).toBeUndefined();
    const saved = mutate(
      db,
      owner,
      "meatInvoice",
      {
        invoiceNumber: "INV-1",
        netPayable: "1",
        lineTerms: JSON.stringify({ L2: { price: "900" } }),
      },
      po,
      day,
    );
    expect(last(saved).values.lineTerms).toBe('{"L2":{"price":"900"}}');
  });
});

describe("multi-line PO paper", () => {
  const rows = (list: [string, string][]) => new Map(list);

  it("prints one row per PO เนื้อ line and the totals below", () => {
    const r = rows(purchaseOrderRows(db, purchase));
    expect(r.get("จำนวน")).toBe("150.00 กก.");
    expect(r.get("ยอดรวมก่อน VAT")).toBe("฿100,000.00");
    expect(r.get("ราคา / กก.")).toBe("—");
    const html = poPaperHtml({
      title: "Purchase Order",
      number: "PO-1",
      rows: [...r],
    });
    expect(html.match(/<tr><td>\d+<\/td>/g)).toHaveLength(2);
    expect(html).toContain("· วากิว</td>");
    expect(html).toContain("฿50,000.00");
    expect(html).toContain("<dt>น้ำหนักรวม</dt><dd>150.00 กก.</dd>");
  });

  it("prints a PO รมควัน line by line: raw → cooked, kg, the PO's rate, amount", () => {
    const html = poPaperHtml({
      title: "Smoke Service Purchase Order",
      number: "SO-1",
      rows: smokeOrderPrintRows(db, undefined, order),
    });
    expect(html).toContain("วากิวรมควัน<br>");
    // 40 kg × the 120 kg tier's rate.
    const rate = Number(order.values.serviceRate);
    expect(html).toContain(
      `฿${(40 * rate).toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
    );
  });

  it("runs past 10 lines onto another page", () => {
    const items = Array.from({ length: 12 }, () => ({
      meatType: "meat",
      orderedKg: "1",
      price: "1",
    }));
    const html = poPaperHtml({
      title: "Purchase Order",
      number: "PO-1",
      rows: purchaseOrderRows(db, {
        date: day,
        values: { items: JSON.stringify(items) },
      }),
    });
    expect(html.match(/<article/g)).toHaveLength(2);
    expect(html).toContain("หน้า 2 / 2");
    expect(html).toContain("<tr><td>12</td>");
  });

  it("prints a PO saved before lines exactly as rows without a table key", () => {
    const old: Values = {
      supplier: "Foodiva",
      orderedKg: "10",
      price: "400",
      packSize: "5 กก.",
    };
    const list = purchaseOrderRows(db, { date: day, values: old });
    const without = list.filter(([key]) => key !== paperLinesKey);
    const paper = (r: [string, string][]) =>
      poPaperHtml({ title: "Purchase Order", number: "PO-1", rows: r });
    expect(paper(list)).toBe(paper(without));
    expect(paper(list)).toContain(
      "<tr><td>1</td><td>เนื้อวัว</td><td>5 กก.</td><td>10.00 กก.</td><td>฿400.00</td><td>฿4,000.00</td></tr>",
    );
  });
});

describe("multi-line PO note text", () => {
  it("joins the lines' kinds and adds up their amounts", () => {
    expect(lotMeat(db, po)).toBe("เนื้อ, วากิว");
    expect(lotMeat(db, so)).toBe("เนื้อรมควัน, วากิวรมควัน");
    expect(noteLine(db, purchase)).toContain("2 รายการ");
    expect(noteAmount(db, purchase)?.text).toBe("฿100,000.00");
    expect(noteAmount(db, order)?.text).toBe("120 กก.");
    expect(
      fieldText(db, field("purchase", "items"), purchase.values.items),
    ).toContain("วากิว 50 กก. 1,000.00 บาท");
  });
});

describe("a Foodiva invoice's per-line terms as text", () => {
  it("names each line and its kg and price, in a row and in an edit's diff", () => {
    const terms = JSON.stringify({ L2: { orderedKg: "45", price: "900" } });
    expect(fieldText(db, field("meatInvoice", "lineTerms", po), terms)).toBe(
      "2. วากิว: เนื้อ 45 กก. ราคา / กก. 900.00 บาท",
    );
    let d = mutate(
      db,
      owner,
      "meatInvoice",
      { invoiceNumber: "INV-1", netPayable: "1", lineTerms: terms },
      po,
      day,
    );
    d = mutate(
      d,
      owner,
      "entryEdit",
      {
        targetId: last(d).id,
        values: JSON.stringify({
          invoiceNumber: "INV-1",
          netPayable: "1",
          lineTerms: JSON.stringify({ L1: { wasteKg: "5" } }),
        }),
      },
      "",
      day,
    );
    expect(editDiff(d, last(d), owner)).toContainEqual([
      "น้ำหนักและราคาตาม Invoice",
      "รายการที่ 2: เนื้อ 45 กก. ราคา / กก. 900.00 บาท → รายการที่ 1: เนื้อรอรับ 5 กก.",
    ]);
  });
});
