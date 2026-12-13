// Databases for organism stories, built by the real `mutate` so every derived number
// (stock, cost, yield) is what the app would show.
import { accountById } from "@/lib/accounts";
import {
  legacySale,
  materialList,
  meatTypes,
  confirmCount,
  entries,
  mutate,
  payCategories,
  products,
  salesChannels,
  skuCatalogue,
  seed,
  suppliers,
  type Actor,
  type Database,
  type NoteKind,
  type Values,
} from "@/lib/store";
import { sampleData } from "@/lib/store/demo";
import { shiftDays } from "@/lib/pickers";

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

/** Settings adds an asset before a story records a purchase of it. */
export const withSku = (db: Database, name: string, on = day): Database =>
  mutate(
    db,
    { role: "owner" },
    "config",
    {
      skuNames: JSON.stringify([
        ...skuCatalogue(db).filter(
          (item) => !item.material && !item.ingredient,
        ),
        { sku: "", name },
      ]),
    },
    "",
    on,
  );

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
          unit: "กก.",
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
        { id: "meat-wagyu", name: "วากิว · ใบพาย", unit: "กก.", stage: "raw" },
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
    mutate(
      emptyDb,
      { role: "owner" },
      "config",
      {
        suppliers: JSON.stringify([
          { id: "foodiva", name: "Foodiva" },
          { id: "sup-original", name: "ผู้ขายต้นฉบับ" },
        ]),
      },
      "",
      on,
    ),
    { role: "owner" },
    "expense",
    {
      // ค่าแรง has no item list yet and keeps no detail or vendor.
      itemType: "ค่าแรง",
      item: "พี่หญิง",
      amount: "20000",
      source: "credit",
      status: "paid",
      warehouse: "central",
      purpose: "project",
      project: "Nerdnuea x LINE MAN",
      importedAccounting: JSON.stringify({
        sourceLabel: "โอนจากบัญชีร้าน",
        itemType: "ค่าแรง",
        sku: "",
        purposeLabel: "",
        statusLabel: "รอตรวจสลิป",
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
      // รายการ is a Select now: a workbook name not in its list goes in as อื่นๆ.
      incomeType: "other",
      reference: "RC-IMP-0730",
      item: "อื่นๆ",
      amount: "730",
      status: "paid",
      purpose: "project",
      project: "Nerdnuea x LINE MAN",
      importedAccounting: JSON.stringify({
        statusLabel: "รอยืนยันเหตุผลการโอน",
      }),
    },
    "",
    on,
  );
}

/** Opening is not income; every expense reduces the remaining money. */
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
          project: "Nerdnuea x LINE MAN",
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
      {
        incomeType: "other",
        reference: "RC-OPEN-0300",
        item: "อื่นๆ",
        amount: "300",
        status: "paid",
      },
    ],
    [
      "expense",
      {
        itemType: "อื่นๆ",
        item: "ค่ารถ",
        source: "transfer",
        amount: "100",
        status: "paid",
        warehouse: "central",
      },
    ],
    [
      "expense",
      {
        itemType: "อื่นๆ",
        item: "ค่าทางด่วน",
        source: "credit",
        amount: "40",
        status: "paid",
        warehouse: "central",
      },
    ],
  ];
  for (const [kind, values] of notes)
    db = mutate(
      db,
      owner,
      kind,
      { ...values, purpose: "project", project: "Nerdnuea x LINE MAN" },
      "",
      on,
    );
  return db;
}

