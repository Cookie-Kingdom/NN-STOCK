"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Plus, X } from "lucide-react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption, Muted } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { Dialog } from "@/components/molecules/Dialog";
import { EmptyState } from "@/components/molecules/EmptyState";
import { FormField } from "@/components/molecules/FormField";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { shiftDays } from "@/lib/pickers";
import {
  centralPlace,
  live,
  mutate,
  placeName,
  placesOf,
  pointOf,
  shopProject,
  supplyOrders,
  supplyStatuses,
  suppliers,
  type InventoryRow,
  type SupplyOrder,
  type SupplyStatus,
} from "@/lib/store";

const statusTone: Record<
  SupplyStatus,
  "warning" | "success" | "danger" | "neutral"
> = {
  ordered: "warning",
  received: "success",
  partial: "danger",
  cancelled: "neutral",
};

/** The POs still waiting for their goods (Inventory's KPI 「PO รอรับของ」): how many and what
 *  they are worth as ordered. */
export const waitingOrders = (orders: SupplyOrder[]) => {
  const waiting = orders.filter((o) => o.status === "ordered");
  return {
    count: waiting.length,
    value: waiting.reduce((a, o) => a + o.value, 0),
  };
};

type Line = { item: string; qty: string; price: string };
type Draft = { supplier: string; to: string; date: string; lines: Line[] };

/** 「สั่งซื้อและรับของ」 (Inventory 2026-12-13, the mockup's `invPO`): 「+ สร้างใบสั่งซื้อ」 (a
 *  credit PO: goods first, paid later) opens the PO form in place; 「+ ซื้อของ (จ่ายทันที)」 is
 *  Accounting's expense form (one item, paid). Under them every supply PO, newest first, with
 *  「รับของ」 (`ReceiveDialog`) and 「ยกเลิก」 while it waits. A receipt brings the stock in at
 *  the PO's prices and the bill into Accounting 「ค้างชำระ」, due after the seller's credit. */
