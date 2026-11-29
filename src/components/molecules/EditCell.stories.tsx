import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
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
      <tr>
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
            ]}
          >
            {row.kind === "meat" ? "เนื้อ" : "วากิว"}
          </EditCell>
        </Cell>
        <Cell className={editing ? "py-1.5" : undefined}>
          <EditCell
            {...on("unit")}
            type="combo"
            label="หน่วยนับ"
            placeholder="ชิ้น"
            options={[{ value: "ชิ้น" }, { value: "ห่อ" }, { value: "กล่อง" }]}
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
export const Editing: Story = {};

/** As read: the value, a date as 「9 ต.ค. 2569」, a choice by its label (`children`). */
export const Read: Story = { args: { editing: false } };
