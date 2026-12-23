"use client";

import {
  Children,
  Fragment,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type ComponentProps,
} from "react";
import { ScrollX } from "@/components/atoms/ScrollX";
import { TablePagination, usePagination } from "./TablePagination";

/** Flatten row arrays and fragments before counting, excluding conditional empty rows. */
function rowsOf(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment
      ? // Two fragments' rows share their inner keys: each takes its fragment's too.
        rowsOf(child.props.children).map((row) =>
          isValidElement(row)
            ? cloneElement(row, { key: `${child.key}${row.key}` })
            : row,
        )
      : [child],
  );
}

export function PaginatedTable({
  children,
  paginate = true,
  resetKey = "",
}: {
  children: ReactElement<ComponentProps<"table">>;
  paginate?: boolean;
  resetKey?: string;
}) {
  const sections = Children.toArray(children.props.children);
  const total = sections.reduce<number>(
    (count, section) =>
      count +
      (isValidElement<{ children?: ReactNode }>(section) &&
      section.type === "tbody"
        ? rowsOf(section.props.children).length
        : 0),
    0,
  );
  const pagination = usePagination(total, resetKey);
  const body = sections.map((section, index) => {
    if (
      !paginate ||
      !isValidElement<{ children?: ReactNode }>(section) ||
      section.type !== "tbody"
    )
      return section;
    const rows = rowsOf(section.props.children);
    const offset = sections
      .slice(0, index)
      .reduce<number>(
        (count, previous) =>
          count +
          (isValidElement<{ children?: ReactNode }>(previous) &&
          previous.type === "tbody"
            ? rowsOf(previous.props.children).length
            : 0),
        0,
      );
    const start = Math.max(0, pagination.start - offset);
    const end = Math.max(0, pagination.end - offset);
    return cloneElement(section, {}, rows.slice(start, end));
  });
  return (
    <>
      <ScrollX className="relative">{cloneElement(children, {}, body)}</ScrollX>
      {paginate && <TablePagination total={total} {...pagination} />}
    </>
  );
}