/** Project Finance keeps Paragon's Accounting notes apart from the shop's other money. */
export function paragonFinanceDb(on = day): Database {
  const notes: [NoteKind, Values][] = [
    [
      "expense",
      {
        itemType: "อื่นๆ",
        item: "พื้นที่กิจกรรม Paragon",
        source: "transfer",
        amount: "12000",
        status: "paid",
        warehouse: "central",
      },
    ],
    [
      "income",
      {
        incomeType: "other",
        reference: "INV-PRG-0001",
        item: "อื่นๆ",
        detail: "รายรับกิจกรรม Paragon",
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
          project: "Nerdnuea x Paragon",
        },
        "",
        on,
      ),
    sampleData(on),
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

/** Direct meat stock has no PO or cost. `sent`: 20 kg of it sent to ศาลาแดง, waiting for its receipt (T10). */
export function directMeatDb(on = day, sent = false): Database {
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
  if (sent)
    db = mutate(
      db,
      owner,
      "transfer",
      { meatType: "meat-cooked", qty: "20", to: "ศาลาแดง" },
      "",
      on,
    );
  return db;
}

/** A count correction may leave the direct balance negative while its name remains editable. */
export const negativeDirectMeatDb = (on: string) =>
  mutate(
    directMeatDb(on),
    { role: "owner" },
    "meatStock",
    { meatType: "meat-cooked", qty: "-120", note: "ปรับยอดตรวจนับ" },
    "",
    on,
  );

/** T09–T12: the direct meat stock (100 kg at the central warehouse) with 20 kg sent to
 *  ศาลาแดง and waiting for its receipt (MV-number), 10 kg sent and received short (8 kg, so
 *  ค้างตรวจ 2 kg), and a draft to มีนบุรี kept with no quantity. The past-day notes stand on
 *  `on` − 2 days, so editing them asks 「เหตุผลที่แก้」. */
export function transferDb(on = day): Database {
  const owner = accountById("owner")!;
  const before = new Date(Date.parse(on) - 2 * 86400000)
    .toISOString()
    .slice(0, 10);
  const move =
    (values: Values, date = on) =>
    (db: Database) =>
      mutate(
        db,
        owner,
        "transfer",
        { meatType: "meat-cooked", from: "central", ...values },
        "",
        date,
      );
  let db = directMeatDb(before);
  db = move({ qty: "10", to: "ศาลาแดง" }, before)(db);
  const received = db.entries.at(-1)!.id;
  db = mutate(
    db,
    accountById("saladaeng")!,
    "transferReceive",
    {
      transferId: received,
      receivedQty: "8",
      receiver: "น้องฝน",
      note: "ถุงรั่ว 2 กก.",
    },
    "",
    before,
  );
  db = move({ qty: "20", to: "ศาลาแดง" })(db);
  return move({ draft: "1", to: "มีนบุรี" })(db);
}

/** Projects and investment budgets (2026-12-13): the sample with capital put in, a budget for
 *  the company and each project of the seed, and spends tagged by category; the Paragon booth
 *  spends past its budget (a warning, never refused). */
export function investmentDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  let db = mutate(
    sampleData(on),
    owner,
    "income",
    { incomeType: "capital", amount: "800000", detail: "ผู้ถือหุ้น" },
    "",
    on,
  );
  db = mutate(
    db,
    owner,
    "config",
    {
      investBudgets: JSON.stringify({
        company: 120000,
        "Nerdnuea x LINE MAN": 500000,
        "Nerdnuea x Paragon": 40000,
      }),
    },
    "",
    on,
  );
  const spends: [string, string, string, string][] = [
    ["company", "admin", "จดทะเบียนบริษัท", "15000"],
    ["Nerdnuea x LINE MAN", "equip", "ตู้แช่", "85000"],
    ["Nerdnuea x LINE MAN", "fitout", "ตกแต่งครัว", "120000"],
    ["Nerdnuea x Paragon", "fitout", "โครงบูธ Paragon + ป้าย", "48000"],
  ];
  for (const [project, investCategory, item, amount] of spends)
    db = mutate(
      db,
      owner,
      "expense",
      {
        source: "transfer",
        itemType: "อื่นๆ",
        item,
        amount,
        investCategory,
        purpose: project === "company" ? "company" : project,
        warehouse: "central",
      },
      "",
      on,
    );
  return db;
}

/** The sample on `on` (in the Paragon booth's dates) plus the booth's days from the 1st:
 *  cash and QR pieces with their reports, a box given away on the 2nd, and the 3rd jotted
 *  as not open (2026-12-13). The branches' sales, gifts and closed day are the sample's. */
export function projectSalesDb(on = "2026-12-05"): Database {
  const booth: Actor = { role: "branch", branch: "pt-1", actor: "owner" };
  let db = sampleData(on);
  const dayOf = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;
  for (let d = 1; dayOf(d) < on; d++)
    db = mutate(
      db,
      booth,
      "sale",
      d === 3
        ? { closed: "1" }
        : {
            "qty.box.sales.cash": String(10 + d),
            "sales.cash": String((10 + d) * 350),
            "qty.box.sales.qr": String(4 + d),
            "sales.qr": String((4 + d) * 350),
            ...(d === 2 && { "gift.box": "1", giftTo: "ลูกค้าประจำ" }),
          },
      "",
      dayOf(d),
    );
  return db;
}

/** Counts (2026-12-13): the sample on `on` with มีนบุรี's count of a material short and damaged
 *  (waiting for the Owner), ศาลาแดง's matching the system, a count at ศาลาแดง the Owner sent
 *  back (ให้นับใหม่), and one at the central warehouse the Owner confirmed. */
export function stockCountDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  const count = (by: Actor, values: Values) => (db: Database) =>
    mutate(db, by, "stockCount", values, "", on);
  let db = sampleData(on);
  db = count(
    { role: "branch", branch: "มีนบุรี" },
    {
      item: "m2",
      qty: "100",
      damaged: "1",
      reason: "เสียหาย/หมดอายุ",
      note: "กล่องเปียก 1 · หาไม่เจอ",
    },
  )(db);
  // What the system holds of ศาลาแดง's m1 (the figure a count stamps).
  const held = count(owner, {
    place: "ศาลาแดง",
    item: "m1",
    qty: "0",
    reason: "อื่น ๆ",
    note: "-",
  })(db).entries.at(-1)!.values.before;
  db = count(
    { role: "branch", branch: "ศาลาแดง" },
    { item: "m1", qty: held },
  )(db);
  db = count(owner, {
    place: "ศาลาแดง",
    item: "m2",
    qty: "1",
    reason: "สูญหาย/ไม่ทราบสาเหตุ",
  })(db);
  db = mutate(
    db,
    owner,
    "entryEdit",
    {
      targetId: db.entries.at(-1)!.id,
      values: JSON.stringify({ recountNote: "ตัวเลขห่างจากเมื่อวานมาก" }),
    },
    "",
    on,
  );
  db = count(owner, {
    place: "central",
    item: "m1",
    qty: "5",
    reason: "นับผิดรอบก่อน",
  })(db);
  return confirmCount(db, owner, entries(db, "stockCount").at(-1)!.id);
}

