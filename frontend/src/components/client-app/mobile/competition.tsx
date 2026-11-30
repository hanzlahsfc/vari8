"use client";

import { Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import {
  clientAttendanceLine,
  competitionVenueLine,
  entryDivisionLine,
} from "../../coach/competitions/display";
import { nextEntry, outLabel } from "../../coach/competitions/model";
import { type CoachClient, formatDate } from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { ShowDayCard, showDayForEntry } from "../show-day/show-day-card";

/** Client-facing show details: divisions, class and attendance only. */
export function MobileCompetitionSheet({
  client,
  onClose,
}: {
  client: CoachClient;
  onClose: () => void;
}) {
  const { state } = useCoach();
  const today = useLocalToday();
  const [showSchedule, setShowSchedule] = useState(false);
  const next = nextEntry(state, client.id, today);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!next) return null;
  const { competition, entry } = next;
  const showDay = showDayForEntry(state, client.id, entry.id, today);
  const venue = competitionVenueLine(competition);
  const attendance = clientAttendanceLine(competition);
  return (
    <>
      <button
        type="button"
        className="cm-dim"
        onClick={onClose}
        aria-label="Close competition details"
      />
      <div className="cm-sheet" role="dialog" aria-label="Competition details">
        <div className="cm-grab" />
        <div className="cm-sheet-head">
          <div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>
              {competition.name}
            </div>
            <div className="cm-mut" style={{ fontSize: 12 }}>
              {outLabel(competition.date, today)} ·{" "}
              {competition.federation ?? "Federation not set"}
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
          <div className="cm-card" style={{ padding: "12px 14px" }}>
            <div className="cm-row" style={{ gap: 10 }}>
              <span style={{ color: "var(--cd-accent)" }}>
                <Trophy size={18} aria-hidden="true" />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>
                  {formatDate(competition.date, {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                </div>
                {venue && (
                  <div className="cm-mut" style={{ fontSize: 12.5 }}>
                    {venue}
                  </div>
                )}
              </div>
            </div>
            <div className="cm-row" style={{ marginTop: 12, fontSize: 13 }}>
              <span className="cm-mut" style={{ flex: 1 }}>
                Division
              </span>
              <b style={{ textAlign: "right" }}>
                {entryDivisionLine(entry) || "To be confirmed"}
              </b>
            </div>
            {entry.status !== "considering" && (
              <div className="cm-row" style={{ marginTop: 8, fontSize: 13 }}>
                <span className="cm-mut" style={{ flex: 1 }}>
                  Entry
                </span>
                <b style={{ textAlign: "right" }}>
                  {entry.status === "registered"
                    ? "Registered"
                    : entry.status === "planned"
                      ? "Planned"
                      : entry.status === "competed"
                        ? "Competed"
                        : "Considering"}
                </b>
              </div>
            )}
            {attendance && (
              <div
                className="cm-row"
                style={{
                  marginTop: 10,
                  fontSize: 13,
                  color: "var(--cd-accent-text)",
                }}
              >
                {attendance}
              </div>
            )}
          </div>
          {showDay && (
            <div className="cm-card" style={{ padding: "2px 14px" }}>
              <button
                type="button"
                onClick={() => setShowSchedule((current) => !current)}
                aria-expanded={showSchedule}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  width: "100%",
                  padding: "11px 0",
                  border: 0,
                  background: "none",
                  color: "inherit",
                  font: "inherit",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <span style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>
                  Show-day schedule
                </span>
                <span className="cm-mut" style={{ fontSize: 12.5 }}>
                  {showSchedule ? "Hide" : "Open"}
                </span>
              </button>
            </div>
          )}
          {showSchedule && showDay && (
            <ShowDayCard client={client} entryId={entry.id} force />
          )}
        </div>
      </div>
    </>
  );
}
