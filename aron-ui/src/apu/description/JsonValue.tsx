import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  makeStyles,
  tokens,
} from "@fluentui/react-components";
import { useMemo } from "react";
import { type JsonItem } from "../../api/generated";

const useStyles = makeStyles({
  json: {
    margin: 0,
    padding: tokens.spacingVerticalS,
    backgroundColor: tokens.colorNeutralBackground2,
    overflowX: "auto",
    fontSize: tokens.fontSizeBase200,
  },
  // a structured value's table is wider than the value column on a phone or
  // beside a viewer; it scrolls inside its cell rather than widening the grid
  tableScroll: {
    maxWidth: "100%",
    overflowX: "auto",
  },
  tableCell: {
    verticalAlign: "top",
    // the producer separates a unit's name from its note with a line break
    whiteSpace: "pre-line",
  },
});

/**
 * The structured value the transfagent emits for a JSON item - its
 * "jsoncomponent": `{"type":"table","data":{"columns":[{"name":...}],
 * "rows":[["..."],...]}}`, cells matched to columns by position. It is the
 * only shape ever produced (EVIDENCE_UNIT in a fund's info part) and is
 * defined by the producer and the old portal alone; the API contract carries
 * the string raw. The check is a strict guard, not a cast, because the
 * producer lives outside this repository.
 */
interface JsonTable {
  columns: { name: string }[];
  rows: string[][];
}

function jsonTableOf(json: string): JsonTable | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const { type, data } = parsed as { type?: unknown; data?: unknown };
  if (type !== "table" || typeof data !== "object" || data === null) {
    return null;
  }
  const { columns, rows } = data as { columns?: unknown; rows?: unknown };
  const isColumn = (column: unknown): column is { name: string } =>
    typeof column === "object" &&
    column !== null &&
    typeof (column as { name?: unknown }).name === "string";
  const isRow = (row: unknown): row is string[] =>
    Array.isArray(row) && row.every((cell) => typeof cell === "string");
  if (!Array.isArray(columns) || !columns.every(isColumn)) {
    return null;
  }
  if (!Array.isArray(rows) || !rows.every(isRow)) {
    return null;
  }
  return { columns, rows };
}

/**
 * A JSON item: the producer's table when the value is one, otherwise the raw
 * string - the fallback the old portal had for anything it did not recognise.
 * The item label names the table (the row's term already shows it) so a
 * screen reader's table navigation has something to announce.
 */
export default function JsonValue({ item }: { item: JsonItem }) {
  const styles = useStyles();
  const table = useMemo(() => jsonTableOf(item.json), [item.json]);
  if (!table) {
    return <pre className={styles.json}>{item.json}</pre>;
  }
  return (
    <div className={styles.tableScroll}>
      <Table size="small" aria-label={item.label}>
        <TableHeader>
          <TableRow>
            {table.columns.map((column, index) => (
              <TableHeaderCell key={index}>{column.name}</TableHeaderCell>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.rows.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {table.columns.map((_, columnIndex) => (
                <TableCell key={columnIndex} className={styles.tableCell}>
                  {row[columnIndex] ?? ""}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
