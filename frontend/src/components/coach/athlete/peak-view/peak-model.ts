// Peak view: pure model (slice 2a). One resolver for the day's prescription,
// block edits, layout defaults and week summaries. Tracked values never live in
// the block — they stay on `client.tracking`; this module only reads them when
// a caller hands values in (week summaries) or resolves activity targets.
//
// Hard product rules: the app never suggests water, sodium, carbohydrate or
// compound amounts. Block days hold only what the coach typed. Templates and
// block structure carry day types and layout, never numbers.

import {
  displayWeek,
  type ScheduledSession,
  scheduledSessions,
} from "../../../client-app/training-log/model";
import {
  calculateVariantNutrients,
  type MealPlan,
  type MealPlanVariant,
  type Nutrients,
  type TargetValue,
} from "../../../ethereal/mealplan/model";
import {
  allParameters,
  type CheckInMove,
  type CoachClient,
  type CoachState,
  checkInSkipped,
  type DayType,
  type Event,
  type Extra,
  eventsBetween,
  getParameter,
  type PeakBlock,
  type PeakBlockTemplate,
  type PeakColumn,
  type PeakDay,
  type PeakLayout,
  type PrescriptionColumn,
  type Template,
  type Variant,
} from "../../model";
import { planFoodMap, targetNumber, trainingPlanAt } from "../../plans/domain";
import {
  removeTemporaryNutrition,
  upsertTemporaryNutrition,
} from "../../plans/temporary-nutrition";
import { effectiveSessions } from "../../plans/training/training-model";
import type {
  ClientPlans,
  IifymOption,
  IifymPlan,
  TemporaryNutrition,
  TrainingPlan,
  TrainingSession,
} from "../../plans/types";
import {
  type ActivityTargetVersion,
  addLocalDays,
  isLocalCalendarDate,
  localToday,
  mondayOf,
  resolveActivityTarget,
  type StepsTarget,
} from "../../targets/model";
import {
  clientTracking,
  withTrackingText,
  withTrackingValue,
} from "../../tracking/data";
import { nutritionForDate, type ResolvedNutrition } from "../timeline";

// ─── Day types ──────────────────────────────────────────────────────

/** Stable ids for the starting day types; never stored unless the coach edits. */
export const DEFAULT_DAY_TYPES: DayType[] = [
  { id: "peak-day-type-diet-baseline", label: "Diet baseline" },
  { id: "peak-day-type-linear-load", label: "Linear load" },
  { id: "peak-day-type-load-taper-hold", label: "Load / taper / hold" },
  { id: "peak-day-type-refeed", label: "Refeed" },
  { id: "peak-day-type-reverse", label: "Reverse" },
  { id: "peak-day-type-diet-break", label: "Diet break" },
];

/** Show day is derived from the block's entries, never stored. */
export const SHOW_DAY_TYPE_ID = "peak-day-type-show-day";
export const SHOW_DAY_LABEL = "Show day";

export function defaultDayTypes(): DayType[] {
  return DEFAULT_DAY_TYPES.map((type) => ({ ...type }));
}

/** The workspace list, or the stable starting list when none is saved yet. */
export function dayTypesFor(state: CoachState): DayType[] {
  return state.dayTypes?.length ? state.dayTypes : DEFAULT_DAY_TYPES;
}

export function prescriptionColumnsFor(
  state: CoachState,
): PrescriptionColumn[] {
  return state.prescriptionColumns ?? [];
}

// ─── Dates ──────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

export function daysBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) /
      DAY_MS,
  );
}

/** Inclusive ISO dates from start to end; empty when invalid or reversed. */
export function datesBetween(start: string, end: string): string[] {
  if (!isLocalCalendarDate(start) || !isLocalCalendarDate(end) || start > end)
    return [];
  const dates: string[] = [];
  for (let date = start; date <= end; date = addLocalDays(date, 1))
    dates.push(date);
  return dates;
}

export function blockDates(block: PeakBlock): string[] {
  return datesBetween(block.startDate, block.endDate);
}

// ─── Blocks ─────────────────────────────────────────────────────────

export function blocksFor(state: CoachState, clientId: string): PeakBlock[] {
  return (state.peakBlocks ?? [])
    .filter((block) => block.clientId === clientId)
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) || a.id.localeCompare(b.id),
    );
}

/** The block covering a date. Overlaps resolve to the latest-starting block. */
export function blockFor(
  state: CoachState,
  clientId: string,
  date: string,
): PeakBlock | undefined {
  return blocksFor(state, clientId)
    .filter((block) => block.startDate <= date && date <= block.endDate)
    .at(-1);
}

/** Dates inside a block that are show days, derived from its entries. */
export function showDatesFor(state: CoachState, block: PeakBlock): Set<string> {
  const entryIds = new Set(block.entryIds);
  const competitions = new Map(
    (state.competitions ?? []).map((competition) => [
      competition.id,
      competition,
    ]),
  );
  const dates = new Set<string>();
  for (const entry of state.competitionEntries ?? []) {
    if (entry.clientId !== block.clientId) continue;
    if (!entryIds.has(entry.id)) continue;
    if (entry.status === "withdrawn") continue;
    const competition = competitions.get(entry.competitionId);
    if (!competition) continue;
    if (competition.date < block.startDate || competition.date > block.endDate)
      continue;
    dates.add(competition.date);
  }
  return dates;
}

// ─── Prescription ───────────────────────────────────────────────────

export type PrescriptionSource = "block" | "plan" | "none";
export type PrescriptionValue<T> = {
  value: T | undefined;
  source: PrescriptionSource;
};

export type DayNutritionPrescription = {
  label?: string;
  optionId?: string;
  temporaryId?: string;
  calories: PrescriptionValue<number>;
  protein: PrescriptionValue<number>;
  carbs: PrescriptionValue<number>;
  fat: PrescriptionValue<number>;
};

export type SessionPrescription = {
  rest?: boolean;
  sessionId?: string;
  label?: string;
  intensity?: string;
};

export type DayTypePrescription = {
  id?: string;
  label?: string;
  showDay: boolean;
};

export type Prescription = {
  date: string;
  blockId?: string;
  dayType: DayTypePrescription;
  nutrition: DayNutritionPrescription;
  salt: PrescriptionValue<number>;
  water: PrescriptionValue<{ liters?: number; toThirst?: boolean }>;
  session: PrescriptionValue<SessionPrescription>;
  intensity: PrescriptionValue<string>;
  cardio: PrescriptionValue<number>;
  steps: PrescriptionValue<number>;
  posing: PrescriptionValue<number>;
  peel: PrescriptionValue<boolean>;
  shave: PrescriptionValue<boolean>;
  travel: PrescriptionValue<string>;
  custom: Record<string, PrescriptionValue<number | string | boolean>>;
  athleteNote?: string;
  coachNote?: string;
  updatedAt?: string;
};

const value = <T>(
  value: T | undefined,
  source: PrescriptionSource,
): PrescriptionValue<T> => ({ value, source });

const missing = <T>(): PrescriptionValue<T> => ({
  value: undefined,
  source: "none",
});

export function dayTypeFor(
  state: CoachState,
  block: PeakBlock | undefined,
  date: string,
  day: PeakDay | undefined,
): DayTypePrescription {
  if (block && showDatesFor(state, block).has(date))
    return { id: SHOW_DAY_TYPE_ID, label: SHOW_DAY_LABEL, showDay: true };
  const dayType = day?.dayTypeId
    ? dayTypesFor(state).find((candidate) => candidate.id === day.dayTypeId)
    : undefined;
  return {
    id: dayType?.id,
    label: dayType?.label,
    showDay: false,
  };
}

function nutritionValues(resolved: ResolvedNutrition): Nutrients | undefined {
  const plan = resolved.plan;
  if (!plan) return undefined;
  if ("variants" in plan) {
    const variant: MealPlanVariant | undefined =
      plan.variants.find((item) => item.id === resolved.optionId) ??
      plan.variants[0];
    return variant
      ? calculateVariantNutrients(variant, planFoodMap)
      : undefined;
  }
  const option: IifymOption | undefined =
    plan.options.find((item) => item.id === resolved.optionId) ??
    plan.options[0];
  if (!option) return undefined;
  const targets = option.targets;
  return {
    calories:
      targets.style === "calories"
        ? targetNumber(targets.calories)
        : macroKcal(
            targetNumber(targets.protein),
            targetNumber(targets.carbs),
            targetNumber(targets.fat),
          ),
    protein: targetNumber(targets.protein),
    carbs: targetNumber(targets.carbs),
    fat: targetNumber(targets.fat),
  };
}

const round = (value: number) => Math.round(value);

function nutritionPrescription(
  client: CoachClient | undefined,
  date: string,
  day: PeakDay | undefined,
): DayNutritionPrescription {
  if (!client)
    return {
      calories: missing<number>(),
      protein: missing<number>(),
      carbs: missing<number>(),
      fat: missing<number>(),
    };
  const resolved = nutritionForDate(client, date);
  const nutrients = nutritionValues(resolved);
  const fromBlock =
    !!day?.temporaryNutritionId &&
    resolved.temporary?.id === day.temporaryNutritionId;
  const source: PrescriptionSource = fromBlock
    ? "block"
    : nutrients
      ? "plan"
      : "none";
  const macro = (amount: number | undefined) =>
    value(amount === undefined ? undefined : round(amount), source);
  return {
    label: resolved.label,
    optionId: resolved.optionId,
    temporaryId: resolved.temporary?.id,
    calories: macro(nutrients?.calories),
    protein: macro(nutrients?.protein),
    carbs: macro(nutrients?.carbs),
    fat: macro(nutrients?.fat),
  };
}

function stepTargetNumber(target: StepsTarget | null | undefined) {
  if (!target) return undefined;
  if (target.kind === "range") return Math.round((target.min + target.max) / 2);
  return target.value;
}

function stepsTargetValue(
  version: ActivityTargetVersion | undefined,
): number | undefined {
  const target = version?.target;
  if (version?.metric !== "steps" || !target) return undefined;
  return stepTargetNumber(target as StepsTarget);
}

function scheduledSessionFor(
  client: CoachClient,
  date: string,
): ScheduledSession | undefined {
  const plans = client.plans;
  if (!plans) return undefined;
  const plan = trainingPlanAt(plans.training, date);
  if (!plan) return undefined;
  return scheduledSessions(plan, displayWeek(plan, date)).find(
    (item) => item.date === date,
  );
}

