// Pure show-day model (slice 3): clock resolution, hours out, the 30-minute
// grid, clash marking, linked competition times, templates, the run of show
// and the athlete's stage-time banner. Nothing here writes to the store.

import type {
  CoachState,
  Competition,
  CompetitionEntry,
  Media,
  Message,
  PeakBlock,
  Route,
  ShowDayEventTime,
  ShowDayItem,
  ShowDayPlan,
  ShowDayTemplate,
} from "../model";
import { addLocalDays, isLocalCalendarDate } from "../targets/model";

const DAY_MS = 86_400_000;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Stable day ids: the show day is day 1, the day before is day 0. */
export const SHOW_DAY_DAY_ID = "show-day-day-1";
export const SHOW_DAY_BEFORE_ID = "show-day-day-0";

/** Handoff section 9 category list, in the order the picker shows them. */
export const SHOW_DAY_CATEGORIES: { id: string; label: string }[] = [
  { id: "travel", label: "Travel" },
  { id: "registration", label: "Registration and check-in" },
  { id: "weigh-in", label: "Weigh-in" },
  { id: "athlete-meeting", label: "Athlete meeting" },
  { id: "tanning", label: "Tanning" },
  { id: "hair-makeup", label: "Hair and make-up" },
  { id: "meal", label: "Meal" },
  { id: "fluid", label: "Fluid" },
  { id: "pump-up", label: "Pump-up" },
  { id: "glaze", label: "Glaze and oil" },
  { id: "posing", label: "Posing" },
  { id: "form-check", label: "Form check" },
  { id: "stage", label: "Stage" },
  { id: "rest", label: "Rest" },
  { id: "other", label: "Other" },
];

export function categoryLabel(id: string): string {
  return (
    SHOW_DAY_CATEGORIES.find((category) => category.id === id)?.label ?? "Other"
  );
}

type EventTimeDefinition = {
  key: ShowDayEventTime;
  category: string;
  title: string;
};

/** One-tap "Insert event times" rows, with the handoff's categories. */
export const SHOW_DAY_EVENT_TIMES: EventTimeDefinition[] = [
  {
    key: "registration",
    category: "registration",
    title: "Registration",
  },
  { key: "weighIn", category: "weigh-in", title: "Weigh-in" },
  {
    key: "athleteMeeting",
    category: "athlete-meeting",
    title: "Athlete meeting",
  },
  { key: "prejudging", category: "stage", title: "Prejudging" },
  { key: "finals", category: "stage", title: "Finals" },
];

// ─── Clock helpers ──────────────────────────────────────────────────

export function isClockTime(value: string | undefined): value is string {
  return !!value && CLOCK.test(value);
}

/** Minutes after midnight, or null for a malformed clock. */
export function clockMinutes(value: string | null | undefined): number | null {
  if (!isClockTime(value ?? undefined)) return null;
  const [hours, minutes] = (value as string).split(":").map(Number);
  return hours * 60 + minutes;
}

