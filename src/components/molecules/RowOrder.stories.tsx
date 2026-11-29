import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Muted } from "@/components/atoms/Text";
import {
  MoveButtons,
  PurgeButton,
  RemovedToggle,
  RestoreButton,
  nextLive,
} from "./RowOrder";

/** A list of five rows, two deleted: move a row up or down (past the deleted ones), show the
 *  deleted rows and 「กู้คืน」 or 「ลบถาวร」 one (Grab; Lazada is still named on a note). */
const List = () => {
  const [rows, setRows] = useState([
    { id: "a", name: "LINE MAN" },
    { id: "b", name: "Grab", removed: "1" },
    { id: "c", name: "หน้าร้าน" },
    { id: "e", name: "Lazada", removed: "1" },
    { id: "d", name: "Shopee" },
  ]);
  const [shown, setShown] = useState(false);
  const move = (at: number, step: -1 | 1) => {
    const to = nextLive(rows, at, step);
    const next = [...rows];
    const [row] = next.splice(at, 1);
    next.splice(to, 0, row);
    setRows(next);
  };
  return (
    <div className="flex max-w-sm flex-col">
      {rows.map((row, at) =>
        row.removed && !shown ? null : (
          <div key={row.id} className="flex items-center justify-between">
            {row.removed ? (
              <>
                <Muted as="span">{row.name} · ลบแล้ว</Muted>
                <span className="inline-flex">
                  <RestoreButton
                    name={row.name}
                    onRestore={() =>
                      setRows(
                        rows.map((x) =>
                          x.id === row.id ? { ...x, removed: "" } : x,
                        ),
                      )
                    }
                  />
                  <PurgeButton
                    name={row.name}
                    blocked={
                      row.id === "e"
                        ? "ลบถาวรไม่ได้: มีบันทึก 3 รายการที่ใช้รายการนี้อยู่"
                        : undefined
                    }
                    onPurge={() => {
                      setRows(rows.filter((x) => x.id !== row.id));
                      return true;
                    }}
                  />
                </span>
              </>
            ) : (
              <>
                <span>{row.name}</span>
                <MoveButtons
                  name={row.name}
                  up={nextLive(rows, at, -1) >= 0}
                  down={nextLive(rows, at, 1) >= 0}
                  onMove={(step) => move(at, step)}
                />
              </>
            )}
          </div>
        ),
      )}
      <RemovedToggle
        count={rows.filter((row) => row.removed).length}
        shown={shown}
        onToggle={() => setShown(!shown)}
      />
    </div>
  );
};

const meta = {
  title: "Molecules/RowOrder",
  component: List,
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

/** แถวแรกไม่มี「ขึ้น」แถวสุดท้ายไม่มี「ลง」 · เลื่อนข้ามแถวที่ลบแล้ว ·
 *  「แสดงรายการที่ลบ (2)」แสดง Grab และ Lazada พร้อม「กู้คืน」และ「ลบถาวร」 · ของ Lazada
 *  กดไม่ได้ ชี้ค้างดูเหตุผล */
export const Default: Story = {};

/** กด「ลบถาวร」ของ Grab: popup ถามยืนยัน บอกว่ากู้คืนไม่ได้ · 「ยืนยันลบถาวร」แถวหาย */
export const ConfirmPurge: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: /แสดงรายการที่ลบ/ }),
    );
    await userEvent.click(
      await canvas.findByRole("button", { name: "ลบถาวร Grab" }),
    );
  },
};
