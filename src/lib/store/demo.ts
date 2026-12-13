/** The approved sample's data set (Design/Account Stocking/ตัวอย่างหน้าเว็บ v2.html), built
 *  through `mutate`: Storybook fixtures, `?state=sample` of the local database, the smoke tests. */
import { defaults } from "../forms";
import {
  branches,
  centralPlace,
  rawMeatTypes,
  configMaterials,
  ingredientList,
  paragonProject,
  seed,
  type Actor,
  type Database,
  type NoteKind,
} from "./model";
import { adjustStock, mutate } from "./mutate";
const owner: Actor = { role: "owner" };
/** 35 days that end on `endDate` (today at most: `mutate` takes no future date). Three POs
 *  รมควัน: one complete (one round, its invoice), one with a first round received at Chef
 *  House only, one bought with nothing sent yet. PO เนื้อ 1 has its invoice and its waste
 *  received; PO เนื้อ 2 still waits for its waste and its invoice. ศาลาแดง has a note today
 *  and no sale yet, and a sale with no money typed: both show the yellow. Each branch took the
 *  rest of its first stock in ten days ago (รับเพิ่ม on that day's sheets) and saved its daily
 *  sheets since (some with waste, one waste with no reason); มีนบุรี was closed two days ago (no sheet, no sale: nothing is asked of
 *  that day, jotted as not selling); today's sheets are not saved yet. The daily sheets and the
 *  gift notes are kept as old notes (2026-12-13): they move no stock but the gifts. */