function sessionById(
  plan: TrainingPlan,
  date: string,
  sessionId: string,
): TrainingSession | undefined {
  const week = displayWeek(plan, date);
  const candidates = [week - 1, week, week + 1];
  for (const candidate of candidates) {
    if (candidate < 1) continue;
    const found = effectiveSessions(plan, candidate).find(
      (session) => session.id === sessionId,
    );
    if (found) return found;
  }
  // A session may live in another plan week; scan the rest before giving up.
  const lastWeek = plan.program === "Evergreen" ? 1 : Math.max(1, plan.weeks);
  for (let candidate = 1; candidate <= lastWeek; candidate += 1) {
    if (candidates.includes(candidate)) continue;
    const found = effectiveSessions(plan, candidate).find(
      (session) => session.id === sessionId,
    );
    if (found) return found;
  }
  return undefined;
}

function sessionPrescription(
  client: CoachClient | undefined,
  date: string,
  day: PeakDay | undefined,
): PrescriptionValue<SessionPrescription> {
  const override = day?.training;
  const scheduled = client ? scheduledSessionFor(client, date) : undefined;
  let source: PrescriptionSource = "none";
  let session: SessionPrescription | undefined;
  if (override?.rest) {
    session = { rest: true, label: "Rest" };
    source = "block";
  } else if (override?.sessionId) {
    const plan = client?.plans
      ? trainingPlanAt(client.plans.training, date)
      : undefined;
    const named = plan
      ? sessionById(plan, date, override.sessionId)
      : undefined;
    session = {
      sessionId: override.sessionId,
      label: named?.name ?? scheduled?.session.name ?? "Session",
    };
    source = "block";
  } else if (override?.label) {
    session = { label: override.label };
    source = "block";
  } else if (scheduled) {
    session = {
      sessionId: scheduled.session.id,
      label: scheduled.session.name,
    };
    source = "plan";
  }
  if (override?.intensity) {
    session = { ...(session ?? {}), intensity: override.intensity };
    if (source === "none") source = "block";
  }
  return value(session, source);
}

/**
 * The single resolver for a day. The Peak grid (2a) and the athlete app (2b)
 * both read through this: block override first, then the normal plan,
 * scheduled training session and activity targets.
 */
export function prescriptionFor(
  state: CoachState,
  clientId: string,
  date: string,
): Prescription {
  const client = state.clients.find((candidate) => candidate.id === clientId);
  const block = blockFor(state, clientId, date);
  const day = block?.days[date];
  const plans = client?.plans;
  const activity = plans?.activityTargets ?? [];
  const stepsVersion = resolveActivityTarget({
    versions: activity,
    metric: "steps",
    date,
  });
  const cardioVersion = resolveActivityTarget({
    versions: activity,
    metric: "cardio",
    date,
  });
  const cardioTarget =
    cardioVersion?.target &&
    "minutesPerSession" in cardioVersion.target &&
    typeof cardioVersion.target.minutesPerSession === "number"
      ? cardioVersion.target.minutesPerSession
      : undefined;
  const custom: Record<
    string,
    PrescriptionValue<number | string | boolean>
  > = {};
  for (const column of prescriptionColumnsFor(state)) {
    const entry = day?.custom?.[column.id];
    custom[column.id] = value(entry, entry === undefined ? "none" : "block");
  }
  return {
    date,
    blockId: block?.id,
    dayType: dayTypeFor(state, block, date, day),
    nutrition: nutritionPrescription(client, date, day),
    salt:
      day?.salt === undefined ? missing<number>() : value(day.salt, "block"),
    water: day?.water
      ? value(day.water, "block")
      : missing<{
          liters?: number;
          toThirst?: boolean;
        }>(),
    session: sessionPrescription(client, date, day),
    intensity: day?.training?.intensity
      ? value(day.training.intensity, "block")
      : missing<string>(),
    cardio:
      day?.cardioMinutes === undefined
        ? cardioTarget === undefined
          ? missing<number>()
          : value(cardioTarget, "plan")
        : value(day.cardioMinutes, "block"),
    steps:
      day?.steps === undefined
        ? (() => {
            const target = stepsTargetValue(stepsVersion);
            return target === undefined
              ? missing<number>()
              : value(target, "plan");
          })()
        : value(day.steps, "block"),
    posing:
      day?.posingMinutes === undefined
        ? missing<number>()
        : value(day.posingMinutes, "block"),
    peel:
      day?.peel === undefined ? missing<boolean>() : value(day.peel, "block"),
    shave:
      day?.shave === undefined ? missing<boolean>() : value(day.shave, "block"),
    travel:
      day?.travel === undefined
        ? missing<string>()
        : value(day.travel, "block"),
    custom,
    athleteNote: day?.athleteNote,
    coachNote: day?.coachNote,
    updatedAt: day?.updatedAt,
  };
}

// ─── Session overrides ─────────────────────────────────────────────

export type SessionOverride =
  | { kind: "none" }
  | { kind: "rest" }
  | { kind: "session"; sessionId: string }
  | { kind: "custom"; label: string };

/** A block's training override for one date. */
export function sessionOverrideFor(
  state: CoachState,
  clientId: string,
  date: string,
): SessionOverride {
  const training = blockFor(state, clientId, date)?.days[date]?.training;
  if (!training) return { kind: "none" };
  if (training.rest) return { kind: "rest" };
  if (training.sessionId)
    return { kind: "session", sessionId: training.sessionId };
  if (training.label?.trim())
    return { kind: "custom", label: training.label.trim() };
  return { kind: "none" };
}

/**
 * Apply a training override to one week's scheduled items. Used by the athlete
 * app and the coach tracker so a block's Rest / session / custom label wins on
 * that date only.
 */
export function applySessionOverride(
  items: ScheduledSession[],
  plan: TrainingPlan | undefined,
  override: SessionOverride,
  date: string,
): ScheduledSession[] {
  if (override.kind === "none") return items;
  const rest = items.filter((item) => item.date !== date);
  if (override.kind === "rest") return rest;
  if (override.kind === "custom") {
    const custom: ScheduledSession = {
      occurrenceKey: `peak:custom:${date}`,
      date,
      session: {
        id: `peak-custom:${date}`,
        name: override.label,
        exercises: [],
      },
      weekdayLabel: "",
    };
    return [...rest, custom].sort((a, b) => a.date.localeCompare(b.date));
  }
  const session = plan
    ? sessionById(plan, date, override.sessionId)
    : undefined;
  if (!session) return rest;
  return [
    ...rest,
    {
      occurrenceKey: `peak:${date}:${session.id}`,
      date,
      session,
      weekdayLabel: "",
    },
  ].sort((a, b) => a.date.localeCompare(b.date));
}

/** Apply every date-level override in a list of scheduled occurrences. */
export function applySessionOverrides(
  items: ScheduledSession[],
  plan: TrainingPlan | undefined,
  overrideFor: (date: string) => SessionOverride,
): ScheduledSession[] {
  let result = items;
  for (const date of new Set(items.map((item) => item.date))) {
    const override = overrideFor(date);
    if (override.kind !== "none")
      result = applySessionOverride(result, plan, override, date);
  }
  return result;
}

// ─── Nutrition edits ───────────────────────────────────────────────

export type DayNutritionInput =
  | { kind: "normal" }
  | { kind: "macros"; carbs: number; protein: number; fat: number }
  | { kind: "variant"; optionId: string };

const macroKcal = (protein: number, carbs: number, fat: number) =>
  protein * 4 + carbs * 4 + fat * 9;

const asFixed = (amount: number): TargetValue => ({
  kind: "fixed",
  value: round(amount),
});

const peakNutritionId = (clientId: string, date: string) =>
  `temp-nutrition-peak-${clientId}-${date}`;

function peakNutritionLabel(
  state: CoachState,
  block: PeakBlock,
  date: string,
  day: PeakDay | undefined,
): string {
  const type = dayTypeFor(state, block, date, day);
  return type.label ? `Peak · ${type.label}` : "Peak";
}

/** The plan that applies on a date, ignoring this block's own temporary plan. */
function nutritionExcludingPeak(
  client: CoachClient,
  date: string,
  temporaryId: string | undefined,
): ResolvedNutrition {
  const plans = client.plans;
  if (!plans) return nutritionForDate(client, date);
  const temporary = (plans.nutrition.temporary ?? []).filter(
    (candidate) => candidate.id !== temporaryId,
  );
  return nutritionForDate(
    {
      ...client,
      plans: { ...plans, nutrition: { ...plans.nutrition, temporary } },
    },
    date,
  );
}

function buildMealTemporary(
  base: MealPlan,
  variant: MealPlanVariant,
  date: string,
  label: string,
  id: string,
  now: string,
): TemporaryNutrition {
  return {
    id,
    kind: "custom",
    label,
    startDate: date,
    endDate: date,
    source: "mealPlan",
    plan: {
      ...structuredClone(base),
      id: `${base.id}-peak-${date}`,
      variants: [structuredClone(variant)],
      activeVariantId: variant.id,
      schedule: { mode: "manual", selectedVariantId: variant.id },
    },
    createdAt: now,
  };
}

function buildIifymTemporary(
  base: IifymPlan,
  date: string,
  macros: { protein: number; carbs: number; fat: number },
  label: string,
  id: string,
  now: string,
): TemporaryNutrition {
  const option: IifymOption = {
    id: `peak-${date}`,
    label,
    targets: {
      style: "macros",
      calories: asFixed(macroKcal(macros.protein, macros.carbs, macros.fat)),
      protein: asFixed(macros.protein),
      carbs: asFixed(macros.carbs),
      fat: asFixed(macros.fat),
    },
  };
  return {
    id,
    kind: "custom",
    label,
    startDate: date,
    endDate: date,
    source: "iifym",
    plan: {
      ...structuredClone(base),
      id: `${base.id}-peak-${date}`,
      options: [option],
      schedule: { mode: "manual", selectedVariantId: option.id },
    },
    createdAt: now,
  };
}

const sameMacros = (
  a: Nutrients | undefined,
  b: { protein: number; carbs: number; fat: number },
) =>
  !!a &&
  round(a.protein) === round(b.protein) &&
  round(a.carbs) === round(b.carbs) &&
  round(a.fat) === round(b.fat);

/**
 * Write a one-day nutrition override. Creates a temporary plan only when the
 * day differs from the normal plan; `{ kind: "normal" }` removes it. IIFYM
 * athletes type C/P/F (kcal derived); meal-plan athletes pick a variant.
 */
