import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { within } from "storybook/test";
import type { Canvas } from "storybook/internal/types";
import {
  WithWorkspace,
  dbFor,
  phone,
  sampleDb,
  wide,
} from "@/components/organisms/workspace/storyWorkspace";
import { WorkspaceShell } from "@/components/templates/WorkspaceShell";
import { accountById, type AccountId } from "@/lib/accounts";
import { today } from "@/lib/format";
import {
  finishedPrefix,
  ingredientList,
  meatTypes,
  mutate,
  projects,
  seed,
  shopProject,
} from "@/lib/store";
import { denseSettingsDb, rawCookedDb } from "../../../../.storybook/fixtures";
import { SettingsPage, type SettingsSection } from "./SettingsPage";

/** The sample with raw and cooked meat, ingredients, finished goods, two products (one with
 *  its own LINE MAN price), and one deleted project. */
const db = (() => {
  const base = rawCookedDb(today());
  return mutate(
    base,
    accountById("owner")!,
    "config",
    {
      ingredientList: JSON.stringify([
        ...ingredientList(sampleDb.config),
        { id: finishedPrefix + "a", name: "น้ำพริกกล่อง", unit: "กล่อง" },
        { id: finishedPrefix + "b", name: "น้ำพริกขวด", unit: "ขวด" },
      ]),
      products: JSON.stringify([
        {
          id: "box",
          name: "กล่องมาตรฐาน",
          items: [
            {
              id: meatTypes(base.config).find((m) => m.stage === "cooked")!.id,
              qty: "120",
            },
            { id: "m1", qty: "1" },
            { id: "m2", qty: "2" },
          ],
        },
        { id: "p1", name: "น้ำพริกหลอด", unit: "หลอด", items: [] },
      ]),
      productMoney: JSON.stringify([
        { id: "box", price: "350", cost: "25", prices: { lineMan: "380" } },
        { id: "p1", price: "30", cost: "12" },
        { id: finishedPrefix + "a", price: "59" },
      ]),
      projects: JSON.stringify([
        ...projects(base.config),
        { name: "งานทดลอง", slug: "trial", removed: "1" },
      ]),
    },
    "",
    today(),
  );
})();

