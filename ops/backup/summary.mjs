// Writes db/summary.md: a one-page Thai summary of db/app_state.json, so a person can check
// a backup on GitHub without reading JSON. Copied to the backup repo with backup.yml.
//   node summary.mjs            (run from the backup repo root)
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

// shortcut: a copy of `titles` in src/lib/store/model.ts; an unknown kind shows its key.
const titles = {
  purchase: "PO เนื้อ",
  meatInvoice: "บันทึก Invoice Foodiva",
  smokeOrder: "PO รมควัน",
  dispatch: "ส่งไปรมควัน",
  cmReceive: "รับเนื้อที่ Chef House",
  smoked: "น้ำหนักหลังรมควัน",
  return: "ส่งกลับ",
  smokingInvoice: "บันทึก Invoice Chef House",
  goodsReceipt: "ใบรับสินค้า",
  quotation: "ใบเสนอราคา",
  meatStock: "เพิ่ม / ปรับยอดเนื้อ",
  stockAdjust: "ปรับยอดคงเหลือสินค้า",
  pay: "ชำระยอดค้าง",
  reimburse: "คืนเงินพนักงาน",
  income: "รายรับ",
  expense: "รายจ่าย",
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
};

const db = JSON.parse(readFileSync("db/app_state.json", "utf8"));
const entries = db.entries ?? [];
const lots = db.lots ?? [];
const count = (keyOf) =>
  [
    ...entries.reduce(
      (m, e) => m.set(keyOf(e), (m.get(keyOf(e)) ?? 0) + 1),
      new Map(),
    ),
  ].sort((a, b) => b[1] - a[1]);
const files = (dir) =>
  existsSync(dir)
    ? readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? files(p) : [p];
      })
    : [];
const latest = entries.reduce(
  (a, e) => ((e.at ?? "") > (a?.at ?? "") ? e : a),
  null,
);
const dates = entries
  .map((e) => e.date)
  .filter(Boolean)
  .sort();
const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `|${head.map(() => "---").join("|")}|`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");

const md = `# สรุป backup ${new Date().toISOString().slice(0, 10)}

| | |
|---|---|
| รายการทั้งหมด (รวมการแก้ไขและลบ) | ${entries.length} |
| ช่วงวันที่ของรายการ | ${dates.length ? `${dates[0]} ถึง ${dates.at(-1)}` : "-"} |
| บันทึกล่าสุด | ${latest ? `${latest.at} (${titles[latest.kind] ?? latest.kind})` : "-"} |
| PO / Lot | ${lots.length} |
| ไฟล์แนบ | ${files("attachments").length} |

## รายการแยกตามประเภท

${table(
  ["ประเภท", "จำนวน"],
  count((e) => titles[e.kind] ?? e.kind),
)}

## รายการแยกตามสาขา

${table(
  ["สาขา", "จำนวน"],
  count((e) => e.branch || "ส่วนกลาง (Owner)"),
)}

## รายการแยกตามเดือน

${table(
  ["เดือน", "จำนวน"],
  count((e) => (e.date ?? "").slice(0, 7) || "-").sort((a, b) =>
    a[0] < b[0] ? 1 : -1,
  ),
)}
`;
writeFileSync("db/summary.md", md);
console.log(md);
