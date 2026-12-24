"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/atoms/Button";
import { Combobox, SearchSelect } from "@/components/atoms/Combobox";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption, Muted } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { FormField } from "@/components/molecules/FormField";
import { FormGrid } from "@/components/molecules/FormGrid";
import { ItemCode } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { latestDatabase } from "@/lib/persistence";
import {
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
  productMoney,
  productMoneyRows,
  isFinishedItem,
  productUnit,
  products,
  salesChannels,
  type Database,
  type Values,
} from "@/lib/store";

export const productsTitle = "รายการสินค้า";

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
  price: string;
  cost: string;
  prices: Record<string, string>;
  items: { id: string; qty: string }[];
};

/** What a product may be built from: each kind of meat (in grams), each ingredient, then
 *  every material, each with the unit its quantity is typed in (one deleted in Settings too,
 *  `removed`, to name it). */
export const productItems = (db: Database) =>
  [
    ...meatTypes(db.config).map((type) => ({
      ...type,
      sku: type.code,
      unit: "กก.",
    })),
    ...ingredientList(db.config),
    ...materialList(db),
  ].map((item) => ({
    id: item.id,
    code: item.sku,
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
    const { price, cost, prices } = productMoney(db.config, product.id);
    return {
      id: product.id,
      code: product.code,
      name: product.name,
      unit: product.unit,
      off: product.off,
      removed: product.removed,
      price: String(price ?? ""),
      cost: String(cost ?? ""),
      prices: { ...prices },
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
  price: "",
  cost: "",
  prices: {},
  items: [],
});

/** The drafts as `config` holds them: `products` (what a branch reads too) and `productMoney`
 *  (the Owner's only). A component with no quantity is not kept, nor a channel price left
 *  empty; the code is not sent (`mutate` keeps or issues it). */
const stored = (config: Values, list: ProductDraft[]): Values => ({
  products: JSON.stringify(
    list.map(({ id, name, unit, off, removed, items }) => ({
      id,
      name: name.trim(),
      unit: unit.trim(),
      ...(off && { off }),
      ...(removed && { removed }),
      items: items
        .map((item) => ({ id: item.id, qty: item.qty.trim() }))
        .filter((item) => item.qty),
    })),
  ),
  productMoney: JSON.stringify([
    ...list.map(({ id, price, cost, prices }) => ({
      id,
      price: price.trim(),
      cost: cost.trim(),
      prices: Object.fromEntries(
        Object.entries(prices)
          .map(([key, value]) => [key, String(value).trim()])
          .filter(([, value]) => value),
      ),
    })),
    // The finished goods' prices, set in their own list, stand.
    ...productMoneyRows(config).filter((row) => isFinishedItem(row.id)),
  ]),
});

/** The `config` input that deletes product `id` .
 *  It stays in the list as `removed`, so what was jotted of it still counts and names it. */
const productRemoval = (db: Database, id: string): Values => ({
  products: stored(
    db.config,
    productDrafts(db).map((p) => (p.id === id ? { ...p, removed: true } : p)),
  ).products,
});

/** The `config` input that lays `draft` over the list as it stands in `db` (or adds it):
 *  only the keys it changed. */
const productInput = (db: Database, draft: ProductDraft): Values =>
  productsInput(db, (now) =>
    now.some((p) => p.id === draft.id)
      ? now.map((p) => (p.id === draft.id ? draft : p))
      : [...now, draft],
  );
/** The `config` input of the whole list changed by `change`: only the keys it changed. */
export const productsInput = (
  db: Database,
  change: (now: ProductDraft[]) => ProductDraft[],
): Values => {
  const now = productDrafts(db);
  const next = change(now);
  const before = stored(db.config, now);
  return Object.fromEntries(
    Object.entries(stored(db.config, next)).filter(
      ([key, value]) =>
        value !== before[key] ||
        // A product saved before codes has none: any save of the list issues it.
        (key === "products" && now.some((p) => !p.code)),
    ),
  );
};

/** One product of Settings 「รายการสินค้า」 as a page in the section's place: its code (read only), its name, its unit, its
 *  price, its cost beside the meat, its price per sales channel (empty: the price), its
 *  components (a stock item and how much one piece takes) and whether it is off sale. 「บันทึก」 lays
 *  it over the list as it stands now and saves that as one `config` note, only the keys it
 *  changed; 「ลบสินค้า」 deletes it once confirmed (`productRemoval`). What `mutate` refuses is said
 *  beside the buttons. */
export function ProductEditor({
  ws,
  product,
  onDirty,
  onClose,
}: {
  ws: Workspace;
  product: ProductDraft;
  /** Whether something typed is not saved yet. */
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const [draft, setDraft] = useState(product);
  /** 「ลบสินค้า」 was pressed: the popup asks once before it takes the product out. */
  const [removing, setRemoving] = useState(false);
  /** 「กลับ」 with something typed: asked first. */
  const [leaving, setLeaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(product);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  useEffect(() => heading.current?.focus(), []);
  const [all] = useState(() => productItems(latestDatabase()));
  // A channel deleted in Settings is priced no more (its price, if any, is kept).
  const [channels] = useState(() =>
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
        mutate(latestDatabase(), account, "config", input(), "", today),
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
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && !error) void save();
      }}
    >
      {/* Stays in view over a long form, under the phone's top bar. */}
      <header className="sticky top-(--app-bar) z-10 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b border-border bg-surface px-6 py-5 max-md:px-3 max-md:py-3">
        <div className="flex min-w-0 flex-1 basis-60 items-start gap-1">
          <IconButton
            size="sm"
            className="-mt-0.5 -ml-2"
            label="กลับไปรายการสินค้า"
            icon={<ChevronLeft size={20} aria-hidden />}
            disabled={saving}
            onClick={() => (dirty ? setLeaving(true) : onClose())}
          />
          <div className="min-w-0">
            <h2
              ref={heading}
              tabIndex={-1}
              className="m-0 text-h2 wrap-anywhere outline-none"
            >
              {isNew ? "เพิ่มสินค้า" : product.name}
            </h2>
            <Muted className="m-0 mt-1 text-body-sm">
              {draft.code
                ? `รหัสสินค้า ${draft.code}`
                : "รหัสสินค้าออกให้ตอนบันทึก"}
            </Muted>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {!isNew && !product.removed && (
            <Button
              variant="link"
              className="min-h-11 px-3 text-danger hover:text-danger"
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
            type="submit"
            disabled={saving || !!error}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </div>
        {error && !removing && (
          <span role="alert" className="w-full text-body-sm text-danger">
            {error}
          </span>
        )}
      </header>
      <div className="grid items-start gap-x-14 gap-y-9 px-6 pt-6 pb-10 max-md:px-3 @5xl/settings:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-9">
          <section aria-label="ข้อมูลสินค้า">
            <h3 className="m-0 text-h3">ข้อมูลสินค้า</h3>
            <FormGrid>
              <FormField label="ชื่อสินค้า">
                <Input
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
                label={`ต้นทุนอื่นต่อ${unit} (บาท)`}
                hint="ต้นทุนนอกจากเนื้อ เช่น แพ็กเกจ"
              >
                <Input
                  inputMode="decimal"
                  value={draft.cost}
                  onChange={(event) => set({ cost: event.target.value })}
                />
              </FormField>
            </FormGrid>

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
              หยุดขายแล้วไม่ขึ้นในฟอร์มยอดขายและกล่องแจกใหม่ ยอดที่จดไว้ยังนับ
            </Caption>
          </section>
          <section
            aria-label="ราคาขายแยกตามช่องทางขาย"
            className="flex flex-col gap-2"
          >
            <h3 className="m-0 text-h3">ราคาขายแยกตามช่องทางขาย</h3>
            <Caption>เว้นว่างใช้ราคาขายด้านบน</Caption>
            {channels.map((channel) => (
              <div
                key={channel.key}
                className="grid grid-cols-[minmax(0,1fr)_5.5rem_3rem] items-center gap-2"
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
              </div>
            ))}
          </section>
        </div>
        <section aria-label="ส่วนประกอบ" className="flex flex-col gap-2">
          <h3 className="m-0 text-h3">ส่วนประกอบต่อ 1 {unit}</h3>
          <Caption>
            ขายหรือแจกแล้วตัดสต๊อกสาขาตามนี้ เนื้อไม่ตัด สาขาจดน้ำหนักที่ใช้เอง
          </Caption>
          {draft.items.length === 0 && <Caption>ยังไม่ตั้งส่วนประกอบ</Caption>}
          {draft.items.map((item) => {
            // A material since removed from the list still reads by its id.
            const known = all.find((x) => x.id === item.id);
            const name = known?.name ?? item.id;
            return (
              <div
                key={item.id}
                className="grid grid-cols-[minmax(0,1fr)_5.5rem_3rem_auto] items-center gap-2"
              >
                <span className="[overflow-wrap:anywhere]">
                  {name}
                  {known?.code && <ItemCode>{known.code}</ItemCode>}
                </span>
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
                hint: [item.code, item.unit].filter(Boolean).join(" · "),
              }))}
              onChange={(id) =>
                set({ items: [...draft.items, { id, qty: "" }] })
              }
            />
          )}
        </section>
      </div>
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
      {leaving && (
        <ConfirmDialog
          title="ออกโดยไม่บันทึก"
          onClose={() => setLeaving(false)}
          onConfirm={onClose}
        >
          ที่แก้ใน「{product.name || "สินค้าใหม่"}」ยังไม่ได้บันทึก
          ออกแล้วจะหายไป
        </ConfirmDialog>
      )}
    </form>
  );
}
