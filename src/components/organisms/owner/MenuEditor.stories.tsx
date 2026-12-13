import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, waitFor, within } from "storybook/test";
import {
  WithWorkspace,
  phone,
} from "@/components/organisms/workspace/storyWorkspace";
import { today } from "@/lib/format";
import { menuDb } from "../../../../.storybook/fixtures";
import { MenuEditor } from "./MenuEditor";
import { newProduct, productDrafts } from "./ProductDialog";

const db = menuDb(today());

/** The editor of menu `id` of the fixture, or of a new menu. */
const Editor = ({ id }: { id?: string }) => (
  <WithWorkspace account="owner">
    {(ws) => (
      <MenuEditor
        ws={ws}
        product={productDrafts(db).find((p) => p.id === id) ?? newProduct()}
        onClose={() => {}}
      />
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/MenuEditor",
  component: Editor,
  // A form with confirm dialogs: one per story would stack on a Docs page.
  tags: ["!autodocs"],
  args: { id: "p-rib" },
  argTypes: { id: { control: false } },
  parameters: { db },
} satisfies Meta<typeof Editor>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

/** shortcut: userEvent.type leaves these figure fields' state behind (the value shows, onChange
 *  never runs); a change event sets it as typing does. */
const typeInto = (canvas: Canvas, label: string, value: string) =>
  fireEvent.change(canvas.getByLabelText(label), { target: { value } });

/** แก้ไขข้าวซี่โครงรมควัน: รหัส (อ่านอย่างเดียว) หมวด ชื่อ หน่วย ขายที่โปรเจกต์ (Delivery + Paragon) ·
 *  ตารางสูตร (ต้นทุนเฉลี่ย/หน่วย รวม) · ต้นทุนวัตถุดิบ ต้นทุนอื่น ฿/% ต้นทุนรวม · ราคาทุกช่องทางของสองโปรเจกต์
 *  (LINE MAN, Grab, เงินสด, QR) GP รับสุทธิ ต้นทุน กำไร */
export const EditMenu: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("table", { name: "ราคาต่อช่องทาง" }),
    ).toBeVisible();
    for (const name of ["LINE MAN", "Grab"])
      await expect(
        canvas.getByRole("textbox", { name: `ราคาขาย ${name}` }),
      ).toBeVisible();
    await expect(canvas.getByText(/^ต้นทุนรวมต่อ/)).toBeVisible();
  },
};

/** ต้นทุนอื่นแบบ %: ข้าวบริสเก็ตตั้งไว้ 10% ของต้นทุนวัตถุดิบ (แถว「= ต้นทุนอื่น」บอกเป็นบาท) */
export const OtherCostPercent: Story = {
  args: { id: "p-brisket" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("= ต้นทุนอื่น")).toBeVisible();
  },
};

/** ราคา LINE MAN ฿1: เตือนขาดทุน · 「บันทึกเมนู」ถาม「บันทึกทั้งที่ขาดทุนบางช่องทาง?」 */
export const LossConfirm: Story = {
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("table", { name: "ราคาต่อช่องทาง" });
    typeInto(canvas, "ราคาขาย LINE MAN", "1");
    await expect(
      await canvas.findByText(/^ขาดทุนต่อหน่วยเมื่อขายผ่าน LINE MAN/),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "บันทึกเมนู" }));
    const page = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(
        page.getByRole("dialog", { name: "บันทึกทั้งที่ขาดทุนบางช่องทาง?" }),
      ).toBeVisible(),
    );
  },
};

/** เพิ่มเมนูใหม่ ใส่ชื่อและหมวด เลือกโปรเจกต์ Delivery แต่ยังไม่ใส่สูตร: 「บันทึกเมนู」บอกเหตุที่ระบบไม่รับ */
export const NewMenuRefused: Story = {
  args: { id: undefined },
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "เพิ่มเมนู" }),
    ).toBeVisible();
    typeInto(canvas, "ชื่อเมนู*", "กล่องเนื้อจัมโบ้");
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "เนิร์ดเนื้อ Delivery" }),
    );
    await expect(
      await canvas.findByRole("textbox", { name: "ราคาขาย LINE MAN" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "บันทึกเมนู" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/ใส่หมวด/);
  },
};

/** จอ 390px */
export const Phone: Story = { ...phone };
