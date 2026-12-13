/** The domain's shapes and fixed tables: types, entry kinds, titles, edit rules, settings, the seed. */
import { today } from "../format";
export type Role = "owner" | "foodiva" | "cm" | "branch";
/** Who can sign in and act: Foodiva and Chef House are stamps on old entries only. */
export type ActingRole = "owner" | "branch";
export type Values = Record<string, string>;
/** Every entry kind in the log, the retired ones included (old entries keep them). A kind
 *  outside this list is a compile error. */
const entryKinds = [
  "meatStock",
  "purchase",
  "meatPayment",
  "smokeOrder",
  "smokeOrderAccept",
  "smokingInvoice",
  "invoiceReview",
  "invoicePayment",
  "foodivaConfirm",
  "packingList",
  "foodivaReturnReceive",
  "dispatch",
  "cmReceive",
  "prepare",
  "smoke",
  "closeLot",
  "chefEdit",
  "return",
  "central",
  "allocate",
  "receive",
  "thaw",
  "supplyPurchase",
  "supplyIssue",
  "ricePurchase",
  "chiliPurchase",
  "chiliReceive",
  "riceIssue",
  "chiliIssue",
  "rice",
  "riceCarry",
  "sale",
  "influencerBox",
  "materials",
  "materialReceive",
  "ownerWasteReceive",
  "generalPurchase",
  "materialConfirm",
  "closeDay",
  "expense",
  "config",
  "unlock",
  "void",
  "entryEdit",
  "editRequest",
  "editDecision",
  "link",
  "steakTransfer",
  "pay",
  "meatCount",
  "smoked",
  "meatInvoice",
  "reimburse",
  "transfer",
  "transferReceive",
  "daily",
  "opening",
  "stockItem",
  "income",
  "archive",
  "lotEdit",
  "stockAdjust",
  "payable",
  "goodsReceipt",
  "quotation",
  "stockCount",
  "supplyOrder",
  "supplyReceive",
  "workDay",
] as const;
export type EntryKind = (typeof entryKinds)[number];
/** The kinds an account jots (v2), in the order the kind picker lists them. `central`,
 *  `prepare` and `smoke` are retired: `smoked` holds the weight after smoking. So are the
 *  counts (`meatCount`, `materials`): a branch's stock is its daily sheet (`daily`). And the
 *  opening stock (`opening`, retired 2026-10-14): a branch starts empty, and everything it
 *  holds comes in by a transfer, a receipt or its own payment. And the Packing List and the
 *  receipt into Foodiva's freezer (`packingList`, `foodivaReturnReceive`, retired 2026-10-20):
 *  a PO รมควัน that has a Packing List keeps its document. And the staff reimbursement
 *  (`reimburse`, retired 2026-12-07): the shop pays every bill, nobody advances its money.
 *  And the bill owed (`payable`, retired 2026-12-07): what is owed comes from the POs only. */
export const noteKinds = [
  "meatStock",
  "stockAdjust",
  "purchase",
  "meatInvoice",
  "ownerWasteReceive",
  "smokeOrder",
  "dispatch",
  "cmReceive",
  "smoked",
  "return",
  "smokingInvoice",
  "goodsReceipt",
  "quotation",
  "pay",
  "sale",
  "receive",
  "influencerBox",
  "transferReceive",
  "daily",
  "stockItem",
  "expense",
  "income",
  "transfer",
  "stockCount",
  "supplyOrder",
  "supplyReceive",
  "workDay",
] as const;
export type NoteKind = (typeof noteKinds)[number];
export const isNoteKind = (kind: EntryKind): kind is NoteKind =>
  (noteKinds as readonly EntryKind[]).includes(kind);
/** The steps of a PO รมควัน after its own `smokeOrder` (which opens it), in order
 *  (V2-LOT-01). A `dispatch` is one round; `roundKinds` are jotted once per round; the
 *  invoice once per PO รมควัน. None is forced and any order is taken (lotInfo.missing). */
export const coreLotKinds = [
  "dispatch",
  "cmReceive",
  "smoked",
  "return",
  "smokingInvoice",
] as const;
export type CoreLotKind = (typeof coreLotKinds)[number];
/** The steps of one dispatch round: each names its round in `dispatchId`. */
export const roundKinds = ["cmReceive", "smoked", "return"] as const;
export type RoundKind = (typeof roundKinds)[number];
export const isRoundKind = (kind: EntryKind): kind is RoundKind =>
  (roundKinds as readonly EntryKind[]).includes(kind);
/** Kinds a lot holds at most one live entry of: a PO's invoice (one invoice, one PO). */
export const oncePerLotKinds: EntryKind[] = ["smokingInvoice", "meatInvoice"];
/** Where a kind sits in the picker and what lot it is jotted on: an existing PO รมควัน
 *  (`batch`, required), a PO เนื้อ (`po`), a PO รมควัน or none (`optional`), or no lot.
 *  `purchase` opens a PO เนื้อ and `smokeOrder` a PO รมควัน: nothing else opens a lot. */
export const kindInfo: Record<
  NoteKind,
  {
    group: "lot" | "money" | "branch" | "ledger";
    lot?: "batch" | "po" | "optional";
  }
> = {
  meatStock: { group: "ledger" },
  stockAdjust: { group: "ledger" },
  purchase: { group: "lot" },
  meatInvoice: { group: "lot", lot: "po" },
  ownerWasteReceive: { group: "lot", lot: "po" },
  smokeOrder: { group: "lot" },
  dispatch: { group: "lot", lot: "batch" },
  cmReceive: { group: "lot", lot: "batch" },
  smoked: { group: "lot", lot: "batch" },
  return: { group: "lot", lot: "batch" },
  smokingInvoice: { group: "lot", lot: "batch" },
  goodsReceipt: { group: "lot" },
  quotation: { group: "lot" },
  pay: { group: "money" },
  income: { group: "money" },
  sale: { group: "branch" },
  receive: { group: "branch", lot: "optional" },
  influencerBox: { group: "branch" },
  transferReceive: { group: "branch" },
  daily: { group: "branch" },
  stockItem: { group: "branch" },
  expense: { group: "ledger" },
  transfer: { group: "ledger" },
  // A point's count (its own account, or the Owner for it); the Owner's of the central
  // warehouse too (kindsFor).
  stockCount: { group: "branch" },
  // A supply PO (ใบสั่งซื้อ, Inventory 2026-12-13) and its one receipt: the Owner's, saved from
  // Inventory 「สั่งซื้อและรับของ」, on no picker.
  supplyOrder: { group: "ledger" },
  supplyReceive: { group: "ledger" },
  // A daily staff member's work day (Staff 2026-12-13): the Owner's, and a point's for its own
  // point (kindsFor); jotted from Staff, on no picker.
  workDay: { group: "branch" },
};
/** The pages a note is jotted from (`Tab` in lib/nav.ts, minus the ones with no picker:
 *  Daily Log is for looking), each with its kinds in the order its buttons stand. */
export type NotePage =
  "lots" | "meatStock" | "stock" | "sales" | "finance" | "accounting";
const pageNoteKinds: Record<NotePage, NoteKind[]> = {
  lots: [
    "purchase",
    "meatInvoice",
    "ownerWasteReceive",
    "smokeOrder",
    "dispatch",
    "cmReceive",
    "smoked",
    "return",
    "smokingInvoice",
    "goodsReceipt",
    "quotation",
  ],
  // A branch's Stock and Inventory. It has no Finance, so `pay` stands on both. The Owner's
  // two pages have none. The daily sheet (`daily`) is saved on the page.
  // A point also jots its staff work days here (Staff 2026-12-13): a branch has no Staff page.
  meatStock: ["receive", "pay", "workDay"],
  stock: ["pay"],
  // A point's Sales. Gift boxes are a column of the sale (2026-12-13): `influencerBox` is on no
  // picker, its old notes still read.
  sales: ["sale"],
  // Income and expense are jotted only from Accounting's top bar (Paragon Finance has none).
  finance: ["pay"],
  // The ledger's hand-jotted rows (the PO rows are worked out, never jotted).
  accounting: ["expense", "income"],
};
/** The kinds an account may jot (V2-ACC): a branch its own kinds and its payments (never an
 *  `expense` or an `income`: the ledger is the Owner's), the Owner everything but a branch's kinds. `mutate`
 *  refuses the rest. A count (`stockCount`) both: a point its own, the Owner the central
 *  warehouse's (and a point's for it, as the point's note: mutate). */
