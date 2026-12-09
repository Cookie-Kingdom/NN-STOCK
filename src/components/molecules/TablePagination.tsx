"use client";

import { Fragment, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/atoms/Button";

const pageSize = 10; // Phones first: every table shows at most 10 rows a page.

export function usePagination(total: number, resetKey = "") {
  const [state, setState] = useState({ key: resetKey, page: 1 });
  if (state.key !== resetKey) setState({ key: resetKey, page: 1 });
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, state.key === resetKey ? state.page : 1);
  if (state.key === resetKey && page !== state.page)
    setState({ ...state, page });
  return {
    start: (page - 1) * pageSize,
    end: Math.min(page * pageSize, total),
    page,
    totalPages,
    setPage: (next: number) =>
      setState({
        key: resetKey,
        page: Math.max(1, Math.min(totalPages, next)),
      }),
  };
}

export function TablePagination({
  total,
  start,
  end,
  page,
  totalPages,
  setPage,
}: ReturnType<typeof usePagination> & { total: number }) {
  if (total <= pageSize) return null;
  const pages = (
    totalPages <= 7
      ? Array.from({ length: totalPages }, (_, i) => i + 1)
      : [...new Set([1, page - 1, page, page + 1, totalPages])]
  )
    .filter((number) => number >= 1 && number <= totalPages)
    .sort((a, b) => a - b);
  return (
    <nav
      aria-label="แบ่งหน้าตาราง"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3 text-body-sm max-md:px-2.5"
    >
      <span className="text-text-secondary tabular-nums" aria-live="polite">
        {start + 1}–{end} จาก {total} รายการ
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <Button
          size="sm"
          aria-label="หน้าก่อนหน้า"
          icon={<ChevronLeft />}
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        />
        {pages.map((number, index) => (
          <Fragment key={number}>
            {index > 0 && number > pages[index - 1] + 1 && (
              <span aria-hidden className="px-1 text-text-secondary">
                …
              </span>
            )}
            <Button
              size="sm"
              variant={number === page ? "primary" : "secondary"}
              aria-label={`ไปหน้า ${number}`}
              aria-current={number === page ? "page" : undefined}
              className="tabular-nums"
              onClick={() => setPage(number)}
            >
              {number}
            </Button>
          </Fragment>
        ))}
        <Button
          size="sm"
          aria-label="หน้าถัดไป"
          icon={<ChevronRight />}
          disabled={page === totalPages}
          onClick={() => setPage(page + 1)}
        />
      </div>
    </nav>
  );
}