export function InventoryOrders({
  ws,
  rows,
}: {
  ws: Workspace;
  rows: InventoryRow[];
}) {
  const { db, today } = ws;
  const orders = useMemo(() => supplyOrders(db), [db]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receiving, setReceiving] = useState<SupplyOrder | null>(null);
  const [cancelling, setCancelling] = useState<SupplyOrder | null>(null);
  const cancel = useSaveMutation("ยกเลิกไม่สำเร็จ");
  const items = rows.filter(
    (row) => row.item.group === "ingredient" || row.item.group === "material",
  );
  const start = () =>
    setDraft({
      supplier: live(suppliers(db.config))[0]?.name ?? "",
      to: centralPlace,
      date: today,
      lines: [{ item: "", qty: "", price: "" }],
    });
  return (
    <div className="flex flex-col gap-4">
      {draft ? (
        <OrderForm
          ws={ws}
          items={items}
          orders={orders}
          draft={draft}
          onChange={setDraft}
          onClose={() => setDraft(null)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            tone="success"
            icon={<Plus />}
            disabled={!ws.loaded}
            onClick={start}
          >
            สร้างใบสั่งซื้อ
          </Button>
          <Button
            icon={<Plus />}
            disabled={!ws.loaded}
            onClick={() =>
              ws.jot({
                kind: "expense",
                values: {
                  purpose: "project",
                  project: shopProject,
                  warehouse: centralPlace,
                },
              })
            }
          >
            ซื้อของ (จ่ายทันที)
          </Button>
          <Caption>
            ใบสั่งซื้อ = ซื้อเครดิต รับของแล้วค่อยจ่าย · จ่ายทันที = ซื้อตลาด /
            หน้าร้าน จ่ายเลย
          </Caption>
        </div>
      )}
      <DayCard aria-label="ใบสั่งซื้อ" title="ใบสั่งซื้อ">
        {orders.length ? (
          <StockTable
            columns={[
              "เลขที่",
              "วันที่",
              "ผู้ขาย",
              "ส่งที่",
              "รายการ",
              "มูลค่า",
              "สถานะ",
              "",
            ]}
            right={["มูลค่า"]}
          >
            {orders.map((o) => (
              <tr key={o.entry.id}>
                <Cell className="font-semibold whitespace-nowrap">
                  {o.number}
                </Cell>
                <Cell className="whitespace-nowrap">
                  {dateLabel(o.entry.date)}
                </Cell>
                <Cell>{o.supplier}</Cell>
                <Cell className="text-body-sm">
                  {placeName(db.config, o.to)}
                </Cell>
                <Cell className="text-body-sm">
                  {o.lines.map((l) => (
                    <span key={l.item} className="block">
                      {l.name} {qty(l.qty)} {l.unit}
                      {l.received !== null && l.received !== l.qty && (
                        <span className="text-danger">
                          {" "}
                          (รับ {qty(l.received)})
                        </span>
                      )}
                      {l.expiry && (
                        <Muted as="span" className="text-caption">
                          {" "}
                          · หมดอายุ {dateLabel(l.expiry)}
                        </Muted>
                      )}
                    </span>
                  ))}
                </Cell>
                <Cell right>
                  <span className="text-accent">{baht(o.value)}</span>
                </Cell>
                <Cell>
                  <Badge tone={statusTone[o.status]}>
                    {supplyStatuses[o.status]}
                  </Badge>
                  {o.receipt && (
                    <Muted as="span" className="block text-caption">
                      รับ {dateLabel(o.receipt.date)}
                      {o.due && ` · ครบกำหนดจ่าย ${dateLabel(o.due)}`}
                    </Muted>
                  )}
                </Cell>
                <Cell right className="py-0">
                  {o.status === "ordered" && (
                    <span className="inline-flex gap-2">
                      <Button
                        size="sm"
                        tone="success"
                        onClick={() => setReceiving(o)}
                      >
                        รับของ
                      </Button>
                      <Button
                        size="sm"
                        tone="danger"
                        onClick={() => {
                          cancel.setError("");
                          setCancelling(o);
                        }}
                      >
                        ยกเลิก
                      </Button>
                    </span>
                  )}
                </Cell>
              </tr>
            ))}
          </StockTable>
        ) : (
          <EmptyState text="ยังไม่มีใบสั่งซื้อ" />
        )}
        <Caption className="block px-5 py-3 max-md:px-4">
          รับของแล้ว: เพิ่มสต๊อกพร้อมวันหมดอายุ ปรับต้นทุนเฉลี่ย
          และตั้งค้างจ่ายให้ผู้ขาย (ดูที่หน้าบัญชี → ค้างชำระ)
        </Caption>
      </DayCard>
      {receiving && (
        <ReceiveDialog
          ws={ws}
          order={receiving}
          onClose={() => setReceiving(null)}
        />
      )}
      {cancelling && (
        <ConfirmDialog
          title={`ยกเลิก ${cancelling.number}?`}
          saving={cancel.saving}
          error={cancel.error}
          onClose={() => setCancelling(null)}
          onConfirm={async () => {
            const saved = await cancel.run(() =>
              mutate(
                latestDatabase(),
                ws.account,
                "entryEdit",
                {
                  targetId: cancelling.entry.id,
                  values: JSON.stringify({ cancelled: "1" }),
                },
                "",
                today,
              ),
            );
            if (!saved) return;
            ws.setToast(`ยกเลิกแล้ว: ${cancelling.number}`);
            setCancelling(null);
          }}
        >
          ใบสั่งซื้อนี้จะไม่ถูกนับเป็นของที่กำลังมา
        </ConfirmDialog>
      )}
    </div>
  );
}

/** The PO form in place (the mockup's): the seller, where it goes (the central warehouse or a
 *  point still selling or not started), the day; a line per item with what the company holds
 *  of it, the qty and the price a unit (prefilled with its last PO price, else its average
 *  cost), its total and a delete; 「+ เพิ่มรายการ」; the PO's total. `mutate` refuses no line,
 *  a negative and an item twice. */
function OrderForm({
  ws,
  items,
  orders,
  draft,
  onChange,
  onClose,
}: {
  ws: Workspace;
  items: InventoryRow[];
  orders: SupplyOrder[];
  draft: Draft;
  onChange: Dispatch<SetStateAction<Draft | null>>;
  onClose: () => void;
}) {
  const { db, today } = ws;
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const sellers = live(suppliers(db.config));
  const credit = sellers.find((s) => s.name === draft.supplier)?.creditDays;
  const places = placesOf(db.config).filter((place) => {
    const pt = pointOf(db.config, place);
    return !pt?.to || pt.to >= draft.date;
  });
  /** The price of `item` on its latest PO, else its average cost. */
  const lastPrice = (item: string) =>
    orders
      .filter((o) => o.status !== "cancelled")
      .flatMap((o) => o.lines)
      .find((l) => l.item === item)?.price ??
    items.find((row) => row.item.id === item)?.unitCost ??
    null;
  // Updates from the latest draft: a list closing late must not undo a keystroke.
  const update = (change: (was: Draft) => Partial<Draft>) => {
    setError("");
    onChange((was) => was && { ...was, ...change(was) });
  };
  const set = (change: Partial<Draft>) => update(() => change);
  const setLine = (at: number, change: Partial<Line>) =>
    update((was) => ({
      lines: was.lines.map((line, i) =>
        i === at ? { ...line, ...change } : line,
      ),
    }));
  const total = draft.lines.reduce(
    (a, l) => a + (Number(l.qty) || 0) * (Number(l.price) || 0),
    0,
  );
  const save = async () => {
    const saved = await run(() =>
      mutate(
        latestDatabase(),
        ws.account,
        "supplyOrder",
        {
          supplier: draft.supplier,
          to: draft.to,
          lines: JSON.stringify(draft.lines),
        },
        "",
        draft.date,
      ),
    );
    if (!saved) return;
    onClose();
    ws.setToast(
      `บันทึก ${saved.entries.at(-1)?.values.orderNumber ?? "ใบสั่งซื้อ"} แล้ว · รอรับของ`,
    );
  };
  return (
    <Panel aria-label="ใบสั่งซื้อใหม่" className="flex flex-col gap-4">
      <h2 className="m-0 text-h3">ใบสั่งซื้อใหม่</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] items-end gap-4">
        <FormField as="div" label="ผู้ขาย">
          <Select
            aria-label="ผู้ขาย"
            value={draft.supplier}
            options={sellers.map((s) => ({ value: s.name }))}
            onChange={(supplier) => set({ supplier })}
          />
        </FormField>
        <FormField as="div" label="ส่งของที่">
          <Select
            aria-label="ส่งของที่"
            value={draft.to}
            options={places.map((value) => ({
              value,
              label: placeName(db.config, value),
            }))}
            onChange={(to) => set({ to })}
          />
        </FormField>
        <FormField as="div" label="วันที่สั่ง">
          <DatePicker
            aria-label="วันที่สั่ง"
            title="วันที่สั่ง"
            max={today}
            value={draft.date}
            onChange={(date) => set({ date })}
          />
        </FormField>
        <Caption className="pb-3">
          {credit ? `เครดิต ${credit} วัน` : "ไม่มีเครดิต (ครบกำหนดวันที่รับ)"}{" "}
          · รับของแล้วจะตั้งค้างจ่ายในหน้าบัญชี
        </Caption>
      </div>
      <StockTable
        paginate={false}
        columns={[
          "รายการ",
          "คงเหลือทั้งบริษัท",
          "จำนวน",
          "ราคาต่อหน่วย",
          "รวม",
          "",
        ]}
        right={["คงเหลือทั้งบริษัท", "จำนวน", "ราคาต่อหน่วย", "รวม"]}
      >
        {draft.lines.map((line, at) => {
          const row = items.find((r) => r.item.id === line.item);
          const last = line.item ? lastPrice(line.item) : null;
          return (
            <tr key={at}>
              <Cell className="min-w-48">
                <Select
                  aria-label={`รายการ แถว ${at + 1}`}
                  placeholder="เลือกรายการ"
                  value={line.item}
                  options={items
                    .filter((r) => !r.item.removed)
                    .map((r) => ({
                      value: r.item.id,
                      label: [r.item.code, r.item.name]
                        .filter(Boolean)
                        .join(" "),
                    }))}
                  onChange={(item) => {
                    const price = lastPrice(item);
                    setLine(at, {
                      item,
                      ...(!line.price &&
                        price !== null && {
                          price: String(+price.toFixed(2)),
                        }),
                    });
                  }}
                />
              </Cell>
              <Cell right>
                {row ? `${qty(row.total)} ${row.item.unit}` : "—"}
              </Cell>
              <Cell right>
                <span className="inline-flex items-center gap-2">
                  <Input
                    aria-label={`จำนวน แถว ${at + 1}`}
                    inputMode="decimal"
                    className="w-24 text-right"
                    value={line.qty}
                    onChange={(e) => setLine(at, { qty: e.target.value })}
                  />
                  {row?.item.unit}
                </span>
              </Cell>
              <Cell right>
                <Input
                  aria-label={`ราคาต่อหน่วย แถว ${at + 1}`}
                  inputMode="decimal"
                  className="w-28 text-right"
                  value={line.price}
                  onChange={(e) => setLine(at, { price: e.target.value })}
                />
                {last !== null && (
                  <Muted as="span" className="block text-caption">
                    ล่าสุด {baht(last)}
                  </Muted>
                )}
              </Cell>
              <Cell right>
                {baht((Number(line.qty) || 0) * (Number(line.price) || 0))}
              </Cell>
              <Cell right className="py-0">
                {draft.lines.length > 1 && (
                  <IconButton
                    label={`ลบแถว ${at + 1}`}
                    tone="danger"
                    icon={<X size={16} />}
                    onClick={() =>
                      update((was) => ({
                        lines: was.lines.filter((_, i) => i !== at),
                      }))
                    }
                  />
                )}
              </Cell>
            </tr>
          );
        })}
      </StockTable>
      <Button
        variant="text"
        className="self-start"
        icon={<Plus />}
        onClick={() =>
          update((was) => ({
            lines: [...was.lines, { item: "", qty: "", price: "" }],
          }))
        }
      >
        เพิ่มรายการ
      </Button>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-3">
        {error && (
          <span role="alert" className="mr-auto text-body-sm text-danger">
            {error}
          </span>
        )}
        <span className="mr-auto text-body">
          รวม <strong className="text-accent">{baht(total)}</strong>
        </span>
        <Button disabled={saving} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button
          variant="primary"
          tone="success"
          disabled={saving}
          icon={saving ? <Spinner /> : undefined}
          onClick={save}
        >
          {saving ? "กำลังบันทึก…" : "บันทึกใบสั่งซื้อ"}
        </Button>
      </div>
    </Panel>
  );
}