export function setDayNutrition(
  state: CoachState,
  clientId: string,
  date: string,
  input: DayNutritionInput,
  now: string,
): CoachState {
  const block = blockFor(state, clientId, date);
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!block || !client?.plans || !isLocalCalendarDate(date)) return state;
  const day = block.days[date];
  const existingId = day?.temporaryNutritionId;
  const normal = nutritionExcludingPeak(client, date, existingId);
  const normalValues = nutritionValues(normal);
  const label = peakNutritionLabel(state, block, date, day);
  const temporaryId = existingId ?? peakNutritionId(clientId, date);
  let next: TemporaryNutrition | undefined;

  if (input.kind === "normal") {
    // No new temporary; the existing one (if any) is removed below.
  } else if (input.kind === "macros") {
    if (!normal.plan || !("options" in normal.plan)) return state;
    const macros = {
      protein: round(input.protein),
      carbs: round(input.carbs),
      fat: round(input.fat),
    };
    if (!sameMacros(normalValues, macros))
      next = buildIifymTemporary(
        normal.plan,
        date,
        macros,
        label,
        temporaryId,
        now,
      );
  } else {
    if (!normal.plan || !("variants" in normal.plan)) return state;
    const variant = normal.plan.variants.find(
      (candidate) => candidate.id === input.optionId,
    );
    if (!variant) return state;
    if (normal.optionId !== variant.id)
      next = buildMealTemporary(
        normal.plan,
        variant,
        date,
        label,
        temporaryId,
        now,
      );
  }

  let plans: ClientPlans = client.plans;
  if (existingId) plans = removeTemporaryNutrition(plans, existingId);
  if (next) plans = upsertTemporaryNutrition(plans, next);

  const nextDay: PeakDay = { ...(day ?? {}), updatedAt: now };
  if (next) nextDay.temporaryNutritionId = next.id;
  else delete nextDay.temporaryNutritionId;

  const days = { ...block.days };
  if (dayHasContent(nextDay)) days[date] = nextDay;
  else delete days[date];

  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId ? { ...candidate, plans } : candidate,
    ),
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === block.id ? { ...candidate, days } : candidate,
    ),
  };
}

function dayHasContent(day: PeakDay): boolean {
  return Object.entries(day).some(
    ([key, entry]) =>
      key !== "updatedAt" && entry !== undefined && entry !== null,
  );
}

/**
 * Write any `PeakDay` fields for one date and stamp `updatedAt`. The generic
 * day editor behind inline cell edits and row menus; an empty result removes
 * the day key so blocks stay override-only.
 */
export function setPeakDay(
  state: CoachState,
  clientId: string,
  date: string,
  patch: Partial<PeakDay>,
  now: string,
): CoachState {
  const block = blockFor(state, clientId, date);
  if (!block || !isLocalCalendarDate(date)) return state;
  const day: PeakDay = {
    ...(block.days[date] ?? {}),
    ...patch,
    updatedAt: now,
  };
  const days = { ...block.days };
  if (dayHasContent(day)) days[date] = day;
  else delete days[date];
  return {
    ...state,
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === block.id ? { ...candidate, days } : candidate,
    ),
  };
}

// ─── Check-in days ──────────────────────────────────────────────────

const PEAK_CHECK_IN_NOTE = "Peak check-in";

function recurringOn(state: CoachState, clientId: string, date: string) {
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!client) return false;
  const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  const schedule = [...client.schedules]
    .sort((a, b) => b.effective.localeCompare(a.effective))
    .find((candidate) => candidate.effective <= date);
  return !!schedule?.weekdays.includes(weekday);
}

/**
 * Tick or untick a peak check-in day. On: an Extra with `form: "peak"` (no
 * metrics). Off: remove that Extra, or skip the recurring occurrence through
 * `checkInMoves` (`to: null`) when the day has one.
 */
export function setCheckIn(
  state: CoachState,
  clientId: string,
  date: string,
  on: boolean,
): CoachState {
  const existing = state.extras.find(
    (extra) => extra.clientId === clientId && extra.date === date,
  );
  const skipped = checkInSkipped(state, clientId, date);
  const extras = [...state.extras];
  const moves = [...(state.checkInMoves ?? [])];

  if (on) {
    const withoutSkip = moves.filter(
      (move) =>
        !(move.clientId === clientId && move.from === date && move.to === null),
    );
    if (existing) {
      const index = extras.indexOf(existing);
      if (existing.form === "peak" && existing.type === "Custom")
        return { ...state, checkInMoves: withoutSkip };
      extras[index] = {
        ...existing,
        type: "Custom",
        note: existing.note?.trim() ? existing.note : PEAK_CHECK_IN_NOTE,
        form: "peak",
      };
      return { ...state, extras, checkInMoves: withoutSkip };
    }
    return {
      ...state,
      extras: [
        ...extras,
        {
          id: `peak-checkin-${clientId}-${date}`,
          clientId,
          date,
          type: "Custom",
          note: PEAK_CHECK_IN_NOTE,
          form: "peak",
        } satisfies Extra,
      ],
      checkInMoves: withoutSkip,
    };
  }

  const peakExtra = extras.find(
    (extra) =>
      extra.clientId === clientId &&
      extra.date === date &&
      extra.form === "peak",
  );
  if (peakExtra) extras.splice(extras.indexOf(peakExtra), 1);
  const stillHasExtra = extras.some(
    (extra) => extra.clientId === clientId && extra.date === date,
  );
  const addSkip =
    recurringOn(state, clientId, date) && !stillHasExtra && !skipped;
  if (addSkip)
    moves.push({ clientId, from: date, to: null } satisfies CheckInMove);
  if (!peakExtra && !addSkip) return state;
  return { ...state, extras, checkInMoves: moves };
}

/** The check-in event for one cell, if the day has one. */
export function checkInEvent(
  state: CoachState,
  clientId: string,
  date: string,
): Event | undefined {
  return eventsBetween(state, date, date).find(
    (event) => event.clientId === clientId,
  );
}

// ─── Layout ─────────────────────────────────────────────────────────

const numericSummary = "avg" as const;

export function defaultPeakColumns(
  saltUnit: "g-salt" | "mg-sodium" = "g-salt",
): Record<string, PeakColumn> {
  const sodium = saltUnit === "mg-sodium";
  return {
    weight: {
      source: { parameterId: "weight" },
      side: "tracked",
      log: "morning",
      unit: "kg",
      decimals: 1,
      summary: numericSummary,
    },
    "weight-pm": {
      source: { parameterId: "weight-pm" },
      side: "tracked",
      log: "evening",
      unit: "kg",
      decimals: 1,
      summary: numericSummary,
    },
    carbs: {
      source: { builtIn: "carbs" },
      side: "both",
      log: "evening",
      unit: "g",
      decimals: 0,
      summary: numericSummary,
    },
    protein: {
      source: { builtIn: "protein" },
      side: "both",
      log: "evening",
      unit: "g",
      decimals: 0,
      summary: numericSummary,
    },
    fat: {
      source: { builtIn: "fat" },
      side: "both",
      log: "evening",
      unit: "g",
      decimals: 0,
      summary: numericSummary,
    },
    calories: {
      source: { builtIn: "calories" },
      side: "both",
      log: "evening",
      unit: "kcal",
      decimals: 0,
      summary: numericSummary,
    },
    salt: {
      source: { builtIn: "salt" },
      side: "both",
      log: "evening",
      unit: sodium ? "mg" : "g",
      decimals: sodium ? 0 : 1,
      summary: numericSummary,
      tolerancePercent: 10,
    },
    water: {
      source: { builtIn: "water" },
      side: "both",
      log: "evening",
      unit: "L",
      decimals: 1,
      summary: numericSummary,
      tolerancePercent: 10,
    },
    session: {
      source: { builtIn: "session" },
      side: "prescribed",
      summary: "none",
    },
    intensity: {
      source: { builtIn: "intensity" },
      side: "prescribed",
      summary: "none",
    },
    cardio: {
      source: { builtIn: "cardio" },
      side: "both",
      log: "evening",
      unit: "min",
      decimals: 0,
      summary: "sum",
    },
    steps: {
      source: { builtIn: "steps" },
      side: "both",
      log: "evening",
      decimals: 0,
      summary: numericSummary,
    },
    peel: {
      source: { builtIn: "peel" },
      side: "both",
      log: "evening",
      summary: "count",
    },
    shave: {
      source: { builtIn: "shave" },
      side: "both",
      log: "evening",
      summary: "count",
    },
    travel: {
      source: { builtIn: "travel" },
      side: "prescribed",
      summary: "none",
    },
    look: {
      source: { parameterId: "look" },
      side: "tracked",
      log: "evening",
      summary: "none",
    },
    "look-score": {
      source: { parameterId: "look-score" },
      side: "tracked",
      log: "evening",
      summary: numericSummary,
    },
    posing: {
      source: { builtIn: "posing" },
      side: "both",
      log: "evening",
      unit: "min",
      decimals: 0,
      summary: numericSummary,
    },
    photos: {
      source: { builtIn: "photos" },
      side: "tracked",
      log: "both",
      summary: "none",
    },
    symptoms: {
      source: { parameterId: "peak-symptoms" },
      side: "tracked",
      log: "evening",
      summary: "none",
    },
  };
}

/** The sheet's starting groups (handoff §8). Check-in is sticky, not a group. */
export function defaultLayout(): PeakLayout {
  return {
    groups: [
      {
        id: "peak-group-bodyweight",
        label: "Bodyweight",
        columnIds: ["weight", "weight-pm"],
      },
      {
        id: "peak-group-nutrition",
        label: "Nutrition",
        columnIds: ["carbs", "protein", "fat"],
      },
      {
        id: "peak-group-electrolytes",
        label: "Electrolytes",
        columnIds: ["salt", "water"],
      },
      {
        id: "peak-group-training",
        label: "Training",
        columnIds: ["session", "intensity"],
      },
      {
        id: "peak-group-expenditure",
        label: "Expenditure",
        columnIds: ["cardio", "steps"],
      },
      {
        id: "peak-group-more",
        label: "More",
        columnIds: ["peel", "shave", "travel", "symptoms"],
      },
    ],
  };
}

