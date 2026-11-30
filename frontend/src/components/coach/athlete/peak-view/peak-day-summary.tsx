"use client";

// The day's tracker row beside a peak check-in review. One compact list of the
// tracked values for that date, in the block's column order. Coach-defined
// prescription columns have no tracked side and are skipped.

import type { CoachClient, PeakBlock } from "../../model";
import { useCoach } from "../../store";
import { loggedSymptoms, peakColumnLabel, trackedValueFor } from "./peak-model";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

function trackedText(
  block: PeakBlock,
  client: CoachClient,
  date: string,
  columnId: string,
): string | undefined {
  const column = block.columns[columnId];
  if (!column) return undefined;
  const value = trackedValueFor(client, block, date, columnId);
  if (value === undefined || value === "") return undefined;
  if (typeof value === "boolean") return value ? "Done" : "Not done";
  if (typeof value === "number")
    return `${number.format(value)}${column.unit ? ` ${column.unit}` : ""}`;
  const parameterId =
    "parameterId" in column.source ? column.source.parameterId : undefined;
  if (parameterId === "peak-symptoms" || columnId === "symptoms") {
    const symptoms = loggedSymptoms(client, date);
    if (symptoms.length) return symptoms.join(", ");
  }
  return String(value);
}

export function PeakDaySummary({
  block,
  client,
  date,
}: {
  block: PeakBlock;
  client: CoachClient;
  date: string;
}) {
  const { state } = useCoach();
  const seen = new Set<string>();
  const rows: { id: string; label: string; value: string }[] = [];
  for (const group of block.layout.groups) {
    for (const columnId of group.columnIds) {
      const column = block.columns[columnId];
      if (!column || seen.has(columnId)) continue;
      seen.add(columnId);
      if (column.side === "prescribed") continue;
      const value = trackedText(block, client, date, columnId);
      if (value === undefined) continue;
      rows.push({
        id: columnId,
        label: peakColumnLabel(state, columnId, column),
        value,
      });
    }
  }
  return (
    <div className="pkv-review-row">
      <div className="pkv-review-head">
        <h3>Tracker · this day</h3>
        <span className="cd-caption">{rows.length} logged</span>
      </div>
      {rows.length ? (
        <ul className="pkv-review-list">
          {rows.map((row) => (
            <li key={row.id}>
              <span>{row.label}</span>
              <b>{row.value}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cd-muted">No tracked values for this day yet.</p>
      )}
    </div>
  );
}
