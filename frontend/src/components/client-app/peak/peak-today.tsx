"use client";

// The athlete's Peak Today card: the day's prescription from `prescriptionFor`,
// the remaining block days under "Coming up", past days under "Earlier", and
// the Morning / Evening logs. Used by the mobile Home and the desktop client
// Overview (same card, host layout decides the wrapper).

import { ChevronDown, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  blockDates,
  blockFor,
  checkInEvent,
  loggedSymptoms,
  markPeakSeen,
  PEAK_SYMPTOM_MESSAGE,
  peakCheckInFor,
  prescriptionFor,
  updatedByCoach,
} from "../../coach/athlete/peak-view/peak-model";
import { outLabel } from "../../coach/competitions/model";
import {
  type CoachClient,
  formatDate,
  type PeakBlock,
  type PeakDay,
} from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { Surface } from "../../coach/ui";
import { PeakLogSheet } from "./peak-log-sheet";
import { prescriptionRows, updatedTime } from "./prescription-rows";
import "./peak-athlete.css";

const dayDate = (date: string) =>
  formatDate(date, { weekday: "short", day: "numeric", month: "short" });

function dayRows(
  state: ReturnType<typeof useCoach>["state"],
  block: PeakBlock,
  date: string,
) {
  return prescriptionRows(
    state,
    block,
    prescriptionFor(state, block.clientId, date),
  );
}

function AthleteNote({ day }: { day: PeakDay | undefined }) {
  if (!day?.athleteNote) return null;
  return (
    <p className="cpk-note">
      <span className="cpk-note-label">From your coach</span>
      {day.athleteNote}
    </p>
  );
}

