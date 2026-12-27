"use client";

import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowUpDown,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Muted } from "@/components/atoms/Text";
import { Textarea } from "@/components/atoms/Textarea";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EditCell } from "@/components/molecules/EditCell";
import { FileUploadField } from "@/components/molecules/FileUploadField";
import {
  MoveButtons,
  PurgeButton,
  RemovedToggle,
  RestoreButton,
  nextLive,
} from "@/components/molecules/RowOrder";
import { SectionAction } from "@/components/molecules/SectionAction";
import {
  TablePagination,
  usePagination,
} from "@/components/molecules/TablePagination";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { addressText } from "@/lib/address";
import { logoAccept, saveLogo, useLogoSrc } from "@/lib/attachment-store";
import { unitOptions } from "@/lib/forms";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import {
  live,
  meatStage,
  meatTypes,
  moveConfigRow,
  mutate,
  nameTaken,
  productMoney,
  productMoneyRows,
  payCategories,
  projectName,
  projects,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  salesChannels,
  seed,
  shopProject,
  type ConfigList,
  type Database,
  type Values,
} from "@/lib/store";
import { Money } from "@/lib/units";
import { cn } from "@/lib/utils";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { stockLists } from "./AddItemDialog";
import {
  ProductEditor,
  newProduct,
  productDrafts,
  productItems,
  productsInput,
  productsTitle,
  type ProductDraft,
} from "./ProductEditor";

type ListId =
  | "rawMeats"
  | "cookedMeats"
  | "ingredients"
  | "finished"
  | "materials"
  | "channels"
  | "categories";
type PlainId = "project" | "numbers" | "header";
export type SettingsSection = ListId | PlainId | "products" | "removed";

const text = (rows: object[]) => rows as Values[];
/** What a row of the three lists of `stockLists` is kept and read by. */
const stockRow = {
  id: "id",
  code: (row: Values) => row.sku,
  unit: true,
} as const;
/** The kinds of meat of one stage: a new row gets the stage of its table. */
const meatList = (stage: "raw" | "cooked", what: string) => ({
  key: "meatTypes" as const,
  id: "id" as const,
  what,
  all: (db: Database) => text(meatTypes(db.config)),
  own: (row: Values) => meatStage(row) === stage,
  // A kind of meat's id (isMeatItem).
  newId: () => "meat-" + newId(),
  code: (row: Values) => row.code,
  stage,
});
/** Each list as one table: `all` is what its config key holds, `own` this list's rows. */
const lists: Record<
  ListId,
  {
    key: ConfigList;
    id: "id" | "key";
    what: string;
    all: (db: Database) => Values[];
    own?: (row: Values) => boolean;
    newId: () => string;
    code?: (row: Values) => string | undefined;
    unit?: true;
    /** Sold by itself: a price the Owner alone sees (`productMoney`). */
    price?: true;
    gp?: true;
    stage?: "raw" | "cooked";
  }
> = {
  rawMeats: meatList("raw", "เนื้อดิบ"),
  cookedMeats: meatList("cooked", "เนื้อปรุงสุก"),
  ingredients: { ...stockLists.ingredients, ...stockRow },
  finished: { ...stockLists.finished, ...stockRow, price: true },
  materials: { ...stockLists.materials, ...stockRow },
  channels: {
    key: "salesChannels",
    id: "key",
    what: "ช่องทาง",
    all: (db) =>
      salesChannels(db.config).map((c) => ({
        ...c,
        gp: String(c.gp),
      })) as Values[],
    // An added channel keeps its money under this prefix (checkConfig).
    newId: () => "sales." + Date.now().toString(36),
    gp: true,
  },
  categories: {
    key: "payCategories",
    id: "id",
    what: "หมวด",
    all: (db) => text(payCategories(db.config)),
    newId: () => "c" + Date.now().toString(36),
  },
};
/** A list's rows as `config` stores them, or null when it holds none (the seed's or a
 *  reader's default stands). */
const storedRows = (db: Database, key: ConfigList): Values[] | null => {
  try {
    const rows: unknown = JSON.parse(db.config[key] ?? seed.config[key]);
    if (Array.isArray(rows)) return rows;
  } catch {}
  return null;
};
const rowsOf = (db: Database, list: ListId) =>
  lists[list].all(db).filter(lists[list].own ?? (() => true));

const titles: Record<SettingsSection, string> = {
  project: "ข้อมูลโปรเจกต์",
  numbers: "ตัวเลขสำหรับคำนวณ",
  products: productsTitle,
  rawMeats: "รายการเนื้อดิบ",
  cookedMeats: "รายการเนื้อปรุงสุก",
  ingredients: "รายการวัตถุดิบ",
  finished: "รายการสินค้าสำเร็จรูป",
  materials: "รายการวัสดุบรรจุภัณฑ์",
  channels: "ช่องทางขาย",
  categories: "หมวดจ่ายเงิน",
  header: "ข้อมูลเอกสาร",
  removed: "โปรเจกต์ที่ลบแล้ว",
};
const notes: Record<SettingsSection, string> = {
  project: "ชื่อใหม่ขึ้นในเมนูและบันทึกเดิมทั้งหมด",
  numbers: "ตัวเลขในหน้าอื่นคิดใหม่ตามค่าที่แก้ในนี้",
  products:
    "แต่ละสินค้าเป็นช่องจำนวนในฟอร์มยอดขายและกล่องแจก ส่วนประกอบใช้คิดต้นทุน ไม่ตัดสต๊อก",
  rawMeats: "เลือกใน PO เนื้อและ PO รมควัน บันทึกแล้วเปลี่ยนรหัสไม่ได้",
  cookedMeats:
    "ได้จากการรมควัน อยู่ในใบสต๊อกหน้า Stock ของสาขา บันทึกแล้วเปลี่ยนรหัสไม่ได้",
  ingredients: "อยู่ในใบสต๊อกหน้า Stock ของสาขา",
  finished:
    "สินค้าพร้อมขาย เช่น น้ำพริก เป็นช่องจำนวนในฟอร์มยอดขายและกล่องแจก และอยู่ในใบสต๊อกหน้า Stock ของสาขา",
  materials: "อยู่ในใบสต๊อกหน้า Inventory ของสาขา หน่วยนับเว้นว่างเป็น「ชิ้น」",
  channels: "แต่ละช่องทางเป็นช่องยอดเงินในฟอร์มยอดขาย",
  categories: "หมวดของฟอร์มจ่ายเงิน",
  header: "หัวของใบ PO เนื้อ, PO รมควัน, Packing List และใบขนส่ง",
  removed: "ลบถาวรได้เมื่อไม่มีบันทึกใดใช้โปรเจกต์นั้น",
};
type Group = {
  title: string;
  sections: SettingsSection[];
  /** One section at a time in one frame, picked by tab. */
  tabs?: true;
};
const isList = (section: SettingsSection): section is ListId =>
  section in lists;