/** "HH:mm" for any minute count, wrapping at midnight. */
export function clockFromMinutes(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  return `${String(hours).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

/** Time part of a stored local date-time ("2026-10-03T10:30" -> "10:30"). */
function eventClock(
  competition: Competition | undefined,
  key: ShowDayEventTime,
): string | null {
  const value = competition?.times?.[key];
  if (!value) return null;
  const clock = value.includes("T") ? value.slice(11, 16) : value.slice(-5);
  return isClockTime(clock) ? clock : null;
}

/** True when the item stores no fixed or linked time and moves with the stage. */
export function isRelativeItem(item: ShowDayItem): boolean {
  return (
    item.time === undefined &&
    item.linkedEventTime === undefined &&
    item.offsetMinutes !== undefined
  );
}

/**
 * Resolve one row's clock: fixed `time`, else the linked competition time,
 * else `stageTime + offsetMinutes`. Null until the stage time is known.
 */
export function itemClock(
  item: ShowDayItem,
  plan: ShowDayPlan,
  competition: Competition | undefined,
): string | null {
  if (item.time !== undefined) return isClockTime(item.time) ? item.time : null;
  if (item.linkedEventTime)
    return eventClock(competition, item.linkedEventTime);
  if (item.offsetMinutes !== undefined) {
    const stage = clockMinutes(plan.stageTime);
    if (stage === null) return null;
    return clockFromMinutes(stage + item.offsetMinutes);
  }
  return null;
}

/**
 * Hours out: "10:30" before stage, "00:00" at stage, "+00:20" after.
 * Null when either clock is missing.
 */
export function hoursOut(
  clock: string | null | undefined,
  stageTime: string | null | undefined,
): string | null {
  const clockAt = clockMinutes(clock);
  const stage = clockMinutes(stageTime);
  if (clockAt === null || stage === null) return null;
  const difference = clockAt - stage;
  const absolute = Math.abs(difference);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  const body = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  if (difference === 0) return "00:00";
  return difference < 0 ? body : `+${body}`;
}

export type ClockedShowDayItem = {
  item: ShowDayItem;
  clock: string | null;
  hoursOut: string | null;
  /** Position in `plan.items`; keeps same-clock rows stable. */
  index: number;
};

/** Every row of one day with its resolved clock, sorted by clock then order. */
export function clockedItems(
  plan: ShowDayPlan,
  competition: Competition | undefined,
  dayId: string,
): ClockedShowDayItem[] {
  return plan.items
    .map((item, index) => {
      const clock = itemClock(item, plan, competition);
      return {
        item,
        index,
        clock,
        hoursOut: hoursOut(clock, plan.stageTime),
      };
    })
    .filter((row) => row.item.dayId === dayId)
    .sort((a, b) => {
      if (a.clock === b.clock) return a.index - b.index;
      if (a.clock === null) return 1;
      if (b.clock === null) return -1;
      return a.clock.localeCompare(b.clock);
    });
}

/** Rows for one day, ready for the schedule table. */
export function sortedItems(
  plan: ShowDayPlan,
  competition: Competition | undefined,
  dayId: string,
): ShowDayItem[] {
  return clockedItems(plan, competition, dayId).map((row) => row.item);
}

export type ShowDayGridRow = {
  clock: string;
  items: ShowDayItem[];
  /** An empty half-hour row, only between the first and last item. */
  empty: boolean;
};

/**
 * Schedule rows with optional empty half-hour gaps. The grid runs from the
 * first to the last item of the day; items keep their own clock even when it
 * is not on the half hour.
 */
export function gridRows(
  plan: ShowDayPlan,
  competition: Competition | undefined,
  dayId: string,
  every30: boolean = plan.gridEvery30 === true,
): ShowDayGridRow[] {
  const clocked = clockedItems(plan, competition, dayId).filter(
    (row) => row.clock !== null,
  );
  if (!clocked.length) return [];
  const groups = new Map<string, ShowDayItem[]>();
  for (const row of clocked) {
    const clock = row.clock as string;
    groups.set(clock, [...(groups.get(clock) ?? []), row.item]);
  }
  const marks = new Set(groups.keys());
  if (every30) {
    const first = clockMinutes(clocked[0].clock);
    const last = clockMinutes(clocked.at(-1)?.clock ?? null);
    if (first !== null && last !== null && last >= first) {
      for (
        let minute = Math.ceil(first / 30) * 30;
        minute <= last;
        minute += 30
      )
        marks.add(clockFromMinutes(minute));
    }
  }
  return [...marks]
    .map((clock) => ({ clock, minutes: clockMinutes(clock) ?? 0 }))
    .sort((a, b) => a.minutes - b.minutes)
    .map(({ clock }) => {
      const items = groups.get(clock) ?? [];
      return { clock, items, empty: items.length === 0 };
    });
}

// ─── Editing helpers ────────────────────────────────────────────────

/**
 * Coach-only stage-time edit: relative rows move because their clocks are
 * computed, so only the header time and its stamp change.
 */
export function setStageTime(
  plan: ShowDayPlan,
  time: string,
  now: string,
): ShowDayPlan {
  if (!isClockTime(time)) return plan;
  return { ...plan, stageTime: time, stageTimeUpdatedAt: now };
}

/**
 * Fixed and linked rows whose clock equals, or sits within ten minutes of, a
 * relative row on the same day. Those are the rows the coach must check after
 * a stage-time change.
 */
export function clashes(
  plan: ShowDayPlan,
  competition: Competition | undefined,
): Set<string> {
  const marked = new Set<string>();
  const relative = plan.items.flatMap((item) => {
    if (!isRelativeItem(item)) return [];
    const clock = clockMinutes(itemClock(item, plan, competition));
    return clock === null ? [] : [{ item, clock }];
  });
  if (!relative.length) return marked;
  for (const item of plan.items) {
    if (isRelativeItem(item)) continue;
    const clock = clockMinutes(itemClock(item, plan, competition));
    if (clock === null) continue;
    const near = relative.some(
      (candidate) =>
        candidate.item.dayId === item.dayId &&
        Math.abs(candidate.clock - clock) <= 10,
    );
    if (near) marked.add(item.id);
  }
  return marked;
}

function uniqueItemId(plan: ShowDayPlan, base: string): string {
  if (!plan.items.some((item) => item.id === base)) return base;
  let suffix = 2;
  while (plan.items.some((item) => item.id === `${base}-${suffix}`))
    suffix += 1;
  return `${base}-${suffix}`;
}

/**
 * Insert one linked row per competition time that is defined. Existing links
 * to the same event are left alone, so a second tap adds nothing.
 */
export function insertEventTimes(
  plan: ShowDayPlan,
  competition: Competition,
): ShowDayPlan {
  const day =
    plan.days.find((candidate) => candidate.date === competition.date) ??
    plan.days[0];
  if (!day) return plan;
  const linked = new Set(
    plan.items
      .filter((item) => item.dayId === day.id && item.linkedEventTime)
      .map((item) => item.linkedEventTime),
  );
  const additions: ShowDayItem[] = [];
  for (const definition of SHOW_DAY_EVENT_TIMES) {
    if (!competition.times?.[definition.key] || linked.has(definition.key))
      continue;
    additions.push({
      id: uniqueItemId(plan, `${plan.id}-event-${definition.key}`),
      dayId: day.id,
      linkedEventTime: definition.key,
      category: definition.category,
      title: definition.title,
    });
  }
  return additions.length
    ? { ...plan, items: [...plan.items, ...additions] }
    : plan;
}

// ─── Defaults and templates ─────────────────────────────────────────

/**
 * A fresh schedule for one entry: the show day (stable day-1 id) with the
 * date prefilled. The day before appears only when the athlete's peak block
 * has Travel for that date, and pulls that text in as a Travel row.
 */
export function defaultPlan(
  entry: CompetitionEntry,
  competition: Competition,
  block?: PeakBlock,
): ShowDayPlan {
  const plan: ShowDayPlan = {
    id: `show-day-${entry.id}`,
    entryId: entry.id,
    days: [{ id: SHOW_DAY_DAY_ID, label: "Show day", date: competition.date }],
    items: [],
    packing: [],
  };
  if (!block || block.clientId !== entry.clientId) return plan;
  const before = addLocalDays(competition.date, -1);
  const travel = block.days[before]?.travel?.trim();
  if (!travel) return plan;
  return {
    ...plan,
    days: [
      { id: SHOW_DAY_BEFORE_ID, label: "Day before", date: before },
      ...plan.days,
    ],
    items: [
      {
        id: `${plan.id}-travel`,
        dayId: SHOW_DAY_BEFORE_ID,
        category: "travel",
        title: "Travel",
        body: travel,
      },
    ],
  };
}

/**
 * Save a schedule's structure. Relative offsets, linked events, categories,
 * titles, packing texts and the grid option travel; item bodies do not unless
 * "Include instructions" was ticked. Dates are replaced by day offsets.
 */
export function toTemplate(
  plan: ShowDayPlan,
  options: {
    includeInstructions?: boolean;
    id?: string;
    name?: string;
    description?: string;
    updatedAt?: string;
    /** The competition date, so day offsets are right. Defaults to day 1. */
    showDate?: string;
  } = {},
): ShowDayTemplate {
  const id = options.id ?? `show-day-template-${plan.id}`;
  const showDate =
    options.showDate ??
    plan.days.find((day) => day.label.toLowerCase() === "show day")?.date ??
    plan.days[0]?.date;
  const offsetOf = (date: string) =>
    showDate && isLocalCalendarDate(showDate) && isLocalCalendarDate(date)
      ? Math.round(
          (Date.parse(`${date}T12:00:00Z`) -
            Date.parse(`${showDate}T12:00:00Z`)) /
            DAY_MS,
        )
      : 0;
  return {
    id,
    name: options.name ?? "Show day",
    ...(options.description ? { description: options.description } : {}),
    updatedAt: options.updatedAt ?? "",
    days: plan.days.map((day) => ({
      id: day.id,
      label: day.label,
      offsetDays: offsetOf(day.date),
    })),
    items: plan.items.map((item, index) => ({
      id: `${id}-item-${index + 1}`,
      dayId: item.dayId,
      ...(item.time !== undefined ? { time: item.time } : {}),
      ...(item.offsetMinutes !== undefined
        ? { offsetMinutes: item.offsetMinutes }
        : {}),
      ...(item.linkedEventTime
        ? { linkedEventTime: item.linkedEventTime }
        : {}),
      category: item.category,
      title: item.title,
      ...(options.includeInstructions && item.body ? { body: item.body } : {}),
      ...(item.highlight ? { highlight: true } : {}),
      ...(item.formCheck ? { formCheck: true } : {}),
      ...(item.mealOptionId ? { mealOptionId: item.mealOptionId } : {}),
    })),
    packing: plan.packing.map((item) => item.text).filter(Boolean),
    ...(plan.gridEvery30 ? { gridEvery30: true } : {}),
  };
}

/**
 * Start a schedule from a template. Days are placed relative to the
 * competition date; ticks and plan-specific ids are new.
 */
export function fromTemplate(
  template: ShowDayTemplate,
  entry: CompetitionEntry,
  competition: Competition,
  options: { id?: string } = {},
): ShowDayPlan {
  const id = options.id ?? `show-day-${entry.id}`;
  const days = template.days.length
    ? template.days.map((day) => ({
        id: day.id,
        label: day.label,
        date: addLocalDays(competition.date, day.offsetDays),
      }))
    : [{ id: SHOW_DAY_DAY_ID, label: "Show day", date: competition.date }];
  const dayIds = new Set(days.map((day) => day.id));
  const items = template.items
    .filter((item) => dayIds.has(item.dayId))
    .map((item, index) => ({
      id: `${id}-item-${index + 1}`,
      dayId: item.dayId,
      ...(item.time !== undefined ? { time: item.time } : {}),
      ...(item.offsetMinutes !== undefined
        ? { offsetMinutes: item.offsetMinutes }
        : {}),
      ...(item.linkedEventTime
        ? { linkedEventTime: item.linkedEventTime }
        : {}),
      category: item.category,
      title: item.title,
      ...(item.body ? { body: item.body } : {}),
      ...(item.highlight ? { highlight: true } : {}),
      ...(item.formCheck ? { formCheck: true } : {}),
      ...(item.mealOptionId ? { mealOptionId: item.mealOptionId } : {}),
    }));
  return {
    id,
    entryId: entry.id,
    days,
    items,
    packing: template.packing
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text, index) => ({
        id: `${id}-pack-${index + 1}`,
        text,
        done: false,
      })),
    ...(template.gridEvery30 ? { gridEvery30: true } : {}),
  };
}

// ─── Run of show ────────────────────────────────────────────────────

export type RunOfShowLine = {
  clock: string;
  initials: string;
  athleteId: string;
  athleteName: string;
  entryId: string;
  planId: string;
  dayId: string;
  item: ShowDayItem;
  /** Position in the athlete's plan; final tie-breaker. */
  order: number;
};

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts.at(-1)?.[0] ?? ""}`.toUpperCase();
}

