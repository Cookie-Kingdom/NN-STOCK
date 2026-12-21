"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Badge } from "@/components/atoms/Badge";
import { Input } from "@/components/atoms/Input";
import { Muted } from "@/components/atoms/Text";
import { Select } from "@/components/atoms/Select";
import { Combobox } from "@/components/atoms/Combobox";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EditCell } from "@/components/molecules/EditCell";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import {
  MoveButtons,
  PurgeButton,
  RemovedToggle,
  RestoreButton,
  nextLive,
} from "@/components/molecules/RowOrder";
import { ShowMore, useShowMore } from "@/components/molecules/ShowMore";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import {
  ingredientList,
  ingredientType,
  live,
  materialList,
  moveConfigRow,
  mutate,
  nameTaken,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  type Database,
  type Material,
  type Values,
} from "@/lib/store";

export const materialsTitle = "รายชื่อวัสดุ";
export const ingredientsTitle = "รายชื่อวัตถุดิบ";
/** The two lists this popup edits: the materials (SKU) and the ingredients (ING code, an
 *  `ing-` id: `sheetOf` reads it as the Stock sheet's). */
const lists = {
  materials: {
    title: materialsTitle,
    key: "materialList" as const,
    what: "วัสดุ",
    itemType: "วัสดุบรรจุภัณฑ์",
    code: "SKU",
    read: materialList,
    // ponytail: the clock as the short id; one Owner adds one row at a time.
    newId: () => "m" + Date.now().toString(36),
  },
  ingredients: {
    title: ingredientsTitle,
    key: "ingredientList" as const,
    what: "วัตถุดิบ",
    itemType: ingredientType,
    code: "รหัส",
    read: (db: Database): Material[] => ingredientList(db.config),
    newId: () => "ing-" + newId(),
  },
};

type ListName = keyof typeof lists;
/** `list` as it stands now, changed by `change`, saved as one `config` note. */
const savedList = (
  { account, today }: Workspace,
  list: ListName,
  change: (now: Values[]) => Values[],
) => {
  const { key, read } = lists[list];
  const latest = latestDatabase();
  return mutate(
    latest,
    account,
    "config",
    { [key]: JSON.stringify(change(read(latest))) },
    "",
    today,
  );
};

/** The add form of the two lists on its own, for a form that buys an item they lack: its name,
 *  which list it goes to (as the expense's ประเภทสินค้า) and its unit. Saved at once, as
 *  「เพิ่มวัสดุ」 in the popup below; `onAdded` gets the name and the type to pick. */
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
  const names = Object.keys(lists) as ListName[];
  const taken = (list: ListName, name: string) =>
    nameTaken(lists[list].read(latestDatabase()), "", name);
  const [name, setName] = useState(() =>
    names.some((at) =>
      live(lists[at].read(latestDatabase())).some((row) => row.name === typed),
    )
      ? ""
      : typed,
  );
  const [list, setList] = useState<ListName | "">(
    () => names.find((at) => lists[at].itemType === itemType) ?? "",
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
        { id: lists[list].newId(), ...row },
        ...now,
      ]),
    );
    if (!next) return;
    ws.setToast(`เพิ่มแล้ว: ${row.name}`);
    onAdded({ item: row.name, itemType: lists[list].itemType });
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
                label: lists[value].itemType,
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

/** Settings 「รายชื่อวัสดุ」 (or, with `list="ingredients"`, 「รายชื่อวัตถุดิบ」, the same way) as a
 *  popup: every material (the rows a branch added on its sheet
 *  with them), ten rows at a time, under a search by SKU or name. A row's name and unit are
 *  edited in place (「แก้ไข」, then ✓ saves the list with that row changed as one `config`
 *  note; what `mutate` refuses is said on the row), its SKU never (`mutate` issues it on the
 *  save). 「เพิ่มวัสดุ」 opens a new row on top, saved by its ✓. 「ลบ」 asks before deleting a row
 *  (kept in the list as `removed`, so what was jotted of it still counts; 「แสดงรายการที่ลบ」
 *  shows it with 「กู้คืน」 and 「ลบถาวร」, off while a note still names it), the arrows move a row up or down, each saved as it is pressed.
 *  A Manager only adds: the rows there are read, with none of their buttons. */
