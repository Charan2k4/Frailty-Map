"use client";

import { ChartColumn, Table } from "lucide-react";
import { useState } from "react";
import { ResponsiveContainer } from "recharts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface ChartTable {
  headers: string[];
  rows: { name: string; cells: string[] }[];
}

/**
 * Frame for every chart: what was recorded (the chart, or the same data as a table),
 * then a separate box for anything the app worked out from it.
 */
export function ChartCard({
  title,
  question,
  isEmpty,
  legend,
  note,
  table,
  summary,
  children,
}: {
  title: string;
  question?: string;
  isEmpty: boolean;
  legend?: { label: string; color: string }[];
  /** One line under the chart that explains gaps. */
  note: string;
  table: ChartTable;
  summary: React.ReactNode;
  children: React.ReactElement;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card
      title={title}
      aside={
        !isEmpty && (
          <Button variant="quiet" aria-label={`${asTable ? "Show chart" : "Show as table"}: ${title}`} onClick={() => setAsTable(!asTable)}>
            {asTable ? <ChartColumn aria-hidden className="size-5" /> : <Table aria-hidden className="size-5" />}
            {asTable ? "Show chart" : "Show as table"}
          </Button>
        )
      }
    >
      {question && <p className="-mt-3 mb-3 text-muted">You were asked: “{question}”</p>}
      {isEmpty ? (
        <p className="rounded-xl bg-page p-6 text-center text-lg text-muted">Nothing recorded in this time.</p>
      ) : (
        <>
          {asTable ? (
            <DataTable title={title} table={table} />
          ) : (
            <>
              {legend && (
                <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1">
                  {legend.map((item) => (
                    <li key={item.label} className="flex items-center gap-2">
                      <span aria-hidden className="size-4 rounded" style={{ background: item.color }} />
                      {item.label}
                    </li>
                  ))}
                </ul>
              )}
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  {children}
                </ResponsiveContainer>
              </div>
              <p className="mt-1 text-muted">{note}</p>
            </>
          )}
          <div className="mt-4 rounded-xl bg-page p-4 text-lg">
            <p className="text-base font-semibold text-muted">Worked out from your answers</p>
            {summary}
          </div>
        </>
      )}
    </Card>
  );
}

function DataTable({ title, table }: { title: string; table: ChartTable }) {
  return (
    <div className="max-h-96 overflow-auto rounded-xl border border-line" tabIndex={0} role="region" aria-label={`${title} table`}>
      <table className="w-full border-collapse text-left tabular-nums">
        <thead className="sticky top-0 bg-page">
          <tr>
            {table.headers.map((h) => (
              <th key={h} scope="col" className="px-3 py-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.name} className="border-t border-line">
              <th scope="row" className="px-3 py-2 font-normal whitespace-nowrap">
                {row.name}
              </th>
              {row.cells.map((cell, i) => (
                <td key={i} className="px-3 py-2 font-semibold">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Hover and focus box shared by all charts. `describe` returns the lines for one position. */
export function ChartTooltip<Row>({
  active,
  payload,
  describe,
}: {
  active?: boolean;
  payload?: readonly { payload?: Row }[];
  describe: (row: Row) => { title: string; lines: { value: string; label?: string; color?: string }[] };
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const { title, lines } = describe(row);
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-lg">
      <p className="text-muted">{title}</p>
      {lines.map((line, i) => (
        <p key={i} className="flex items-center gap-2">
          {line.color && <span aria-hidden className="h-1 w-4 rounded" style={{ background: line.color }} />}
          <strong>{line.value}</strong> {line.label && <span className="text-muted">{line.label}</span>}
        </p>
      ))}
    </div>
  );
}
