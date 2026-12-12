"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EditCell } from "@/components/molecules/EditCell";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { Badge } from "@/components/atoms/Badge";
import {
  PurgeButton,
  RemovedToggle,
  RestoreButton,
} from "@/components/molecules/RowOrder";
import { ShowMore, useShowMore } from "@/components/molecules/ShowMore";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  live,
  mutate,
  nameTaken,
  purgeSku,
  removeSku,
  skuCatalogue,
  skuNames,
  skuPurgeBlock,
  type Database,
} from "@/lib/store";

/** The assets (`skuNames`, AST- codes; ITM- before 2026-12-12): what the `expense` form's สินทรัพย์ picks from. */
export const assetsTitle = "รายการสินทรัพย์";

const catalogue = (db: Database) =>
  skuCatalogue(db).filter((item) => !item.ingredient && !item.material);

/** Settings 「รายการสินทรัพย์」 as a popup: every asset with its code, ten rows at a time,
 *  under a search by code or name. A name is edited in place (「แก้ไข」, then ✓ saves it as
 *  one `config` note, `skuNames`; a name `mutate` refuses is said on the row). 「ลบ」 of a row
 *  deletes it after confirmation (`removeSku`); 「แสดงรายการที่ลบ」 shows them with 「กู้คืน」
 *  and 「ลบถาวร」 (`purgeSku`: off, with the reason, while a note still names it). */
