import { currentPhase, weeksOut } from "../athlete/timeline";
import type {
  CoachClient,
  CoachState,
  Competition,
  CompetitionEntry,
  Division,
  Season,
} from "../model";
import { type ClientPhase, normalizePhases } from "../plans/phase-planning";
import { addLocalDays, isLocalCalendarDate } from "../targets/model";

const DAY_MS = 86_400_000;

const daysBetween = (start: string, end: string) =>
  Math.round(
    (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) /
      DAY_MS,
  );

/** Fixed division list (owner decision, handoff section 1). */
export const DIVISIONS: { id: Division; label: string }[] = [
  { id: "fit-model", label: "Fit Model" },
  { id: "bikini", label: "Bikini" },
  { id: "wellness", label: "Wellness" },
  { id: "figure", label: "Figure" },
  { id: "womens-physique", label: "Women's Physique" },
  { id: "womens-bodybuilding", label: "Women's Bodybuilding" },
  { id: "mens-physique", label: "Men's Physique" },
  { id: "classic-physique", label: "Classic Physique" },
  { id: "mens-bodybuilding", label: "Men's Bodybuilding" },
];

export const DIVISION_LABELS = Object.fromEntries(
  DIVISIONS.map((division) => [division.id, division.label]),
) as Record<Division, string>;

export function divisionLabel(id: Division): string {
  return DIVISION_LABELS[id];
}

/**
 * Federation suggestions, grouped as coaches know them (handoff section 3).
 * The field stays free text; these are hints only.
 */
export const FEDERATION_GROUPS: { group: string; federations: string[] }[] = [
  {
    group: "IFBB amateur and its national affiliates",
    federations: ["IFBB", "IFBB Austria (ÖABFV)", "DBFV Germany"],
  },
  {
    group: "IFBB Pro League and its amateur route",
    federations: [
      "IFBB Pro League",
      "NPC",
      "NPC Worldwide",
      "NPC Worldwide Germany",
    ],
  },
  {
    group: "Other untested federations",
    federations: [
      "PCA",
      "PCA Germany",
      "NABBA",
      "WABBA",
      "WBFF",
      "WBPF",
      "NAC",
    ],
  },
  {
    group: "Drug-tested (natural) federations",
    federations: ["WNBF", "WNBF Germany", "INBA / PNBA", "GNBF", "ICN", "OCB"],
  },
];

export type DatedEntry = {
  entry: CompetitionEntry;
  competition: Competition;
};

const byDateThenName = (a: DatedEntry, b: DatedEntry) =>
  a.competition.date.localeCompare(b.competition.date) ||
  a.competition.name.localeCompare(b.competition.name) ||
  a.entry.id.localeCompare(b.entry.id);

/** Every entry for one athlete, with its competition, earliest show first. */
export function entriesFor(state: CoachState, clientId: string): DatedEntry[] {
  const competitions = new Map(
    (state.competitions ?? []).map((competition) => [
      competition.id,
      competition,
    ]),
  );
  return (state.competitionEntries ?? [])
    .filter((entry) => entry.clientId === clientId)
    .flatMap((entry) => {
      const competition = competitions.get(entry.competitionId);
      return competition ? [{ entry, competition }] : [];
    })
    .sort(byDateThenName);
}

/**
 * The next show for an athlete: earliest entry on or after today that is not
 * withdrawn. Same-day shows break ties by name.
 */
export function nextEntry(
  state: CoachState,
  clientId: string,
  today: string,
): DatedEntry | undefined {
  return entriesFor(state, clientId).find(
    ({ entry, competition }) =>
      competition.date >= today && entry.status !== "withdrawn",
  );
}

/** The latest past show for an athlete, ignoring withdrawn entries. */
export function lastEntry(
  state: CoachState,
  clientId: string,
  today: string,
): DatedEntry | undefined {
  const past = entriesFor(state, clientId).filter(
    ({ entry, competition }) =>
      competition.date < today && entry.status !== "withdrawn",
  );
  return past.at(-1);
}

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/**
 * Countdown copy: "Show day", "12 days out" in the last two weeks, then
 * "3 weeks out" through the existing `weeksOut` rule. Past shows read as
 * "2 weeks ago" so the same helper is safe on an old entry.
 */