/** Drop malformed saved layout groups instead of rejecting the workspace. */
export function normalizePeakLayout(value: unknown): PeakLayout | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const groups = (value as { groups?: unknown }).groups;
  if (!Array.isArray(groups)) return undefined;
  const clean = groups.flatMap((group) => {
    if (!group || typeof group !== "object" || Array.isArray(group)) return [];
    const entry = group as Record<string, unknown>;
    if (
      typeof entry.id !== "string" ||
      typeof entry.label !== "string" ||
      !Array.isArray(entry.columnIds) ||
      !entry.columnIds.every((id) => typeof id === "string")
    )
      return [];
    return [
      {
        id: entry.id,
        label: entry.label,
        columnIds: entry.columnIds as string[],
        ...(typeof entry.collapsed === "boolean"
          ? { collapsed: entry.collapsed }
          : {}),
      },
    ];
  });
  return clean.length ? { groups: clean } : undefined;
}

/**
 * Layout resolution order for an existing block: the block's saved layout, any
 * caller sources in turn (snapshot, library template), the coach's default,
 * then the sheet layout. Pass them in that order.
 */
export function resolveLayout(
  ...sources: (PeakLayout | undefined)[]
): PeakLayout {
  for (const source of sources) {
    const layout = normalizePeakLayout(source);
    if (layout) return layout;
  }
  return defaultLayout();
}

/** The library template and variant an athlete is assigned to, when it exists. */
export function assignedTemplate(
  state: CoachState,
  client: CoachClient,
): { template: Template; variant: Variant } | undefined {
  const assignment = client.assignment;
  if (!assignment) return undefined;
  const template = state.templates.find(
    (candidate) => candidate.id === assignment.templateId,
  );
  if (!template) return undefined;
  const variant =
    template.variants.find(
      (candidate) => candidate.id === assignment.variantId,
    ) ??
    template.legacyConfigurations?.find(
      (candidate) => candidate.id === assignment.variantId,
    );
  return variant ? { template, variant } : undefined;
}

/**
 * A new block's starting layout: the block being copied, the athlete's own
 * setup snapshot, the library template variant the coach edits, the coach's
 * default, then the sheet layout.
 */
export function layoutForNewBlock(
  state: CoachState,
  client: CoachClient,
  copied?: PeakLayout,
): PeakLayout {
  const assignment = client.assignment;
  const snapshotVariant = assignment
    ? (assignment.snapshot.variants.find(
        (candidate) => candidate.id === assignment.variantId,
      ) ??
      assignment.snapshot.legacyConfigurations?.find(
        (candidate) => candidate.id === assignment.variantId,
      ))
    : undefined;
  return resolveLayout(
    copied,
    snapshotVariant?.peakLayout,
    assignedTemplate(state, client)?.variant.peakLayout,
    state.preferences.peakLayout,
  );
}

// ─── Deviations and week summaries ──────────────────────────────────

/**
 * The tracked value a Peak column reads for a date, from `client.tracking`.
 * Built-in nutrition/activity columns map to the normal tracker parameters;
 * salt follows the block's unit; peel/shave come from the athlete's ticks.
 * Coach-defined prescription columns have no tracked side.
 */
export function trackedValueFor(
  client: CoachClient,
  block: PeakBlock,
  date: string,
  columnId: string,
): number | string | boolean | undefined {
  const column = block.columns[columnId];
  if (!column) return undefined;
  const day = block.days[date];
  const source = column.source;
  if ("prescriptionColumnId" in source) return undefined;
  if ("builtIn" in source) {
    const parameterId =
      source.builtIn === "salt"
        ? block.saltUnit === "mg-sodium"
          ? "sodium-intake"
          : "salt-intake"
        : source.builtIn === "water"
          ? "water"
          : source.builtIn === "cardio"
            ? "cardio-duration"
            : source.builtIn === "steps"
              ? "steps"
              : source.builtIn === "posing"
                ? "posing-minutes"
                : source.builtIn === "carbs" ||
                    source.builtIn === "protein" ||
                    source.builtIn === "fat" ||
                    source.builtIn === "calories"
                  ? source.builtIn
                  : undefined;
    if (source.builtIn === "peel") return day?.peelDone;
    if (source.builtIn === "shave") return day?.shaveDone;
    if (!parameterId) return undefined;
    return trackingValue(client, date, parameterId);
  }
  return trackingValue(client, date, source.parameterId);
}

function trackingValue(
  client: CoachClient,
  date: string,
  parameterId: string,
): number | string | undefined {
  const entry = clientTracking(client).find(
    (candidate) => candidate.date === date,
  );
  const numeric = entry?.values[parameterId];
  if (typeof numeric === "number" && Number.isFinite(numeric)) return numeric;
  const text = client.tracking?.text?.[`${date}:${parameterId}`];
  return text === undefined || text === "" ? undefined : text;
}

export type Deviation = { delta: number; percent: number; beyond: boolean };

/** Tracked vs prescribed beyond a percentage tolerance (default 10%). */
export function deviation(
  prescribed: number | null | undefined,
  tracked: number | null | undefined,
  tolerancePercent = 10,
): Deviation | undefined {
  if (
    typeof prescribed !== "number" ||
    typeof tracked !== "number" ||
    !Number.isFinite(prescribed) ||
    !Number.isFinite(tracked)
  )
    return undefined;
  if (prescribed === 0) {
    const delta = tracked - prescribed;
    return {
      delta,
      percent: delta === 0 ? 0 : Number.POSITIVE_INFINITY,
      beyond: delta !== 0,
    };
  }
  const delta = tracked - prescribed;
  const percent = (Math.abs(delta) / Math.abs(prescribed)) * 100;
  return { delta, percent, beyond: percent > tolerancePercent };
}

export type PeakColumnSummary = {
  columnId: string;
  summary: "avg" | "sum" | "count";
  value?: number;
  previous?: number;
  change?: number;
};

export type PeakWeekSummary = {
  /** Monday to Sunday of the week's visible days. */
  start: string;
  end: string;
  dates: string[];
  columns: PeakColumnSummary[];
};

type SummaryMode = PeakColumnSummary["summary"];

const summaryFor = (column: PeakColumn): SummaryMode | undefined =>
  column.summary === "avg" ||
  column.summary === "sum" ||
  column.summary === "count"
    ? column.summary
    : undefined;

function layoutColumnIds(block: PeakBlock): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const group of block.layout?.groups ?? [])
    for (const id of group.columnIds)
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
  return ids;
}

function summarise(
  dates: string[],
  columnId: string,
  mode: SummaryMode,
  valuesForDate: (date: string, columnId: string) => number | null | undefined,
): number | undefined {
  const values = dates.flatMap((date) => {
    const entry = valuesForDate(date, columnId);
    return typeof entry === "number" && Number.isFinite(entry) ? [entry] : [];
  });
  if (!values.length) return undefined;
  if (mode === "count") return values.length;
  const total = values.reduce((sum, entry) => sum + entry, 0);
  if (mode === "sum") return Math.round(total * 100) / 100;
  return Math.round((total / values.length) * 10) / 10;
}

/**
 * One summary row per visible week: the configured summary for every column
 * that declares one (avg AM weight, Δ against the previous week, avg carbs…).
 * `valuesForDate` supplies the numbers the caller shows (usually tracked).
 */
export function weekSummaries(
  block: PeakBlock,
  valuesForDate: (date: string, columnId: string) => number | null | undefined,
  dates?: string[],
): PeakWeekSummary[] {
  const visible = (dates ?? blockDates(block))
    .filter((date) => date >= block.startDate && date <= block.endDate)
    .sort();
  const weeks = new Map<string, string[]>();
  for (const date of visible) {
    const monday = mondayOf(date);
    weeks.set(monday, [...(weeks.get(monday) ?? []), date]);
  }
  const columns = layoutColumnIds(block).flatMap((id) => {
    const column = block.columns[id];
    const mode = column ? summaryFor(column) : undefined;
    return column && mode ? [{ id, column, mode }] : [];
  });
  const weekEntries = [...weeks.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const computed = weekEntries.map(([start, weekDates]) => ({
    start,
    end: addLocalDays(start, 6),
    dates: weekDates,
    values: new Map(
      columns.map(({ id, mode }) => [
        id,
        summarise(weekDates, id, mode, valuesForDate),
      ]),
    ),
  }));
  return computed.map((week, index) => ({
    start: week.start,
    end: week.end,
    dates: week.dates,
    columns: columns.map(({ id, mode }) => {
      const current = week.values.get(id);
      const previous =
        index > 0 ? computed[index - 1].values.get(id) : undefined;
      return {
        columnId: id,
        summary: mode,
        ...(current === undefined ? {} : { value: current }),
        ...(previous === undefined ? {} : { previous }),
        ...(current !== undefined && previous !== undefined
          ? { change: Math.round((current - previous) * 10) / 10 }
          : {}),
      };
    }),
  }));
}

// ─── Copy, fill, shift, resize ──────────────────────────────────────

export type CopiedDay = {
  /** Prescription fields; nutrition is carried separately. */
  day: PeakDay;
  nutrition?: DayNutritionInput;
};

const withoutNutrition = (day: PeakDay | undefined): PeakDay => {
  if (!day) return {};
  const copy = structuredClone(day);
  delete copy.temporaryNutritionId;
  return copy;
};

function nutritionInputForDay(
  client: CoachClient | undefined,
  date: string,
  day: PeakDay | undefined,
): DayNutritionInput | undefined {
  if (!client || !day?.temporaryNutritionId) return undefined;
  const temporary = (client.plans?.nutrition.temporary ?? []).find(
    (candidate) => candidate.id === day.temporaryNutritionId,
  );
  if (!temporary || temporary.source !== nutritionForDate(client, date).source)
    return undefined;
  const plan = temporary.plan;
  if ("variants" in plan) {
    const variant = plan.variants[0];
    return variant ? { kind: "variant", optionId: variant.id } : undefined;
  }
  const option = plan.options[0];
  if (!option) return undefined;
  return {
    kind: "macros",
    protein: round(targetNumber(option.targets.protein)),
    carbs: round(targetNumber(option.targets.carbs)),
    fat: round(targetNumber(option.targets.fat)),
  };
}

/** Capture one day for pasting. */
export function copyDay(
  state: CoachState,
  clientId: string,
  date: string,
): CopiedDay | undefined {
  const block = blockFor(state, clientId, date);
  if (!block) return undefined;
  const client = state.clients.find((candidate) => candidate.id === clientId);
  const day = block.days[date];
  return {
    day: withoutNutrition(day),
    nutrition: nutritionInputForDay(client, date, day),
  };
}

/** Write a captured day onto another date (nutrition re-created for that day). */
export function pasteDay(
  state: CoachState,
  clientId: string,
  date: string,
  copied: CopiedDay,
  now: string,
): CoachState {
  const block = blockFor(state, clientId, date);
  if (!block) return state;
  const next: PeakDay = {
    ...structuredClone(copied.day),
    updatedAt: now,
  };
  const days = { ...block.days, [date]: next };
  let result: CoachState = {
    ...state,
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === block.id ? { ...candidate, days } : candidate,
    ),
  };
  result = setDayNutrition(
    result,
    clientId,
    date,
    copied.nutrition ?? { kind: "normal" },
    now,
  );
  return result;
}

