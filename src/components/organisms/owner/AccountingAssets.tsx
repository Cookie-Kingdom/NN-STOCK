"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { MissingMark } from "@/components/atoms/MissingMark";
import { Panel } from "@/components/atoms/Panel";
import { ScrollX } from "@/components/atoms/ScrollX";
import { Stat } from "@/components/atoms/Stat";
import { Caption, Muted } from "@/components/atoms/Text";
import { EditCell } from "@/components/molecules/EditCell";
import { EmptyState } from "@/components/molecules/EmptyState";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { grid, td, th } from "@/components/organisms/shared/tableCell";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht, dateLabel, qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  assetDepreciation,
  assetKinds,
  boughtBy,
  depreciation,
  ledgerAssets,
  mutate,
  placeLabel,
  skuNames,
  type LedgerRow,
  type Values,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { Num, figureGrid } from "./PlTable";
import {
  FilterRow,
  none,
  passes,
  type Column,
  type Ledger,
} from "./accountingParts";
import { RowActions } from "./AccountingRowDialog";
import { balanceBaht, flowBaht } from "./MoneySummary";
import { usePeriod } from "./overviewParts";
import { SkuDialog, assetsTitle } from "./SkuDialog";

const unplaced = "ยังไม่ระบุ";
const placeOf = (row: LedgerRow) =>
  row.location ? placeLabel(row.location) : unplaced;

type Worn = ReturnType<typeof assetDepreciation>[number];
/** A row of the register: an asset's depreciation over the period, where it stands, its life
 *  in months (its own, else its code's years; 0: none set) and its status. */
type Asset = Worn & {
  place: string;
  months: number;
  status: "ใช้งาน" | "ยังไม่เริ่มใช้" | "ตัดครบแล้ว" | "ขาย / ตัดแล้ว";
};
const statusTones = {
  ใช้งาน: "success",
  ยังไม่เริ่มใช้: "warning",
  ตัดครบแล้ว: "neutral",
  "ขาย / ตัดแล้ว": "neutral",
} as const;

const columns: Column<Asset>[] = [
  {
    name: "เริ่มใช้งาน",
    filter: "text",
    text: (a) => dateLabel(a.terms.inUse ?? a.row.date),
  },
  {
    name: "รายการ",
    filter: "text",
    text: (a) => `${a.row.item} ${a.row.sku}`,
  },
  { name: "สถานที่", filter: "pick", values: (a) => [a.place] },
  { name: "ราคาทุน", filter: "min", figure: (a) => a.cost },
  { name: "อายุ", filter: "min", figure: (a) => a.months || null },
  { name: "ค่าเสื่อม/เดือน", filter: "min", figure: (a) => a.monthly },
  { name: "ค่าเสื่อมสะสม", filter: "min", figure: (a) => a.accumulated },
  { name: "มูลค่าคงเหลือ", filter: "min", figure: (a) => a.book },
  { name: "สถานะ", filter: "pick", values: (a) => [a.status] },
];

/** 「สินทรัพย์」 (Accounting 2026-12-12, the mockup's register): the assets held by the end of
 *  the period picked (what the expenses of ประเภท สินทรัพย์ bought, `ledgerAssets`), one row
 *  each: when it went into use, the item (its kind), where it stands, cost (and salvage),
 *  life, depreciation a month, accumulated, book value and status (`assetDepreciation`), a
 *  filter under every column and the row's 「รายละเอียด」, where its terms are edited. Above:
 *  the cost of those in use, the period's depreciation, the accumulated and the book value,
 *  and the cost per place; 「รายการสินทรัพย์」 (`SkuDialog`) manages the codes. */