export function outLabel(showDate: string, today: string): string {
  if (!isLocalCalendarDate(showDate) || !isLocalCalendarDate(today)) return "";
  const days = daysBetween(today, showDate);
  if (days === 0) return "Show day";
  if (days > 0 && days <= 14) return `${plural(days, "day", "days")} out`;
  if (days < 0) {
    const weeks = weeksOut(today, showDate) ?? 0;
    return `${plural(weeks, "week", "weeks")} ago`;
  }
  const weeks = weeksOut(showDate, today) ?? 0;
  return `${plural(weeks, "week", "weeks")} out`;
}

function daysOrWeeks(n: number): string {
  return n < 14
    ? plural(n, "day", "days")
    : plural(Math.ceil(n / 7), "week", "weeks");
}

/** The phase part the athlete profile header shows today. */
function phasePart(client: CoachClient, today: string): string {
  const phase = currentPhase(client.phases, today);
  if (phase)
    return `${phase.name} · Week ${String(phase.week)} of ${String(phase.weeks)}`;
  return [client.label, client.phase, `Week ${String(client.week)}`]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Athlete profile subline: the phase line plus the next show countdown, two
 * upcoming shows, or the reverse countdown after the last show.
 */
export function prepSubline(
  state: CoachState,
  client: CoachClient,
  today: string,
): string {
  const base = phasePart(client, today);
  const entries = entriesFor(state, client.id).filter(
    ({ entry }) => entry.status !== "withdrawn",
  );
  const upcoming = entries.filter(
    ({ competition }) => competition.date >= today,
  );
  const parts: string[] = [];
  if (upcoming.length >= 2) {
    const [first, second] = upcoming;
    const gap = daysBetween(first.competition.date, second.competition.date);
    parts.push(
      `${outLabel(first.competition.date, today)} · ${first.competition.name}, then ${second.competition.name} ${daysOrWeeks(gap)} later`,
    );
  } else if (upcoming.length === 1) {
    const [next] = upcoming;
    parts.push(
      `${outLabel(next.competition.date, today)} · ${next.competition.name}`,
    );
  } else {
    const last = entries
      .filter(({ competition }) => competition.date < today)
      .at(-1);
    if (last) {
      const since = daysBetween(last.competition.date, today);
      if (since <= 12 * 7)
        parts.push(`${daysOrWeeks(since)} since ${last.competition.name}`);
    }
  }
  return [base, ...parts].filter(Boolean).join(" · ");
}

export type PlanBackPreview = {
  /** The athlete's phases as they read today. */
  before: ClientPhase[];
  /** Phases after anchoring prep to the show and appending reverse. */
  after: ClientPhase[];
};

const clampWeeks = (weeks: number) =>
  Number.isFinite(weeks) ? Math.max(1, Math.min(52, Math.round(weeks))) : 1;

/**
 * Plan backwards from a show: the first phase ends the day before show day,
 * later phases stay back-to-back, and an optional Reverse phase starts on show
 * day. Pure; the dialog previews `before` and `after` before applying.
 */
export function planBack(
  phases: ClientPhase[] | undefined,
  showDate: string,
  prepWeeks: number,
  reverseWeeks?: number,
): PlanBackPreview {
  const before = normalizePhases(phases ?? []);
  const weeks = clampWeeks(prepWeeks);
  const startDate = addLocalDays(showDate, -weeks * 7);
  const first: ClientPhase = before[0]
    ? { ...before[0], startDate, durationWeeks: weeks }
    : {
        id: "plan-back-prep",
        name: "Prep",
        startDate,
        durationWeeks: weeks,
      };
  const planned: ClientPhase[] = [first];
  let cursor = addLocalDays(startDate, weeks * 7);
  if (reverseWeeks !== undefined && reverseWeeks > 0) {
    const reverse = clampWeeks(reverseWeeks);
    planned.push({
      id: "plan-back-reverse",
      name: "Reverse",
      startDate: cursor,
      durationWeeks: reverse,
    });
    cursor = addLocalDays(cursor, reverse * 7);
  }
  // Provisional starts only decide order; normalizePhases rewrites them
  // back-to-back from the anchored first phase.
  for (const phase of before.slice(1)) {
    planned.push({ ...phase, startDate: cursor });
    cursor = addLocalDays(cursor, phase.durationWeeks * 7);
  }
  return { before, after: normalizePhases(planned) };
}

export type DeadlineReminder = {
  kind: "deadline" | "show";
  competitionId: string;
  competitionName: string;
  /** Set for deadline items: the athlete the reminder is for. */
  clientId?: string;
  label: string;
  date: string;
  daysLeft: number;
};

const REMINDER_WINDOW_DAYS = 14;
const SHOW_WINDOW_DAYS = 30;

/**
 * Derived reminders (nothing persisted): registration and other deadlines on
 * planned/registered entries within two weeks, plus shows the coach attends in
 * the next month. Registration drops away once the entry is registered.
 */
export function deadlineReminders(
  state: CoachState,
  today: string,
): DeadlineReminder[] {
  const competitions = new Map(
    (state.competitions ?? []).map((competition) => [
      competition.id,
      competition,
    ]),
  );
  const reminders: DeadlineReminder[] = [];
  const seen = new Set<string>();
  const within = (date: string, days: number) => {
    if (!isLocalCalendarDate(date)) return undefined;
    const daysLeft = daysBetween(today, date);
    return daysLeft >= 0 && daysLeft <= days ? daysLeft : undefined;
  };
  for (const entry of state.competitionEntries ?? []) {
    if (entry.status !== "planned" && entry.status !== "registered") continue;
    const competition = competitions.get(entry.competitionId);
    if (!competition) continue;
    const push = (label: string, date: string) => {
      const daysLeft = within(date, REMINDER_WINDOW_DAYS);
      if (daysLeft === undefined) return;
      const key = `${competition.id}:${label}:${date}`;
      if (seen.has(key)) return;
      seen.add(key);
      reminders.push({
        kind: "deadline",
        competitionId: competition.id,
        competitionName: competition.name,
        clientId: entry.clientId,
        label,
        date,
        daysLeft,
      });
    };
    if (entry.status === "planned" && competition.registrationDeadline)
      push("Registration", competition.registrationDeadline);
    for (const deadline of competition.deadlines ?? [])
      push(deadline.label, deadline.date);
  }
  for (const competition of state.competitions ?? []) {
    if (competition.attendance !== "going") continue;
    const daysLeft = within(competition.date, SHOW_WINDOW_DAYS);
    if (daysLeft === undefined) continue;
    reminders.push({
      kind: "show",
      competitionId: competition.id,
      competitionName: competition.name,
      label: competition.name,
      date: competition.date,
      daysLeft,
    });
  }
  return reminders.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.label.localeCompare(b.label) ||
      a.kind.localeCompare(b.kind),
  );
}

