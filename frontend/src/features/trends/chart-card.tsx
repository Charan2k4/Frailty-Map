import { ResponsiveContainer } from "recharts";
import { Card } from "@/components/ui/card";

export interface ChartTable {
  headers: string[];
  rows: { name: string; cells: string[] }[];
}

/**
 * Frame for every chart: what was recorded, then a separate box for anything the app
 * worked out from it. Screen readers get the same data as a table.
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
  return (
    <Card title={title}>
      {question && <p className="-mt-3 mb-3 text-muted">The question was: “{question}”</p>}
      {isEmpty ? (
        <p className="rounded-xl bg-page p-6 text-center text-lg text-muted">Nothing recorded in this time.</p>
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
          <HiddenTable title={title} table={table} />
          <p className="mt-1 text-muted">{note}</p>
          <div className="mt-4 rounded-xl bg-page p-4 text-lg">
            <p className="text-base font-semibold text-muted">Worked out from what was recorded</p>
            {summary}
          </div>
        </>
      )}
    </Card>
  );
}

function HiddenTable({ title, table }: { title: string; table: ChartTable }) {
  return (
    // A table ignores the size that sr-only gives it, so the box around it does the hiding.
    <div className="sr-only">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            {table.headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.name}>
              <th scope="row">{row.name}</th>
              {row.cells.map((cell, i) => (
                <td key={i}>{cell}</td>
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
