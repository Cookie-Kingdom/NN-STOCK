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
  skuPurgeBlock,
  type Database,
} from "@/lib/store";

export const skuTitle = "รายการสินค้า (รหัส)";
/** The codes that are no material: what the `expense` form's สินทรัพย์ picks from.
 *  ponytail: the standalone codes stand in for the asset list until it is built. */
export const assetsTitle = "รายการสินทรัพย์";

// An ingredient is named in รายการวัตถุดิบ, under its ING code: not one of these.
const catalogue = (db: Database) =>
  skuCatalogue(db).filter((item) => !item.ingredient);

/** Settings 「รายการสินค้า (รหัส)」 as a popup: every code with its name, ten rows at a time,
 *  under a search by code or name. A ledger item's name is edited in place (「แก้ไข」, then ✓
 *  saves it as one `config` note, `skuNames`; a name `mutate` refuses is said on the row); a
 *  material's is read-only, it is named in รายการวัสดุบรรจุภัณฑ์. 「ลบ」 of a row deletes its code
 *  after confirmation (`removeSku`); 「แสดงรายการที่ลบ」 shows them with 「กู้คืน」 and 「ลบถาวร」 (`purgeSku`:
 *  off, with the reason, while a note still names it). */
export function SkuDialog({
  ws,
  assets,
  onClose,
}: {
  ws: Workspace;
  /** 「รายการสินทรัพย์」: only the codes that are no material. */
  assets?: boolean;
  onClose: () => void;
}) {
  const { account, today } = ws;
  const all = catalogue(ws.db).filter((item) => !assets || !item.material);
  const [removing, setRemoving] = useState<(typeof all)[number] | null>(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const items = showRemoved ? all : live(all);
  const [search, setSearch] = useState("");
  const word = search.trim().toLowerCase();
  const { limit, more } = useShowMore(word, 10);
  const edit = useRowEdit(
    (sku, draft) => {
      const latest = latestDatabase();
      return mutate(
        latest,
        account,
        "config",
        {
          // Only the ledger items' names: a material's is in รายการวัสดุบรรจุภัณฑ์. A deleted one
          // keeps its `removed`, so a rename does not bring it back.
          skuNames: JSON.stringify([
            ...catalogue(latest)
              .filter((item) => !item.material)
              .map((item) => ({
                sku: item.sku,
                name: item.sku === sku ? draft.name.trim() : item.name,
                ...(item.removed && { removed: item.removed }),
              })),
            ...(sku === "new" ? [{ sku: "", name: draft.name.trim() }] : []),
          ]),
        },
        "",
        today,
      );
    },
    (_, draft) => ws.setToast(`บันทึกแล้ว: ${draft.name.trim()}`),
    // A name the catalogue already holds, a deleted item's too: said as it is typed.
    (sku, draft) =>
      nameTaken(
        catalogue(latestDatabase()).map((item) => ({ ...item, id: item.sku })),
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

  /** Takes a deleted material out of its list for good (`purgeSku`). */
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
      title={assets ? assetsTitle : skuTitle}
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
          {assets ? "เพิ่มสินทรัพย์" : "เพิ่มรายการ"}
        </Button>
      </div>
      <div className="min-h-0 flex-auto scroll-area overflow-y-auto">
        <StockTable
          paginate={false}
          columns={["รหัส", "ชื่อรายการ", "ประเภท", ""]}
        >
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
              <Cell>
                <Caption>รายการทั่วไป</Caption>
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
              {/* A floor, so the long note does not stand as a tower on a phone. */}
              <Cell className="min-w-36">
                <Caption as="span">
                  {item.material
                    ? 'วัสดุบรรจุภัณฑ์ (แก้ชื่อได้ที่ "รายการวัสดุบรรจุภัณฑ์" ใน Product)'
                    : "รายการทั่วไป"}
                </Caption>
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
                    // A material is named in รายการวัสดุบรรจุภัณฑ์.
                    onEdit={
                      item.material
                        ? undefined
                        : () => edit.start(item.sku, { name: item.name })
                    }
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
                colSpan={4}
                className="py-6 text-center text-text-secondary"
              >
                {items.length
                  ? "ไม่พบรายการที่ค้นหา"
                  : "ยังไม่มีรายการที่มีรหัส"}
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
