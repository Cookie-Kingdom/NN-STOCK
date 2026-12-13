"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Combobox, SearchSelect } from "@/components/atoms/Combobox";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { FormField } from "@/components/molecules/FormField";
import { FormGrid } from "@/components/molecules/FormGrid";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { td, th } from "@/components/organisms/shared/tableCell";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { baht, dateLabel } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  channelMargin,
  isGramItem,
  mutate,
  nameTaken,
  productMoney,
  productUnit,
  projectChannels,
  projects,
  recipeCost,
  salesChannels,
} from "@/lib/store";
import { balanceBaht, isNegative } from "./MoneySummary";
import { FigureTable, Num, percent } from "./PlTable";
import {
  EffectiveFrom,
  productDrafts,
  productInput,
  productItems,
  recipeKey,
  sameCost,
  sinceLabel,
  type ProductDraft,
} from "./ProductDialog";

const head = (labels: string[]) => (
  <thead>
    <tr>
      {labels.map((label, i) => (
        <th key={label || i} className={i > 1 ? `${th} text-right` : th}>
          {label}
        </th>
      ))}
    </tr>
  </thead>
);

/** Menu & Recipe's full-page form (2026-12-13, mockup `menuEdit`): the menu's code (issued by
 *  `mutate`, read only), its หมวด, name and unit, the projects that sell it; its recipe as a table
 *  (each item's moving average cost and its total); the food cost, the other cost in ฿ or as a %
 *  of the food cost, the whole cost; and a price per channel of the chosen projects' points with
 *  its GP, net, cost and profit (in ฿ or as a % of the price). 「บันทึกเมนู」 checks the save as
 *  `mutate` would (หมวด, a recipe, a project, every channel priced), then asks once when a channel
 *  loses money or a saved menu's recipe or cost changes (T15 「มีผลตั้งแต่」), and saves it laid
 *  over the list as it stands (`productInput`). */