/** Fill the selected days from one day's prescription (whole row). */
export function fillDown(
  state: CoachState,
  clientId: string,
  sourceDate: string,
  targetDates: string[],
  now: string,
): CoachState {
  const copied = copyDay(state, clientId, sourceDate);
  if (!copied) return state;
  return targetDates.reduce(
    (result, date) =>
      date === sourceDate
        ? result
        : pasteDay(result, clientId, date, copied, now),
    state,
  );
}

/** Copy seven days from one week start onto another week start. */
export function copyWeek(
  state: CoachState,
  clientId: string,
  sourceStart: string,
  targetStart: string,
  now: string,
): CoachState {
  const copied: (CopiedDay | undefined)[] = Array.from({ length: 7 }, (_, i) =>
    copyDay(state, clientId, addLocalDays(sourceStart, i)),
  );
  return copied.reduce<CoachState>(
    (result, day, index) =>
      day
        ? pasteDay(result, clientId, addLocalDays(targetStart, index), day, now)
        : result,
    state,
  );
}

/** Clear a day's prescription, keeping its day type. */
export function resetDay(
  state: CoachState,
  clientId: string,
  date: string,
  now: string,
): CoachState {
  const block = blockFor(state, clientId, date);
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!block) return state;
  const day = block.days[date];
  const days = { ...block.days };
  if (day?.dayTypeId) days[date] = { dayTypeId: day.dayTypeId, updatedAt: now };
  else delete days[date];
  const clientPlans =
    client?.plans && day?.temporaryNutritionId
      ? removeTemporaryNutrition(client.plans, day.temporaryNutritionId)
      : client?.plans;
  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId && clientPlans
        ? { ...candidate, plans: clientPlans }
        : candidate,
    ),
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === block.id ? { ...candidate, days } : candidate,
    ),
  };
}

function updateBlock(
  state: CoachState,
  blockId: string,
  update: (block: PeakBlock) => PeakBlock,
): CoachState {
  return {
    ...state,
    peakBlocks: (state.peakBlocks ?? []).map((block) =>
      block.id === blockId ? update(block) : block,
    ),
  };
}

/**
 * Move a block by whole days: dates, day keys and the one-day temporary
 * nutrition plans the block created.
 */
export function shiftBlock(
  state: CoachState,
  blockId: string,
  days: number,
  now: string,
): CoachState {
  if (!Number.isInteger(days) || days === 0) return state;
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const shifted: Record<string, PeakDay> = {};
  const movedTemporaries = new Map<string, string>();
  for (const [date, day] of Object.entries(block.days)) {
    const nextDate = addLocalDays(date, days);
    shifted[nextDate] = { ...day, updatedAt: now };
    if (day.temporaryNutritionId)
      movedTemporaries.set(day.temporaryNutritionId, nextDate);
  }
  const client = state.clients.find(
    (candidate) => candidate.id === block.clientId,
  );
  const plans = client?.plans;
  const temporary = plans?.nutrition.temporary?.map((plan) => {
    const nextDate = movedTemporaries.get(plan.id);
    if (!nextDate) return plan;
    return { ...plan, startDate: nextDate, endDate: nextDate };
  });
  const clients =
    plans && temporary
      ? state.clients.map((candidate) =>
          candidate.id === block.clientId
            ? {
                ...candidate,
                plans: {
                  ...plans,
                  nutrition: { ...plans.nutrition, temporary },
                },
              }
            : candidate,
        )
      : state.clients;
  return {
    ...state,
    clients,
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === blockId
        ? {
            ...candidate,
            startDate: addLocalDays(candidate.startDate, days),
            endDate: addLocalDays(candidate.endDate, days),
            days: shifted,
          }
        : candidate,
    ),
  };
}

/** Shorten or extend a block; dropped days lose their temporary plans. */
export function resizeBlock(
  state: CoachState,
  blockId: string,
  startDate: string,
  endDate: string,
): CoachState {
  if (
    !isLocalCalendarDate(startDate) ||
    !isLocalCalendarDate(endDate) ||
    endDate < startDate
  )
    return state;
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const days: Record<string, PeakDay> = {};
  const droppedTemporaryIds = new Set<string>();
  const keptTemporaryIds = new Set<string>();
  for (const [date, day] of Object.entries(block.days)) {
    if (date >= startDate && date <= endDate) {
      days[date] = day;
      if (day.temporaryNutritionId)
        keptTemporaryIds.add(day.temporaryNutritionId);
    } else if (day.temporaryNutritionId) {
      droppedTemporaryIds.add(day.temporaryNutritionId);
    }
  }
  for (const id of keptTemporaryIds) droppedTemporaryIds.delete(id);
  const client = state.clients.find(
    (candidate) => candidate.id === block.clientId,
  );
  let clients = state.clients;
  if (client?.plans && droppedTemporaryIds.size) {
    let plans = client.plans;
    for (const id of droppedTemporaryIds)
      plans = removeTemporaryNutrition(plans, id);
    clients = state.clients.map((candidate) =>
      candidate.id === block.clientId ? { ...candidate, plans } : candidate,
    );
  }
  return updateBlock({ ...state, clients }, blockId, (candidate) => ({
    ...candidate,
    startDate,
    endDate,
    days,
  }));
}

export type CopyPastBlockOptions = {
  /** Deterministic id for the new block (defaults to a copy id). */
  id?: string;
};

/**
 * Copy a past block so its show days line up with `targetShowDate`. The new
 * block owns copies of the one-day temporary plans; the source stays intact.
 */
export function copyPastBlock(
  state: CoachState,
  clientId: string,
  sourceBlockId: string,
  targetShowDate: string,
  now: string,
  options: CopyPastBlockOptions = {},
): CoachState {
  const source = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === sourceBlockId,
  );
  if (!source || source.clientId !== clientId) return state;
  if (!isLocalCalendarDate(targetShowDate)) return state;
  const id = options.id ?? `peak-block-copy-${source.id}-${targetShowDate}`;
  if ((state.peakBlocks ?? []).some((candidate) => candidate.id === id))
    return state;

  const sourceShows = [...showDatesFor(state, source)].sort();
  const sourceShow = sourceShows.at(-1);
  const offset = sourceShow ? daysBetween(sourceShow, targetShowDate) : 0;
  const client = state.clients.find((candidate) => candidate.id === clientId);

  const days: Record<string, PeakDay> = {};
  const copies: TemporaryNutrition[] = [];
  for (const [date, day] of Object.entries(source.days)) {
    const nextDate = addLocalDays(date, offset);
    const nextDay = structuredClone(day);
    if (day.temporaryNutritionId) {
      const original = (client?.plans?.nutrition.temporary ?? []).find(
        (candidate) => candidate.id === day.temporaryNutritionId,
      );
      if (original) {
        const copyId = `temp-nutrition-peak-copy-${id}-${nextDate}`;
        copies.push({
          ...structuredClone(original),
          id: copyId,
          startDate: nextDate,
          endDate: nextDate,
          createdAt: now,
        });
        nextDay.temporaryNutritionId = copyId;
      } else delete nextDay.temporaryNutritionId;
    }
    days[nextDate] = nextDay;
  }

  // Keep the shows that still exist at their shifted dates, plus the target.
  const entryIds = new Set<string>();
  const entriesByDate = new Map<string, string[]>();
  for (const entry of state.competitionEntries ?? []) {
    if (entry.clientId !== clientId || entry.status === "withdrawn") continue;
    const competition = (state.competitions ?? []).find(
      (candidate) => candidate.id === entry.competitionId,
    );
    if (!competition) continue;
    const list = entriesByDate.get(competition.date) ?? [];
    list.push(entry.id);
    entriesByDate.set(competition.date, list);
  }
  for (const show of sourceShows) {
    for (const entryId of entriesByDate.get(addLocalDays(show, offset)) ?? [])
      entryIds.add(entryId);
  }
  for (const entryId of entriesByDate.get(targetShowDate) ?? [])
    entryIds.add(entryId);

  let plans: ClientPlans | undefined = client?.plans;
  if (plans && copies.length)
    plans = copies.reduce(
      (result, temporary) => upsertTemporaryNutrition(result, temporary),
      plans,
    );

  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId && plans ? { ...candidate, plans } : candidate,
    ),
    peakBlocks: [
      ...(state.peakBlocks ?? []),
      {
        ...structuredClone(source),
        id,
        startDate: addLocalDays(source.startDate, offset),
        endDate: addLocalDays(source.endDate, offset),
        entryIds: [...entryIds],
        days,
      },
    ],
  };
}

/** Delete a block and exactly the temporary nutrition plans it created. */
export function removeBlock(state: CoachState, blockId: string): CoachState {
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const temporaryIds = new Set(
    Object.values(block.days)
      .map((day) => day.temporaryNutritionId)
      .filter((id): id is string => !!id),
  );
  const client = state.clients.find(
    (candidate) => candidate.id === block.clientId,
  );
  let clients = state.clients;
  if (client?.plans && temporaryIds.size) {
    let plans = client.plans;
    for (const id of temporaryIds) plans = removeTemporaryNutrition(plans, id);
    clients = state.clients.map((candidate) =>
      candidate.id === block.clientId ? { ...candidate, plans } : candidate,
    );
  }
  return {
    ...state,
    clients,
    peakBlocks: (state.peakBlocks ?? []).filter(
      (candidate) => candidate.id !== blockId,
    ),
  };
}

/**
 * Create a block. Shows inside the range are listed and ticked; their dates
 * become show days automatically. The layout resolves from the caller's
 * sources (copied block, template variant, coach default) or the sheet default.
 */
