"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Combobox, SearchSelect } from "@/components/atoms/Combobox";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { FormGrid } from "@/components/molecules/FormGrid";
import { Notice } from "@/components/molecules/Notice";
import { balanceBaht, isNegative } from "./MoneySummary";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { baht, dateLabel } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  channelMargin,
  isGramItem,
  isMeatItem,
  cookedMeatTypes,
  meatTypes,
  ingredientList,
  lastProductCode,
  live,
  materialList,
  mutate,
  nameTaken,
  productCodeText,
  productChannels,
  productMoney,
  productUnit,
  products,
  recipeCost,
  salesChannels,
  type Database,
  type Values,
} from "@/lib/store";

export const productsTitle = "รายการสินค้า";

/** T15: the day a version of a setting holds from, as read: from the start (`from` ""), or
 *  from a day, marked while that day is still ahead. */
export const sinceLabel = (from: string, today: string) =>
  from
    ? `ตั้งแต่ ${dateLabel(from)}${from > today ? " (ตั้งไว้ล่วงหน้า)" : ""}`
    : "ตั้งแต่แรก";

/** T15: 「มีผลตั้งแต่」 of a changed GP, recipe or cost: any day, a later one too. A day
 *  before `today` says `warning`: what that changes back then. */
export function EffectiveFrom({
  today,
  value,
  onChange,
  hint,
  warning,
}: {
  today: string;
  value: string;
  onChange: (day: string) => void;
  hint?: string;
  warning: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <FormField label="มีผลตั้งแต่" hint={hint}>
        <DatePicker
          title="มีผลตั้งแต่"
          className="mt-2"
          value={value}
          onChange={onChange}
        />
      </FormField>
      {value < today && (
        <Notice tone="warning" role="status" className="my-0">
          {warning}
        </Notice>
      )}
    </div>
  );
}