export function MenuEditor({
  ws,
  product,
  onClose,
}: {
  ws: Workspace;
  product: ProductDraft;
  onClose: () => void;
}) {
  const { account, today, db } = ws;
  // A menu saved before projects is offered everywhere; here it picks its projects.
  const [draft, setDraft] = useState<ProductDraft>({
    ...product,
    projects: product.projects ?? [],
  });
  const [from, setFrom] = useState(today);
  const [confirming, setConfirming] = useState(false);
  const [asPct, setAsPct] = useState(false);
  const [all] = useState(() => productItems(latestDatabase()));
  const {
    error: refused,
    setError,
    run,
    saving,
  } = useSaveMutation("บันทึกไม่สำเร็จ");
  const saved = productDrafts(latestDatabase());
  const isNew = !saved.some((p) => p.id === product.id);
  const renamed =
    draft.name.trim().toLowerCase() !== product.name.trim().toLowerCase();
  const error =
    refused || (isNew || renamed ? nameTaken(saved, draft.id, draft.name) : "");
  const set = (change: Partial<ProductDraft>) => {
    setError("");
    setDraft({ ...draft, ...change });
  };
  const unit = draft.unit.trim() || productUnit(draft.id);
  const chosen = draft.projects ?? [];
  // A project deleted in Settings stays while the menu names it, so it can be unticked.
  const offered = projects(db.config).filter(
    (p) => !p.removed || chosen.includes(p.id),
  );
  const categories = [
    ...new Set(saved.map((p) => p.category.trim()).filter(Boolean)),
  ].map((value) => ({ value }));
  const cost = recipeCost(
    db,
    draft.items.map((item) => ({ id: item.id, qty: Number(item.qty) || 0 })),
    Number(draft.cost) || 0,
    draft.otherMode,
  );
  const keys = projectChannels(db.config, chosen);
  const channels = salesChannels(db.config).filter((c) => keys.includes(c.key));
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
  // A saved menu's recipe or other cost changed: a new version from `from` (T15).
  const newRecipe = recipeKey(draft.items) !== recipeKey(product.items);
  const dated =
    !isNew &&
    (newRecipe ||
      !sameCost(draft.cost, product.cost) ||
      draft.otherMode !== product.otherMode);
  const { costFrom } = productMoney(db.config, product.id);
  const left = all.filter(
    (item) =>
      item.offered &&
      !item.removed &&
      !draft.items.some((used) => used.id === item.id),
  );

  /** The `config` save: the menu sold on its projects' channels (`pointMenus` offers it there). */
  const change = () => {
    const now = latestDatabase();
    const input = productInput(now, {
      ...draft,
      channels: projectChannels(now.config, chosen),
    });
    return Object.keys(input).length
      ? mutate(
          now,
          account,
          "config",
          { ...input, ...(dated && { effectiveFrom: from }) },
          "",
          today,
        )
      : null;
  };
  const save = async () => {
    if (change()) {
      const next = await run(() => change()!);
      if (!next) return;
      ws.setToast(`บันทึกเมนูแล้ว: ${draft.name.trim()}`);
    }
    onClose();
  };
  /** What `mutate` would refuse is said before anything is asked. */
  const submit = () => {
    try {
      change();
    } catch (caught) {
      setError((caught as Error).message);
      return;
    }
    if (losing.length || dated) setConfirming(true);
    else void save();
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="m-0 text-h2">{isNew ? "เพิ่มเมนู" : "แก้ไขเมนู"}</h2>
        <Caption>ต้นทุนคำนวณทันทีที่แก้</Caption>
      </div>
      <Panel aria-label="ข้อมูลเมนู">
        <FormGrid>
          <FormField label="รหัสเมนู">
            <Input
              readOnly
              className="text-text-secondary"
              value={draft.code || "ออกให้อัตโนมัติตอนบันทึก"}
            />
          </FormField>
          <FormField label="หมวด*">
            <Combobox
              options={categories}
              value={draft.category}
              onChange={(category) => set({ category })}
            />
          </FormField>
          <FormField label="ชื่อเมนู*">
            <Input
              data-autofocus
              placeholder="เช่น กล่องเนื้อจัมโบ้"
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </FormField>
          <FormField label="หน่วยขาย">
            <Combobox
              options={unitOptions(latestDatabase())}
              value={draft.unit}
              onChange={(value) => set({ unit: value })}
            />
          </FormField>
        </FormGrid>
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1 text-label text-text-secondary">
            ขายที่โปรเจกต์*
          </legend>
          <div className="flex flex-wrap gap-x-5">
            {offered.map((p) => (
              <label
                key={p.id}
                className="flex min-h-11 items-center gap-2 font-semibold"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-accent"
                  checked={chosen.includes(p.id)}
                  onChange={(event) =>
                    set({
                      projects: event.target.checked
                        ? [...chosen, p.id]
                        : chosen.filter((id) => id !== p.id),
                    })
                  }
                />
                {p.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-11 w-fit items-center gap-2 font-semibold">
          <input
            type="checkbox"
            className="size-5 accent-accent"
            checked={draft.off}
            onChange={(event) => set({ off: event.target.checked })}
          />
          หยุดขาย
        </label>
        <Caption className="block">
          เมนูที่หยุดขายไม่ขึ้นในฟอร์มยอดขายใหม่ ยอดที่เคยจดยังนับตามเดิม
        </Caption>
      </Panel>

      <Panel flush aria-label="สูตร">
        <div className="px-5 pt-4 max-md:px-4">
          <h3 className="m-0 text-h3">สูตร · วัตถุดิบที่ใช้ต่อ 1 {unit}</h3>
          {product.items.length > 0 && !isNew && (
            <Caption className="block">
              แก้สูตรแล้วมีผลตั้งแต่วันที่เลือก ยอดขายก่อนนั้นใช้สูตรเดิม
            </Caption>
          )}
        </div>
        <FigureTable aria-label="วัตถุดิบในสูตร" className="mt-3">
          {head([
            "#",
            "วัตถุดิบ",
            "ปริมาณที่ใช้",
            "ต้นทุนเฉลี่ย/หน่วย",
            "รวม",
            "",
          ])}
          <tbody>
            {draft.items.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  ยังไม่มีวัตถุดิบ เลือกจากช่องด้านล่าง
                </td>
              </tr>
            )}
            {draft.items.map((item, at) => {
              // An item since removed from its list still reads by its id.
              const known = all.find((x) => x.id === item.id);
              const name = known?.name ?? item.id;
              const row = cost.rows[at];
              return (
                <tr key={item.id}>
                  <td className={td}>{at + 1}</td>
                  <td className={`${td} [overflow-wrap:anywhere]`}>{name}</td>
                  <Num>
                    <span className="inline-flex items-center gap-2">
                      <Input
                        inputMode="decimal"
                        aria-label={`ปริมาณ ${name}`}
                        className="mt-0 min-h-10 w-24 text-right"
                        placeholder="0.00"
                        value={item.qty}
                        onChange={(event) =>
                          set({
                            items: draft.items.map((x) =>
                              x.id === item.id
                                ? { ...x, qty: event.target.value }
                                : x,
                            ),
                          })
                        }
                      />
                      <Caption as="span">{known?.unit}</Caption>
                    </span>
                  </Num>
                  <Num>
                    {row.unitCost === null ? (
                      <span className="text-warning">ยังไม่มีต้นทุน</span>
                    ) : (
                      `${baht(row.unitCost)} / ${isGramItem(item.id) ? "กก." : (known?.unit ?? "")}`
                    )}
                  </Num>
                  <Num>{row.rowCost === null ? "—" : baht(row.rowCost)}</Num>
                  <Num className="py-0">
                    <Button
                      variant="link"
                      className="min-h-11 px-2 text-danger hover:text-danger"
                      aria-label={`ลบ ${name}`}
                      onClick={() =>
                        set({
                          items: draft.items.filter((x) => x.id !== item.id),
                        })
                      }
                    >
                      ลบ
                    </Button>
                  </Num>
                </tr>
              );
            })}
          </tbody>
        </FigureTable>
        {left.length > 0 && (
          <div className="px-5 py-3 max-md:px-4">
            <SearchSelect
              aria-label="เพิ่มวัตถุดิบ"
              placeholder="+ เพิ่มวัตถุดิบ: ค้นหาแล้วเลือก"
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
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,360px),1fr))] items-start gap-4">
        <Panel aria-label="ต้นทุนต่อหน่วย">
          <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
            <dt className="text-text-secondary">ต้นทุนวัตถุดิบ (ตามสูตร)</dt>
            <dd className="m-0 text-right">{baht(cost.food)}</dd>
            <dt className="text-text-secondary">
              ต้นทุนอื่น
              <Caption className="block">แก๊ส แรง ค่าส่งของเข้าสาขา</Caption>
            </dt>
            <dd className="m-0 flex items-center justify-end gap-2">
              <SegmentedChoice
                label="ต้นทุนอื่นเป็น"
                value={draft.otherMode}
                onChange={(otherMode) => set({ otherMode })}
                options={[
                  { value: "baht", label: "฿" },
                  { value: "pct", label: "%" },
                ]}
              />
              {/* Text, not number: `mutate` words the refusal of a bad figure. */}
              <Input
                inputMode="decimal"
                aria-label={`ต้นทุนอื่น (${draft.otherMode === "pct" ? "% ของต้นทุนวัตถุดิบ" : "บาท"})`}
                className="mt-0 min-h-10 w-24 text-right"
                value={draft.cost}
                onChange={(event) => set({ cost: event.target.value })}
              />
            </dd>
            {draft.otherMode === "pct" && (
              <>
                <dt className="text-text-secondary">= ต้นทุนอื่น</dt>
                <dd className="m-0 text-right">{baht(cost.other)}</dd>
              </>
            )}
            <dt className="font-semibold">ต้นทุนรวมต่อ{unit}</dt>
            <dd className="m-0 text-right text-h3 font-semibold">
              {baht(cost.total)}
            </dd>
          </dl>
          {costFrom && (
            <Caption className="mt-3 block">
              ต้นทุนอื่น{" "}
              {costFrom
                .map((v) => {
                  const pct =
                    productMoney(db.config, product.id, v.from || "0000")
                      .otherMode === "pct";
                  const value =
                    v.cost === null ? "—" : pct ? `${v.cost}%` : baht(v.cost);
                  return `${value} ${sinceLabel(v.from, today)}`;
                })
                .join(" · ")}
            </Caption>
          )}
        </Panel>

        <Panel flush aria-label="ราคาขายและกำไรต่อช่องทาง">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4 max-md:px-4">
            <h3 className="m-0 text-h3">ราคาขายและกำไรต่อช่องทาง</h3>
            <SegmentedChoice
              label="แสดงกำไรเป็น"
              value={asPct ? "pct" : "baht"}
              onChange={(mode) => setAsPct(mode === "pct")}
              options={[
                { value: "baht", label: "฿" },
                { value: "pct", label: "%" },
              ]}
            />
          </div>
          <FigureTable aria-label="ราคาต่อช่องทาง" className="mt-3">
            {head([
              "ช่องทาง",
              "ราคาขาย",
              "GP",
              "รับสุทธิ",
              "ต้นทุน",
              asPct ? "กำไร (%)" : "กำไร",
            ])}
            <tbody>
              {channels.length === 0 && (
                <tr>
                  <td className={td} colSpan={6}>
                    เลือกโปรเจกต์ก่อน แล้วจะขึ้นช่องทางให้ตั้งราคา
                  </td>
                </tr>
              )}
              {channels.map((channel, at) => {
                const m = margins[at];
                return (
                  <tr key={channel.key}>
                    <td className={td}>
                      {channel.name}
                      <Caption className="block">GP {channel.gp}%</Caption>
                    </td>
                    <Num>
                      <Input
                        inputMode="decimal"
                        aria-label={`ราคาขาย ${channel.name}`}
                        className="mt-0 min-h-10 w-24 text-right"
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
                    </Num>
                    <Num>{m ? baht(m.gp) : "—"}</Num>
                    <Num>{m ? baht(m.net) : "—"}</Num>
                    <Num>{baht(cost.total)}</Num>
                    <Num>
                      {!m || !(m.net + m.gp) ? (
                        <span className="text-warning">ยังไม่ตั้งราคา</span>
                      ) : asPct ? (
                        <span
                          className={
                            isNegative(m.margin) ? "text-danger" : "text-accent"
                          }
                        >
                          {percent((m.margin / (m.net + m.gp)) * 100)}
                        </span>
                      ) : (
                        balanceBaht(m.margin)
                      )}
                    </Num>
                  </tr>
                );
              })}
            </tbody>
          </FigureTable>
        </Panel>
      </div>

      {dated && (
        <Panel>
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
        </Panel>
      )}

      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
        {error && (
          <span role="alert" className="w-full text-body-sm text-danger">
            {error}
          </span>
        )}
        {losing.length > 0 && (
          <span role="status" className="w-full text-body-sm text-danger">
            ขาดทุนต่อหน่วยเมื่อขายผ่าน {losing.map((c) => c.name).join(", ")}
          </span>
        )}
        {cost.missing.length > 0 && (
          <span role="status" className="w-full text-body-sm text-warning">
            ยังไม่มีต้นทุนของ {cost.missing.join(", ")} — ต้นทุนรวมต่ำกว่าจริง
          </span>
        )}
        <Button tone="danger" onClick={onClose}>
          ยกเลิก
        </Button>
        <Button
          tone="success"
          variant="primary"
          disabled={saving || !!error}
          icon={saving ? <Spinner /> : undefined}
          onClick={submit}
        >
          {saving ? "กำลังบันทึก…" : "บันทึกเมนู"}
        </Button>
      </div>
      {confirming && (
        <ConfirmDialog
          title={
            losing.length
              ? "บันทึกทั้งที่ขาดทุนบางช่องทาง?"
              : "ยืนยันวันที่มีผล"
          }
          saving={saving}
          error={refused}
          onConfirm={() => save()}
          onClose={() => {
            setError("");
            setConfirming(false);
          }}
        >
          {losing.length > 0 &&
            `ขายผ่าน ${losing.map((c) => c.name).join(", ")} แล้วขาดทุนต่อหน่วย`}
          {losing.length > 0 && dated && " · "}
          {dated &&
            `${newRecipe ? "สูตร" : "ต้นทุนอื่น"}ใหม่ของ「${draft.name.trim()}」มีผลตั้งแต่ ${dateLabel(from)}`}
        </ConfirmDialog>
      )}
    </div>
  );
}