export function createBlock(
  state: CoachState,
  input: {
    id: string;
    clientId: string;
    startDate: string;
    endDate: string;
    seasonId?: string;
    saltUnit?: "g-salt" | "mg-sodium";
    layout?: PeakLayout;
  },
): CoachState {
  if (
    !isLocalCalendarDate(input.startDate) ||
    !isLocalCalendarDate(input.endDate) ||
    input.endDate < input.startDate
  )
    return state;
  if ((state.peakBlocks ?? []).some((block) => block.id === input.id))
    return state;
  const entryIds = (state.competitionEntries ?? [])
    .filter((entry) => entry.clientId === input.clientId)
    .filter((entry) => entry.status !== "withdrawn")
    .filter((entry) => {
      const competition = (state.competitions ?? []).find(
        (candidate) => candidate.id === entry.competitionId,
      );
      return (
        !!competition &&
        competition.date >= input.startDate &&
        competition.date <= input.endDate
      );
    })
    .map((entry) => entry.id);
  const layout = resolveLayout(input.layout);
  const columns = layoutColumns(
    state,
    layout,
    defaultPeakColumns(input.saltUnit),
  );
  const checkInDefaults = state.preferences.peakCheckInDefaults;
  return {
    ...state,
    peakBlocks: [
      ...(state.peakBlocks ?? []),
      {
        id: input.id,
        clientId: input.clientId,
        ...(input.seasonId ? { seasonId: input.seasonId } : {}),
        startDate: input.startDate,
        endDate: input.endDate,
        entryIds,
        layout,
        columns,
        ...(input.saltUnit ? { saltUnit: input.saltUnit } : {}),
        ...(checkInDefaults
          ? {
              checkIn: {
                poses: [...checkInDefaults.poses],
                video: checkInDefaults.video,
              },
            }
          : {}),
        days: {},
      },
    ],
  };
}

// ─── Athlete logs ───────────────────────────────────────────────────

/** Athlete-facing safety copy. The app never interprets symptoms further. */
export const PEAK_SYMPTOM_MESSAGE =
  "Your coach has been notified. If you feel unwell, stop and seek medical help.";

/** Sensible poses when a block's check-in settings leave them empty. */
export const PEAK_DEFAULT_POSES = [
  "Front relaxed",
  "Side relaxed",
  "Back relaxed",
  "Front double biceps",
];

const BUILT_IN_LOG_LABELS: Record<string, string> = {
  carbs: "Carbs",
  protein: "Protein",
  fat: "Fat",
  calories: "Energy",
  salt: "Salt",
  water: "Water",
  cardio: "Cardio",
  steps: "Steps",
  posing: "Posing",
  peel: "Peel",
  shave: "Shave",
  photos: "Photos",
};

export type PeakLogKind =
  | "number"
  | "text"
  | "choice"
  | "multi-choice"
  | "tick"
  | "photos";

/** One field in a Morning or Evening log. `id` is the tracker key written. */
export type PeakLogField = {
  id: string;
  columnId: string;
  label: string;
  kind: PeakLogKind;
  unit?: string;
  decimals?: 0 | 1 | 2;
  options?: string[];
};

export type PeakLogSlots = {
  morning: PeakLogField[];
  evening: PeakLogField[];
};

type LogTarget = Omit<PeakLogField, "columnId">;

function parameterKind(
  inputType: string | undefined,
  kind: string | undefined,
): PeakLogKind {
  if (inputType === "multi-choice") return "multi-choice";
  if (inputType === "choice") return "choice";
  if (
    inputType &&
    [
      "text",
      "time",
      "blood-pressure",
      "location-rating",
      "context",
      "period-start",
      "cycle-day",
    ].includes(inputType)
  )
    return "text";
  if (kind === "text" || kind === "choice" || kind === "time") return "text";
  return "number";
}

function columnLogTarget(
  block: PeakBlock,
  column: PeakColumn,
  state: CoachState | undefined,
): LogTarget | undefined {
  const source = column.source;
  if ("prescriptionColumnId" in source) return undefined;
  if ("builtIn" in source) {
    const builtIn = source.builtIn;
    if (
      builtIn === "session" ||
      builtIn === "intensity" ||
      builtIn === "travel" ||
      builtIn === "check-in"
    )
      return undefined;
    if (builtIn === "peel")
      return { id: "peelDone", label: "Peel", kind: "tick" };
    if (builtIn === "shave")
      return { id: "shaveDone", label: "Shave", kind: "tick" };
    if (builtIn === "photos")
      return { id: "photos", label: "Photos", kind: "photos" };
    const fieldId =
      builtIn === "salt"
        ? block.saltUnit === "mg-sodium"
          ? "sodium-intake"
          : "salt-intake"
        : builtIn === "cardio"
          ? "cardio-duration"
          : builtIn === "posing"
            ? "posing-minutes"
            : builtIn === "nutrition"
              ? "calories"
              : builtIn;
    return {
      id: fieldId,
      label: BUILT_IN_LOG_LABELS[builtIn] ?? builtIn,
      kind: "number",
      ...(column.unit ? { unit: column.unit } : {}),
      ...(column.decimals === undefined ? {} : { decimals: column.decimals }),
    };
  }
  const parameter =
    state?.customParameters?.find((item) => item.id === source.parameterId) ??
    getParameter(source.parameterId);
  const kind = parameterKind(parameter?.inputType, parameter?.kind);
  return {
    id: parameter?.id ?? source.parameterId,
    label: parameter?.name ?? source.parameterId,
    kind,
    ...((column.unit ?? parameter?.units[0])
      ? { unit: column.unit ?? parameter?.units[0] }
      : {}),
    ...(column.decimals === undefined
      ? parameter?.decimals === undefined
        ? {}
        : { decimals: parameter.decimals }
      : { decimals: column.decimals }),
    ...(parameter?.options?.length ? { options: parameter.options } : {}),
  };
}

function eveningFieldId(
  target: LogTarget,
  log: "morning" | "evening" | "both",
) {
  if (target.kind === "tick" || target.kind === "photos") return target.id;
  if (target.id === "weight") return "weight-pm";
  return log === "both" ? `${target.id}-pm` : target.id;
}

/**
 * Fields asked in the athlete's Morning and Evening logs, from the block's
 * columns and each column's `log` setting. "Both" readings use the paired
 * evening key; Symptoms are always in the evening whatever the layout says.
 */
export function logSlotsFor(
  block: PeakBlock,
  state?: CoachState,
): PeakLogSlots {
  const morning: PeakLogField[] = [];
  const evening: PeakLogField[] = [];
  for (const columnId of layoutColumnIds(block)) {
    const column = block.columns[columnId];
    if (!column || column.side === "prescribed") continue;
    const target = columnLogTarget(block, column, state);
    if (!target) continue;
    const symptom = target.id === "peak-symptoms";
    const log = symptom ? "evening" : column.log;
    if (!log || log === "not-asked") continue;
    const base = { ...target, columnId };
    if (symptom) {
      evening.push(base);
      continue;
    }
    if (log === "morning" || log === "both") morning.push({ ...base });
    if (log === "evening" || log === "both")
      evening.push({ ...base, id: eveningFieldId(target, log) });
  }
  // Symptoms drive the safety alert, so the evening log always asks, even if
  // the coach removed the column from the layout.
  if (!evening.some((field) => field.id === "peak-symptoms")) {
    const parameter = getParameter("peak-symptoms");
    evening.push({
      id: "peak-symptoms",
      columnId: "symptoms",
      label: parameter?.name ?? "Peak symptoms",
      kind: "multi-choice",
      ...(parameter?.options?.length ? { options: parameter.options } : {}),
    });
  }
  return { morning, evening };
}

export type PeakLogValue =
  | number
  | string
  | boolean
  | string[]
  | null
  | undefined;

function writeMultiChoice(
  client: CoachClient,
  date: string,
  fieldId: string,
  raw: string | string[] | null | undefined,
): CoachClient {
  if (raw === null || raw === undefined) {
    return withTrackingText(client, date, fieldId, "");
  }
  if (Array.isArray(raw)) {
    const choices = raw.map((value) => value.trim()).filter(Boolean);
    return withTrackingText(
      client,
      date,
      fieldId,
      choices.length ? JSON.stringify({ choices, note: "" }) : "",
    );
  }
  const text = raw.trim();
  if (!text) return withTrackingText(client, date, fieldId, "");
  if (
    text.startsWith("{") &&
    (() => {
      try {
        const parsed: unknown = JSON.parse(text);
        return !!parsed && typeof parsed === "object";
      } catch {
        return false;
      }
    })()
  )
    return withTrackingText(client, date, fieldId, text);
  return withTrackingText(
    client,
    date,
    fieldId,
    JSON.stringify({ choices: [text], note: "" }),
  );
}

function writeLogValue(
  client: CoachClient,
  date: string,
  field: PeakLogField,
  raw: PeakLogValue,
): CoachClient {
  if (raw === undefined) return client;
  if (field.kind === "tick" || field.kind === "photos") return client;
  if (field.kind === "multi-choice")
    return writeMultiChoice(
      client,
      date,
      field.id,
      raw as string | string[] | null,
    );
  if (field.kind === "text" || field.kind === "choice")
    return withTrackingText(
      client,
      date,
      field.id,
      raw === null ? "" : String(raw).trim(),
    );
  if (raw === null || raw === "")
    return withTrackingValue(client, date, field.id, null);
  const number = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(number)) return client;
  return withTrackingValue(client, date, field.id, number);
}

/**
 * Write a Morning or Evening log into the athlete's normal tracker. Numbers go
 * to `client.tracking.entries` under the slot's key; text and multi-choice go
 * to `client.tracking.text`; peel/shave ticks write `PeakDay.peelDone/shaveDone`.
 * Tracked values never touch the block's prescription fields.
 */
