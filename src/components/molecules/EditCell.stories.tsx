import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "@/components/atoms/Button";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { EditCell } from "./EditCell";

/** One row of every kind of cell: as read, or (`editing`) with its control. */
const Row = ({ editing }: { editing: boolean }) => {
  const [row, setRow] = useState({
    name: "LINE MAN",
    gp: "30",
    address: "99 ถ.สีลม\nบางรัก กรุงเทพฯ",
    date: "2026-10-09",
    kind: "meat",
    unit: "ห่อ",
  });
  const on = (key: keyof typeof row) => ({
    editing,
    value: row[key],
    onChange: (value: string) => setRow({ ...row, [key]: value }),
  });
  return (
    <StockTable
      columns={["ชื่อ", "GP %", "ที่อยู่", "วันที่", "ชนิด", "หน่วยนับ"]}
      right={["GP %"]}
    >
      <tr data-editing={editing || undefined}>
        <Cell className={editing ? "py-1.5" : undefined}>
          <EditCell {...on("name")} label="ชื่อ" autoFocus />
        </Cell>
        <Cell right className={editing ? "py-1.5" : undefined}>
          <EditCell {...on("gp")} type="number" label="GP %" />
        </Cell>
        <Cell className="whitespace-pre-line">
          <EditCell {...on("address")} type="lines" label="ที่อยู่" />
        </Cell>
        <Cell className={editing ? "py-1.5" : "whitespace-nowrap"}>
          <EditCell {...on("date")} type="date" label="วันที่" clearable />
        </Cell>
        <Cell className={editing ? "py-1.5" : undefined}>
          <EditCell
            {...on("kind")}
            type="select"
            label="ชนิด"
            options={[
              { value: "meat", label: "เนื้อ" },
              { value: "meat-wagyu", label: "วากิว" },
              { value: "cooked", label: "เนื้อปรุงสุกพร้อมจำหน่าย (CM)" },
            ]}
          >
            {row.kind === "meat"
              ? "เนื้อ"
              : row.kind === "cooked"
                ? "เนื้อปรุงสุกพร้อมจำหน่าย (CM)"
                : "วากิว"}
          </EditCell>
        </Cell>
        <Cell className={editing ? "py-1.5" : undefined}>
          <EditCell
            {...on("unit")}
            type="combo"
            label="หน่วยนับ"
            placeholder="ชิ้น"
            options={[
              { value: "ชิ้น" },
              { value: "ห่อ" },
              { value: "กล่อง" },
              { value: "แพ็กบรรจุขนาดใหญ่" },
            ]}
          />
        </Cell>
      </tr>
    </StockTable>
  );
};

const meta = {
  title: "Molecules/EditCell",
  component: Row,
  args: { editing: true },
} satisfies Meta<typeof Row>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Being edited: a text field, a figure (right-aligned), several lines, a date, a fixed
 *  choice and a typed one with suggestions. */
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const control of canvas.getAllByRole("combobox")) {
      const cell = control.closest("td")!;
      await expect(control.getBoundingClientRect().width).toBeGreaterThan(
        cell.clientWidth - 32,
      );
    }
    const kind = canvas.getByRole("combobox", { name: "ชนิด" });
    await userEvent.click(kind);
    await userEvent.click(canvas.getByRole("option", { name: "วากิว" }));
    await expect(kind).toHaveTextContent("วากิว");
    const text = kind.querySelector("span")!;
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
  },
};

/** As read: the value, a date as 「9 ต.ค. 2569」, a choice by its label (`children`). */
export const Read: Story = { args: { editing: false } };

/** Choices fit even after a read row's column widths have been locked for editing. */
export const LongChoices: Story = {
  render: function Render() {
    const [editing, setEditing] = useState(false);
    return (
      <>
        <Button onClick={() => setEditing(!editing)}>แก้ไขแถว</Button>
        <Row editing={editing} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "แก้ไขแถว" }));
    const kind = canvas.getByRole("combobox", { name: "ชนิด" });
    await userEvent.click(kind);
    await userEvent.click(
      canvas.getByRole("option", { name: "เนื้อปรุงสุกพร้อมจำหน่าย (CM)" }),
    );
    const text = kind.querySelector("span")!;
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
    const unit = canvas.getByRole("combobox", { name: "หน่วยนับ" });
    await userEvent.click(unit);
    await userEvent.click(
      canvas.getByRole("option", { name: "แพ็กบรรจุขนาดใหญ่" }),
    );
    await expect(unit).toHaveValue("แพ็กบรรจุขนาดใหญ่");
    await expect(unit.scrollWidth).toBeLessThanOrEqual(unit.clientWidth);
    await expect(
      kind.closest("td")!.getBoundingClientRect().right,
    ).toBeGreaterThanOrEqual(kind.getBoundingClientRect().right);
  },
};