export const kindsFor = (by: Actor): NoteKind[] =>
  noteKinds.filter(
    (kind) =>
      kind !== "stockItem" &&
      (kind === "stockCount" || kind === "workDay" || by.role === "branch"
        ? kindInfo[kind].group === "branch" || kind === "pay"
        : kindInfo[kind].group !== "branch"),
  );
/** The kinds the picker of `page` offers `by`, in the page's order. Overview, Daily Log,
 *  Settings and any other page: none. */
export const kindsForPage = (by: Actor, page: string): NoteKind[] => {
  // The Owner's `pay` is jotted from Finance, not from the Stock and Inventory it only looks
  // at; on Inventory it moves stock between the warehouses. A branch's receipt of a transfer
  // (`transferReceive`, revived 2026-12-12, T10) is on no page's picker: it is opened from the
  // transfer it receives (「รับของ」 on the branch's Stock, or the todo 「รอรับของ」); the stock
  // arrives on the receipt's date.
  if (page === "meatStock" && by.role !== "branch") return [];
  if (page === "stock" && by.role !== "branch") return ["transfer"];
  const may = kindsFor(by);
  return (pageNoteKinds[page as NotePage] ?? []).filter((kind) =>
    may.includes(kind),
  );
};
/** Who is acting: an `Account` is one. `actor: "owner"` with `role: "branch"`: the Owner jots
 *  a branch kind for `branch` (T12); the entry is the branch's, stamped `actor`. */
export type Actor = { role: ActingRole; branch?: string; actor?: "owner" };
export type Entry = {
  id: string;
  kind: EntryKind;
  role: Role;
  lotId: string;
  branch: string;
  date: string;
  at: string;
  values: Values;
  /** "owner": the Owner jotted a branch kind for the branch (T12, `Actor.actor`). Absent: the
   *  role's own account. */
  actor?: "owner";
};
export type Lot = {
  id: string;
  poId: string;
  /** A PO: the live `purchase` entry's values, for the PO document. A Lot: its live
   *  `smokeOrder`'s `meatType` (a branch receives the Lots, not the order). Either is
   *  `{ deleted: "1" }` once no live entry is left on it. Every figure is derived from `entries`. */
  values: Values;
  config: Values;
  /** "shipment" = one PO รมควัน; absent = a PO เนื้อ. */
  kind?: "shipment";
  /** Carried over from the shop's old workbook: on no page, and not counted as stock. */
  old?: true;
};
export type Database = {
  version: 9;
  lots: Lot[];
  entries: Entry[];
  config: Values;
};
const roleName = {
  owner: "Owner",
  foodiva: "Foodiva",
  cm: "Chef House",
  branch: "ผู้ดูแลสาขา",
};
/** Who wrote an entry, for the log: an entry jotted for someone else says so
 *  ("Owner · แทน ผู้ดูแลสาขา"). */
export const entryBy = (e: Pick<Entry, "role" | "actor">) =>
  `${roleName[e.actor ?? e.role]}${
    e.actor && e.role !== "owner" ? ` · แทน ${roleName[e.role]}` : ""
  }`;
export const branches = ["ศาลาแดง", "มีนบุรี"];
/** Where stock is kept (a "place"): the central warehouse, or a branch by its name. */
export const centralPlace = "central";
export const places = [centralPlace, ...branches];
/** Where smoked meat is kept until a `transfer` on its PO รมควัน sends it to a branch: at
 *  Foodiva, with the waste meat. A meat transfer's `from`; no SKU is ever kept there. */
export const foodivaPlace = "foodiva";
/** Label of a place: "คลังกลาง", "Foodiva" or `สาขา${branch}`. */
export const placeLabel = (place: string) =>
  place === centralPlace
    ? "คลังกลาง"
    : place === foodivaPlace
      ? "Foodiva"
      : `สาขา${place}`;
/** The project every PO belongs to: the sidebar section of the shop's pages (nav.ts). What an
 *  `expense` buys for it is its stock (stockMoves). */
export const shopProject = "Nerdnuea x LINE MAN";
/** The booth project of the seed. Its id, like `shopProject`'s, is what older notes' `project`
 *  holds; the name shown is the project row's (`projectName`). */
export const paragonProject = "Nerdnuea x Paragon";
/** A project of the sidebar (`config.projects`, 2026-12-13): a group of points of sale. A
 *  delivery project's points sell all the time; a booth's between their `from` and `to`. */
export const projectTypes = { delivery: "Delivery", booth: "บูธ" } as const;
export type ProjectType = keyof typeof projectTypes;
/** A point of sale (จุดขาย): a place stock is kept at and sales are jotted for. `id` is what
 *  notes name (`entry.branch`, a transfer's `to`, a warehouse): the two branches keep their
 *  names (the sign-in accounts and the SQL map to them), one added later is `pt-<n>` (issued by
 *  `mutate`). `from` / `to`: a booth's days ("" on a delivery point). `channels`: the sales
 *  channels it sells on, by key. `rent`: a booth's rent, null when none is typed. */
export type Point = {
  id: string;
  name: string;
  from: string;
  to: string;
  channels: string[];
  rent: number | null;
};
/** `id` is fixed at creation (an older note's `project` holds it); `slug` is its address
 *  (`/owner/<slug>/…`). */
export type Project = {
  id: string;
  name: string;
  slug: string;
  type: ProjectType;
  points: Point[];
} & Removed;
/** Addresses a project's slug may not take: the shop-wide pages' and the old ones that still
 *  redirect (nav.ts `movedTo`). */
export const reservedSlugs = [
  "overview",
  "inventory",
  "smoked-lots",
  "menu-recipe",
  "staff",
  "history",
  "accounting",
  "cost-analysis",
  "investment",
  "break-even",
  "settings",
  "lots-document",
  "daily-log",
  "cost-breakdown",
  "feasibility",
  "nn-x-lm",
  "nn-x-prg",
  // Old route words `movedTo` still matches, and the company's budget key.
  "lots",
  "stock",
  "sales",
  "finance",
  "product",
  "log",
  "company",
];
/** The projects in their saved order, a removed one included (its notes still name it). A
 *  point's channel no longer in Settings is dropped. */
export const projects = (config: Values): Project[] => {
  const keys = salesChannels(config).map((c) => c.key);
  return (list(config, "projects") as unknown as Record<string, unknown>[])
    .filter((row) => row?.id)
    .map((row) => ({
      id: String(row.id),
      name: String(row.name ?? "").trim() || String(row.id),
      slug: String(row.slug ?? ""),
      type: row.type === "booth" ? "booth" : "delivery",
      points: (Array.isArray(row.points) ? row.points : [])
        .filter((pt) => pt?.id)
        .map((pt) => ({
          id: String(pt.id),
          name: String(pt.name ?? "").trim() || String(pt.id),
          from: String(pt.from ?? ""),
          to: String(pt.to ?? ""),
          channels: (Array.isArray(pt.channels) ? pt.channels : []).filter(
            (key: unknown): key is string => keys.includes(key as string),
          ),
          rent: (pt.rent ?? "") === "" ? null : Number(pt.rent) || 0,
        })),
      ...removedOf(row),
    }));
};
/** Every point of every project, with its project's id. */
export const points = (config: Values) =>
  projects(config).flatMap((p) =>
    p.points.map((pt) => ({ ...pt, project: p.id })),
  );
export const pointOf = (config: Values, id: string) =>
  points(config).find((pt) => pt.id === id);
export const projectOfPoint = (config: Values, pointId: string) =>
  projects(config).find((p) => p.points.some((pt) => pt.id === pointId));
/** A point sells on `date`: always with no dates, a booth from its `from` to its `to`. */
export const pointOpen = (point: Pick<Point, "from" | "to">, date: string) =>
  (!point.from || point.from <= date) && (!point.to || date <= point.to);
/** จบแล้ว: a booth project whose every point ended before `today`. */
export const projectEnded = (project: Project, today: string) =>
  project.type === "booth" &&
  project.points.length > 0 &&
  project.points.every((pt) => !!pt.to && pt.to < today);
