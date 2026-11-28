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
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import {
  centralMeatStock,
  directMeatStock,
  editMeatStock,
  live,
  meatTypes,
  mutate,
} from "@/lib/store";

export function MeatStockDialog({
  ws,
  onClose,
  mode,
  meatType,
  scope = "central",
}: {
  ws: Workspace;
  onClose: () => void;
  mode: "add" | "edit";
  meatType?: string;
  scope?: "direct" | "central";
}) {
  const types = live(meatTypes(ws.db.config));
  const [selected, setSelected] = useState(meatType || types[0]?.id || "");
  const [date, setDate] = useState(ws.today);
  const [previousName] = useState(
    () => types.find((type) => type.id === meatType)?.name || "",
  );
  const [previousKg] = useState(() =>
    mode === "edit"
      ? String(
          scope === "direct"
            ? directMeatStock(latestDatabase(), meatType!)
            : centralMeatStock(latestDatabase(), meatType!),
        )
      : "",
  );
  const [kg, setKg] = useState(previousKg);
  const [name, setName] = useState(previousName);
  const [newTypeId] = useState(() => "meat-" + newId());
  const [note, setNote] = useState("");
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const adjust = mode === "edit";
  const changedKg = Number(kg) !== Number(previousKg);
  const needsReason = !adjust || changedKg;
  const newType = !adjust && selected === "new";
  const title = adjust ? "แก้ไขเนื้อ" : "เพิ่มเนื้อ";
  const balance =
    scope === "direct"
      ? directMeatStock(ws.db, selected)
      : centralMeatStock(ws.db, selected);
  const balanceLabel =
    scope === "direct" ? "คงเหลือที่เพิ่ม / ปรับโดยตรง" : "คงเหลือคลังกลางรวม";
  const valid =
    selected &&
    kg.trim() &&
    Number.isFinite(Number(kg)) &&
    (adjust ? !changedKg || Number(kg) >= 0 : Number(kg) > 0) &&
    (!needsReason || note.trim()) &&
    (!(adjust || newType) || name.trim()) &&
    (!adjust || changedKg || name.trim() !== previousName) &&
    date;
  const save = async () => {
    const next = await run(() => {
      let db = latestDatabase();
      if (adjust)
        return editMeatStock(
          db,
          ws.account,
          selected,
          { name, kg, note, previousName, previousKg, scope },
          ws.today,
        );
      if (newType)
        db = mutate(
          db,
          ws.account,
          "config",
          {
            meatTypes: JSON.stringify([
              ...meatTypes(db.config),
              { id: newTypeId, name: name.trim() },
            ]),
          },
          "",
          date,
        );
      return mutate(
        db,
        ws.account,
        "meatStock",
        {
          meatType: newType ? newTypeId : selected,
          qty: kg,
          note: note.trim(),
        },
        "",
        date,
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
          {!adjust && (
            <FormField label="ชนิดเนื้อ">
              <Select
                aria-label="ชนิดเนื้อ"
                value={selected}
                options={[
                  ...types.map((type) => ({
                    value: type.id,
                    label: type.name,
                  })),
                  { value: "new", label: "เพิ่มชนิดเนื้อใหม่…" },
                ]}
                onChange={(value) => {
                  setSelected(value);
                  setError("");
                }}
              />
            </FormField>
          )}
          {(adjust || newType) && (
            <FormField label="ชื่อชนิดเนื้อ">
              <Input
                aria-label="ชื่อชนิดเนื้อ"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
              />
            </FormField>
          )}
          <Caption>
            {balanceLabel}วันนี้ {qty(balance)} กก.
          </Caption>
          <FormField
            label="วันที่"
            hint={
              adjust
                ? scope === "direct"
                  ? "แก้เฉพาะยอดที่เพิ่ม / ปรับโดยตรงของชนิดนี้"
                  : "ปรับยอดรวมวันนี้ รวมเนื้อจาก PO และที่เพิ่มโดยตรง"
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
              min={adjust && !changedKg ? undefined : 0}
              required
              value={kg}
              onChange={(e) => {
                setKg(e.target.value);
                setError("");
              }}
            />
          </FormField>
          <FormField
            label="เหตุผล / ที่มา"
            hint={
              adjust
                ? "กรอกเมื่อเปลี่ยนยอดคงเหลือ แก้เฉพาะชื่อไม่ต้องกรอก"
                : undefined
            }
          >
            <Textarea
              aria-label="เหตุผล / ที่มา"
              required={needsReason}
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