/** The sample plus three supply POs of แพ็คดี (credit 30 days, Inventory 2026-12-13): one to
 *  the central warehouse received short (รับไม่ครบ, an expiry on a line, owed in Accounting),
 *  one to ศาลาแดง still waiting (รอรับของ) and one cancelled. */
export function supplyOrdersDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  const before = (days: number) =>
    new Date(Date.parse(on) - days * 86400000).toISOString().slice(0, 10);
  let db = sampleData(on);
  db = mutate(
    db,
    owner,
    "config",
    {
      suppliers: JSON.stringify(
        suppliers(db.config).map(({ creditDays, ...row }) => ({
          ...row,
          creditDays: row.name === "แพ็คดี" ? "30" : (creditDays ?? ""),
        })),
      ),
    },
    "",
    before(10),
  );
  const material = materialList(db)[0];
  const ingredient = JSON.parse(db.config.ingredientList)[0] as Values;
  const order = (to: string, date: string, lines: Values[]) => {
    db = mutate(
      db,
      owner,
      "supplyOrder",
      { supplier: "แพ็คดี", to, lines: JSON.stringify(lines) },
      "",
      date,
    );
    return db.entries.at(-1)!.id;
  };
  const first = order("central", before(5), [
    { item: material.id, qty: "200", price: "3.5" },
    { item: ingredient.id, qty: "20", price: "45" },
  ]);
  db = mutate(
    db,
    owner,
    "supplyReceive",
    {
      orderId: first,
      lines: JSON.stringify([
        { item: material.id, qty: "180" },
        { item: ingredient.id, qty: "20", expiry: before(-60) },
      ]),
      invoiceNumber: "PK-6612",
    },
    "",
    before(3),
  );
  order("ศาลาแดง", before(1), [
    { item: material.id, qty: "100", price: "3.5" },
  ]);
  const third = order("central", before(2), [
    { item: ingredient.id, qty: "5", price: "45" },
  ]);
  return mutate(
    db,
    owner,
    "entryEdit",
    { targetId: third, values: JSON.stringify({ cancelled: "1" }) },
    "",
    on,
  );
}

/** Menu & Recipe (2026-12-13, mockup): the sample with four menus beside the box, each with its
 *  หมวด, its projects, a recipe of meat and a paper bag, and a price on every channel of its
 *  projects (the brisket's other cost a %; the salad's box has no cost yet), plus five days of
 *  their sales at both branches; the jerky, Paragon's alone, has none. */
