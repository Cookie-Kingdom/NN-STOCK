"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { ReadOnlyValue } from "@/components/atoms/ReadOnlyValue";
import { Muted } from "@/components/atoms/Text";
import { Textarea } from "@/components/atoms/Textarea";
import { AddressFields } from "@/components/molecules/AddressFields";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { Dialog } from "@/components/molecules/Dialog";
import { EditCell } from "@/components/molecules/EditCell";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import { FormField } from "@/components/molecules/FormField";
import { FormGrid } from "@/components/molecules/FormGrid";
import {
  MoveButtons,
  PurgeButton,
  RemovedToggle,
  RestoreButton,
  nextLive,
} from "@/components/molecules/RowOrder";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { SectionAction } from "@/components/molecules/SectionAction";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import {
  EffectiveFrom,
  ProductDialog,
  newProduct,
  sinceLabel,
  productDrafts,
  productItems,
  productRemoval,
  productsTitle,
  type ProductDraft,
} from "./ProductDialog";
import {
  MaterialsDialog,
  ingredientsTitle,
  materialsTitle,
} from "./MaterialsDialog";
import { isNegative } from "./MoneySummary";
import { assetsTitle, SkuDialog } from "./SkuDialog";
import { SettingsPoints } from "./SettingsPoints";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { addressParts, addressText, addressValue } from "@/lib/address";
import { logoAccept, saveLogo, useLogoSrc } from "@/lib/attachment-store";
import { dateLabel, fmt } from "@/lib/format";
import { unitOptions } from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
  channelGpVersions,
  channelSettles,
  fixedCosts,
  ingredientList,
  live,
  materialList,
  meatTypes,
  moveConfigRow,
  suppliers,
  mutate,
  nameTaken,
  meatStage,
  payCategories,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  salesChannels,
  seed,
  shopProject,
  skuCatalogue,
  branches,
  type ConfigList,
  type Database,
  type Values,
} from "@/lib/store";

type Section =
  | "numbers"
  | "channels"
  | "categories"
  | "meats"
  | "suppliers"
  | "fixedCosts"
  | "header"
  | "opening";
type ListSection =
  "channels" | "categories" | "meats" | "suppliers" | "fixedCosts";
/** A list whose rows move, delete and come back: a list section, or 「รายการสินค้า」. */
type OrderedList = ListSection | "products";
type Setting = {
  key: string;
  label: string;
  unit?: string;
  wide?: boolean;
  /** Starts a row: the first field of a party's block. */
  row?: boolean;
  /** A Thai address in parts (`AddressFields`), stored as `lib/address.ts` says. */
  address?: boolean;
  /** An address: several lines. */
  lines?: boolean;
};

const numbers: Setting[] = [
  { key: "packKg", label: "น้ำหนักเนื้อต่อกล่อง", unit: "กก." },
  { key: "shippingFee", label: "ค่าขนส่งไป-กลับต่อรอบ", unit: "บาท" },
  { key: "smokeRate", label: "ค่ารมต่อกก. ต่ำกว่า 1,000 กก.", unit: "บาท" },
  { key: "smokeRate1000", label: "ค่ารมต่อกก. ตั้งแต่ 1,000 กก.", unit: "บาท" },
  { key: "smokeRate1500", label: "ค่ารมต่อกก. ตั้งแต่ 1,500 กก.", unit: "บาท" },
];
/** The buyer's block, in the order a PO prints it (a PO เนื้อ's sellers are a list). */
const header: Setting[] = [
  { key: "companyName", label: "ชื่อบริษัท" },
  { key: "companyAddress", label: "ที่อยู่", wide: true, address: true },
  { key: "attention", label: "ผู้ติดต่อ" },
  { key: "companyPhone", label: "เบอร์ติดต่อ" },
  { key: "taxId", label: "เลขผู้เสียภาษี" },
];
const logoKeys = ["logoStorageKey", "logoData", "logoName"];
/** A list setting: the `config` key that holds it as JSON, the value that names a row, the
 *  values a row carries beside its name (`figure`: a number; `lines`: several lines), and the
 *  id a new row gets (blueprint 1.3). */
const lists: Record<
  ListSection,
  {
    title: string;
    key: ConfigList;
    id: "key" | "id";
    name: string;
    extras?: {
      key: string;
      label: string;
      figure?: boolean;
      /** A figure in baht, read as money. */
      money?: boolean;
      lines?: boolean;
      /** A pick of these (value → label). */
      options?: Record<string, string>;
    }[];
    /** The column of the code the web issues a row on the save (read-only). */
    code?: string;
    add: string;
    prefix: string;
  }
