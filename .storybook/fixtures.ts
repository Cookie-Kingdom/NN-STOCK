// Databases for organism stories, built by the real `mutate` so every derived number
// (stock, cost, yield) is what the app would show.
import { accountById } from "@/lib/accounts";
import {
  legacySale,
  materialList,
  meatTypes,
  mutate,
  payCategories,
  projects,
  salesChannels,
  seed,
  suppliers,
  type Actor,
  type Database,
  type Entry,
  type NoteKind,
  type Values,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";

/** The day the stories stand on: "today" for every figure that takes one. */
export const day = "2026-09-09";

/** The approved sample: three Lots, two POs, 35 days of both branches. */
export const demoDb: Database = sampleData(day);

/** The sample plus two sales brought in from the shop's old books, both on `on`: one with
 *  no branch, one of ศาลาแดง, their money already after GP (`legacySale`). Nobody jots such a
 *  sale, so `mutate` makes none: the two entries are laid in by hand, as the import does. */
export function legacyDb(on = day): Database {
  const sample = sampleData(on);
  return {
    ...sample,
    entries: [
      ...sample.entries,
      ...["", "ศาลาแดง"].map((branch, i) => ({
        id: `legacy-sale-${i}`,
        at: `${on}T15:0${i}:00.000Z`,
        kind: "sale" as const,
        role: "branch" as const,
        lotId: "",
        branch,
        date: on,
        values: {
          boxes: branch ? "" : "120",
          [legacySale.key]: branch ? "180000" : "46640",
          note: "นำเข้าจากไฟล์เดิม · ยอดหลัง GP แล้ว",
          ...(branch && { missing: "boxes" }),
        },
      })),
    ],
  };
}

/** A new system: the settings, and nothing jotted yet. */
export const emptyDb: Database = structuredClone(seed);

/** Alternating short and long notes exercise pagination without content-driven columns. */
export function longLogDb(on = day): Database {
  let db = structuredClone(seed);
  for (let i = 0; i < 21; i++)
    db = mutate(
      db,
      { role: "owner" },
      "pay",
      {
        category: "transport",
        amount: String(100 + i),
        detail:
          i < 10
            ? "ค่าส่ง"
            : "รายละเอียดการขนส่งเนื้อสำหรับตรวจข้อความยาวและการเปิดอ่านข้อมูลทั้งหมด ".repeat(
                10,
              ),
      },
      "",
      on,
    );
  return db;
}

/** Long settings lists exercise bounded previews without bypassing config validation. */
export function denseSettingsDb(on = day): Database {
  const extra = Array.from({ length: 6 }, (_, i) => i + 1);
  return mutate(
    structuredClone(seed),
    { role: "owner" },
    "config",
    {
      meatTypes: JSON.stringify([
        ...meatTypes(seed.config),
        ...extra.map((i) => ({
          id: `meat-preview-${i}`,
          name: `เนื้อรายการทดสอบ ${i} ชื่อยาวสำหรับตรวจการตัดข้อความในหน้าตั้งค่า`,
          stage: "raw",
        })),
      ]),
      suppliers: JSON.stringify([
        ...suppliers(seed.config),
        ...extra.map((i) => ({
          id: `sup-preview-${i}`,
          name: `ผู้ขายรายการทดสอบ ${i}`,
          contact: `ผู้ติดต่อ ${i}`,
          address: "ที่อยู่หลายบรรทัด\nสำหรับตรวจรายละเอียดในหน้าต่างรายการ",
        })),
      ]),
      salesChannels: JSON.stringify([
        ...salesChannels(seed.config),
        ...extra.map((i) => ({
          key: `sales.preview-${i}`,
          name: `ช่องทางทดสอบ ${i}`,
          gp: "10",
        })),
      ]),
      payCategories: JSON.stringify([
        ...payCategories(seed.config),
        ...extra.map((i) => ({
          id: `category-preview-${i}`,
          name: `หมวดทดสอบ ${i}`,
        })),
      ]),
      ingredientList: JSON.stringify(
        extra.map((i) => ({
          id: `ing-preview-${i}`,
          name: `วัตถุดิบทดสอบ ${i}`,
          unit: "กก.",
        })),
      ),
      materialList: JSON.stringify(materialList(seed)),
      products: JSON.stringify([
        { id: "box", name: "กล่องมาตรฐาน", items: [] },
        ...extra.map((i) => ({
          id: `product-preview-${i}`,
          name: `สินค้าทดสอบ ${i}`,
          items: [],
        })),
      ]),
    },
    "",
    on,
  );
}

/** Raw input and cooked output stay separate; all story state uses the real writer. */
export function rawCookedDb(on = day): Database {
  return mutate(
    structuredClone(seed),
    { role: "owner" },
    "config",
    {
      meatTypes: JSON.stringify([
        ...meatTypes(seed.config),
        { id: "meat-wagyu", name: "วากิว · ใบพาย", stage: "raw" },
      ]),
    },
    "",
    on,
  );
}

/** Two traced SOs share one cooked code, alongside directly added cooked stock. */
export function rawCookedStockDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  let db = mutate(
    rawCookedDb(on),
    owner,
    "purchase",
    {
      meatType: "meat",
      supplier: "Foodiva",
      orderedKg: "300",
      price: "300",
    },
    "",
    on,
  );
  const poId = db.entries.at(-1)!.lotId;
  for (const kg of ["70", "80"]) {
    db = mutate(
      db,
      owner,
      "smokeOrder",
      {
        meatType: "meat",
        outputMeatType: "meat-cooked",
        rawKg: "100",
      },
      "",
      on,
    );
    const lotId = db.entries.at(-1)!.lotId;
    for (const [kind, values] of [
      [
        "dispatch",
        {
          dispatchKg: "100",
          poLines: JSON.stringify([{ poLotId: poId, kg: "100" }]),
        },
      ],
      ["cmReceive", { receivedKg: "100" }],
      ["smoked", { smokedKg: kg }],
      ["return", { returnKg: kg }],
    ] as [NoteKind, Values][])
      db = mutate(db, owner, kind, values, lotId, on);
  }
  return mutate(
    db,
    owner,
    "meatStock",
    {
      meatType: "meat-cooked",
      qty: "25",
      note: "เนื้อปรุงสุกที่เพิ่มโดยตรง",
    },
    "",
    on,
  );
}

