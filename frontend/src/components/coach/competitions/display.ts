import { type Competition, type CompetitionEntry, formatDate } from "../model";
import { divisionLabel } from "./model";

export type Attendance = NonNullable<Competition["attendance"]>;

export const ATTENDANCE_LABELS: Record<Attendance, string> = {
  going: "Going",
  maybe: "Maybe",
  "not-going": "Not going",
  remote: "Remote",
};

export const ATTENDANCE_OPTIONS = (
  ["going", "maybe", "not-going", "remote"] as Attendance[]
).map((value) => ({ value, label: ATTENDANCE_LABELS[value] }));

export type EntryStatus = CompetitionEntry["status"];

export const ENTRY_STATUS_LABELS: Record<EntryStatus, string> = {
  considering: "Considering",
  planned: "Planned",
  registered: "Registered",
  competed: "Competed",
  withdrawn: "Withdrawn",
};

export const ENTRY_STATUS_OPTIONS = (
  [
    "considering",
    "planned",
    "registered",
    "competed",
    "withdrawn",
  ] as EntryStatus[]
).map((value) => ({ value, label: ENTRY_STATUS_LABELS[value] }));

export function attendanceLabel(attendance: Attendance | undefined) {
  return attendance ? ATTENDANCE_LABELS[attendance] : "—";
}

/** Coach-facing line: "You: Going". */
export function coachAttendanceLine(competition: Competition) {
  return competition.attendance
    ? `You: ${ATTENDANCE_LABELS[competition.attendance]}`
    : undefined;
}

/**
 * Athlete-facing attendance line (owner decision: attendance is visible,
 * travel stays private). Silence for maybe / not going.
 */
export function clientAttendanceLine(competition: Competition) {
  if (competition.attendance === "going") return "Your coach will be there";
  if (competition.attendance === "remote")
    return "Your coach will support you remotely";
  return undefined;
}

/** "Bikini · Open 163 cm" (or whichever half exists). */
export function entryDivisionLine(entry: CompetitionEntry) {
  return [
    entry.divisions.map(divisionLabel).join(", "),
    entry.classLabel?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "Sat 3 Oct 2026", or a range for multi-day shows. */
export function competitionDateLine(competition: Competition) {
  const start = formatDate(competition.date, {
    weekday: "short",
    year: "numeric",
  });
  if (!competition.endDate || competition.endDate === competition.date)
    return start;
  return `${start} – ${formatDate(competition.endDate, {
    weekday: "short",
    year: "numeric",
  })}`;
}

/** "Stadthalle, Koblenz" / "Koblenz". */
export function competitionVenueLine(competition: Competition) {
  return [competition.venue?.trim(), competition.city?.trim()]
    .filter(Boolean)
    .join(", ");
}

export const EVENT_TIME_FIELDS = [
  { key: "registration", label: "Registration on site" },
  { key: "weighIn", label: "Weigh-in" },
  { key: "athleteMeeting", label: "Athlete meeting" },
  { key: "prejudging", label: "Prejudging" },
  { key: "finals", label: "Finals" },
] as const;

export type EventTimeKey = (typeof EVENT_TIME_FIELDS)[number]["key"];

/** Local time part of a stored date-time ("2026-10-03T10:30" -> "10:30"). */
export function timeOfDay(value: string | undefined) {
  return value && value.length >= 16 ? value.slice(11, 16) : "";
}

/** The scheduled rows the panel and dialogs list. */
export function competitionSchedule(competition: Competition) {
  const rows: { key: string; label: string; value: string }[] = [];
  if (competition.registrationDeadline)
    rows.push({
      key: "registration-deadline",
      label: "Registration closes",
      value: formatDate(competition.registrationDeadline, { weekday: "short" }),
    });
  for (const deadline of competition.deadlines ?? [])
    rows.push({
      key: deadline.id,
      label: deadline.label,
      value: formatDate(deadline.date, { weekday: "short" }),
    });
  for (const field of EVENT_TIME_FIELDS) {
    const time = timeOfDay(competition.times?.[field.key]);
    if (!time) continue;
    rows.push({
      key: field.key,
      label: field.label,
      value: `${formatDate(competition.date, {
        weekday: "short",
      })}, ${time}`,
    });
  }
  return rows;
}