/** A recipe as `mutate` compares it: its components above 0, in id order. */
export const recipeKey = (items: ProductDraft["items"]) =>
  items
    .map((item) => [item.id, Number(item.qty.trim()) || 0] as const)
    .filter(([, qty]) => qty > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .join("|");
/** Two costs as `mutate` compares them: empty only equals empty. */
export const sameCost = (a: string, b: string) =>
  a.trim() === "" || b.trim() === ""
    ? a.trim() === b.trim()
    : Number(a) === Number(b);

/** A product as the popup holds it: every figure as typed. `code` is only read (`mutate`
 *  issues it); `prices` is the price per sales channel, by the channel's key. */
export type ProductDraft = {
  id: string;
  code: string;
  name: string;
  unit: string;
  off: boolean;
  /** Deleted in Settings: kept in the list, so what was jotted of it still counts. */
  removed: boolean;
  /** Menu & Recipe's หมวด and the projects that sell it (null: never chosen, every project). */
  category: string;
  projects: string[] | null;
  price: string;
  cost: string;
  /** "pct": `cost` is a % of the food cost (Menu & Recipe ฿ / %). */
  otherMode: "baht" | "pct";
  prices: Record<string, string>;
  /** The keys of the sales channels it is sold on; null: never chosen, every channel. */
  channels: string[] | null;
  items: { id: string; qty: string }[];
};

/** What a product may be built from: each kind of meat (in grams), each ingredient, then
 *  every material, each with the unit its quantity is typed in (one deleted in Settings too,
 *  `removed`, to name it). */
export const productItems = (db: Database) =>
  [
    ...meatTypes(db.config).map((type) => ({ ...type, unit: "กก." })),
    ...ingredientList(db.config),
    ...materialList(db),
  ].map((item) => ({
    id: item.id,
    name: item.name,
    unit: isGramItem(item.id) ? "กรัม" : item.unit,
    removed: item.removed,
    offered:
      !isMeatItem(item.id) ||
      cookedMeatTypes(db.config).some((type) => type.id === item.id),
  }));

/** 「รายการสินค้า」 as it stands, a draft per product. */
export const productDrafts = (db: Database): ProductDraft[] =>
  products(db.config).map((product) => {
    const { price, cost, otherMode, prices, channels } = productMoney(
      db.config,
      product.id,
    );
    return {
      id: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      off: product.off,
      removed: product.removed,
      category: product.category,
      projects: product.projects,
      price: String(price ?? ""),
      cost: String(cost ?? ""),
      otherMode,
      prices: { ...prices },
      channels,
      items: [...product.items].map(([id, qty]) => ({ id, qty: String(qty) })),
    };
  });

/** A new product, not in the list until saved. Its code is the one `mutate` will issue
 *  (the next after it, if another product is saved first). */
export const newProduct = (): ProductDraft => ({
  // ponytail: the clock as the short id; one Owner adds one product at a time.
  id: "p" + Date.now().toString(36),
  code: productCodeText(lastProductCode(latestDatabase()) + 1),
  name: "",
  unit: productUnit(""),
  off: false,
  removed: false,
  category: "",
  // Settings adds a product of no project; Menu & Recipe's editor picks them.
  projects: null,
  price: "",
  cost: "",
  otherMode: "baht",
  prices: {},
  channels: [],
  items: [],
});

/** The drafts as `config` holds them: `products` (what a branch reads too) and `productMoney`
 *  (the Owner's only). A component with no quantity is not kept, nor a channel price left
 *  empty; the code is not sent (`mutate` keeps or issues it). */
const stored = (list: ProductDraft[]): Values => ({
  products: JSON.stringify(
    list.map(({ id, name, unit, off, removed, category, projects, items }) => ({
      id,
      name: name.trim(),
      unit: unit.trim(),
      ...(off && { off }),
      ...(removed && { removed }),
      ...(category.trim() && { category: category.trim() }),
      ...(projects && { projects }),
      items: items
        .map((item) => ({ id: item.id, qty: item.qty.trim() }))
        .filter((item) => item.qty),
    })),
  ),
  productMoney: JSON.stringify(
    list.map(({ id, price, cost, otherMode, prices, channels }) => ({
      id,
      price: price.trim(),
      cost: cost.trim(),
      ...(otherMode === "pct" && { otherMode }),
      prices: Object.fromEntries(
        Object.entries(prices)
          .map(([key, value]) => [key, String(value).trim()])
          .filter(([, value]) => value),
      ),
      ...(channels && { channels }),
    })),
  ),
});

/** The `config` input that deletes product `id` .
 *  It stays in the list as `removed`, so what was jotted of it still counts and names it. */
export const productRemoval = (db: Database, id: string): Values => ({
  products: stored(
    productDrafts(db).map((p) => (p.id === id ? { ...p, removed: true } : p)),
  ).products,
});

/** The `config` input that lays `draft` over the list as it stands in `db` (or adds it):
 *  only the keys it changed. */
export const productInput = (db: Database, draft: ProductDraft): Values => {
  const now = productDrafts(db);
  const next = now.some((p) => p.id === draft.id)
    ? now.map((p) => (p.id === draft.id ? draft : p))
    : [...now, draft];
  const before = stored(now);
  return Object.fromEntries(
    Object.entries(stored(next)).filter(
      ([key, value]) =>
        value !== before[key] ||
        // A product saved before codes has none: any save of the list issues it.
        (key === "products" && now.some((p) => !p.code)),
    ),
  );
};

/** One product of Settings 「รายการสินค้า」 as a popup: its code (read only), its name, its unit, its
 *  price, its cost beside the meat, its price per sales channel (empty: the price), its
 *  components (a stock item and how much one piece takes) and whether it is off sale. 「บันทึก」 lays
 *  it over the list as it stands now and saves that as one `config` note, only the keys it
 *  changed; 「ลบสินค้า」 deletes it once confirmed (`productRemoval`). What `mutate` refuses is said
 *  beside the buttons. */
export function ProductDialog({
  ws,
  product,
  onClose,
}: {
  ws: Workspace;
  product: ProductDraft;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const [draft, setDraft] = useState(product);
  /** 「ลบสินค้า」 was pressed: the popup asks once before it takes the product out. */
  const [removing, setRemoving] = useState(false);
  /** 「มีผลตั้งแต่」 of a changed recipe or cost (T15), and the ask before it is saved. */
  const [from, setFrom] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [all] = useState(() => productItems(latestDatabase()));
  // A channel deleted in Settings is priced no more (its price, if any, is kept).
  const [offered] = useState(() =>
    live(salesChannels(latestDatabase().config)),
  );
  const {
    error: refused,
    setError,
    run,
    saving,
  } = useSaveMutation("บันทึกไม่สำเร็จ");
  const isNew = !productDrafts(latestDatabase()).some(
    (p) => p.id === product.id,
  );
  // A name another product holds, a deleted one's too, is said as it is typed (`mutate`
  // refuses it as well); a name left as it was is not checked again.
  const renamed =
    draft.name.trim().toLowerCase() !== product.name.trim().toLowerCase();
  const error =
    refused ||
    (isNew || renamed
      ? nameTaken(productDrafts(latestDatabase()), draft.id, draft.name)
      : "");
  const set = (change: Partial<ProductDraft>) => {
    setError("");
    setDraft({ ...draft, ...change });
  };
  const setQty = (id: string, qty: string) =>
    set({
      items: draft.items.map((item) =>
        item.id === id ? { ...item, qty } : item,
      ),
    });
  // The unit as typed words the popup; left empty it is the product's default.
  const unit = draft.unit.trim() || productUnit(draft.id);
  // Worked out live from the draft: what one piece costs, and what each channel leaves of it.
  const cost = recipeCost(
    ws.db,
    draft.items.map((item) => ({ id: item.id, qty: Number(item.qty) || 0 })),
    Number(draft.cost) || 0,
    draft.otherMode,
  );
  // Only the channels it is sold on are priced and worked out.
  const channels = productChannels(offered, draft.channels);
  // A channel deleted in Settings stays chosen, so a restore brings it back.
  const setChannels = (keys: string[]) =>
    set({
      channels: [
        ...(draft.channels ?? []).filter(
          (key) => !offered.some((c) => c.key === key),
        ),
        ...keys,
      ],
    });
  const unchosen = offered.filter((c) => !channels.includes(c));
  const margins = channels.map((channel) => {
    const typed =
      (draft.prices[channel.key] ?? "").trim() || draft.price.trim();
    return typed === ""
      ? null
      : channelMargin(Number(typed) || 0, channel.gp, cost.total);
  });
  const losing = channels.filter(
    (_, at) => margins[at] && isNegative(margins[at].margin),
  );
  // A saved product's recipe or cost changed: a new version from `from` (T15).
  const newRecipe = recipeKey(draft.items) !== recipeKey(product.items);
  const dated = !isNew && (newRecipe || !sameCost(draft.cost, product.cost));
  const saved = products(ws.db.config).find((p) => p.id === product.id);
  const { costFrom } = productMoney(ws.db.config, product.id);
  const left = all.filter(
    (item) =>
      item.offered &&
      !item.removed &&
      !draft.items.some((used) => used.id === item.id),
  );

  /** Saves the list as it stands now with this product put in, or with `remove` deleted. */
  const save = async (remove = false) => {
    const input = () =>
      remove
        ? productRemoval(latestDatabase(), draft.id)
        : productInput(latestDatabase(), draft);
    if (Object.keys(input()).length) {
      const next = await run(() =>
        mutate(
          latestDatabase(),
          account,
          "config",
          { ...input(), ...(!remove && dated && { effectiveFrom: from }) },
          "",
          today,
        ),
      );
      if (!next) return;
      ws.setToast(
        remove
          ? `ลบสินค้าแล้ว: ${product.name}`
          : `บันทึกแล้ว: ${productsTitle}`,
      );
    }
    onClose();
  };

  return (
    <Dialog
      size="md"
      title={isNew ? "เพิ่มสินค้า" : `แก้ไขสินค้า: ${product.name}`}
      subtitle={`ขายหรือแจก 1 ${unit} เว็บตัดสต๊อกของสาขาตามส่วนประกอบในนี้`}
      onClose={onClose}
    >
      <div className="min-h-0 flex-auto scroll-area overflow-y-auto px-6.5 max-md:px-4">
        <Caption className="mt-4.5 block">
          {draft.code || "SKU ออกให้อัตโนมัติตอนบันทึก"}
        </Caption>
        <FormGrid>
          <FormField label="ชื่อสินค้า">
            <Input
              data-autofocus
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </FormField>
          <FormField label="หน่วยนับ">
            <Combobox
              options={unitOptions(latestDatabase())}
              value={draft.unit}
              onChange={(unit) => set({ unit })}
            />
          </FormField>
          <FormField label={`ราคาขายต่อ${unit} (บาท)`}>
            {/* Text, not number: `mutate` words the refusal of a bad figure. */}
            <Input
              inputMode="decimal"
              value={draft.price}
              onChange={(event) => set({ price: event.target.value })}
            />
          </FormField>
          <FormField
            label={`ต้นทุนอื่นต่อ${unit} (${draft.otherMode === "pct" ? "% ของต้นทุนวัตถุดิบ" : "บาท"})`}
            hint="ต้นทุนนอกจากเนื้อ เช่น แพ็กเกจ ส่วนต้นทุนเนื้อเว็บคิดให้จากส่วนประกอบ「เนื้อ」"
          >
            <Input
              inputMode="decimal"
              value={draft.cost}
              onChange={(event) => set({ cost: event.target.value })}
            />
          </FormField>
        </FormGrid>
        {costFrom && (
          <Caption className="mb-4.5 block">
            ต้นทุนอื่น{" "}
            {costFrom
              .map(
                (v) =>
                  `${v.cost === null ? "—" : productMoney(ws.db.config, product.id, v.from || "0000").otherMode === "pct" ? `${v.cost}%` : baht(v.cost)} ${sinceLabel(v.from, today)}`,
              )
              .join(" · ")}
          </Caption>
        )}
        <section
          aria-label="ราคาขายแยกตามช่องทางขาย"
          className="mb-4.5 flex flex-col gap-2"
        >
          <h3 className="m-0 text-label text-text-secondary">
            ราคาขายแยกตามช่องทางขาย
          </h3>
          <Caption>
            {channels.length === 0
              ? "ยังไม่เลือกช่องทางขาย เว็บคิด GP และกำไรเฉพาะช่องทางที่เลือก"
              : "ช่องทางที่เว้นว่างใช้ราคาขายด้านบน"}
          </Caption>
          {channels.map((channel, at) => (
            <div
              key={channel.key}
              className="grid grid-cols-[minmax(0,1fr)_5.5rem_3rem_auto] items-center gap-2"
            >
              <span className="[overflow-wrap:anywhere]">{channel.name}</span>
              <Input
                inputMode="decimal"
                aria-label={`ราคาขาย ${channel.name}`}
                className="mt-0 min-h-10 text-right"
                placeholder={draft.price.trim()}
                value={draft.prices[channel.key] ?? ""}
                onChange={(event) =>
                  set({
                    prices: {
                      ...draft.prices,
                      [channel.key]: event.target.value,
                    },
                  })
                }
              />
              <Caption as="span">บาท</Caption>
              <Button
                variant="link"
                className="min-h-11 px-2 text-label text-danger hover:text-danger"
                aria-label={`ลบ ${channel.name}`}
                onClick={() =>
                  setChannels(
                    channels.filter((c) => c !== channel).map((c) => c.key),
                  )
                }
              >
                ลบ
              </Button>
              {margins[at] && (
                <Caption as="span" className="col-span-full block">
                  GP {channel.gp}% {baht(margins[at].gp)} · รับสุทธิ{" "}
                  {baht(margins[at].net)} · กำไร{" "}
                  {balanceBaht(margins[at].margin)}
                </Caption>
              )}
            </div>
          ))}
          {unchosen.length > 0 && (
            <SearchSelect
              aria-label="เพิ่มช่องทาง"
              placeholder="ค้นหาแล้วเลือกช่องทางขาย"
              // Never holds a choice: a pick becomes a row above.
              value=""
              options={unchosen.map((c) => ({
                value: c.key,
                label: c.name,
                hint: `GP ${c.gp}%`,
              }))}
              onChange={(key) =>
                setChannels([...channels.map((c) => c.key), key])
              }
            />
          )}
        </section>
        <section aria-label="ส่วนประกอบ" className="mb-4.5 flex flex-col gap-2">
          <h3 className="m-0 text-label text-text-secondary">
            ส่วนประกอบต่อ 1 {unit}
          </h3>
          {saved?.itemsFrom && (
            <Caption>
              สูตร{" "}
              {saved.itemsFrom
                .map(
                  (v) =>
                    `${v.items.size} ส่วนประกอบ ${sinceLabel(v.from, today)}`,
                )
                .join(" · ")}
            </Caption>
          )}
          {draft.items.length === 0 && (
            <Caption>ยังไม่ตั้งส่วนประกอบ ขายแล้วจะไม่ตัดสต๊อก</Caption>
          )}
          {draft.items.map((item) => {
            // A material since removed from the list still reads by its id.
            const known = all.find((x) => x.id === item.id);
            const name = known?.name ?? item.id;
            const row = cost.rows[draft.items.indexOf(item)];
            return (
              <div
                key={item.id}
                className="grid grid-cols-[minmax(0,1fr)_5.5rem_3rem_auto] items-center gap-2"
              >
                <span className="[overflow-wrap:anywhere]">{name}</span>
                <Input
                  inputMode="decimal"
                  aria-label={`จำนวน ${name}`}
                  className="mt-0 min-h-10 text-right"
                  value={item.qty}
                  onChange={(event) => setQty(item.id, event.target.value)}
                />
                <Caption as="span">{known?.unit}</Caption>
                <Button
                  variant="link"
                  className="min-h-11 px-2 text-label text-danger hover:text-danger"
                  aria-label={`ลบ ${name}`}
                  onClick={() =>
                    set({ items: draft.items.filter((x) => x.id !== item.id) })
                  }
                >
                  ลบ
                </Button>
                <Caption as="span" className="col-span-full block">
                  ต้นทุนเฉลี่ย/หน่วย{" "}
                  {row.unitCost === null
                    ? "ยังไม่มีต้นทุน"
                    : `${baht(row.unitCost)}/${isGramItem(item.id) ? "กก." : (known?.unit ?? "")}`}
                  {row.rowCost !== null && <> · รวม {baht(row.rowCost)}</>}
                </Caption>
              </div>
            );
          })}
          {left.length > 0 && (
            <SearchSelect
              aria-label="เพิ่มส่วนประกอบ"
              placeholder="ค้นหาแล้วเลือกส่วนประกอบ"
              // Never holds a choice: a pick becomes a row above.
              value=""
              options={left.map((item) => ({
                value: item.id,
                label: item.name,
                hint: item.unit,
              }))}
              onChange={(id) =>
                set({ items: [...draft.items, { id, qty: "" }] })
              }
            />
          )}
        </section>
        <dl
          aria-label="ต้นทุนต่อชิ้น"
          className="mb-4.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1"
        >
          <dt className="text-text-secondary">ต้นทุนวัตถุดิบ</dt>
          <dd className="m-0 text-right">{baht(cost.food)}</dd>
          <dt className="text-text-secondary">ต้นทุนอื่น</dt>
          <dd className="m-0 text-right">{baht(cost.other)}</dd>
          <dt className="font-semibold">ต้นทุนรวมต่อ{unit}</dt>
          <dd className="m-0 text-right font-semibold">{baht(cost.total)}</dd>
        </dl>
        {dated && (
          <div className="mb-4.5">
            <EffectiveFrom
              today={today}
              value={from}
              onChange={setFrom}
              hint="ก่อนวันนั้นใช้สูตรและต้นทุนเดิม"
              warning={
                newRecipe
                  ? "รายการขายและกล่องแจกตั้งแต่วันนั้นจะตัดสต๊อกตามสูตรใหม่"
                  : "ต้นทุนตั้งแต่วันนั้นจะเปลี่ยนเป็นค่าใหม่"
              }
            />
          </div>
        )}
        <label className="flex min-h-11 w-fit items-center gap-2 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-accent"
            checked={draft.off}
            onChange={(event) => set({ off: event.target.checked })}
          />
          หยุดขาย
        </label>
        <Caption className="mb-4.5 block">
          สินค้าที่หยุดขายไม่ขึ้นในฟอร์มยอดขายและกล่องแจกใหม่
          ยอดที่เคยจดยังนับตามเดิม
        </Caption>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border px-6.5 py-3 max-md:px-4">
        {error && (
          <span role="alert" className="w-full text-body-sm text-danger">
            {error}
          </span>
        )}
        {/* Said, never blocking: a price or a cost may be set later. */}
        {losing.length > 0 && (
          <span role="status" className="w-full text-body-sm text-warning">
            ขาดทุนต่อชิ้นเมื่อขายผ่าน {losing.map((c) => c.name).join(", ")}
          </span>
        )}
        {cost.missing.length > 0 && (
          <span role="status" className="w-full text-body-sm text-warning">
            ยังไม่มีต้นทุนของ {cost.missing.join(", ")} — ต้นทุนรวมต่ำกว่าจริง
          </span>
        )}
        {removing && (
          <ConfirmDialog
            title="ลบสินค้า"
            saving={saving}
            error={refused}
            onConfirm={() => save(true)}
            onClose={() => {
              setError("");
              setRemoving(false);
            }}
          >
            ลบ「{product.name}」? สินค้านี้จะหายจากรายการและฟอร์มใหม่
            ส่วนยอดที่เคยจดยังนับตามเดิม
          </ConfirmDialog>
        )}
        {confirming && (
          <ConfirmDialog
            title="ยืนยันวันที่มีผล"
            saving={saving}
            error={refused}
            onConfirm={() => save()}
            onClose={() => {
              setError("");
              setConfirming(false);
            }}
          >
            {newRecipe ? "สูตร" : "ต้นทุนอื่น"}ใหม่ของ「{draft.name.trim()}」
            มีผลตั้งแต่ {dateLabel(from)}
            {newRecipe &&
              " · สต๊อกที่ตัดจากรายการขายและกล่องแจกตั้งแต่วันนั้นคิดตามสูตรใหม่ (หน้าสต๊อกและคลังสินค้า)"}{" "}
            · หน้าเมนูและสูตร และจุดคุ้มทุนและคืนทุน
            แสดงค่าที่มีผลในวันที่เปิดดู
          </ConfirmDialog>
        )}
        <>
          {!isNew && !product.removed && (
            <Button
              variant="link"
              className="mr-auto min-h-11 px-2 text-danger hover:text-danger"
              disabled={saving}
              onClick={() => setRemoving(true)}
            >
              ลบสินค้า
            </Button>
          )}
          <Button tone="danger" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
            variant="primary"
            disabled={saving || !!error}
            icon={saving ? <Spinner /> : undefined}
            onClick={() => (dated ? setConfirming(true) : save())}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </>
      </div>
    </Dialog>
  );
}