/** The sections of one Settings page. `project`: "" is the company's. */
const groupsOf = (ws: Workspace, project: string): Group[] => {
  if (project && project !== shopProject)
    return [{ title: "ทั่วไป", sections: ["project"] }];
  if (project)
    return [
      { title: "ทั่วไป", sections: ["project", "numbers"] },
      { title: "ขาย", sections: ["products"] },
    ];
  // A Manager adds what the shop buys, and is sent nothing else.
  const goods: SettingsSection[] = ["ingredients", "finished", "materials"];
  if (ws.account.role === "manager")
    return [{ title: "สต๊อก", sections: goods, tabs: true }];
  return [
    { title: "การเงิน", sections: ["channels", "categories"] },
    {
      title: "สต๊อก",
      sections: ["rawMeats", "cookedMeats", ...goods],
      tabs: true,
    },
    {
      title: "บริษัท",
      sections: [
        "header",
        ...(projects(ws.db.config).some((p) => p.removed)
          ? (["removed"] as const)
          : []),
      ],
    },
  ];
};
type SectionProps = {
  ws: Workspace;
  /** Whether something typed is not saved yet. */
  onDirty: (dirty: boolean) => void;
};

/** The head of a section: its name, what it feeds, its actions. */
function Head({
  section,
  editing,
  children,
}: {
  section: SettingsSection;
  /** Its table is open: 「บันทึก」 stays in view however long it is. */
  editing?: boolean;
  children?: ReactNode;
}) {
  return (
    <header
      className={cn(
        "flex flex-wrap items-start justify-between gap-x-6 gap-y-4 px-6 pt-5 pb-5 max-md:px-3",
        editing && "sticky top-(--app-bar) z-10 bg-surface",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-48 items-start gap-1">
        <div className="min-w-0">
          <h2 className="m-0 text-h2">{titles[section]}</h2>
          <Muted className="m-0 mt-1 max-w-2xl text-body-sm text-pretty">
            {notes[section]}
          </Muted>
        </div>
      </div>
      {children && (
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {children}
        </div>
      )}
    </header>
  );
}

/** The page the row at `index` is on. */
const pageOf = (index: number, pageSize: number) =>
  Math.floor(index / pageSize) + 1;

/** A list this long gets a search box; a shorter one is read at a glance. */
const searchFrom = 9;
const Search = ({
  label,
  coded,
  value,
  onChange,
}: {
  label: string;
  coded: boolean;
  value: string;
  onChange: (value: string) => void;
}) => (
  <div className="px-6 pb-5 max-md:px-3">
    <Input
      type="search"
      variant="filter"
      className="w-full md:max-w-80"
      aria-label={label}
      placeholder={coded ? "ค้นหารหัสหรือชื่อ" : "ค้นหาชื่อ"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  </div>
);

/** A row's code under its name, on a phone (its column is hidden there). */
const PhoneCode = ({ children }: { children: ReactNode }) => (
  <span className="block font-mono text-caption font-normal whitespace-normal text-text-secondary md:hidden">
    {children}
  </span>
);
const codeCell =
  "w-28 font-mono whitespace-nowrap text-text-secondary max-md:hidden";

/** The outer cells line up with the section's head. */
const tableFrame =
  "border-y border-border md:[&_tr>*:first-child]:pl-6 md:[&_tr>*:last-child]:pr-6";

/** In place of the table, whose columns need a row to keep their widths. */
const NoRows = ({ children }: { children: ReactNode }) => (
  <p className="m-0 border-t border-border px-6 py-14 text-center text-text-secondary">
    {children}
  </p>
);

/** What every list does to a row beside editing it: move, bring back, delete for good. */
function useListRows(ws: Workspace, key: ConfigList, id: "id" | "key") {
  const { db, account, today: day } = ws;
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  return {
    error,
    saving,
    run,
    setError,
    /** Past the next live row of `own` (the rows on screen), in the list as stored. */
    move: (
      read: (db: Database) => { own: Values[]; all: Values[] },
      at: string,
      step: -1 | 1,
    ) => {
      setError("");
      return run(() => {
        const latest = latestDatabase();
        const { own, all } = read(latest);
        const next = nextLive(
          own,
          own.findIndex((row) => row[id] === at),
          step,
        );
        if (next < 0) throw new Error("เลื่อนแถวนี้ไม่ได้แล้ว");
        // `moveConfigRow` counts places in the list as stored, which a reader may filter or
        // lead with a default row: go to where the neighbour stands there.
        const to = (storedRows(latest, key) ?? all).findIndex(
          (row) => row[id] === own[next][id],
        );
        return moveConfigRow(latest, account, key, at, Math.max(to, 0), day);
      });
    },
    removedActions: (row: { name: string }, at: string) => (
      <span className="inline-flex items-center justify-end gap-1">
        <RestoreButton
          name={row.name}
          disabled={saving}
          onRestore={async () => {
            setError("");
            const next = await run(() =>
              restoreConfigRow(latestDatabase(), account, key, at, day),
            );
            if (next) ws.setToast(`กู้คืนแล้ว: ${row.name}`);
          }}
        />
        <PurgeButton
          name={row.name}
          blocked={purgeBlock(db, key, at)}
          disabled={saving}
          saving={saving}
          error={error}
          onOpen={() => setError("")}
          onPurge={async () => {
            const next = await run(() =>
              purgeConfigRow(latestDatabase(), account, key, at, day),
            );
            if (next) ws.setToast(`ลบถาวรแล้ว: ${row.name}`);
            return next;
          }}
        />
      </span>
    ),
  };
}

const Refusal = ({ children }: { children: string }) =>
  children ? (
    <p
      role="alert"
      className="m-0 px-6 pb-4 text-body-sm text-danger max-md:px-3"
    >
      {children}
    </p>
  ) : null;

/** The order is the list's, not a row's: 「จัดลำดับ」 turns every pencil into arrows. */
const OrderButton = ({
  ordering,
  onToggle,
}: {
  ordering: boolean;
  onToggle: () => void;
}) =>
  ordering ? (
    <Button size="sm" tone="success" variant="primary" onClick={onToggle}>
      เสร็จแล้ว
    </Button>
  ) : (
    <Button
      size="sm"
      variant="table-secondary"
      className="min-w-0"
      icon={<ArrowUpDown />}
      onClick={onToggle}
    >
      จัดลำดับ
    </Button>
  );

/** A table being edited as a whole, or taking one new row: 「แก้ไข」 opens every row at once,
 *  「เพิ่ม」 only the new one. What is typed or marked to go is held here, by row id, until the
 *  one 「บันทึก」. It survives a change of page or a search. */
function useTableEdit(id: "id" | "key", onDirty: (dirty: boolean) => void) {
  type Held = {
    typed: Record<string, Values>;
    added: Values[];
    gone: string[];
  };
  const [held, setHeld] = useState<Held | null>(null);
  /** 「บันทึก」 was pressed over a row that cannot be saved: say so by the buttons too. */
  const [refused, setRefused] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const { typed = {}, added = [], gone = [] } = held ?? {};
  const filled = (row: Values) =>
    Object.entries(row).some(
      ([field, value]) => ![id, "stage"].includes(field) && value.trim(),
    );
  const dirty =
    gone.length > 0 || Object.keys(typed).length > 0 || added.some(filled);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const change = (next: (now: Held) => Held) => {
    setError("");
    setRefused(false);
    setHeld((now) => next(now ?? { typed: {}, added: [], gone: [] }));
  };
  return {
    on: held !== null,
    dirty,
    typed,
    /** The new row, once it has something in it. */
    added: added.filter(filled),
    drawn: added,
    gone,
    error: refused ? "แก้แถวที่มีข้อความสีแดงก่อน จึงบันทึกได้" : error,
    setError,
    refuse: () => setRefused(true),
    run,
    saving,
    open: () => change((now) => now),
    add: (row: Values) => change(() => ({ typed: {}, added: [row], gone: [] })),
    /** `was`: the field as stored; typed back to it, it is no change. */
    set: (at: string, field: string, value: string, was = "") =>
      change((now) => {
        if (now.added.some((row) => row[id] === at))
          return {
            ...now,
            added: now.added.map((row) =>
              row[id] === at ? { ...row, [field]: value } : row,
            ),
          };
        const { [at]: row = {}, ...rest } = now.typed;
        const next = { ...row, [field]: value };
        if (value === was) delete next[field];
        return {
          ...now,
          typed: Object.keys(next).length ? { ...rest, [at]: next } : rest,
        };
      }),
    /** A row marked to go, or kept after all. */
    toss: (at: string) =>
      change((now) => ({
        ...now,
        gone: now.gone.includes(at)
          ? now.gone.filter((x) => x !== at)
          : [...now.gone, at],
      })),
    close: () => {
      setError("");
      setRefused(false);
      setHeld(null);
    },
  };
}
type TableEdit = ReturnType<typeof useTableEdit>;

/** What a field typed as an amount is refused for, or "". Empty is not set. */
const amountError = (label: string, value = "", fine = false) => {
  if (!value.trim()) return "";
  if (fine) return Number(value) >= 0 ? "" : `${label}: ใส่เป็นตัวเลข 0 ขึ้นไป`;
  const read = Money.parse(value, { label });
  return typeof read === "string" ? read : "";
};

/** The head's buttons of a table: reading, its order, 「แก้ไข」 and 「เพิ่ม」; editing, only
 *  「ยกเลิก」 and 「บันทึก」. */
function TableActions({
  edit,
  what,
  count,
  ordering,
  addOnly,
  onOrder,
  onAdd,
  onSave,
}: {
  edit: TableEdit;
  what: string;
  count: number;
  ordering: boolean;
  addOnly?: boolean;
  onOrder: () => void;
  onAdd: () => void;
  onSave: () => void;
}) {
  if (edit.on)
    return (
      <>
        <Button
          tone="danger"
          size="sm"
          disabled={edit.saving}
          onClick={edit.close}
        >
          ยกเลิก
        </Button>
        <Button
          tone="success"
          variant="primary"
          size="sm"
          disabled={edit.saving}
          icon={edit.saving ? <Spinner /> : undefined}
          onClick={onSave}
        >
          {edit.saving ? "กำลังบันทึก…" : "บันทึก"}
        </Button>
      </>
    );
  return (
    <>
      {!addOnly && count > 1 && (
        <OrderButton ordering={ordering} onToggle={onOrder} />
      )}
      {!ordering && (
        <>
          {!addOnly && count > 0 && (
            <Button size="sm" icon={<Pencil />} onClick={edit.open}>
              แก้ไข
            </Button>
          )}
          <Button variant="primary" size="sm" icon={<Plus />} onClick={onAdd}>
            เพิ่ม{what}
          </Button>
        </>
      )}
    </>
  );
}

/** The last cell of a row being edited: marks it to go, or keeps it after all. */
const TossButton = ({
  name,
  gone,
  disabled,
  onToss,
}: {
  name: string;
  gone: boolean;
  disabled: boolean;
  onToss: () => void;
}) => (
  <IconButton
    label={gone ? `เลิกลบ ${name}` : `ลบ ${name}`}
    tone={gone ? "accent" : "danger"}
    size="sm"
    icon={
      gone ? <Undo2 size={18} aria-hidden /> : <Trash2 size={18} aria-hidden />
    }
    disabled={disabled}
    onClick={onToss}
  />
);
const goneRow = "bg-danger-subtle";
/** A row being edited hangs from its top line: a message under a field only makes it longer,
 *  and moves nothing in it. */
const openRow = "[&>td]:align-top";
const GoneBadge = () => (
  <Badge tone="danger" className="ml-2">
    ลบเมื่อบันทึก
  </Badge>
);

/** A field with no column of its own on a phone: under the row's name there. */
const PhoneField = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <span
    data-panel=""
    className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption font-normal whitespace-nowrap text-text-secondary md:hidden [&>span]:min-w-0 [&>span]:flex-[1_1_7rem]"
  >
    {label}
    {children}
  </span>
);
const RowError = ({ children }: { children: string }) =>
  children ? (
    <span
      role="alert"
      className="mt-2.5 block text-caption font-medium text-danger"
    >
      {children}
    </span>
  ) : null;

/** The keys of a table being edited: Enter in a field saves, Escape leaves when nothing was
 *  typed. A list or a calendar open in a cell handles its own keys first. */
const tableKeys =
  (edit: TableEdit, save: () => void) => (event: KeyboardEvent) => {
    if (!edit.on || event.defaultPrevented || event.nativeEvent.isComposing)
      return;
    if (event.key === "Escape" && !edit.dirty) edit.close();
    else if (
      event.key === "Enter" &&
      event.target instanceof HTMLInputElement
    ) {
      event.preventDefault();
      save();
    }
  };

/** A list in the page itself. It reads as a plain table; 「แก้ไข」 opens every row at once, each
 *  with its delete at the end, and one 「บันทึก」 keeps it all (`useTableEdit`). 「เพิ่ม」 opens
 *  one new row at the end, where it stays once saved, and leaves the others read. */
function ListSection({ ws, list, onDirty }: SectionProps & { list: ListId }) {
  const { key, id, what, all, code, unit, gp, stage } = lists[list];
  const { db, account, today: day } = ws;
  const addOnly = account.role === "manager";
  // A Manager is sent no selling price.
  const price = lists[list].price && !addOnly;
  const [search, setSearch] = useState("");
  const [ordering, setOrdering] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [confirmStage, setConfirmStage] = useState(false);
  const others = useListRows(ws, key, id);
  const edit = useTableEdit(id, onDirty);

  const rows = rowsOf(db, list).map((row) =>
    price
      ? { ...row, price: String(productMoney(db.config, row[id]).price ?? "") }
      : row,
  );
  const count = live(rows).length;
  const searchable = count >= searchFrom && !ordering;
  const word = searchable ? search.trim().toLowerCase() : "";
  const shown = rows.filter(
    (row) =>
      ((showRemoved && !edit.on) || !row.removed) &&
      `${code?.(row) ?? ""} ${row.name}`.toLowerCase().includes(word),
  );
  // The new row is the table's last; one being saved is already in the list.
  const drawn = [
    ...shown,
    ...edit.drawn.filter((row) => !rows.some((x) => x[id] === row[id])),
  ];
  const pagination = usePagination(drawn.length);
  const { start, end, pageSize, setPage } = pagination;
  const adding = edit.drawn.length > 0;
  const units = unit ? unitOptions(db) : [];
  const add = () => {
    setSearch("");
    setPage(Infinity);
    edit.add({
      [id]: lists[list].newId(),
      name: "",
      ...(unit && { unit: "" }),
      ...(price && { price: "" }),
      ...(gp && { gp: "" }),
      ...(stage && { stage }),
    });
  };

  /** Every row of the list as it would be saved, for a name two of them would hold. */
  const named = [
    ...all(db).map((row) => ({
      ...row,
      ...edit.typed[row[id]],
      ...(edit.gone.includes(row[id]) && { removed: "1" }),
    })),
    ...edit.added,
  ].map((row: Values) => ({
    id: row[id],
    name: row.name,
    removed: row.removed,
    ...(stage && { group: meatStage(row) }),
  }));
  const errorOf = (at: string) => {
    if (edit.gone.includes(at)) return "";
    const added = edit.added.find((row) => row[id] === at);
    const typed = added ?? edit.typed[at];
    if (!typed) return "";
    if (typed.name !== undefined && !typed.name.trim()) return "ใส่ชื่อ";
    return (
      (typed.name !== undefined &&
        nameTaken(named, at, typed.name, false, stage ?? "")) ||
      amountError("ราคาขาย", typed.price) ||
      amountError("GP %", typed.gp, true)
    );
  };
  const save = async (asked = false) => {
    if (edit.saving) return;
    if (adding && !edit.dirty) return edit.setError(`ใส่ชื่อ${what}ก่อนบันทึก`);
    if (!edit.dirty) return edit.close();
    const bad = [...rows, ...edit.added].find((row) => errorOf(row[id]));
    if (bad) {
      // It may be on another page, or left out by the search.
      setSearch("");
      setPage(
        pageOf(
          [...rows.filter((row) => !row.removed), ...edit.drawn].findIndex(
            (row) => row[id] === bad[id],
          ),
          pageSize,
        ),
      );
      return edit.refuse();
    }
    // The code of a new kind of meat is for good.
    if (stage && edit.added.length && !asked) return setConfirmStage(true);
    const stored = (row: Values): Values => {
      const kept = { ...row };
      delete kept.price;
      if (kept.name !== undefined) kept.name = kept.name.trim();
      return kept;
    };
    const next = await edit.run(() => {
      const latest = latestDatabase();
      const priced = [
        ...Object.entries(edit.typed).map(([at, row]) => ({ at, ...row })),
        ...edit.added.map((row) => ({ at: row[id], ...row })),
      ].filter((row: Values) => row.price !== undefined) as Values[];
      return mutate(
        latest,
        account,
        "config",
        {
          [key]: JSON.stringify([
            ...all(latest).map((row) => ({
              ...row,
              ...stored(edit.typed[row[id]] ?? {}),
              ...(edit.gone.includes(row[id]) && { removed: "1" }),
            })),
            ...edit.added.map(stored),
          ]),
          ...(price &&
            priced.length && {
              productMoney: JSON.stringify([
                ...productMoneyRows(latest.config).filter(
                  (row) => !priced.some(({ at }) => at === row.id),
                ),
                ...priced
                  .filter((row) => row.price.trim())
                  .map((row) => ({ id: row.at, price: row.price.trim() })),
              ]),
            }),
        },
        "",
        day,
      );
    });
    if (!next) return;
    ws.setToast(`บันทึกแล้ว: ${titles[list]}`);
    edit.close();
  };

  const actions =
    ordering || (edit.on ? !adding : showRemoved && count < rows.length);
  const tr = (row: Values) => {
    const fresh = edit.drawn.includes(row);
    const at = row[id];
    const gone = edit.gone.includes(at);
    const open = edit.on && !gone && fresh === adding;
    const now = { ...row, ...edit.typed[at] };
    const called = row.name || (fresh ? "ใหม่" : "");
    const set = (field: string) => (value: string) =>
      edit.set(at, field, value, row[field]);
    const unitField = (label: string) => (
      <EditCell
        editing={open}
        type="combo"
        label={`${label} ${fresh ? "ใหม่" : called}`}
        placeholder="ชิ้น"
        options={units}
        value={now.unit ?? ""}
        onChange={set("unit")}
      />
    );
    const index = rows.indexOf(row);
    return (
      <tr key={at} className={cn(gone ? goneRow : open && openRow)}>
        {code && (
          <Cell className={codeCell}>
            {code(row) || <span className="font-sans">ใหม่</span>}
          </Cell>
        )}
        <Cell className="font-medium max-md:w-full">
          <EditCell
            editing={open}
            autoFocus={fresh}
            label={`ชื่อ${what} ${fresh ? "ใหม่" : called}`}
            value={now.name ?? ""}
            onChange={set("name")}
          >
            <span className={cn("wrap-anywhere", gone && "line-through")}>
              {row.name}
            </span>
            {row.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
            {gone && <GoneBadge />}
            {!open && code?.(row) && (
              <PhoneCode>
                {code(row)}
                {row.unit && ` · ${row.unit}`}
              </PhoneCode>
            )}
          </EditCell>
          {unit && open && (
            <PhoneField label="หน่วยนับ">{unitField("หน่วยของ")}</PhoneField>
          )}
          {open && <RowError>{errorOf(at)}</RowError>}
        </Cell>
        {unit && (
          <Cell className="max-md:hidden md:w-44">{unitField("หน่วยนับ")}</Cell>
        )}
        {price && (
          <Cell right className="max-md:min-w-24 max-md:px-2 md:w-44">
            <EditCell
              editing={open}
              type="number"
              label={`ราคาขาย ${fresh ? "ใหม่" : called}`}
              value={now.price ?? ""}
              onChange={set("price")}
            >
              {row.price ? (
                Money.of(Number(row.price)).digits()
              ) : (
                <Muted as="span">—</Muted>
              )}
            </EditCell>
          </Cell>
        )}
        {gp && (
          <Cell right className="max-md:min-w-20 max-md:px-2 md:w-32">
            <EditCell
              editing={open}
              type="number"
              label={`GP % ${fresh ? "ใหม่" : called}`}
              value={now.gp ?? ""}
              onChange={set("gp")}
            />
          </Cell>
        )}
        {actions && (
          <Cell
            right
            className={cn(
              "w-14 py-0 whitespace-nowrap max-md:px-1",
              open && "pt-1.5",
            )}
          >
            {row.removed ? (
              others.removedActions({ name: row.name }, at)
            ) : ordering ? (
              <MoveButtons
                name={row.name}
                up={nextLive(rows, index, -1) >= 0}
                down={nextLive(rows, index, 1) >= 0}
                disabled={others.saving}
                onMove={async (step) => {
                  const next = await others.move(
                    (now) => ({ own: rowsOf(now, list), all: all(now) }),
                    at,
                    step,
                  );
                  // Follow the row onto the page it moved to.
                  if (next)
                    setPage(pageOf(shown.indexOf(row) + step, pageSize));
                }}
              />
            ) : (
              edit.on && (
                <TossButton
                  name={called}
                  gone={gone}
                  disabled={edit.saving}
                  onToss={() => edit.toss(at)}
                />
              )
            )}
          </Cell>
        )}
      </tr>
    );
  };
  return (
    <>
      <Head section={list} editing={edit.on}>
        <TableActions
          edit={edit}
          what={what}
          count={count}
          ordering={ordering}
          addOnly={addOnly}
          onOrder={() => {
            others.setError("");
            setShowRemoved(false);
            setOrdering(!ordering);
          }}
          onAdd={add}
          onSave={() => void save()}
        />
      </Head>
      {searchable && (
        <Search
          label={`ค้นหา${what}`}
          coded={!!code}
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      )}
      <Refusal>{edit.error || others.error}</Refusal>
      {drawn.length ? (
        <div
          className={tableFrame}
          onKeyDown={tableKeys(edit, () => void save())}
        >
          <StockTable
            paginate={false}
            columns={[
              ...(code ? ["รหัส"] : []),
              "ชื่อ",
              ...(unit ? ["หน่วยนับ"] : []),
              ...(price ? ["ราคาขาย (บาท)"] : []),
              ...(gp ? ["GP %"] : []),
              ...(actions ? [""] : []),
            ]}
            right={["ราคาขาย (บาท)", "GP %"]}
            wrap={["ราคาขาย (บาท)"]}
            wideOnly={["รหัส", ...(unit ? ["หน่วยนับ"] : [])]}
          >
            {drawn.slice(start, end).map(tr)}
          </StockTable>
          <TablePagination total={drawn.length} {...pagination} />
        </div>
      ) : (
        <NoRows>
          {word
            ? `ไม่พบ「${search.trim()}」`
            : `ยังไม่มี${what} กด「เพิ่ม${what}」เพื่อเริ่ม`}
        </NoRows>
      )}
      {!addOnly && !ordering && !edit.on && (
        <div className="flex justify-center py-2 empty:hidden">
          <RemovedToggle
            count={rows.length - count}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      )}
      {confirmStage && (
        <ConfirmDialog
          title={`เพิ่ม${what}`}
          onClose={() => setConfirmStage(false)}
          onConfirm={() => {
            setConfirmStage(false);
            void save(true);
          }}
        >
          เพิ่ม {edit.added.map((row) => `「${row.name.trim()}」`).join(" ")} ?
          บันทึกแล้วเปลี่ยนประเภทและรหัสไม่ได้
        </ConfirmDialog>
      )}
    </>
  );
}

const productRows = (db: Database) =>
  productDrafts(db).map(({ id, name, removed }) => ({
    id,
    name,
    ...(removed && { removed: "1" }),
  })) as Values[];

/** The products: a name over its parts, and its price. 「แก้ไข」 opens what the table shows of
 *  every product at once; the rest of one (prices by channel, parts, stop selling) is on a page
 *  of its own (`ProductEditor`), in this one's place. */
function ProductSection({
  ws,
  onDirty,
  onOpen,
}: SectionProps & {
  /** The page of one product is open: it takes the place of the whole group. */
  onOpen: (open: boolean) => void;
}) {
  const { db, account, today: day } = ws;
  const [search, setSearch] = useState("");
  const [ordering, setOrdering] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [open, setOpen] = useState<ProductDraft | null>(null);
  const others = useListRows(ws, "products", "id");
  const opened = open !== null;
  useEffect(() => {
    onOpen(opened);
    return () => onOpen(false);
  }, [opened, onOpen]);
  // The page of one product says for itself what is not saved there.
  const [tableDirty, setTableDirty] = useState(false);
  const edit = useTableEdit("id", setTableDirty);
  useEffect(() => {
    if (open) return;
    onDirty(tableDirty);
    return () => onDirty(false);
  }, [open, tableDirty, onDirty]);
  const items = productItems(db);
  const drafts = productDrafts(db);
  const plainRows = productRows(db);
  const count = drafts.filter((p) => !p.removed).length;
  const searchable = count >= searchFrom && !ordering;
  const word = searchable ? search.trim().toLowerCase() : "";
  const shown = drafts.filter(
    (p) =>
      ((showRemoved && !edit.on) || !p.removed) &&
      `${p.code} ${p.name}`.toLowerCase().includes(word),
  );
  const pagination = usePagination(shown.length);
  const { start, end, pageSize, setPage } = pagination;
  const channels = live(salesChannels(db.config));
  const units = unitOptions(db);
  const baht = (value: string) => Money.of(Number(value)).digits();
  const named = drafts.map((p) => ({
    id: p.id,
    name: edit.typed[p.id]?.name ?? p.name,
    removed: p.removed || edit.gone.includes(p.id) ? "1" : undefined,
  }));
  const errorOf = (at: string) => {
    const typed = edit.typed[at];
    if (!typed || edit.gone.includes(at)) return "";
    if (typed.name !== undefined && !typed.name.trim()) return "ใส่ชื่อ";
    return (
      (typed.name !== undefined && nameTaken(named, at, typed.name)) ||
      amountError("ราคาขาย", typed.price) ||
      amountError("ต้นทุนอื่น", typed.cost, true)
    );
  };
  const save = async () => {
    if (edit.saving) return;
    if (!edit.dirty) return edit.close();
    const bad = drafts.find((p) => errorOf(p.id));
    if (bad) {
      setSearch("");
      setPage(pageOf(drafts.filter((p) => !p.removed).indexOf(bad), pageSize));
      return edit.refuse();
    }
    const next = await edit.run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        account,
        "config",
        productsInput(latest, (now) =>
          now.map((p) => ({
            ...p,
            ...edit.typed[p.id],
            removed: p.removed || edit.gone.includes(p.id),
          })),
        ),
        "",
        day,
      );
    });
    if (!next) return;
    ws.setToast(`บันทึกแล้ว: ${productsTitle}`);
    edit.close();
  };
  if (open)
    return (
      <ProductEditor
        ws={ws}
        product={open}
        onDirty={onDirty}
        onClose={() => {
          setOpen(null);
          // Back on the row it was opened from; a new one's is at the end.
          const added =
            !drafts.some((p) => p.id === open.id) &&
            productDrafts(latestDatabase()).some((p) => p.id === open.id);
          if (added) {
            setSearch("");
            setPage(Infinity);
          }
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(`[data-product="${open.id}"] button`)
              ?.focus(),
          );
        }}
      />
    );
  const tr = (row: ProductDraft) => {
    const index = drafts.indexOf(row);
    const gone = edit.gone.includes(row.id);
    const editing = edit.on && !gone;
    const now = { ...row, ...edit.typed[row.id] };
    const field = (
      name: "unit" | "price" | "cost",
      label: string,
      read?: ReactNode,
    ) => (
      <EditCell
        editing={editing}
        type={name === "unit" ? "combo" : "number"}
        label={`${label} ${row.name}`}
        options={name === "unit" ? units : undefined}
        value={now[name]}
        onChange={(value) => edit.set(row.id, name, value, row[name])}
      >
        {read}
      </EditCell>
    );
    const none = <Muted as="span">—</Muted>;
    return (
      <tr
        key={row.id}
        data-product={row.id}
        className={cn(gone ? goneRow : editing && openRow)}
      >
        <Cell className={codeCell}>{row.code || "—"}</Cell>
        <Cell className="font-medium max-md:w-full md:min-w-44">
          <EditCell
            editing={editing}
            label={`ชื่อสินค้า ${row.name}`}
            value={now.name}
            onChange={(value) => edit.set(row.id, "name", value, row.name)}
          >
            <span className={cn("wrap-anywhere", gone && "line-through")}>
              {row.name}
            </span>
            {row.off && <Badge className="ml-2">หยุดขาย</Badge>}
            {row.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
            {gone && <GoneBadge />}
            {!editing && (
              <PhoneCode>
                {row.code && `${row.code} · `}
                {row.unit}
              </PhoneCode>
            )}
          </EditCell>
          <span
            className={cn(
              "block text-caption font-normal text-text-secondary",
              editing && "mt-3",
            )}
          >
            {row.items
              .map((item) => {
                const known = items.find((x) => x.id === item.id);
                return `${known?.name ?? item.id} ${item.qty} ${known?.unit ?? ""}`.trim();
              })
              .join(" · ") || "ยังไม่ตั้งส่วนประกอบ"}
          </span>
          {editing && (
            <>
              <PhoneField label="หน่วยนับ">
                {field("unit", "หน่วยของ")}
              </PhoneField>
              <PhoneField label="ต้นทุนอื่น">
                {field("cost", "ต้นทุนของ")}
              </PhoneField>
              <RowError>{errorOf(row.id)}</RowError>
            </>
          )}
        </Cell>
        <Cell className="max-md:hidden md:w-36">
          {field("unit", "หน่วยนับ")}
        </Cell>
        <Cell
          right
          className="max-md:min-w-24 max-md:px-2 max-md:whitespace-normal md:w-36"
        >
          {field("price", "ราคาขาย", row.price ? baht(row.price) : none)}
          {/* Only the channels priced apart from the base price. */}
          {channels
            .filter(
              ({ key }) =>
                row.prices[key] &&
                Number(row.prices[key]) !== Number(row.price || NaN),
            )
            .map((channel, i) => (
              <span
                key={channel.key}
                className={cn(
                  "block text-caption font-normal text-text-secondary",
                  editing && !i && "mt-3",
                )}
              >
                {channel.name} {baht(row.prices[channel.key])}
              </span>
            ))}
        </Cell>
        <Cell right className="max-md:hidden md:w-36">
          {field("cost", "ต้นทุนอื่น", row.cost ? baht(row.cost) : none)}
        </Cell>
        <Cell
          right
          className={cn(
            "w-14 py-0 whitespace-nowrap max-md:px-1",
            editing && "pt-1.5",
          )}
        >
          {row.removed ? (
            others.removedActions(row, row.id)
          ) : ordering ? (
            <MoveButtons
              name={row.name}
              up={nextLive(plainRows, index, -1) >= 0}
              down={nextLive(plainRows, index, 1) >= 0}
              disabled={others.saving}
              onMove={async (step) => {
                const next = await others.move(
                  (now) => ({ own: productRows(now), all: productRows(now) }),
                  row.id,
                  step,
                );
                if (next) setPage(pageOf(shown.indexOf(row) + step, pageSize));
              }}
            />
          ) : edit.on ? (
            <TossButton
              name={row.name}
              gone={gone}
              disabled={edit.saving}
              onToss={() => edit.toss(row.id)}
            />
          ) : (
            <IconButton
              label={`รายละเอียด ${row.name}`}
              size="sm"
              icon={<ChevronRight size={18} aria-hidden />}
              onClick={() => setOpen(row)}
            />
          )}
        </Cell>
      </tr>
    );
  };
  return (
    <>
      <Head section="products" editing={edit.on}>
        <TableActions
          edit={edit}
          what="สินค้า"
          count={count}
          ordering={ordering}
          onOrder={() => {
            others.setError("");
            setShowRemoved(false);
            setOrdering(!ordering);
          }}
          onAdd={() => setOpen(newProduct())}
          onSave={() => void save()}
        />
      </Head>
      {searchable && (
        <Search
          label="ค้นหาสินค้า"
          coded
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      )}
      <Refusal>{edit.error || others.error}</Refusal>
      {shown.length ? (
        <div
          className={tableFrame}
          onKeyDown={tableKeys(edit, () => void save())}
        >
          <StockTable
            paginate={false}
            columns={[
              "รหัส",
              "ชื่อ",
              "หน่วยนับ",
              "ราคาขาย (บาท)",
              "ต้นทุนอื่น (บาท)",
              "",
            ]}
            right={["ราคาขาย (บาท)", "ต้นทุนอื่น (บาท)"]}
            wideOnly={["รหัส", "หน่วยนับ", "ต้นทุนอื่น (บาท)"]}
            wrap={["ราคาขาย (บาท)", "ต้นทุนอื่น (บาท)"]}
          >
            {shown.slice(start, end).map(tr)}
          </StockTable>
          <TablePagination total={shown.length} {...pagination} />
        </div>
      ) : (
        <NoRows>
          {word
            ? `ไม่พบ「${search.trim()}」`
            : "ยังไม่มีสินค้า กด「เพิ่มสินค้า」เพื่อเริ่ม"}
        </NoRows>
      )}
      {!ordering && !edit.on && (
        <div className="flex justify-center py-2 empty:hidden">
          <RemovedToggle
            count={drafts.length - count}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      )}
    </>
  );
}

