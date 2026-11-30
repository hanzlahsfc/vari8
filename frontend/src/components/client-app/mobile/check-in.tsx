"use client";

import { peakCheckInFor } from "../../coach/athlete/peak-view/peak-model";
import { type CoachClient, formatDate } from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { templateSetup } from "../../coach/template-setup";
import { AthleteCheckIn } from "../check-in";
import { nextCheckIn } from "./data";

export function ClientCheckInSheet({
  client,
  onClose,
}: {
  client: CoachClient;
  onClose: () => void;
}) {
  const { state } = useCoach();
  const today = useLocalToday();
  const configuration = client.assignment
    ? templateSetup(client.assignment.snapshot, client.assignment.variantId)
    : undefined;
  const due = nextCheckIn(state, client, today);
  const peak = peakCheckInFor(state, client.id, today);
  if (!configuration) return null;
  return (
    <>
      <button
        type="button"
        className="cm-dim"
        onClick={onClose}
        aria-label="Close check-in"
      />
      <div className="cm-sheet" role="dialog" aria-label="Check-in">
        <div className="cm-grab" />
        <div className="cm-sheet-head">
          <div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>
              {peak ? "Peak check-in" : "Weekly check-in"}
            </div>
            <div className="cm-mut" style={{ fontSize: 12 }}>
              {due
                ? `due ${formatDate(due.date, { weekday: "short", day: "numeric", month: "short" })}`
                : "~5 min"}
            </div>
          </div>
          <button
            type="button"
            className="cm-x"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="cm-sheet-body">
          <AthleteCheckIn configuration={configuration} client={client} />
        </div>
      </div>
    </>
  );
}