export type NextDeadline = {
  label: string;
  date: string;
  daysLeft: number;
  /** Under seven days. */
  urgent: boolean;
  /** "Registration in 23 days" */
  text: string;
};

function deadlineText(label: string, daysLeft: number) {
  if (daysLeft === 0) return `${label} today`;
  return `${label} in ${plural(daysLeft, "day", "days")}`;
}

/**
 * The next open deadline for the list view: registration while at least one
 * athlete is still planned, plus every dated item on the competition.
 */
export function nextDeadline(
  competition: Competition,
  entries: CompetitionEntry[],
  today: string,
): NextDeadline | undefined {
  const relevant = entries.filter(
    (entry) =>
      entry.competitionId === competition.id &&
      (entry.status === "planned" || entry.status === "registered"),
  );
  if (!relevant.length) return undefined;
  const candidates: { label: string; date: string }[] = [];
  if (
    competition.registrationDeadline &&
    relevant.some((entry) => entry.status === "planned")
  )
    candidates.push({
      label: "Registration",
      date: competition.registrationDeadline,
    });
  for (const deadline of competition.deadlines ?? [])
    candidates.push({ label: deadline.label, date: deadline.date });
  const next = candidates
    .filter((candidate) => isLocalCalendarDate(candidate.date))
    .map((candidate) => ({
      ...candidate,
      daysLeft: daysBetween(today, candidate.date),
    }))
    .filter((candidate) => candidate.daysLeft >= 0)
    .sort(
      (a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label),
    )[0];
  if (!next) return undefined;
  return {
    label: next.label,
    date: next.date,
    daysLeft: next.daysLeft,
    urgent: next.daysLeft < 7,
    text: deadlineText(next.label, next.daysLeft),
  };
}