export function applyPeakLog(
  state: CoachState,
  clientId: string,
  date: string,
  slot: "morning" | "evening",
  values: Record<string, PeakLogValue>,
): CoachState {
  const block = blockFor(state, clientId, date);
  const current = state.clients.find((client) => client.id === clientId);
  if (!block || !current || !isLocalCalendarDate(date)) return state;
  const slots = logSlotsFor(block, state);
  const fields = slots[slot];
  const byId = new Map(fields.map((field) => [field.id, field]));
  const byColumn = new Map(fields.map((field) => [field.columnId, field]));
  const fallback = new Map<string, PeakLogField>();
  for (const columnId of layoutColumnIds(block)) {
    const column = block.columns[columnId];
    if (!column || column.side === "prescribed") continue;
    const target = columnLogTarget(block, column, state);
    if (!target) continue;
    fallback.set(columnId, {
      ...target,
      columnId,
      id:
        slot === "evening" && column.log === "both"
          ? eveningFieldId(target, "both")
          : target.id,
    });
  }

  let client = current;
  const ticks: Partial<Pick<PeakDay, "peelDone" | "shaveDone">> = {};
  for (const [key, raw] of Object.entries(values)) {
    if (raw === undefined) continue;
    const field = byId.get(key) ?? byColumn.get(key) ?? fallback.get(key);
    if (!field) continue;
    if (field.id === "peak-symptoms" && slot === "morning") continue;
    if (field.kind === "tick") {
      const on = raw === true || raw === "true" || raw === 1;
      if (field.id === "peelDone") ticks.peelDone = on;
      if (field.id === "shaveDone") ticks.shaveDone = on;
      continue;
    }
    client = writeLogValue(client, date, field, raw);
  }

  const days = { ...block.days };
  if (ticks.peelDone !== undefined || ticks.shaveDone !== undefined) {
    const day: PeakDay = { ...(days[date] ?? {}) };
    if (ticks.peelDone) day.peelDone = true;
    else if (ticks.peelDone === false) delete day.peelDone;
    if (ticks.shaveDone) day.shaveDone = true;
    else if (ticks.shaveDone === false) delete day.shaveDone;
    if (dayHasContent(day)) days[date] = day;
    else delete days[date];
  }

  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId ? client : candidate,
    ),
    peakBlocks: (state.peakBlocks ?? []).map((candidate) =>
      candidate.id === block.id ? { ...candidate, days } : candidate,
    ),
  };
}

// ─── Derived coach alerts ───────────────────────────────────────────

export type PeakSymptomAlert = {
  kind: "peak-symptom";
  urgent: true;
  title: string;
  detail: string;
  clientId: string;
  blockId: string;
  date: string;
  symptoms: string[];
};

function symptomValues(
  client: CoachClient,
  date: string,
): string[] | undefined {
  const raw = client.tracking?.text?.[`${date}:peak-symptoms`];
  if (raw?.trim()) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed))
        return parsed.filter((value): value is string => !!value);
      if (
        parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { choices?: unknown }).choices)
      )
        return (parsed as { choices: unknown[] }).choices.filter(
          (value): value is string => typeof value === "string",
        );
      return [raw];
    } catch {
      return [raw];
    }
  }
  const numeric = clientTracking(client).find((entry) => entry.date === date)
    ?.values["peak-symptoms"];
  return typeof numeric === "number" && Number.isFinite(numeric)
    ? [String(numeric)]
    : undefined;
}

/** Any logged symptom on a block day is an urgent coach item. */
export function symptomAlert(state: CoachState): PeakSymptomAlert[] {
  const alerts: PeakSymptomAlert[] = [];
  for (const block of state.peakBlocks ?? []) {
    const client = state.clients.find(
      (candidate) => candidate.id === block.clientId,
    );
    if (!client) continue;
    for (const date of blockDates(block)) {
      const symptoms = symptomValues(client, date);
      if (!symptoms?.length) continue;
      alerts.push({
        kind: "peak-symptom",
        urgent: true,
        title: "Peak symptoms logged",
        detail: symptoms.join(", "),
        clientId: block.clientId,
        blockId: block.id,
        date,
        symptoms,
      });
    }
  }
  return alerts.sort(
    (a, b) =>
      b.date.localeCompare(a.date) || a.clientId.localeCompare(b.clientId),
  );
}

export type PeakMissingLog = {
  kind: "peak-missing-log";
  urgent: false;
  title: string;
  detail: string;
  clientId: string;
  blockId: string;
  date: string;
};

function hasTrackedLog(client: CoachClient, date: string): boolean {
  const entry = clientTracking(client).find(
    (candidate) => candidate.date === date,
  );
  if (
    entry &&
    Object.values(entry.values).some(
      (value) => typeof value === "number" && Number.isFinite(value),
    )
  )
    return true;
  const prefix = `${date}:`;
  return Object.entries(client.tracking?.text ?? {}).some(
    ([key, value]) => key.startsWith(prefix) && value.trim() !== "",
  );
}

/**
 * Past block days with nothing tracked at all. Each becomes the same derived
 * "Log missing" coach item the Peak alerts use.
 */
export function missingPeakLogs(
  state: CoachState,
  clientId: string,
  today: string,
): PeakMissingLog[] {
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!client) return [];
  const items: PeakMissingLog[] = [];
  for (const block of blocksFor(state, clientId)) {
    for (const date of blockDates(block)) {
      if (date >= today) continue;
      if (hasTrackedLog(client, date)) continue;
      items.push({
        kind: "peak-missing-log",
        urgent: false,
        title: "Log missing",
        detail: "No tracked values for this Peak day.",
        clientId,
        blockId: block.id,
        date,
      });
    }
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

// ─── Peak check-in ──────────────────────────────────────────────────

export type PeakCheckIn = {
  mode: "peak";
  poses: string[];
  video: boolean;
  /** True when a kept recurring check-in uses the peak form. */
  recurring: boolean;
  blockId?: string;
  extraId?: string;
};

function peakPoses(block: PeakBlock | undefined): string[] {
  const poses = block?.checkIn?.poses
    ?.map((pose) => pose.trim())
    .filter(Boolean);
  return poses?.length ? [...new Set(poses)] : [...PEAK_DEFAULT_POSES];
}

/**
 * The peak check-in form for a date: an explicit `form: "peak"` extra, or a
 * kept recurring check-in inside a block unless the block turned it off.
 */
export function peakCheckInFor(
  state: CoachState,
  clientId: string,
  date: string,
): PeakCheckIn | undefined {
  if (!isLocalCalendarDate(date)) return undefined;
  const block = blockFor(state, clientId, date);
  const extras = state.extras.filter(
    (extra) => extra.clientId === clientId && extra.date === date,
  );
  const peakExtra = extras.find((extra) => extra.form === "peak");
  if (peakExtra) {
    return {
      mode: "peak",
      poses: peakPoses(block),
      video: block?.checkIn?.video ?? false,
      recurring: false,
      ...(block ? { blockId: block.id } : {}),
      extraId: peakExtra.id,
    };
  }
  if (extras.length) return undefined;
  if (!block) return undefined;
  if (block.checkIn?.recurringUsePeakForm === false) return undefined;
  if (!recurringOn(state, clientId, date)) return undefined;
  if (checkInSkipped(state, clientId, date)) return undefined;
  return {
    mode: "peak",
    poses: peakPoses(block),
    video: block.checkIn?.video ?? false,
    recurring: true,
    blockId: block.id,
  };
}

function normalizePoses(poses: string[]): string[] {
  return [...new Set(poses.map((pose) => pose.trim()).filter(Boolean))];
}

/** Block settings for the peak check-in: poses, video, recurring form switch. */
export function setPeakCheckIn(
  state: CoachState,
  blockId: string,
  input: {
    poses?: string[];
    video?: boolean;
    recurringUsePeakForm?: boolean;
  },
): CoachState {
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const poses =
    input.poses === undefined
      ? (block.checkIn?.poses ?? [...PEAK_DEFAULT_POSES])
      : normalizePoses(input.poses);
  const video = input.video ?? block.checkIn?.video ?? false;
  const recurring =
    input.recurringUsePeakForm ?? block.checkIn?.recurringUsePeakForm;
  return updateBlock(state, blockId, (candidate) => ({
    ...candidate,
    checkIn: {
      poses,
      video,
      ...(recurring === undefined ? {} : { recurringUsePeakForm: recurring }),
    },
  }));
}

/** "Save as my default": poses and video applied to the next new block. */
export function setPeakCheckInDefaults(
  state: CoachState,
  input: { poses: string[]; video: boolean },
): CoachState {
  return {
    ...state,
    preferences: {
      ...state.preferences,
      peakCheckInDefaults: {
        poses: normalizePoses(input.poses),
        video: input.video,
      },
    },
  };
}

// ─── Debrief ────────────────────────────────────────────────────────

export type PeakDebriefInput = {
  worked?: string;
  change?: string;
  stageLook?: string;
};

/** Save the post-show debrief; `writtenAt` is the moment the coach saved it. */
export function saveDebrief(
  state: CoachState,
  blockId: string,
  input: PeakDebriefInput,
  now: string = new Date().toISOString(),
): CoachState {
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const worked = input.worked?.trim();
  const change = input.change?.trim();
  const stageLook = input.stageLook?.trim();
  return updateBlock(state, blockId, (candidate) => ({
    ...candidate,
    debrief: {
      ...(worked ? { worked } : {}),
      ...(change ? { change } : {}),
      ...(stageLook ? { stageLook } : {}),
      writtenAt: now,
    },
  }));
}

/** After the last show day passes, a block without a debrief asks for one. */
export function debriefDue(
  state: CoachState,
  block: PeakBlock,
  today: string = localToday(),
): boolean {
  if (block.debrief) return false;
  const lastShow = [...showDatesFor(state, block)].sort().at(-1);
  return !!lastShow && lastShow < today;
}

/** The athlete's most recent debriefed block, for the next block's dialog. */
export function lastBlockWithDebrief(
  state: CoachState,
  clientId: string,
): PeakBlock | undefined {
  return blocksFor(state, clientId)
    .filter((block) => !!block.debrief)
    .sort(
      (a, b) =>
        b.endDate.localeCompare(a.endDate) ||
        b.startDate.localeCompare(a.startDate),
    )
    .at(0);
}

export type PeakPlacing = {
  entryId: string;
  competitionId: string;
  competitionName: string;
  placing: string;
  note?: string;
};

/** Placings shown beside the debrief, from the block's entries. */
export function debriefPlacings(
  state: CoachState,
  block: PeakBlock,
): PeakPlacing[] {
  const ids = new Set(block.entryIds);
  return (state.competitionEntries ?? []).flatMap((entry) => {
    if (!ids.has(entry.id) || entry.clientId !== block.clientId) return [];
    const placing = entry.result?.placing?.trim();
    if (!placing) return [];
    const competition = (state.competitions ?? []).find(
      (candidate) => candidate.id === entry.competitionId,
    );
    return [
      {
        entryId: entry.id,
        competitionId: entry.competitionId,
        competitionName: competition?.name ?? "Show",
        placing,
        ...(entry.result?.note ? { note: entry.result.note } : {}),
      },
    ];
  });
}

// ─── Athlete "seen" tracking ───────────────────────────────────────

/** Whether the coach changed a day after the athlete last saw that date. */
export function updatedByCoach(
  day: PeakDay | undefined,
  seen: string | undefined,
): boolean {
  if (!day?.updatedAt) return false;
  const updated = Date.parse(day.updatedAt);
  if (!Number.isFinite(updated)) return false;
  if (!seen) return true;
  const seenAt = Date.parse(seen);
  return !Number.isFinite(seenAt) || updated > seenAt;
}

/**
 * Record that the athlete has seen block days through `upToDate`. Each date
 * keeps the moment it was last seen, so a later coach edit shows as updated.
 */
export function markPeakSeen(
  state: CoachState,
  clientId: string,
  upToDate: string,
  now: string = new Date().toISOString(),
): CoachState {
  if (!isLocalCalendarDate(upToDate)) return state;
  const client = state.clients.find((candidate) => candidate.id === clientId);
  if (!client) return state;
  const peakSeen = { ...(client.peakSeen ?? {}) };
  let changed = false;
  for (const block of blocksFor(state, clientId)) {
    for (const date of blockDates(block)) {
      if (date > upToDate) continue;
      const previous = peakSeen[date];
      if (previous && Date.parse(previous) >= Date.parse(now)) continue;
      peakSeen[date] = now;
      changed = true;
    }
  }
  if (!changed) return state;
  return {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === clientId ? { ...candidate, peakSeen } : candidate,
    ),
  };
}