function PrescriptionList({
  rows,
  mealPlanLabel,
  onOpenMealPlan,
}: {
  rows: ReturnType<typeof prescriptionRows>;
  mealPlanLabel?: string;
  onOpenMealPlan?: (variant?: string) => void;
}) {
  if (!rows.length) return null;
  return (
    <ul className="cpk-rows">
      {rows.map((row) => (
        <li key={row.id} className="cpk-row">
          <span className="cpk-row-label">{row.label}</span>
          {row.kind === "nutrition" && onOpenMealPlan ? (
            <button
              type="button"
              className="cpk-row-value cpk-row-link"
              onClick={() => onOpenMealPlan(mealPlanLabel)}
            >
              {row.value}
              <ChevronRight size={12} aria-hidden="true" />
            </button>
          ) : (
            <span className="cpk-row-value">
              {row.done && (
                <span className="cpk-tick" aria-hidden="true">
                  ✓
                </span>
              )}
              {row.value}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * One compact expandable block day. Expanding records that the athlete saw it
 * (so a later coach edit shows as updated again).
 */
function DayRow({
  state,
  block,
  date,
  update,
  onSeen,
  onOpenMealPlan,
}: {
  state: ReturnType<typeof useCoach>["state"];
  block: PeakBlock;
  date: string;
  update?: string;
  onSeen: (date: string) => void;
  onOpenMealPlan?: (variant?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const prescription = prescriptionFor(state, block.clientId, date);
  const rows = dayRows(state, block, date);
  const label = prescription.dayType.label ?? "Peak day";
  return (
    <li className="cpk-day">
      <button
        type="button"
        className="cpk-dayrow"
        aria-expanded={open}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) onSeen(date);
        }}
      >
        <span
          className={`cpk-chip${prescription.dayType.showDay ? " cpk-chip-accent" : ""}`}
        >
          {label}
        </span>
        <span className="cpk-daydate">{dayDate(date)}</span>
        <span className="cpk-daymeta">
          {prescription.session.value?.label ? (
            <span className="cpk-muted">
              {prescription.session.value.label}
            </span>
          ) : null}
        </span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`cpk-chev${open ? " is-open" : ""}`}
        />
      </button>
      {update && (
        <span className="cpk-dayupdate">Updated {update} by your coach</span>
      )}
      {open && (
        <div className="cpk-daybody">
          <PrescriptionList
            rows={rows}
            mealPlanLabel={prescription.nutrition.label}
            onOpenMealPlan={onOpenMealPlan}
          />
          <AthleteNote day={block.days[date]} />
        </div>
      )}
    </li>
  );
}

export function PeakTodayCard({
  client,
  desktop = false,
  onOpenMealPlan,
  onOpenCheckIn,
  onOpenTracker,
}: {
  client: CoachClient;
  desktop?: boolean;
  onOpenMealPlan?: (variant?: string) => void;
  onOpenCheckIn?: () => void;
  /** Desktop card: log buttons open the Tracker instead of a sheet. */
  onOpenTracker?: () => void;
}) {
  const { state, setState } = useCoach();
  const today = useLocalToday();
  const [sheet, setSheet] = useState<"morning" | "evening" | null>(null);
  const block = blockFor(state, client.id, today);
  const capturedBlock = useRef<string>("");
  const [updates, setUpdates] = useState<Record<string, string>>({});

  // Freeze the "Updated … by your coach" state for the view before marking the
  // days seen, so the athlete still sees what changed.
  useEffect(() => {
    if (!block || capturedBlock.current === block.id) return;
    capturedBlock.current = block.id;
    const next: Record<string, string> = {};
    for (const date of blockDates(block)) {
      if (updatedByCoach(block.days[date], client.peakSeen?.[date])) {
        const time = updatedTime(block.days[date]?.updatedAt);
        if (time) next[date] = time;
      }
    }
    setUpdates(next);
  }, [block, client.peakSeen]);

  useEffect(() => {
    if (!block) return;
    setState((current) => markPeakSeen(current, client.id, today));
  }, [block, client.id, today, setState]);

  const showDate = useMemo(() => {
    if (!block) return undefined;
    const dates = (state.competitionEntries ?? [])
      .filter((entry) => block.entryIds.includes(entry.id))
      .map(
        (entry) =>
          (state.competitions ?? []).find(
            (candidate) => candidate.id === entry.competitionId,
          )?.date,
      )
      .filter((date): date is string => !!date)
      .sort();
    return dates.find((date) => date >= today) ?? dates.at(-1);
  }, [block, state.competitionEntries, state.competitions, today]);

  if (!block) return null;

  const dates = blockDates(block);
  const upcoming = dates.filter((date) => date > today);
  const earlier = dates.filter((date) => date < today).reverse();
  const prescription = prescriptionFor(state, client.id, today);
  const rows = prescriptionRows(state, block, prescription);
  const day = block.days[today];
  const updated = updates[today];
  const showDay = prescription.dayType.showDay;
  const checkIn = peakCheckInFor(state, client.id, today);
  const event = checkIn ? checkInEvent(state, client.id, today) : undefined;
  const checkInSubmitted = !!event?.submission;
  const symptom = loggedSymptoms(client, today).length > 0;
  const streak = dates.indexOf(today);
  const outText =
    (showDate ? outLabel(showDate, today) : "") ||
    (streak >= 0 ? `Day ${streak + 1} of ${dates.length}` : "");

  const markSeen = (date: string) =>
    setState((current) => markPeakSeen(current, client.id, date));

  const body = (
    <>
      <div className="cpk-head">
        <div className="cpk-headline">
          <span className={`cpk-chip${showDay ? " cpk-chip-accent" : ""}`}>
            {prescription.dayType.label ?? "Peak day"}
          </span>
          {outText && <span className="cpk-out">{outText}</span>}
        </div>
        {updated && (
          <span className="cpk-updated">Updated {updated} by your coach</span>
        )}
      </div>

      <PrescriptionList
        rows={rows}
        mealPlanLabel={prescription.nutrition.label}
        onOpenMealPlan={onOpenMealPlan}
      />
      <AthleteNote day={day} />

      {checkIn && (
        <div className="cpk-checkin">
          <span>
            <b>Check-in</b>
            <span className="cpk-muted">
              {checkInSubmitted ? "Submitted · awaiting feedback" : "Due today"}
            </span>
          </span>
          {!checkInSubmitted && onOpenCheckIn && (
            <button
              type="button"
              className="cpk-btn cpk-btn-accent"
              onClick={onOpenCheckIn}
            >
              Check in
            </button>
          )}
        </div>
      )}

      {symptom && (
        <p className="cpk-notice" role="status">
          {PEAK_SYMPTOM_MESSAGE}
        </p>
      )}

      <div className="cpk-logbuttons">
        <button
          type="button"
          className="cpk-btn"
          onClick={() => (desktop ? onOpenTracker?.() : setSheet("morning"))}
        >
          Morning log
        </button>
        <button
          type="button"
          className="cpk-btn"
          onClick={() => (desktop ? onOpenTracker?.() : setSheet("evening"))}
        >
          Evening log
        </button>
      </div>

      {upcoming.length > 0 && (
        <section className="cpk-section">
          <h4>Coming up</h4>
          <ul className="cpk-daylist">
            {upcoming.map((date) => (
              <DayRow
                key={date}
                state={state}
                block={block}
                date={date}
                update={updates[date]}
                onSeen={markSeen}
                onOpenMealPlan={onOpenMealPlan}
              />
            ))}
          </ul>
        </section>
      )}

      {earlier.length > 0 && (
        <details className="cpk-earlier">
          <summary>Earlier · {earlier.length} days</summary>
          <ul className="cpk-daylist">
            {earlier.map((date) => (
              <DayRow
                key={date}
                state={state}
                block={block}
                date={date}
                update={updates[date]}
                onSeen={markSeen}
                onOpenMealPlan={onOpenMealPlan}
              />
            ))}
          </ul>
        </details>
      )}

      {sheet && (
        <PeakLogSheet
          key={sheet}
          client={client}
          block={block}
          slot={sheet}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );

  if (desktop)
    return (
      <Surface className="ap-card ap-w-s8 cpk-card cpk-card-desktop">
        <div className="cpk-title">
          <h3>Peak · Today</h3>
          <span className="cpk-sub">
            {formatDate(today, {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </span>
        </div>
        {body}
      </Surface>
    );
  return <div className="cm-card cpk-card">{body}</div>;
}
