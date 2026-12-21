"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { ConfirmDialog } from "@/components/molecules/ConfirmDialog";
import { DayCard } from "@/components/molecules/DayCard";
import { FormField } from "@/components/molecules/FormField";
import { PurgeButton, RestoreButton } from "@/components/molecules/RowOrder";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import {
  mutate,
  nameTaken,
  projectName,
  projects,
  purgeBlock,
  purgeConfigRow,
  restoreConfigRow,
  shopProject,
  type Project,
} from "@/lib/store";

const note = "mx-5 mt-3 mb-1 text-caption text-text-secondary max-md:mx-4";

/** A project's name and, unless it is the shop's, 「ลบโปรเจกต์」: the Owner's. A rename is one
 *  `config` note of `config.projects` with the name changed (the slug, its address and what its
 *  notes store, stays); a delete flags it `removed` after a popup asks (`ConfirmDialog`), then
 *  Overview opens. A deleted project is restored or deleted for good from the shop's Settings
 *  (`RemovedProjects`). */
export function ProjectSettings({
  ws,
  project,
}: {
  ws: Workspace;
  project: string;
}) {
  const { db, account, today } = ws;
  const saved = projectName(db.config, project);
  const [name, setName] = useState(saved);
  const [removing, setRemoving] = useState(false);
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  // Said as it is typed, as `mutate` would refuse it.
  const refused = nameTaken(
    projects(db.config).map((p) => ({ ...p, id: p.slug })),
    project,
    name,
  );
  const shop = project === shopProject;
  const change = (row: Partial<Project>) =>
    run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        account,
        "config",
        {
          projects: JSON.stringify(
            projects(latest.config).map((p) =>
              p.slug === project ? { ...p, ...row } : p,
            ),
          ),
        },
        "",
        today,
      );
    });
  const unchanged = name.trim() === saved;
  const rename = async () => {
    if (!name.trim() || refused || unchanged) return;
    if (await change({ name: name.trim() }))
      ws.setToast(`บันทึกแล้ว: ${name.trim()}`);
  };
  const remove = async () => {
    if (!(await change({ removed: "1" }))) return;
    setRemoving(false);
    ws.setTab(account.homeTab);
    ws.setToast(`ลบแล้ว: ${saved}`);
  };
  return (
    <DayCard aria-label="โปรเจกต์" title="โปรเจกต์" className="xl:max-w-2xl">
      <p className={note}>
        {shop
          ? "เปลี่ยนชื่อได้ ชื่อใหม่จะขึ้นในเมนูและบันทึกเดิมทั้งหมด โปรเจกต์ของร้านลบไม่ได้"
          : "เปลี่ยนชื่อได้ ชื่อใหม่จะขึ้นในเมนูและบันทึกเดิมทั้งหมด ลบแล้วโปรเจกต์จะหายจากเมนูและฟอร์มใหม่ ส่วนยอดที่เคยจดยังนับตามเดิม และกู้คืนได้ในหน้า Settings ของร้าน"}
      </p>
      <form
        noValidate
        className="flex flex-col gap-3 px-5 pt-2 pb-4 max-md:px-4"
        onSubmit={(event) => {
          event.preventDefault();
          void rename();
        }}
      >
        <FormField label="ชื่อโปรเจกต์">
          <Input
            autoComplete="off"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
          />
        </FormField>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {(refused || (error && !removing)) && (
            <span
              role="alert"
              className="mr-auto text-body-sm text-danger max-md:basis-full"
            >
              {refused || error}
            </span>
          )}
          {!shop && (
            <Button
              tone="danger"
              disabled={saving}
              onClick={() => {
                setError("");
                setRemoving(true);
              }}
            >
              ลบโปรเจกต์
            </Button>
          )}
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={!name.trim() || !!refused || unchanged || saving}
            icon={saving && !removing ? <Spinner /> : undefined}
          >
            บันทึก
          </Button>
        </div>
      </form>
      {removing && (
        <ConfirmDialog
          title="ลบโปรเจกต์"
          saving={saving}
          error={error}
          onConfirm={remove}
          onClose={() => {
            setError("");
            setRemoving(false);
          }}
        >
          ลบ「{saved}」? จะหายจากเมนูและฟอร์มใหม่ ส่วนยอดที่เคยจดยังนับตามเดิม
          และกู้คืนได้ในหน้า Settings ของร้าน
        </ConfirmDialog>
      )}
    </DayCard>
  );
}

/** A project's own Settings page (/owner/<slug>/settings), the project in view's. */
export const ProjectConfigPage = ({ ws }: { ws: Workspace }) => (
  <ProjectSettings ws={ws} project={ws.project} />
);

/** 「โปรเจกต์ที่ลบแล้ว」 on the shop's Settings: each deleted project with 「กู้คืน」
 *  (`restoreConfigRow`) and 「ลบถาวร」 (`purgeConfigRow`, off while a note names it:
 *  `purgeBlock`). None deleted: no section. */
export function RemovedProjects({ ws }: { ws: Workspace }) {
  const { db, account, today } = ws;
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  const removed = projects(db.config).filter((p) => p.removed);
  if (!removed.length) return null;
  const restore = async (p: Project) => {
    setError("");
    const next = await run(() =>
      restoreConfigRow(latestDatabase(), account, "projects", p.slug, today),
    );
    if (next) ws.setToast(`กู้คืนแล้ว: ${p.name}`);
  };
  const purge = async (p: Project) => {
    const next = await run(() =>
      purgeConfigRow(latestDatabase(), account, "projects", p.slug, today),
    );
    if (next) ws.setToast(`ลบถาวรแล้ว: ${p.name}`);
    return next;
  };
  return (
    <DayCard aria-label="โปรเจกต์ที่ลบแล้ว" title="โปรเจกต์ที่ลบแล้ว">
      <p className={note}>
        กู้คืนแล้วโปรเจกต์กลับมาในเมนูและฟอร์ม
        ลบถาวรได้เมื่อไม่มีบันทึกใดใช้โปรเจกต์นั้น
      </p>
      {error && (
        <p
          role="alert"
          className="mx-5 my-1 text-body-sm text-danger max-md:mx-4"
        >
          {error}
        </p>
      )}
      <ul className="m-0 list-none px-5 pb-3 max-md:px-4">
        {removed.map((p) => (
          <li
            key={p.slug}
            className="flex items-center justify-between gap-3 border-b border-border py-1 last:border-b-0"
          >
            <span className="min-w-0 text-body-sm wrap-anywhere">{p.name}</span>
            <span className="inline-flex flex-none items-center">
              <RestoreButton
                name={p.name}
                disabled={saving}
                onRestore={() => restore(p)}
              />
              <PurgeButton
                name={p.name}
                blocked={purgeBlock(db, "projects", p.slug)}
                disabled={saving}
                saving={saving}
                error={error}
                onOpen={() => setError("")}
                onPurge={() => purge(p)}
              />
            </span>
          </li>
        ))}
      </ul>
    </DayCard>
  );
}