export function MaterialsDialog({
  ws,
  list = "materials",
  onClose,
}: {
  ws: Workspace;
  list?: ListName;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const { title, key, what, code, read } = lists[list];
  const addOnly = account.role === "manager";
  const rows = read(ws.db);
  const [removing, setRemoving] = useState<Values | null>(null);
  const shown = live(rows);
  /** 「แสดงรายการที่ลบ」: the deleted rows in view too, each with 「กู้คืน」. */
  const [showRemoved, setShowRemoved] = useState(false);
  const visible = showRemoved ? rows : shown;
  const [units] = useState(() => unitOptions(latestDatabase()));
  const [search, setSearch] = useState("");
  const word = search.trim().toLowerCase();
  const { limit, more } = useShowMore(word, 10);

  const saved = (change: (now: Values[]) => Values[]) =>
    savedList(ws, list, change);
  const edit = useRowEdit(
    (id, draft) =>
      saved((now) => {
        const row = { ...draft, name: draft.name.trim() };
        return now.some((x) => x.id === id)
          ? now.map((x) => (x.id === id ? { ...x, ...row } : x))
          : [{ id, ...row }, ...now];
      }),
    (_, draft) => ws.setToast(`บันทึกแล้ว: ${draft.name.trim()}`),
    // A name the list already holds, a deleted row's too: said as it is typed.
    (id, draft) => nameTaken(read(latestDatabase()), id, draft.name ?? ""),
  );
  const { error, setError, run, saving } = edit;
  const busy = saving || edit.id !== null;
  /** The new row being typed, not in the list until its ✓. */
  const adding =
    edit.id !== null && !rows.some((row) => row.id === edit.id)
      ? edit.id
      : null;
  const found = visible.filter(
    (row) =>
      !word ||
      (row.sku ?? "").toLowerCase().includes(word) ||
      row.name.toLowerCase().includes(word),
  );
  /** Moves row `id` past the next live row up or down (`moveConfigRow`). */
  const move = (id: string, step: -1 | 1) => {
    setError("");
    return run(() => {
      const latest = latestDatabase();
      const all = read(latest);
      const next = nextLive(
        all,
        all.findIndex((row) => row.id === id),
        step,
      );
      if (next < 0) throw new Error("เลื่อนแถวนี้ไม่ได้แล้ว");
      // `moveConfigRow` counts places in the list as stored, which for the ingredients may
      // hold rows `read` leaves out: go to where the neighbour stands there.
      const stored: Values[] =
        key === "materialList" ? all : JSON.parse(latest.config[key] || "[]");
      const to = stored.findIndex((row) => row.id === all[next].id);
      return moveConfigRow(latest, account, key, id, Math.max(to, 0), today);
    });
  };
  /** Deletes row `row` (kept as `removed`). */
  const remove = async (row: Values) => {
    setError("");
    const next = await run(() =>
      saved((now) =>
        now.map((x) => (x.id !== row.id ? x : { ...x, removed: "1" })),
      ),
    );
    if (next) {
      setRemoving(null);
      ws.setToast(`ลบแล้ว: ${row.name}`);
    }
  };
  /** Puts deleted row `row` back in the list (`restoreConfigRow`). */
  const restore = async (row: Values) => {
    setError("");
    const next = await run(() =>
      restoreConfigRow(latestDatabase(), account, key, row.id, today),
    );
    if (next) ws.setToast(`กู้คืนแล้ว: ${row.name}`);
  };
  /** Takes deleted row `row` out of the list for good (`purgeConfigRow`). */
  const purge = async (row: Values) => {
    const next = await run(() =>
      purgeConfigRow(latestDatabase(), account, key, row.id, today),
    );
    if (next) ws.setToast(`ลบถาวรแล้ว: ${row.name}`);
    return next;
  };
  const cells = (row: Values, open: boolean) => {
    const values = open ? edit.draft : row;
    const name = row.name || `${what}ใหม่`;
    return (
      <>
        <Cell className="font-mono whitespace-nowrap text-accent">
          {row.sku || <Muted as="span">รอบันทึก</Muted>}
        </Cell>
        <Cell>
          <EditCell
            editing={open}
            autoFocus
            label={`ชื่อ${what} ${row.sku ?? "ใหม่"}`}
            value={values.name ?? ""}
            onChange={(value) => edit.set("name", value)}
          >
            {row.name}
            {row.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
          </EditCell>
        </Cell>
        <Cell>
          <EditCell
            editing={open}
            type="combo"
            label={`หน่วยนับ ${name}`}
            placeholder="ชิ้น"
            options={units}
            value={values.unit ?? ""}
            onChange={(value) => edit.set("unit", value)}
          />
        </Cell>
      </>
    );
  };

  return (
    <Dialog
      size="lg"
      title={title}
      subtitle={`ทั้งหมด ${shown.length} รายการ · ${code} ออกให้ตอนบันทึก ไม่เปลี่ยนเมื่อแก้ชื่อ`}
      onClose={onClose}
    >
      <div className="flex items-center gap-2 border-b border-border px-6.5 py-3 max-md:px-4">
        <Input
          type="search"
          variant="filter"
          data-autofocus
          aria-label="ค้นหา"
          placeholder={`ค้นหา${code}หรือชื่อ${what}`}
          className="min-w-0 flex-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            edit.start(lists[list].newId(), { name: "", unit: "" })
          }
        >
          เพิ่ม{what}
        </Button>
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto">
        <StockTable paginate={false} columns={[code, what, "หน่วยนับ", ""]}>
          {adding !== null && (
            <tr {...edit.rowProps(adding)}>
              {cells({ id: adding, name: "", unit: "" }, true)}
              <Cell right className="py-0 whitespace-nowrap">
                <RowEditActions
                  name={edit.draft.name || `${what}ใหม่`}
                  editing
                  saving={saving}
                  error={error}
                  onSave={edit.save}
                  onCancel={edit.cancel}
                />
              </Cell>
            </tr>
          )}
          {found.slice(0, limit).map((row) => {
            const name = row.name || `${what}ใหม่`;
            const at = rows.indexOf(row);
            const open = edit.editing(row.id);
            return (
              <tr key={row.id} {...edit.rowProps(row.id)}>
                {cells(row, open)}
                <Cell right className="py-0 whitespace-nowrap">
                  {addOnly ? (
                    // Keeps the column wide enough for the add row's buttons.
                    <span className="inline-block w-24" />
                  ) : row.removed ? (
                    <>
                      <RestoreButton
                        name={row.name}
                        disabled={busy}
                        onRestore={() => restore(row)}
                      />
                      <PurgeButton
                        name={row.name}
                        blocked={purgeBlock(ws.db, key, row.id)}
                        disabled={busy}
                        saving={saving}
                        error={error}
                        onOpen={() => setError("")}
                        onPurge={() => purge(row)}
                      />
                    </>
                  ) : (
                    <RowEditActions
                      name={name}
                      editing={open}
                      saving={saving}
                      error={error}
                      disabled={busy}
                      onEdit={() =>
                        edit.start(row.id, {
                          name: row.name,
                          unit: row.unit ?? "",
                        })
                      }
                      onSave={edit.save}
                      onCancel={edit.cancel}
                    >
                      <MoveButtons
                        name={name}
                        up={nextLive(rows, at, -1) >= 0}
                        down={nextLive(rows, at, 1) >= 0}
                        disabled={busy}
                        onMove={(step) => move(row.id, step)}
                      />
                      <Button
                        variant="link"
                        className="min-h-11 px-2 text-label text-danger hover:text-danger"
                        aria-label={`ลบ ${name}`}
                        disabled={busy}
                        onClick={() => {
                          setError("");
                          setRemoving(row);
                        }}
                      >
                        ลบ
                      </Button>
                    </RowEditActions>
                  )}
                </Cell>
              </tr>
            );
          })}
          {adding === null && found.length === 0 && (
            <tr>
              <Cell
                colSpan={4}
                className="py-6 text-center text-text-secondary"
              >
                {shown.length ? "ไม่พบรายการที่ค้นหา" : `ยังไม่มี${what}`}
              </Cell>
            </tr>
          )}
        </StockTable>
        <ShowMore
          shown={Math.min(limit, found.length)}
          total={found.length}
          onMore={more}
        />
        <div className="flex justify-center px-5 pb-3">
          <RemovedToggle
            count={addOnly ? 0 : rows.length - shown.length}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border px-6.5 py-3 max-md:px-4">
        {/* A move, a delete or a restore refused: no row is open to say it. */}
        {error && edit.id === null && (
          <span role="alert" className="mr-auto text-body-sm text-danger">
            {error}
          </span>
        )}
        <Button tone="danger" onClick={onClose}>
          ปิด
        </Button>
      </div>
      {removing && (
        <ConfirmDialog
          title={`ลบ${what}`}
          saving={saving}
          error={error}
          onConfirm={() => remove(removing)}
          onClose={() => {
            if (saving) return;
            setError("");
            setRemoving(null);
          }}
        >
          ลบ「{removing.name}」? จะหายจากรายการและฟอร์มใหม่
          ส่วนยอดที่เคยจดยังนับตามเดิม
        </ConfirmDialog>
      )}
    </Dialog>
  );
}
