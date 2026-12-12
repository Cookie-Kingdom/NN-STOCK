"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { RemovedToggle } from "@/components/molecules/RowOrder";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty } from "@/lib/format";
import {
  channelMargin,
  live,
  productChannels,
  recipeCost,
  salesChannels,
  soldPieces,
} from "@/lib/store";
import { balanceBaht } from "./MoneySummary";
import {
  ProductDialog,
  newProduct,
  productDrafts,
  type ProductDraft,
} from "./ProductDialog";

const none = <Muted as="span">—</Muted>;

/** 「Menu & Recipe」: every product of 「รายการสินค้า」 with what one piece costs now (its
 *  components at their moving average cost, `recipeCost`, plus its other cost), its price
 *  and profit per piece on each sales channel it is sold on after the channel's GP, its food cost % and
 *  the pieces sold. 「เพิ่มเมนู」 and 「แก้ไข」 open `ProductDialog`, which saves and deletes. */
export function MenuPage({ ws }: { ws: Workspace }) {
  const { db } = ws;
  const [search, setSearch] = useState("");
  const [showRemoved, setShowRemoved] = useState(false);
  const [product, setProduct] = useState<ProductDraft | null>(null);
  const channels = live(salesChannels(db.config));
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
      ),
      sold: sold.get(draft.id) ?? 0,
    }));
  }, [db]);
  const word = search.trim().toLowerCase();
  const shown = rows.filter(
    ({ draft }) =>
      (showRemoved || !draft.removed) &&
      (!word ||
        [draft.name, draft.code].some((text) =>
          text.toLowerCase().includes(word),
        )),
  );
  const columns = [
    "SKU",
    "เมนู",
    "ต้นทุน/ชิ้น",
    ...channels.map((channel) => channel.name),
    "Food cost",
    "ขายแล้ว",
    "",
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Input
          type="search"
          variant="filter"
          aria-label="ค้นหาเมนู"
          placeholder="ค้นหาชื่อเมนู หรือ SKU"
          className="min-w-64 flex-1 max-md:basis-full"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button
          variant="primary"
          icon={<Plus />}
          className="whitespace-nowrap max-md:flex-1"
          onClick={() => setProduct(newProduct())}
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
          right={columns.slice(2, -1)}
          wideOnly={["SKU"]}
        >
          {shown.map(({ draft, cost, sold }) => {
            const price = draft.price.trim() ? Number(draft.price) : null;
            const on = productChannels(channels, draft.channels);
            const noRecipe = !draft.items.length;
            return (
              <tr key={draft.id}>
                <Cell className="max-md:hidden">{draft.code || "—"}</Cell>
                <Cell>
                  <span className="line-clamp-2 max-w-64 font-semibold wrap-anywhere">
                    {draft.name}
                  </span>
                  <Muted as="span" className="text-caption">
                    {noRecipe
                      ? "ยังไม่ได้ใส่สูตร"
                      : `${draft.items.length} ส่วนประกอบ`}
                  </Muted>
                  {draft.off && <Badge className="ml-2">หยุดขาย</Badge>}
                  {draft.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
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
                {channels.map((channel) => {
                  const typed = (draft.prices[channel.key] ?? "").trim();
                  const at = typed ? Number(typed) : price;
                  return (
                    <Cell key={channel.key} right>
                      {at === null || !on.includes(channel) ? (
                        none
                      ) : (
                        <>
                          {baht(at)}
                          {/* A cost still short would show a profit too high (T03). */}
                          <span className="block text-caption">
                            {cost.incomplete ? (
                              "ยังคำนวณกำไรไม่ได้"
                            ) : (
                              <>
                                กำไร{" "}
                                {balanceBaht(
                                  channelMargin(at, channel.gp, cost.total)
                                    .margin,
                                )}
                              </>
                            )}
                          </span>
                        </>
                      )}
                    </Cell>
                  );
                })}
                <Cell right>
                  {!price ? (
                    none
                  ) : cost.incomplete ? (
                    <MissingMark>รอสูตร</MissingMark>
                  ) : (
                    `${qty((cost.total / price) * 100)}%`
                  )}
                </Cell>
                <Cell right>
                  {qty(sold)} {draft.unit}
                </Cell>
                <Cell right className="py-0">
                  <Button
                    size="sm"
                    aria-label={`${noRecipe ? "ใส่สูตร" : "แก้ไข"} ${draft.name}`}
                    onClick={() => setProduct(draft)}
                  >
                    {noRecipe ? "ใส่สูตร" : "แก้ไข"}
                  </Button>
                </Cell>
              </tr>
            );
          })}
        </StockTable>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
          <Caption>
            ต้นทุนวัตถุดิบใช้ต้นทุนเฉลี่ย (moving average) ณ ตอนนี้ ·
            กำไรต่อชิ้น = ราคา − GP − ต้นทุน
          </Caption>
          <RemovedToggle
            count={rows.filter(({ draft }) => draft.removed).length}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      </DayCard>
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