export function AccountingAssets({
  ws,
  ledger,
}: {
  ws: Workspace;
  ledger: Ledger;
}) {
  const { db, today } = ws;
  const { key, control } = usePeriod(db, today);
  const [managing, setManaging] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const all = useMemo(() => ledgerAssets(ledger.all), [ledger]);
  const end = `${key.length === 7 ? key : `${key}-12`}-31`;
  const assets: Asset[] = assetDepreciation(
    db,
    key,
    today,
    all.filter((row) => boughtBy(row, key)),
  ).map((d) => {
    const months = d.terms.months ?? Math.round(Number(d.life || 0) * 12);
    const inUse = d.terms.inUse ?? d.row.date;
    return {
      ...d,
      place: placeOf(d.row),
      months,
      status:
        d.terms.disposedOn && d.terms.disposedOn <= end
          ? "ขาย / ตัดแล้ว"
          : inUse > end || inUse > today
            ? "ยังไม่เริ่มใช้"
            : d.monthly > 0 &&
                d.accumulated >= d.cost - (d.terms.salvage ?? 0) - 0.005
              ? "ตัดครบแล้ว"
              : "ใช้งาน",
    };
  });
  /* An asset of no life of its own (one bought through a payment has none) takes its code's,
   * edited in its row in months and saved in years on the code (`skuNames`): every purchase
   * of that code with no life of its own follows. */
  const codeOf = (id: string) => assets.find((a) => a.row.id === id)?.row.sku;
  const edit = useRowEdit(
    (id, draft) => {
      const latest = latestDatabase();
      const rows: Values[] = JSON.parse(latest.config.skuNames || "[]");
      const months = draft.months.replace(/,/g, "").trim();
      // Whole months only (empty clears it): the code keeps years, and a part of a month
      // would round on read. A throw keeps the row open with the message.
      if (!/^([1-9]\d*)?$/.test(months))
        throw new Error("อายุการใช้งาน: ใส่จำนวนเดือนเป็นจำนวนเต็มตั้งแต่ 1");
      return mutate(
        latest,
        ws.account,
        "config",
        {
          skuNames: JSON.stringify(
            rows.map((row) =>
              row.sku === codeOf(id)
                ? { ...row, life: months && String(Number(months) / 12) }
                : row,
            ),
          ),
        },
        "",
        today,
      );
    },
    (id) =>
      ws.setToast(
        `บันทึกแล้ว: อายุการใช้งาน ${skuNames(db.config).get(codeOf(id) ?? "")?.name ?? ""}`,
      ),
  );
  const sum = (rows: Asset[], pick: (a: Asset) => number) =>
    rows.reduce((a, d) => a + pick(d), 0);
  const inUse = assets.filter((a) => a.status !== "ขาย / ตัดแล้ว");
  const places = [...new Set(inUse.map((a) => a.place))];
  const rows = assets.filter((a) =>
    columns.every((column) =>
      passes(column, a, (filters[column.name] ?? "").trim()),
    ),
  );
  const head = (
    <Panel className="flex flex-wrap items-stretch justify-between gap-3">
      {control}
      <Button onClick={() => setManaging(true)}>{assetsTitle}</Button>
      {managing && <SkuDialog ws={ws} onClose={() => setManaging(false)} />}
    </Panel>
  );
  if (!assets.length)
    return (
      <>
        {head}
        <EmptyState text="ยังไม่มีสินทรัพย์" />
      </>
    );
  return (
    <>
      {head}
      <Panel className={figureGrid} aria-label="สรุปสินทรัพย์">
        <Stat
          label="ราคาทุนสินทรัพย์ที่ใช้อยู่"
          value={balanceBaht(sum(inUse, (a) => a.cost))}
          note={`${inUse.length} รายการ`}
        />
        <Stat
          label="ค่าเสื่อมราคางวดนี้"
          value={flowBaht(
            sum(assets, (a) => a.period),
            "out",
          )}
          note="เข้างบกำไรขาดทุน"
        />
        <Stat
          label="ค่าเสื่อมราคาสะสม"
          value={flowBaht(
            sum(inUse, (a) => a.accumulated),
            "out",
          )}
        />
        <Stat
          label="มูลค่าตามบัญชีคงเหลือ"
          value={balanceBaht(sum(inUse, (a) => a.book))}
          note="ราคาทุน − ค่าเสื่อมสะสม"
        />
        {places.map((place) => {
          const of = inUse.filter((a) => a.place === place);
          return (
            <Stat
              key={place}
              label={place}
              value={balanceBaht(sum(of, (a) => a.cost))}
              note={`${of.length} รายการ`}
            />
          );
        })}
      </Panel>
      <Panel flush className="overflow-hidden">
        <ScrollX className="relative">
          <table className={grid} aria-label="ทะเบียนสินทรัพย์">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.name}
                    className={cn(th, column.filter === "min" && "text-right")}
                  >
                    {column.name}
                  </th>
                ))}
                <th className={th}>
                  <span className="sr-only">รายละเอียด / แก้ไขอายุ</span>
                </th>
              </tr>
              <FilterRow
                columns={columns}
                all={assets}
                filters={filters}
                setFilters={setFilters}
              />
            </thead>
            <tbody>
              {rows.map((a) => (
                <AssetRow
                  key={a.row.id}
                  ws={ws}
                  ledger={ledger}
                  asset={a}
                  today={today}
                  edit={edit}
                  codeLife={
                    !a.terms.months && skuNames(db.config).has(a.row.sku)
                  }
                />
              ))}
              {!rows.length && (
                <tr>
                  <td
                    colSpan={columns.length + 1}
                    className={cn(td, "text-text-secondary")}
                  >
                    ไม่มีรายการตามตัวกรอง
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollX>
        <Caption className="block px-5 py-3">
          ค่าเสื่อมแบบเส้นตรง = (ราคาทุน − มูลค่าซาก) ÷ อายุ (เดือน)
          เต็มเดือนตั้งแต่เดือนที่เริ่มใช้งาน จนครบอายุหรือเดือนที่ขาย / ตัด ·
          ขายหรือตัดจำหน่าย
          ส่วนต่างกับมูลค่าตามบัญชีเป็นกำไรหรือขาดทุนในงบกำไรขาดทุน · ประเภท
          วันเริ่มใช้งาน อายุ มูลค่าซาก และการขาย / ตัด แก้ที่ปุ่มรายละเอียด ›
          แก้ไข · รายการที่ไม่ได้ตั้งอายุเอง (เช่น ซื้อผ่านการจ่ายเงิน)
          ใช้อายุของรหัส แก้ได้ในแถว
          มีผลกับทุกรายการของรหัสนั้นที่ไม่ได้ตั้งอายุเอง
        </Caption>
      </Panel>
    </>
  );
}