export function SkuDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const all = catalogue(ws.db);
  const [removing, setRemoving] = useState<(typeof all)[number] | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const items = showRemoved ? all : live(all);
  const [search, setSearch] = useState("");
  const word = search.trim().toLowerCase();
  const { limit, more } = useShowMore(word, 10);
  const edit = useRowEdit(
    (sku, draft) => {
      const latest = latestDatabase();
      const rows = skuNames(latest.config);
      return mutate(
        latest,
        account,
        "config",
        {
          // A deleted one keeps its `removed`, so a rename does not bring it back.
          skuNames: JSON.stringify([
            ...catalogue(latest).map((item) => ({
              sku: item.sku,
              name: item.sku === sku ? draft.name.trim() : item.name,
              ...(item.removed && { removed: item.removed }),
              // Set on Accounting 「สินทรัพย์」: a rename keeps it.
              ...(rows.get(item.sku)?.life && {
                life: rows.get(item.sku)!.life,
              }),
            })),
            ...(sku === "new" ? [{ sku: "", name: draft.name.trim() }] : []),
          ]),
        },
        "",
        today,
      );
    },
    (_, draft) => ws.setToast(`บันทึกแล้ว: ${draft.name.trim()}`),
    // A name a material or an asset already holds, a deleted one's too: said as it is typed.
    (sku, draft) =>
      nameTaken(
        skuCatalogue(latestDatabase())
          .filter((item) => !item.ingredient)
          .map((item) => ({ ...item, id: item.sku })),
        sku,
        draft.name ?? "",
      ),
  );
  const { error, setError, run, saving } = edit;
  const busy = saving || edit.id !== null;
  const adding = edit.id === "new";

  // Searched by the name as saved: a row does not leave while its name is being typed.
  const found = items.filter(
    (item) =>
      !word ||
      item.sku.toLowerCase().includes(word) ||
      item.name.toLowerCase().includes(word),
  );
  /** Deletes (or, `removed` false, restores) the code at once, as its own `config` note. */
  const remove = async (item: (typeof all)[number], removed: boolean) => {
    setError("");
    const next = await run(() =>
      removeSku(latestDatabase(), account, item.sku, removed, today),
    );
    if (next) {
      setRemoving(null);
      ws.setToast(`${removed ? "ลบแล้ว" : "กู้คืนแล้ว"}: ${item.name}`);
    }
  };

  /** Takes a deleted asset out of its list for good (`purgeSku`). */
  const purge = async (item: (typeof all)[number]) => {
    const next = await run(() =>
      purgeSku(latestDatabase(), account, item.sku, today),
    );
    if (next) ws.setToast(`ลบถาวรแล้ว: ${item.name}`);
    return next;
  };

  return (
    <Dialog
      size="lg"
      title={assetsTitle}
      subtitle={`ทั้งหมด ${live(all).length} รายการ กด「แก้ไข」ของแถวเพื่อแก้ชื่อ ส่วนรหัสออกให้อัตโนมัติ`}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-6.5 py-3 max-md:px-4">
        <Input
          type="search"
          variant="filter"
          data-autofocus
          aria-label="ค้นหา"
          placeholder="ค้นหารหัสหรือชื่อรายการ"
          className="min-w-0 flex-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button
          size="sm"
          disabled={busy}
          onClick={() => edit.start("new", { name: "" })}
        >
          เพิ่มสินทรัพย์
        </Button>
      </div>
      <div className="min-h-0 flex-auto scroll-area overflow-y-auto">
        <StockTable paginate={false} columns={["รหัส", "ชื่อรายการ", ""]}>
          {adding && (
            <tr {...edit.rowProps("new")}>
              <Cell>
                <Caption>รอบันทึก</Caption>
              </Cell>
              <Cell>
                <EditCell
                  editing
                  autoFocus
                  label="ชื่อรายการใหม่"
                  value={edit.draft.name ?? ""}
                  onChange={(name) => edit.set("name", name)}
                />
              </Cell>
              <Cell right>
                <RowEditActions
                  name={edit.draft.name || "รายการใหม่"}
                  editing
                  saving={saving}
                  error={error}
                  onSave={edit.save}
                  onCancel={edit.cancel}
                />
              </Cell>
            </tr>
          )}
          {found.slice(0, limit).map((item) => (
            <tr key={item.sku} {...edit.rowProps(item.sku)}>
              <Cell className="font-mono whitespace-nowrap text-accent">
                {item.sku}
              </Cell>
              <Cell>
                <EditCell
                  editing={edit.editing(item.sku)}
                  autoFocus
                  label={`ชื่อรายการ ${item.sku}`}
                  value={edit.draft.name ?? ""}
                  onChange={(name) => edit.set("name", name)}
                >
                  {item.name}
                  {item.removed && <Badge className="ml-2">ลบแล้ว</Badge>}
                </EditCell>
              </Cell>
              <Cell right className="py-0">
                {item.removed ? (
                  <span className="inline-flex items-center justify-end">
                    <RestoreButton
                      name={item.name}
                      disabled={busy}
                      onRestore={() => remove(item, false)}
                    />
                    <PurgeButton
                      name={item.name}
                      blocked={skuPurgeBlock(ws.db, item.sku)}
                      disabled={busy}
                      saving={saving}
                      error={error}
                      onOpen={() => setError("")}
                      onPurge={() => purge(item)}
                    />
                  </span>
                ) : (
                  <RowEditActions
                    name={item.name}
                    editing={edit.editing(item.sku)}
                    saving={saving}
                    error={error}
                    disabled={busy}
                    onEdit={() => edit.start(item.sku, { name: item.name })}
                    onSave={edit.save}
                    onCancel={edit.cancel}
                  >
                    <Button
                      variant="link"
                      className="min-h-11 px-2 text-label text-danger hover:text-danger"
                      aria-label={`ลบ ${item.name}`}
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setRemoving(item);
                      }}
                    >
                      ลบ
                    </Button>
                  </RowEditActions>
                )}
              </Cell>
            </tr>
          ))}
          {found.length === 0 && !adding && (
            <tr>
              <Cell
                colSpan={3}
                className="py-6 text-center text-text-secondary"
              >
                {items.length ? "ไม่พบรายการที่ค้นหา" : "ยังไม่มีสินทรัพย์"}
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
            count={all.length - live(all).length}
            shown={showRemoved}
            onToggle={() => setShowRemoved(!showRemoved)}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 border-t border-border px-6.5 py-3 max-md:px-4">
        {/* A delete or a restore refused: no row is open to say it. */}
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
          title="ลบรายการ"
          saving={saving}
          error={error}
          onConfirm={() => remove(removing, true)}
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
