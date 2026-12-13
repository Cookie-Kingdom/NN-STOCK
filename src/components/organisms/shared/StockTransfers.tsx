"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Caption, Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { FormError } from "@/components/molecules/FormError";
import { FormField } from "@/components/molecules/FormField";
import { Notice } from "@/components/molecules/Notice";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { codeOf } from "@/components/organisms/owner/inventoryParts";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty as fmt, thaiDay } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  centralPlace,
  endedLeftovers,
  inventoryOverview,
  meatTypeOf,
  mutate,
  placeName,
  pointOf,
  pointOpen,
  scopePoints,
  transferStatus,
  transferStatuses,
  transfers,
  type Entry,
  type InventoryRow,
  type SaleScope,
  type TransferStatus,
} from "@/lib/store";

const statusTone: Record<TransferStatus, "warning" | "success" | "danger"> = {
  wait: "warning",
  ok: "success",
  bad: "danger",
};
const none = <Muted as="span">—</Muted>;

/** The scope of a project's Stock page: one point, or the project's points. */
export const stockScope = (project?: string, point?: string): SaleScope =>
  point ? { point } : { project };

/** 「จัดสรรและรับสินค้า」 of a project's Stock (mockup, 2026-12-13). The Owner allocates from
 *  the central warehouse to an open or future point of the scope (a confirmed `transfer`,
 *  numbered MV-); 「ของที่ส่งมา」 lists every confirmed move to the scope's points with its
 *  state (`transferStatus`) and 「ยืนยันรับ」 while it waits (the receipt form; the Owner's is
 *  the point's, `asBranch`); 「คงเหลือ」 what each place holds now with its cost (branches see
 *  cost too), a booth past its last day tagged 「บูธจบแล้ว」. */