type Args = { account?: AccountId; project: string; start?: SettingsSection };
const at = (project: string, role = "owner") => ({
  nextjs: {
    navigation: {
      pathname: `/${role}/${project ? `${project}/` : ""}settings`,
    },
  },
});
const meta = {
  title: "Organisms/Owner/SettingsPage",
  tags: ["!autodocs"],
  parameters: { db, layout: "fullscreen", ...at(shopProject) },
  args: { project: shopProject },
  argTypes: {
    account: { table: { disable: true } },
    project: { table: { disable: true } },
    start: { table: { disable: true } },
  },
  render: ({ account = "owner", project, start }: Args) => (
    <WithWorkspace account={account}>
      {(ws) => (
        <WorkspaceShell ws={ws}>
          <SettingsPage ws={ws} project={project} start={start} />
        </WorkspaceShell>
      )}
    </WithWorkspace>
  ),
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Settings ของ Nerdnuea x Delivery ในกรอบแอปจริง: กดปุ่มกลุ่มเพื่อสลับกลุ่ม แต่ละส่วนเรียงจากบนลงล่าง */
export const Project: Story = {};
/** ค่าที่ตั้งไว้ บรรทัดละค่า จัดกลุ่มตามเรื่อง */
export const Numbers: Story = { args: { start: "numbers" } };
export const Products: Story = { args: { start: "products" } };
/** หน้าแก้สินค้า: ราคาแยกช่องทาง ต้นทุนอื่น และส่วนประกอบ */
export const EditProduct: Story = {
  args: { start: "products" },
  play: (context) => openFirst!(context),
};
/** หน้าว่างของสินค้าใหม่ */
export const AddProduct: Story = {
  args: { start: "products" },
  play: async ({ canvas, userEvent }) =>
    userEvent.click(await canvas.findByRole("button", { name: "เพิ่มสินค้า" })),
};
/** ชื่อยาวและรายการเยอะทุกส่วน */
export const Dense: Story = {
  args: { project: "", start: "cookedMeats" },
  parameters: { db: denseSettingsDb(today()), ...at("") },
};
/** รายการยาว: มีช่องค้นหา */
export const Materials: Story = {
  args: { project: "", start: "materials" },
  parameters: at(""),
};
/** The section a story is about: the others of its group are on the page too. */
const part = async (canvas: Canvas, name: string) =>
  within(await canvas.findByRole("region", { name }));
const openFirst: Story["play"] = async ({ canvas, userEvent }) => {
  await userEvent.click(
    (await canvas.findAllByRole("button", { name: /^รายละเอียด / }))[0],
  );
};
const names: Partial<Record<SettingsSection, string>> = {
  products: "รายการสินค้า",
  finished: "รายการสินค้าสำเร็จรูป",
  cookedMeats: "รายการเนื้อปรุงสุก",
  materials: "รายการวัสดุบรรจุภัณฑ์",
  header: "ข้อมูลเอกสาร",
};
const openTable: Story["play"] = async ({ canvas, userEvent, args }) =>
  userEvent.click(
    (await part(canvas, names[args.start!]!)).getByRole("button", {
      name: "แก้ไข",
    }),
  );
/** กด「แก้ไข」: ทุกแถวแก้ได้พร้อมกัน ปุ่มลบอยู่ท้ายแถว และหัวตารางเหลือ「ยกเลิก」「บันทึก」 */
export const EditingRow: Story = {
  args: { project: "", start: "finished" },
  parameters: at(""),
  play: openTable,
};
export const EditingMeats: Story = {
  args: { project: "", start: "cookedMeats" },
  parameters: at(""),
  play: openTable,
};
/** รายการสินค้าในโหมดแก้ไข: แก้เฉพาะที่ตารางแสดง ส่วนที่เหลืออยู่ในหน้ารายละเอียด */
export const EditingProducts: Story = {
  args: { start: "products" },
  play: openTable,
};
/** แถวที่กดลบ: ยังอยู่จนกว่าจะบันทึก และเลิกลบได้ */
export const MarkedToDelete: Story = {
  args: { project: "", start: "materials" },
  parameters: at(""),
  play: async (context) => {
    await openTable!(context);
    await context.userEvent.click(
      (await part(context.canvas, "รายการวัสดุบรรจุภัณฑ์")).getAllByRole(
        "button",
        {
          name: /^ลบ /,
        },
      )[1],
    );
  },
};
/** ชื่อซ้ำ: บอกทันทีตอนพิมพ์ */
export const DuplicateName: Story = {
  args: { project: "", start: "finished" },
  parameters: at(""),
  play: async (context) => {
    await openTable!(context);
    const input = await context.canvas.findByDisplayValue("น้ำพริกกล่อง");
    await context.userEvent.clear(input);
    await context.userEvent.type(input, "น้ำพริกขวด");
  },
};
/** เพิ่มเนื้อปรุงสุก: แถวใหม่เปิดท้ายรายการ */
export const AddingRow: Story = {
  args: { project: "", start: "cookedMeats" },
  parameters: at(""),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      await canvas.findByRole("button", { name: "เพิ่มเนื้อปรุงสุก" }),
    ),
};
/** จัดลำดับ: ทุกแถวเป็นปุ่มเลื่อน */
export const Ordering: Story = {
  args: { project: "", start: "rawMeats" },
  parameters: at(""),
  play: async ({ canvas, userEvent }) =>
    userEvent.click(
      (await part(canvas, "รายการเนื้อดิบ")).getByRole("button", {
        name: "จัดลำดับ",
      }),
    ),
};
/** Settings กลางของบริษัท */
export const Company: Story = {
  args: { project: "", start: "channels" },
  parameters: at(""),
};
export const CompanyDocuments: Story = {
  args: { project: "", start: "header" },
  parameters: at(""),
};
export const EditingDocuments: Story = {
  ...CompanyDocuments,
  play: openTable,
};
export const RemovedProjects: Story = {
  args: { project: "", start: "removed" },
  parameters: at(""),
};
/** โปรเจกต์อื่น: มีส่วนเดียว จึงไม่มีปุ่มกลุ่ม */
export const OtherProject: Story = {
  args: { project: "nn-x-prg" },
  parameters: at("nn-x-prg"),
};
/** Manager: เห็นเฉพาะรายการที่เพิ่มได้ ไม่มีแก้หรือลบ */
export const ManagerCompany: Story = {
  args: { account: "manager", project: "" },
  parameters: { db: dbFor("manager", db), ...at("", "manager") },
};
/** ข้อมูลตัวอย่างเดิม ยังไม่มีสินค้าสำเร็จรูป */
export const EmptyList: Story = {
  args: { project: "", start: "finished" },
  parameters: { db: seed, ...at("") },
};
export const Dark: Story = {
  args: { start: "products" },
  globals: { theme: "dark" },
};
export const Wide: Story = {
  args: { project: "", start: "materials" },
  globals: wide.globals,
  parameters: { ...wide.parameters, ...at("") },
};
/** มือถือ: ปุ่มกลุ่มอยู่บนสุด */
export const PhoneIndex: Story = {
  globals: phone.globals,
  parameters: phone.parameters,
};
export const PhoneSection: Story = {
  ...PhoneIndex,
  parameters: { ...phone.parameters, ...at("") },
  args: { project: "", start: "finished" },
};
export const PhoneEditing: Story = {
  ...EditingRow,
  ...PhoneIndex,
  parameters: { ...phone.parameters, ...at("") },
};
export const PhoneNumbers: Story = {
  ...PhoneIndex,
  args: { start: "numbers" },
};
export const PhoneProduct: Story = { ...PhoneIndex, ...EditProduct };
