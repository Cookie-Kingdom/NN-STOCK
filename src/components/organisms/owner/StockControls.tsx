"use client";

import { useState } from "react";
import { Select } from "@/components/atoms/Select";
import { TableFilter } from "@/components/molecules/TableFilter";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  live,
  placeLabel,
  places,
  placesOf,
  projects,
  shopProject,
} from "@/lib/store";
import type { Quantity } from "@/lib/units";

export const transit = "ระหว่างส่ง";
const all = { value: "", label: "ทั้งหมด" };

/** The Project and ที่เก็บ filters of a stock page: `shows` keeps an item that holds something
 *  (a balance that is not zero) at one of the places picked, by what it holds at every place
 *  and on its way (`transit`). `project`: that project's page, with its own places alone and
 *  no Project filter. */
export function usePlaceFilter(ws: Workspace, project?: string) {
  const { config } = ws.db;
  const [pickedProject, setProject] = useState("");
  const [pickedPlace, setPlace] = useState("");
  const list = live(projects(config));
  // One deleted since it was picked reads as ทั้งหมด.
  const of =
    project ??
    (list.some((p) => p.slug === pickedProject) ? pickedProject : "");
  const spots = [
    ...(of ? placesOf(of) : places(config)),
    // Only a branch waits for a transfer.
    ...(!of || of === shopProject ? [transit] : []),
  ];
  const place = spots.includes(pickedPlace) ? pickedPlace : "";
  const active = !!place || (!project && !!of);
  return {
    active,
    key: `${of}|${place}`,
    shows: (held: Record<string, Quantity>) =>
      !active ||
      (place ? [place] : spots).some((at) => held[at] && !held[at].isZero()),
    controls: (
      <>
        {!project && (
          <TableFilter label="Project" className="max-md:contents">
            <Select
              variant="filter"
              className="max-xl:flex-1"
              value={of}
              onChange={setProject}
              options={[
                all,
                ...list.map((p) => ({ value: p.slug, label: p.name })),
              ]}
            />
          </TableFilter>
        )}
        <TableFilter label="ที่เก็บ" className="max-md:contents">
          <Select
            variant="filter"
            className="max-xl:flex-1"
            value={place}
            onChange={setPlace}
            options={[
              all,
              ...spots.map((value) => ({
                value,
                label: value === transit ? transit : placeLabel(config, value),
              })),
            ]}
          />
        </TableFilter>
      </>
    ),
  };
}
