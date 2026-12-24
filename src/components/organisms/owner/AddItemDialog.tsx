"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Combobox } from "@/components/atoms/Combobox";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import {
  ingredientList,
  ingredientType,
  finishedPrefix,
  finishedType,
  isFinishedItem,
  live,
  materialList,
  mutate,
  nameTaken,
  type Database,
  type Material,
  type Values,
} from "@/lib/store";

/** What the shop buys and keeps in stock: the materials (SKU), the ingredients (ING code, an `ing-` id:
 *  `sheetOf` reads it as the Stock sheet's) and the finished goods (PD code), which share
 *  `ingredientList`. `all` is what `key` holds, `own` the rows of this list in it. */
export const stockLists = {
  materials: {
    key: "materialList" as const,
    what: "วัสดุ",
    itemType: "วัสดุบรรจุภัณฑ์",
    all: materialList,
    own: (): boolean => true,
    // ponytail: the clock as the short id; one Owner adds one row at a time.
    newId: () => "m" + Date.now().toString(36),
  },
  ingredients: {
    key: "ingredientList" as const,
    what: "วัตถุดิบ",
    itemType: ingredientType,
    all: (db: Database): Material[] => ingredientList(db.config),
    own: (row: { id?: string }) => !isFinishedItem(row.id ?? ""),
    newId: () => "ing-" + newId(),
  },
  finished: {
    key: "ingredientList" as const,
    what: finishedType,
    itemType: finishedType,
    all: (db: Database): Material[] => ingredientList(db.config),
    own: (row: { id?: string }) => isFinishedItem(row.id ?? ""),
    newId: () => finishedPrefix + newId(),
  },
};

type ListName = keyof typeof stockLists;
/** The rows of `list` as they stand in `db`. */
const listRows = (db: Database, list: ListName) =>
  stockLists[list].all(db).filter(stockLists[list].own);
/** `list` as it stands now, changed by `change`, saved as one `config` note. */
const savedList = (
  { account, today }: Workspace,
  list: ListName,
  change: (now: Values[]) => Values[],
) => {
  const { key, all, own } = stockLists[list];
  const latest = latestDatabase();
  return mutate(
    latest,
    account,
    "config",
    {
      [key]: JSON.stringify([
        ...change(listRows(latest, list)),
        ...all(latest).filter((row) => !own(row)),
      ]),
    },
    "",
    today,
  );
};

/** The add form of the lists on its own, for a form that buys an item they lack: its name,
 *  which list it goes to (as the expense's ประเภทสินค้า) and its unit. Saved at once, as
 *  Settings' 「เพิ่มวัสดุ」; `onAdded` gets the name and the type to pick. */
export function AddItemDialog({
  ws,
  name: typed,
  itemType,
  onAdded,
  onClose,
}: {
  ws: Workspace;
  /** What was typed so far; an item picked from the list is left out. */
  name: string;
  itemType?: string;
  onAdded: (item: { item: string; itemType: string }) => void;
  onClose: () => void;
}) {
  // A finished good is added in Settings.
  const names: ListName[] = ["materials", "ingredients"];
  const taken = (list: ListName, name: string) =>
    nameTaken(stockLists[list].all(latestDatabase()), "", name);
  const [name, setName] = useState(() =>
    names.some((at) =>
      live(listRows(latestDatabase(), at)).some((row) => row.name === typed),
    )
      ? ""
      : typed,
  );
  const [list, setList] = useState<ListName | "">(
    () => names.find((at) => stockLists[at].itemType === itemType) ?? "",
  );
  const [unit, setUnit] = useState("");
  const [units] = useState(() => unitOptions(latestDatabase()));
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const refused = list && taken(list, name);
  const save = async () => {
    if (!list || !name.trim() || refused) return;
    const row = { name: name.trim(), unit: unit.trim() };
    const next = await run(() =>
      savedList(ws, list, (now) => [
        { id: stockLists[list].newId(), ...row },
        ...now,
      ]),
    );
    if (!next) return;
    ws.setToast(`เพิ่มแล้ว: ${row.name}`);
    onAdded({ item: row.name, itemType: stockLists[list].itemType });
  };
  return (
    <Dialog title="เพิ่มสินค้า" onClose={saving ? () => {} : onClose}>
      <form
        noValidate
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex min-h-0 flex-auto flex-col gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField label="ชื่อ">
            <Input
              data-autofocus
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
            />
          </FormField>
          <FormField label="ประเภท">
            <Select
              value={list}
              placeholder="เลือกประเภท"
              options={names.map((value) => ({
                value,
                label: stockLists[value].itemType,
              }))}
              onChange={(value) => {
                setList(value as ListName);
                setError("");
              }}
            />
          </FormField>
          <FormField label="หน่วย">
            <Combobox
              value={unit}
              placeholder="ชิ้น"
              options={units}
              onChange={setUnit}
            />
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {(error || refused) && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error || refused}
            </span>
          )}
          <Button tone="danger" disabled={saving} onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={!list || !name.trim() || !!refused || saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
