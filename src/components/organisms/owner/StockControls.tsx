"use client";

import { useState } from "react";
import { Select } from "@/components/atoms/Select";
import { TableFilter } from "@/components/molecules/TableFilter";
import type { Workspace } from "@/components/organisms/workspace/useWorkspace";
import {
  branches,
  centralPlace,
  live,
  placeLabel,
  places,
  placesOf,
  projects,
} from "@/lib/store";
import type { Quantity } from "@/lib/units";

const all = { value: "", label: "ทั้งหมด" };

/** The Project and ที่เก็บ filters of a stock page: `shows` keeps an item that holds something
 *  (a balance that is not zero) at one of the places picked, by what it holds at every place. `project`: that project's page, with its own places alone and
 *  no Project filter. `grouped`: the projects whose balances share one column (`ProjectsCell`),
 *  none on a project's page or once the filters pick a project; `apart`: whether a place has a
 *  column of its own. */
export function usePlaceFilter(ws: Workspace, project?: string) {
  const { config } = ws.db;
  const [pickedProject, setProject] = useState("");
  const [pickedPlace, setPlace] = useState("");
  const list = live(projects(config));
  // One deleted since it was picked reads as ทั้งหมด.
  const of =
    project ??
    (list.some((p) => p.slug === pickedProject) ? pickedProject : "");
  const spots = of ? placesOf(of) : places(config);
  const place = spots.includes(pickedPlace) ? pickedPlace : "";
  const active = !!place || (!project && !!of);
  const own = project
    ? []
    : places(config).filter(
        (at) => at !== centralPlace && !branches.some((b) => b === at),
      );
  const picked = own.find((at) => at === place || at === of);
  return {
    grouped: picked ? [] : own,
    apart: (at: string) => at === picked || !own.includes(at),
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
                label: placeLabel(config, value),
              })),
            ]}
          />
        </TableFilter>
      </>
    ),
  };
}
