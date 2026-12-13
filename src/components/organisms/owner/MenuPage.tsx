"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, X } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Select } from "@/components/atoms/Select";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { RemovedToggle } from "@/components/molecules/RowOrder";
import { SegmentedChoice } from "@/components/molecules/SegmentedChoice";
import { TableFilter } from "@/components/molecules/TableFilter";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  channelMargin,
  deleteMenu,
  live,
  menuDeleteBlock,
  productChannels,
  projects,
  recipeCost,
  salesChannels,
  soldPieces,
} from "@/lib/store";
import { MenuCompare } from "./MenuCompare";
import { MenuEditor } from "./MenuEditor";
import { balanceBaht } from "./MoneySummary";
import { figureGrid, percent } from "./PlTable";
import { newProduct, productDrafts, type ProductDraft } from "./ProductDialog";

const sections = {
  list: "รายการเมนู",
  compare: "เปรียบเทียบเมนู",
} as const;
type Section = keyof typeof sections;
const anyOption = { value: "", label: "ทั้งหมด" };
const none = <Muted as="span">—</Muted>;

/** 「เมนูและสูตร」 (2026-12-13, mockup): 「รายการเมนู」 the menus with their cost and profit per
 *  channel, and 「เปรียบเทียบเมนู」 (`MenuCompare`) what they sold. 「เพิ่มเมนู」 and ✎ open the
 *  full-page `MenuEditor` in place of the page. */
export function MenuPage({ ws }: { ws: Workspace }) {
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  if (editing)
    return (
      <MenuEditor ws={ws} product={editing} onClose={() => setEditing(null)} />
    );
  const section = ws.menuSection as Section;
  return (
    <div className="flex flex-col gap-4">
      <SegmentedChoice
        label="ส่วนของหน้าเมนูและสูตร"
        className="self-start"
        value={section}
        onChange={ws.setMenuSection}
        options={Object.entries(sections).map(([value, label]) => ({
          value: value as Section,
          label,
        }))}
      />
      {section === "compare" ? (
        <MenuCompare ws={ws} />
      ) : (
        <MenuList ws={ws} onEdit={setEditing} />
      )}
    </div>
  );
}

/** 「รายการเมนู」: a card per project with its menus; a search (name or code), a project and a
 *  หมวด filter; each menu's code, หมวด, recipe size, the projects that sell it, what one unit
 *  costs now (its recipe at each item's moving average cost plus its other cost, `recipeCost`),
 *  its price → profit on each channel it is sold on after the channel's GP, its food cost % of
 *  its first channel's price and the pieces sold. ✕ deletes a menu with no sales for good
 *  (`deleteMenu`); one with sales is refused (`menuDeleteBlock`). */