export function StockTransfers({
  ws,
  project,
  point,
}: {
  ws: Workspace;
  project?: string;
  point?: string;
}) {
  const { db, account, today } = ws;
  const owner = account.role === "owner";
  const ids = scopePoints(db.config, stockScope(project, point)) ?? [];
  const places = owner ? [centralPlace, ...ids] : ids;
  const rows = useMemo(() => inventoryOverview(db, today), [db, today]);
  const leftovers = endedLeftovers(db, today, stockScope(project, point));

  const sent = transfers(db)
    .filter((e) => ids.includes(e.values.to))
    .sort((a, b) =>
      (b.values.transferNumber ?? "").localeCompare(
        a.values.transferNumber ?? "",
      ),
    );
  const held = rows.flatMap((row) =>
    row.places
      .filter((at) => places.includes(at.place) && Math.abs(at.balance) > 1e-9)
      .map((at) => ({ row, place: at.place, qty: at.balance })),
  );
  held.sort((a, b) => places.indexOf(a.place) - places.indexOf(b.place));

  return (
    <div className="flex flex-col gap-4">
      {owner && <Allocate ws={ws} ids={ids} rows={rows} />}

      <DayCard
        aria-label="ของที่ส่งมา"
        title="ของที่ส่งมา"
        aside={<Caption>{sent.length} รายการ</Caption>}
      >
        <StockTable
          columns={[
            "เลขที่",
            "วันที่ส่ง",
            "จาก → ไป",
            "รายการ",
            "ส่ง",
            "รับจริง",
            "สถานะ",
            "",
          ]}
          right={["ส่ง", "รับจริง"]}
          wideOnly={["วันที่ส่ง", "จาก → ไป"]}
        >
          {sent.length === 0 && (
            <tr>
              <Cell
                colSpan={8}
                className="py-6 text-center text-text-secondary"
              >
                ไม่มีรายการ
              </Cell>
            </tr>
          )}
          {sent.map((e) => {
            const state = transferStatus(db, e);
            const unit = unitOf(db, rows, e);
            return (
              <tr key={e.id} data-status={state.status}>
                <Cell className="font-mono whitespace-nowrap text-accent">
                  {e.values.transferNumber || none}
                </Cell>
                <Cell className="whitespace-nowrap max-md:hidden">
                  {thaiDay(e.date)}
                </Cell>
                <Cell className="max-md:hidden">
                  {placeName(db.config, e.values.from || centralPlace)} →{" "}
                  {placeName(db.config, e.values.to)}
                </Cell>
                <Cell className="font-semibold">{itemOf(e) || none}</Cell>
                <Cell right>
                  {fmt(state.sent)} {unit}
                </Cell>
                <Cell right>
                  {state.received === null ? none : fmt(state.received)}
                </Cell>
                <Cell>
                  <Badge tone={statusTone[state.status]}>
                    {transferStatuses[state.status]}
                  </Badge>
                  {state.reason && (
                    <Caption className="mt-1 block">{state.reason}</Caption>
                  )}
                </Cell>
                <Cell className="w-px">
                  {state.status === "wait" && (
                    <Button
                      size="sm"
                      variant="primary"
                      tone="success"
                      disabled={!ws.loaded}
                      onClick={() =>
                        ws.jot({
                          kind: "transferReceive",
                          values: { transferId: e.id },
                          // The Owner receives for the point (T12: Owner · แทน).
                          ...(owner && { asBranch: e.values.to }),
                        })
                      }
                    >
                      ยืนยันรับ
                    </Button>
                  )}
                </Cell>
              </tr>
            );
          })}
        </StockTable>
      </DayCard>

      {leftovers.length > 0 && (
        <Notice tone="warning" className="my-0">
          บูธจบแล้วแต่ยังมีของเหลือ:{" "}
          {leftovers
            .map((left) => `${left.point.name} ${left.items.length} รายการ`)
            .join(" · ")}
        </Notice>
      )}

      <DayCard
        aria-label="คงเหลือ"
        title="คงเหลือ"
        aside={<Caption>{held.length} รายการ</Caption>}
      >
        <StockTable
          columns={[
            "จุดเก็บ",
            "รหัส",
            "รายการ",
            "จำนวน",
            "ต้นทุน/หน่วย",
            "มูลค่า",
          ]}
          right={["จำนวน", "ต้นทุน/หน่วย", "มูลค่า"]}
          wideOnly={["รหัส", "ต้นทุน/หน่วย"]}
        >
          {held.length === 0 && (
            <tr>
              <Cell
                colSpan={6}
                className="py-6 text-center text-text-secondary"
              >
                ยังไม่มีของคงเหลือ
              </Cell>
            </tr>
          )}
          {held.map(({ row, place, qty }) => {
            const pt = pointOf(db.config, place);
            const ended = !!pt?.to && pt.to < today;
            return (
              <tr key={`${place} ${row.item.id}`}>
                <Cell>
                  {placeName(db.config, place)}
                  {ended && (
                    <Badge tone="warning" className="ml-1.5 py-0">
                      บูธจบแล้ว
                    </Badge>
                  )}
                </Cell>
                <Cell className="font-mono whitespace-nowrap text-accent max-md:hidden">
                  {codeOf(db, row.item) || none}
                </Cell>
                <Cell className="font-semibold">{row.item.name}</Cell>
                <Cell right tone={qty < 0 ? "danger" : undefined}>
                  {fmt(qty)} {row.item.unit}
                </Cell>
                <Cell right className="max-md:hidden">
                  {row.unitCost === null ? none : baht(row.unitCost)}
                </Cell>
                <Cell right>
                  {row.unitCost === null ? none : baht(qty * row.unitCost)}
                </Cell>
              </tr>
            );
          })}
        </StockTable>
      </DayCard>
      <Caption>
        ของระหว่างทางยังไม่นับเป็นสต๊อกปลายทาง จนกว่าจะยืนยันจำนวนรับจริง
      </Caption>
    </div>
  );
}

/** The name a move goes by. */
const itemOf = (e: Entry) =>
  e.values.itemName || e.values.item || e.values.meatType || "";

/** The unit of what a move carries: meat (by kind, or on a PO รมควัน) its kind's, an item
 *  its own. */
