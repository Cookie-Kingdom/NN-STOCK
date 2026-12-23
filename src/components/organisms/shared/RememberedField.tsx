"use client";

import { Combobox } from "@/components/atoms/Combobox";
import { useEntryActions } from "@/components/organisms/shared/useEntryActions";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import { rememberedOptions } from "@/lib/forms";
import type { Remembered } from "@/lib/store";

/** A name of `group` on a form not drawn from `fields()` (a document, a branch's sheet): typed, and
 *  found among the ones remembered, as `EntryFieldControl` does a `history` field. What a name
 *  brings with it is the form's to fill in (`fillRemembered`). */
export function RememberedField({
  ws,
  group,
  ...props
}: { ws: Workspace; group: Remembered } & Omit<
  React.ComponentProps<typeof Combobox>,
  "options" | "history" | "onForget" | "strict" | "add"
>) {
  const { forget } = useEntryActions(ws);
  return (
    <Combobox
      {...props}
      history
      options={rememberedOptions(ws.db, group)}
      onForget={forget && ((name) => forget(group, name))}
    />
  );
}
