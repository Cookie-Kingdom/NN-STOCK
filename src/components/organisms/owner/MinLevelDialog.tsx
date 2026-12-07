"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  centralPlace,
  dailyUse,
  minLevel,
  mutate,
  placeLabel,
  stockMinimumKey,
  stockMinimums,
  type Database,
  type Material,
} from "@/lib/store";
import { amount } from "./inventoryParts";

/** `config.stockMinimums` with `key` set to `value`, or taken out (`null`): back to the
 *  default. The stored values are text, as `mutate` checks them. */
function withMinimum(db: Database, key: string, value: string | null) {
  const next = Object.fromEntries(
    Object.entries(stockMinimums(db.config))
      .filter(([k]) => k !== key)
      .map(([k, v]) => [k, String(v)]),
  );
  if (value !== null) next[key] = value;
  return JSON.stringify(next);
}

/** 「ตั้งขั้นต่ำ」 of one item at one place: the Owner's own minimum (`stockMinimums`), or
 *  「ใช้ค่าตั้งต้น」 to clear it back to the default from the daily use (2 days at a branch, 5
 *  at the central warehouse). */
export function MinLevelDialog({
  ws,
  item,
  place,
  onClose,
}: {
  ws: Workspace;
  item: Material;
  place: string;
  onClose: () => void;
}) {
  const { db, today } = ws;
  const key = stockMinimumKey(place, item.id);
  // Each reads the log: once per item and place, not on every keystroke.
  const { use, now, standard } = useMemo(() => {
    const use = dailyUse(db, place, item.id, today);
    return {
      use,
      now: minLevel(db, place, item.id, today, use),
      // The default: the level with the Owner's own taken out.
      standard: minLevel(
        {
          ...db,
          config: { ...db.config, stockMinimums: withMinimum(db, key, null) },
        },
        place,
        item.id,
        today,
        use,
      ).min,
    };
  }, [db, place, item.id, today, key]);
  const [value, setValue] = useState(String(now.min));
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const valid =
    value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
  const save = async (next: string | null) => {
    const saved = await run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        ws.account,
        "config",
        { stockMinimums: withMinimum(latest, key, next) },
        "",
        today,
      );
    });
    if (!saved) return;
    ws.setToast(
      next === null
        ? "บันทึกแล้ว: ใช้ขั้นต่ำตั้งต้น"
        : "บันทึกแล้ว: ตั้งขั้นต่ำ",
    );
    onClose();
  };
  const label = `ขั้นต่ำ (${item.unit || "หน่วย"})`;
  return (
    <Dialog
      size="sm"
      title={`ขั้นต่ำ ${item.name}`}
      subtitle={placeLabel(place)}
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save(value.trim());
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <Caption>
            {use > 0
              ? `ใช้เฉลี่ยวันละ ${amount(use, item.unit)} (14 วันล่าสุด ตามสูตรสินค้า)`
              : "ยังไม่มียอดใช้"}
          </Caption>
          <FormField
            label={label}
            hint={`ค่าตั้งต้น ${amount(standard, item.unit)} (พอใช้ ${place === centralPlace ? 5 : 2} วัน)${now.custom ? "" : " · ตอนนี้ใช้ค่าตั้งต้น"}`}
          >
            <Input
              aria-label={label}
              type="number"
              step="any"
              min={0}
              required
              data-autofocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError("");
              }}
            />
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
          {now.custom && (
            <Button
              type="button"
              disabled={saving}
              onClick={() => void save(null)}
            >
              ใช้ค่าตั้งต้น
            </Button>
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