/** 「รับของ」 of a supply PO (the mockup's `receivePO`): the qty that came in of each line (its
 *  qty ordered to start), an expiry date if it has one, the seller's invoice number; received
 *  today. `mutate` refuses a qty above the order, all zero (cancel instead) and an expiry not
 *  after today. One receipt closes the PO (รับครบ or รับไม่ครบ). */
export function ReceiveDialog({
  ws,
  order,
  onClose,
}: {
  ws: Workspace;
  order: SupplyOrder;
  onClose: () => void;
}) {
  const [lines, setLines] = useState(() =>
    order.lines.map((l) => ({ item: l.item, qty: String(l.qty), expiry: "" })),
  );
  const [invoice, setInvoice] = useState("");
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const setLine = (at: number, change: Partial<(typeof lines)[number]>) => {
    setError("");
    setLines(lines.map((l, i) => (i === at ? { ...l, ...change } : l)));
  };
  const save = async () => {
    const saved = await run(() =>
      mutate(
        latestDatabase(),
        ws.account,
        "supplyReceive",
        {
          orderId: order.entry.id,
          lines: JSON.stringify(lines),
          invoiceNumber: invoice,
        },
        "",
        ws.today,
      ),
    );
    if (!saved) return;
    onClose();
    const done = supplyOrders(saved).find((o) => o.entry.id === order.entry.id);
    ws.setToast(
      done?.status === "received"
        ? `รับครบแล้ว · ตั้งค้างจ่าย ${baht(done.receivedValue)}`
        : "รับไม่ครบ · บันทึกแล้ว",
    );
  };
  return (
    <Dialog
      size="sm"
      title={`รับของ ${order.number} · ${order.supplier}`}
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <Caption>ส่งที่ {placeName(ws.db.config, order.to)}</Caption>
          {order.lines.map((l, at) => (
            <div
              key={l.item}
              className="grid grid-cols-2 gap-4 max-md:grid-cols-1"
            >
              <FormField label={`${l.name} · สั่ง ${qty(l.qty)} ${l.unit}`}>
                <Input
                  aria-label={`รับจริง ${l.name}`}
                  inputMode="decimal"
                  value={lines[at].qty}
                  onChange={(e) => setLine(at, { qty: e.target.value })}
                />
              </FormField>
              <FormField as="div" label={`วันหมดอายุ ${l.name}`}>
                <DatePicker
                  aria-label={`วันหมดอายุ ${l.name}`}
                  title={`วันหมดอายุ ${l.name}`}
                  placeholder="ถ้ามี"
                  clearable
                  min={shiftDays(ws.today, 1)}
                  value={lines[at].expiry}
                  onChange={(expiry) => setLine(at, { expiry })}
                />
              </FormField>
            </div>
          ))}
          <FormField label="เลขที่ Invoice ผู้ขาย">
            <Input
              aria-label="เลขที่ Invoice ผู้ขาย"
              placeholder="ถ้ามี"
              value={invoice}
              onChange={(e) => setInvoice(e.target.value)}
            />
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "ยืนยันรับ"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
