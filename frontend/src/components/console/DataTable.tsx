"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  sort?: (row: T) => string | number | null | undefined;
  align?: "left" | "right" | "center";
  width?: string;
}

type SortState = { key: string; dir: "asc" | "desc" } | null;

const PAGE_SIZES = [10, 25, 50, 100];

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  loading,
  initialSort = null,
  pageSize: initialPageSize = 25,
  onRowClick,
  emptyTitle = "No records found",
  emptyText = "Nothing matches the filters above.",
  noun = "record",
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  loading?: boolean;
  initialSort?: SortState;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  emptyTitle?: string;
  emptyText?: ReactNode;
  noun?: string;
}) {
  const [sort, setSort] = useState<SortState>(initialSort);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const get = col.sort;
    const factor = sort!.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x == null || x === "") return 1;
      if (y == null || y === "") return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * factor;
      return String(x).localeCompare(String(y), undefined, { numeric: true }) * factor;
    });
  }, [rows, columns, sort]);

  useEffect(() => setPage(1), [rows]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages);
  const start = (current - 1) * pageSize;
  const visible = sorted.slice(start, start + pageSize);

  function toggleSort(key: string) {
    setSort((s) => (s?.key === key ? (s.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" }));
  }

  const plural = (n: number) => `${n.toLocaleString()} ${noun}${n === 1 ? "" : "s"}`;

  return (
    <>
      <div className="c-table-wrap">
        <table className="c-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={c.align === "right" ? "r" : c.align === "center" ? "c" : undefined}
                  style={c.width ? { width: c.width } : undefined}
                  aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  {c.sort ? (
                    <button type="button" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      <span className="arrow" aria-hidden>
                        {sort?.key === c.key ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading &&
              Array.from({ length: 6 }, (_, i) => (
                <tr key={`sk${i}`}>
                  {columns.map((c, j) => (
                    <td key={c.key}>
                      <div className="c-skeleton" style={{ width: `${45 + ((i * 7 + j * 13) % 45)}%` }} />
                    </td>
                  ))}
                </tr>
              ))}
            {!loading &&
              visible.map((row) => (
                <tr
                  key={rowKey(row)}
                  className={onRowClick ? "clickable" : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={c.align === "right" ? "r" : c.align === "center" ? "c" : undefined}>
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            {!loading && sorted.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="c-empty">
                  <strong>{emptyTitle}</strong>
                  {emptyText}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="c-pager">
        <span className="num">
          {loading
            ? "Loading…"
            : sorted.length === 0
              ? `0 ${noun}s`
              : `Showing ${start + 1}–${Math.min(start + pageSize, sorted.length)} of ${plural(sorted.length)}`}
        </span>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2">
            Rows per page
            <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}>
              {PAGE_SIZES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="pages">
            <button type="button" onClick={() => setPage(current - 1)} disabled={current <= 1} aria-label="Previous page">
              <Icon name="chevronLeft" size={14} />
            </button>
            {pageList(current, pages).map((p, i) =>
              p === 0 ? (
                <span key={`gap${i}`} className="px-1">…</span>
              ) : (
                <button key={p} type="button" onClick={() => setPage(p)} aria-current={p === current ? "page" : undefined}>
                  {p}
                </button>
              )
            )}
            <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pages} aria-label="Next page">
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function pageList(current: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, current - 1, current, current + 1]);
  const list = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: number[] = [];
  for (const p of list) {
    if (out.length && p - out[out.length - 1]! > 1) out.push(0);
    out.push(p);
  }
  return out;
}