/** The deleted projects, each brought back or deleted for good. */
function RemovedSection({ ws }: SectionProps) {
  const others = useListRows(ws, "projects" as ConfigList, "id");
  const removed = projects(ws.db.config).filter((p) => p.removed);
  return (
    <>
      <Head section="removed" />
      <Refusal>{others.error}</Refusal>
      <ul className="m-0 list-none border-t border-border p-0">
        {removed.map((p) => (
          <li
            key={p.slug}
            className="flex min-h-14 items-center justify-between gap-4 border-b border-border px-6 py-1 font-medium last:border-b-0 max-md:px-3"
          >
            <span className="min-w-0 wrap-anywhere">{p.name}</span>
            {others.removedActions(p, p.slug)}
          </li>
        ))}
        {!removed.length && (
          <li className="px-6 py-12 text-center text-text-secondary">
            ไม่มีโปรเจกต์ที่ลบแล้ว
          </li>
        )}
      </ul>
    </>
  );
}

type Setting = {
  key: string;
  label: string;
  unit?: string;
  address?: true;
  logo?: true;
};
const plain: Record<PlainId, { title?: string; fields: Setting[] }[]> = {
  project: [{ fields: [{ key: "projectName", label: "ชื่อโปรเจกต์" }] }],
  numbers: [
    {
      title: "ต่อกล่องและต่อรอบ",
      fields: [
        { key: "packKg", label: "น้ำหนักเนื้อต่อกล่อง", unit: "กก." },
        { key: "shippingFee", label: "ค่าขนส่งไป-กลับต่อรอบ", unit: "บาท" },
      ],
    },
    {
      title: "ค่ารมต่อกก. ตามน้ำหนักที่ส่ง",
      fields: [
        { key: "smokeRate", label: "ต่ำกว่า 1,000 กก.", unit: "บาท" },
        { key: "smokeRate1000", label: "ตั้งแต่ 1,000 กก.", unit: "บาท" },
        { key: "smokeRate1500", label: "ตั้งแต่ 1,500 กก.", unit: "บาท" },
      ],
    },
  ],
  header: [
    {
      title: "บริษัท",
      fields: [
        { key: "logoStorageKey", label: "โลโก้บนเอกสาร", logo: true },
        { key: "companyName", label: "ชื่อบริษัท" },
        { key: "taxId", label: "เลขผู้เสียภาษี" },
        { key: "companyAddress", label: "ที่อยู่", address: true },
      ],
    },
    {
      title: "ผู้ติดต่อ",
      fields: [
        { key: "attention", label: "ชื่อ" },
        { key: "companyPhone", label: "เบอร์ติดต่อ" },
      ],
    },
  ],
};
const logoKeys = ["logoStorageKey", "logoData", "logoName"];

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