// ─── Block templates ────────────────────────────────────────────────

/** Column settings only: never a value, a tick or a temporary plan id. */
function templateColumn(column: PeakColumn): PeakColumn {
  const copy: PeakColumn = {
    source: structuredClone(column.source),
    side: column.side,
  };
  if (column.log) copy.log = column.log;
  if (column.unit) copy.unit = column.unit;
  if (column.decimals !== undefined) copy.decimals = column.decimals;
  if (column.summary) copy.summary = column.summary;
  if (column.tolerancePercent !== undefined)
    copy.tolerancePercent = column.tolerancePercent;
  return copy;
}

/**
 * Save a block's structure: layout, column settings and day types relative to
 * the last show day. Prescription values, notes and check-in settings are not
 * copied, so a template can never carry numbers.
 */
export function saveBlockTemplate(
  state: CoachState,
  block: PeakBlock,
  name: string,
  options: { id?: string; now?: string } = {},
): PeakBlockTemplate {
  const anchor = [...showDatesFor(state, block)].sort().at(-1) ?? block.endDate;
  const dayTypes = blockDates(block).flatMap((date) => {
    const dayTypeId = block.days[date]?.dayTypeId;
    return dayTypeId ? [{ offset: daysBetween(anchor, date), dayTypeId }] : [];
  });
  const columns: Record<string, PeakColumn> = {};
  for (const [id, column] of Object.entries(block.columns))
    columns[id] = templateColumn(column);
  return {
    id: options.id ?? `peak-block-template-${block.id}`,
    name: name.trim() || "Peak block",
    layout: normalizePeakLayout(block.layout) ?? defaultLayout(),
    columns,
    dayTypes: dayTypes.sort((a, b) => a.offset - b.offset),
    ...(block.saltUnit ? { saltUnit: block.saltUnit } : {}),
    updatedAt: options.now ?? new Date().toISOString(),
  };
}

/** Add or replace a saved block template in the workspace library. */
export function saveBlockTemplateToLibrary(
  state: CoachState,
  blockId: string,
  name: string,
  now: string = new Date().toISOString(),
): CoachState {
  const block = (state.peakBlocks ?? []).find(
    (candidate) => candidate.id === blockId,
  );
  if (!block) return state;
  const template = saveBlockTemplate(state, block, name, {
    id: `peak-block-template-${block.id}`,
    now,
  });
  const library = state.library ?? {
    training: [],
    nutrition: [],
    supplements: [],
  };
  const existing = library.peakBlockTemplates ?? [];
  const peakBlockTemplates = existing.some(
    (candidate) => candidate.id === template.id,
  )
    ? existing.map((candidate) =>
        candidate.id === template.id ? template : candidate,
      )
    : [...existing, template];
  return {
    ...state,
    library: { ...library, peakBlockTemplates },
  };
}

export type PeakBlockTemplateApplyOptions = {
  id?: string;
  clientId?: string;
  seasonId?: string;
  /** The new block's show day; offsets are anchored to it. */
  anchorDate?: string;
  saltUnit?: "g-salt" | "mg-sodium";
};

/** Build a block shell from a saved template. It carries no values. */
export function applyBlockTemplate(
  template: PeakBlockTemplate,
  startDate: string,
  endDate: string,
  entryIds: string[],
  options: PeakBlockTemplateApplyOptions = {},
): PeakBlock | undefined {
  if (
    !isLocalCalendarDate(startDate) ||
    !isLocalCalendarDate(endDate) ||
    endDate < startDate
  )
    return undefined;
  const layout = normalizePeakLayout(template.layout) ?? defaultLayout();
  const columns: Record<string, PeakColumn> = {};
  for (const [id, column] of Object.entries(template.columns))
    columns[id] = templateColumn(column);
  const anchor =
    options.anchorDate && isLocalCalendarDate(options.anchorDate)
      ? options.anchorDate
      : endDate;
  const days: Record<string, PeakDay> = {};
  for (const entry of template.dayTypes) {
    if (!entry.dayTypeId || !Number.isFinite(entry.offset)) continue;
    const date = addLocalDays(anchor, entry.offset);
    if (date < startDate || date > endDate) continue;
    days[date] = { dayTypeId: entry.dayTypeId };
  }
  return {
    id: options.id ?? `peak-block-template-${template.id}-${startDate}`,
    clientId: options.clientId ?? "",
    ...(options.seasonId ? { seasonId: options.seasonId } : {}),
    startDate,
    endDate,
    entryIds: [...new Set(entryIds)],
    layout,
    columns,
    ...((options.saltUnit ?? template.saltUnit)
      ? { saltUnit: options.saltUnit ?? template.saltUnit }
      : {}),
    days,
  };
}

/** Human labels for the built-in Peak columns (athlete app, review, setup). */
export const PEAK_BUILT_IN_LABELS: Record<string, string> = {
  nutrition: "Nutrition",
  carbs: "Carbs",
  protein: "Protein",
  fat: "Fat",
  calories: "Energy",
  salt: "Salt",
  water: "Water",
  session: "Session",
  intensity: "Intensity",
  cardio: "Cardio",
  steps: "Steps",
  posing: "Posing",
  peel: "Peel",
  shave: "Shave",
  travel: "Travel",
  "check-in": "Check-in",
  photos: "Photos",
};

/**
 * The athlete-facing label for one Peak column. Coach-defined prescription
 * columns keep their coach label; parameters use their catalog name. Only the
 * coach's Peak view and that athlete's own app consume this.
 */
export function peakColumnLabel(
  state: CoachState,
  columnId: string,
  column?: PeakColumn,
): string {
  const resolved =
    column ??
    blockColumn(state, columnId) ??
    peakColumnsCatalog(state)[columnId];
  if (!resolved) return columnId;
  const source = resolved.source;
  if ("prescriptionColumnId" in source)
    return (
      (state.prescriptionColumns ?? []).find(
        (item) => item.id === source.prescriptionColumnId,
      )?.label ?? source.prescriptionColumnId
    );
  if ("builtIn" in source)
    return PEAK_BUILT_IN_LABELS[source.builtIn] ?? source.builtIn;
  const parameter =
    state.customParameters?.find((item) => item.id === source.parameterId) ??
    getParameter(source.parameterId);
  return parameter?.name ?? source.parameterId;
}

function blockColumn(
  state: CoachState,
  columnId: string,
): PeakColumn | undefined {
  for (const block of state.peakBlocks ?? []) {
    const column = block.columns[columnId];
    if (column) return column;
  }
  return defaultPeakColumns()[columnId];
}

/**
 * Every column the Peak setup can offer: the built-in sheet columns, the
 * workspace's custom parameters and coach-defined prescription columns. Used
 * by the template "Peak view" part; the layout stores ids only.
 */
export function peakColumnsCatalog(
  state: CoachState,
): Record<string, PeakColumn> {
  const columns: Record<string, PeakColumn> = { ...defaultPeakColumns() };
  const parameters = [...allParameters(), ...(state.customParameters ?? [])];
  for (const parameter of parameters) {
    if (columns[parameter.id]) continue;
    if (parameter.group === "Cycle tracking" || parameter.group === "Training")
      continue;
    columns[parameter.id] = {
      source: { parameterId: parameter.id },
      side: "tracked",
      log: parameter.id === "weight" ? "morning" : "evening",
      ...(parameter.units[0] ? { unit: parameter.units[0] } : {}),
      ...(parameter.decimals === undefined
        ? {}
        : { decimals: parameter.decimals as 0 | 1 | 2 }),
      ...(parameter.summary ? { summary: parameter.summary } : {}),
    };
  }
  for (const definition of state.prescriptionColumns ?? []) {
    if (columns[definition.id]) continue;
    columns[definition.id] = {
      source: { prescriptionColumnId: definition.id },
      side: "prescribed",
      ...(definition.unit ? { unit: definition.unit } : {}),
    };
  }
  return columns;
}

/** Symptoms logged by the athlete for one date (already parsed choices). */
export function loggedSymptoms(
  client: CoachClient | undefined,
  date: string,
): string[] {
  return client ? (symptomValues(client, date) ?? []) : [];
}

/**
 * Merge missing columns for a layout from the parameter catalog and the
 * workspace's prescription columns. Used when a saved layout references a
 * column the base block doesn't have.
 */
export function layoutColumns(
  state: CoachState,
  layout: PeakLayout,
  base: Record<string, PeakColumn> = {},
): Record<string, PeakColumn> {
  const columns: Record<string, PeakColumn> = { ...base };
  for (const group of layout.groups) {
    for (const id of group.columnIds) {
      if (columns[id]) continue;
      const parameter =
        state.customParameters?.find((item) => item.id === id) ??
        getParameter(id);
      if (parameter) {
        columns[id] = {
          source: { parameterId: id },
          side: "tracked",
          log: id === "weight" ? "morning" : "evening",
          ...(parameter.units[0] ? { unit: parameter.units[0] } : {}),
          decimals: parameter.decimals ?? 1,
          summary: parameter.summary ?? "avg",
        };
        continue;
      }
      const prescription = (state.prescriptionColumns ?? []).find(
        (item) => item.id === id,
      );
      if (prescription)
        columns[id] = {
          source: { prescriptionColumnId: prescription.id },
          side: "prescribed",
          ...(prescription.unit ? { unit: prescription.unit } : {}),
        };
    }
  }
  return columns;
}
