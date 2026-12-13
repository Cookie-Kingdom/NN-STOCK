"use client";

import { useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { DatePicker } from "@/components/atoms/DatePicker";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { Muted } from "@/components/atoms/Text";
import { DayCard } from "@/components/molecules/DayCard";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { Cell, StockTable } from "@/components/organisms/branch/BranchStock";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { dateLabel, fmt } from "@/lib/format";
import { latestDatabase } from "@/lib/persistence";
import {
  live,
  mutate,
  pointOpen,
  projects,
  projectTypes,
  salesChannels,
  type Point,
  type Values,
} from "@/lib/store";

/** A point's state on `today` (the mockup's Settings): selling, not started, or ended. */
export const pointState = (pt: Pick<Point, "from" | "to">, today: string) =>
  pointOpen(pt, today)
    ? { label: "เปิดขาย", tone: "success" as const }
    : pt.from && pt.from > today
      ? { label: "ยังไม่เริ่ม", tone: "warning" as const }
      : { label: "จบแล้ว", tone: "neutral" as const };

/** `config.projects` as stored, so keys this page does not know stay. */
const storedProjects = (config: Values): Values[] => {
  try {
    const rows: unknown = JSON.parse(config.projects ?? "");
    if (Array.isArray(rows)) return rows;
  } catch {}
  return projects(config) as unknown as Values[];
};

/** The point being added (no `id`) to `project`, or edited. */
export type PointDraft = {
  project: string;
  id?: string;
  name: string;
  from: string;
  to: string;
  rent: string;
  channels: string[];
};

/** 「จุดขาย」 of Settings (2026-12-13, the mockup's table): every point of every live project,
 *  its type (a booth's rent under it), its channels and its state on `today` (เปิดขาย /
 *  ยังไม่เริ่ม / จบแล้ว); 「แก้ไข」 renames it or changes its days, rent and channels and
 *  「เพิ่มจุดขาย」 adds one to a project (`PointDialog`). A project itself is added from the
 *  sidebar (AddProjectDialog). */
export function SettingsPoints({ ws }: { ws: Workspace }) {
  const { db, today } = ws;
  const [draft, setDraft] = useState<PointDraft | null>(null);
  const list = live(projects(db.config));
  const channelName = new Map(
    salesChannels(db.config).map((c) => [c.key, c.name]),
  );
  return (
    <DayCard
      aria-label="จุดขาย"
      title="จุดขาย"
      aside={
        <Button
          size="sm"
          onClick={() =>
            setDraft({
              project: list[0]?.id ?? "",
              name: "",
              from: today,
              to: "",
              rent: "",
              channels: [],
            })
          }
        >
          เพิ่มจุดขาย
        </Button>
      }
    >
      <p className="mx-5 mt-3 mb-1 text-caption text-text-secondary max-md:mx-4">
        จุดขายของแต่ละโปรเจกต์ บูธขายเฉพาะระหว่างวันเริ่มถึงวันจบ
        เพิ่มโปรเจกต์ได้ที่ปุ่ม「+ เพิ่ม」ในเมนูโปรเจกต์
      </p>
      <StockTable
        paginate={false}
        columns={["โปรเจกต์", "จุดขาย", "ประเภท", "ช่องทาง", "สถานะ", ""]}
      >
        {list.flatMap((p) =>
          p.points.map((pt) => {
            const state = pointState(pt, today);
            return (
              <tr key={pt.id}>
                <Cell>{p.name}</Cell>
                <Cell className="font-semibold">{pt.name}</Cell>
                <Cell className="whitespace-nowrap">
                  {projectTypes[p.type]}
                  {p.type === "booth" && pt.from && (
                    <Muted as="span" className="block text-caption">
                      {dateLabel(pt.from)} – {pt.to ? dateLabel(pt.to) : "—"}
                    </Muted>
                  )}
                  {pt.rent !== null && (
                    <Muted as="span" className="block text-caption">
                      ค่าเช่าที่{" "}
                      <span className="text-accent">{fmt(pt.rent)}</span> บาท
                    </Muted>
                  )}
                </Cell>
                <Cell className="text-body-sm">
                  {pt.channels.map((key) => channelName.get(key)).join(", ") ||
                    "—"}
                </Cell>
                <Cell>
                  <Badge tone={state.tone}>{state.label}</Badge>
                </Cell>
                <Cell right className="py-0">
                  <Button
                    variant="link"
                    className="min-h-11 px-2"
                    aria-label={`แก้ไข ${pt.name}`}
                    onClick={() =>
                      setDraft({
                        project: p.id,
                        id: pt.id,
                        name: pt.name,
                        from: pt.from,
                        to: pt.to,
                        rent: pt.rent === null ? "" : String(pt.rent),
                        channels: pt.channels,
                      })
                    }
                  >
                    แก้ไข
                  </Button>
                </Cell>
              </tr>
            );
          }),
        )}
      </StockTable>
      {draft && (
        <PointDialog ws={ws} point={draft} onClose={() => setDraft(null)} />
      )}
    </DayCard>
  );
}

/** Adds a point to a project, or changes one: its name, a booth's first and last day and rent,
 *  and the channels it sells on. Saved as one `config` note of `projects` with only this point
 *  changed; `mutate` issues a new point's id (`pt-<n>`) and refuses a name taken, a booth
 *  without its days or a point with no channel. */
export function PointDialog({
  ws,
  point,
  onClose,
}: {
  ws: Workspace;
  point: PointDraft;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(point);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const list = live(projects(ws.db.config));
  const booth = list.find((p) => p.id === draft.project)?.type === "booth";
  const set = (change: Partial<PointDraft>) => {
    setDraft({ ...draft, ...change });
    setError("");
  };
  const save = async () => {
    const saved = await run(() => {
      const latest = latestDatabase();
      const row = {
        ...(draft.id && { id: draft.id }),
        name: draft.name.trim(),
        from: booth ? draft.from : "",
        to: booth ? draft.to : "",
        rent: booth ? draft.rent.trim() : "",
        channels: draft.channels,
      };
      return mutate(
        latest,
        ws.account,
        "config",
        {
          projects: JSON.stringify(
            storedProjects(latest.config).map((p) => {
              if (p.id !== draft.project) return p;
              const pts = (Array.isArray(p.points)
                ? p.points
                : []) as unknown as Values[];
              return {
                ...p,
                points: draft.id
                  ? pts.map((pt) =>
                      pt.id === draft.id ? { ...pt, ...row } : pt,
                    )
                  : [...pts, row],
              };
            }),
          ),
        },
        "",
        ws.today,
      );
    });
    if (!saved) return;
    onClose();
    ws.setToast(`บันทึกแล้ว: ${draft.name.trim()}`);
  };
  return (
    <Dialog
      size="sm"
      title={draft.id ? `แก้ไขจุดขาย ${point.name}` : "เพิ่มจุดขาย"}
      onClose={onClose}
    >
      <form
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.name.trim()) void save();
        }}
      >
        <div className="grid min-h-0 scroll-area gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          {!draft.id && (
            <FormField label="โปรเจกต์">
              <Select
                aria-label="โปรเจกต์"
                value={draft.project}
                options={list.map((p) => ({ value: p.id, label: p.name }))}
                onChange={(project) => set({ project })}
              />
            </FormField>
          )}
          <FormField label="ชื่อจุดขาย">
            <Input
              aria-label="ชื่อจุดขาย"
              required
              data-autofocus
              placeholder="เช่น บูธ ICONSIAM ชั้น G"
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </FormField>
          {booth && (
            <>
              <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
                <FormField as="div" label="วันเริ่ม">
                  <DatePicker
                    aria-label="วันเริ่ม"
                    title="วันเริ่ม"
                    value={draft.from}
                    onChange={(from) => set({ from })}
                  />
                </FormField>
                <FormField as="div" label="วันจบ">
                  <DatePicker
                    aria-label="วันจบ"
                    title="วันจบ"
                    min={draft.from || undefined}
                    value={draft.to}
                    onChange={(to) => set({ to })}
                  />
                </FormField>
              </div>
              <FormField label="ค่าเช่าที่ (บาท)">
                <Input
                  aria-label="ค่าเช่าที่ (บาท)"
                  inputMode="decimal"
                  value={draft.rent}
                  onChange={(e) => set({ rent: e.target.value })}
                />
              </FormField>
            </>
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
                  checked={draft.channels.includes(c.key)}
                  onChange={(event) =>
                    set({
                      channels: event.target.checked
                        ? [...draft.channels, c.key]
                        : draft.channels.filter((key) => key !== c.key),
                    })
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
            disabled={!draft.name.trim() || saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
