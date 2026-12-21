import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor, within } from "storybook/test";
import { removedProjectsDb } from "../../../../.storybook/fixtures";
import {
  WithWorkspace,
  sampleDb,
} from "@/components/organisms/workspace/storyWorkspace";
import { latestDatabase } from "@/lib/persistence";
import { projects, shopProject } from "@/lib/store";
import { ProjectSettings, RemovedProjects } from "./ProjectSettings";

/** A project's 「โปรเจกต์」 card, with the toast under it. */
const Card = ({ project = "nn-x-prg" }: { project?: string }) => (
  <WithWorkspace account="owner">
    {(ws) => (
      <div className="flex flex-col gap-4">
        <ProjectSettings ws={ws} project={project} />
        {ws.toast.message && <p role="status">{ws.toast.message}</p>}
      </div>
    )}
  </WithWorkspace>
);

const meta = {
  title: "Organisms/Owner/ProjectSettings",
  component: Card,
  tags: ["!autodocs"],
  parameters: { db: sampleDb },
} satisfies Meta<typeof Card>;
export default meta;
type Story = StoryObj<typeof meta>;

/** โปรเจกต์อื่น: เปลี่ยนชื่อ และ「ลบโปรเจกต์」 */
export const Other: Story = {};
export const OtherDark: Story = { globals: { theme: "dark" } };

/** โปรเจกต์ของร้าน (Nerdnuea x Delivery): เปลี่ยนชื่อได้ ไม่มีปุ่มลบ */
export const Shop: Story = {
  args: { project: shopProject },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: "ลบโปรเจกต์" }),
    ).not.toBeInTheDocument();
  },
};

/** ชื่อที่โปรเจกต์อื่นใช้อยู่ ขึ้นข้อความแดงทันที และกดบันทึกไม่ได้ */
export const NameTaken: Story = {
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText("ชื่อโปรเจกต์");
    await userEvent.clear(input);
    await userEvent.type(input, "nerdnuea x delivery");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "มีรายการนี้อยู่แล้ว",
    );
    await expect(canvas.getByRole("button", { name: "บันทึก" })).toBeDisabled();
  },
};

/** บันทึกชื่อใหม่: slug เดิม ชื่อเปลี่ยน */
export const Rename: Story = {
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText("ชื่อโปรเจกต์");
    await userEvent.clear(input);
    await userEvent.type(input, "Paragon Pop-up");
    await userEvent.click(canvas.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(
        projects(latestDatabase().config).find((p) => p.slug === "nn-x-prg"),
      ).toEqual({ slug: "nn-x-prg", name: "Paragon Pop-up" }),
    );
  },
};

/** 「ลบโปรเจกต์」 ถามก่อน แล้วโปรเจกต์ถูกซ่อน (removed) */
export const Delete: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "ลบโปรเจกต์" }));
    const dialog = within(await canvas.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "ยืนยัน" }));
    await waitFor(() =>
      expect(
        projects(latestDatabase().config).find((p) => p.slug === "nn-x-prg")
          ?.removed,
      ).toBe("1"),
    );
  },
};

const Removed = () => (
  <WithWorkspace account="owner">
    {(ws) => (
      <div className="flex flex-col gap-4">
        <RemovedProjects ws={ws} />
        {ws.toast.message && <p role="status">{ws.toast.message}</p>}
      </div>
    )}
  </WithWorkspace>
);

/** โปรเจกต์ที่ลบแล้ว (หน้า Settings ของร้าน): Paragon มีบันทึกอยู่ ลบถาวรไม่ได้ ·
 *  ICONSIAM ไม่มีบันทึก ลบถาวรได้ */
export const RemovedList: Story = {
  parameters: { db: removedProjectsDb() },
  render: () => <Removed />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "ลบถาวร Nerdnuea x Paragon" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "ลบถาวร Nerdnuea x ICONSIAM" }),
    ).toBeEnabled();
  },
};
export const RemovedListDark: Story = {
  ...RemovedList,
  play: undefined,
  globals: { theme: "dark" },
};

/** 「กู้คืน」: โปรเจกต์กลับมา (ไม่มี removed) */
export const Restore: Story = {
  parameters: { db: removedProjectsDb() },
  render: () => <Removed />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "กู้คืน Nerdnuea x Paragon" }),
    );
    await waitFor(() =>
      expect(
        projects(latestDatabase().config).find((p) => p.slug === "nn-x-prg"),
      ).toEqual({ slug: "nn-x-prg", name: "Nerdnuea x Paragon" }),
    );
  },
};
