"use client";
import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Textarea } from "@/components/atoms/Textarea";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { qty } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  directMeatStock,
  live,
  meatStock,
  meatTypeOf,
  meatTypes,
  mutate,
  type Database,
} from "@/lib/store";

const centralKg = (db: Database, id: string) =>
  directMeatStock(db, id) +
  meatStock(db)
    .central.filter((info) => meatTypeOf(info.lot) === id)
    .reduce((sum, info) => sum + info.centralKg, 0);
export function MeatStockDialog({
  ws,
  onClose,
  mode,
  meatType,
}: {
  ws: Workspace;
  onClose: () => void;
  mode: "add" | "adjust";
  meatType?: string;
}) {
  const types = live(meatTypes(ws.db.config));
  const [selected, setSelected] = useState(meatType || types[0]?.id || "");
  const [date, setDate] = useState(ws.today);
  const [kg, setKg] = useState("");
  const [note, setNote] = useState("");
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const adjust = mode === "adjust";
  const title = adjust ? "ปรับยอดเนื้อ" : "เพิ่มเนื้อ";
  const balance = centralKg(ws.db, selected);
  const valid =
    selected &&
    kg.trim() &&
    Number.isFinite(Number(kg)) &&
    (adjust ? Number(kg) >= 0 : Number(kg) > 0) &&
    note.trim() &&
    date;
  const save = async () => {
    const next = await run(() => {
      const db = latestDatabase();
      const delta = adjust ? Number(kg) - centralKg(db, selected) : Number(kg);
      if (!Number.isFinite(delta) || !delta)
        throw new Error("ยอดไม่เปลี่ยนแปลง กรุณาระบุจำนวนใหม่");
      return mutate(
        db,
        ws.account,
        "meatStock",
        { meatType: selected, qty: String(delta), note: note.trim() },
        "",
        adjust ? ws.today : date,
      );
    });
    if (!next) return;
    ws.setToast(`บันทึกแล้ว: ${title}`);
    onClose();
  };
  return (
    <Dialog
      size="sm"
      title={title}
      subtitle="คลังกลาง · เนื้อพร้อมจัดสรร ไม่สร้าง PO หนี้ หรือต้นทุน"
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="grid min-h-0 gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField label="ชนิดเนื้อ">
            <Select
              aria-label="ชนิดเนื้อ"
              value={selected}
              options={types.map((type) => ({
                value: type.id,
                label: type.name,
              }))}
              onChange={(value) => {
                setSelected(value);
                setError("");
              }}
            />
          </FormField>
          <Caption>คงเหลือคลังกลางวันนี้ {qty(balance)} กก.</Caption>
          <FormField
            label="วันที่"
            hint={
              adjust
                ? "ปรับยอดคงเหลือของวันนี้ รวมเนื้อจาก PO และที่เพิ่มโดยตรง"
                : "บันทึกย้อนหลังได้ ยอดนับตามวันที่รับเข้า"
            }
          >
            <DatePicker
              aria-label="วันที่"
              value={date}
              max={ws.today}
              disabled={adjust}
              onChange={(value) => {
                setDate(value);
                setError("");
              }}
            />
          </FormField>
          <FormField
            label={adjust ? "ยอดคงเหลือใหม่ (กก.)" : "จำนวนรับเข้า (กก.)"}
          >
            <Input
              aria-label={
                adjust ? "ยอดคงเหลือใหม่ (กก.)" : "จำนวนรับเข้า (กก.)"
              }
              type="number"
              step="any"
              min={0}
              required
              value={kg}
              onChange={(e) => {
                setKg(e.target.value);
                setError("");
              }}
            />
          </FormField>
          <FormField label="เหตุผล / ที่มา">
            <Textarea
              aria-label="เหตุผล / ที่มา"
              required
              rows={3}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setError("");
              }}
            />
          </FormField>
          <Caption>
            เก็บประวัติใน Daily Log แก้ไขหรือลบบันทึกย้อนหลังได้
          </Caption>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
          <Button type="button" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!valid || saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
