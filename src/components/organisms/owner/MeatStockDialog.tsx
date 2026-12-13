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
import { meatUnit } from "@/lib/store/model";
import {
  centralMeatStock,
  cookedMeatTypes,
  live,
  meatTypes,
  mutate,
} from "@/lib/store";

/** 「เพิ่มเนื้อ」: meat added straight to the central warehouse (`meatStock`), of a kind of
 *  the list or a new one. A dialog, not a row: it makes a row (and maybe a kind). A row's name
 *  and balance are edited in place on the Stock page. */
export function MeatStockDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const types = live(cookedMeatTypes(ws.db.config));
  const [selected, setSelected] = useState(types[0]?.id || "");
  const [date, setDate] = useState(ws.today);
  const [kg, setKg] = useState("");
  const [name, setName] = useState("");
  const [newTypeId] = useState(() => "meat-" + newId());
  const [note, setNote] = useState("");
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const newType = selected === "new";
  const title = "เพิ่มเนื้อ";
  const balance = centralMeatStock(ws.db, selected);
  const valid =
    selected &&
    kg.trim() &&
    Number.isFinite(Number(kg)) &&
    Number(kg) > 0 &&
    note.trim() &&
    (!newType || name.trim()) &&
    date;
  const save = async () => {
    const next = await run(() => {
      let db = latestDatabase();
      if (newType)
        db = mutate(
          db,
          ws.account,
          "config",
          {
            meatTypes: JSON.stringify([
              ...meatTypes(db.config),
              {
                id: newTypeId,
                name: name.trim(),
                unit: meatUnit,
                stage: "cooked",
              },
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
      subtitle="คลังกลาง · เนื้อพร้อมย้าย ไม่สร้าง PO หนี้ หรือต้นทุน"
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
          <FormField label="ชนิดเนื้อ">
            <Select
              aria-label="ชนิดเนื้อ"
              value={selected}
              options={[
                ...types.map((type) => ({
                  value: type.id,
                  label: `${type.code} · ${type.name}`,
                })),
                { value: "new", label: "เพิ่มชนิดเนื้อใหม่…" },
              ]}
              onChange={(value) => {
                setSelected(value);
                setError("");
              }}
            />
          </FormField>
          {newType && (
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
          {newType && (
            <FormField label="หน่วยนับ">
              <Input aria-label="หน่วยนับ" value={meatUnit} disabled />
            </FormField>
          )}
          <Caption>คงเหลือคลังกลางรวมวันนี้ {qty(balance)} กก.</Caption>
          <FormField
            label="วันที่"
            hint="บันทึกย้อนหลังได้ ยอดนับตามวันที่รับเข้า"
          >
            <DatePicker
              aria-label="วันที่"
              value={date}
              max={ws.today}
              onChange={(value) => {
                setDate(value);
                setError("");
              }}
            />
          </FormField>
          <FormField label="จำนวนรับเข้า (กก.)">
            <Input
              aria-label="จำนวนรับเข้า (กก.)"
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
            เก็บประวัติในหน้าประวัติรายการ แก้ไขหรือลบบันทึกย้อนหลังได้
          </Caption>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
          <Button tone="danger" type="button" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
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
