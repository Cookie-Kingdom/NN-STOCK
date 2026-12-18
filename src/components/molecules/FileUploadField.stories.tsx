import { useState } from "react";
import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { pick } from "../../../.storybook/pick";
import { FileUploadField, type FileUploadItem } from "./FileUploadField";

const meta = {
  title: "Molecules/FileUploadField",
  component: FileUploadField,
  args: {
    label: "ใบส่งของ",
    accept: "image/*,application/pdf",
    onFile: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileUploadField>;

export default meta;
type Story = StoryObj<typeof meta>;

type Props = ComponentProps<typeof FileUploadField>;

const state = pick<Partial<Props>>("สถานะ", {
  ยังไม่เลือก: {},
  เลือกไฟล์แล้ว: {
    optional: true,
    fileName: "invoice-PO-2026-0001.pdf",
    fileSize: 340 * 1024,
    hint: "แนบ Invoice ของร้านขายเนื้อ เติมทีหลังได้",
  },
  จำกัดขนาด: {
    label: "รูปเนื้อรมควันก่อนส่ง",
    maxBytes: 2 * 1024 * 1024,
    oversizeMessage: "รูปใหญ่เกิน 2 MB กรุณาเลือกรูปที่เล็กกว่านี้",
    hint: "JPG หรือ PNG",
  },
});

const preview = pick("preview", {
  ไม่มี: undefined,
  รูปตัวอย่าง: (
    <div className="mt-2 grid size-16 place-items-center rounded-md bg-accent/15 text-caption text-accent">
      LOGO
    </div>
  ),
});

/** Pick the state in Controls:
 *  - ยังไม่เลือก: the dashed box holds just the picker
 *  - เลือกไฟล์แล้ว: `fileName` (and `fileSize`) prints "เลือกแล้ว: … (340 KB)" under
 *    the picker; `hint` sits below the box
 *  - จำกัดขนาด: `maxBytes` prints "รองรับไฟล์ไม่เกิน 2 MB" and refuses an oversize
 *    file — `onFile` is not called, the chosen name stays and the message shows inside
 *    the box. Pick a file over 2 MB to see it.
 *  - `preview`: rendered inside the box under the picker, e.g. the current logo */
export const Default: StoryObj<Props & { state: Partial<Props> }> = {
  argTypes: {
    state: state.argType,
    preview: preview.argType,
  },
  args: {
    state: state.initial,
    preview: preview.initial,
  },
  render: ({ state, ...args }) => <FileUploadField {...args} {...state} />,
};

function LogoUpload() {
  const [name, setName] = useState("");
  return (
    <FileUploadField
      label="โลโก้ร้าน"
      accept="image/*"
      maxBytes={1024 * 1024}
      fileName={name}
      hint="ใช้บนหัวเอกสาร"
      onFile={(file) => setName(file?.name ?? "")}
    />
  );
}

/** `onFile` hands the File back; the caller keeps the name and any preview. */
export const Interactive: Story = { render: () => <LogoUpload /> };

function NoteFiles({ saved = [] }: { saved?: FileUploadItem[] }) {
  const [items, setItems] = useState<FileUploadItem[]>(saved);
  return (
    <FileUploadField
      multiple
      label="ใบเสร็จ"
      accept="image/*,application/pdf"
      maxTotalBytes={5 * 1024 * 1024}
      items={items}
      onFiles={(files) => setItems([...items, ...files])}
      onRemove={(index) => setItems(items.filter((_, i) => i !== index))}
    />
  );
}

/** `multiple`: each pick appends to the list, each file with its size and a ×. The box
 *  says "รองรับไฟล์รวมไม่เกิน 5 MB · ใช้ไป … / 5 MB". A file of any size goes in while the
 *  total stays within 5 MB; one that would take it past is refused and named in the
 *  message, and the listed files stay. (`maxBytes` would add a per-file limit too.) */
export const Multiple: Story = { render: () => <NoteFiles /> };

/** Editing a note: its saved files are listed with no size (they are uploaded already and
 *  take no room); 4 MB picked here leaves room for 1 MB more, so a 1.5 MB pick is refused. */
export const MultipleNearLimit: Story = {
  render: () => (
    <NoteFiles
      saved={[
        { name: "ใบเสร็จเดิม.pdf" },
        { name: "invoice-1.pdf", size: 2 * 1024 * 1024 },
        { name: "invoice-2.jpg", size: 2 * 1024 * 1024 },
      ]}
    />
  ),
};