/** Plain settings: a line per value, its name left and the value right; 「แก้ไข」 turns the
 *  same lines into fields in place. */
function PlainSection({
  ws,
  section,
  project,
  onDirty,
}: SectionProps & { section: PlainId; project: string }) {
  const { db, account, today: day } = ws;
  const saved = (key: string) =>
    key === "projectName"
      ? projectName(db.config, project)
      : (db.config[key] ?? "");
  const [draft, setDraft] = useState<Values | null>(null);
  const [message, setMessage] = useState("");
  const [logoSize, setLogoSize] = useState<number>();
  const [removing, setRemoving] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const keys = [
    ...plain[section].flatMap((block) => block.fields.map((f) => f.key)),
    ...(section === "header" ? logoKeys.slice(1) : []),
  ];
  const changed = Object.fromEntries(
    Object.entries(draft ?? {})
      .map(([key, value]) => [key, value.trim()])
      .filter(([key, value]) => value !== saved(key)),
  );
  const dirty = Object.keys(changed).length > 0;
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const changeProject = (row: Values) =>
    run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        account,
        "config",
        {
          projects: JSON.stringify(
            projects(latest.config).map((p) =>
              p.slug === project ? { ...p, ...row } : p,
            ),
          ),
        },
        "",
        day,
      );
    });
  const save = async () => {
    if (dirty) {
      const next =
        section === "project"
          ? await changeProject({ name: changed.projectName })
          : await run(() =>
              mutate(latestDatabase(), account, "config", changed, "", day),
            );
      if (!next) return;
      ws.setToast(`บันทึกแล้ว: ${titles[section]}`);
    }
    setMessage("");
    setDraft(null);
  };
  const cancel = () => {
    setError("");
    setMessage("");
    setDraft(null);
  };
  const set = (key: string, value: string) => {
    setError("");
    setDraft((last) => ({ ...last, [key]: value }));
  };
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
      setLogoSize(file.size);
      setMessage("เลือกโลโก้แล้ว กดบันทึกเพื่อใช้กับเอกสาร");
    } catch (caught) {
      setMessage("");
      setError(
        caught instanceof Error ? caught.message : "อัปโหลดโลโก้ไม่สำเร็จ",
      );
    }
  };
  const logoOf = (values: Values) =>
    values.logoStorageKey || values.logoData || "";
  const unset = (
    <Muted as="span" className="font-normal">
      ยังไม่ได้ตั้ง
    </Muted>
  );
  const read = ({ key, unit, address, logo }: Setting) =>
    logo ? (
      logoOf(db.config) ? (
        <Logo source={logoOf(db.config)} />
      ) : (
        unset
      )
    ) : !saved(key) ? (
      unset
    ) : address ? (
      <span className="whitespace-pre-line">{addressText(saved(key))}</span>
    ) : (
      `${unit === "บาท" ? Money.of(Number(saved(key))).digits() : saved(key)}${unit ? ` ${unit}` : ""}`
    );
  const field = (f: Setting, values: Values) =>
    f.logo ? (
      <FileUploadField
        wide
        label={<span className="sr-only">{f.label}</span>}
        accept={logoAccept}
        maxBytes={1024 * 1024}
        oversizeMessage="ไฟล์โลโก้ใหญ่เกิน 1 MB"
        onError={setError}
        onFile={pickLogo}
        fileName={values.logoName}
        fileSize={logoSize}
        preview={logoOf(values) && <Logo source={logoOf(values)} />}
        hint="PNG, JPG หรือ WebP"
      />
    ) : f.address ? (
      <Textarea
        id={f.key}
        rows={2}
        className="mt-0 [field-sizing:content] max-w-lg"
        value={addressText(values[f.key])}
        onChange={(event) => set(f.key, event.target.value)}
      />
    ) : (
      <span className="flex items-center gap-3">
        <Input
          id={f.key}
          className={cn("mt-0", f.unit ? "max-w-36 text-right" : "max-w-lg")}
          inputMode={f.unit ? "decimal" : undefined}
          value={values[f.key]}
          onChange={(event) => set(f.key, event.target.value)}
        />
        {f.unit && (
          <span className="font-normal text-text-secondary">{f.unit}</span>
        )}
      </span>
    );
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (draft && !error) void save();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && draft && !dirty) cancel();
      }}
    >
      {/* Enter saves: without a submit button a form of several fields ignores it. */}
      <button type="submit" hidden />
      <Head section={section}>
        <SectionAction
          section={section}
          editing={draft ? section : null}
          message={message}
          error={removing ? "" : error}
          saving={saving}
          onStartEdit={() => {
            setLogoSize(undefined);
            setDraft(Object.fromEntries(keys.map((key) => [key, saved(key)])));
          }}
          onCancel={cancel}
          onSave={save}
        />
      </Head>
      <div className="flex flex-col gap-9 border-t border-border px-6 pt-6 pb-8 max-md:px-3">
        {plain[section].map((block, at) => (
          <div key={at}>
            {block.title && <h3 className="m-0 mb-1 text-h3">{block.title}</h3>}
            <dl className="m-0">
              {block.fields.map((f) => (
                <div
                  key={f.key}
                  className={cn(
                    "grid min-h-15 gap-x-8 gap-y-1 border-b border-border py-2 last:border-b-0 md:grid-cols-[14rem_minmax(0,1fr)]",
                    f.address || f.logo ? "items-start" : "items-center",
                  )}
                >
                  <dt
                    className={cn(
                      "text-body-sm text-text-secondary",
                      (f.address || f.logo) && "md:py-2.5",
                    )}
                  >
                    {draft && !f.logo ? (
                      <label htmlFor={f.key}>{f.label}</label>
                    ) : (
                      f.label
                    )}
                  </dt>
                  <dd
                    className={cn(
                      "m-0 min-w-0 font-medium wrap-anywhere tabular-nums",
                      !draft && (f.address || f.logo) && "md:py-2",
                    )}
                  >
                    {draft ? field(f, draft) : read(f)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        {section === "project" && project !== shopProject && (
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-border pt-6">
            <div className="min-w-0 flex-1 basis-72">
              <h3 className="m-0 text-h3">ลบโปรเจกต์</h3>
              <Muted className="m-0 text-body-sm">
                ยอดที่จดไว้ยังนับ และกู้คืนได้ใน Settings ของร้าน
              </Muted>
            </div>
            <Button
              tone="danger"
              disabled={saving || !!draft}
              onClick={() => {
                setError("");
                setRemoving(true);
              }}
            >
              ลบโปรเจกต์
            </Button>
          </div>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title="ลบโปรเจกต์"
          saving={saving}
          error={error}
          onClose={() => {
            setError("");
            setRemoving(false);
          }}
          onConfirm={async () => {
            if (!(await changeProject({ removed: "1" }))) return;
            setRemoving(false);
            ws.setTab(account.homeTab);
            ws.setToast(`ลบแล้ว: ${saved("projectName")}`);
          }}
        >
          ลบ「{saved("projectName")}」? จะหายจากเมนูและฟอร์มใหม่
          ส่วนยอดที่เคยจดยังนับตามเดิม และกู้คืนได้ในหน้า Settings ของร้าน
        </ConfirmDialog>
      )}
    </form>
  );
}

/** The page: a button per group on top, and the sections of the one picked from top to bottom,
 *  each in a frame of its own with its own actions (「สต๊อก」: one frame, a tab per list). A page of
 *  one group has no buttons. Going to another group or tab with something typed asks first. */
export function SettingsPage({
  ws,
  project = "",
  start,
}: {
  ws: Workspace;
  /** "" is the company's Settings, a slug that project's. */
  project?: string;
  /** A section of the group open at first; else the first group. */
  start?: SettingsSection;
}) {
  const groups = groupsOf(ws, project);
  const [picked, setPicked] = useState(
    groups.find((group) => start && group.sections.includes(start))?.title,
  );
  const group = groups.find(({ title }) => title === picked) ?? groups[0];
  const [tab, setTab] = useState(start);
  const sections = group.tabs
    ? [group.sections.find((at) => at === tab) ?? group.sections[0]]
    : group.sections;
  /** The group or the tab asked for with something typed. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [productOpen, setProductOpen] = useState(false);
  /** The sections with something typed, and what each says it with. */
  const [dirty] = useState(() => new Set<SettingsSection>());
  const [reports] = useState(
    () =>
      Object.fromEntries(
        (Object.keys(titles) as SettingsSection[]).map((at) => [
          at,
          (now: boolean) => void (now ? dirty.add(at) : dirty.delete(at)),
        ]),
      ) as Record<SettingsSection, (now: boolean) => void>,
  );
  const go = (open: () => void) => {
    if (dirty.size) setLeaving(() => open);
    else open();
  };
  return (
    <div className="flex flex-col gap-5 [--app-bar:4rem] max-lg:[--app-bar:3.8125rem]">
      {groups.length > 1 && (
        <nav aria-label="หมวดการตั้งค่า" className="flex flex-wrap gap-2">
          {groups.map(({ title }) => {
            const current = title === group.title;
            return (
              <button
                key={title}
                type="button"
                aria-current={current ? "page" : undefined}
                className={cn(
                  "min-h-12 min-w-32 cursor-pointer rounded-md border px-5 text-body font-semibold transition-colors duration-(--motion-fast) max-md:min-w-0 max-md:flex-1 max-md:px-3",
                  current
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-border-strong bg-surface-head text-text-primary hover:bg-surface-head/70",
                )}
                onClick={() => !current && go(() => setPicked(title))}
              >
                {title}
              </button>
            );
          })}
        </nav>
      )}
      {sections.map((section) => {
        const props = { ws, onDirty: reports[section] };
        return (
          <section
            // The frame of the tabs stays; what is in it is the list's own.
            key={group.tabs ? group.title : section}
            aria-label={titles[section]}
            hidden={productOpen && section !== "products"}
            className="min-w-0 animate-fade-in overflow-clip rounded-lg border border-border bg-surface"
          >
            {group.tabs && (
              <SegmentedChoice
                tabs
                label="ประเภท"
                className="px-6 pt-4 max-md:px-3"
                value={section}
                onChange={(at) => go(() => setTab(at))}
                options={group.sections.map((at) => ({
                  value: at,
                  label: titles[at].replace(/^รายการ/, ""),
                }))}
              />
            )}
            {section === "products" ? (
              <ProductSection {...props} onOpen={setProductOpen} />
            ) : section === "removed" ? (
              <RemovedSection {...props} />
            ) : isList(section) ? (
              <ListSection key={section} {...props} list={section} />
            ) : (
              <PlainSection {...props} section={section} project={project} />
            )}
          </section>
        );
      })}
      {leaving && (
        <ConfirmDialog
          title="ออกโดยไม่บันทึก"
          onClose={() => setLeaving(null)}
          onConfirm={() => {
            setLeaving(null);
            leaving();
          }}
        >
          ที่แก้ใน
          {sections
            .filter((at) => dirty.has(at))
            .map((at) => `「${titles[at]}」`)
            .join("")}
          ยังไม่ได้บันทึก ออกแล้วจะหายไป
        </ConfirmDialog>
      )}
    </div>
  );
}
