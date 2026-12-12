"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Combobox } from "@/components/atoms/Combobox";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import { meatUnit } from "@/lib/store/model";
import {
  ingredientList,
  materialList,
  meatTypes,
  mutate,
  type Database,
  type InventoryGroup,
  type Values,
} from "@/lib/store";
import { groupLabels } from "./inventoryParts";

/** The `config` note that adds `name` to its list, as the Product page adds a row: a kind of
 *  meat (raw or cooked, its stage fixed for good) at the end of 「รายการเนื้อ」, an ingredient
 *  or a material on top of its list, counted in `unit`. `mutate` issues the code (RM-, CM-,
 *  ING-, MAT-) and refuses a name the list already holds or an empty unit. */
export function addItemInput(
  db: Database,
  group: InventoryGroup,
  name: string,
  unit: string,
): Values {
  // ponytail: the clock as the short id, as the Product page; one Owner adds one row at a time.
  const stamp = Date.now().toString(36);
  if (group === "meat" || group === "cooked")
    return {
      meatTypes: JSON.stringify([
        ...meatTypes(db.config),
        {
          id: `meat-${stamp}`,
          name,
          unit,
          stage: group === "cooked" ? "cooked" : "raw",
        },
      ]),
    };
  return group === "ingredient"
    ? {
        ingredientList: JSON.stringify([
          { id: `ing-${newId()}`, name, unit },
          ...ingredientList(db.config),
        ]),
      }
    : {
        materialList: JSON.stringify([
          { id: `m${stamp}`, name, unit },
          ...materialList(db),
        ]),
      };
}

const groups = Object.entries(groupLabels).map(([value, label]) => ({
  value: value as InventoryGroup,
  label,
}));

/** 「สร้างสินค้าใหม่」: a new item by its name, type and unit (หน่วยนับ, required; locked to กก. for
 *  meat and cooked meat); meat, cooked meat and ingredients go to the 「Stock」 table,
 *  packaging to 「Inventory」. */
export function AddItemDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [group, setGroup] = useState<InventoryGroup>("meat");
  const [unit, setUnit] = useState("");
  const [units] = useState(() => unitOptions(latestDatabase()));
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const meat = group === "meat" || group === "cooked";
  const valid = name.trim() !== "" && (meat || unit.trim() !== "");
  // A name the list holds shows under the name box; any other refusal stays by the buttons.
  const nameError = error.includes("มีรายการนี้อยู่แล้ว");
  const save = async () => {
    const saved = await run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        ws.account,
        "config",
        addItemInput(latest, group, name.trim(), meat ? meatUnit : unit.trim()),
        "",
        ws.today,
      );
    });
    if (!saved) return;
    ws.setToast(`บันทึกแล้ว: ${name.trim()}`);
    onClose();
  };
  return (
    <Dialog size="sm" title="สร้างสินค้าใหม่" onClose={onClose}>
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField
            label="ชื่อรายการ"
            hint={
              nameError && (
                <span role="alert" className="text-danger">
                  มีรายการนี้อยู่แล้ว
                </span>
              )
            }
          >
            <Input
              aria-label="ชื่อรายการ"
              aria-invalid={nameError || undefined}
              required
              data-autofocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
            />
          </FormField>
          <FormField label="ประเภท">
            <Select
              aria-label="ประเภท"
              value={group}
              onChange={(value) => {
                setGroup(value as InventoryGroup);
                setUnit("");
                setError("");
              }}
              options={groups}
            />
          </FormField>
          <FormField label="หน่วยนับ">
            {meat ? (
              <Input aria-label="หน่วยนับ" value={meatUnit} disabled />
            ) : (
              <Combobox
                aria-label="หน่วยนับ"
                required
                options={units}
                value={unit}
                onChange={(value) => {
                  setUnit(value);
                  setError("");
                }}
              />
            )}
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && !nameError && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error}
            </span>
          )}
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
