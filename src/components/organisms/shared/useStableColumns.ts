"use client";

import { useLayoutEffect, useRef } from "react";

/** As laid out: a dialog still scaling in (`animate-scale-in`) would shrink a `getBoundingClientRect`. */
const sizeOf = (el: Element) => {
  const { width, height } = getComputedStyle(el);
  return { width: parseFloat(width) || 0, height: parseFloat(height) || 0 };
};

/**
 * Keeps a table's columns, and the open row's height, as they were read while a row is
 * edited in place (a `tr` with `data-editing`, from `useRowEdit`'s `rowProps`): the fields
 * and buttons of the open row fit the row instead of resizing it. Spread the returned ref
 * on the `<table>`.
 *
 * While no row is open it measures the head's cells and the body's rows (on each render
 * and on a resize); when one opens, before the paint, it sets those widths with
 * `table-layout: fixed` and the row's height (a floor: a taller field still shows). A screen
 * of another width lets go of them until the row closes.
 */
export function useStableColumns<T extends HTMLTableElement>() {
  const ref = useRef<T>(null);
  const widths = useRef<number[] | null>(null);
  const heights = useRef(new WeakMap<HTMLTableRowElement, number>());

  useLayoutEffect(() => {
    const table = ref.current;
    const cells = table?.tHead?.rows[0]?.cells;
    if (!table || !cells) return;
    if (!table.querySelector("tbody tr[data-editing]")) {
      table.style.removeProperty("table-layout");
      table.style.removeProperty("width");
      for (const cell of cells) cell.style.removeProperty("width");
      widths.current = [table, ...cells].map((el) => sizeOf(el).width);
      for (const row of table.tBodies[0]?.rows ?? []) {
        row.style.removeProperty("height");
        heights.current.set(row, sizeOf(row).height);
      }
      return;
    }
    for (const row of table.querySelectorAll<HTMLTableRowElement>(
      "tbody tr[data-editing]",
    )) {
      const height = heights.current.get(row);
      if (height && !row.style.height) row.style.height = `${height}px`;
    }
    if (table.style.tableLayout === "fixed" || !widths.current) return;
    const [width, ...columns] = widths.current;
    // A head hidden (a phone's one-cell rows) or changed: nothing to hold.
    if (columns.length !== cells.length || !columns.some(Boolean)) return;
    table.style.width = `${width}px`;
    table.style.tableLayout = "fixed";
    [...cells].forEach((cell, i) => (cell.style.width = `${columns[i]}px`));
  });

  // A resize while no row is open: measure again, for the next edit.
  useLayoutEffect(() => {
    const table = ref.current;
    if (!table) return;
    const observer = new ResizeObserver(() => {
      const cells = table.tHead?.rows[0]?.cells;
      if (!cells || table.style.tableLayout === "fixed") return;
      widths.current = [table, ...cells].map((el) => sizeOf(el).width);
    });
    observer.observe(table);
    // The screen turned or resized while a row is open: the widths held are another screen's.
    // Its width only: a phone's keyboard changes the height.
    let screen = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === screen) return;
      screen = window.innerWidth;
      if (table.style.tableLayout !== "fixed") return;
      widths.current = null;
      table.style.removeProperty("table-layout");
      table.style.removeProperty("width");
      for (const cell of table.tHead?.rows[0]?.cells ?? [])
        cell.style.removeProperty("width");
      for (const row of table.tBodies[0]?.rows ?? [])
        row.style.removeProperty("height");
    };
    window.addEventListener("resize", onResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return ref;
}
