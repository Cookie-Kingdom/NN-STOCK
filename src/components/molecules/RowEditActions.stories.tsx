import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useRowEdit } from "@/components/organisms/shared/useRowEdit";
import { latestDatabase } from "@/lib/persistence";
import { EditCell } from "./EditCell";
import { RowEditActions } from "./RowEditActions";

const meta = {
  title: "Molecules/RowEditActions",
  component: RowEditActions,
  args: {
    name: "LINE MAN",
    editing: false,
    onEdit: fn(),
    onSave: fn(),
    onCancel: fn(),
  },
} satisfies Meta<typeof RowEditActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** As read: 「แก้ไข」 and the row's other actions (here 「ลบ」). */
export const Read: Story = {
  args: {
    children: (
      <Button variant="link" className="min-h-11 px-2 text-label text-danger">
        ลบ
      </Button>
    ),
  },
};

/** Being edited: 「✕ ยกเลิก」 and 「✓ บันทึก」. */
export const Editing: Story = {
  args: { editing: true },
  play: async ({ canvas }) => {
    const cancel = canvas.getByRole("button", { name: "ยกเลิก LINE MAN" });
    const save = canvas.getByRole("button", { name: "บันทึก LINE MAN" });
    await expect(
      cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  },
};

/** Saving: both buttons off, a spinner on 「บันทึก」. */
export const Saving: Story = { args: { editing: true, saving: true } };

/** A refused save: the message under the buttons, the row still open. */
export const Refused: Story = {
  args: { editing: true, error: "ช่องทางขาย: ใส่ชื่อทุกแถว" },
};

/** `useRowEdit` driving a table: 「แก้ไข」 a row, type, then ✓ (or Enter) saves and ✕ (or
 *  Escape) drops it. A name left empty is refused on the row. One row at a time. */
const List = () => {
  const [rows, setRows] = useState([
    { id: "a", name: "LINE MAN", gp: "30" },
    { id: "b", name: "Grab", gp: "25" },
    { id: "c", name: "หน้าร้าน", gp: "0" },
  ]);
  const edit = useRowEdit(
    (_, draft) => {
      if (!draft.name.trim()) throw new Error("ช่องทางขาย: ใส่ชื่อทุกแถว");
      return latestDatabase();
    },
    (id, draft) =>
      setRows(rows.map((row) => (row.id === id ? { ...row, ...draft } : row))),
  );
  return (
    <StockTable columns={["ช่องทาง", "GP %", ""]} right={["GP %"]}>
      {rows.map((row) => {
        const open = edit.editing(row.id);
        const values = open ? edit.draft : row;
        return (
          <tr key={row.id} {...edit.rowProps(row.id)}>
            <Cell className={open ? "py-1.5" : undefined}>
              <EditCell
                editing={open}
                autoFocus
                label={`ช่องทาง ${row.name}`}
                value={values.name}
                onChange={(value) => edit.set("name", value)}
              />
            </Cell>
            <Cell right className={open ? "py-1.5" : undefined}>
              <EditCell
                editing={open}
                type="number"
                label={`GP % ${row.name}`}
                value={values.gp}
                onChange={(value) => edit.set("gp", value)}
              />
            </Cell>
            <Cell right className="py-0">
              <RowEditActions
                name={row.name}
                editing={open}
                saving={edit.saving}
                error={edit.error}
                disabled={edit.id !== null || edit.saving}
                onEdit={() =>
                  edit.start(row.id, { name: row.name, gp: row.gp })
                }
                onSave={edit.save}
                onCancel={edit.cancel}
              />
            </Cell>
          </tr>
        );
      })}
    </StockTable>
  );
};

export const WithUseRowEdit: StoryObj = { render: () => <List /> };
