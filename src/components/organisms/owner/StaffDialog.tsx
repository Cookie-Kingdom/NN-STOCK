"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  live,
  mutate,
  placeName,
  projects,
  centralPlace,
  staffTypes,
  type StaffMember,
  type Values,
} from "@/lib/store";

/** `config.staffList` as stored (with its dated rates), so what this form does not show stays. */
const storedStaff = (config: Values): Values[] => {
  try {
    const rows: unknown = JSON.parse(config.staffList ?? "[]");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return [];
};

/** 「เพิ่มพนักงาน」 / 「แก้ไขพนักงาน」 (the mockup's `addStaff`): name, role, รายวัน or รายเดือน (fixed
 *  once saved), the rate a day or a month, OT a hour (daily only) and where they usually work.
 *  Saved as one `config` note of 「รายชื่อพนักงาน」: `mutate` issues the ST- code and refuses a
 *  name taken, no rate or an unknown place. A changed rate holds from 「มีผลตั้งแต่」 (today by
 *  default): the wages before it stay at the old one. 「ลบ」 marks the row deleted (its notes
 *  stay; a monthly salary stops accruing that day). */
export function StaffDialog({
  ws,
  member,
  onClose,
}: {
  ws: Workspace;
  /** The row edited; none to add one. */
  member?: StaffMember;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Values>({
    name: member?.name ?? "",
    role: member?.role ?? "",
    type: member?.type ?? "daily",
    rate: member ? String(member.rate) : "",
    ot: member ? String(member.ot) : "",
    place: member?.place ?? centralPlace,
    effectiveFrom: ws.today,
  });
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const set = (key: string) => (value: string) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setError("");
  };
  const daily = draft.type === "daily";
  const valid = draft.name.trim() !== "" && Number(draft.rate) > 0;
  const rateChanged =
    !!member &&
    (Number(draft.rate) !== member.rate || Number(draft.ot) !== member.ot);
  // Where they work: the central warehouse or a point of a live project (theirs stays).
  const places = [
    ...new Set([
      centralPlace,
      ...live(projects(ws.db.config)).flatMap((p) =>
        p.points.map((pt) => pt.id),
      ),
      ...(member ? [member.place] : []),
    ]),
  ];
  const save = async (remove = false) => {
    const saved = await run(() => {
      const latest = latestDatabase();
      const row: Values = {
        name: draft.name.trim(),
        role: draft.role.trim(),
        type: draft.type,
        rate: draft.rate,
        ot: daily ? draft.ot || "0" : "0",
        place: draft.place,
      };
      const rows = storedStaff(latest.config);
      return mutate(
        latest,
        ws.account,
        "config",
        {
          staffList: JSON.stringify(
            member
              ? rows.map((r) =>
                  r.id === member.id
                    ? { ...r, ...row, ...(remove && { removed: "1" }) }
                    : r,
                )
              : [...rows, row],
          ),
          ...(rateChanged && { effectiveFrom: draft.effectiveFrom }),
        },
        "",
        ws.today,
      );
    });
    if (!saved) return;
    onClose();
    ws.setToast(
      remove
        ? `ลบ ${draft.name.trim()} แล้ว`
        : member
          ? "บันทึกแล้ว"
          : `เพิ่ม ${draft.name.trim()} แล้ว`,
    );
  };
  return (
    <Dialog
      size="sm"
      title={member ? `แก้ไขพนักงาน ${member.name}` : "เพิ่มพนักงาน"}
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField label="ชื่อ">
            <Input
              aria-label="ชื่อ"
              required
              data-autofocus
              value={draft.name}
              onChange={(e) => set("name")(e.target.value)}
            />
          </FormField>
          <FormField label="ตำแหน่ง">
            <Input
              aria-label="ตำแหน่ง"
              placeholder="เช่น หน้าร้าน, ครัว"
              value={draft.role}
              onChange={(e) => set("role")(e.target.value)}
            />
          </FormField>
          <FormField label="ประเภท">
            <Select
              aria-label="ประเภท"
              value={draft.type}
              disabled={!!member}
              onChange={set("type")}
              options={Object.entries(staffTypes).map(([value, label]) => ({
                value,
                label,
              }))}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
            <FormField
              label={daily ? "ค่าแรง (บาท/วัน)" : "เงินเดือน (บาท/เดือน)"}
            >
              <Input
                aria-label="ค่าแรง"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required
                value={draft.rate}
                onChange={(e) => set("rate")(e.target.value)}
              />
            </FormField>
            {daily && (
              <FormField label="OT (บาท/ชม.)">
                <Input
                  aria-label="OT"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  placeholder="0"
                  value={draft.ot}
                  onChange={(e) => set("ot")(e.target.value)}
                />
              </FormField>
            )}
          </div>
          {rateChanged && (
            <FormField as="div" label="อัตราใหม่มีผลตั้งแต่">
              <DatePicker
                aria-label="อัตราใหม่มีผลตั้งแต่"
                title="อัตราใหม่มีผลตั้งแต่"
                value={draft.effectiveFrom}
                onChange={set("effectiveFrom")}
              />
            </FormField>
          )}
          <FormField label="ประจำที่">
            <Select
              aria-label="ประจำที่"
              value={draft.place}
              onChange={set("place")}
              options={places.map((value) => ({
                value,
                label: placeName(ws.db.config, value),
              }))}
            />
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
          {member && (
            <Button
              tone="danger"
              disabled={saving}
              onClick={() => void save(true)}
            >
              ลบพนักงาน
            </Button>
          )}
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={!valid || saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : member ? "บันทึก" : "เพิ่ม"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