/**
 * Every athlete's show-day rows at one competition, merged and sorted by
 * clock, then athlete name, then the row's order in that athlete's plan.
 */
export function runOfShow(
  state: CoachState,
  competitionId: string,
): RunOfShowLine[] {
  const competition = (state.competitions ?? []).find(
    (candidate) => candidate.id === competitionId,
  );
  if (!competition) return [];
  const entries = (state.competitionEntries ?? []).filter(
    (entry) =>
      entry.competitionId === competitionId && entry.status !== "withdrawn",
  );
  const plans = state.showDayPlans ?? [];
  const lines: RunOfShowLine[] = [];
  for (const entry of entries) {
    const plan = plans.find((candidate) => candidate.entryId === entry.id);
    if (!plan) continue;
    const client = state.clients.find(
      (candidate) => candidate.id === entry.clientId,
    );
    const athleteName = client?.name ?? "Athlete";
    const storedInitials = client?.initials?.trim();
    const initials = storedInitials
      ? storedInitials.toUpperCase()
      : initialsFor(athleteName);
    const day =
      plan.days.find((candidate) => candidate.date === competition.date) ??
      plan.days[0];
    if (!day) continue;
    plan.items.forEach((item, index) => {
      if (item.dayId !== day.id) return;
      const clock = itemClock(item, plan, competition);
      if (!clock) return;
      lines.push({
        clock,
        initials,
        athleteId: entry.clientId,
        athleteName,
        entryId: entry.id,
        planId: plan.id,
        dayId: day.id,
        item,
        order: index,
      });
    });
  }
  return lines.sort(
    (a, b) =>
      a.clock.localeCompare(b.clock) ||
      a.athleteName.localeCompare(b.athleteName) ||
      a.order - b.order ||
      a.planId.localeCompare(b.planId),
  );
}