/** Imported display values keep original labels and intentional empty cells. */
export function importedAccountingDb(on = day): Database {
  const db = mutate(
    emptyDb,
    { role: "owner" },
    "expense",
    {
      itemType: "ค่าแรง",
      item: "ค่าแรง",
      detail: "รายละเอียดต้นฉบับ",
      vendor: "ผู้ขายต้นฉบับ",
      amount: "20000",
      source: "advance",
      payer: "พี่หญิง",
      status: "paid",
      purpose: "project",
      project: "nn-x-delivery",
      importedAccounting: JSON.stringify({
        sourceLabel: "พี่หญิงออกก่อน (ยังไม่จ่ายคืน)",
        itemType: "ค่าแรง",
        sku: "",
        purposeLabel: "",
        statusLabel: "รอเคลียร์เงินสำรอง",
      }),
    },
    "",
    on,
  );
  return mutate(
    db,
    { role: "owner" },
    "income",
    {
      item: "เงินโอนต้นฉบับ",
      amount: "730",
      status: "paid",
      purpose: "project",
      project: "nn-x-delivery",
      importedAccounting: JSON.stringify({
        statusLabel: "รอยืนยันเหตุผลการโอน",
      }),
    },
    "",
    on,
  );
}

/** Opening is not income; staff-paid expenses reduce remaining money before reimbursement. */
export function cashOpeningDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  let db = mutate(
    emptyDb,
    owner,
    "config",
    {
      cashOpeningBalances: JSON.stringify([
        {
          id: "opening-demo",
          date: `${on.slice(0, 7)}-01`,
          amount: "1000",
          purpose: "project",
          project: "nn-x-delivery",
          note: "Opening cash from prior books",
        },
      ]),
    },
    "",
    on,
  );
  const notes: [NoteKind, Values][] = [
    [
      "income",
      { incomeType: "other", item: "รายรับ", amount: "300", status: "paid" },
    ],
    [
      "expense",
      {
        itemType: "ขนส่ง",
        item: "ค่ารถ",
        source: "transfer",
        amount: "100",
        status: "paid",
      },
    ],
    [
      "expense",
      {
        itemType: "ขนส่ง",
        item: "พนักงานออกค่ารถ",
        source: "advance",
        payer: "พี่หญิง",
        amount: "40",
        status: "paid",
      },
    ],
  ];
  for (const [kind, values] of notes)
    db = mutate(
      db,
      owner,
      kind,
      { ...values, purpose: "project", project: "nn-x-delivery" },
      "",
      on,
    );
  return db;
}

export const reimbursedOpeningDb = (on = day) =>
  mutate(
    cashOpeningDb(on),
    { role: "owner" },
    "reimburse",
    { payer: "พี่หญิง", amount: "10" },
    "",
    on,
  );

/** Project Finance keeps Paragon's Accounting notes apart from the shop's other money. */
export function paragonFinanceDb(on = day): Database {
  const notes: [NoteKind, Values][] = [
    [
      "expense",
      {
        itemType: "การตลาด",
        item: "พื้นที่กิจกรรม Paragon",
        amount: "12000",
        status: "paid",
      },
    ],
    [
      "income",
      {
        incomeType: "other",
        item: "รายรับกิจกรรม Paragon",
        amount: "20000",
        status: "paid",
      },
    ],
  ];
  return notes.reduce(
    (db, [kind, values]) =>
      mutate(
        db,
        { role: "owner" },
        kind,
        {
          ...values,
          purpose: "project",
          project: "nn-x-prg",
        },
        "",
        on,
      ),
    sampleData(on),
  );
}

