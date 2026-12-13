"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  live,
  mutate,
  projects,
  reservedSlugs,
  salesChannels,
  type ProjectType,
  type Values,
} from "@/lib/store";

const types = [
  { value: "booth", label: "ออกบูธ" },
  { value: "delivery", label: "Delivery" },
];

/** The channels a new project starts with: a booth's cash and QR, a delivery's apps. */
const channelsFor = (config: Values, type: ProjectType) =>
  live(salesChannels(config))
    .filter((c) => (type === "delivery") === (c.settle === "app"))
    .map((c) => c.key);

/** A new project's address: its name in a-z 0-9 and dashes ("Nerdnuea x ICONSIAM" →
 *  `nerdnuea-x-iconsiam`; a Thai name → `project`), with `-2`, `-3`… past a slug a project
 *  or a page already holds. Fixed once saved (the project's id is it). */
export const newSlug = (config: Values, name: string) => {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "project";
  const taken = [...reservedSlugs, ...projects(config).map((p) => p.slug)];
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
};

/** `config.projects` as stored, so keys this form does not know stay. */
const storedProjects = (config: Values): unknown[] => {
  try {
    const rows: unknown = JSON.parse(config.projects ?? "");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return projects(config);
};

/** 「เพิ่มโปรเจกต์」 (the mockup's `addProject`): its type (ออกบูธ / Delivery), name, its first
 *  point of sale, a booth's first and last day, and the channels the point sells on (a booth
 *  starts on เงินสดหน้าบูธ and QR, a delivery on the apps). Saved as one `config` note;
 *  `mutate` issues the point's id and refuses a name or a slug taken, a booth without its days
 *  or a point without a channel. Then the new project's ภาพรวม opens. */
export function AddProjectDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const [type, setType] = useState<ProjectType>("booth");
  const [name, setName] = useState("");
  const [point, setPoint] = useState("");
  const [from, setFrom] = useState(ws.today);
  const [to, setTo] = useState("");
  const [channels, setChannels] = useState(() =>
    channelsFor(ws.db.config, "booth"),
  );
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const booth = type === "booth";
  const valid = name.trim() !== "" && point.trim() !== "";
  const save = async () => {
    let slug = "";
    const saved = await run(() => {
      const latest = latestDatabase();
      slug = newSlug(latest.config, name);
      return mutate(
        latest,
        ws.account,
        "config",
        {
          projects: JSON.stringify([
            ...storedProjects(latest.config),
            {
              name: name.trim(),
              slug,
              type,
              points: [
                {
                  name: point.trim(),
                  ...(booth && { from, to }),
                  channels,
                },
              ],
            },
          ]),
        },
        "",
        ws.today,
      );
    });
    if (!saved) return;
    onClose();
    ws.setTab("projectOverview", slug);
    ws.setToast(
      `เพิ่มแล้ว: ${name.trim()} · จัดสรรของไปจุดขายใหม่ได้ที่ สต๊อก`,
    );
  };
  const edited =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setError("");
    };
  return (
    <Dialog size="sm" title="เพิ่มโปรเจกต์" onClose={onClose}>
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField label="ประเภท">
            <Select
              aria-label="ประเภท"
              value={type}
              onChange={(value) => {
                setType(value as ProjectType);
                setChannels(channelsFor(ws.db.config, value as ProjectType));
                setError("");
              }}
              options={types}
            />
          </FormField>
          <FormField label="ชื่อโปรเจกต์">
            <Input
              aria-label="ชื่อโปรเจกต์"
              required
              data-autofocus
              placeholder="เช่น Nerdnuea x ICONSIAM"
              value={name}
              onChange={(e) => edited(setName)(e.target.value)}
            />
          </FormField>
          <FormField label="ชื่อจุดขาย">
            <Input
              aria-label="ชื่อจุดขาย"
              required
              placeholder="เช่น บูธ ICONSIAM ชั้น G"
              value={point}
              onChange={(e) => edited(setPoint)(e.target.value)}
            />
          </FormField>
          {booth && (
            <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
              <FormField as="div" label="วันเริ่ม">
                <DatePicker
                  aria-label="วันเริ่ม"
                  title="วันเริ่ม"
                  value={from}
                  onChange={edited(setFrom)}
                />
              </FormField>
              <FormField as="div" label="วันจบ">
                <DatePicker
                  aria-label="วันจบ"
                  title="วันจบ"
                  min={from || undefined}
                  value={to}
                  onChange={edited(setTo)}
                />
              </FormField>
            </div>
          )}
          <fieldset className="m-0 grid gap-1 border-0 p-0">
            <legend className="mb-1 p-0 text-label">ช่องทางขาย</legend>
            {live(salesChannels(ws.db.config)).map((c) => (
              <label
                key={c.key}
                className="flex min-h-11 w-fit items-center gap-2"
              >
                <input
                  type="checkbox"
                  className="size-5 accent-accent"
                  checked={channels.includes(c.key)}
                  onChange={(event) =>
                    edited(setChannels)(
                      event.target.checked
                        ? [...channels, c.key]
                        : channels.filter((key) => key !== c.key),
                    )
                  }
                />
                {c.name}
              </label>
            ))}
          </fieldset>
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
            {saving ? "กำลังบันทึก…" : "เพิ่ม"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