// ─── Form checks and the athlete's stage banner ─────────────────────

/**
 * The coach message the athlete app sends for a form-check row. The item's
 * title becomes the Messages label; the text names the clock and day.
 */
export function formCheckMessage(
  plan: ShowDayPlan,
  item: ShowDayItem,
  options: {
    clientId: string;
    now: string;
    clock?: string | null;
    id?: string;
    attachments?: Media[];
  },
): Message {
  const day = plan.days.find((candidate) => candidate.id === item.dayId);
  const clock = options.clock ?? item.time ?? "";
  return {
    id: options.id ?? `form-check-${plan.id}-${item.id}-${options.now}`,
    clientId: options.clientId,
    text: `Form check${clock ? ` ${clock}` : ""} · ${day?.label ?? "Show day"}`,
    from: "client",
    date: options.now,
    read: false,
    priority: false,
    attachments: options.attachments ?? [],
    formCheck: { planId: plan.id, itemId: item.id, label: item.title },
  };
}

/** Plans whose entry belongs to an athlete. */
export function plansForClient(
  state: CoachState,
  clientId: string,
): ShowDayPlan[] {
  const entryIds = new Set(
    (state.competitionEntries ?? [])
      .filter((entry) => entry.clientId === clientId)
      .map((entry) => entry.id),
  );
  return (state.showDayPlans ?? []).filter((plan) =>
    entryIds.has(plan.entryId),
  );
}

