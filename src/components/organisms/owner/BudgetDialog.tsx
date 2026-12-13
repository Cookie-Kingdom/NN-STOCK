"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Caption } from "@/components/atoms/Text";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { baht } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { investBudgets, investmentSummary, mutate } from "@/lib/store";

/** 「แก้งบ」 (the mockup's `editBudget`): the capital allocated to the company or one project
 *  (`config.investBudgets[key]`), with what can still be allocated and what it spent so far.
 *  Allocating more than the capital is allowed and warned, never refused (2026-12-13). */
export function BudgetDialog({
  ws,
  budgetKey,
  name,
  onClose,
}: {
  ws: Workspace;
  /** `companyBudget` or a project id. */
  budgetKey: string;
  name: string;
  onClose: () => void;
}) {
  const budgets = investBudgets(ws.db.config);
  const s = investmentSummary(ws.db, "");
  const [amount, setAmount] = useState(String(budgets[budgetKey] ?? 0));
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const room = s.capital - (s.allocated - (budgets[budgetKey] ?? 0));
  const over = Number(amount) - room;
  const spent = s.byProject.find((p) => p.key === budgetKey)?.spent ?? 0;
  const valid = amount.trim() !== "" && Number(amount) >= 0;
  const save = async () => {
    const saved = await run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        ws.account,
        "config",
        {
          investBudgets: JSON.stringify({
            ...investBudgets(latest.config),
            [budgetKey]: Number(amount),
          }),
        },
        "",
        ws.today,
      );
    });
    if (!saved) return;
    onClose();
    ws.setToast(
      over > 0
        ? `บันทึกแล้ว · จัดสรรรวมเกินเงินลงทุน ${baht(over)}`
        : "บันทึกแล้ว",
    );
  };
  return (
    <Dialog size="sm" title={`งบเงินลงทุน · ${name}`} onClose={onClose}>
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <Caption className="block">
            จัดสรรได้อีกไม่เกิน {baht(Math.max(0, room))} · ใช้ไปแล้ว{" "}
            {baht(spent)}
          </Caption>
          <FormField label="งบ (บาท)">
            <Input
              aria-label="งบ"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              required
              data-autofocus
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
            />
          </FormField>
          {over > 0 && (
            <p role="status" className="m-0 text-body-sm text-warning">
              จัดสรรรวมเกินเงินลงทุน {baht(over)} (บันทึกได้)
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {error && (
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