/** Where stock may be kept: the central warehouse, then every point of every project. */
export const placesOf = (config: Values) => [
  centralPlace,
  ...points(config).map((pt) => pt.id),
];
export const projectName = (config: Values, id: string) =>
  projects(config).find((p) => p.id === id)?.name ?? id;
/** A place as named on screen: a point by its name, else `placeLabel`. */
export const placeName = (config: Values, place: string) =>
  pointOf(config, place)?.name ?? placeLabel(place);
/** Why a count (`stockCount`) differs from the system, one of these (2026-12-13, mockup):
 *  asked for when the difference is not 0 or anything is damaged; the last needs a note. */
export const countReasons = [
  "เสียหาย/หมดอายุ",
  "ลืมจดยอดขาย",
  "ลืมจดกล่องแจก",
  "นับผิดรอบก่อน",
  "รับของไม่ครบแต่ไม่ได้แจ้ง",
  "สูญหาย/ไม่ทราบสาเหตุ",
  "อื่น ๆ",
] as const;
export const otherCountReason = "อื่น ๆ";
/** A count's state (`countStatus`): no difference; waiting for the Owner; sent back by the
 *  Owner (`recountNote`); adjusted by the Owner (a `stockAdjust` naming it); or a newer count
 *  of the place's item took its place. */
export const countStatuses = {
  matched: "ตรงระบบ",
  pending: "รอ Owner ยืนยัน",
  recount: "ให้นับใหม่",
  confirmed: "ยืนยันแล้ว",
  superseded: "มีผลนับใหม่แทน",
} as const;
export type CountStatus = keyof typeof countStatuses;
/** A move's state (`transferStatus`), as the Stock page badges it. */
export const transferStatuses = {
  wait: "ระหว่างทาง",
  ok: "รับครบ",
  bad: "รับไม่ครบ",
} as const;
export type TransferStatus = keyof typeof transferStatuses;
/** Kinds jotted on a PO รมควัน. Sent with `lotId === ""` they open a new one. */
export const batchKinds: EntryKind[] = noteKinds.filter(
  (kind) => kindInfo[kind].lot === "batch",
);
/** Title per entry kind: the picker button, the form heading and the row. A retired kind
 *  keeps the title it had. */
export const titles: Record<EntryKind, string> = {
  meatStock: "เพิ่ม / ปรับยอดเนื้อ",
  stockAdjust: "ปรับยอดคงเหลือสินค้า",
  purchase: "PO เนื้อ",
  meatInvoice: "บันทึก Invoice Foodiva",
  smokeOrder: "PO รมควัน",
  dispatch: "ส่งไปรมควัน",
  cmReceive: "รับเนื้อที่ Chef House",
  smoked: "น้ำหนักหลังรมควัน",
  return: "ส่งกลับ",
  smokingInvoice: "บันทึก Invoice Chef House",
  pay: "ชำระยอดค้าง",
  goodsReceipt: "ใบรับสินค้า",
  quotation: "ใบเสนอราคา",
  reimburse: "คืนเงินพนักงาน",
  income: "รายรับ",
  ownerWasteReceive: "รับเนื้อรอรับ",
  sale: "ยอดขาย",
  receive: "รับเนื้อเข้าสาขา",
  influencerBox: "กล่องแจก",
  transfer: "ย้ายของ",
  transferReceive: "ยืนยันรับสินค้า",
  stockCount: "นับสต๊อก",
  supplyOrder: "ใบสั่งซื้อ",
  supplyReceive: "รับของตามใบสั่งซื้อ",
  workDay: "ลงวันทำงาน",
  daily: "ใบสต๊อกรายวัน",
  stockItem: "รายการสินค้า",
  config: "บันทึกการตั้งค่า",
  void: "ลบรายการ",
  entryEdit: "แก้ไขรายการ",
  archive: "Archive PO",
  lotEdit: "แก้ไขเลข PO",
  // Retired.
  payable: "ค้างชำระ",
  packingList: "Packing List",
  foodivaReturnReceive: "รับเข้าตู้ที่ Foodiva",
  opening: "ตั้งสต๊อกเริ่มต้น",
  meatCount: "นับเนื้อคงเหลือ",
  materials: "นับวัสดุบรรจุภัณฑ์คงเหลือ",
  central: "รับกลับเข้าสต๊อกกลาง",
  prepare: "น้ำหนักก่อนสโมค",
  smoke: "สโมค",
  meatPayment: "ชำระ Invoice เนื้อ Foodiva",
  smokeOrderAccept: "ยืนยันรับ PO รมควัน",
  invoiceReview: "ตรวจยอด Invoice ค่ารมควัน",
  invoicePayment: "ชำระ Invoice ค่ารมควัน",
  foodivaConfirm: "ออกและอัปโหลด Invoice เนื้อ",
  closeLot: "ยืนยันปิด Lot",
  chefEdit: "Edit ข้อมูลก่อนปิด Lot",
  allocate: "จัดสรรไปสาขา",
  thaw: "แบ่งละลายเนื้อ",
  supplyPurchase: "ซื้อข้าวเหนียวและน้ำพริกเข้าสต๊อก",
  supplyIssue: "บันทึกเบิกข้าวเหนียวและน้ำพริก",
  ricePurchase: "ซื้อข้าวเหนียวเข้าสต๊อก",
  chiliPurchase: "ซื้อน้ำพริกเข้าสต๊อก",
  chiliReceive: "รับน้ำพริกเข้าสาขา",
  riceIssue: "เบิกข้าวเหนียวดิบวันนี้",
  chiliIssue: "เบิกน้ำพริกวันนี้",
  rice: "ข้าวเหนียวช่วงเช้า",
  riceCarry: "ยืนยันข้าวเหนียวสุกคงเหลือ",
  materialReceive: "บันทึกซื้อวัสดุบรรจุภัณฑ์เข้าคลัง Owner",
  generalPurchase: "บันทึกการซื้ออื่น ๆ",
  materialConfirm: "รับวัสดุบรรจุภัณฑ์เข้าสาขา",
  closeDay: "ยืนยันปิดวัน",
  // V1 "ค่าใช้จ่าย Owner" retired; the kind now holds a hand-jotted row of the purchase ledger.
  expense: "รายจ่าย",
  unlock: "ปลดล็อกวัน",
  editRequest: "ขอแก้ไขรายการ",
  editDecision: "พิจารณาคำขอแก้ไข",
  link: "ผูกรายการย้อนหลัง",
  // No title ever: the log showed the raw kind for it, and still does.
  steakTransfer: "steakTransfer",
};
/** Kinds whose values can be corrected after they were saved (V2-PG-03): every note but a
 *  historical list item (`stockItem`; the Owner now changes the list in Product).
 *  A transfer's receipt only by the Owner, its date and note (editBlock, mutate).
 *  The edit is an `entryEdit` laid over the entry. */
export const editableKinds: EntryKind[] = noteKinds.filter(
  (kind) => kind !== "stockItem",
);
/** Kinds a `void` may name: all but the settings (saved again from their page). A delete
 *  included: that puts the entry back. */
export const voidableKinds: EntryKind[] = entryKinds.filter(
  (kind) => kind !== "config",
);
/** Values an edit may not change: the branch a payment's stock goes to. An entry's branch is
 *  fixed when it is saved (the other branch's account never receives it), so that is a
 *  delete and a new entry. */
export const editLockedKeys = ["branch"];
/** Kinds an edit may move to another lot (`toLotId`). A PO itself is its lot; a dispatch
 *  round and its steps stay on theirs (delete and jot again). */
export const lotMovableKinds: EntryKind[] = [
  ...batchKinds.filter((kind) => kind !== "dispatch" && !isRoundKind(kind)),
  "ownerWasteReceive",
  "meatInvoice",
  "receive",
];
/** Changes to other entries: an edit and a delete, each a row of its own in the Daily Log. */
export const changeKinds: EntryKind[] = ["entryEdit", "void"];
/** V2-RUL-02: a core field left empty is saved anyway and listed in the entry's `missing`
 *  (comma-separated keys), shown as this label. */
export const missingText = "ยังไม่ได้จด";
/** Fields no longer asked for (2026-11-25): a sale's total, a sheet's reporter and waste
 *  reasons, an expense's item. Old notes still list them in `missing`; they read as jotted. */
const retiredMissing = (key: string, kind?: EntryKind) =>
  key === "salesTotal" ||
  key === "reporter" ||
  key.startsWith("reason.") ||
  (kind === "expense" && key === "item");