export function menuDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  const base = sampleData(on);
  const delivery = "Nerdnuea x LINE MAN";
  const paragon = "Nerdnuea x Paragon";
  const box = products(base.config)[0];
  const menu = (
    id: string,
    name: string,
    category: string,
    projects: string[],
    meat: number,
    more: string[] = [],
  ) => ({
    id,
    name,
    category,
    projects,
    items: [
      { id: "meat", qty: String(meat) },
      ...["m4", ...more].map((item) => ({ id: item, qty: "1" })),
    ],
  });
  let db = mutate(
    base,
    owner,
    "config",
    {
      products: JSON.stringify([
        {
          id: box.id,
          name: box.name,
          items: [...box.items].map(([id, qty]) => ({ id, qty: String(qty) })),
        },
        menu(
          "p-rib",
          "ข้าวซี่โครงรมควัน",
          "ข้าวกล่อง",
          [delivery, paragon],
          100,
        ),
        menu("p-brisket", "ข้าวบริสเก็ต", "ข้าวกล่อง", [delivery], 120),
        menu("p-salad", "สลัดเนื้อรมควัน", "สลัด", [delivery], 50, ["m6"]),
        menu("p-jerky", "เนื้อแดดเดียว", "ของทานเล่น", [paragon], 60),
      ]),
      productMoney: JSON.stringify([
        {
          id: "p-rib",
          cost: "8",
          prices: {
            lineMan: "259",
            "sales.grab": "289",
            "sales.cash": "239",
            "sales.qr": "239",
          },
          channels: ["lineMan", "sales.grab", "sales.cash", "sales.qr"],
        },
        {
          id: "p-brisket",
          cost: "10",
          otherMode: "pct",
          prices: { lineMan: "329", "sales.grab": "359" },
          channels: ["lineMan", "sales.grab"],
        },
        {
          id: "p-salad",
          cost: "5",
          prices: { lineMan: "159", "sales.grab": "179" },
          channels: ["lineMan", "sales.grab"],
        },
        {
          id: "p-jerky",
          cost: "5",
          prices: { "sales.cash": "199", "sales.qr": "199" },
          channels: ["sales.cash", "sales.qr"],
        },
      ]),
      effectiveFrom: "2020-01-01",
    },
    "",
    on,
  );
  for (let d = 5; d >= 1; d--)
    for (const [i, branch] of ["ศาลาแดง", "มีนบุรี"].entries()) {
      // The sample has มีนบุรี closed two days ago.
      if (i && d === 2) continue;
      db = mutate(
        db,
        { role: "branch", branch },
        "sale",
        {
          "qty.p-rib.lineMan": String(14 + ((d + i) % 4)),
          "qty.p-rib.sales.grab": String(4 + (d % 3)),
          "qty.p-brisket.lineMan": String(9 + i),
          "qty.p-salad.sales.grab": String(2 + (d % 2)),
        },
        "",
        shiftDays(on, -d),
      );
    }
  return db;
}

/** Staff (2026-12-13): the sample with 「รายชื่อพนักงาน」 (two daily members at the branches, one
 *  monthly at the central warehouse, added on the 1st of `on`'s month), their work days from the
 *  1st up to `on` (OT on some), and a wage paid to the first by name. */
export function staffDb(on = day): Database {
  const owner: Actor = { role: "owner" };
  const first = `${on.slice(0, 7)}-01`;
  let db = mutate(
    sampleData(on),
    owner,
    "config",
    {
      staffList: JSON.stringify([
        {
          name: "แพร",
          role: "หน้าร้าน",
          type: "daily",
          rate: "500",
          ot: "80",
          place: "ศาลาแดง",
        },
        {
          name: "บอส",
          role: "ครัว",
          type: "daily",
          rate: "450",
          ot: "70",
          place: "มีนบุรี",
        },
        {
          name: "ต้น",
          role: "คลังกลาง",
          type: "monthly",
          rate: "15500",
          place: "central",
        },
      ]),
    },
    "",
    first,
  );
  const last = Math.min(5, Number(on.slice(8, 10)));
  for (let d = 1; d <= last; d++) {
    const date = `${on.slice(0, 8)}${String(d).padStart(2, "0")}`;
    db = mutate(
      db,
      owner,
      "workDay",
      { staff: "ST-0001", place: "ศาลาแดง", days: "1", ot: d % 2 ? "2" : "" },
      "",
      date,
    );
    db = mutate(
      db,
      owner,
      "workDay",
      { staff: "ST-0002", place: "มีนบุรี", days: d === 2 ? "0.5" : "1" },
      "",
      date,
    );
  }
  return mutate(
    db,
    owner,
    "expense",
    {
      source: "transfer",
      itemType: "ค่าแรง",
      staff: "ST-0001",
      amount: "1000",
      purpose: "Nerdnuea x LINE MAN",
      warehouse: "ศาลาแดง",
    },
    "",
    on,
  );
}