function unitOf(db: Workspace["db"], rows: InventoryRow[], e: Entry) {
  const meat =
    e.values.meatType ||
    (e.lotId && meatTypeOf(db.lots.find((lot) => lot.id === e.lotId)));
  const row = rows.find((r) =>
    meat ? r.item.id === meat : !!e.values.sku && r.item.code === e.values.sku,
  );
  return row?.item.unit ?? (meat ? "กก." : "");
}

/** 「จัดสรรสินค้าไปสาขา / บูธ」: from what the central warehouse holds to an open or future
 *  point of the scope, a quantity no more than is held. Saves a confirmed `transfer` and
 *  clears. */
function Allocate({
  ws,
  ids,
  rows,
}: {
  ws: Workspace;
  ids: string[];
  rows: InventoryRow[];
}) {
  const { db, account, today } = ws;
  const sources = rows.filter(
    (row) =>
      (row.places.find((at) => at.place === centralPlace)?.balance ?? 0) > 0,
  );
  const dests = ids
    .map((id) => pointOf(db.config, id))
    .filter(
      (pt) => !!pt && (pointOpen(pt, today) || (!!pt.from && pt.from > today)),
    );
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const { error, setError, run, saving } = useSaveMutation("จัดสรรไม่สำเร็จ");
  const source = sources.find((row) => row.item.id === from);
  const target = dests.find((pt) => pt?.id === to);
  const heldAt = (row: InventoryRow) =>
    row.places.find((at) => at.place === centralPlace)?.balance ?? 0;

  const send = async () => {
    setError("");
    const n = Number(amount);
    if (!source || !target) return setError("เลือกต้นทางและปลายทาง");
    if (!(n > 0)) return setError("ใส่จำนวนที่จะส่ง");
    if (n > heldAt(source) + 1e-9)
      return setError(
        `ส่งได้ไม่เกิน ${fmt(heldAt(source))} ${source.item.unit}`,
      );
    const meat = source.item.group === "meat" || source.item.group === "cooked";
    const next = await run(() =>
      mutate(
        latestDatabase(),
        account,
        "transfer",
        {
          item: source.item.name,
          ...(meat && { meatType: source.item.id }),
          from: centralPlace,
          to: target.id,
          qty: amount.trim(),
        },
        "",
        today,
      ),
    );
    if (!next) return;
    ws.setToast(
      `จัดสรรแล้ว · ${next.entries.at(-1)?.values.transferNumber ?? ""} รอ${target.name}ยืนยันรับ`,
    );
    setFrom("");
    setTo("");
    setAmount("");
  };

  return (
    <Panel
      aria-label="จัดสรรสินค้าไปสาขา / บูธ"
      className="flex flex-col gap-3"
    >
      <h2 className="m-0 text-h3">จัดสรรสินค้าไปสาขา / บูธ</h2>
      {dests.length === 0 ? (
        <Caption>ไม่มีจุดขายที่เปิดอยู่หรือกำลังจะเปิดให้ส่งของไป</Caption>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <FormField label="จาก" className="m-0 min-w-72 flex-[2]">
            <Select
              placeholder={sources.length ? "เลือกรายการ" : "คลังกลางไม่มีของ"}
              value={from}
              onChange={setFrom}
              options={sources.map((row) => ({
                value: row.item.id,
                label: `${placeName(db.config, centralPlace)} · ${row.item.name}`,
                hint: `${fmt(heldAt(row))} ${row.item.unit}`,
              }))}
            />
          </FormField>
          <FormField label="ไป" className="m-0 min-w-48 flex-1">
            <Select
              placeholder="เลือกจุดขาย"
              value={to}
              onChange={setTo}
              options={dests.map((pt) => ({ value: pt!.id, label: pt!.name }))}
            />
          </FormField>
          <FormField
            label={`จำนวน${source ? ` (${source.item.unit})` : ""}`}
            className="m-0 w-36"
          >
            <Input
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </FormField>
          <Button
            variant="primary"
            disabled={saving || !ws.loaded}
            onClick={() => void send()}
          >
            จัดสรร
          </Button>
        </div>
      )}
      <FormError error={error} />
    </Panel>
  );
}
