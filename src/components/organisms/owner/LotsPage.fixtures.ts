// Samples for the Lots stories, built by the real `mutate`: the documents one (the header
// from Settings, an old Packing List and a truck back on the first PO รมควัน), rounds, over
// capacity and a Foodiva invoice that overrides its PO.
import { sampleDb } from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import {
  meatTypes,
  mutate,
  purchaseLots,
  renameLot,
  roundsOf,
  seed,
  shipments,
  type Database,
  type NoteKind,
  type Values,
} from "@/lib/store";

export const documentsDb: Database = (() => {
  const owner = { role: "owner" as const };
  const lotId = shipments(sampleDb)[0].id;
  let db = mutate(
    sampleDb,
    owner,
    "config",
    {
      // In parts (2026-12-11): a PO prints them joined, a quotation each part whole.
      companyAddress: JSON.stringify({
        house: "99",
        road: "สีลม",
        subdistrict: "สีลม",
        district: "บางรัก",
        province: "กรุงเทพมหานคร",
        postcode: "10500",
      }),
      attention: "คุณนนท์",
      companyPhone: "02-000-0000",
      taxId: "0105500000000",
      suppliers: JSON.stringify([
        {
          id: "foodiva",
          name: "Foodiva",
          contact: "คุณสมชาย",
          address: "88 ถนนพระราม 3 กรุงเทพฯ",
        },
      ]),
    },
    "",
    today(),
  );
  const add = (kind: NoteKind, values: Values) => {
    db = mutate(db, owner, kind, values, lotId, today());
  };
  // `packingList` is retired (2026-10-20): laid in as an old note, as a PO รมควัน that
  // already has one keeps its document.
  db = {
    ...db,
    entries: [
      ...db.entries,
      {
        id: "old-packing-list",
        kind: "packingList",
        role: "owner",
        lotId,
        branch: "",
        date: today(),
        at: new Date().toISOString(),
        values: {
          invoiceNo: "INV-F-0912",
          product: "เนื้อสไลซ์",
          code: "BF-SL-01",
          boxCount: "20",
          slicedNetKg: "200",
          invWeightKg: "200",
        },
      },
    ],
  };
  add("return", {
    returnKg: "104",
    returnTime: "09:00",
    origin: "เชียงใหม่",
    destination: "กรุงเทพฯ",
    vehicleType: "รถห้องเย็น 4 ล้อ",
    plate: "2กข 4471",
    driverName: "คุณวิทย์",
    driverPhone: "081-000-0000",
  });
  return db;
})();

const owner = { role: "owner" as const };
/** `db` with a new round of `kg` on `lotId`, drawn from a PO เนื้อ bought for it (the sample's
 *  two hold too little); and its id. */
function round(db: Database, lotId: string, kg: number) {
  db = mutate(
    db,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: String(kg), price: "700" },
    "",
    today(),
  );
  const poLotId = db.entries.at(-1)!.lotId;
  db = mutate(
    db,
    owner,
    "dispatch",
    {
      dispatchKg: String(kg),
      poLines: JSON.stringify([{ poLotId, kg: String(kg) }]),
    },
    lotId,
    today(),
  );
  return { db, id: db.entries.at(-1)!.id };
}

/** PO รมควัน 2 (300 kg) with two rounds: the first received, smoked and sent back, the
 *  second only dispatched. */
export const twoRoundsDb: Database = (() => {
  const lotId = shipments(sampleDb)[1].id;
  const first = roundsOf(sampleDb, lotId)[0].dispatch.id;
  let db = mutate(
    sampleDb,
    owner,
    "smoked",
    { dispatchId: first, smokedKg: "52", boxes: "9" },
    lotId,
    today(),
  );
  db = mutate(
    db,
    owner,
    "return",
    { dispatchId: first, returnKg: "52", shippingFee: "6000" },
    lotId,
    today(),
  );
  return round(db, lotId, 50).db;
})();

/** PO รมควัน 1 (200 kg, all sent) with a second round of 50 kg: 50 kg past what it bought. */
export const overCapacityDb: Database = round(
  sampleDb,
  shipments(sampleDb)[0].id,
  50,
).db;

/** A third PO เนื้อ whose Foodiva invoice gives other meat kg and price than the PO. */
export const invoiceOverrideDb: Database = (() => {
  let db = mutate(
    sampleDb,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: "100", wasteKg: "10", price: "700" },
    "",
    today(),
  );
  const poId = db.lots.at(-1)!.id;
  db = mutate(
    db,
    owner,
    "meatInvoice",
    {
      invoiceNumber: "INV-F-1003",
      netPayable: "68400",
      orderedKg: "95",
      price: "720",
    },
    poId,
    today(),
  );
  return db;
})();

