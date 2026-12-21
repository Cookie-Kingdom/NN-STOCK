"use client";

import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Spinner } from "@/components/atoms/Spinner";
import { Dialog } from "@/components/molecules/Dialog";
import { FormField } from "@/components/molecules/FormField";
import { useSaveMutation } from "@/components/organisms/shared/useSaveMutation";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { latestDatabase } from "@/lib/persistence";
import { mutate, nameTaken, projects } from "@/lib/store";

/** 「สร้างโปรเจกต์」, the last row of the sidebar's projects: the new project's name only. Saved
 *  as one `config` note with the project added to `config.projects`; `mutate` gives it its
 *  slug (its address) and refuses a name a project already goes by. Then its Finance opens. */
export function CreateProjectDialog({
  ws,
  onClose,
}: {
  ws: Workspace;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const { error, setError, run, saving } = useSaveMutation("บันทึกไม่สำเร็จ");
  // Said as it is typed, as `mutate` would refuse it.
  const refused = nameTaken(
    projects(ws.db.config).map((p) => ({ id: p.slug, name: p.name })),
    "",
    name,
  );
  const save = async () => {
    if (!name.trim() || refused) return;
    const next = await run(() => {
      const latest = latestDatabase();
      return mutate(
        latest,
        ws.account,
        "config",
        {
          projects: JSON.stringify([
            ...projects(latest.config),
            { name: name.trim() },
          ]),
        },
        "",
        ws.today,
      );
    });
    if (!next) return;
    onClose();
    ws.setTab("projectFinance", projects(next.config).at(-1)!.slug);
    ws.setToast(`สร้างแล้ว: ${name.trim()}`);
  };
  return (
    <Dialog
      size="sm"
      title="สร้างโปรเจกต์"
      onClose={saving ? () => {} : onClose}
    >
      <form
        noValidate
        className="flex min-h-0 flex-auto flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="flex min-h-0 flex-auto flex-col gap-4 overflow-y-auto px-6.5 py-5 max-md:px-4">
          <FormField label="ชื่อโปรเจกต์">
            <Input
              data-autofocus
              autoComplete="off"
              placeholder="เช่น Nerdnuea x ICONSIAM"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError("");
              }}
            />
          </FormField>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6.5 py-3 max-md:px-4">
          {(error || refused) && (
            <span role="alert" className="mr-auto text-body-sm text-danger">
              {error || refused}
            </span>
          )}
          <Button tone="danger" disabled={saving} onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            tone="success"
            type="submit"
            variant="primary"
            disabled={!name.trim() || !!refused || saving}
            icon={saving ? <Spinner /> : undefined}
          >
            {saving ? "กำลังบันทึก…" : "บันทึก"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