export function planForEntry(
  state: CoachState,
  entryId: string,
): ShowDayPlan | undefined {
  return (state.showDayPlans ?? []).find((plan) => plan.entryId === entryId);
}

export type StageTimeBanner = {
  planId: string;
  entryId: string;
  time: string;
  updatedAt: string;
};

/**
 * The newest stage-time change this athlete has not seen. The marker is kept
 * per plan in `client.showDaySeen`, like `peakSeen` is kept per block day.
 */
export function athleteStageBanner(
  state: CoachState,
  clientId: string,
): StageTimeBanner | undefined {
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!client) return undefined;
  const seen = client.showDaySeen ?? {};
  let best: (StageTimeBanner & { stamp: number }) | undefined;
  for (const plan of plansForClient(state, clientId)) {
    if (!plan.stageTime || !plan.stageTimeUpdatedAt) continue;
    const stamp = Date.parse(plan.stageTimeUpdatedAt);
    if (!Number.isFinite(stamp)) continue;
    const seenAt = seen[plan.id] ? Date.parse(seen[plan.id]) : Number.NaN;
    if (Number.isFinite(seenAt) && stamp <= seenAt) continue;
    if (best && stamp <= best.stamp) continue;
    best = {
      planId: plan.id,
      entryId: plan.entryId,
      time: plan.stageTime,
      updatedAt: plan.stageTimeUpdatedAt,
      stamp,
    };
  }
  if (!best) return undefined;
  return {
    planId: best.planId,
    entryId: best.entryId,
    time: best.time,
    updatedAt: best.updatedAt,
  };
}

/** Dismiss the banner for one plan by stamping its seen marker. */
export function markShowDaySeen(
  state: CoachState,
  clientId: string,
  planId: string,
  now: string = new Date().toISOString(),
): CoachState {
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!client) return state;
  if (!(state.showDayPlans ?? []).some((plan) => plan.id === planId))
    return state;
  const showDaySeen = { ...(client.showDaySeen ?? {}), [planId]: now };
  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId ? { ...candidate, showDaySeen } : candidate,
    ),
  };
}

/** Route for the competition section's show-day editor. */
export function showDayRoute(competitionId: string, entryId: string): Route {
  return {
    section: "competitions",
    competition: competitionId,
    entry: entryId,
    tab: "show-day",
  };
}