/** A third PO เนื้อ whose Foodiva invoice carries two files. */
export const attachedFilesDb: Database = (() => {
  const db = mutate(
    sampleDb,
    owner,
    "purchase",
    { supplier: "Foodiva", orderedKg: "100", wasteKg: "10", price: "700" },
    "",
    today(),
  );
  return mutate(
    db,
    owner,
    "meatInvoice",
    {
      invoiceNumber: "INV-F-1004",
      netPayable: "70000",
      attachment: "invoice-1004.pdf\nslip.jpg",
    },
    db.lots.at(-1)!.id,
    today(),
  );
})();

/** The sample with its first PO รมควัน and first PO เนื้อ carried over from the old workbook. */
export const oldLotsDb: Database = (() => {
  const old = [shipments(sampleDb)[0].id, purchaseLots(sampleDb)[0].id];
  return {
    ...sampleDb,
    lots: sampleDb.lots.map((lot) =>
      old.includes(lot.id) ? { ...lot, old: true as const } : lot,
    ),
  };
})();

/** A third PO เนื้อ with its sliced weight: 1,100 bought, 900 sliced, 100 waiting → 100 lost. */
export const slicedDb: Database = mutate(
  sampleDb,
  owner,
  "purchase",
  {
    supplier: "Foodiva",
    orderedKg: "1100",
    slicedKg: "900",
    wasteKg: "100",
    price: "500",
  },
  "",
  today(),
);

/** Two kinds of meat (เนื้อ, วากิว · ใบพาย) and a PO เนื้อ and a PO รมควัน of the second. */
export const meatTypesDb: Database = (() => {
  let db = mutate(
    sampleDb,
    owner,
    "config",
    {
      meatTypes: JSON.stringify([
        ...meatTypes(sampleDb.config),
        { id: "meat-wagyu", name: "วากิว · ใบพาย", stage: "raw" },
        { id: "meat-wagyu-cooked", name: "วากิวรมควัน", stage: "cooked" },
      ]),
    },
    "",
    today(),
  );
  db = mutate(
    db,
    owner,
    "purchase",
    {
      supplier: "Foodiva",
      orderedKg: "300",
      price: "900",
      meatType: "meat-wagyu",
    },
    "",
    today(),
  );
  return mutate(
    db,
    owner,
    "smokeOrder",
    {
      rawKg: "300",
      meatType: "meat-wagyu",
      outputMeatType: "meat-wagyu-cooked",
    },
    "",
    today(),
  );
})();

/** The sample with its first PO รมควัน archived: under 「Archived (1)」. */
export const archivedLotDb: Database = mutate(
  sampleDb,
  owner,
  "archive",
  { targetLotId: shipments(sampleDb)[0].id },
  shipments(sampleDb)[0].id,
  today(),
);

/** The documents sample with its first PO รมควัน renumbered to SO-RENAMED-01 (a `lotEdit`):
 *  its card, head and documents show the new number, not the saved `orderNumber`. */
export const renamedLotDb: Database = renameLot(
  documentsDb,
  owner,
  shipments(documentsDb)[0].id,
  "SO-RENAMED-01",
  today(),
);

/** Two saved ใบรับสินค้า on the documents sample, Foodiva's address one line of text as saved
 *  before the parts: the first with two lines and VAT, the second from a seller typed freely. */
export const receiptsDb: Database = (() => {
  const owner = { role: "owner" as const };
  const db = mutate(
    documentsDb,
    owner,
    "goodsReceipt",
    {
      vendor: "Foodiva",
      vendorAddress: "88 ถนนพระราม 3 กรุงเทพฯ",
      vendorPhone: "คุณสมชาย",
      poNumber: "PO-2026-0001",
      items: JSON.stringify([
        { name: "เนื้อวัวส่วนอก", unit: "กก.", qty: "10", price: "100" },
        { name: "ถุงสุญญากาศ", unit: "แพ็ค", qty: "2", price: "100" },
      ]),
      vat: "1",
    },
    "",
    today(),
  );
  return mutate(
    db,
    owner,
    "goodsReceipt",
    {
      vendor: "ร้านวัสดุสมใจ",
      items: JSON.stringify([
        { name: "กล่องกระดาษ", unit: "ใบ", qty: "50", price: "12.5" },
      ]),
    },
    "",
    today(),
  );
})();

/** One saved ใบเสนอราคา on the receipts sample: our company from Settings, a customer, two
 *  lines (one with a detail), VAT 7%, หมายเหตุ and a signer. */
