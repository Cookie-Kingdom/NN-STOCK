import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { WithWorkspace } from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import { investBudgets } from "@/lib/store";
import { investmentDb } from "../../../../.storybook/fixtures";
import { BudgetDialog } from "./BudgetDialog";

const Opened = () => {
  const [open, setOpen] = useState(true);
  return (
    <WithWorkspace account="owner">
      {(ws) => (
        <>
          <Button onClick={() => setOpen(true)}>เปิด</Button>
          {open && (
            <BudgetDialog
              ws={ws}
              budgetKey="Nerdnuea x Paragon"
              name="Paragon"
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
    </WithWorkspace>
  );
};

const meta = {
  title: "Organisms/Owner/BudgetDialog",
  component: Opened,
  tags: ["!autodocs"],
  parameters: { db: investmentDb(today()) },
} satisfies Meta<typeof Opened>;
export default meta;
type Story = StoryObj<typeof meta>;

/** แก้งบ (mockup `editBudget`): บอกว่าจัดสรรได้อีกเท่าไหร่และใช้ไปแล้วเท่าไหร่ · ใส่เกินเงินลงทุน:
 *  ขึ้นเตือน แต่บันทึกได้ (ไม่ห้าม) */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const dialog = within(
      within(canvasElement.ownerDocument.body).getByRole("dialog"),
    );
    // shortcut: userEvent.type does not reach React inputs in this Storybook; fireEvent.change does.
    fireEvent.change(dialog.getByLabelText("งบ"), {
      target: { value: "5000000" },
    });
    await expect(dialog.getByRole("status")).toHaveTextContent("เกินเงินลงทุน");
    await userEvent.click(dialog.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(investBudgets(latestDatabase().config)["Nerdnuea x Paragon"]).toBe(
        5000000,
      ),
    );
  },
};