export function sampleData(endDate: string): Database {
  let db = structuredClone(seed);
  const add = (
    by: Actor | string,
    kind: NoteKind,
    daysAgo: number,
    time: string,
    values: Record<string, string | number>,
    lotId = "",
  ) => {
    const date = new Date(Date.parse(endDate) - daysAgo * 86400000)
      .toISOString()
      .slice(0, 10);
    db = mutate(
      db,
      typeof by === "string" ? { role: "branch", branch: by } : by,
      kind,
      {
        ...defaults(kind),
        ...Object.fromEntries(
          Object.entries(values).map(([key, value]) => [key, String(value)]),
        ),
      },
      lotId,
      date,
    );
    // When the sample says it was jotted.
    const entry = db.entries.at(-1)!;
    entry.at = new Date(`${date}T${time}:00+07:00`).toISOString();
    return entry.lotId;
  };
  const [saladaeng, minburi] = branches;
  const ago = (days: number) =>
    new Date(Date.parse(endDate) - days * 86400000).toISOString().slice(0, 10);
  // 「รายการวัตถุดิบ」: the two ingredients of the branches' Stock sheets (ING-0001, ING-0002).
  const [rice, chili] = ["ing-rice", "ing-chili"];
  db = mutate(
    db,
    owner,
    "config",
    {
      // This sample predates cooked types and their product recipe.
      meatTypes: JSON.stringify(rawMeatTypes(seed.config)),
      // A booth that ended before the sample's last month: sample data only (2026-12-13).
      projects: JSON.stringify([
        ...JSON.parse(seed.config.projects),
        {
          id: "central-world",
          name: "Nerdnuea x Central World",
          slug: "central-world",
          type: "booth",
          points: [
            {
              id: "pt-2",
              name: "บูธ Central World",
              from: ago(34),
              to: ago(28),
              channels: ["sales.cash", "sales.qr"],
              rent: "15000",
            },
          ],
        },
      ]),
      boxRecipe: "[]",
      ingredientList: JSON.stringify([
        { id: rice, name: "ข้าวเหนียวดิบ", unit: "กก." },
        { id: chili, name: "น้ำพริก", unit: "หลอด" },
        { id: "ing-ground-chili", name: "พริกป่น", unit: "ชิ้น" },
      ]),
      skuNames: JSON.stringify(
        ["เครื่องชั่งดิจิทัล", "ตู้เย็น", "เครื่องซีลสูญญากาศ"].map((name) => ({
          sku: "",
          name,
        })),
      ),
      suppliers: JSON.stringify([
        { id: "foodiva", name: "Foodiva" },
        { id: "sup-chef-house", name: "Chef House" },
        ...[
          "ร้านเครื่องเขียนสีลม",
          "แพ็คดี",
          "ไทยสเกล",
          "ตลาดไท",
          "โฮมโปร",
          "โรงพิมพ์กล่อง",
          "ช่างเย็นเซอร์วิส",
        ].map((name, i) => ({ id: `sup-demo-${i}`, name })),
      ]),
    },
    "",
    new Date(Date.parse(endDate) - 35 * 86400000).toISOString().slice(0, 10),
  );
  // Product registers the packaging before any Accounting purchase refers to it.
  db = mutate(
    db,
    owner,
    "config",
    {
      materialList: JSON.stringify([
        ...configMaterials(db.config),
        { id: "demo-vacuum-bag", name: "ถุงสูญญากาศ", unit: "ชิ้น" },
      ]),
    },
    "",
    new Date(Date.parse(endDate) - 35 * 86400000).toISOString().slice(0, 10),
  );
  // Two menus of the booths only, priced on their cash and QR channels (Menu & Recipe), so a
  // booth's sale sheet has more than the box to count.
  const booths = [paragonProject, "central-world"];
  const boothMenus = [
    [
      "menu-jerky",
      "เนื้อแดดเดียว ถุงเล็ก",
      "ถุง",
      "159",
      [
        ["meat", "80"],
        ["m2", "1"],
      ],
    ],
    ["menu-chili", "น้ำพริกเนื้อ", "กระปุก", "89", [[chili, "1"]]],
  ] as const;
  db = mutate(
    db,
    owner,
    "config",
    {
      products: JSON.stringify([
        { id: "box", name: "กล่องมาตรฐาน", items: [] },
        ...boothMenus.map(([id, name, unit, , items]) => ({
          id,
          name,
          unit,
          category: "ขายหน้าบูธ",
          projects: booths,
          items: items.map(([item, qty]) => ({ id: item, qty })),
        })),
      ]),
      productMoney: JSON.stringify(
        boothMenus.map(([id, , , price]) => ({
          id,
          price,
          channels: ["sales.cash", "sales.qr"],
        })),
      ),
    },
    "",
    new Date(Date.parse(endDate) - 35 * 86400000).toISOString().slice(0, 10),
  );
  const po1 = add(owner, "purchase", 24, "10:05", {
    supplier: "Foodiva",
    // 20 of the 220 are waste: the 200 left all went to the smoker.
    orderedKg: 220,
    wasteKg: 20,
    price: 700,
  });
  const lines = (...rows: [string, number][]) =>
    JSON.stringify(rows.map(([poLotId, kg]) => ({ poLotId, kg: String(kg) })));
  const lot1 = add(owner, "smokeOrder", 23, "09:30", { rawKg: 200 });
  add(
    owner,
    "dispatch",
    22,
    "08:10",
    { dispatchKg: 200, poLines: lines([po1, 200]), plate: "2กข 4471" },
    lot1,
  );
  add(
    owner,
    "meatInvoice",
    21,
    "10:00",
    { invoiceNumber: "INV-F-0912", netPayable: 140000 },
    po1,
  );
  add(owner, "ownerWasteReceive", 21, "15:00", { receiver: "Owner" }, po1);
  add(owner, "pay", 22, "08:40", {
    category: "transport",
    amount: 3500,
    detail: "รถห้องเย็นไปเชียงใหม่",
  });
  add(owner, "pay", 20, "14:00", {
    category: "meat",
    amount: 70000,
    detail: "มัดจำค่าเนื้อ",
    supplier: "Foodiva",
  });
  add(owner, "pay", 18, "11:20", {
    category: "packaging",
    amount: 103750,
    detail: "มัดจำกล่องล็อตใหม่",
    item: "m1",
    qty: 6000,
    branch: saladaeng,
    supplier: "โรงพิมพ์กล่อง",
    fullAmount: 149400,
  });
  add(owner, "cmReceive", 21, "13:15", { receivedKg: 199.2 }, lot1);
  add(owner, "pay", 16, "15:30", {
    category: "capex",
    amount: 12900,
    detail: "เตาอุ่นอาหาร 1 เครื่อง",
  });
  add(owner, "smoked", 16, "18:00", { smokedKg: 104, boxes: 18 }, lot1);
  add(owner, "return", 15, "16:45", { returnKg: 104, plate: "3ขค 1180" }, lot1);
  add(
    owner,
    "smokingInvoice",
    14,
    "10:00",
    { netPayable: 24000, invoiceNumber: "INV-CH-031" },
    lot1,
  );
  add(saladaeng, "receive", 14, "11:30", { kg: 40 }, lot1);
  add(minburi, "receive", 14, "12:10", { kg: 30 }, lot1);
  add(owner, "pay", 12, "09:00", {
    category: "marketing",
    amount: 5000,
    detail: "ยิงโฆษณา",
    source: "credit",
  });
  add(owner, "pay", 10, "13:40", {
    category: "smoke",
    amount: 24000,
    detail: "ค่ารม PO รมควันแรก",
    supplier: "Chef House",
    // Paid from its row on Accounting 「ค้างชำระ」: this PO alone, now closed.
    poLotId: lot1,
  });
  add(owner, "purchase", 9, "10:20", {
    supplier: "Foodiva",
    orderedKg: 150,
    wasteKg: 15,
    price: 700,
  });
  const po2 = db.entries.at(-1)!.lotId;
  const lot2 = add(owner, "smokeOrder", 8, "09:10", { rawKg: 300 });
  add(
    owner,
    "dispatch",
    7,
    "08:00",
    { dispatchKg: 100, poLines: lines([po2, 100]) },
    lot2,
  );
  add(owner, "cmReceive", 6, "13:00", { receivedKg: 99.5 }, lot2);
  add(owner, "pay", 6, "10:30", {
    category: "ingredient",
    amount: 2400,
    detail: "น้ำพริกหลอด",
    item: chili,
    qty: 200,
    branch: minburi,
  });
  add(owner, "pay", 4, "16:00", {
    category: "other",
    amount: 8000,
    detail: "ค่าซ่อมตู้แช่",
  });
  add(saladaeng, "receive", 5, "11:00", { kg: 20 }, lot1);
  add(saladaeng, "influencerBox", 3, "15:20", {
    influencer: "@kinkubnong",
    boxes: 6,
    shippingFee: 180,
  });
  // Today ศาลาแดง is open (this note) with no sale yet: its sale is due, the day is yellow.
  add(saladaeng, "influencerBox", 0, "11:40", {
    influencer: "@bkkfoodie",
    boxes: 2,
  });
  /* The daily sheets (V2-CAL-10): a branch starts empty. Its meat came in by the receipts of
   * 14 days ago and ศาลาแดง's boxes (m1) by the Owner's payment of 18 days ago; ten days ago
   * both sheets take the rest in (รับเพิ่ม), then a sheet a day. `figures` is a row per item:
   * [id, used, waste?, reason?, received?]. */
  const first = (qty: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(qty).map(([id, n]) => [`received.${id}`, n]),
    );
  const sheet = (
    figures: [string, number, number?, string?, number?][],
  ): Record<string, string | number> =>
    Object.fromEntries(
      figures.flatMap(([id, used, waste, reason, received]) =>
        Object.entries({ used, waste, reason, received })
          .filter(([, value]) => value !== undefined)
          .map(([figure, value]) => [`${figure}.${id}`, value!]),
      ),
    );
  add(saladaeng, "daily", 10, "08:00", {
    sheet: "meat",
    reporter: "น้องฝน",
    ...first({ [rice]: 30, [chili]: 120 }),
  });
  add(saladaeng, "daily", 10, "08:05", {
    sheet: "materials",
    reporter: "น้องฝน",
    ...first({ m2: 900, m3: 1200, m4: 240, m6: 300, m9: 12 }),
  });
  add(minburi, "daily", 10, "08:10", {
    sheet: "meat",
    reporter: "พี่เอ",
    ...first({ meat: 10, [chili]: 60 }),
  });
  add(minburi, "daily", 10, "08:15", {
    sheet: "materials",
    reporter: "พี่เอ",
    ...first({ m1: 380, m2: 420, m3: 600, m4: 90, m6: 110, m9: 8 }),
  });
  for (let d = 9; d >= 1; d--)
    for (const [bi, branch] of branches.entries()) {
      // The day มีนบุรี was closed.
      if (branch === minburi && d === 2) continue;
      const boxes = 20 + ((d * 37 + bi * 11) % 16);
      const reporter = bi ? "พี่เอ" : "น้องฝน";
      add(branch, "daily", d, bi ? "21:35" : "21:20", {
        sheet: "meat",
        reporter,
        ...sheet([
          // ศาลาแดง: a waste with its reason. มีนบุรี: one with none (yellow).
          branch === saladaeng && d === 1
            ? ["meat", (boxes * 12 + 30) / 100, 0.3, "เนื้อตกพื้น"]
            : ["meat", (boxes * 12) / 100],
          ...(branch === saladaeng ? [[rice, 2] as [string, number]] : []),
          branch === minburi && d === 1 ? [chili, 6, 2] : [chili, 4],
        ]),
      });
      add(branch, "daily", d, bi ? "21:40" : "21:25", {
        sheet: "materials",
        reporter,
        ...sheet([
          ["m1", boxes],
          ["m2", boxes],
          ["m3", boxes],
          branch === saladaeng && d === 4
            ? ["m4", 14, 4, "ถุงเปียกน้ำ"]
            : ["m4", 10],
          // Bought by hand that day, typed on the sheet.
          d === 5 ? ["m6", 12, undefined, undefined, 50] : ["m6", 12],
        ]),
      });
    }
  for (const [index, [employee, amount]] of [
    ["พี่เอ", 25000],
    ["น้องฝน", 18000],
    ["น้องบีม", 16500],
  ].entries())
    // Payroll is an expense of ค่าแรง, the employee its item.
    add(owner, "expense", 2, `17:0${index}`, {
      source: "transfer",
      itemType: "ค่าแรง",
      item: employee,
      amount,
      purpose: "company",
      warehouse: centralPlace,
    });
  add(owner, "pay", 30, "09:00", {
    category: "rent",
    amount: 20500,
    detail: "ค่าเช่าครัว",
  });
  add(owner, "pay", 8, "10:10", {
    category: "transport",
    amount: 300,
    detail: "ค่าส่งกล่อง",
  });
  add(saladaeng, "pay", 1, "08:20", {
    category: "ingredient",
    amount: 1200,
    detail: "ข้าวเหนียว 20 กก.",
    item: rice,
    qty: 20,
  });
  // The purchase ledger's hand-jotted rows (Accounting): every source, an item
  // bought twice (one SKU), a project's and the office's.
  add(owner, "expense", 20, "16:00", {
    source: "credit",
    reference: "RC-6701",
    itemType: "อื่นๆ",
    item: "กระดาษ A4",
    detail: "80 แกรม 5 รีม",
    vendor: "ร้านเครื่องเขียนสีลม",
    qty: 5,
    amount: 650,
    purpose: "company",
    warehouse: centralPlace,
  });
  add(owner, "expense", 15, "11:00", {
    source: "transfer",
    reference: "INV-PK-2209",
    itemType: "วัสดุบรรจุภัณฑ์",
    item: "ถุงสูญญากาศ",
    detail: "20x30 ซม.",
    vendor: "แพ็คดี",
    purpose: "project",
    project: "Nerdnuea x LINE MAN",
    qty: 1000,
    amount: 3200,
    warehouse: centralPlace,
    link: "https://example.com/inv-pk-2209",
  });

  // An asset paid for (a book row of สินทรัพย์).
  add(owner, "pay", 5, "14:00", {
    category: "capex",
    amount: 4590,
    detail: "เครื่องชั่ง 30 กก.",
    branch: minburi,
  });
  add(owner, "expense", 4, "15:10", {
    source: "transfer",
    itemType: "อื่นๆ",
    item: "กระดาษ a4 ",
    vendor: "ร้านเครื่องเขียนสีลม",
    qty: 2,
    amount: 260,
    purpose: "company",
    warehouse: centralPlace,
  });
  add(owner, "expense", 3, "09:45", {
    source: "transfer",
    reference: "QT-0315",
    itemType: "วัตถุดิบ",
    item: "พริกป่น",
    vendor: "ตลาดไท",
    purpose: "project",
    project: "Nerdnuea x LINE MAN",
    qty: 5,
    amount: 900,
    warehouse: centralPlace,
  });
  /* The project's stock (Inventory): a Settings material bought into the central warehouse, an
   * asset there and one bought straight into ศาลาแดง; then three transfers to ศาลาแดง, each
   * received by it (below). */
  const project = { purpose: "project", project: "Nerdnuea x LINE MAN" };
  add(owner, "expense", 12, "14:20", {
    ...project,
    source: "transfer",
    reference: "INV-PK-2231",
    itemType: "วัสดุบรรจุภัณฑ์",
    item: "ถุงกระดาษ",
    vendor: "แพ็คดี",
    qty: 2000,
    amount: 7000,
    warehouse: centralPlace,
  });
  add(owner, "expense", 11, "13:00", {
    ...project,
    source: "transfer",
    itemType: "สินทรัพย์",
    item: "ตู้เย็น",
    detail: "2 ประตู 14 คิว",
    vendor: "โฮมโปร",
    qty: 2,
    amount: 25800,
    warehouse: centralPlace,
    location: centralPlace,
  });
  add(owner, "expense", 10, "15:40", {
    ...project,
    source: "credit",
    itemType: "สินทรัพย์",
    item: "เครื่องซีลสูญญากาศ",
    vendor: "ไทยสเกล",
    qty: 1,
    amount: 6900,
    warehouse: saladaeng,
    location: saladaeng,
  });
  /* Each transfer to a branch waits for its receipt (T10): ศาลาแดง received the three it was
   * sent in full (the fridge the Owner received for it). Of the พริกป่น bought three days ago,
   * มีนบุรี received 2 of 3 (ค้างตรวจ 1) and 1 is on its way to ศาลาแดง today. */
  const receive = (
    by: Actor | string,
    daysAgo: number,
    time: string,
    receivedQty: number,
    note = "",
  ) => {
    const transferId = db.entries.at(-1)!.id;
    add(by, "transferReceive", daysAgo, time, {
      transferId,
      receivedQty,
      receiver: "พนักงานสาขา",
      ...(note && { note }),
    });
  };
  add(owner, "transfer", 8, "09:20", {
    item: "ถุงกระดาษ",
    to: saladaeng,
    qty: 500,
  });
  receive(saladaeng, 8, "15:00", 500);
  add(owner, "transfer", 5, "10:00", {
    item: "ตู้เย็น",
    to: saladaeng,
    qty: 1,
  });
  receive({ role: "branch", branch: saladaeng, actor: "owner" }, 4, "11:00", 1);
  add(owner, "transfer", 1, "16:30", {
    item: "ถุงสูญญากาศ",
    to: saladaeng,
    qty: 300,
  });
  receive(saladaeng, 0, "09:00", 300);
  add(owner, "transfer", 3, "13:00", {
    item: "พริกป่น",
    to: minburi,
    qty: 3,
  });
  receive(minburi, 3, "15:00", 2, "ถุงขาด 1");
  add(owner, "transfer", 0, "11:00", {
    item: "พริกป่น",
    to: saladaeng,
    qty: 1,
  });
  /* Money in (V2-PAY-09): other income of the project, one of the office and one still
   * awaited; and LINE MAN's weekly payouts, each a week's sales after GP. The last week is
   * not paid out yet: that is what the channel still owes. */
  add(owner, "income", 18, "11:30", {
    ...project,
    incomeType: "other",
    item: "สาขาศาลาแดง",
    detail: "โลโก้บนกล่อง รอบเดือนนี้",
    reference: "INV-SP-0091",
    amount: 30000,
  });
  add(owner, "income", 9, "17:15", {
    ...project,
    incomeType: "other",
    reference: "RC-IN-0417",
    item: "สาขามีนบุรี",
    amount: 1850,
  });
  add(owner, "income", 5, "09:05", {
    incomeType: "other",
    purpose: "company",
    reference: "BANK-INT-1126",
    item: "อื่นๆ",
    amount: 412.35,
  });
  add(owner, "income", 2, "14:40", {
    ...project,
    incomeType: "other",
    reference: "CN-PK-0052",
    item: "อื่นๆ",
    detail: "คืนค่าถุงที่ส่งผิดขนาด",
    amount: 2400,
  });
  for (const [daysAgo, amount] of [
    [27, 114810.3],
    [20, 121370.4],
    [13, 118476.9],
    [6, 115259.4],
  ])
    add(owner, "income", daysAgo, "10:00", {
      ...project,
      incomeType: "sales",
      channel: "lineMan",
      customer: "LINE MAN",
      reference: `LM-PAYOUT-${daysAgo}`,
      item: "อื่นๆ",
      amount,
    });
  add(owner, "smokeOrder", 1, "09:00", { rawKg: 50 });
  /* Inventory: the Owner counted a few materials and the chili at each branch a week ago and
   * yesterday (a little short of the sheets). */
  const dayAgo = (days: number) =>
    new Date(Date.parse(endDate) - days * 86400000).toISOString().slice(0, 10);
  const codeOf = (id: string) =>
    [...configMaterials(db.config), ...ingredientList(db.config)].find(
      (item) => item.id === id,
    )!.code;
  for (const [daysAgo, branch, id, qty] of [
    [7, saladaeng, "m2", 816],
    [7, saladaeng, chili, 108],
    [7, minburi, "m2", 335],
    [7, minburi, chili, 48],
    [7, minburi, "m1", 295],
    [1, saladaeng, "m2", 630],
    [1, saladaeng, chili, 80],
    [1, minburi, "m2", 190],
    [1, minburi, chili, 220],
    [1, minburi, "m1", 150],
  ] as const) {
    db = adjustStock(
      db,
      owner,
      { sku: codeOf(id), place: branch, qty: String(qty), note: "นับสต็อก" },
      dayAgo(daysAgo),
    );
    db.entries.at(-1)!.at = new Date(
      `${dayAgo(daysAgo)}T22:00:00+07:00`,
    ).toISOString();
  }
  for (let d = 35; d >= 1; d--)
    for (const [bi, branch] of branches.entries()) {
      // Closed that day: jotted as not selling (2026-12-13).
      if (branch === minburi && d === 2) {
        add(branch, "sale", d, "21:25", { closed: 1 });
        continue;
      }
      const boxes = 20 + ((d * 37 + bi * 11) % 16);
      // The pieces per channel and what LINE MAN reported (saleLines).
      const values: Record<string, string | number> = {
        "qty.box.lineMan": boxes,
        lineMan: Math.round(boxes * 350 * 0.97 + ((d * 3 + bi) % 6) * 30),
      };
      // The report left empty: listed as missing.
      if (branch === saladaeng && d === 3) delete values.lineMan;
      // Two boxes given away with the day's sales.
      if (branch === saladaeng && d === 1)
        Object.assign(values, { "gift.box": 2, giftTo: "@foodreview" });
      add(branch, "sale", d, bi ? "21:25" : "21:10", values);
      // One saved before the lines, boxes with no money typed: its money waits (unpricedSales).
      if (branch === saladaeng && d === 4)
        db.entries.at(-1)!.values = { boxes: String(boxes) };
    }
  // The Central World booth's week (34..28 days ago): cash and QR, a box given away, and a
  // day it did not open.
  for (let d = 34; d >= 28; d--)
    add(
      "pt-2",
      "sale",
      d,
      "20:30",
      d === 31
        ? { closed: 1 }
        : {
            "qty.box.sales.cash": 12 + (d % 5),
            "sales.cash": (12 + (d % 5)) * 350,
            "qty.box.sales.qr": 6 + (d % 3),
            "sales.qr": (6 + (d % 3)) * 350,
            ...(d === 30 && { "gift.box": 1, giftTo: "ลูกค้าประจำ" }),
          },
    );
  return db;
}