function MenuList({
  ws,
  onEdit,
}: {
  ws: Workspace;
  onEdit: (draft: ProductDraft) => void;
}) {
  const { db, account, today } = ws;
  const [search, setSearch] = useState("");
  const [project, setProject] = useState("");
  const [category, setCategory] = useState("");
  const [showRemoved, setShowRemoved] = useState(false);
  const [removing, setRemoving] = useState<ProductDraft | null>(null);
  const { error, setError, run, saving } = useSaveMutation("ลบไม่สำเร็จ");
  const channels = live(salesChannels(db.config));
  const list = live(projects(db.config));
  // Worked out per database, not on every keystroke of the search.
  const rows = useMemo(() => {
    const sold = soldPieces(db);
    return productDrafts(db).map((draft) => ({
      draft,
      cost: recipeCost(
        db,
        draft.items.map((item) => ({
          id: item.id,
          qty: Number(item.qty) || 0,
        })),
        Number(draft.cost) || 0,
        draft.otherMode,
      ),
      sold: sold.get(draft.id) ?? 0,
    }));
  }, [db]);
  /** A menu of a project: one that names it, or one saved before projects (sold everywhere). */
  const sells = (draft: ProductDraft, id: string) =>
    !draft.projects || draft.projects.includes(id);
  const categories = [
    ...new Set(rows.map(({ draft }) => draft.category).filter(Boolean)),
  ];
  const word = search.trim().toLowerCase();
  const shown = rows.filter(
    ({ draft }) =>
      (showRemoved || !draft.removed) &&
      (!project || sells(draft, project)) &&
      (!category || draft.category === category) &&
      (!word ||
        [draft.name, draft.code].some((text) =>
          text.toLowerCase().includes(word),
        )),
  );
  const columns = [
    "รหัส",
    "หมวด",
    "เมนู",
    "ขายที่",
    "ต้นทุน/หน่วย",
    "ราคา → กำไรต่อหน่วย แต่ละช่องทาง",
    "Food cost %",
    "ขายแล้ว",
    "จัดการ",
  ];
  const askRemove = (draft: ProductDraft) => {
    const block = menuDeleteBlock(latestDatabase(), draft.id);
    if (block) ws.setToast(block);
    else {
      setError("");
      setRemoving(draft);
    }
  };
  const remove = async () => {
    if (!removing) return;
    const next = await run(() =>
      deleteMenu(latestDatabase(), account, removing.id, today),
    );
    if (!next) return;
    ws.setToast(`ลบเมนูแล้ว: ${removing.name}`);
    setRemoving(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={figureGrid}>
        {list.map((p) => {
          const menus = rows.filter(
            ({ draft }) => !draft.removed && sells(draft, p.id),
          );
          return (
            <Stat
              key={p.id}
              label={p.name}
              value={`${menus.length} เมนู`}
              note={
                menus.map(({ draft }) => draft.name).join(" · ") ||
                "ยังไม่มีเมนู"
              }
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Input
          type="search"
          variant="filter"
          aria-label="ค้นหาเมนู"
          placeholder="ค้นหาเมนูหรือรหัส"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <TableFilter label="โปรเจกต์">
          <Select
            variant="filter"
            aria-label="โปรเจกต์"
            value={project}
            onChange={setProject}
            options={[
              anyOption,
              ...list.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        </TableFilter>
        <TableFilter label="หมวด">
          <Select
            variant="filter"
            aria-label="หมวด"
            value={category}
            onChange={setCategory}
            options={[anyOption, ...categories.map((value) => ({ value }))]}
          />
        </TableFilter>
        <Button
          variant="primary"
          icon={<Plus />}
          className="ml-auto whitespace-nowrap max-md:flex-1"
          onClick={() => onEdit(newProduct())}
        >
          เพิ่มเมนู
        </Button>
      </div>
      <DayCard
        aria-label="เมนู"
        title="เมนู"
        aside={
          <Caption aria-live="polite">
            {shown.length} จาก {rows.length} เมนู
          </Caption>
        }
      >
        <StockTable
          columns={columns}
          right={["ต้นทุน/หน่วย", "Food cost %", "ขายแล้ว"]}
          wideOnly={["รหัส"]}
          wrap={["ราคา → กำไรต่อหน่วย แต่ละช่องทาง"]}
        >
          {shown.map(({ draft, cost, sold }) => {
            const on = productChannels(channels, draft.channels);
            const priceOn = (key: string) => {
              const typed = (draft.prices[key] ?? "").trim() || draft.price;
              return typed.trim() ? Number(typed) || 0 : null;
            };
            const first = on.find((c) => priceOn(c.key) !== null);
            const base = first ? priceOn(first.key) : null;
            const noRecipe = !draft.items.length;
            return (
              <tr key={draft.id}>
                <Cell className="whitespace-nowrap max-md:hidden">
                  {draft.code || "—"}
                </Cell>
                <Cell>
                  {draft.category ? <Badge>{draft.category}</Badge> : none}
                </Cell>
                <Cell>
                  <span className="line-clamp-2 max-w-64 font-semibold wrap-anywhere">
                    {draft.name}
                  </span>
                  <Muted as="span" className="text-caption">
                    {noRecipe
                      ? "ยังไม่ได้ใส่สูตร"
                      : `${draft.items.length} วัตถุดิบ`}
                  </Muted>
                  {draft.off && <Badge className="ml-2">หยุดขาย</Badge>}
                  {draft.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
                </Cell>
                <Cell>
                  {draft.projects === null ? (
                    <Caption>ทุกโปรเจกต์</Caption>
                  ) : draft.projects.length ? (
                    <span className="flex flex-wrap gap-1">
                      {draft.projects.map((id) => (
                        <Badge key={id}>
                          {list.find((p) => p.id === id)?.name ?? id}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    <span className="text-warning">ยังไม่ได้เลือก</span>
                  )}
                </Cell>
                <Cell right>
                  {noRecipe ? (
                    <span className="block max-w-48 text-caption font-normal whitespace-normal text-warning">
                      {cost.other ? `ต้นทุนอื่น ${baht(cost.other)} · ` : ""}
                      ยังขาดสูตร
                    </span>
                  ) : (
                    baht(cost.total)
                  )}
                  {cost.missing.length > 0 && (
                    <span className="block max-w-48 text-caption font-normal whitespace-normal text-warning">
                      ไม่มีต้นทุน: {cost.missing.join(", ")}
                    </span>
                  )}
                </Cell>
                <Cell className="text-body-sm">
                  {on.length === 0
                    ? none
                    : on.map((channel) => {
                        const at = priceOn(channel.key);
                        return (
                          <span
                            key={channel.key}
                            className="block whitespace-nowrap"
                          >
                            {channel.name}{" "}
                            {at === null ? (
                              <span className="text-warning">
                                ยังไม่ตั้งราคา
                              </span>
                            ) : (
                              <>
                                {baht(at)} →{" "}
                                {/* A cost still short would show a profit too high (T03). */}
                                {cost.incomplete ? (
                                  <Caption as="span">
                                    ยังคำนวณกำไรไม่ได้
                                  </Caption>
                                ) : (
                                  balanceBaht(
                                    channelMargin(at, channel.gp, cost.total)
                                      .margin,
                                  )
                                )}
                              </>
                            )}
                          </span>
                        );
                      })}
                </Cell>
                <Cell right>
                  {!base ? (
                    none
                  ) : cost.incomplete ? (
                    <MissingMark>รอสูตร</MissingMark>
                  ) : (
                    <span
                      className={
                        (cost.total / base) * 100 > 45
                          ? "text-danger"
                          : undefined
                      }
                    >
                      {percent((cost.total / base) * 100)}
                    </span>
                  )}
                  {base && first && (
                    <Caption className="block font-normal">
                      เทียบราคา {first.name}
                    </Caption>
                  )}
                </Cell>
                <Cell right>{sold ? `${qty(sold)} ${draft.unit}` : "—"}</Cell>
                <Cell className="py-0">
                  <span className="flex">
                    <IconButton
                      label={`${noRecipe ? "ใส่สูตร" : "แก้ไข"} ${draft.name}`}
                      icon={<Pencil size={18} />}
                      onClick={() => onEdit(draft)}
                    />
                    <IconButton
                      tone="danger"
                      label={`ลบ ${draft.name}`}
                      icon={<X size={18} />}
                      onClick={() => askRemove(draft)}
                    />
                  </span>
                </Cell>
              </tr>
            );
          })}
        </StockTable>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
          <Caption>
            แต่ละโปรเจกต์ขายเฉพาะเมนูที่เลือกไว้
            หน้าจดยอดขายของสาขา/บูธแสดงแค่เมนูของโปรเจกต์นั้น · กำไรต่อหน่วย =
            ราคา − GP − ต้นทุน · ต้นทุนวัตถุดิบใช้ต้นทุนเฉลี่ย (moving average)
            ณ ตอนนี้
          </Caption>
          <RemovedToggle
            count={rows.filter(({ draft }) => draft.removed).length}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      </DayCard>
      {removing && (
        <ConfirmDialog
          title={`ลบเมนู ${removing.name}?`}
          saving={saving}
          error={error}
          onConfirm={() => void remove()}
          onClose={() => setRemoving(null)}
        >
          ยังไม่มียอดขาย ลบได้ทันที เมนูนี้จะหายจากรายการถาวร
        </ConfirmDialog>
      )}
    </div>
  );
}