export const missingKeys = (v: Values, kind?: EntryKind) =>
  v.missing
    ? v.missing.split(",").filter((key) => !retiredMissing(key, kind))
    : [];
/** An edit stores the corrected values as `to.<key>` and the ones it replaced as `from.<key>`:
 *  flat keys, so the server strips hidden ones from them like from any other entry. */
export const pack = (prefix: string, values: Values) =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([key]) => key !== "attachmentData")
      .map(([key, value]) => [prefix + key, value]),
  );
export const unpack = (prefix: string, values: Values): Values =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
/** Whose change (edit, delete, undo) of an entry counts when the log is read: the Owner's of
 *  any (a branch's note included, 2026-11-29), a branch's only of one stamped with its own
 *  branch. `entries()` ignores the rest, and so does append_entries. */
export const canChange = (
  by: { role: Role; branch?: string },
  target: Pick<Entry, "role" | "branch">,
) =>
  by.role === "owner" ||
  (by.role === "branch" &&
    target.role === "branch" &&
    target.branch === by.branch);
/** Entries whose `to.` values overlay their target: an edit by an account that may change the
 *  target. A forged edit of another account's entry changes nothing. */
export const isEditOverlay = (
  e: Entry,
  target?: Pick<Entry, "role" | "branch">,
) =>
  e.kind === "entryEdit" &&
  (e.role === "owner" || (!!target && canChange(e, target)));
/* Settings kept as JSON lists in `config` (Settings page). A row deleted in Settings stays in
 * its list as `removed: "1"` (a product's `removed: true`) until it is deleted for good
 * (`purgeConfigRow`, only once no live note names it): the readers still return it, so what
 * was jotted of it still counts and names it, but no Settings list, form or choice offers it
 * again (`live`), save on a note that already holds it. */
type Removed = { removed?: string };
/** The flag of a removed row, as the readers return it. */
const removedOf = (row: unknown): Removed =>
  (row as Values | undefined)?.removed ? { removed: "1" } : {};
/** The rows of a list not deleted in Settings. */
export const live = <T extends { removed?: unknown }>(rows: T[]) =>
  rows.filter((row) => !row.removed);
/** A dated version of a setting (T15): in force from `from` ("" = from the start) until the
 *  next one. Saved oldest first by `mutate`; the row's own value is the newest version's, which
 *  may be dated later than today. */
export type Version<T> = { from: string } & T;
/** The version of `versions` in force on `on` (today when not given, so a version dated later
 *  never shows early): the newest whose `from` is not after it. Undefined without versions:
 *  the row's own value stands. */
const versionOn = <T extends { from: string }>(
  versions: T[] | undefined,
  on = today(),
) =>
  !versions?.length
    ? undefined
    : (versions.findLast((v) => v.from <= on) ?? versions[0]);
/** A stored version list (`gpFrom`, `itemsFrom`, `costFrom`): its rows with a `from`. */
const versionsOf = (rows: unknown): Values[] | undefined =>
  Array.isArray(rows)
    ? rows.filter((row) => typeof row?.from === "string")
    : undefined;
/** `payDays`: the days after a sale the channel pays it out (เงินเข้ากี่วัน; "" = 0). Its GP
 *  by date is `channelGpVersions`. */
type Channel = {
  key: string;
  name: string;
  gp: number;
  payDays: number;
  settle: ChannelSettle;
  note: string;
} & Removed;
/** How a channel's money reaches the shop (2026-12-13): an app pays the sale less its GP
 *  `payDays` later; booth cash is held until the Owner records it handed over; a QR goes
 *  straight into the shop's account on the sale day. A row saved before reads as `app`. */
export const channelSettles = {
  app: "แอปโอนเข้าบัญชี",
  handover: "พนักงานนำส่ง",
  direct: "เข้าบัญชีร้านทันที",
} as const;
export type ChannelSettle = keyof typeof channelSettles;
/** A channel's stored `gpFrom`: its GP % by date (T15), oldest first; undefined while it never
 *  changed (`gp` holds from the start). Not on `salesChannels`' rows, which Settings saves
 *  back as text. */
const gpVersions = (row: unknown) =>
  versionsOf((row as { gpFrom?: unknown } | undefined)?.gpFrom)?.map((v) => ({
    from: v.from,
    gp: Number(v.gp) || 0,
  }));
/** `id` is what entries name (`used.<id>`, a payment's `item`) and never changes; `code` is the
 *  code people read (its SKU), issued by `mutate` when the list is saved ("" until then); `unit`
 *  is what the item is counted in. */
export type Material = {
  id: string;
  code: string;
  name: string;
  unit: string;
} & Removed;
type PayCategory = { id: string; name: string } & Removed;
/** A code the web issues for a row of a Settings list: `<prefix>-0001` up, one sequence per
 *  prefix (`RM` a kind of meat, `ING` an ingredient, `MAT` a material, `AST` an asset (`ITM` before 2026-12-12),
 *  `SKU` a product). */
export const codeNumber = (prefix: string, code = "") =>
  Number(new RegExp(`^${prefix}-(\\d+)$`).exec(code)?.[1] ?? 0);
export const codeText = (prefix: string, n: number) =>
  `${prefix}-${String(n).padStart(4, "0")}`;
