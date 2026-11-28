"use client";
import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { newId } from "@/lib/id";
import { latestDatabase } from "@/lib/persistence";
import { live, meatTypes, mutate } from "@/lib/store";

export function MeatTypesDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const [saved] = useState(() => meatTypes(latestDatabase().config));
  const [rows, setRows] = useState(saved);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const typed = rows.map((row) => ({ ...row, name: row.name.trim() }));
  const changed = JSON.stringify(typed) !== JSON.stringify(saved);
  const save = async () => {
    const next = await run(() => {
      const db = latestDatabase();
      if (JSON.stringify(meatTypes(db.config)) !== JSON.stringify(saved))
        throw new Error("รายการเนื้อเปลี่ยนแล้ว กรุณาปิดแล้วเปิดใหม่ก่อนแก้ไข");
      return mutate(
        db,
        ws.account,
        "config",
        { meatTypes: JSON.stringify(typed) },
        "",
        ws.today,
      );
    });
    if (!next) return;
    ws.setToast("บันทึกแล้ว: ชนิดเนื้อ");
    onClose();
  };
  return (
    <Dialog
      size="md"
      title="จัดการชนิดเนื้อ"
      subtitle="ใช้รายการเดียวกับ Settings รหัสออกให้อัตโนมัติ ยอดสต๊อกเดิมยังอยู่"
      onClose={onClose}
    >
      <div className="flex justify-end border-b border-border px-6.5 py-3 max-md:px-4">
        <Button
          size="sm"
          onClick={() => {
            setError("");
            setRows([...rows, { id: "meat-" + newId(), code: "", name: "" }]);
          }}
        >
          เพิ่มชนิดเนื้อ
        </Button>
      </div>
      <div className="min-h-0 flex-auto overflow-y-auto">
        <StockTable columns={["รหัส", "ชื่อชนิดเนื้อ"]}>
          {live(rows).map((row) => (
            <tr key={row.id}>
              <Cell className="font-mono whitespace-nowrap text-accent">
                {row.code || "รอบันทึก"}
              </Cell>
              <Cell className="py-1.5">
                <Input
                  aria-label={`ชื่อชนิดเนื้อ ${row.code || "ใหม่"}`}
                  className="mt-0 min-h-10 min-w-28"
                  value={row.name}
                  onChange={(e) => {
                    setError("");
                    setRows(
                      rows.map((item) =>
                        item.id === row.id
                          ? { ...item, name: e.target.value }
                          : item,
                      ),
                    );
                  }}
                />
              </Cell>
            </tr>
          ))}
        </StockTable>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
        {error && (
          <span role="alert" className="mr-auto text-body-sm text-danger">
            {error}
          </span>
        )}
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button
          variant="primary"
          disabled={!changed || saving}
          icon={saving ? <Spinner /> : undefined}
          onClick={save}
        >
          {saving ? "กำลังบันทึก…" : "บันทึก"}
        </Button>
      </div>
    </Dialog>
  );
}
