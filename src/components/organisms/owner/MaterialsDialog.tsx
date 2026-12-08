"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Badge } from "@/components/atoms/Badge";
import { Input } from "@/components/atoms/Input";
import { Muted } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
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
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { unitOptions } from "@/lib/forms";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import {
  ingredientList,
  live,
  materialList,
  mutate,
  nameTaken,
  purgeBlock,
  purgeConfigRow,
  type Database,
  type Material,
  type Values,
} from "@/lib/store";

export const materialsTitle = "รายการวัสดุบรรจุภัณฑ์";
export const ingredientsTitle = "รายการวัตถุดิบ";
/** The two lists this popup edits: the materials (MAT code) and the ingredients (ING code, an
 *  `ing-` id: `sheetOf` reads it as the Stock sheet's). */
const lists = {
  materials: {
    title: materialsTitle,
    key: "materialList" as const,
    what: "วัสดุบรรจุภัณฑ์",
    code: "รหัส",
    read: materialList,
    // ponytail: the clock as the short id; one Owner adds one row at a time.
    newId: () => "m" + Date.now().toString(36),
  },
  ingredients: {
    title: ingredientsTitle,
    key: "ingredientList" as const,
    what: "วัตถุดิบ",
    code: "รหัส",
    read: (db: Database): Material[] => ingredientList(db.config),
    newId: () => "ing-" + newId(),
  },
};

/** Settings 「รายการวัสดุบรรจุภัณฑ์」 (or, with `list="ingredients"`, 「รายการวัตถุดิบ」, the same way) as a
 *  popup, as 「รายการสินทรัพย์」 is: every material (the rows a branch added on its sheet
 *  with them), ten rows at a time, under a search by code or name. A row's name and unit are
 *  edited in place (「แก้ไข」, then ✓ saves the list with that row changed as one `config`
 *  note; what `mutate` refuses is said on the row), its code never (`mutate` issues it on the
 *  save). 「เพิ่มวัสดุบรรจุภัณฑ์」 opens a new row on top, saved by its ✓. 「ลบ」 asks before deleting a row
 *  (kept in the list as `removed`, so what was jotted of it still counts; 「แสดงรายการที่ลบ」
 *  shows it with 「กู้คืน」 and 「ลบถาวร」, off while a note still names it), the arrows move a row up or down, each saved as it is pressed. */
export function MaterialsDialog({
  ws,
  list = "materials",
  onClose,
}: {
  ws: Workspace;
  list?: keyof typeof lists;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const { title, key, what, code, read } = lists[list];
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

  /** The list as it stands now, changed by `change`, saved as one `config` note. */
  const saved = (change: (now: Values[]) => Values[]) =>
    mutate(
      latestDatabase(),
      account,
      "config",
      { [key]: JSON.stringify(change(read(latestDatabase()))) },
      "",
      today,
    );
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
      (row.code ?? "").toLowerCase().includes(word) ||
      row.name.toLowerCase().includes(word),
  );
  /** Moves row `id` past the next live row up or down. */
  const move = (id: string, step: -1 | 1) => {
    setError("");
    return run(() =>
      saved((now) => {
        const at = now.findIndex((row) => row.id === id);
        const to = nextLive(now, at, step);
        if (at < 0 || to < 0) throw new Error("เลื่อนแถวนี้ไม่ได้แล้ว");
        const next = [...now];
        next.splice(to, 0, ...next.splice(at, 1));
        return next;
      }),
    );
  };
  /** Deletes row `id` (kept as `removed`), or with `back` restores it. */
  const remove = async (row: Values, back = false) => {
    setError("");
    const next = await run(() =>
      saved((now) =>
        now.map((x) =>
          x.id !== row.id
            ? x
            : back
              ? Object.fromEntries(
                  Object.entries(x).filter(([key]) => key !== "removed"),
                )
              : { ...x, removed: "1" },
        ),
      ),
    );
    if (next) {
      setRemoving(null);
      ws.setToast(`${back ? "กู้คืนแล้ว" : "ลบแล้ว"}: ${row.name}`);
    }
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
          {row.code || <Muted as="span">รอบันทึก</Muted>}
        </Cell>
        <Cell>
          <EditCell
            editing={open}
            autoFocus
            label={`ชื่อ${what} ${row.code ?? "ใหม่"}`}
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
            placeholder="ระบุหน่วยนับ"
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
      subtitle={`ทั้งหมด ${shown.length} รายการ กด「แก้ไข」ของแถวเพื่อแก้ชื่อและหน่วยนับ ส่วน${code}ออกให้อัตโนมัติตอนบันทึก`}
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
      <div className="min-h-0 flex-auto scroll-area overflow-y-auto">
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
                  {row.removed ? (
                    <>
                      <RestoreButton
                        name={row.name}
                        disabled={busy}
                        onRestore={() => remove(row, true)}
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
            count={rows.length - shown.length}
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
