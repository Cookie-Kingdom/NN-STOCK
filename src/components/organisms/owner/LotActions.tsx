"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Textarea } from "@/components/atoms/Textarea";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { EditCell } from "@/components/molecules/EditCell";
import { FormField } from "@/components/molecules/FormField";
import { RowEditActions } from "@/components/molecules/RowEditActions";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { today } from "@/lib/format";
import {
  latestDatabase,
  saveDatabase,
  saveDatabaseOrConflict,
} from "@/lib/persistence";
import {
  deleteLot,
  liveEntries,
  reasonKinds,
  renameLot,
  undoGroup,
  type Lot,
} from "@/lib/store";

/** A PO's number as its head's heading; the Owner's ✎ edits it in place (a `lotEdit`), and a
 *  number another PO has is refused under the field, which stays open. */
export function PoNumber({ ws, lot }: { ws: Workspace; lot: Lot }) {
  const edit = useRowEdit(
    (id, draft) =>
      renameLot(latestDatabase(), ws.account, id, draft.poId, ws.today),
    (_, draft) => ws.setToast(`แก้ไขเลข PO แล้ว: ${draft.poId.trim()}`),
  );
  const editing = edit.editing(lot.id);
  return (
    <div className="flex items-center gap-1" {...edit.rowProps(lot.id)}>
      {editing ? (
        <EditCell
          editing
          autoFocus
          label="เลข PO"
          value={edit.draft.poId}
          onChange={(value) => edit.set("poId", value)}
        />
      ) : (
        <h2 className="m-0 text-h2">{lot.poId}</h2>
      )}
      {ws.account.role === "owner" && (
        <RowEditActions
          name={`เลข PO ${lot.poId}`}
          editing={editing}
          saving={edit.saving}
          error={edit.error}
          onEdit={() => edit.start(lot.id, { poId: lot.poId })}
          onSave={edit.save}
          onCancel={edit.cancel}
        />
      )}
    </div>
  );
}

/** The Owner's 「ลบ Lot」 on a PO's head (asked first; every live note of the PO voided in one
 *  save, put back by 「เลิกทำ」 on its toast). */
export function LotActions({ ws, lot }: { ws: Workspace; lot: Lot }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const remove = useSaveMutation("ลบไม่สำเร็จ");
  if (ws.account.role !== "owner") return null;
  // T11: a past day's note of a kind `mutate` changes only with a reason (`reasonKinds`).
  const pastDay =
    open &&
    liveEntries(ws.db).some(
      (e) =>
        e.lotId === lot.id && e.date < ws.today && reasonKinds.includes(e.kind),
    );

  const close = () => {
    remove.setError("");
    setReason("");
    setOpen(false);
  };
  const saveDelete = async () => {
    let group = "";
    const next = await remove.run(() => {
      const done = deleteLot(
        latestDatabase(),
        ws.account,
        lot.id,
        ws.today,
        reason.trim(),
      );
      group = done.group;
      return done.db;
    });
    if (!next) return;
    close();
    // Runs after this head is gone (the PO left the list), so no React state.
    ws.setToast(`ลบแล้ว: ${lot.poId}`, async () => {
      try {
        const change = () =>
          undoGroup(latestDatabase(), ws.account, group, today());
        let result = await saveDatabaseOrConflict(change());
        if (result === "conflict")
          result = (await saveDatabase(change())) ? "saved" : "failed";
        if (result === "saved") ws.setToast(`กู้คืนแล้ว: ${lot.poId}`);
      } catch (error) {
        ws.fail(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
      }
    });
  };

  return (
    <>
      <Button size="sm" variant="danger" onClick={() => setOpen(true)}>
        ลบ Lot
      </Button>
      {open && (
        <ConfirmDialog
          title={`ลบ ${lot.poId}`}
          saving={remove.saving}
          error={remove.error}
          onConfirm={saveDelete}
          onClose={close}
          field={
            pastDay && (
              <FormField
                label="เหตุผลที่ลบ"
                hint="PO นี้มีบันทึกสต๊อกของวันก่อนหน้า ต้องใส่เหตุผล"
              >
                <Textarea
                  aria-label="เหตุผลที่ลบ"
                  variant="form"
                  required
                  rows={2}
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    remove.setError("");
                  }}
                />
              </FormField>
            )
          }
        >
          {`ลบ ${lot.poId} และทุกรายการที่จดไว้ใน PO นี้ ตัวเลขที่มาจาก PO นี้จะหายไปด้วย กด「เลิกทำ」บนข้อความหลังลบเพื่อกู้คืน`}
        </ConfirmDialog>
      )}
    </>
  );
}