> = {
  channels: {
    title: "ช่องทางขาย",
    key: "salesChannels",
    id: "key",
    name: "ช่องทาง",
    extras: [
      { key: "gp", label: "GP %", figure: true },
      { key: "payDays", label: "เงินเข้ากี่วัน", figure: true },
      { key: "settle", label: "เงินเข้าอย่างไร", options: channelSettles },
      { key: "note", label: "หมายเหตุ" },
    ],
    add: "เพิ่มช่องทาง",
    // An added channel keeps its money under this prefix (checkConfig).
    prefix: "sales.",
  },
  categories: {
    title: "หมวดจ่ายเงิน",
    key: "payCategories",
    id: "id",
    name: "หมวด",
    add: "เพิ่มหมวด",
    prefix: "c",
  },
  meats: {
    title: "รายการเนื้อ",
    key: "meatTypes",
    id: "id",
    name: "ชนิดเนื้อ",
    code: "รหัส",
    add: "เพิ่มชนิดเนื้อ",
    // A kind of meat's id (isMeatItem).
    prefix: "meat-",
  },
  suppliers: {
    title: "รายชื่อผู้ขาย",
    key: "suppliers",
    id: "id",
    name: "ผู้ขาย",
    extras: [
      { key: "contact", label: "ผู้รับออเดอร์" },
      { key: "address", label: "ที่อยู่", lines: true },
      { key: "creditDays", label: "เครดิต (วัน)", figure: true },
    ],
    add: "เพิ่มผู้ขาย",
    prefix: "sup-",
  },
  fixedCosts: {
    title: "ค่าใช้จ่ายคงที่ต่อเดือน",
    key: "fixedCosts",
    id: "id",
    name: "รายการ",
    extras: [{ key: "amount", label: "บาท/เดือน", figure: true, money: true }],
    add: "เพิ่มรายการ",
    prefix: "fc-",
  },
};
const titles: Record<Section, string> = {
  numbers: "น้ำหนัก ค่าขนส่ง และค่ารมใช้คำนวณต้นทุน",
  header: "ข้อมูลเอกสาร",
  channels: lists.channels.title,
  categories: lists.categories.title,
  meats: lists.meats.title,
  suppliers: lists.suppliers.title,
  fixedCosts: lists.fixedCosts.title,
  opening: "ยอดเงินยกมา",
};
const listNotes: Record<OrderedList, string> = {
  channels:
    "ช่องทางที่เพิ่มจะมีช่องยอดเงินในฟอร์มยอดขาย เงินเข้ากี่วัน = จำนวนวันหลังวันขายที่ช่องทางโอนเงิน (ว่าง = วันเดียวกัน) ใช้คิดเงินค้างรับในหน้าการเงิน เงินเข้าอย่างไร = แอปโอนเข้าบัญชี พนักงานนำส่ง (เงินสดหน้าบูธ) หรือเข้าบัญชีร้านทันที (QR) แก้ GP แล้วเลือกวันที่มีผล รายการขายก่อนวันนั้นคิด GP เดิม ช่องทางที่ลบแล้วไม่ขึ้นในฟอร์มใหม่ แต่ยอดที่เคยจดยังนับตามเดิม และกู้คืนได้",
  categories:
    "หมวดที่ลบแล้วไม่ขึ้นในฟอร์มใหม่ แต่ยอดที่เคยจดยังนับตามเดิม และกู้คืนได้",
  meats:
    "เนื้อดิบใช้รหัส RM และเนื้อปรุงสุกใช้รหัส CM เลือกประเภทตอนเพิ่มรายการ รหัสและประเภทเดิมเปลี่ยนไม่ได้ PO รมควันเลือกเนื้อดิบที่ใช้และเนื้อปรุงสุกที่ได้รับกลับ สต๊อกรวมตามรหัสและเก็บรายละเอียด Lot ชนิดที่ลบแล้วยังเก็บประวัติและกู้คืนได้",
  suppliers:
    "ผู้ขายที่ใช้ในฟอร์ม PO เนื้อและใบสั่งซื้อ ผู้รับออเดอร์และที่อยู่จะพิมพ์บนเอกสาร PO เครดิต = จำนวนวันหลังรับของที่ต้องจ่าย (ว่าง = จ่ายวันที่รับ) ใช้ตั้งวันครบกำหนดในหน้าบัญชี ผู้ขายที่ลบแล้วไม่ขึ้นในฟอร์มใหม่ แต่ยอดที่เคยจดยังนับตามเดิม และกู้คืนได้ แก้ชื่อแล้ว PO เดิมยังใช้ชื่อเดิม",
  fixedCosts:
    "ค่าใช้จ่ายที่เท่ากันทุกเดือน เช่น ค่าเช่า เงินเดือน แต่ละรายการเป็นของสาขาเดียว หรือของส่วนกลางที่ไม่แบ่งให้สาขา รายการที่ลบแล้วกู้คืนได้",
  products:
    "สินค้าแต่ละรายการมีช่องจำนวนในฟอร์มยอดขายและกล่องแจก ขายหรือแจก 1 ชิ้น เว็บตัดสต๊อกของสาขาตามส่วนประกอบให้เอง แยกจาก “ใช้ไป” ที่สาขาพิมพ์ แก้ส่วนประกอบหรือต้นทุนอื่นแล้วเลือกวันที่มีผล ก่อนวันนั้นใช้ค่าเดิม สินค้าที่ลบแล้วหรือ「หยุดขาย」ไม่ขึ้นในฟอร์มใหม่ แต่ยอดที่เคยจดยังนับตามเดิม สินค้าที่ลบแล้วกู้คืนได้ SKU ออกให้อัตโนมัติตอนบันทึก และไม่เปลี่ยนเมื่อแก้ชื่อ กดรูปดินสอเพื่อแก้ไข",
};
/** A list as its rows are stored: every value a string, the rows deleted (`removed`) too. */
const rowsOf = (db: Database, section: ListSection): Values[] =>
  section === "channels"
    ? salesChannels(db.config).map((c) => ({
        ...c,
        gp: String(c.gp),
        payDays: c.payDays ? String(c.payDays) : "",
      }))
    : section === "meats"
      ? meatTypes(db.config)
      : section === "suppliers"
        ? suppliers(db.config).map((s) => ({
            ...s,
            creditDays: s.creditDays === null ? "" : String(s.creditDays),
          }))
        : section === "fixedCosts"
          ? fixedCosts(db.config).map((c) => ({
              ...c,
              amount: String(c.amount),
            }))
          : payCategories(db.config);
/** The values a row of `section` is edited by: its name and its extras. */
const editable = (section: ListSection, row: Values): Values => ({
  name: row.name ?? "",
  ...(section === "meats"
    ? { stage: row.stage || "raw", unit: row.unit ?? "" }
    : section === "fixedCosts"
      ? { branch: row.branch ?? "" }
      : {}),
  ...Object.fromEntries(
    (lists[section].extras ?? []).map((extra) => [
      extra.key,
      row[extra.key] ?? "",
    ]),
  ),
});
/** The id a new row of `section` gets. */
// ponytail: the clock as the short id; one Owner adds one row at a time.
const newRowId = (section: ListSection) =>
  lists[section].prefix + Date.now().toString(36);
/** What 「ยอดเงินยกมา」 holds a row for: the company's cash, and the project's. Accounting
 *  counts both; the project's Finance only its own (`cashOpening`). */
const openingScopes = [
  { purpose: "company", project: "", label: "บริษัท" },
  { purpose: "project", project: shopProject, label: shopProject },
];
const sameScope = (row: Values, scope: (typeof openingScopes)[number]) =>
  row.purpose === scope.purpose && row.project === scope.project;
