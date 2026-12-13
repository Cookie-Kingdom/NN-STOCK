"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Panel } from "@/components/atoms/Panel";
import { Select } from "@/components/atoms/Select";
import { Caption, Muted } from "@/components/atoms/Text";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { FormError } from "@/components/molecules/FormError";
import { FormField } from "@/components/molecules/FormField";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { jottedAt } from "@/components/organisms/shared/noteText";
import { stockScope } from "@/components/organisms/shared/StockTransfers";
import { editEntry } from "@/components/organisms/shared/useEntryActions";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, qty as fmt, thaiDay } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  centralPlace,
  confirmCount,
  confirmedAdjusts,
  countLines,
  countReasons,
  countStatuses,
  inventoryOverview,
  mutate,
  otherCountReason,
  placeName,
  pointOf,
  scopePoints,
  type CountLine,
  type Database,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type Draft = { qty: string; damaged: string; reason: string; note: string };
const blank: Draft = { qty: "", damaged: "", reason: "", note: "" };
const none = <Muted as="span">—</Muted>;
/** A difference: its sign shown, red below zero. */
const signed = (n: number, text = fmt(n)) => `${n > 1e-9 ? "+" : ""}${text}`;
const diffTone = (n: number) =>
  n < -1e-9 ? "text-danger" : n > 1e-9 ? "text-accent" : undefined;

/** 「นับสต๊อก」 of a project's Stock (mockup, 2026-12-13). The place counted (the Owner: the
 *  central warehouse or a point of the scope, counting for it; a point's account: its own),
 *  the day counted and who counts; one row per item the place holds (or one sent back for a
 *  recount): the system's figure, what was counted good and damaged, the difference and its
 *  value at the item's cost, the reason (`countReasons`, 「อื่น ๆ」 with a note). Saving jots a
 *  `stockCount` per counted row and clears; nothing changes the balance until the Owner
 *  「ยืนยันปรับ」 (`confirmCount`, by the difference) or sends it back, 「ให้นับใหม่」 (an edit
 *  filling `recountNote`); the point counts again with a new count. Under it: the differences
 *  waiting (pending and recount) and the confirmed adjustments. */