/** Paragon Finance's sample with two projects deleted (`removed`): Paragon, which its notes
 *  still name (no 「ลบถาวร」), and "Nerdnuea x ICONSIAM", which no note names. */
export function removedProjectsDb(on = day): Database {
  const db = paragonFinanceDb(on);
  return mutate(
    db,
    { role: "owner" },
    "config",
    {
      projects: JSON.stringify([
        ...projects(db.config).map((p) =>
          p.slug === "nn-x-prg" ? { ...p, removed: "1" } : p,
        ),
        {
          slug: "nerdnuea-x-iconsiam",
          name: "Nerdnuea x ICONSIAM",
          removed: "1",
        },
      ]),
    },
    "",
    on,
  );
}

/** Daily sheets on a new system: both branches took their first stock in on both sheets two
 *  days before `on` (รับเพิ่ม on that day's sheet) and saved the sheets of the day before;
 *  nothing is saved on `on` yet.
 *  ศาลาแดง: 10 กก. of meat received on `on` (รับเข้าอัตโนมัติ), a meat waste and a material waste with
 *  their reasons. มีนบุรี: a chili waste with no reason and no reporter (ยังไม่ได้จด). */
export function sheetsDb(on = day): Database {
  const back = (days: number) =>
    new Date(Date.parse(on) - days * 86400000).toISOString().slice(0, 10);
  const saladaeng = accountById("saladaeng")!;
  const minburi = accountById("minburi")!;
  const [first, second] = materialList(seed);
  const notes: [Actor, NoteKind, Values, string][] = [
    [
      saladaeng,
      "daily",
      {
        sheet: "meat",
        "received.meat": "24",
        "received.rice": "30",
        "received.chili": "120",
        reporter: "น้องฝน",
      },
      back(2),
    ],
    [
      saladaeng,
      "daily",
      {
        sheet: "materials",
        [`received.${first.id}`]: "500",
        [`received.${second.id}`]: "300",
        reporter: "น้องฝน",
      },
      back(2),
    ],
    [
      minburi,
      "daily",
      {
        sheet: "meat",
        "received.meat": "40",
        "received.chili": "60",
        reporter: "พี่เอ",
      },
      back(2),
    ],
    [
      minburi,
      "daily",
      {
        sheet: "materials",
        [`received.${first.id}`]: "380",
        reporter: "พี่เอ",
      },
      back(2),
    ],
    [
      saladaeng,
      "daily",
      {
        sheet: "meat",
        "used.meat": "3.3",
        "waste.meat": "0.3",
        "reason.meat": "เนื้อตกพื้น",
        "used.rice": "2",
        "used.chili": "4",
        reporter: "น้องฝน",
      },
      back(1),
    ],
    [
      saladaeng,
      "daily",
      {
        sheet: "materials",
        [`used.${first.id}`]: "28",
        [`used.${second.id}`]: "32",
        [`waste.${second.id}`]: "4",
        [`reason.${second.id}`]: "ซองชำรุด",
        reporter: "น้องฝน",
      },
      back(1),
    ],
    [
      minburi,
      "daily",
      {
        sheet: "meat",
        "used.meat": "2.4",
        "used.chili": "6",
        "waste.chili": "2",
      },
      back(1),
    ],
    [
      minburi,
      "daily",
      { sheet: "materials", [`used.${first.id}`]: "20", reporter: "พี่เอ" },
      back(1),
    ],
    [saladaeng, "receive", { kg: "10" }, on],
  ];
  return notes.reduce(
    (db, [by, kind, values, date]) => mutate(db, by, kind, values, "", date),
    emptyDb,
  );
}
/** The name the Owner's stock stories still import: rename there, then drop this. */
export const countedDb = sheetsDb;

/** Direct meat stock has no PO or cost; its transfer follows the usual branch receipt. */
export function directMeatDb(on = day, pending = false): Database {
  const owner = accountById("owner")!;
  let db = mutate(
    structuredClone(seed),
    owner,
    "meatStock",
    {
      meatType: "meat-cooked",
      qty: "100",
      note: "ยอดเนื้อพร้อมใช้ที่คลังกลาง",
    },
    "",
    on,
  );
  if (pending)
    db = mutate(
      db,
      owner,
      "transfer",
      { meatType: "meat-cooked", qty: "20", to: "ศาลาแดง", receive: "confirm" },
      "",
      on,
    );
  return db;
}

/** `db` with a note saved before the guard of 2026-12-18 (`balanceBlock`), laid in as it
 *  stands: `mutate` now refuses one that takes a balance below zero, and old data has them. */
export const withOldNote = (
  db: Database,
  note: Pick<Entry, "kind" | "role" | "date" | "values"> & Partial<Entry>,
): Database => ({
  ...db,
  entries: [
    ...db.entries,
    {
      id: `old-note-${db.entries.length}`,
      lotId: "",
      branch: "",
      at: `${note.date}T05:00:00.000Z`,
      ...note,
    },
  ],
});