/** `cashOpeningBalances` as stored (`mutate` checks it on the save). */
const storedOpenings = (config: Values): Values[] => {
  try {
    const rows: unknown = JSON.parse(config.cashOpeningBalances || "[]");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return [];
};
/** A row per scope, as saved or empty. */
const openingDraft = (config: Values): Values[] =>
  openingScopes.map(
    (scope) =>
      storedOpenings(config).find((row) => sameScope(row, scope)) ?? {
        id: `opening-${scope.purpose}`,
        date: "",
        amount: "",
        purpose: scope.purpose,
        project: scope.project,
        note: "",
      },
  );
/** Whose a fixed cost is: a branch, or ส่วนกลาง (`branch` ""). */
const centralCost = "ส่วนกลาง";
const costOwners = [
  ...branches.map((branch) => ({ value: branch })),
  { value: "", label: centralCost },
];
/** A kind of meat's stage, coloured so raw and cooked rows read apart at a glance. */
const StageBadge = ({ stage }: { stage: "raw" | "cooked" }) =>
  stage === "cooked" ? (
    <Badge tone="meatCooked">เนื้อปรุงสุก (CM)</Badge>
  ) : (
    <Badge tone="meatRaw">เนื้อดิบ (RM)</Badge>
  );
/** The rows of a list as stored, the deleted ones too. */
const allRows = (db: Database, list: OrderedList): Values[] =>
  list === "products"
    ? productDrafts(db).map((p) => ({
        id: p.id,
        name: p.name,
        ...(p.removed && { removed: "1" }),
      }))
    : rowsOf(db, list);
/** A list's rows as `config` stores them, or null when it holds none (the seed's or a
 *  reader's default stands). */
const storedRows = (db: Database, key: ConfigList): Values[] | null => {
  try {
    const rows: unknown = JSON.parse(db.config[key] ?? seed.config[key]);
    if (Array.isArray(rows)) return rows;
  } catch {}
  return null;
};
const idOf = (list: OrderedList, row: Values) =>
  list === "channels" ? row.key : row.id;
const grid =
  "m-0 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] items-start gap-4 p-5 max-md:p-4";
const foot =
  "flex flex-wrap items-center justify-center gap-x-4 px-5 pt-3 pb-4";

function Logo({ source }: { source: string }) {
  const src = useLogoSrc(source);
  return src ? (
    // A blob or data URL, so Next image optimization cannot process it.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="block size-15.5 rounded-md border border-border bg-surface object-contain"
      src={src}
      alt="โลโก้บนเอกสาร"
    />
  ) : null;
}
/** The logo to show: a storage key, or a data URL saved before logos moved to storage. */
const logoOf = (values: Values) =>
  values.logoStorageKey || values.logoData || "";

/** What the web reckons with and what the documents print (spec section 8), Owner only.
 *  One section is open at a time; 「บันทึก」 saves that section as its own `config` note, and
 *  a value `mutate` refuses is said beside the buttons. */
/** Shared catalogue lists, outside every project (/owner/product). */
export const ProductPage = ({ ws }: { ws: Workspace }) => (
  <SettingsPage ws={ws} catalogue />
);

export function SettingsPage({
  ws,
  catalogue = false,
}: {
  ws: Workspace;
  catalogue?: boolean;
}) {
  const { db, account, today } = ws;
  const [editing, setEditing] = useState<Section | null>(null);
  /** The open section's plain values. */
  const [draft, setDraft] = useState<Values>({});
  const [message, setMessage] = useState("");
  const [skusOpen, setSkusOpen] = useState(false);
  const [listOpen, setListOpen] = useState<OrderedList | null>(null);
  const [materialsOpen, setMaterialsOpen] = useState<
    "materials" | "ingredients" | null
  >(null);
  /** The product whose popup is open. */
  const [product, setProduct] = useState<ProductDraft | null>(null);
  /** A new kind of meat waiting on its popup: its stage can never change once saved. */
  const [confirmMeat, setConfirmMeat] = useState(false);
  /** The units a kind of meat's 「หน่วยนับ」 offers. */
  const [units] = useState(() => unitOptions(latestDatabase()));
  /** The row whose 「ลบ」 was pressed: a popup asks once before it is deleted. */
  const [removing, setRemoving] = useState<{
    list: OrderedList;
    id: string;
    name: string;
  } | null>(null);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  /** 「มีผลตั้งแต่」 of a channel's changed GP (T15; "" = today), and the ask before its save. */
  const [gpFrom, setGpFrom] = useState("");
  const [confirmGp, setConfirmGp] = useState(false);
  /** The one row edited in place, of any table on the page, as `list:id`: a list row, a
   *  product's name, price and cost, or a scope of 「ยอดเงินยกมา」. Saved as one `config` note
   *  of its list as it stands now, with only this row changed. */
  const rowEdit = useRowEdit(
    (at, typed) => {
      const latest = latestDatabase();
      const split = at.indexOf(":");
      const list = at.slice(0, split);
      const id = at.slice(split + 1);
      let input: Values;
      if (list === "opening") {
        const scope = openingScopes.find((x) => x.purpose === id)!;
        const row = {
          ...openingDraft(latest.config).find((x) => sameScope(x, scope))!,
          date: typed.date.trim(),
          amount: typed.amount.replace(/,/g, "").trim(),
          note: typed.note.trim(),
        };
        if (!row.date !== !row.amount)
          throw new Error("ยอดเงินยกมา: ใส่ทั้งวันที่และยอดเงิน");
        input = {
          cashOpeningBalances: JSON.stringify([
            // A scope this page has no row for (another project's) stays as it is.
            ...storedOpenings(latest.config).filter(
              (x) => !sameScope(x, scope),
            ),
            // Left empty, the scope sets no balance.
            ...(row.date ? [row] : []),
          ]),
        };
      } else {
        const section = list as ListSection;
        const key = lists[section].id;
        const now = rowsOf(latest, section);
        const row = { ...typed, name: typed.name.trim() };
        const was = now.find((x) => x[key] === id);
        input = {
          [lists[section].key]: JSON.stringify(
            was
              ? now.map((x) => (x[key] === id ? { ...x, ...row } : x))
              : [...now, { [key]: id, ...row }],
          ),
          // T15: a changed GP holds from the day picked.
          ...(section === "channels" &&
            was &&
            Number(was.gp) !== Number(typed.gp) && {
              effectiveFrom: gpFrom || today,
            }),
        };
      }
      return mutate(latest, account, "config", input, "", today);
    },
    (at, typed) => {
      const list = at.slice(0, at.indexOf(":")) as Section | "products";
      setGpFrom("");
      ws.setToast(
        `บันทึกแล้ว: ${list === "products" ? typed.name.trim() : titles[list]}`,
      );
    },
    // A name the list already holds is said as it is typed (`mutate` refuses it too).
    (at, typed) => {
      const split = at.indexOf(":");
      const list = at.slice(0, split) as Section | "products";
      if (list === "opening" || !(list === "products" || list in lists))
        return "";
      const meats = list === "meats";
      const rows = allRows(latestDatabase(), list as OrderedList).map(
        (row) => ({
          id: idOf(list as OrderedList, row),
          name: row.name,
          removed: row.removed,
          ...(meats && { group: meatStage(row) }),
        }),
      );
      return nameTaken(
        rows,
        at.slice(split + 1),
        typed.name ?? "",
        false,
        meats ? meatStage(typed) : "",
      );
    },
  );
  /** A new kind of meat that would save: a popup asks before its stage is fixed for good. */
  const askMeat = (section: ListSection) =>
    section === "meats" &&
    !!rowEdit.draft.name?.trim() &&
    // With no unit the ✓ saves, and `mutate`'s refusal is said on the row.
    !!rowEdit.draft.unit?.trim() &&
    !rowEdit.error &&
    !rowEdit.saving;
  /** The saved channel whose GP the open row changes (T15), or undefined. */
  const gpChange = rowsOf(db, "channels").find(
    (row) =>
      rowEdit.id === `channels:${row.key}` &&
      (rowEdit.draft.gp ?? "").trim() !== "" &&
      Number(rowEdit.draft.gp) !== Number(row.gp),
  );
  /** A changed GP that would save: a popup says from when and what it changes first. */
  const askGp = () => !!gpChange && !rowEdit.error && !rowEdit.saving;
  /** Another row open, a section open or a save in flight: a row's actions wait. */
  const busy = () =>
    editing !== null || saving || rowEdit.saving || rowEdit.id !== null;

  /** Opens a section (the figures, the document header) on the settings as they stand. */
  const start = (section: Section) => {
    setRemoving(null);
    rowEdit.cancel();
    setDraft({ ...latestDatabase().config });
    setEditing(section);
    setError("");
    setMessage("");
  };
  const set = (key: string, value: string) => {
    setError("");
    setDraft((last) => ({ ...last, [key]: value }));
  };
  // The file goes to storage now; the settings keep only its key (and drop a legacy data URL).
  const pickLogo = async (file: File | null) => {
    if (!file) return;
    setError("");
    setMessage(`กำลังอัปโหลดโลโก้ ${file.name}…`);
    try {
      const key = await saveLogo(file);
      setDraft((last) => ({
        ...last,
        logoStorageKey: key,
        logoData: "",
        logoName: file.name,
      }));
      setMessage("เลือกโลโก้แล้ว กดบันทึกเพื่อใช้กับเอกสาร");
    } catch (caught) {
      setMessage("");
      setError(
        caught instanceof Error ? caught.message : "อัปโหลดโลโก้ไม่สำเร็จ",
      );
    }
  };
  const save = async () => {
    const section = editing;
    if (!section) return;
    const latest = latestDatabase();
    const config = latest.config;
    // Only what this section changed is sent, so a setting saved meanwhile elsewhere stands.
    const input: Values = Object.fromEntries(
      (section === "numbers"
        ? numbers.map((f) => f.key)
        : [...header.map((f) => f.key), ...logoKeys]
      )
        .map((key) => {
          const value = (draft[key] ?? "").trim();
          const parts = addressParts(value);
          // An address's parts trimmed, empty ones dropped (`addressValue`).
          return [key, parts ? addressValue(parts) : value];
        })
        .filter(([key, value]) => value !== (config[key] ?? "")),
    );
    if (Object.keys(input).length) {
      const next = await run(() =>
        mutate(latestDatabase(), account, "config", input, "", today),
      );
      if (!next) return;
      ws.setToast(`บันทึกแล้ว: ${titles[section]}`);
    }
    setEditing(null);
  };
  /** Deletes the row `removing` names, as one `config` note of its list: the row stays in it
   *  as `removed`, so what was jotted of it still counts. */
  const remove = async () => {
    if (!removing) return;
    const { list: from, id, name } = removing;
    const next = await run(() => {
      const latest = latestDatabase();
      const input =
        from === "products"
          ? productRemoval(latest, id)
          : {
              [lists[from].key]: JSON.stringify(
                rowsOf(latest, from).map((row) =>
                  row[lists[from].id] === id ? { ...row, removed: "1" } : row,
                ),
              ),
            };
      return mutate(latest, account, "config", input, "", today);
    });
    if (!next) return;
    ws.setToast(`ลบแล้ว: ${name}`);
    setRemoving(null);
  };
  /** The 「ลบ」 of a row outside the open section: a popup asks first (`ConfirmDialog`). */
  const removeButton = (list: OrderedList, row: Values) => (
    <Button
      variant="link"
      className="min-h-11 px-2 text-label text-danger hover:text-danger"
      aria-label={`ลบ ${row.name}`}
      disabled={busy()}
      onClick={() => {
        setError("");
        setRemoving({
          list,
          id: list === "channels" ? row.key : row.id,
          name: row.name,
        });
      }}
    >
      ลบ
    </Button>
  );
  /** The lists showing their deleted rows (「แสดงรายการที่ลบ」). */
  const [showRemoved, setShowRemoved] = useState<
    Partial<Record<OrderedList, boolean>>
  >({});
  const configKey = (list: OrderedList): ConfigList =>
    list === "products" ? "products" : lists[list].key;
  /** Moves row `id` of `list` past the next live row up or down, as one `config` note. */
  const move = (list: OrderedList, id: string, step: -1 | 1) => {
    setError("");
    return run(() => {
      const latest = latestDatabase();
      const all = allRows(latest, list);
      const next = nextLive(
        all,
        all.findIndex((row) => idOf(list, row) === id),
        step,
      );
      if (next < 0) throw new Error("เลื่อนแถวนี้ไม่ได้แล้ว");
      // `moveConfigRow` counts places in the list as stored, which a reader may filter or
      // lead with a default row: go to where the neighbour stands there.
      const key = configKey(list);
      const stored = storedRows(latest, key) ?? all;
      const to = stored.findIndex(
        (row) => idOf(list, row) === idOf(list, all[next]),
      );
      return moveConfigRow(latest, account, key, id, Math.max(to, 0), today);
    });
  };
  const restore = async (list: OrderedList, row: Values) => {
    setError("");
    const next = await run(() =>
      restoreConfigRow(
        latestDatabase(),
        account,
        configKey(list),
        idOf(list, row),
        today,
      ),
    );
    if (next) ws.setToast(`กู้คืนแล้ว: ${row.name}`);
  };
  /** Takes deleted row `row` of `list` out of it for good (`purgeConfigRow`). */
  const purge = async (list: OrderedList, row: Values) => {
    const next = await run(() =>
      purgeConfigRow(
        latestDatabase(),
        account,
        configKey(list),
        idOf(list, row),
        today,
      ),
    );
    if (next) ws.setToast(`ลบถาวรแล้ว: ${row.name}`);
    return next;
  };
  /** The end of a row: 「กู้คืน」 and 「ลบถาวร」 if deleted; else 「แก้ไข」 (in place, `values` the row's
   *  values to edit), move and 「ลบ」, or ✓ / ✕ while it is the row being edited. `all` is
   *  the list as stored, `at` the row's place in it. */
  const rowActions = (
    list: OrderedList,
    all: Values[],
    at: number,
    values: Values,
    onEdit = () => {
      setGpFrom("");
      rowEdit.start(`${list}:${idOf(list, all[at])}`, values);
    },
  ) => {
    const row = all[at];
    const key = `${list}:${idOf(list, row)}`;
    return row.removed ? (
      <span className="inline-flex items-center justify-end">
        <RestoreButton
          name={row.name}
          disabled={busy()}
          onRestore={() => restore(list, row)}
        />
        <PurgeButton
          name={row.name}
          blocked={purgeBlock(db, configKey(list), idOf(list, row))}
          disabled={busy()}
          saving={saving}
          error={error}
          onOpen={() => setError("")}
          onPurge={() => purge(list, row)}
        />
      </span>
    ) : (
      <RowEditActions
        name={row.name}
        editing={rowEdit.editing(key)}
        saving={rowEdit.saving}
        error={rowEdit.error}
        disabled={busy()}
        onEdit={onEdit}
        onSave={askGp() ? () => setConfirmGp(true) : rowEdit.save}
        onCancel={rowEdit.cancel}
      >
        <MoveButtons
          name={row.name}
          up={nextLive(all, at, -1) >= 0}
          down={nextLive(all, at, 1) >= 0}
          disabled={busy()}
          onMove={(step) => move(list, idOf(list, row), step)}
        />
        {removeButton(list, row)}
      </RowEditActions>
    );
  };
  const removedToggle = (list: OrderedList) => (
    <RemovedToggle
      count={allRows(db, list).filter((row) => row.removed).length}
      shown={!!showRemoved[list]}
      onToggle={() =>
        setShowRemoved({ ...showRemoved, [list]: !showRemoved[list] })
      }
    />
  );
  const removedMark = (row: { removed?: unknown }) =>
    row.removed ? <Badge className="ml-2">ลบแล้ว</Badge> : null;
  const card = (section: Section, note: ReactNode, children?: ReactNode) => (
    <DayCard
      key={section}
      aria-label={titles[section]}
      title={titles[section]}
      aside={
        section in lists ? (
          <Button
            size="sm"
            disabled={busy()}
            onClick={() => setListOpen(section as ListSection)}
          >
            เปิดรายการ
          </Button>
        ) : (
          (section === "numbers" || section === "header") && (
            <SectionAction
              section={section}
              editing={editing}
              message={message}
              error={error}
              saving={saving}
              onCancel={() => {
                setError("");
                setEditing(null);
              }}
              onSave={save}
              onStartEdit={(open) => {
                if (!busy()) start(open);
              }}
            />
          )
        )
      }
    >
      <p className="mx-5 mt-3 mb-1 line-clamp-2 min-h-8 text-caption text-text-secondary max-md:mx-4">
        {note}
      </p>
      {section in lists ? (
        preview(rowsOf(db, section as ListSection))
      ) : (
        <div className="max-h-96 scroll-area overflow-y-auto">{children}</div>
      )}
    </DayCard>
  );
  /** Plain settings: read as a list of figures, edited as a form. `first` goes above them
   *  (the logo, at the top of a document). */
  const plain = (section: Section, list: Setting[], first?: ReactNode) =>
    editing === section ? (
      <FormGrid className={grid}>
        {first}
        {list.map((f) =>
          f.address ? (
            <AddressFields
              key={f.key}
              label={f.label}
              value={draft[f.key] ?? ""}
              onChange={(value) => set(f.key, value)}
            />
          ) : (
            <FormField
              key={f.key}
              wide={f.wide}
              className={f.row ? "col-start-1" : undefined}
              label={f.unit ? `${f.label} (${f.unit})` : f.label}
            >
              {f.lines ? (
                <Textarea
                  rows={3}
                  value={draft[f.key] ?? ""}
                  onChange={(event) => set(f.key, event.target.value)}
                />
              ) : (
                // Text, not number: `mutate` words the refusal of a bad figure.
                <Input
                  inputMode={f.unit ? "decimal" : undefined}
                  value={draft[f.key] ?? ""}
                  onChange={(event) => set(f.key, event.target.value)}
                />
              )}
            </FormField>
          ),
        )}
      </FormGrid>
    ) : (
      <dl className={grid}>
        {first}
        {list.map((f) => (
          <div
            key={f.key}
            className={
              f.wide ? "col-span-full" : f.row ? "col-start-1" : undefined
            }
          >
            <dt className="text-label text-text-secondary">{f.label}</dt>
            <dd className="m-0 font-semibold [overflow-wrap:anywhere] whitespace-pre-line">
              {!db.config[f.key] ? (
                "—"
              ) : f.address ? (
                addressText(db.config[f.key])
              ) : f.unit === "บาท" ? (
                <span className="text-accent">
                  {fmt(Number(db.config[f.key]))} {f.unit}
                </span>
              ) : (
                `${db.config[f.key]}${f.unit ? ` ${f.unit}` : ""}`
              )}
            </dd>
          </div>
        ))}
      </dl>
    );
  /** A list: its rows as a table, each edited in place (「แก้ไข」, then ✓ / ✕), moved up or
   *  down, or deleted (「ลบ」). 「เพิ่ม…」 opens a new row at the end, saved by its ✓. A deleted
   *  row (`removed`) shows only under 「แสดงรายการที่ลบ」, with 「กู้คืน」. */
  const list = (section: ListSection) => {
    const { id, name, extras = [], code, add } = lists[section];
    const stored = rowsOf(db, section);
    const prefix = `${section}:`;
    const adding =
      rowEdit.id?.startsWith(prefix) &&
      !stored.some((row) => prefix + row[id] === rowEdit.id)
        ? rowEdit.id.slice(prefix.length)
        : null;
    const cells = (row: Values, open: boolean) => {
      const values = open ? rowEdit.draft : row;
      // A channel's GP by date (T15), once it changed.
      const gps =
        section === "channels" ? channelGpVersions(db.config, row.key) : null;
      return (
        <>
          <Cell>
            <EditCell
              editing={open}
              autoFocus
              label={`${name} ${row.name || "ใหม่"}`}
              value={values.name}
              onChange={(value) => rowEdit.set("name", value)}
            >
              {row.name}
              {removedMark(row)}
            </EditCell>
            {gps?.length ? (
              <Muted as="span" className="block text-caption">
                GP{" "}
                {gps
                  .map((v) => `${v.gp}% ${sinceLabel(v.from, today)}`)
                  .join(" · ")}
              </Muted>
            ) : null}
          </Cell>
          {section === "meats" && (
            <Cell>
              {open && !stored.some((saved) => saved[id] === row[id]) ? (
                <Select
                  aria-label="ประเภทเนื้อใหม่"
                  value={values.stage}
                  options={[
                    { value: "raw", label: "เนื้อดิบ (RM)" },
                    { value: "cooked", label: "เนื้อปรุงสุก (CM)" },
                  ]}
                  onChange={(value) => rowEdit.set("stage", value)}
                />
              ) : (
                <StageBadge stage={meatStage(row)} />
              )}
            </Cell>
          )}
          {section === "meats" && (
            <Cell>
              <EditCell
                editing={open}
                type="combo"
                label={`หน่วยนับ ${row.name || "ใหม่"}`}
                options={units}
                value={values.unit ?? ""}
                onChange={(value) => rowEdit.set("unit", value)}
              />
            </Cell>
          )}
          {section === "fixedCosts" && (
            <Cell>
              <EditCell
                editing={open}
                type="select"
                label={`ของ ${row.name || "ใหม่"}`}
                options={costOwners}
                value={values.branch ?? ""}
                onChange={(value) => rowEdit.set("branch", value)}
              >
                {row.branch || centralCost}
              </EditCell>
            </Cell>
          )}
          {extras.map((extra) => (
            <Cell
              key={extra.key}
              right={extra.figure}
              className={
                extra.figure
                  ? undefined
                  : "[overflow-wrap:anywhere] whitespace-pre-line"
              }
            >
              <EditCell
                editing={open}
                type={
                  extra.options
                    ? "select"
                    : extra.figure
                      ? "number"
                      : extra.lines
                        ? "lines"
                        : "text"
                }
                options={Object.entries(extra.options ?? {}).map(
                  ([value, label]) => ({ value, label }),
                )}
                label={`${extra.label} ${row.name || "ใหม่"}`}
                value={values[extra.key] ?? ""}
                onChange={(value) => rowEdit.set(extra.key, value)}
              >
                {extra.options ? (
                  extra.options[row[extra.key]] || "—"
                ) : extra.money ? (
                  <ReadOnlyValue>
                    {row[extra.key] ? (
                      <span className="text-accent">
                        {fmt(Number(row[extra.key]))}
                      </span>
                    ) : (
                      "—"
                    )}
                  </ReadOnlyValue>
                ) : extra.figure ? (
                  <ReadOnlyValue>{row[extra.key] || "—"}</ReadOnlyValue>
                ) : undefined}
              </EditCell>
            </Cell>
          ))}
        </>
      );
    };
    return (
      <>
        <StockTable
          columns={[
            ...(code ? [code] : []),
            name,
            ...(section === "meats" ? ["ประเภท", "หน่วยนับ"] : []),
            ...(section === "fixedCosts" ? ["ของ"] : []),
            ...extras.map((extra) => extra.label),
            "",
          ]}
          right={extras
            .filter((extra) => extra.figure)
            .map((extra) => extra.label)}
        >
          {stored.map((row, index) => {
            if (row.removed && !showRemoved[section]) return null;
            const key = prefix + row[id];
            return (
              <tr
                key={row[id]}
                {...rowEdit.rowProps(key)}
                // Enter asks first too, as the ✓ does.
                onKeyDownCapture={(event) => {
                  if (
                    askGp() &&
                    event.key === "Enter" &&
                    event.target instanceof HTMLInputElement
                  ) {
                    event.preventDefault();
                    setConfirmGp(true);
                  }
                }}
              >
                {code && (
                  <Cell className="font-mono whitespace-nowrap text-accent">
                    {row.code || <Muted as="span">รอบันทึก</Muted>}
                  </Cell>
                )}
                {cells(row, rowEdit.editing(key))}
                <Cell right className="py-0 whitespace-nowrap">
                  {rowActions(section, stored, index, editable(section, row))}
                </Cell>
              </tr>
            );
          })}
          {adding !== null && (
            <tr
              {...rowEdit.rowProps(prefix + adding)}
              // Enter asks first too, as the ✓ does.
              onKeyDownCapture={(event) => {
                if (
                  askMeat(section) &&
                  event.key === "Enter" &&
                  event.target instanceof HTMLInputElement
                ) {
                  event.preventDefault();
                  setConfirmMeat(true);
                }
              }}
            >
              {code && (
                <Cell>
                  <Muted as="span">รอบันทึก</Muted>
                </Cell>
              )}
              {cells({ [id]: adding, ...editable(section, {}) }, true)}
              <Cell right className="py-0 whitespace-nowrap">
                <RowEditActions
                  name={rowEdit.draft.name || `${name}ใหม่`}
                  editing
                  saving={rowEdit.saving}
                  error={rowEdit.error}
                  onSave={
                    askMeat(section) ? () => setConfirmMeat(true) : rowEdit.save
                  }
                  onCancel={rowEdit.cancel}
                />
              </Cell>
            </tr>
          )}
        </StockTable>
        {section === "channels" && gpChange && (
          <div className="px-5 pt-3 max-md:px-4">
            <EffectiveFrom
              today={today}
              value={gpFrom || today}
              onChange={setGpFrom}
              hint={`GP ${gpChange.name} ${gpChange.gp}% → ${rowEdit.draft.gp.trim()}% ก่อนวันนั้นคิด GP เดิม`}
              warning="รายการขายตั้งแต่วันนั้นจะคิด GP ใหม่"
            />
          </div>
        )}
        <div className={foot}>
          {removedToggle(section)}
          <Button
            size="sm"
            disabled={busy()}
            onClick={() =>
              rowEdit.start(prefix + newRowId(section), editable(section, {}))
            }
          >
            {add}
          </Button>
        </div>
      </>
    );
  };
  /** 「ยอดเงินยกมา」: a row per scope, its date, amount and note, each edited in place. */
  const opening = () => (
    <StockTable
      columns={["ยอดของ", "วันที่", "ยอดเงิน (บาท)", "หมายเหตุ", ""]}
      right={["ยอดเงิน (บาท)"]}
    >
      {openingDraft(db.config).map((row, at) => {
        const { label, purpose } = openingScopes[at];
        const key = `opening:${purpose}`;
        const open = rowEdit.editing(key);
        const values = open ? rowEdit.draft : row;
        return (
          <tr key={label} {...rowEdit.rowProps(key)}>
            <Cell className="font-semibold">{label}</Cell>
            <Cell className="whitespace-nowrap">
              <EditCell
                editing={open}
                type="date"
                autoFocus
                label={`วันที่ ${label}`}
                max={today}
                clearable
                value={values.date}
                onChange={(value) => rowEdit.set("date", value)}
              />
            </Cell>
            <Cell right>
              <EditCell
                editing={open}
                type="number"
                label={`ยอดเงิน ${label}`}
                value={values.amount}
                onChange={(value) => rowEdit.set("amount", value)}
              >
                <ReadOnlyValue>
                  {row.amount ? (
                    <span
                      className={
                        isNegative(Number(row.amount))
                          ? "text-danger"
                          : "text-accent"
                      }
                    >
                      {fmt(Number(row.amount))}
                    </span>
                  ) : (
                    "—"
                  )}
                </ReadOnlyValue>
              </EditCell>
            </Cell>
            <Cell className="[overflow-wrap:anywhere]">
              <EditCell
                editing={open}
                label={`หมายเหตุ ${label}`}
                value={values.note ?? ""}
                onChange={(value) => rowEdit.set("note", value)}
              />
            </Cell>
            <Cell right className="py-0 whitespace-nowrap">
              <RowEditActions
                name={`ยอดเงินยกมา ${label}`}
                editing={open}
                saving={rowEdit.saving}
                error={rowEdit.error}
                disabled={busy()}
                onEdit={() =>
                  rowEdit.start(key, {
                    date: row.date,
                    amount: row.amount,
                    note: row.note ?? "",
                  })
                }
                onSave={rowEdit.save}
                onCancel={rowEdit.cancel}
              />
            </Cell>
          </tr>
        );
      })}
    </StockTable>
  );
  const preview = (rows: { name?: string; removed?: unknown }[]) => {
    const shown = rows.filter((row) => !row.removed);
    return (
      <div className="flex min-h-40 flex-col px-5 py-3 max-md:px-4">
        <ul className="m-0 flex-1 list-none space-y-2 p-0">
          {shown.slice(0, 3).map((row, at) => (
            <li
              key={at}
              className="line-clamp-2 text-body-sm wrap-anywhere"
              title={row.name}
            >
              {row.name}
            </li>
          ))}
          {!shown.length && (
            <li className="text-body-sm text-text-secondary">ยังไม่มีรายการ</li>
          )}
        </ul>
        <p className="m-0 pt-3 text-caption text-text-secondary">
          ทั้งหมด {shown.length} รายการ
          {shown.length > 3 && (
            <> · อีก {shown.length - 3} รายการในรายการทั้งหมด</>
          )}
        </p>
      </div>
    );
  };
  const closeList = () => {
    if (saving || rowEdit.saving) return;
    rowEdit.cancel();
    setError("");
    setListOpen(null);
  };
  const stockItems = productItems(db);
  const productRows = allRows(db, "products");
  const assets = skuCatalogue(db).filter(
    (item) => !item.ingredient && !item.material && !item.removed,
  );
  const logo = logoOf(editing === "header" ? draft : db.config);

  return (
    // A wide screen: two columns of sections, so the forms and tables keep their width.
    <div className="flex flex-col gap-4 xl:grid xl:grid-cols-2 xl:items-start">
      {/* A move or a restore refused: no section is open to say it. */}
      {error && editing === null && !removing && !listOpen && (
        <p role="alert" className="m-0 text-body-sm text-danger xl:col-span-2">
          {error}
        </p>
      )}
      {catalogue ? (
        <>
          <div className="flex min-w-0 flex-col gap-4">
            {card("categories", listNotes.categories)}
            <DayCard
              aria-label={assetsTitle}
              title={assetsTitle}
              aside={
                <Button size="sm" onClick={() => setSkusOpen(true)}>
                  เปิดรายการ
                </Button>
              }
            >
              <p className="mx-5 mt-3 mb-1 line-clamp-2 min-h-8 text-caption text-text-secondary max-md:mx-4">
                รายการที่ประเภท สินทรัพย์ ในฟอร์มบันทึกรายจ่ายเลือกได้
                แต่ละรายการมีรหัสของตัวเอง หน้าคลังสินค้าใช้รหัส
                นี้ย้ายสินทรัพย์ไปสาขา
              </p>
              {preview(assets)}
            </DayCard>
            {card("meats", listNotes.meats)}
            <DayCard
              aria-label={productsTitle}
              title={productsTitle}
              aside={
                <Button
                  size="sm"
                  disabled={busy()}
                  onClick={() => setListOpen("products")}
                >
                  เปิดรายการ
                </Button>
              }
            >
              <p className="mx-5 mt-3 mb-1 line-clamp-2 min-h-8 text-caption text-text-secondary max-md:mx-4">
                {listNotes.products}
              </p>
              {preview(productRows)}
            </DayCard>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {card("suppliers", listNotes.suppliers)}
            <DayCard
              aria-label={ingredientsTitle}
              title={ingredientsTitle}
              aside={
                <Button
                  size="sm"
                  disabled={busy()}
                  onClick={() => setMaterialsOpen("ingredients")}
                >
                  เปิดรายการ
                </Button>
              }
            >
              <p className="mx-5 mt-3 mb-1 line-clamp-2 min-h-8 text-caption text-text-secondary max-md:mx-4">
                รายการวัตถุดิบในใบสต๊อกหน้าสต๊อกของสาขา ต่อจากเนื้อ
                เพิ่มวัตถุดิบใหม่ได้ที่หน้า Maintenance การ์ด「รายการวัตถุดิบ」
                หน้าบัญชีเลือกจากรายการที่มีอยู่ รหัส (ING)
                ออกให้อัตโนมัติตอนบันทึก และไม่เปลี่ยนเมื่อแก้ชื่อ
              </p>
              {preview(ingredientList(db.config))}
            </DayCard>
            <DayCard
              aria-label={materialsTitle}
              title={materialsTitle}
              aside={
                <Button
                  size="sm"
                  disabled={busy()}
                  onClick={() => setMaterialsOpen("materials")}
                >
                  เปิดรายการ
                </Button>
              }
            >
              <p className="mx-5 mt-3 mb-1 line-clamp-2 min-h-8 text-caption text-text-secondary max-md:mx-4">
                รายการวัสดุบรรจุภัณฑ์ที่หน้าคลังสินค้านับ
                รายการใหม่เพิ่มได้จากหน้าคลังสินค้า &quot;หน่วยนับ&quot;
                คือหน่วยของตัวเลขในใบสต๊อก เว้นว่างจะเป็น &quot;ชิ้น&quot; รหัส
                ออกให้อัตโนมัติตอนบันทึก และไม่เปลี่ยนเมื่อแก้ชื่อ
              </p>
              {preview(materialList(db))}
            </DayCard>
          </div>
        </>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-4">
            <SettingsPoints ws={ws} />
            {card(
              "numbers",
              "ตัวเลขในหน้าอื่นจะเปลี่ยนตามค่าที่แก้ในนี้",
              plain("numbers", numbers),
            )}
            {card("channels", listNotes.channels)}
            {card("fixedCosts", listNotes.fixedCosts)}
            {/* UX-21 (2026-12-12): the Owner keeps these here too, Maintenance being dev only. */}
            {card("categories", listNotes.categories)}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {card(
              "opening",
              `เงินที่มีอยู่ก่อนเริ่มจดในเว็บ ไม่นับเป็นรายรับ นับเข้า "ยอดยกมา" ตั้งแต่เดือนของวันที่ที่ใส่ ยอดของบริษัทอยู่ในหน้าบัญชี ยอดของ ${shopProject} อยู่ทั้งในหน้าบัญชีและหน้าการเงินของโปรเจกต์ เว้นว่างทั้งแถวเพื่อไม่ตั้งยอด`,
              opening(),
            )}
            {card(
              "header",
              "หัวเอกสารของ PO เนื้อ, PO รมควัน, Packing List และใบขนส่ง",
              plain(
                "header",
                header,
                editing === "header" ? (
                  <FileUploadField
                    wide
                    label="โลโก้บนเอกสาร"
                    accept={logoAccept}
                    maxBytes={1024 * 1024}
                    oversizeMessage="ไฟล์โลโก้ใหญ่เกิน 1 MB"
                    onError={setError}
                    onFile={pickLogo}
                    preview={logo && <Logo source={logo} />}
                    hint={draft.logoName || "PNG, JPG หรือ WebP ไม่เกิน 1 MB"}
                  />
                ) : (
                  <div className="col-span-full">
                    <dt className="text-label text-text-secondary">
                      โลโก้บนเอกสาร
                    </dt>
                    <dd className="m-0 mt-1 font-semibold">
                      {logo ? <Logo source={logo} /> : "ยังไม่มีโลโก้"}
                    </dd>
                  </div>
                ),
              ),
            )}
            {card("suppliers", listNotes.suppliers)}
          </div>
        </>
      )}
      {listOpen && (
        <Dialog
          title={listOpen === "products" ? productsTitle : titles[listOpen]}
          subtitle="ดู เพิ่ม แก้ไข และจัดลำดับรายการ"
          size="lg"
          onClose={closeList}
        >
          <div className="min-h-0 scroll-area overflow-y-auto">
            <p className="m-0 px-5 pt-3 pb-4 text-body-sm text-text-secondary">
              {listNotes[listOpen]}
            </p>
            {error && !removing && (
              <p
                role="alert"
                className="m-0 px-5 pt-3 text-body-sm text-danger"
              >
                {error}
              </p>
            )}
            {listOpen === "products" ? (
              <>
                <div className="flex justify-end px-5 py-3">
                  <Button
                    size="sm"
                    disabled={busy()}
                    onClick={() => setProduct(newProduct())}
                  >
                    เพิ่มสินค้า
                  </Button>
                </div>
                <StockTable
                  paginate={false}
                  columns={["สินค้า", "ราคา", "ต้นทุนอื่น", ""]}
                  right={["ราคา", "ต้นทุนอื่น"]}
                >
                  {productDrafts(db).map((row, at) => {
                    if (row.removed && !showRemoved.products) return null;
                    return (
                      <tr key={row.id}>
                        <Cell>
                          <span className="line-clamp-2 max-w-80 font-semibold wrap-anywhere">
                            {row.name}
                          </span>
                          <Muted as="span" className="ml-2 text-caption">
                            {row.code || "—"}
                          </Muted>
                          {row.off && <Badge className="ml-2">หยุดขาย</Badge>}
                          {removedMark(row)}
                          <Muted
                            as="span"
                            className="line-clamp-2 max-w-80 text-caption wrap-anywhere"
                          >
                            {row.items
                              .map((item) => {
                                const known = stockItems.find(
                                  (x) => x.id === item.id,
                                );
                                return `${known?.name ?? item.id} ${item.qty} ${known?.unit ?? ""}`.trim();
                              })
                              .join(" · ") || "ยังไม่ตั้งส่วนประกอบ"}
                          </Muted>
                        </Cell>
                        <Cell right>
                          {row.price ? (
                            <span className="text-accent">
                              {fmt(Number(row.price))} บาท/{row.unit}
                            </span>
                          ) : (
                            "—"
                          )}
                          {/* Only the channels priced apart from the base price. */}
                          {live(salesChannels(db.config))
                            .filter(
                              ({ key }) =>
                                row.prices[key] &&
                                (!row.price ||
                                  Number(row.prices[key]) !==
                                    Number(row.price)),
                            )
                            .map((channel) => (
                              <Muted
                                key={channel.key}
                                as="span"
                                className="block text-caption"
                              >
                                {channel.name}{" "}
                                <span className="text-accent">
                                  {fmt(Number(row.prices[channel.key]))} บาท
                                </span>
                              </Muted>
                            ))}
                        </Cell>
                        <Cell right>
                          {row.cost ? (
                            <span className="text-accent">
                              {fmt(Number(row.cost))} บาท/{row.unit}
                            </span>
                          ) : (
                            "—"
                          )}
                        </Cell>
                        <Cell right className="py-0 whitespace-nowrap">
                          {/* The whole product is edited in its popup. */}
                          {rowActions("products", productRows, at, {}, () =>
                            setProduct(row),
                          )}
                        </Cell>
                      </tr>
                    );
                  })}
                </StockTable>
                <div className={foot}>{removedToggle("products")}</div>
              </>
            ) : (
              list(listOpen)
            )}
          </div>
        </Dialog>
      )}
      {removing && (
        <ConfirmDialog
          title={
            removing.list === "products"
              ? "ลบสินค้า"
              : `ลบ${titles[removing.list]}`
          }
          saving={saving}
          error={error}
          onConfirm={remove}
          onClose={() => {
            setError("");
            setRemoving(null);
          }}
        >
          ลบ「{removing.name}」? จะหายจากรายการและฟอร์มใหม่
          ส่วนยอดที่เคยจดยังนับตามเดิม
        </ConfirmDialog>
      )}
      {confirmMeat && (
        <ConfirmDialog
          title="เพิ่มชนิดเนื้อ"

          onConfirm={() => {
            setConfirmMeat(false);
            rowEdit.save();
          }}
          onClose={() => setConfirmMeat(false)}
        >
          เพิ่ม「{rowEdit.draft.name?.trim()}」เป็น{" "}
          <StageBadge stage={meatStage(rowEdit.draft)} />?
          บันทึกแล้วเปลี่ยนประเภทและรหัสไม่ได้
        </ConfirmDialog>
      )}
      {confirmGp && gpChange && (
        <ConfirmDialog
          title="เปลี่ยน GP"
          onConfirm={() => {
            setConfirmGp(false);
            rowEdit.save();
          }}
          onClose={() => setConfirmGp(false)}
        >
          GP {gpChange.name} {gpChange.gp}% → {rowEdit.draft.gp.trim()}%
          มีผลตั้งแต่ {dateLabel(gpFrom || today)} ·
          รายการขายตั้งแต่วันนั้นคิดยอดหลัง GP และเงินค้างรับใหม่ ในหน้า ภาพรวม
          การเงิน และบัญชี · หน้าเมนูและสูตรแสดง GP ที่มีผลในวันที่เปิดดู
        </ConfirmDialog>
      )}
      {skusOpen && <SkuDialog ws={ws} onClose={() => setSkusOpen(false)} />}
      {materialsOpen && (
        <MaterialsDialog
          ws={ws}
          list={materialsOpen}
          onClose={() => setMaterialsOpen(null)}
        />
      )}
      {product && (
        <ProductDialog
          ws={ws}
          product={product}
          onClose={() => setProduct(null)}
        />
      )}
    </div>
  );
}