/** One asset of the register; `codeLife`: its life is its code's, edited in the row. */
function AssetRow({
  ws,
  ledger,
  asset: a,
  today,
  edit,
  codeLife,
}: {
  ws: Workspace;
  ledger: Ledger;
  asset: Asset;
  today: string;
  edit: ReturnType<typeof useRowEdit>;
  codeLife: boolean;
}) {
  const id = a.row.id;
  const inUse = a.terms.inUse ?? a.row.date;
  const kind = assetKinds[a.terms.kind ?? ""]?.label;
  // A sale's or write-off's gain or loss: over the month it is dated.
  const gone = a.terms.disposedOn;
  const gain = gone
    ? depreciation(a.row, a.life, gone.slice(0, 7), today, a.terms).disposal
    : 0;
  return (
    <tr {...edit.rowProps(id)}>
      <td className={cn(td, "whitespace-nowrap")}>
        {dateLabel(inUse)}
        {inUse !== a.row.date && (
          <Caption as="span" className="block">
            ซื้อ {dateLabel(a.row.date)}
          </Caption>
        )}
      </td>
      <td className={cn(td, "min-w-40")}>
        {a.row.item ? (
          <span className="block">{a.row.item}</span>
        ) : (
          <MissingMark />
        )}
        {(kind || a.row.sku) && (
          <Caption as="span">
            {[kind, a.row.sku].filter(Boolean).join(" · ")}
          </Caption>
        )}
      </td>
      <td className={cn(td, "whitespace-nowrap")}>
        {a.row.location ? a.place : <Muted as="span">{unplaced}</Muted>}
      </td>
      <Num>
        {balanceBaht(a.cost)}
        {!!a.terms.salvage && (
          <Caption as="span" className="block">
            ซาก {baht(a.terms.salvage)}
          </Caption>
        )}
      </Num>
      <Num>
        <EditCell
          editing={codeLife && edit.editing(id)}
          autoFocus
          type="number"
          min="1"
          label={`อายุการใช้งาน (เดือน) ${a.row.item}`}
          value={edit.draft.months ?? ""}
          onChange={(months) => edit.set("months", months)}
        >
          {a.months ? `${qty(a.months)} เดือน` : none}
        </EditCell>
        {codeLife && (
          <Caption as="span" className="block">
            ตามรหัส
          </Caption>
        )}
      </Num>
      <Num>{a.monthly ? flowBaht(a.monthly, "out") : none}</Num>
      <Num>{flowBaht(a.accumulated, "out")}</Num>
      <Num>{balanceBaht(a.book)}</Num>
      <td className={td}>
        <Badge tone={statusTones[a.status]}>{a.status}</Badge>
        {gone && a.status === "ขาย / ตัดแล้ว" && (
          <Caption as="span" className="block whitespace-nowrap">
            {dateLabel(gone)}
            {Math.abs(gain) >= 0.005 &&
              ` · ${gain > 0 ? "กำไร" : "ขาดทุน"} ${baht(Math.abs(gain))}`}
          </Caption>
        )}
      </td>
      <td className={cn(td, "px-2 whitespace-nowrap")}>
        {codeLife && (
          <RowEditActions
            name={`อายุการใช้งาน ${a.row.item}`}
            editing={edit.editing(id)}
            saving={edit.saving}
            error={edit.error}
            disabled={edit.saving || edit.id !== null}
            onEdit={() =>
              edit.start(id, { months: a.months ? String(a.months) : "" })
            }
            onSave={edit.save}
            onCancel={edit.cancel}
          />
        )}
        <RowActions ws={ws} row={a.row} ledger={ledger} />
      </td>
    </tr>
  );
}