const listDefaults = {
  // รายการเนื้อ: one kind until the Owner adds another (meatTypes).
  meatTypes: JSON.stringify([
    { id: "meat", code: "RM-0001", name: "เนื้อ", unit: "กก." },
  ]),
  /* รายชื่อผู้ขาย: Foodiva until the Owner adds another (suppliers). No contact or address
   * keys: the reader takes them from the settings kept before the list. */
  suppliers: JSON.stringify([{ id: "foodiva", name: "Foodiva" }]),
  // รายการวัตถุดิบ: empty until Accounting buys one or the Owner adds one (ingredientList).
  ingredientList: "[]",
  salesChannels: JSON.stringify([
    {
      key: "lineMan",
      name: "LINE MAN",
      gp: "10",
      settle: "app",
      note: "โอนเข้าบัญชีทุกวันอัตโนมัติ หัก GP แล้ว",
    },
    {
      key: "sales.grab",
      name: "Grab",
      gp: "30",
      settle: "app",
      note: "โอนเข้าบัญชีทุกวันอัตโนมัติ หัก GP แล้ว",
    },
    {
      key: "sales.cash",
      name: "เงินสดหน้าบูธ",
      gp: "0",
      settle: "handover",
      note: "พนักงานถือไว้ ต้องนำส่ง",
    },
    {
      key: "sales.qr",
      name: "QR เข้าบัญชีร้าน",
      gp: "0",
      settle: "direct",
      note: "เข้าบัญชีร้านทันที",
    },
  ]),
  /* The delivery project (the branches, LINE MAN and Grab) and the Paragon booth (dates per the
   * mockup; Settings changes them). */
  projects: JSON.stringify([
    {
      id: shopProject,
      name: "เนิร์ดเนื้อ Delivery",
      slug: "delivery",
      type: "delivery",
      points: branches.map((id) => ({
        id,
        name: `สาขา${id}`,
        channels: ["lineMan", "sales.grab"],
      })),
    },
    {
      id: paragonProject,
      name: "Nerdnuea x Paragon",
      slug: "paragon",
      type: "booth",
      points: [
        {
          id: "pt-1",
          name: "บูธ Paragon Food Hall",
          from: "2026-12-01",
          to: "2026-12-14",
          channels: ["sales.cash", "sales.qr"],
        },
      ],
    },
  ]),
  // The shop's daily stock sheet, in its order: name, unit.
  materialList: JSON.stringify(
    [
      ["กล่องบรรจุ", "กล่อง"],
      ["ซองเนื้อ", "ซอง"],
      ["ซองข้าวเหนียว", "ซอง"],
      ["ถุงกระดาษ", "ถุง"],
      ["น้ำพริกถุง (1kg)", "ถุง"],
      ["ถ้วยกระดาษ", "ถ้วย"],
      ["น้ำพริกพร้อมใช้ (ถ้วย)", "ถ้วย"],
      ["กระดาษรองกล่อง", "แพ็ค"],
      ["ถุงมือดำ", "กล่อง"],
      ["ทิชชู", "ห่อ"],
      ["ถุงซีล", "ถุง"],
      ["หมวกคลุมผม", "ชิ้น"],
      ["ถุงดำ", "ถุง"],
      ["เกลือ", "กล่อง"],
      ["น้ำยาล้างจาน", "แกลลอน"],
      ["สติ๊กเกอร์วิธีอุ่น", "แผ่น"],
      ["สติ๊กเกอร์น้ำพริก", "แผ่น"],
      ["สติ๊กเกอร์แถบยาว", "แผ่น"],
      ["กระดาษความร้อน", "ม้วน"],
      ["ถ่าน AA", "ก้อน"],
      ["ถ่าน AAA", "ก้อน"],
      ["หน้ากากอนามัย", "กล่อง"],
      ["ถุงหิ้วพลาสติกใส 12x20", "ห่อ"],
    ].map(([name, unit], index) => ({
      id: `m${index + 1}`,
      code: codeText("MAT", index + 1),
      name,
      unit,
    })),
  ),
  payCategories: JSON.stringify([
    { id: "meat", name: "เนื้อ" },
    { id: "smoke", name: "ค่ารม" },
    { id: "packaging", name: "แพ็กเกจ/วัสดุ" },
    { id: "ingredient", name: "วัตถุดิบ" },
    { id: "payroll", name: "ค่าแรง" },
    { id: "rent", name: "ค่าเช่า/น้ำไฟ" },
    { id: "transport", name: "ขนส่ง" },
    { id: "marketing", name: "การตลาด" },
    { id: "capex", name: "อุปกรณ์/ลงทุน" },
    { id: "other", name: "อื่น ๆ" },
  ]),
  // Read only until 「รายการสินค้า」 is saved (products): the standard box's components.
  boxRecipe: "[]",
  // ค่าใช้จ่ายคงที่ต่อเดือน: none until the Owner adds one (fixedCosts).
  fixedCosts: "[]",
  // รายชื่อพนักงาน (Staff 2026-12-13): none until the Owner adds one (staffList).
  staffList: "[]",
};
/** A list setting as stored; anything unreadable (or not there yet) is the default. */
function list(config: Values, key: keyof typeof listDefaults): Values[] {
  try {
    const parsed: unknown = JSON.parse(config[key] ?? listDefaults[key]);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return JSON.parse(listDefaults[key]);
}
/** The sale form has one money field per channel (`key`); `gp` is the channel's GP %: the
 *  one in force on `on` (a day; today when not given, T15). */
export const salesChannels = (config: Values, on?: string): Channel[] =>
  list(config, "salesChannels").map((c) => ({
    key: c.key,
    name: c.name,
    gp: versionOn(gpVersions(c), on)?.gp ?? (Number(c.gp) || 0),
    payDays: Number(c.payDays) || 0,
    settle: Object.hasOwn(channelSettles, c.settle ?? "")
      ? (c.settle as ChannelSettle)
      : "app",
    note: c.note ?? "",
    ...removedOf(c),
  }));
/** The GP % versions of the sales channel `key` (T15), for Settings' list of them. */
export const channelGpVersions = (
  config: Values,
  key: string,
): Version<{ gp: number }>[] | undefined =>
  gpVersions(list(config, "salesChannels").find((c) => c.key === key));
/** V2-CAL-01: the money of a sale brought in from the shop's old books, already after the
 *  channel's GP: counted in the sales, GP 0. Not a channel of Settings (`checkConfig` refuses
 *  the key) and not a field of the sale form: nobody jots it, only imported entries carry it. */
/** A branch's sale: the day's total from its order machine, whatever the channels in Settings.
 *  Typed, it is the sale's money (`saleMoney`); the channels' fields only break it down. */
export const saleTotal = { key: "salesTotal", name: "ยอดขายรวม" };
export const legacySale = {
  key: "sales.legacy",
  name: "ยอดเดิม (หลัง GP แล้ว)",
};
/** What an `income` note is (V2-PAY-09): money beyond the branches' sales, which is revenue,
 *  or the cash a sales channel paid for sales already jotted, which is not (it would count
 *  twice), or the owner's capital put in (`capital`): cash, never revenue. One with no type
 *  reads as `other`. */
export const incomeTypes = {
  other: "อื่นๆ",
  sales: "ยอดขาย",
  capital: "เงินลงทุน",
} as const;
/** An `income` note's type key: any other stored value reads as `other`. */
export const incomeTypeOf = (v: Values): keyof typeof incomeTypes =>
  v.incomeType === "sales" || v.incomeType === "capital"
    ? v.incomeType
    : "other";
/** The `expense` ประเภท of capital the owner takes back out: cash, never a P&L expense. */
export const capitalOutType = "ถอนทุน";
/** What investment money was spent on (Investment, 2026-12-13): an `expense`'s
 *  `investCategory` tags it as spent from the capital. The tag changes no figure of the P&L. */
export const investCategories = {
  equip: "อุปกรณ์และเครื่องครัว",
  fitout: "ตกแต่งครัว / บูธ",
  deposit: "มัดจำและค่าเช่าล่วงหน้า",
  stock0: "สต๊อกตั้งต้น",
  mkt: "การตลาดเปิดตัว",
  admin: "จดทะเบียนและระบบ",
} as const;
export type InvestCategory = keyof typeof investCategories;
/** The key of the company's own budget in `investBudgets`; the others are project ids. */
export const companyBudget = "company";
/** The capital allocated (baht) to the company and to each project (`config.investBudgets`, a
 *  JSON object); anything unreadable is none. */
export const investBudgets = (config: Values): Record<string, number> => {
  try {
    const parsed: unknown = JSON.parse(config.investBudgets ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return Object.fromEntries(
        Object.entries(parsed).map(([key, n]) => [key, Number(n) || 0]),
      );
  } catch {}
  return {};
};
/** How a staff member is paid (Staff 2026-12-13): by the work day jotted (`workDay`) or by
 *  the month. */
export const staffTypes = { daily: "รายวัน", monthly: "รายเดือน" } as const;
export type StaffType = keyof typeof staffTypes;
/** A row of 「รายชื่อพนักงาน」 (`config.staffList`, Staff 2026-12-13): `id` (ST-NNNN, issued by
 *  `mutate`) is what a `workDay` and a wage `expense` name in `staff`; `rate` baht a day or a
 *  month and `ot` baht an OT hour, each the one in force on the day asked (dated versions
 *  `rateFrom` / `otFrom`, as a GP's); `place` where they usually work; `since` the day the row
 *  was added and `removedOn` the day it was deleted (a monthly wage accrues between). */
export type StaffMember = {
  id: string;
  name: string;
  role: string;
  type: StaffType;
  rate: number;
  ot: number;
  place: string;
  since: string;
  removedOn: string;
} & Removed;
/** 「รายชื่อพนักงาน」 with each rate in force on `on` (today when not given). */
export const staffList = (config: Values, on?: string): StaffMember[] =>
  list(config, "staffList").map((row) => {
    const dated = (history: unknown) =>
      versionOn(versionsOf(history) as Version<Values>[] | undefined, on);
    const rate = dated(row.rateFrom)?.rate ?? row.rate;
    const ot = dated(row.otFrom)?.ot ?? row.ot;
    return {
      id: String(row.id ?? ""),
      name: row.name ?? "",
      role: row.role ?? "",
      type: row.type === "monthly" ? "monthly" : "daily",
      rate: Number(rate) || 0,
      ot: Number(ot) || 0,
      place: row.place || centralPlace,
      since: row.since ?? "",
      removedOn: row.removedOn ?? "",
      ...removedOf(row),
    };
  });
/** A wage paid that names no staff member of the list (an older note, a typed name). */
export const unassignedStaff = "ไม่ระบุพนักงาน";
/** A sale the old books give no branch for is stored with `branch: ""` and reads as this. */
export const noBranch = "ไม่ระบุสาขา";
/** The material list as Settings last saved it. The list in use is `materialList(db)`
 *  (derived.ts): this one with the branches' `stockItem` notes since laid over. A row saved
 *  before units has none: it reads as ชิ้น, what a count was in. A row saved before the code
 *  was `code` keeps it as `sku` (scripts/migrate-material-codes.mjs renames it). */
export const configMaterials = (config: Values): Material[] =>
  list(config, "materialList").map((m) => ({
    id: m.id,
    code: m.code ?? m.sku ?? "",
    name: m.name,
    unit: m.unit || "ชิ้น",
    ...removedOf(m),
  }));
/** A kind of meat of 「รายการเนื้อ」, bought, smoked and stocked apart from the others (a
 *  breed, a cut: the name says which). `id` is what notes name: a PO's and a Lot's
 *  `meatType`, a product's component, a branch sheet's row. `meat` is the meat every note
 *  saved before the list is of (it stays in the list, deleted or not); one added later is
 *  `meat-<id>`. A deleted one is `removed`, still read. `code` (`RM-0001` up) is only the code people
 *  read, issued by `mutate` when the list is saved ("" until then); `meat`'s is RM-0001. */
export type MeatType = {
  id: string;
  code: string;
  name: string;
  /** What the meat is counted in, as shown; a row saved before units reads as กก. Recipes
   *  still take it in grams a piece and sheets in kg (`isGramItem`). */
  unit: string;
  stage: "raw" | "cooked";
} & Removed;
/** The unit of a kind of meat with none saved. */
export const meatUnit = "กก.";
export const meatItem = "meat";
const firstMeatCode = "RM-0001";
export const isMeatItem = (id: string) =>
  id === meatItem || id.startsWith("meat-");
/** 「รายการเนื้อ」 as Settings holds it (`config.meatTypes`), in its saved order; `meat` is
 *  always there (first when the list lacks it). */
export const meatTypes = (config: Values): MeatType[] => {
  const rows = list(config, "meatTypes")
    .filter((row) => isMeatItem(String(row?.id ?? "")))
    .map((row) => ({
      id: String(row.id),
      code:
        String(row.code ?? "") || (row.id === meatItem ? firstMeatCode : ""),
      name: String(row.name ?? "").trim() || "เนื้อ",
      unit: String(row.unit ?? "").trim() || meatUnit,
      stage: (row.stage === "raw" || row.stage === "cooked"
        ? row.stage
        : String(row.code ?? "").startsWith("CM-")
          ? "cooked"
          : "raw") as MeatType["stage"],
      ...removedOf(row),
    }));
  return rows.some((row) => row.id === meatItem)
    ? rows
    : [
        {
          id: meatItem,
          code: firstMeatCode,
          name: "เนื้อ",
          unit: meatUnit,
          stage: "raw",
        },
        ...rows,
      ];
};
/** A stored meat row's stage: as saved, else a CM- code is cooked and anything else raw. */
export const meatStage = (row: Values): MeatType["stage"] =>
  row.stage === "raw" || row.stage === "cooked"
    ? row.stage
    : String(row.code ?? "").startsWith("CM-")
      ? "cooked"
      : "raw";
export const rawMeatTypes = (config: Values) =>
  meatTypes(config).filter((type) => type.stage === "raw");
export const cookedMeatTypes = (config: Values) =>
  meatTypes(config).filter((type) => type.stage === "cooked");
/** A seller of 「รายชื่อผู้ขาย」 (`config.suppliers`): a PO เนื้อ's `supplier` picks one by
 *  `name`, and its PO document prints the `contact` and `address`. `foodiva` stays in the
 *  list (deleted or not, renamable); one added later is `sup-<id>`. */
export type Supplier = {
  id: string;
  name: string;
  contact: string;
  address: string;
  /** เครดิต (Inventory 2026-12-13): the days after a supply PO's receipt its bill falls due;
   *  null when none is typed (due on the receipt's day). */
  creditDays: number | null;
} & Removed;
const firstSupplier = "foodiva";
/** 「รายชื่อผู้ขาย」 in its saved order, `foodiva` always there (first when the list lacks it). A row saved before the list has no `contact` /
 *  `address`: Foodiva's are the settings kept before it (`foodivaContact`, `foodivaAddress`).
 *  shortcut: notes keep the supplier's name, so a rename does not reach past notes; key them
 *  by id if that matters. */
export const suppliers = (config: Values): Supplier[] => {
  const rows = list(config, "suppliers")
    .filter((row) => row?.id)
    .map((row) => {
      const legacy = row.id === firstSupplier;
      return {
        id: String(row.id),
        name: String(row.name ?? "").trim() || (legacy ? "Foodiva" : ""),
        contact: String(
          row.contact ?? (legacy ? config.foodivaContact : "") ?? "",
        ),
        address: String(
          row.address ?? (legacy ? config.foodivaAddress : "") ?? "",
        ),
        creditDays:
          (row.creditDays ?? "") === "" ? null : Number(row.creditDays) || 0,
        ...removedOf(row),
      };
    });
  return rows.some((row) => row.id === firstSupplier)
    ? rows
    : [
        {
          id: firstSupplier,
          name: "Foodiva",
          contact: config.foodivaContact ?? "",
          address: config.foodivaAddress ?? "",
          creditDays: null,
        },
        ...rows,
      ];
};
/** The kind of meat of a PO เนื้อ or a Lot รมควัน (`values.meatType`); one saved before the
 *  list is of `meat`. */
export const rawMeatTypeOf = (lot?: Pick<Lot, "values">) =>
  lot?.values.meatType || meatItem;
/** Stock follows an explicit output only; historical shipments keep their original kind. */
export const meatTypeOf = (lot?: Pick<Lot, "values" | "kind">) =>
  (lot?.kind === "shipment" && lot.values.outputMeatType) || rawMeatTypeOf(lot);
/** A kind of meat's name; an id no longer in the list reads as itself. */
export const meatTypeName = (config: Values, id: string) =>
  meatTypes(config).find((type) => type.id === id)?.name ?? id;
/** An ingredient of 「รายการวัตถุดิบ」 (`config.ingredientList`, rows `{ id, code, name, unit }`):
 *  bought on Accounting (ประเภท วัตถุดิบ, which adds it) and stocked like a material, but on a
 *  branch's Stock sheet beside the meat. Its `code` (`ING-0001` up, issued by `mutate`) is its
 *  SKU: what an expense, a transfer and the warehouses' moves name it by. `id` is `ing-<id>`,
 *  so `sheetOf` tells it apart with no list at hand. Read as a `Material`. */
export const isIngredientItem = (id: string) => id.startsWith("ing-");
/** The ประเภทสินค้า of an Accounting `expense` that buys an ingredient. */
export const ingredientType = "วัตถุดิบ";
export const ingredientList = (config: Values): Material[] =>
  list(config, "ingredientList")
    .filter((row) => isIngredientItem(String(row?.id ?? "")))
    .map((row) => ({
      id: row.id,
      code: row.code ?? "",
      name: row.name,
      unit: row.unit || "ชิ้น",
      ...removedOf(row),
    }));
/** The components typed in grams a piece (each kind of meat); a sheet counts them in kg. */
export const isGramItem = isMeatItem;
/** A product of 「รายการสินค้า」: `items` is what one piece sold or given away takes from a
 *  branch's stock (V2-CAL-10), by item id (`meat`, `rice`, `chili`, a material's): grams for
 *  `gramItems`, tubes for the chili, a material's own unit. A component left empty or at 0 is
 *  not in it. `code` is the code people read, issued by `mutate` when the list is saved (""
 *  until then). `off` (หยุดขาย): no new sale or gift is offered it; what was jotted of it still
 *  counts everywhere. `removed` (deleted in Settings): the same, and it leaves the Settings list
 *  too. */
export type Product = {
  id: string;
  code: string;
  name: string;
  unit: string;
  off: boolean;
  removed: boolean;
  /** Menu & Recipe's หมวด (2026-12-13, mockup); "" while none was typed. */
  category: string;
  /** The ids of the projects that sell it (ขายที่โปรเจกต์, 2026-12-13); null: a product saved
   *  before, offered by every project. */
  projects: string[] | null;
  items: Map<string, number>;
  /** The recipe by date (T15); `items` is the one in force on `on` (today by default). */
  itemsFrom?: Version<{ items: Map<string, number> }>[];
};
/* รหัสสินค้า (SKU): `SKU-0001` up; only a product for sale has one (2026-12-08). */
export const productCodeNumber = (code = "") => codeNumber("SKU", code);
export const productCodeText = (n: number) => codeText("SKU", n);
/** The standard box: what every note's `boxes` counts. It stays in the list (deleted or not). */
export const boxProduct = "box";
/** The unit of a product with none typed: a row saved before units has none. */
export const productUnit = (id: string) =>
  id === boxProduct ? "กล่อง" : "ชิ้น";
const itemsOf = (rows: unknown): Map<string, number> =>
  new Map(
    (Array.isArray(rows) ? rows : [])
      .map((row): [string, number] => [row?.id, Number(row?.qty) || 0])
      .filter(([id, qty]) => id && qty > 0),
  );
/** 「รายการสินค้า」 as Settings holds it (`config.products`). Before any was saved it is the
 *  standard box alone, made of the old 「สูตรต่อกล่อง」 (`config.boxRecipe`, which nothing
 *  writes any more). Each recipe is the one in force on `on` (today when not given, T15). */
export const products = (config: Values, on?: string): Product[] => {
  let rows: unknown;
  try {
    rows = JSON.parse(config.products ?? "");
  } catch {}
  return Array.isArray(rows) && rows.length
    ? rows.map((row) => {
        const itemsFrom = versionsOf(row?.itemsFrom)?.map((v) => ({
          from: v.from,
          items: itemsOf(v.items),
        }));
        return {
          id: String(row?.id ?? ""),
          code: String(row?.code ?? ""),
          name: String(row?.name ?? ""),
          unit:
            String(row?.unit ?? "").trim() ||
            productUnit(String(row?.id ?? "")),
          off: row?.off === true,
          removed: row?.removed === true,
          category: String(row?.category ?? "").trim(),
          projects: Array.isArray(row?.projects)
            ? row.projects.map(String)
            : null,
          items: versionOn(itemsFrom, on)?.items ?? itemsOf(row?.items),
          ...(itemsFrom && { itemsFrom }),
        };
      })
    : [
        {
          id: boxProduct,
          code: "",
          name: "กล่องมาตรฐาน",
          unit: productUnit(boxProduct),
          off: false,
          removed: false,
          category: "",
          projects: null,
          items: itemsOf(list(config, "boxRecipe")),
        },
      ];
};
/** The value of a `sale` or an `influencerBox` note that holds its count of a product: the
 *  box's stays `boxes`, where every note saved before the list has it. */
export const productKey = (id: string) =>
  id === boxProduct ? "boxes" : `product.${id}`;
export const isProductKey = (key: string) =>
  key === "boxes" || key.startsWith("product.");
/** A sale's keys (2026-12-13, the mockup's sale form): pieces of a menu sold on a channel, pieces
 *  of it given away (กล่องแจก), and its price on that channel as `mutate` stamped it at the save
 *  (a later price change moves no history). `<channelKey>` is the money the channel reported
 *  (ยอดตามรายงาน), `giftTo` who got the gifts, `closed: "1"` a day the point did not sell. */
export const saleQtyKey = (productId: string, channel: string) =>
  `qty.${productId}.${channel}`;
export const giftKey = (productId: string) => `gift.${productId}`;
export const salePriceKey = (productId: string, channel: string) =>
  `price.${productId}.${channel}`;
/** The pieces of a product a note sold: a sale's `qty.<id>.*` over its channels, or the count
 *  an older sale or a gift note holds under `productKey`. Gifts are `giftQty`. */
export const productQty = (product: Product, values: Values) => {
  const prefix = `qty.${product.id}.`;
  let qty = Number(values[productKey(product.id)]) || 0;
  for (const key in values)
    if (key.startsWith(prefix)) qty += Number(values[key]) || 0;
  return qty;
};
/** The pieces of a product a sale gave away (`giftKey`). */
export const giftQty = (product: Product, values: Values) =>
  Number(values[giftKey(product.id)]) || 0;
/** The pieces of a `sale` or an `influencerBox` note, over every product of `list` (a product
 *  deleted in Settings included: it is still in the list, `removed`). */
export const pieces = (list: Product[], values: Values) =>
  list.reduce((a, product) => a + productQty(product, values), 0);
/** The word pieces are counted in: the product's own unit while it is the only one. */
export const pieceUnit = (list: Product[]) =>
  list.length > 1 ? "ชิ้น" : (list[0]?.unit ?? "กล่อง");
/** A product's selling price and its cost beside the meat, per piece (`config.productMoney`,
 *  the Owner's only); null where none is set. The box's default to the old `boxPrice` and
 *  `packCost` until it has a row. `prices`: its price per sales channel, by the channel's
 *  key, as typed (`channelPrice` reads one). `channels`: the keys of the sales channels it
 *  is sold on (a key no longer in Settings dropped), null while never chosen. `costFrom`: the
 *  cost by date (T15); `cost` is the one in force on `on` (today when not given). `otherMode`
 *  (2026-12-13, mockup ฿ / %): "pct" reads `cost` as a % of the recipe's food cost
 *  (`recipeCost`), dated as the cost is (`otherModeFrom`, saved with the same day). */
export const productMoney = (config: Values, id: string, on?: string) => {
  let rows: unknown;
  try {
    rows = JSON.parse(config.productMoney ?? "");
  } catch {}
  const row: Values | undefined = Array.isArray(rows)
    ? rows.find((row) => row?.id === id)
    : undefined;
  const figure = (value = "") => (value === "" ? null : Number(value) || 0);
  const typed: unknown = row?.prices;
  const prices: Values =
    typed && typeof typed === "object" ? (typed as Values) : {};
  const chosen: unknown = row?.channels;
  const keys = salesChannels(config).map((c) => c.key);
  const channels = Array.isArray(chosen)
    ? chosen.filter((key): key is string => keys.includes(key as string))
    : null;
  const costFrom = versionsOf((row as { costFrom?: unknown })?.costFrom)?.map(
    (v) => ({ from: v.from, cost: figure(v.cost) }),
  );
  const version = versionOn(costFrom, on);
  const modes = versionsOf(
    (row as { otherModeFrom?: unknown })?.otherModeFrom,
  )?.map((v) => ({ from: v.from, otherMode: v.otherMode }));
  const mode = modes ? versionOn(modes, on)?.otherMode : row?.otherMode;
  return row || id !== boxProduct
    ? {
        price: figure(row?.price),
        cost: version ? version.cost : figure(row?.cost),
        otherMode: mode === "pct" ? ("pct" as const) : ("baht" as const),
        prices,
        channels,
        ...(costFrom && { costFrom }),
      }
    : {
        price: figure(config.boxPrice),
        cost: figure(config.packCost),
        otherMode: "baht" as const,
        prices,
        channels,
      };
};
/** Of the sales channels `list`, those a product is sold on: its `channels`, or every one
 *  while it never chose (null). Menu & Recipe works out GP and profit for these only. */
export const productChannels = <C extends { key: string }>(
  list: C[],
  chosen: string[] | null,
) => (chosen ? list.filter((c) => chosen.includes(c.key)) : list);
/** A product's price on the sales channel `key`: its own there, else its base price. */
export const channelPrice = (config: Values, id: string, key: string) => {
  const { price, prices } = productMoney(config, id);
  return (prices[key] ?? "") === "" ? price : Number(prices[key]) || 0;
};
/** The keys of the live sales channels the points of projects `ids` sell on, in Settings
 *  order: the channels a menu sold by those projects is priced on (Menu & Recipe). */
export const projectChannels = (config: Values, ids: string[]) => {
  const sold = new Set(
    projects(config)
      .filter((p) => ids.includes(p.id))
      .flatMap((p) => p.points.flatMap((pt) => pt.channels)),
  );
  return live(salesChannels(config))
    .map((c) => c.key)
    .filter((key) => sold.has(key));
};
/** The menus a point of sale offers, each with the point's channels it is sold on: a product
 *  on sale (not หยุดขาย, not deleted) that names the point's project (one saved before
 *  projects, `projects` null, is offered by every project) and whose channels meet the
 *  point's. */
export const pointMenus = (config: Values, pointId: string) => {
  const point = pointOf(config, pointId);
  if (!point) return [];
  // A channel deleted in Settings is offered no more.
  const offered = new Set(
    salesChannels(config)
      .filter((c) => !c.removed)
      .map((c) => c.key),
  );
  return products(config).flatMap((product) => {
    if (product.off || product.removed) return [];
    if (product.projects && !product.projects.includes(point.project))
      return [];
    const { channels } = productMoney(config, product.id);
    const sold = point.channels.filter(
      (c) => offered.has(c) && (!channels || channels.includes(c)),
    );
    return sold.length ? [{ product, channels: sold }] : [];
  });
};
/** The meat in one piece of a product, in kg: its meat components (every kind, or only
 *  `type`), typed in grams. The box with no meat at all falls back to the old `packKg`, which
 *  is of `meat`. */
export const productMeatKg = (
  config: Values,
  product: Product,
  type?: string,
) => {
  let grams = 0;
  let any = false;
  for (const [id, qty] of product.items)
    if (isMeatItem(id)) {
      any = true;
      if (!type || id === type) grams += qty;
    }
  return grams
    ? grams / 1000
    : !any && product.id === boxProduct && (!type || type === meatItem)
      ? Number(config.packKg) || 0
      : 0;
};
export const payCategories = (config: Values): PayCategory[] =>
  list(config, "payCategories").map((row) => ({
    id: row.id,
    name: row.name,
    ...removedOf(row),
  }));
/** A row of 「ค่าใช้จ่ายคงที่ต่อเดือน」 (`config.fixedCosts`, the Owner's only): the same
 *  `amount` in baht every month, of one branch (`branches`) or, with `branch` "", ส่วนกลาง,
 *  which is not split across the branches. */
export type FixedCost = {
  id: string;
  name: string;
  amount: number;
  branch: string;
} & Removed;
export const fixedCosts = (config: Values): FixedCost[] =>
  list(config, "fixedCosts").map((row) => ({
    id: row.id,
    name: row.name,
    amount: Number(row.amount) || 0,
    branch: row.branch ?? "",
    ...removedOf(row),
  }));
/* The ten category ids of the seed are fixed: these rules hang on them. */
export const payrollCategory = "payroll",
  rentCategory = "rent",
  capexCategory = "capex";
/** Categories whose payment may carry an item and a quantity that go into a branch's stock (V2-PAY-05). */
export const stockCategories = ["packaging", "ingredient"];
/** The categories a branch account pays in (V2-ACC-07). */
export const branchCategories = [
  "ingredient",
  "packaging",
  "transport",
  "other",
];
/** A branch's two daily sheets: its Stock page (meat, ingredients) and its Inventory page
 *  (the material list). */
export const sheets = ["meat", "materials"] as const;
export type Sheet = (typeof sheets)[number];
/** The branches that steam their own sticky rice, so keep raw rice on their sheet (V2-BR-08); the others
 *  buy it cooked and have no rice row anywhere. Anything unreadable is the seed's list. */
export const rawRiceBranches = (config: Values): string[] => {
  for (const stored of [config.rawRiceBranches, seed.config.rawRiceBranches])
    try {
      const parsed: unknown = JSON.parse(stored);
      if (Array.isArray(parsed)) return parsed;
    } catch {}
  return [];
};
/** `config.stockMinimums` (a JSON object of numbers as text), from the retired minimum stock
 *  levels: no page reads it; kept for `scripts/migrate-material-codes.mjs`. Missing or
 *  unreadable is `{}`. */
export const stockMinimums = (config: Values): Record<string, number> => {
  try {
    const parsed: unknown = JSON.parse(config.stockMinimums ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return Object.fromEntries(
        Object.entries(parsed)
          .map(([key, value]): [string, number] => [key, Number(value)])
          .filter(([, value]) => Number.isFinite(value)),
      );
  } catch {}
  return {};
};
/** The payer the shop's own payments name: an older note's payer field offers it. */
export const companyPayer = "บริษัท";
export const seed: Database = {
  version: 9,
  lots: [],
  entries: [],
  config: {
    boxPrice: "350",
    packKg: "0.12",
    packCost: "25",
    /* A round trip to Chef House and back (both legs), the default of a `return` note's
     * shippingFee. The smoke service rate per kg: under 1,000 kg, from 1,000, from 1,500. */
    shippingFee: "6000",
    smokeRate: "220",
    smokeRate1000: "200",
    smokeRate1500: "180",
    ...listDefaults,
    investBudgets: "{}",
    meatTypes: JSON.stringify([
      { id: "meat", code: "RM-0001", name: "เนื้อ", unit: "กก.", stage: "raw" },
      {
        id: "meat-cooked",
        code: "CM-0001",
        name: "เนื้อรมควัน",
        unit: "กก.",
        stage: "cooked",
      },
    ]),
    boxRecipe: JSON.stringify([{ id: "meat-cooked", qty: "120" }]),
    // The old ERP's split: ศาลาแดง steams its rice, มีนบุรี buys it cooked.
    rawRiceBranches: JSON.stringify(["ศาลาแดง"]),
    /* The last `stockItem` entry the saved materialList already holds ("" = none): only the
     * ones after it are laid over the list (materialList in derived.ts). */
    materialListAfter: "",
    companyName: "บริษัท เนิร์ดเนื้อ จำกัด",
    companyAddress: "",
    attention: "",
    companyPhone: "",
    taxId: "",
    foodivaContact: "",
    foodivaAddress: "",
    /* Legacy: a data URL kept only so logos saved before the move to storage still show.
     * New uploads set logoStorageKey (`branding/…`, see attachment-store.ts) instead. */
    logoData: "",
    logoStorageKey: "",
    logoName: "",
  },
};

/** The highest รหัสสินค้า number of 「รายการสินค้า」 as it stands (a deleted product still holds
 *  its code; one deleted for good gave it back): `mutate` issues the next, and a new
 *  product's popup shows it. */
export const lastProductCode = (db: Database) =>
  Math.max(0, ...products(db.config).map((p) => productCodeNumber(p.code)));
/** The codes stamped on the notes of the log, deleted ones included (an undo puts one back):
 *  an expense's, a stock note's or a branch's sheet row's (`stockItem`) `sku`, an edit's
 *  `to.sku` / `from.sku`. A Settings save (`config`) holds none: its lists are read as they
 *  stand. */
export const stampedCodes = (db: Database) =>
  db.entries
    .filter((e) => e.kind !== "config")
    .flatMap((e) => [e.values.sku, e.values["to.sku"], e.values["from.sku"]]);
/** The highest `prefix` code of the `key` list: of its rows as they stand (a deleted row still
 *  holds its code; one deleted for good gave it back) and of the notes that name one
 *  (`stampedCodes`). `mutate` issues the next. */
export const lastCode = (
  db: Database,
  key: "meatTypes" | "ingredientList",
  prefix: string,
) =>
  Math.max(
    0,
    ...[
      ...(key === "meatTypes"
        ? meatTypes(db.config).map((row) => row.code)
        : ingredientList(db.config).map((row) => row.code)),
      ...stampedCodes(db),
    ].map((code) => codeNumber(prefix, code)),
  );
/** A row of a Settings list, as the name checks read it. */
type NamedRow = { id: string; name: string; removed?: unknown; group?: string };
const normName = (name = "") => name.trim().toLowerCase();
/** Why row `id` of `rows` may not go by `name`: another row of the list already does
 *  (trimmed, any case), a deleted one too, which can be restored instead; "" when none.
 *  `liveOnly`: only a live row counts (a row being restored). `group`: only rows of the
 *  same group clash (a raw and a cooked meat may share a name). */
export function nameTaken(
  rows: NamedRow[],
  id: string,
  name: string,
  liveOnly = false,
  group = "",
) {
  const key = normName(name);
  const same = rows.filter(
    (row) =>
      row.id !== id &&
      normName(row.name) === key &&
      (row.group ?? "") === group &&
      !(liveOnly && row.removed),
  );
  return !key || !same.length
    ? ""
    : same.some((row) => !row.removed)
      ? "มีรายการนี้อยู่แล้ว"
      : "มีรายการนี้อยู่แล้ว (ลบไว้ กู้คืนได้)";
}
/** The refusal of a list saved as `rows` over `before`: a row added or renamed to a name
 *  another row holds, or restored to one a live row holds (`nameTaken`). Rows left as they
 *  were are not checked, so a list that already holds two of a name still saves. "" if none. */
export function listNameError(rows: NamedRow[], before: NamedRow[]) {
  const was = new Map(before.map((row) => [row.id, row]));
  for (const row of rows) {
    const old = was.get(row.id);
    const renamed = !old || normName(old.name) !== normName(row.name);
    if (!renamed && !(old.removed && !row.removed)) continue;
    const taken = nameTaken(rows, row.id, row.name, !renamed, row.group);
    if (taken) return `「${row.name.trim()}」${taken}`;
  }
  return "";
}