export function StockCount({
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
  const own = account.branch ?? "";
  const places = owner ? [centralPlace, ...ids] : [own];
  const [picked, setPlace] = useState(point || ids[0] || centralPlace);
  const place = places.includes(picked) ? picked : places[0];
  const [date, setDate] = useState(today);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const { error, setError, run, saving } = useSaveMutation(
    "บันทึกผลนับไม่สำเร็จ",
  );
  const [asking, setAsking] = useState<CountLine | null>(null);
  const [why, setWhy] = useState("");
  const decide = useSaveMutation("บันทึกไม่สำเร็จ");

  const stock = useMemo(() => inventoryOverview(db, date), [db, date]);
  const lines = countLines(db).filter((l) => places.includes(l.place));
  const adjusts = confirmedAdjusts(db).filter((a) => places.includes(a.place));
  const unitOf = (item: string) =>
    stock.find((r) => r.item.id === item)?.item.unit ?? "";
  const recount = new Set(
    lines
      .filter((l) => l.place === place && l.status === "recount")
      .map((l) => l.item),
  );
  const items = stock
    .map((row) => ({
      row,
      system: row.places.find((at) => at.place === place)?.balance ?? 0,
    }))
    .filter(
      ({ row, system }) => Math.abs(system) > 1e-9 || recount.has(row.item.id),
    );

  const draftOf = (item: string) => drafts[item] ?? blank;
  const set = (item: string, key: keyof Draft, value: string) =>
    setDrafts((last) => ({
      ...last,
      [item]: { ...(last[item] ?? blank), [key]: value },
    }));
  const counted = items
    .map((it) => ({ ...it, draft: draftOf(it.row.item.id) }))
    .filter((it) => it.draft.qty.trim() !== "");
  const diffOf = (system: number, d: Draft) =>
    Math.round((Number(d.qty) - system) * 1e9) / 1e9;
  const flagged = counted.filter(
    ({ system, draft }) =>
      diffOf(system, draft) !== 0 || Number(draft.damaged) > 0,
  );
  const total = counted.reduce(
    (sum, { row, system, draft }) =>
      sum + (row.unitCost ?? 0) * (diffOf(system, draft) || 0),
    0,
  );

  const pickPlace = (next: string) => {
    setPlace(next);
    setDrafts({});
    setError("");
  };
  const save = async () => {
    setError("");
    if (!counted.length) return setError("ยังไม่ได้ใส่ยอดนับ");
    const next = await run(() =>
      counted.reduce((last: Database, { row, draft }) => {
        try {
          return mutate(
            last,
            account,
            "stockCount",
            {
              ...(owner && { place }),
              item: row.item.id,
              qty: draft.qty.trim(),
              damaged: draft.damaged.trim(),
              reason: draft.reason,
              note: draft.note.trim(),
            },
            "",
            date,
          );
        } catch (caught) {
          // Which row was refused, then why.
          throw new Error(
            `${row.item.name}: ${caught instanceof Error ? caught.message : caught}`,
          );
        }
      }, latestDatabase()),
    );
    if (!next) return;
    ws.setToast(
      flagged.length
        ? `บันทึกแล้ว · ${flagged.length} รายการรอ Owner ยืนยัน`
        : "บันทึกแล้ว · ตรงระบบทุกรายการ",
    );
    setDrafts({});
  };
  const confirm = async (line: CountLine) => {
    const next = await decide.run(() =>
      confirmCount(latestDatabase(), account, line.entry.id),
    );
    if (next) ws.setToast(`ปรับยอดแล้ว: ${line.itemName}`);
  };
  const sendBack = async () => {
    if (!asking) return;
    if (!why.trim()) return decide.setError("ใส่เหตุผล");
    const next = await decide.run(() =>
      editEntry(latestDatabase(), account, asking.entry.id, {
        recountNote: why.trim(),
      }),
    );
    if (!next) return;
    ws.setToast(`ส่งกลับให้นับใหม่: ${asking.itemName}`);
    setAsking(null);
    setWhy("");
  };

  const waiting = lines.filter(
    (l) => l.status === "pending" || l.status === "recount",
  );
  const counter = owner
    ? pointOf(db.config, place)
      ? `Owner · แทน ${placeName(db.config, place)}`
      : "Owner"
    : account.name;

  return (
    <div className="flex flex-col gap-4">
      <Panel aria-label="นับสต๊อก" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <FormField
            as={places.length > 1 ? "label" : "div"}
            label="จุดเก็บที่นับ"
            className="m-0 min-w-56 flex-1"
          >
            {places.length > 1 ? (
              <Select
                value={place}
                onChange={pickPlace}
                options={places.map((p) => ({
                  value: p,
                  label: placeName(db.config, p),
                }))}
              />
            ) : (
              <b className="flex min-h-11 items-center font-medium">
                {placeName(db.config, place)}
              </b>
            )}
          </FormField>
          <FormField label="วันที่นับจริง" className="m-0 min-w-48 flex-1">
            <DatePicker
              title="วันที่นับจริง"
              max={today}
              value={date}
              onChange={setDate}
            />
          </FormField>
          <FormField as="div" label="ผู้นับ" className="m-0 min-w-48 flex-1">
            <b className="flex min-h-11 items-center font-medium">{counter}</b>
          </FormField>
        </div>

        <StockTable
          paginate={false}
          columns={[
            "รายการ",
            "ยอดตามระบบ",
            "นับได้ (ของดี)",
            "เสียหาย",
            "ส่วนต่าง",
            "มูลค่าส่วนต่าง",
            "เหตุผล",
          ]}
          right={[
            "ยอดตามระบบ",
            "นับได้ (ของดี)",
            "เสียหาย",
            "ส่วนต่าง",
            "มูลค่าส่วนต่าง",
          ]}
        >
          {items.length === 0 && (
            <tr>
              <Cell
                colSpan={7}
                className="py-6 text-center text-text-secondary"
              >
                จุดเก็บนี้ไม่มีรายการ
              </Cell>
            </tr>
          )}
          {items.map(({ row, system }) => {
            const id = row.item.id;
            const d = draftOf(id);
            const has = d.qty.trim() !== "";
            const diff = has ? diffOf(system, d) : null;
            return (
              <tr key={id} data-item={id}>
                <Cell>
                  <span className="font-semibold">{row.item.name}</span>
                  {recount.has(id) && (
                    <Badge tone="danger" className="ml-1.5 py-0">
                      ให้นับใหม่
                    </Badge>
                  )}
                  <Caption className="block">
                    {[
                      row.item.code,
                      row.item.unit,
                      `ต้นทุน ${row.unitCost === null ? "ยังไม่มี" : baht(row.unitCost)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Caption>
                </Cell>
                <Cell right>{fmt(system)}</Cell>
                <Cell right>
                  <Input
                    variant="table"
                    inputMode="decimal"
                    aria-label={`นับได้ ${row.item.name}`}
                    placeholder="ยังไม่นับ"
                    className="w-28"
                    value={d.qty}
                    onChange={(e) => set(id, "qty", e.target.value)}
                  />
                </Cell>
                <Cell right>
                  <Input
                    variant="table"
                    inputMode="decimal"
                    aria-label={`เสียหาย ${row.item.name}`}
                    placeholder="0"
                    className="w-24"
                    value={d.damaged}
                    onChange={(e) => set(id, "damaged", e.target.value)}
                  />
                </Cell>
                <Cell right className={cn(diff !== null && diffTone(diff))}>
                  {diff === null || Number.isNaN(diff) ? none : signed(diff)}
                </Cell>
                <Cell right className={cn(diff !== null && diffTone(diff))}>
                  {diff === null || Number.isNaN(diff) || row.unitCost === null
                    ? none
                    : signed(diff, baht(diff * row.unitCost))}
                </Cell>
                <Cell>
                  <div className="flex min-w-56 flex-col gap-1.5">
                    <Select
                      variant="table"
                      aria-label={`เหตุผล ${row.item.name}`}
                      placeholder="— ไม่มีส่วนต่าง —"
                      value={d.reason}
                      onChange={(value) => set(id, "reason", value)}
                      options={[
                        { value: "", label: "— ไม่มีส่วนต่าง —" },
                        ...countReasons.map((r) => ({ value: r })),
                      ]}
                    />
                    <Input
                      variant="table"
                      aria-label={`รายละเอียด ${row.item.name}`}
                      placeholder={
                        d.reason === otherCountReason
                          ? "ต้องใส่รายละเอียด"
                          : "รายละเอียด / หลักฐาน"
                      }
                      value={d.note}
                      onChange={(e) => set(id, "note", e.target.value)}
                    />
                  </div>
                </Cell>
              </tr>
            );
          })}
        </StockTable>

        <FormError error={error} />
        <div className="flex flex-wrap items-center justify-end gap-3">
          {counted.length > 0 && (
            <Caption className="mr-auto" aria-live="polite">
              นับแล้ว {counted.length} รายการ · มีส่วนต่าง {flagged.length} ·
              มูลค่ารวม {signed(total, baht(total))}
            </Caption>
          )}
          <Button
            variant="primary"
            tone="success"
            disabled={saving || !ws.loaded || items.length === 0}
            onClick={() => void save()}
          >
            {owner ? "บันทึกผลนับ" : "ส่งผลนับให้ Owner ตรวจ"}
          </Button>
        </div>
        <Caption>
          ส่วนต่าง = นับได้ − ยอดตามระบบ · ยอดยังไม่ถูกปรับจนกว่า Owner ยืนยัน
          และปรับด้วยส่วนต่าง ไม่เขียนทับยอดเดิม
        </Caption>
      </Panel>

      <DayCard
        aria-label="ส่วนต่างที่รอตรวจ"
        title="ส่วนต่างที่รอตรวจ"
        tone={waiting.length ? "warning" : "ok"}
        aside={<Caption>{waiting.length} รายการ</Caption>}
      >
        {!asking && decide.error && (
          <div className="px-5 pt-3 max-md:px-4">
            <FormError error={decide.error} />
          </div>
        )}
        <StockTable
          columns={[
            "วันที่นับ",
            "จุดเก็บ",
            "รายการ",
            "ระบบ → นับได้",
            "ส่วนต่าง",
            "มูลค่า",
            "เหตุผล",
            "ผู้นับ",
            "สถานะ",
            "",
          ]}
          right={["ระบบ → นับได้", "ส่วนต่าง", "มูลค่า"]}
          wideOnly={["จุดเก็บ", "ผู้นับ"]}
        >
          {waiting.length === 0 && (
            <tr>
              <Cell
                colSpan={10}
                className="py-6 text-center text-text-secondary"
              >
                ไม่มีส่วนต่างที่รอตรวจ
              </Cell>
            </tr>
          )}
          {waiting.map((l) => (
            <tr key={l.entry.id} data-status={l.status}>
              <Cell className="whitespace-nowrap">{thaiDay(l.entry.date)}</Cell>
              <Cell className="max-md:hidden">
                {placeName(db.config, l.place)}
              </Cell>
              <Cell className="font-semibold">{l.itemName}</Cell>
              <Cell right>
                {fmt(l.before)} → {fmt(l.qty)}
                {l.damaged > 0 && (
                  <Caption className="block font-normal">
                    เสียหาย {fmt(l.damaged)}
                  </Caption>
                )}
              </Cell>
              <Cell right className={diffTone(l.diff)}>
                {signed(l.diff)} {unitOf(l.item)}
              </Cell>
              <Cell right className={diffTone(l.diff)}>
                {l.value === null ? none : signed(l.value, baht(l.value))}
              </Cell>
              <Cell>
                {l.reason || none}
                {l.note && <Caption className="block">{l.note}</Caption>}
                {l.recountNote && (
                  <Caption className="block text-danger">
                    Owner: {l.recountNote}
                  </Caption>
                )}
              </Cell>
              <Cell className="max-md:hidden">{l.who}</Cell>
              <Cell>
                <Badge tone={l.status === "recount" ? "danger" : "warning"}>
                  {countStatuses[l.status]}
                </Badge>
              </Cell>
              <Cell className="w-px">
                {owner && l.status === "pending" && (
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      tone="danger"
                      disabled={decide.saving || !ws.loaded}
                      onClick={() => {
                        decide.setError("");
                        setWhy("");
                        setAsking(l);
                      }}
                    >
                      ให้นับใหม่
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      tone="success"
                      disabled={decide.saving || !ws.loaded}
                      onClick={() => void confirm(l)}
                    >
                      ยืนยันปรับ
                    </Button>
                  </div>
                )}
              </Cell>
            </tr>
          ))}
        </StockTable>
      </DayCard>

      <DayCard
        aria-label="รายการปรับยอดที่ยืนยันแล้ว"
        title="รายการปรับยอดที่ยืนยันแล้ว"
        aside={<Caption>{adjusts.length} รายการ</Caption>}
      >
        <StockTable
          columns={[
            "วันที่นับ",
            "จุดเก็บ",
            "รายการ",
            "ปรับ",
            "มูลค่า",
            "เหตุผล",
            "ผู้นับ",
            "ผู้ยืนยัน · เวลา",
          ]}
          right={["ปรับ", "มูลค่า"]}
          wideOnly={["จุดเก็บ", "ผู้นับ"]}
        >
          {adjusts.length === 0 && (
            <tr>
              <Cell
                colSpan={8}
                className="py-6 text-center text-text-secondary"
              >
                ยังไม่มีรายการปรับ
              </Cell>
            </tr>
          )}
          {adjusts.map((a) => (
            <tr key={a.entry.id}>
              <Cell className="whitespace-nowrap">{thaiDay(a.entry.date)}</Cell>
              <Cell className="max-md:hidden">
                {placeName(db.config, a.place)}
              </Cell>
              <Cell className="font-semibold">{a.itemName || a.item}</Cell>
              <Cell right className={diffTone(a.qty)}>
                {signed(a.qty)} {unitOf(a.item)}
              </Cell>
              <Cell right className={diffTone(a.qty)}>
                {a.value === null ? none : signed(a.value, baht(a.value))}
              </Cell>
              <Cell>{a.reason || none}</Cell>
              <Cell className="max-md:hidden">{a.countedBy || none}</Cell>
              <Cell>
                Owner
                <Caption className="block">{jottedAt(a.confirmedAt)}</Caption>
              </Cell>
            </tr>
          ))}
        </StockTable>
      </DayCard>

      {asking && (
        <ConfirmDialog
          title="ให้นับใหม่"
          saving={decide.saving}
          error={decide.error}
          onConfirm={() => void sendBack()}
          onClose={() => {
            setAsking(null);
            decide.setError("");
          }}
          field={
            <FormField label="เหตุผล">
              <Input
                data-autofocus
                value={why}
                onChange={(e) => {
                  decide.setError("");
                  setWhy(e.target.value);
                }}
              />
            </FormField>
          }
        >
          {asking.itemName} · {placeName(db.config, asking.place)} · ระบบ{" "}
          {fmt(asking.before)} → นับได้ {fmt(asking.qty)} · ส่งกลับให้
          {placeName(db.config, asking.place)}นับใหม่
        </ConfirmDialog>
      )}
    </div>
  );
}