export const quotationsDb: Database = mutate(
  receiptsDb,
  { role: "owner" },
  "quotation",
  {
    company: receiptsDb.config.companyName ?? "",
    companyAddress: receiptsDb.config.companyAddress ?? "",
    companyContact: receiptsDb.config.companyPhone ?? "",
    companyTaxId: receiptsDb.config.taxId ?? "",
    customer: "บริษัท ลูกค้าตัวอย่าง จำกัด",
    customerAddress: JSON.stringify({
      house: "295/87",
      moo: "5",
      soi: "รามอินทรา 119/1",
      subdistrict: "มีนบุรี",
      district: "มีนบุรี",
      province: "กรุงเทพมหานคร",
      postcode: "10510",
    }),
    customerTaxId: "0105561234567",
    items: JSON.stringify([
      {
        name: "เนื้อวัวรมควันสไลซ์",
        detail: "(ราคาต่อกิโลกรัม)",
        unit: "กก.",
        qty: "10",
        price: "100",
      },
      { name: "ค่าขนส่ง", unit: "เที่ยว", qty: "1", price: "200" },
    ]),
    vatRate: "7",
    remark: "โอนเข้าบัญชี ธนาคารตัวอย่าง\nเลขที่ 000-0-00000-0",
    signer: "สมชาย ใจดี",
    signerPosition: "กรรมการบริษัท",
  },
  "",
  today(),
);

/** A two-line PO เนื้อ (เนื้อ 100 kg, วากิว 50 kg) and a two-line PO รมควัน off it (เนื้อ →
 *  เนื้อรมควัน 80 kg, วากิว → วากิวรมควัน 40 kg): a round on each line, both smoked, and one
 *  Chef House invoice spread over the lines by the kg sent. */
export const multiLineDb: Database = (() => {
  let db = mutate(
    sampleDb,
    owner,
    "config",
    {
      meatTypes: JSON.stringify([
        // The sample has no cooked kind: the seed's เนื้อ and เนื้อรมควัน.
        ...meatTypes(seed.config),
        { id: "meat-wagyu", name: "วากิว", stage: "raw" },
        { id: "meat-wagyu-cooked", name: "วากิวรมควัน", stage: "cooked" },
      ]),
    },
    "",
    today(),
  );
  const add = (kind: NoteKind, values: Values, lotId = "") => {
    db = mutate(db, owner, kind, values, lotId, today());
    return db.entries.at(-1)!;
  };
  const po = add("purchase", {
    supplier: "Foodiva",
    items: JSON.stringify([
      { meatType: "meat", orderedKg: "100", wasteKg: "10", price: "500" },
      { meatType: "meat-wagyu", orderedKg: "50", price: "1000" },
    ]),
  }).lotId;
  const so = add("smokeOrder", {
    items: JSON.stringify([
      { meatType: "meat", outputMeatType: "meat-cooked", rawKg: "80" },
      {
        meatType: "meat-wagyu",
        outputMeatType: "meat-wagyu-cooked",
        rawKg: "40",
      },
    ]),
  }).lotId;
  for (const [lineId, kg, smokedKg] of [
    ["L1", "60", "30"],
    ["L2", "40", "20"],
  ]) {
    const dispatchId = add(
      "dispatch",
      {
        lineId,
        dispatchKg: kg,
        poLines: JSON.stringify([{ poLotId: po, kg, poLineId: lineId }]),
      },
      so,
    ).id;
    add("smoked", { dispatchId, smokedKg }, so);
  }
  add(
    "smokingInvoice",
    { invoiceNumber: "INV-C-2001", netPayable: "10000" },
    so,
  );
  return db;
})();

/** The documents sample (two ใบรับสินค้า, one ใบเสนอราคา, POs with their papers) plus one
 *  ใบกำกับภาษี / ใบเสร็จ with VAT included, terms and bank details. */
export const documentPageDb: Database = mutate(
  quotationsDb,
  { role: "owner" },
  "taxInvoice",
  {
    title: "ใบกำกับภาษี / ใบเสร็จรับเงิน (TAX INVOICE / RECEIPT)",
    ref: "QT-2026-0001",
    company: quotationsDb.config.companyName ?? "",
    companyAddress: quotationsDb.config.companyAddress ?? "",
    companyContact: quotationsDb.config.companyPhone ?? "",
    companyTaxId: quotationsDb.config.taxId ?? "",
    customer: "บริษัท ลูกค้าตัวอย่าง จำกัด",
    customerTaxId: "0105561234567",
    items: JSON.stringify([
      { name: "เนื้อวัวรมควันสไลซ์", unit: "กก.", qty: "10", price: "107" },
    ]),
    vatMode: "include",
    vatRate: "7",
    terms: "ชำระภายใน 30 วัน",
    bank: "ธนาคารตัวอย่าง เลขที่ 000-0-00000-0",
    showSignature: "0",
  },
  "",
  today(),
);