export type SeasonRange = {
  startDate: string;
  endDate: string;
  /** Present when the range comes from a named season. */
  seasonId?: string;
  name?: string;
};

/**
 * A named season's dates, else the next 6 or 12 months starting at the first
 * of the current month.
 */
export function seasonRange(
  state: CoachState,
  seasonId: string | undefined,
  months: 6 | 12,
  today: string,
): SeasonRange {
  const season: Season | undefined = seasonId
    ? (state.seasons ?? []).find((candidate) => candidate.id === seasonId)
    : undefined;
  if (season)
    return {
      startDate: season.startDate,
      endDate: season.endDate,
      seasonId: season.id,
      name: season.name,
    };
  const [year, month] = today.split("-").map(Number);
  const startDate = `${today.slice(0, 7)}-01`;
  const endDate = new Date(Date.UTC(year, month - 1 + months, 0))
    .toISOString()
    .slice(0, 10);
  return { startDate, endDate };
}

/** Fraction (0–1) of a date across a range, for the season axis. */
export function xOf(
  date: string,
  range: { startDate: string; endDate: string },
): number {
  if (!isLocalCalendarDate(date)) return 0;
  const total = daysBetween(range.startDate, range.endDate);
  if (!Number.isFinite(total) || total <= 0) return 0;
  return Math.min(1, Math.max(0, daysBetween(range.startDate, date) / total));
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const shortDate = (date: string) =>
  `${String(Number(date.slice(8, 10)))} ${SHORT_MONTHS[Number(date.slice(5, 7)) - 1]}`;

/**
 * `contestDate` migration: an athlete with a contest date and no entries gets
 * a competition named "Show on 3 Oct" and a planned entry. Idempotent; after
 * this nothing reads `contestDate` (the field stays in the guard).
 */
export function migrateContestDates(state: CoachState): CoachState {
  const entries = state.competitionEntries ?? [];
  const withEntries = new Set(entries.map((entry) => entry.clientId));
  const competitions = state.competitions ?? [];
  const addedCompetitions: Competition[] = [];
  const addedEntries: CompetitionEntry[] = [];
  for (const client of state.clients) {
    if (!client.contestDate || !isLocalCalendarDate(client.contestDate))
      continue;
    if (withEntries.has(client.id)) continue;
    const competitionId = `contest-migration-${client.id}`;
    if (competitions.some((competition) => competition.id === competitionId))
      continue;
    addedCompetitions.push({
      id: competitionId,
      name: `Show on ${shortDate(client.contestDate)}`,
      date: client.contestDate,
    });
    addedEntries.push({
      id: `contest-migration-entry-${client.id}`,
      competitionId,
      clientId: client.id,
      divisions: [],
      status: "planned",
    });
  }
  if (!addedCompetitions.length) return state;
  return {
    ...state,
    competitions: [...competitions, ...addedCompetitions],
    competitionEntries: [...entries, ...addedEntries],
  };
}
