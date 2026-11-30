import type { TrackerEntry } from "../ethereal/client-tracker/model";
import {
  createInitialClients,
  type WorkspaceClient,
} from "../ethereal/clients/model";
import type { MealPlan } from "../ethereal/mealplan/model";
import {
  type AthleteOverviewSetting,
  isAthleteOverviewSetting,
} from "./athlete/overview-widgets";
import { adoptPeakDemo } from "./athlete/peak-view/demo";
import { isTimelineEvent, type TimelineEvent } from "./athlete/timeline";
import { adoptAthleteDataDemo } from "./athlete-data-demo";
import { adoptAthleteProfileDemo } from "./athlete-profile-demo";
import {
  createDashboardDraft,
  type DashboardDraft,
  isValidDashboardDraft,
} from "./builder/schema";
import { adoptClientAppDemo } from "./client-app-demo";
import { adoptCompetitionDemo } from "./competitions/demo";
import { migrateContestDates } from "./competitions/model";
import { isPlanLibraryValue } from "./library";
import { adoptLibraryDemo } from "./library-demo";
import { isClientPlans, plansOwnedBy, planTargets } from "./plans/domain";
import { type ClientPhase, isClientPhase } from "./plans/phase-planning";
import { adoptAmaraTrainingExample } from "./plans/training/amara-example";
import type {
  TrainingOptionKey,
  TrainingOptions,
} from "./plans/training-options";
import type {
  ClientPlans,
  ExerciseDefinition,
  ExerciseInfoField,
  LogField,
  TrainingCoachNote,
  TrainingPlan,
  TrainingSessionLog,
} from "./plans/types";
import { adoptShowDayDemo } from "./show-day/demo";
import type { SupplementPlan } from "./supplements/model";
import {
  type ActivityMetric,
  formatActivityTarget,
  localToday,
  resolveActivityTarget,
} from "./targets/model";
import { adoptTrainingLogDemo } from "./training-log-demo";

export const STORAGE_KEY = "coach-desktop-mockup-v1";
export const TODAY = "2026-10-13";
export const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const CORE_VIEWS = [
  "Dashboard",
  "Tracker",
  "Timeline / Roadmap",
  "Nutrition",
  "Training Program",
  "Check-In",
];
export type Section =
  | "clients"
  | "templates"
  | "check-ins"
  | "competitions"
  | "messages"
  | "notes";
export type Route = {
  section: Section;
  client?: string;
  editor?: string;
  review?: string;
  plan?: string;
  module?: string;
  tab?: string;
  /** Open competition panel on the Competitions page. */
  competition?: string;
  /** Training editor week to open (plan week number). */
  week?: string;
  /** Peak block to open in the athlete's Tracker tab. */
  peak?: string;
  /** Competition entry whose show-day schedule is open. */
  entry?: string;
};

/** Optional named date range on the Competitions page. */
export type Season = {
  id: string;
  name: string;
  /** ISO date */
  startDate: string;
  /** ISO date */
  endDate: string;
};

export type Division =
  | "fit-model"
  | "bikini"
  | "wellness"
  | "figure"
  | "womens-physique"
  | "womens-bodybuilding"
  | "mens-physique"
  | "classic-physique"
  | "mens-bodybuilding";

/** One show the coach plans around; shared by every athlete entered. */
export type Competition = {
  id: string;
  name: string;
  federation?: string;
  drugTested?: boolean;
  /** Show day, YYYY-MM-DD */
  date: string;
  endDate?: string;
  venue?: string;
  city?: string;
  website?: string;
  registrationDeadline?: string;
  /** "Posing music" and other dated items. */
  deadlines?: { id: string; label: string; date: string }[];
  /** Local date-time strings on the show date, e.g. "2026-10-03T10:30". */
  times?: {
    registration?: string;
    weighIn?: string;
    athleteMeeting?: string;
    prejudging?: string;
    finals?: string;
  };
  notes?: string;
  /** Visible to athletes. */
  attendance?: "going" | "maybe" | "not-going" | "remote";
  /** Private to the coach. */
  travel?: { arrive?: string; leave?: string; hotel?: string; notes?: string };
};

/** One athlete in one competition. */
export type CompetitionEntry = {
  id: string;
  competitionId: string;
  clientId: string;
  divisions: Division[];
  /** "Open 163 cm", "Masters 40+" */
  classLabel?: string;
  status: "considering" | "planned" | "registered" | "competed" | "withdrawn";
  result?: { placing?: string; note?: string };
};
/** Workspace day-type label for peak blocks. Standard chip style, no colours. */
export type DayType = { id: string; label: string };

/**
 * Workspace list of coach-defined prescription columns. Visible only in the
 * coach's Peak view and the athlete's own app; never in shared views.
 */
export type PrescriptionColumn = {
  id: string;
  label: string;
  unit?: string;
  kind: "number" | "text" | "tick";
  group: "nutrition" | "electrolytes" | "training" | "expenditure" | "more";
};

/**
 * One Peak-view column setting. `source` decides where the value comes from;
 * built-in nutrition sources are split per macro so the grid can show C, P and
 * F as separate columns (the handoff's single "nutrition" entry).
 */
export type PeakColumnSource =
  | { parameterId: string }
  | { prescriptionColumnId: string }
  | {
      builtIn:
        | "nutrition"
        | "carbs"
        | "protein"
        | "fat"
        | "calories"
        | "salt"
        | "water"
        | "session"
        | "intensity"
        | "cardio"
        | "steps"
        | "posing"
        | "peel"
        | "shave"
        | "travel"
        | "check-in"
        | "photos";
    };

export type PeakColumn = {
  source: PeakColumnSource;
  side: "prescribed" | "tracked" | "both";
  /** Tracked columns only; which athlete log the field appears in. */
  log?: "morning" | "evening" | "both" | "not-asked";
  unit?: string;
  decimals?: 0 | 1 | 2;
  summary?: "avg" | "sum" | "count" | "none";
  tolerancePercent?: number;
};

/** Prescription + athlete notes for one day. Tracked values never live here. */
export type PeakDay = {
  dayTypeId?: string;
  temporaryNutritionId?: string;
  salt?: number;
  water?: { liters?: number; toThirst?: boolean };
  training?: {
    sessionId?: string;
    rest?: boolean;
    label?: string;
    intensity?: string;
  };
  custom?: Record<string, number | string | boolean>;
  cardioMinutes?: number;
  steps?: number;
  posingMinutes?: number;
  peel?: boolean;
  shave?: boolean;
  travel?: string;
  athleteNote?: string;
  coachNote?: string;
  /** Ticked by the athlete; mirrors the normal tracker. */
  peelDone?: boolean;
  shaveDone?: boolean;
  /** Drives "Updated by your coach" in the athlete app. */
  updatedAt?: string;
};

export type PeakLayout = {
  groups: {
    id: string;
    label: string;
    columnIds: string[];
    collapsed?: boolean;
  }[];
};

/** A custom date range that holds the day-by-day peak prescription. */
export type PeakBlock = {
  id: string;
  clientId: string;
  seasonId?: string;
  startDate: string;
  endDate: string;
  /** Shows inside the range; their dates derive "Show day". */
  entryIds: string[];
  layout: PeakLayout;
  columns: Record<string, PeakColumn>;
  saltUnit?: "g-salt" | "mg-sodium";
  days: Record<string, PeakDay>;
  checkIn?: { poses: string[]; video: boolean; recurringUsePeakForm?: boolean };
  debrief?: {
    worked?: string;
    change?: string;
    stageLook?: string;
    writtenAt: string;
  };
};

/**
 * Saved Peak block structure: layout, column settings and a day-type sequence
 * relative to the block's last show day. It never carries prescription values,
 * tracked values, temporary nutrition ids or check-in settings.
 */
export type PeakBlockTemplate = {
  id: string;
  name: string;
  layout: PeakLayout;
  columns: Record<string, PeakColumn>;
  /** Offset 0 is the last show day; negative is before it. */
  dayTypes: { offset: number; dayTypeId?: string }[];
  saltUnit?: "g-salt" | "mg-sodium";
  updatedAt: string;
};

/** Competition event times a show-day item can stay linked to. */
export type ShowDayEventTime = keyof NonNullable<Competition["times"]>;

/** One row of a show-day schedule. Times are venue wall-clock ("HH:mm"). */
export type ShowDayItem = {
  id: string;
  dayId: string;
  /** Fixed clock time. */
  time?: string;
  /** Relative to the stage time; negative = before. */
  offsetMinutes?: number;
  /** Follows the competition's own event time instead of a stored copy. */
  linkedEventTime?: ShowDayEventTime;
  category: string;
  title: string;
  body?: string;
  highlight?: boolean;
  formCheck?: boolean;
  /** Nutrition option on the block's show day. */
  mealOptionId?: string;
  /** Ticked by the athlete; the coach only reads it. */
  done?: boolean;
};

/**
 * Show-day schedule for one competition entry, per handoff section 10. The
 * stage time is coach-only; relative items move by computation, so changing it
 * rewrites nothing except `stageTime` and `stageTimeUpdatedAt`.
 */
export type ShowDayPlan = {
  id: string;
  entryId: string;
  /** "HH:mm" */
  stageTime?: string;
  stageTimeUpdatedAt?: string;
  tanning?: { company?: string; time?: string };
  fluidGuidance?: string;
  days: { id: string; label: string; date: string }[];
  items: ShowDayItem[];
  packing: { id: string; text: string; done: boolean }[];
  /** The 30-minute grid option. Off by default in the athlete app. */
  gridEvery30?: boolean;
};

/**
 * Saved show-day structure for the library. Days keep their offset from the
 * show date, never a date; item bodies are dropped unless the coach ticks
 * "Include instructions".
 */
export type ShowDayTemplate = {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  days: { id: string; label: string; offsetDays: number }[];
  items: {
    id: string;
    dayId: string;
    time?: string;
    offsetMinutes?: number;
    linkedEventTime?: ShowDayEventTime;
    category: string;
    title: string;
    body?: string;
    highlight?: boolean;
    formCheck?: boolean;
    mealOptionId?: string;
  }[];
  /** Packing texts only; ticks are per schedule. */
  packing: string[];
  gridEvery30?: boolean;
};

/** Saved skips/replacements for recurring check-ins (settings handoff). */
export type CheckInMove = { clientId: string; from: string; to: string | null };

export type CustomParameterType =
  | "number"
  | "rating"
  | "yes-no"
  | "choice"
  | "text"
  | "time";
export type Parameter = {
  id: string;
  name: string;
  group: string;
  units: string[];
  sample: number | string;
  calculations: string[];
  inputType?:
    | "time"
    | "blood-pressure"
    | "text"
    | "choice"
    | "multi-choice"
    | "location-rating"
    | "context"
    | "period-start"
    | "cycle-day";
  options?: string[];
  /** Present on workspace-defined parameters only. */
  custom?: boolean;
  /** Authoring type; built-ins infer theirs from `inputType` and `units`. */
  kind?: CustomParameterType;
  /** Numeric display precision chosen when the parameter was created. */
  decimals?: 0 | 1 | 2;
  /** Weekly summary default chosen when the parameter was created. */
  summary?: "avg" | "sum" | "none";
  /** Archived definitions stay in saved snapshots but leave the Add search. */
  archived?: boolean;
};
const avgTrend = ["Weekly average", "Trend"];
const ratingUnits = ["1–10", "1–5", "Word labels"];
const parameter = (
  id: string,
  name: string,
  group: string,
  units: string[],
  sample: number | string,
  calculations: string[] = [],
  inputType?: Parameter["inputType"],
  options?: string[],
): Parameter => ({
  id,
  name,
  group,
  units,
  sample,
  calculations,
  inputType,
  options,
});

// This is the coach-facing tracker catalog. Its group order is also the display order.
export const PARAMETERS: Parameter[] = [
  parameter("weight", "Bodyweight", "Weight basics", ["kg", "lb"], 64.2, [
    ...avgTrend,
    "Target vs actual",
  ]),
  parameter(
    "weight-pm",
    "Bodyweight evening",
    "Weight basics",
    ["kg", "lb"],
    64.8,
    [...avgTrend, "Target vs actual"],
  ),
  parameter(
    "time",
    "Weigh-in time",
    "Weight basics",
    ["24-hour", "12-hour"],
    "07:15",
    [],
    "time",
  ),
  parameter(
    "waist",
    "Waist circumference",
    "Weight basics",
    ["cm", "in"],
    71,
    avgTrend,
  ),
  parameter("calories", "Energy intake", "Nutrition", ["kcal", "kJ"], 2180, [
    "Weekly average",
    "Trend",
    "Target vs actual",
    "Adherence",
  ]),
  parameter("protein", "Protein intake", "Nutrition", ["g"], 140, [
    "Weekly average",
    "Target vs actual",
    "Adherence",
  ]),
  parameter("carbs", "Carbohydrate intake", "Nutrition", ["g"], 220, [
    "Weekly average",
    "Target vs actual",
    "Adherence",
  ]),
  parameter("fat", "Fat intake", "Nutrition", ["g"], 60, [
    "Weekly average",
    "Target vs actual",
    "Adherence",
  ]),
  parameter("water", "Water intake", "Fluids", ["L", "fl oz"], 2.2, avgTrend),
  parameter(
    "other-fluid-intake",
    "Other fluid intake",
    "Fluids",
    ["L", "fl oz"],
    0.5,
    avgTrend,
  ),
  parameter(
    "sodium-intake",
    "Sodium intake",
    "Salt & sodium",
    ["mg", "g"],
    2200,
    avgTrend,
  ),
  parameter(
    "salt-intake",
    "Salt intake",
    "Salt & sodium",
    ["g"],
    5.5,
    avgTrend,
  ),
  parameter(
    "caffeine-intake",
    "Caffeine intake",
    "Caffeine & alcohol",
    ["mg"],
    120,
    avgTrend,
  ),
  parameter(
    "alcohol-intake",
    "Alcohol intake",
    "Caffeine & alcohol",
    ["units"],
    0,
    avgTrend,
  ),
  parameter(
    "fruit-servings",
    "Fruit servings",
    "Fruit & vegetables",
    ["servings"],
    2,
    avgTrend,
  ),
  parameter(
    "vegetable-servings",
    "Vegetable servings",
    "Fruit & vegetables",
    ["servings"],
    3,
    avgTrend,
  ),
  parameter("hunger", "Hunger", "Hunger & appetite", ratingUnits, 5, avgTrend),
  parameter(
    "fullness",
    "Fullness",
    "Hunger & appetite",
    ratingUnits,
    6,
    avgTrend,
  ),
  parameter(
    "appetite",
    "Appetite",
    "Hunger & appetite",
    ratingUnits,
    5,
    avgTrend,
  ),
  parameter(
    "cravings",
    "Cravings",
    "Hunger & appetite",
    ratingUnits,
    3,
    avgTrend,
  ),
  parameter("sleep", "Sleep duration", "Sleep", ["hours"], 7.6, [
    ...avgTrend,
    "Target vs actual",
  ]),
  parameter(
    "sleep-quality",
    "Sleep quality",
    "Sleep",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter("bedtime", "Bedtime", "Sleep", ["time"], "22:30", [], "time"),
  parameter("wake-time", "Wake time", "Sleep", ["time"], "06:15", [], "time"),
  parameter(
    "night-awakenings",
    "Night awakenings",
    "Sleep",
    ["count"],
    1,
    avgTrend,
  ),
  parameter("nap-duration", "Nap duration", "Sleep", ["minutes"], 0, avgTrend),
  parameter(
    "energy",
    "Energy outside gym",
    "Energy and readiness",
    ratingUnits,
    8,
    avgTrend,
  ),
  parameter(
    "general-motivation",
    "General motivation",
    "Energy and readiness",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "perceived-readiness",
    "Perceived readiness",
    "Energy and readiness",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "fatigue",
    "Fatigue",
    "Energy and readiness",
    ratingUnits,
    3,
    avgTrend,
  ),
  parameter(
    "feeling-rested",
    "Feeling rested",
    "Energy and readiness",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "stress",
    "Stress",
    "Stress, mood and focus",
    ratingUnits,
    3,
    avgTrend,
  ),
  parameter(
    "mood-outside-training",
    "Mood outside training",
    "Stress, mood and focus",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "focus",
    "Focus",
    "Stress, mood and focus",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "muscle-soreness",
    "Muscle soreness / DOMS",
    "Soreness & discomfort",
    ["rating"],
    3,
    [],
    "location-rating",
  ),
  parameter(
    "pain-discomfort",
    "Pain or discomfort severity",
    "Soreness & discomfort",
    ["rating"],
    0,
    [],
    "location-rating",
  ),
  parameter(
    "recovery-context-note",
    "Recovery context note",
    "Recovery context note",
    [],
    "",
    [],
    "text",
  ),
  parameter("steps", "Step count", "Movement and cardio", ["steps"], 8430, [
    "Weekly average",
    "Trend",
    "Target vs actual",
    "Adherence",
  ]),
  parameter(
    "active-minutes",
    "Active minutes",
    "Movement and cardio",
    ["minutes"],
    46,
    ["Weekly average", "Trend", "Target vs actual", "Adherence"],
  ),
  parameter(
    "cardio-duration",
    "Cardio duration",
    "Movement and cardio",
    ["minutes"],
    30,
    avgTrend,
  ),
  parameter(
    "cardio-type",
    "Cardio type",
    "Movement and cardio",
    ["type"],
    "Walking",
    [],
    "choice",
    ["Walking", "Running", "Cycling", "Swimming", "Other"],
  ),
  parameter(
    "cardio-sessions",
    "Cardio sessions",
    "Movement and cardio",
    ["sessions"],
    1,
    avgTrend,
  ),
  parameter(
    "activity-context-note",
    "Activity context note",
    "Activity context note",
    [],
    "",
    [],
    "text",
  ),
  parameter(
    "desire-to-train",
    "Desire to train",
    "How training feels",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "energy-in-gym",
    "Energy in the gym",
    "How training feels",
    ratingUnits,
    8,
    avgTrend,
  ),
  parameter(
    "mood-in-gym",
    "Mood in the gym",
    "How training feels",
    ratingUnits,
    7,
    avgTrend,
  ),
  parameter(
    "rhr",
    "Resting heart rate",
    "Health readings",
    ["bpm"],
    58,
    avgTrend,
  ),
  parameter(
    "bp",
    "Blood pressure",
    "Health readings",
    ["mmHg"],
    "118 / 76",
    [],
    "blood-pressure",
  ),
  parameter("hrv", "HRV", "Health readings", ["ms"], 54, avgTrend),
  parameter(
    "fbg",
    "Fasted blood glucose",
    "Health readings",
    ["mmol/L", "mg/dL"],
    4.8,
    avgTrend,
  ),
  parameter(
    "respiratory-rate",
    "Respiratory rate",
    "Health readings",
    ["breaths/min"],
    14,
    avgTrend,
  ),
  parameter(
    "oxygen-saturation",
    "Oxygen saturation",
    "Health readings",
    ["%"],
    98,
    avgTrend,
  ),
  parameter(
    "bleeding-level",
    "Bleeding level",
    "Cycle tracking",
    ["level"],
    "None",
    [],
    "choice",
    ["None", "Light", "Medium", "Heavy"],
  ),
  parameter("cramps", "Cramps", "Cycle tracking", ratingUnits, 0, avgTrend),
  parameter(
    "pms-symptoms",
    "PMS symptoms",
    "Cycle tracking",
    ["symptoms"],
    "",
    [],
    "multi-choice",
    [
      "Tender breasts",
      "Headache",
      "Bloating",
      "Acne",
      "Mood changes",
      "Fatigue",
      "Other",
    ],
  ),
  parameter(
    "basal-body-temperature",
    "Basal body temperature",
    "Cycle tracking",
    ["°C", "°F"],
    36.6,
    avgTrend,
  ),
  parameter(
    "period-start",
    "Mark period start",
    "Cycle tracking",
    ["date"],
    "",
    [],
    "period-start",
  ),
  parameter(
    "cycle-day",
    "Cycle day",
    "Cycle tracking",
    ["day"],
    "Calculated automatically",
    [],
    "cycle-day",
  ),
  parameter(
    "bowel-movements",
    "Bowel movements",
    "Digestion",
    ["count"],
    1,
    avgTrend,
  ),
  parameter("bloating", "Bloating", "Digestion", ratingUnits, 1, avgTrend),
  parameter("nausea", "Nausea", "Digestion", ratingUnits, 0, avgTrend),
  parameter(
    "abdominal-discomfort",
    "Abdominal discomfort",
    "Digestion",
    ratingUnits,
    0,
    avgTrend,
  ),
  parameter(
    "work-duration",
    "Work duration",
    "Day context",
    ["hours"],
    8,
    avgTrend,
  ),
  parameter(
    "work-shift-type",
    "Work shift type",
    "Day context",
    ["shift"],
    "Day",
    [],
    "choice",
    ["Day", "Night", "Other"],
  ),
  parameter(
    "travel-day",
    "Travel day",
    "Day context",
    ["yes/no"],
    "No",
    [],
    "context",
    ["No", "Yes"],
  ),
  parameter(
    "illness",
    "Illness",
    "Day context",
    ["yes/no"],
    "No",
    [],
    "context",
    ["No", "Yes"],
  ),
  parameter("daily-note", "Client daily note", "Notes", [], "", [], "text"),
  // Peak-view parameters. They join the normal catalog so coaches can use them
  // outside a block too.
  parameter("look", "Look", "Peak", ["choice"], "Full", [], "choice", [
    "Flat",
    "Full",
    "Spilled",
  ]),
  parameter("look-score", "Look score", "Peak", ratingUnits, 7, avgTrend),
  parameter("posing-minutes", "Posing", "Peak", ["min"], 20, avgTrend),
  parameter(
    "peak-symptoms",
    "Peak symptoms",
    "Peak",
    ["symptoms"],
    "",
    [],
    "multi-choice",
    ["Dizziness", "Cramps", "Headache", "Nausea", "Confusion", "Other"],
  ),
];

// Keep the legacy extension point for saved templates; nutrition fields are now selectable.
export const LEGACY_PARAMETERS: Parameter[] = [];

let customParameterRegistry: Parameter[] = [];

/**
 * Workspace-defined parameters live in saved state. Consumers read through
 * `allParameters()` / `getParameter()` so a registry refresh reaches every
 * lookup without rebuilding static catalogs.
 */
export function registerCustomParameters(
  list: readonly Parameter[] | undefined,
) {
  customParameterRegistry = Array.isArray(list)
    ? list.filter((item) => !!item?.custom && item.id.startsWith("custom-"))
    : [];
  return customParameterRegistry;
}

export function allParameters(): Parameter[] {
  return [...PARAMETERS, ...LEGACY_PARAMETERS, ...customParameterRegistry];
}

export function getParameter(id: string) {
  return allParameters().find((item) => item.id === id);
}

/** Static built-in catalog alias retained for checks; prefer `allParameters()`. */
export const ALL_PARAMETERS = [...PARAMETERS, ...LEGACY_PARAMETERS];
export const TRAINING_FIELDS = [
  "Sets",
  "Fixed reps",
  "Rep ranges",
  "Tempo",
  "Set type",
  "Rest / pause",
  "Detailed instructions",
  "Progression notes",
];
export type FieldConfig = {
  id: string;
  unit: string;
  options?: string[];
  decimals?: 0 | 1 | 2;
  summary?: "avg" | "sum" | "count" | "none";
};
/** Per-column timeline overrides; a plain string id remains valid. */
export type TimelineColumnSetting = {
  id: string;
  label?: string;
  agg?: "avg" | "sum" | "min" | "max" | "last" | "count";
  decimals?: 0 | 1 | 2;
};
/** One configured timeline column group. `columns` are registry or `param:` ids. */
export type TimelineGroupSetting = {
  id: string;
  label: string;
  columns: (string | TimelineColumnSetting)[];
  collapsed?: boolean;
  pinned?: boolean;
};
/** Per-variant timeline presentation. Absent fields fall back to defaults. */
export type TimelineSetup = {
  groups: TimelineGroupSetting[];
  showPhases?: boolean;
  compare?: boolean;
  order?: "oldest" | "newest";
};
/** One configured tracker group. `fieldIds` are variant field ids. */
export type TrackerLayoutGroup = {
  id: string;
  label: string;
  fieldIds: string[];
  collapsed?: boolean;
  pinned?: boolean;
};
/** Per-variant tracker presentation. Absent means automatic grouping. */
export type TrackerLayout = {
  groups: TrackerLayoutGroup[];
};

export type Widget = {
  id: string;
  name: string;
  category: string;
  source: string;
  summary: string;
  size: "small" | "wide" | "large";
};
export type Question = {
  id: string;
  label: string;
  type:
    | "Short text"
    | "Long text"
    | "Numeric"
    | "Rating"
    | "Choice"
    | "Visual upload";
  required: boolean;
  options: string;
};
export type Variant = {
  id: string;
  name: string;
  nutrition: "Meal plan" | "IIFYM";
  cycleTrackingEnabled?: boolean;
  /** Ordered daily overview metrics; undefined retains existing summary defaults. */
  trackerHighlights?: string[];
  views: string[];
  habits: boolean;
  widgets: Widget[];
  dashboard?: DashboardDraft;
  /** Athlete profile overview layout (widget order + visibility). */
  athleteOverview?: AthleteOverviewSetting;
  fields: FieldConfig[];
  roadmap: { source: string; calculation: string; comparison: boolean }[];
  roadmapPhases?: boolean;
  phaseOptions?: string[];
  /** Coach-selected activity planning columns for the weekly timeline. */
  roadmapActivityTargets?: ActivityMetric[];
  /** Timeline group/column layout; absent falls back to TIMELINE_GROUP_DEFAULTS. */
  timeline?: TimelineSetup;
  /** Tracker group/field layout; absent keeps the automatic grouping. */
  trackerLayout?: TrackerLayout;
  /** Peak-view layout saved on this template variant (layout only, no values). */
  peakLayout?: PeakLayout;
  training: {
    options?: TrainingOptions;
    defaults?: Record<TrainingOptionKey, string>;
    fields: string[];
    logFields?: LogField[];
    loadUnit?: "kg" | "lb";
    /** which exercise-library fields are shown in the plan */
    exerciseInfo?: ExerciseInfoField[];
    /** whether sets carry an RIR or RPE intensity target */
    intensity?: "off" | "rir" | "rpe";
    volume: boolean;
    breakdown: string;
    presentation: string;
  };
  questions: Question[];
  summaries: string[];
};
export type Template = {
  id: string;
  name: string;
  description: string;
  updated: string;
  defaultVariant: string;
  variants: Variant[];
  legacyConfigurations?: Variant[];
};
export type Assignment = {
  templateId: string;
  variantId: string;
  snapshot: Template;
};
export type Schedule = { effective: string; weekdays: number[] };
export type Extra = {
  id: string;
  clientId: string;
  date: string;
  type: "Full" | "Custom";
  note: string;
  /** "peak" renders the minimal peak check-in form (photos, optional video, note). */
  form?: "peak";
};
export type Plan = {
  calories: number;
  protein: number;
  sets: number;
  instructions: string;
  nutritionVariant: "Training day" | "Rest day";
  program: "Evergreen" | "Week-based";
  weeks: number;
};
export type CoachClient = WorkspaceClient & {
  assignment?: Assignment;
  phases?: ClientPhase[];
  contestDate?: string;
  timelineEvents?: TimelineEvent[];
  /** Persisted client tracker log; falls back to `entries` when absent. */
  tracking?: { entries: TrackerEntry[]; text: Record<string, string> };
  /** Last time the athlete saw each Peak day, keyed by ISO date. */
  peakSeen?: Record<string, string>;
  /** Last time the athlete saw each show-day plan, keyed by plan id. */
  showDaySeen?: Record<string, string>;
  /** Coach notes per timeline week, keyed by the week's Monday ISO date. */
  weekNotes?: Record<string, string>;
  schedules: Schedule[];
  plan: Plan;
  plans?: ClientPlans;
  retiredHabits?: CoachClient["habits"];
  entries: {
    date: string;
    weight: number;
    sleep: number;
    steps: number;
    calories: number;
  }[];
  habits: {
    id: string;
    name: string;
    frequency: string | HabitFrequency;
    goal: string;
    reason: string;
    completed: number;
  }[];
  habitLog?: Record<string, string[]>;
};
export type HabitFrequency =
  | { kind: "daily" }
  | { kind: "per-week"; count: number }
  | { kind: "every-n-days"; n: number }
  | { kind: "weekdays"; days: number[] };
export type Media = {
  id: string;
  name: string;
  type: string;
  size: number;
  demo?: "voice" | "video";
};
export type Message = {
  id: string;
  clientId: string;
  text: string;
  from: "client" | "coach";
  date: string;
  read: boolean;
  priority: boolean;
  attachments: Media[];
  link?: { label: string; route: Route };
  links?: { label: string; route: Route }[];
  local?: boolean;
  /** Present on a form check the athlete sent from their show-day schedule. */
  formCheck?: { planId: string; itemId: string; label: string };
};
export type Submission = {
  id: string;
  clientId: string;
  date: string;
  eventId: string;
  type: "Full" | "Custom";
  answers: { question: string; answer: string }[];
  metrics: string[];
  visuals: string[];
  photos?: { pose: string; src: string; question?: string }[];
  note: string;
  flags: { exercise: string; set: number; date: string; text: string }[];
  /** Set when the minimal peak check-in form produced this submission. */
  form?: "peak";
  /** Optional athlete video from a peak check-in (Messages attachment shape). */
  video?: Media;
  response?: { text: string; video?: Media; changes: string[]; date: string };
};
export type ReviewDraft = {
  text: string;
  video?: Media;
  activations?: {
    kind: "nutrition" | "training";
    versionId: string;
    name: string;
    startDate: string;
  }[];
  changes: {
    field: keyof Plan;
    before: string | number;
    after: string | number;
  }[];
};
export type PlanLibrary = {
  training: LibraryEntry<TrainingPlan>[];
  nutrition: LibraryEntry<MealPlan>[];
  supplements: LibraryEntry<SupplementPlan>[];
  /** Saved Peak block structure (no numbers); optional for older workspaces. */
  peakBlockTemplates?: PeakBlockTemplate[];
  /** Saved show-day structures (offsets and categories, no amounts). */
  showDayTemplates?: ShowDayTemplate[];
};
export type LibraryKind = "training" | "nutrition" | "supplements";
export type LibraryEntry<T> = {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  /** Client the entry was first saved from, for replace-in-place prompts. */
  sourceClientId?: string;
  /** Detached content: no client id, start date, history or adjustments. */
  content: T;
};
export type CoachState = {
  version: 1;
  demoSeeds?: {
    amaraTraining?: 1 | 2 | 3 | 4 | 5;
    clientAppDemo?: 1;
    libraryDemo?: 1 | 2 | 3;
    trainingLogDemo?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
    exerciseLibrary?: 1;
    athleteProfileDemo?: 1;
    athleteDataDemo?:
      | 1
      | 2
      | 3
      | 4
      | 5
      | 6
      | 7
      | 8
      | 9
      | 10
      | 11
      | 12
      | 13
      | 14
      | 15
      | 16
      | 17
      | 18
      | 19
      | 20
      | 21
      | 22
      | 23;
    competitionDemo?: 1;
    peakDemo?: 1;
    showDayDemo?: 1;
  };
  exerciseLibrary?: ExerciseDefinition[];
  coachNotes?: { id: string; text: string }[];
  coachTodos?: {
    id: string;
    title: string;
    complete: boolean;
    deadline?: string;
    reminderAt?: string;
    notes?: string;
    priority?: "low" | "normal" | "high";
    clientId?: string;
  }[];
  templates: Template[];
  /** Coach-wide reusable plan library. Content is detached from clients. */
  library?: PlanLibrary;
  /** Workspace-defined tracker parameters shared by every template/client. */
  customParameters?: Parameter[];
  clients: CoachClient[];
  extras: Extra[];
  submissions: Submission[];
  trainingLogs?: TrainingSessionLog[];
  trainingNotes?: TrainingCoachNote[];
  /** @deprecated Timeline-tab views were replaced by the single all-column
   *  table; kept so previously persisted state still loads. */
  timelineViews?: {
    id: string;
    name: string;
    columns: string[];
    builtIn?: boolean;
    compare?: boolean;
  }[];
  /** Coach-wide week ordering on the timeline tab. */
  timelineOrder?: "newest" | "oldest";
  /** Coach-wide "compare with logged" toggle on the timeline tab. */
  timelineCompare?: boolean;
  /** Coach-wide "weeks out" countdown labels on the timeline tab. */
  timelineWeeksOut?: boolean;
  /** Optional named season ranges for competition planning. */
  seasons?: Season[];
  /** Shows the coach plans around; shared across athletes. */
  competitions?: Competition[];
  /** One athlete in one competition. */
  competitionEntries?: CompetitionEntry[];
  /** Workspace day-type labels used by peak blocks. Absent = defaults. */
  dayTypes?: DayType[];
  /** Workspace coach-defined prescription columns. */
  prescriptionColumns?: PrescriptionColumn[];
  /** Peak blocks (custom date ranges) keyed by athlete. */
  peakBlocks?: PeakBlock[];
  /** Show-day schedules, at most one per competition entry. */
  showDayPlans?: ShowDayPlan[];
  /** Skipped or moved recurring check-ins; only `to: null` is used now. */
  checkInMoves?: CheckInMove[];
  messages: Message[];
  drafts: Record<
    string,
    { text: string; attachments: Media[]; link?: Message["link"] }
  >;
  reviewDrafts: Record<string, ReviewDraft>;
  editorDrafts: Record<string, Template>;
  /** Unsaved per-client setup drafts, keyed by client id. */
  clientSetupDrafts: Record<string, Template>;
  preferences: {
    mode: "dark" | "light";
    accent: string;
    availability: string;
    notifications: boolean;
    priorityNotifications: boolean;
    logo?: { name: string; dataUrl: string };
    sidebarCollapsed?: boolean;
    /** The coach's saved default Peak-view layout. */
    peakLayout?: PeakLayout;
    /** Poses and video choice applied to a new Peak block's check-in settings. */
    peakCheckInDefaults?: { poses: string[]; video: boolean };
  };
};
export type Event = {
  id: string;
  clientId: string;
  date: string;
  origin: "Recurring" | "Additional";
  type: "Full" | "Custom";
  status: "Scheduled" | "Overdue" | "Awaiting feedback" | "Feedback sent";
  submission?: Submission;
  extra?: Extra;
};
export function clone<T>(value: T): T {
  return structuredClone(value);
}
export function uid(prefix = "id") {
  return `${prefix}-${crypto.randomUUID()}`;
}
export const CUSTOM_PARAMETER_PREFIX = "custom-";

export type CustomParameterDraft = {
  name: string;
  type: CustomParameterType;
  group: string;
  unit?: string;
  scale?: 5 | 10;
  options?: string[];
  decimals?: 0 | 1 | 2;
  summary?: "avg" | "sum" | "none";
};

/** Validate the authoring fields before creating or editing a definition. */
export function customParameterDraftError(
  draft: CustomParameterDraft,
): string | undefined {
  const name = draft.name.trim();
  if (!name) return "Add a name.";
  if (name.length > 60) return "Keep the name under 60 characters.";
  if (!draft.group.trim()) return "Choose a group.";
  if (draft.type === "choice") {
    const options = (draft.options ?? [])
      .map((option) => option.trim())
      .filter(Boolean);
    if (options.length < 2) return "Add at least two choices.";
    if (new Set(options).size !== options.length)
      return "Choice labels must be unique.";
  }
  if (draft.type === "number" && draft.unit && draft.unit.trim().length > 12)
    return "Keep the unit under 12 characters.";
  return undefined;
}

/** Build the Parameter shape every existing consumer already understands. */
export function customParameter(
  draft: CustomParameterDraft,
  id = uid(CUSTOM_PARAMETER_PREFIX.slice(0, -1)),
): Parameter {
  const name = draft.name.trim();
  const group = draft.group.trim();
  const common = {
    id,
    name,
    group,
    sample: 0,
    calculations: [] as string[],
    custom: true,
    kind: draft.type,
  };
  switch (draft.type) {
    case "rating": {
      const scale = draft.scale === 5 ? "1–5" : "1–10";
      return {
        ...common,
        units: [scale],
        sample: draft.scale === 5 ? 3 : 7,
        summary: draft.summary ?? "avg",
      };
    }
    case "yes-no":
      return {
        ...common,
        units: ["yes/no"],
        sample: "No",
        inputType: "context",
        options: ["No", "Yes"],
        summary: "none",
      };
    case "choice": {
      const options = [
        ...new Set(
          (draft.options ?? []).map((option) => option.trim()).filter(Boolean),
        ),
      ];
      return {
        ...common,
        units: ["choice"],
        sample: options[0] ?? "",
        inputType: "choice",
        options,
        summary: "none",
      };
    }
    case "text":
      return {
        ...common,
        units: [],
        sample: "",
        inputType: "text",
        summary: "none",
      };
    case "time":
      return {
        ...common,
        units: ["time"],
        sample: "07:00",
        inputType: "time",
        summary: "none",
      };
    default:
      return {
        ...common,
        units: draft.unit?.trim() ? [draft.unit.trim()] : [],
        sample: 0,
        decimals: draft.decimals ?? 1,
        summary: draft.summary ?? "avg",
      };
  }
}

/** Where a definition is referenced, so destructive actions can offer Archive. */
export function customParameterUsage(state: CoachState, id: string) {
  const variants = [
    ...state.templates.flatMap((template) => template.variants),
    ...state.clients.flatMap((client) =>
      client.assignment ? client.assignment.snapshot.variants : [],
    ),
    ...Object.values(state.editorDrafts).flatMap(
      (template) => template.variants,
    ),
    ...Object.values(state.clientSetupDrafts ?? {}).flatMap(
      (template) => template.variants,
    ),
  ];
  let templates = 0;
  let clients = 0;
  for (const template of state.templates) {
    const draft = state.editorDrafts[template.id];
    if (
      [...template.variants, ...(draft?.variants ?? [])].some((variant) =>
        variant.fields.some((field) => field.id === id),
      )
    )
      templates += 1;
  }
  for (const client of state.clients) {
    const draft = state.clientSetupDrafts?.[client.id];
    if (
      [
        ...(client.assignment ? client.assignment.snapshot.variants : []),
        ...(draft?.variants ?? []),
      ].some((variant) => variant.fields.some((field) => field.id === id))
    )
      clients += 1;
  }
  return {
    templates,
    clients,
    total: variants.reduce(
      (count, variant) =>
        count + variant.fields.filter((field) => field.id === id).length,
      0,
    ),
  };
}

export function setCustomParameters(
  state: CoachState,
  list: Parameter[],
): CoachState {
  return { ...state, customParameters: list.length ? list : undefined };
}

/**
 * Edit a definition and mirror unit/options onto every stored field so the
 * "applies to every client using it" promise also covers saved snapshots.
 */
export function updateCustomParameterDefinition(
  state: CoachState,
  next: Parameter,
): CoachState {
  const current = state.customParameters ?? [];
  if (!current.some((item) => item.id === next.id)) return state;
  const syncVariant = (variant: Variant): Variant => ({
    ...variant,
    fields: variant.fields.map((field) =>
      field.id !== next.id
        ? field
        : {
            ...field,
            unit: next.units[0] ?? "",
            ...(next.options ? { options: [...next.options] } : {}),
          },
    ),
  });
  const templates = state.templates.map((template) => ({
    ...template,
    variants: template.variants.map(syncVariant),
  }));
  const clients = state.clients.map((client) =>
    client.assignment
      ? {
          ...client,
          assignment: {
            ...client.assignment,
            snapshot: {
              ...client.assignment.snapshot,
              variants: client.assignment.snapshot.variants.map(syncVariant),
            },
          },
        }
      : client,
  );
  return {
    ...state,
    customParameters: current.map((item) =>
      item.id === next.id ? next : item,
    ),
    templates,
    clients,
    editorDrafts: Object.fromEntries(
      Object.entries(state.editorDrafts).map(([id, template]) => [
        id,
        { ...template, variants: template.variants.map(syncVariant) },
      ]),
    ),
    ...(state.clientSetupDrafts
      ? {
          clientSetupDrafts: Object.fromEntries(
            Object.entries(state.clientSetupDrafts).map(([id, template]) => [
              id,
              { ...template, variants: template.variants.map(syncVariant) },
            ]),
          ),
        }
      : {}),
  };
}

export function archiveCustomParameter(
  state: CoachState,
  id: string,
): CoachState {
  return {
    ...state,
    customParameters: (state.customParameters ?? []).map((item) =>
      item.id === id ? { ...item, archived: true } : item,
    ),
  };
}

/** Delete only when nothing references it; callers offer Archive otherwise. */
export function deleteCustomParameter(
  state: CoachState,
  id: string,
): CoachState {
  if (customParameterUsage(state, id).total > 0) return state;
  return setCustomParameters(
    state,
    (state.customParameters ?? []).filter((item) => item.id !== id),
  );
}

export function addDays(date: string, n: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monday(date: string) {
  return addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
}
export function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions = {},
) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Europe/Vienna",
    ...options,
  }).format(new Date(date.length === 10 ? `${date}T12:00:00Z` : date));
}
export function sampleValue(field: FieldConfig, client?: CoachClient) {
  const p = getParameter(field.id);
  let v = p?.sample ?? "—";
  if (client && field.id === "weight") v = client.entries.at(-1)?.weight ?? v;
  if (typeof v === "number") {
    if (field.unit === "lb") v = +(v * 2.20462).toFixed(1);
    if (field.unit === "in") v = +(v / 2.54).toFixed(1);
    if (field.unit === "mg/dL") v = +(v * 18).toFixed(0);
    if (field.unit === "kJ") v = Math.round(v * 4.184);
    if (field.unit === "1–5") v = Math.ceil(v / 2);
  }
  if (field.unit === "Word labels")
    return field.id === "stress" ? "Low" : "Good";
  if (field.unit === "12-hour") return "7:15 am";
  return `${v}${["1–10", "1–5"].includes(field.unit) ? ` / ${field.unit.slice(2)}` : ` ${field.unit === "24-hour" ? "" : field.unit}`}`;
}
const ACTIVITY_SUMMARY_METRICS: Record<string, ActivityMetric> = {
  steps: "steps",
  "cardio-duration": "cardio",
  "cardio-sessions": "cardio",
};
export function summaryPreview(
  field: FieldConfig,
  calculation: string,
  client?: CoachClient,
  options?: { asOf?: string },
) {
  const parameter = getParameter(field.id);
  if (parameter?.inputType || typeof parameter?.sample !== "number") {
    return {
      value: String(parameter?.sample ?? "—"),
      target: "No target defined",
      count: 0,
    };
  }
  const base = typeof parameter?.sample === "number" ? parameter.sample : 0;
  const clientKey = field.id as "weight" | "sleep" | "steps" | "calories";
  const values =
    client && ["weight", "sleep", "steps", "calories"].includes(field.id)
      ? client.entries.map((e) => e[clientKey])
      : client
        ? []
        : Array.from(
            { length: 7 },
            (_, i) =>
              base +
              (field.id === "weight"
                ? (6 - i) * 0.08
                : field.id === "steps"
                  ? (i - 3) * 170
                  : field.id === "calories"
                    ? (i - 3) * 12
                    : 0),
          );
  const mean = values.reduce((a, b) => a + b, 0) / (values.length || 1);
  const nutrition = client ? planTargets(client, TODAY) : undefined;
  const activityMetric = ACTIVITY_SUMMARY_METRICS[field.id];
  const activityVersions =
    client && activityMetric
      ? (client.plans?.activityTargets ?? []).filter(
          (version) => version.metric === activityMetric,
        )
      : [];
  const structured = activityVersions.length > 0;
  const target = structured
    ? undefined
    : client
      ? field.id === "calories" || field.id === "protein"
        ? nutrition?.[field.id]
        : client.plans?.goals.filter((goal) => goal.fieldId === field.id).at(-1)
            ?.value
      : (
          {
            weight: 64,
            steps: 8000,
            calories: 2200,
            protein: 140,
            sleep: 8,
          } as Record<string, number>
        )[field.id];
  const convert = (value: number) =>
    field.unit === "lb"
      ? value * 2.20462
      : field.unit === "in"
        ? value / 2.54
        : field.unit === "mg/dL"
          ? value * 18
          : field.unit === "kJ"
            ? value * 4.184
            : field.unit === "1–5"
              ? value / 2
              : value;
  const format = (value: number) =>
    `${Number(convert(value).toFixed(["steps", "calories", "protein"].includes(field.id) ? 0 : 1))} ${field.unit}`;
  const value = !values.length
    ? "Not recorded"
    : calculation === "Adherence" && structured
      ? "—"
      : calculation === "Adherence"
        ? `${Math.round((values.filter((v) => target !== undefined && v >= target).length / (values.length || 1)) * 100)}%`
        : calculation === "Trend"
          ? format((values.at(-1) ?? 0) - (values[0] ?? 0))
          : format(mean);
  return {
    value,
    target:
      structured && client && activityMetric
        ? formatActivityTarget(
            resolveActivityTarget({
              versions: client.plans?.activityTargets ?? [],
              metric: activityMetric,
              date: options?.asOf ?? localToday(),
            }),
          )
        : target === undefined
          ? "No target defined"
          : format(target),
    count: values.length,
  };
}
export function newVariant(id = "meal-plan", name = "Meal plan"): Variant {
  return {
    id,
    name,
    nutrition: "Meal plan",
    cycleTrackingEnabled: false,
    views: [...CORE_VIEWS],
    habits: true,
    dashboard: createDashboardDraft(),
    widgets: [
      {
        id: "w-weight",
        name: "Weight trend",
        category: "Lifestyle",
        source: "weight",
        summary: "Weekly average",
        size: "wide",
      },
      {
        id: "w-nutrition",
        name: "Daily nutrition",
        category: "Nutrition",
        source: "calories",
        summary: "Target vs actual",
        size: "small",
      },
      {
        id: "w-training",
        name: "Training week",
        category: "Training",
        source: "sessions",
        summary: "Completed sessions",
        size: "small",
      },
      {
        id: "w-sleep",
        name: "Recovery",
        category: "Lifestyle",
        source: "sleep",
        summary: "Weekly average",
        size: "small",
      },
    ],
    fields: [
      "weight",
      "time",
      "sleep",
      "energy",
      "steps",
      "calories",
      "protein",
    ].map((id) => ({
      id,
      unit: getParameter(id)?.units[0] ?? "",
    })),
    roadmap: [
      { source: "weight", calculation: "Weekly average", comparison: false },
      { source: "calories", calculation: "Target vs actual", comparison: true },
      { source: "sleep", calculation: "Weekly average", comparison: false },
    ],
    roadmapPhases: true,
    phaseOptions: ["Fat loss", "Maintenance", "Muscle gain", "Recovery"],
    training: {
      fields: [...TRAINING_FIELDS],
      volume: true,
      breakdown: "Muscle groups / week",
      presentation: "Table",
    },
    questions: [
      {
        id: "q-energy",
        label: "How did you feel this week?",
        type: "Long text",
        required: true,
        options: "",
      },
      {
        id: "q-training",
        label: "How was your training?",
        type: "Rating",
        required: true,
        options: "1–10",
      },
      {
        id: "q-note",
        label: "Anything you would like me to know?",
        type: "Long text",
        required: false,
        options: "",
      },
    ],
    summaries: ["weight", "calories", "sleep", "habits"],
  };
}
export function newTemplate(id: string): Template {
  return {
    id,
    name: "Untitled template",
    description: "",
    updated: TODAY,
    defaultVariant: "meal-plan",
    variants: [newVariant()],
  };
}
export function assignTemplate(
  state: CoachState,
  clientId: string,
  template: Template,
  variantId: string,
): CoachState {
  variantId = template.defaultVariant;
  if (
    !template.variants.some((v) => v.id === variantId) ||
    !state.clients.some((c) => c.id === clientId && !c.archived)
  )
    return state;
  return {
    ...state,
    clients: state.clients.map((c) =>
      c.id === clientId
        ? {
            ...c,
            assignment: {
              templateId: template.id,
              variantId,
              // Template photo questions intentionally carry no poses; each
              // client owns their pose list inside the snapshot.
              snapshot: withClientPhotoPoses(clone(template), {}),
            },
          }
        : c,
    ),
  };
}
/** Clear or replace per-question photo poses on a template snapshot. */
function withClientPhotoPoses(
  template: Template,
  posesByQuestion: Record<string, string[]>,
): Template {
  return {
    ...template,
    variants: template.variants.map((variant) => ({
      ...variant,
      questions: variant.questions.map((question) =>
        question.type === "Visual upload"
          ? {
              ...question,
              options: (posesByQuestion[question.id] ?? []).join(", "),
            }
          : question,
      ),
    })),
  };
}
export function switchVariant(
  state: CoachState,
  clientId: string,
  variantId: string,
): CoachState {
  return {
    ...state,
    clients: state.clients.map((c) =>
      c.id === clientId &&
      c.assignment?.snapshot.variants.some((v) => v.id === variantId)
        ? { ...c, assignment: { ...c.assignment, variantId } }
        : c,
    ),
  };
}
/** A recurring check-in skipped through `checkInMoves` (settings handoff). */
export function checkInSkipped(
  state: CoachState,
  clientId: string,
  date: string,
): boolean {
  return (state.checkInMoves ?? []).some(
    (move) =>
      move.clientId === clientId && move.from === date && move.to === null,
  );
}

export function eventsBetween(
  state: CoachState,
  start: string,
  end: string,
): Event[] {
  const events = new Map<string, Event>();
  const put = (
    id: string,
    clientId: string,
    date: string,
    origin: Event["origin"],
    type: Event["type"],
    extra?: Extra,
  ) => {
    const submission = state.submissions.find((s) => s.eventId === id);
    events.set(id, {
      id,
      clientId,
      date,
      origin,
      type: submission?.type ?? type,
      extra,
      submission,
      status: submission?.response
        ? "Feedback sent"
        : submission
          ? "Awaiting feedback"
          : date < TODAY
            ? "Overdue"
            : "Scheduled",
    });
  };
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
    for (const c of state.clients) {
      const schedule = [...c.schedules]
        .sort((a, b) => b.effective.localeCompare(a.effective))
        .find((s) => s.effective <= date);
      if (
        schedule?.weekdays.includes(weekday) &&
        !checkInSkipped(state, c.id, date)
      )
        put(`recurring:${c.id}:${date}`, c.id, date, "Recurring", "Full");
    }
  }
  for (const x of state.extras.filter((e) => e.date >= start && e.date <= end))
    put(x.id, x.clientId, x.date, "Additional", x.type, x);
  // Submitted history survives schedule changes; matching is by explicit event ID.
  for (const s of state.submissions.filter(
    (s) => s.date >= start && s.date <= end,
  ))
    if (!events.has(s.eventId))
      put(
        s.eventId,
        s.clientId,
        s.date,
        s.eventId.startsWith("recurring:") ? "Recurring" : "Additional",
        s.type,
      );
  return [...events.values()].sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.clientId.localeCompare(b.clientId),
  );
}
export function addExtra(state: CoachState, extra: Extra) {
  if (
    state.extras.some(
      (e) => e.clientId === extra.clientId && e.date === extra.date,
    )
  )
    return state;
  return { ...state, extras: [...state.extras, extra] };
}
export function unreadCount(state: CoachState, clientId?: string) {
  return state.messages.filter(
    (m) =>
      !m.read && m.from === "client" && (!clientId || m.clientId === clientId),
  ).length;
}
export function readConversation(
  state: CoachState,
  clientId: string,
): CoachState {
  return {
    ...state,
    messages: state.messages.map((m) =>
      m.clientId === clientId && m.from === "client" ? { ...m, read: true } : m,
    ),
  };
}
export function submitFeedback(
  state: CoachState,
  id: string,
  now: string,
): CoachState {
  const sub = state.submissions.find((s) => s.id === id);
  const draft = state.reviewDrafts[id];
  if (!sub || sub.response || !draft || (!draft.text.trim() && !draft.video))
    return state;
  const legacyChanges = draft.changes
    .filter((c) => c.before !== c.after)
    .map(
      (c) =>
        `${c.field === "calories" ? "Daily energy target" : c.field === "sets" ? "Training sets" : c.field === "protein" ? "Protein target" : c.field}: ${c.before} → ${c.after}`,
    );
  const changes = [
    ...legacyChanges,
    ...(draft.activations ?? []).map(
      (a) =>
        `${a.kind === "nutrition" ? "Nutrition" : "Training"} plan activated: ${a.name} · starts ${a.startDate}`,
    ),
  ];
  const message: Message = {
    id: `feedback:${id}`,
    clientId: sub.clientId,
    text: [draft.text.trim(), ...changes].filter(Boolean).join("\n\n"),
    from: "coach",
    date: now,
    read: true,
    priority: false,
    attachments: draft.video ? [draft.video] : [],
    local: true,
    links: draft.activations?.map((a) => ({
      label: `View ${a.kind} plan`,
      route: { section: "clients", client: sub.clientId, plan: a.kind },
    })),
    link: {
      label: changes.length
        ? "View updated client plan"
        : "View check-in feedback",
      route: changes.length
        ? {
            section: "clients",
            client: sub.clientId,
            plan:
              draft.activations?.at(-1)?.kind ??
              (draft.changes.some((c) =>
                ["calories", "protein", "nutritionVariant"].includes(c.field),
              )
                ? "nutrition"
                : "training"),
          }
        : { section: "check-ins", review: id },
    },
  };
  return {
    ...state,
    submissions: state.submissions.map((s) =>
      s.id === id
        ? {
            ...s,
            response: {
              text: draft.text,
              video: draft.video,
              changes,
              date: now,
            },
          }
        : s,
    ),
    messages: [...state.messages, message],
  };
}
export function trainingSets(week: number) {
  return week < 4 ? 3 : 4;
}
export function seedState(today: string = localToday()): CoachState {
  const strength = newTemplate("strength");
  strength.name = "Strength & balance";
  strength.description =
    "A complete coaching setup for sustainable strength, nutrition and everyday progress.";
  strength.updated = "2026-10-12";
  const iifym = clone(strength.variants[0]);
  iifym.id = "iifym";
  iifym.name = "IIFYM";
  iifym.nutrition = "IIFYM";
  strength.variants.push(iifym);
  const performance = clone(strength);
  performance.id = "performance";
  performance.name = "Performance foundation";
  performance.description =
    "Training-led coaching with recovery, activity and a detailed weekly review.";
  performance.updated = "2026-10-10";
  performance.variants = [newVariant("performance", "Performance")];
  performance.defaultVariant = "performance";
  const simple = newTemplate("essentials");
  simple.name = "Everyday essentials";
  simple.description =
    "A lighter starting point. The essentials, with room to make it their own.";
  simple.updated = "2026-10-08";
  simple.variants[0].habits = false;
  simple.variants[0].widgets = simple.variants[0].widgets.slice(0, 2);
  const clients: CoachClient[] = clone(createInitialClients()).map((c, i) => ({
    ...c,
    priorityMessages: i === 0 || i === 4,
    schedules: [{ effective: "2026-10-01", weekdays: i === 14 ? [] : [i % 7] }],
    plan: {
      calories: 2200,
      protein: 140,
      sets: 3,
      instructions: "Controlled reps. Keep two reps in reserve.",
      nutritionVariant: "Training day",
      program: "Week-based",
      weeks: 8,
    },
    entries: Array.from({ length: 7 }, (_, d) => ({
      date: addDays("2026-10-06", d),
      weight: +((c.bodyweightKg ?? 64.2) + 0.48 - d * 0.08).toFixed(1),
      sleep: +(7.2 + d * 0.1).toFixed(1),
      steps: 7800 + d * 210,
      calories: 2140 + d * 12,
    })),
    habits: [
      {
        id: `habit-${c.id}`,
        name: "Evening walk",
        frequency: "Daily",
        goal: "20 minutes",
        reason: "Create a calm transition into the evening.",
        completed: 5,
      },
    ],
    assignment:
      i < 8
        ? {
            templateId: strength.id,
            variantId: i === 4 ? "iifym" : "meal-plan",
            snapshot: clone(strength),
          }
        : i < 13
          ? {
              templateId: performance.id,
              variantId: "performance",
              snapshot: clone(performance),
            }
          : undefined,
  }));
  const extras: Extra[] = [
    {
      id: "extra-maya",
      clientId: "client-005",
      date: "2026-10-14",
      type: "Custom",
      note: "Mid-week energy and recovery update",
    },
    {
      id: "extra-emma",
      clientId: "client-001",
      date: "2026-10-15",
      type: "Custom",
      note: "How is the knee after the adjusted session?",
    },
  ];
  const submissions: Submission[] = [
    {
      id: "submission-emma",
      clientId: "client-001",
      date: "2026-10-12",
      eventId: "recurring:client-001:2026-10-12",
      type: "Full",
      answers: [
        {
          question: "How did you feel this week?",
          answer:
            "Energy was good and the morning routine really helped. A busy Friday, but meal prep kept me on track.",
        },
        {
          question: "How was your training?",
          answer: "8 / 10 — feeling stronger",
        },
        {
          question: "Anything you would like me to know?",
          answer:
            "My left knee felt unsettled on the last split-squat set. Could we look at the setup?",
        },
      ],
      metrics: ["weight", "calories", "sleep", "habits"],
      visuals: ["Front · 12 October", "Side · 12 October"],
      note: "Kept all three sessions this week.",
      flags: [
        {
          exercise: "Bulgarian split squat",
          set: 3,
          date: "2026-10-11",
          text: "Left knee feels unsettled near the bottom. Is my stance too short?",
        },
      ],
    },
    {
      id: "submission-lily",
      clientId: "client-003",
      date: "2026-10-12",
      eventId: "extra-lily-submitted",
      type: "Custom",
      answers: [
        { question: "Bodyweight", answer: "67.0 kg" },
        { question: "Sleep", answer: "7.8 hours" },
      ],
      metrics: ["weight", "sleep"],
      visuals: [],
      note: "Just a quick update after the weekend. Feeling rested!",
      flags: [],
    },
    {
      id: "submission-oliver",
      clientId: "client-004",
      date: "2026-10-08",
      eventId: "recurring:client-004:2026-10-08",
      type: "Full",
      answers: [
        {
          question: "How did you feel?",
          answer: "A consistent week, no concerns.",
        },
      ],
      metrics: ["weight", "sleep"],
      visuals: [],
      note: "",
      flags: [],
      response: {
        text: "Keep the controlled tempo this week. Great consistency.",
        changes: [],
        date: "2026-10-09T08:30:00Z",
      },
    },
  ];
  const messages: Message[] = clients.slice(0, 10).flatMap((c, i) => [
    {
      id: `seed-coach-${i}`,
      clientId: c.id,
      text: "How did the adjusted session feel? We can look at it together in your check-in.",
      from: "coach" as const,
      date: "2026-10-12T08:10:00Z",
      read: true,
      priority: false,
      attachments: [],
      link: {
        label: "Training program",
        route: { section: "clients" as const, client: c.id, plan: "training" },
      },
    },
    {
      id: `seed-client-${i}`,
      clientId: c.id,
      text:
        i === 0
          ? "Just sent my check-in! I added a note about the split squats. Everything else felt really good this week."
          : i === 4
            ? "A quick question before tomorrow’s session — could we check the rest times?"
            : i === 1
              ? "Work has been running late. I’ll send my update this evening."
              : "The new routine is feeling good. Thanks for the guidance!",
      from: "client" as const,
      date: `2026-10-13T${String(9 - Math.floor(i / 3)).padStart(2, "0")}:${String(40 - i * 3).padStart(2, "0")}:00Z`,
      read: i > 4,
      priority: i === 4,
      attachments: [],
    },
  ]);
  const seeded: CoachState = {
    version: 1,
    templates: [strength, performance, simple],
    clients,
    extras,
    submissions,
    messages,
    drafts: {},
    reviewDrafts: {},
    editorDrafts: {},
    clientSetupDrafts: {},
    preferences: {
      mode: "dark",
      accent: "#EB91B8",
      availability: "Weekdays · 09:00–18:00",
      notifications: true,
      priorityNotifications: true,
    },
  };
  return migrateContestDates(
    adoptShowDayDemo(
      adoptPeakDemo(
        adoptCompetitionDemo(
          adoptLibraryDemo(
            adoptTrainingLogDemo(
              adoptAthleteDataDemo(
                adoptAthleteProfileDemo(
                  adoptClientAppDemo(adoptAmaraTrainingExample(seeded), today),
                  today,
                ),
                today,
              ),
              today,
            ),
          ),
          today,
        ),
        today,
      ),
      today,
    ),
  );
}

// Validate the complete nested envelope before any UI uses persisted content.
type Guard = (v: unknown) => boolean;
const str: Guard = (v) => typeof v === "string";
const num: Guard = (v) => typeof v === "number" && Number.isFinite(v);
const nulNum: Guard = (v) => v === null || num(v);
const bool: Guard = (v) => typeof v === "boolean";
const arr =
  (g: Guard): Guard =>
  (v) =>
    Array.isArray(v) && v.every(g);
const one =
  (values: readonly unknown[]): Guard =>
  (v) =>
    values.includes(v);
const obj =
  (shape: Record<string, Guard>): Guard =>
  (v) =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.entries(shape).every(([k, g]) =>
      g((v as Record<string, unknown>)[k]),
    );
/** Any non-array object. New layout settings are normalised after loading. */
const record: Guard = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const opt =
  (g: Guard): Guard =>
  (v) =>
    v === undefined || g(v);
const dict =
  (g: Guard): Guard =>
  (v) =>
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.values(v).every(g);
const isHabitFrequency: Guard = (v) =>
  obj({ kind: one(["daily"]) })(v) ||
  obj({ kind: one(["per-week"]), count: num })(v) ||
  obj({ kind: one(["every-n-days"]), n: num })(v) ||
  obj({ kind: one(["weekdays"]), days: arr(num) })(v);
const date: Guard = (v) =>
  typeof v === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !Number.isNaN(Date.parse(v));
/** Competition event times are local date-time strings ("2026-10-03T10:30"). */
const localDateTime: Guard = (v) =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(v);
const logoGuard = obj({
  name: (v) => typeof v === "string" && v.length > 0 && v.length <= 200,
  dataUrl: (v) =>
    typeof v === "string" &&
    v.length <= 700000 &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) &&
    v.slice(v.indexOf(",") + 1).length % 4 === 0,
});
const mediaGuard = obj({
  id: str,
  name: str,
  type: str,
  size: num,
  demo: opt(one(["voice", "video"])),
});
const builtInParameterIds = new Set(ALL_PARAMETERS.map((p) => p.id));
const parameterIdGuard: Guard = (v) =>
  typeof v === "string" &&
  (builtInParameterIds.has(v) || /^custom-[0-9a-f-]{8,}$/i.test(v));
const parameterGuard: Guard = (v) =>
  obj({
    id: (value) =>
      typeof value === "string" && /^custom-[0-9a-f-]{8,}$/i.test(value),
    name: (value) =>
      typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 60,
    group: (value) => typeof value === "string" && value.trim().length > 0,
    units: arr(str),
    sample: (value) => typeof value === "string" || typeof value === "number",
    calculations: arr(str),
    inputType: opt(
      one([
        "time",
        "blood-pressure",
        "text",
        "choice",
        "multi-choice",
        "location-rating",
        "context",
        "period-start",
        "cycle-day",
      ]),
    ),
    options: opt(arr(str)),
    custom: one([true]),
    kind: opt(one(["number", "rating", "yes-no", "choice", "text", "time"])),
    decimals: opt(one([0, 1, 2])),
    summary: opt(one(["avg", "sum", "none"])),
    archived: opt(bool),
  })(v);
const variantGuard = obj({
  id: str,
  name: str,
  nutrition: one(["Meal plan", "IIFYM"]),
  cycleTrackingEnabled: opt(bool),
  views: arr(one(CORE_VIEWS)),
  habits: bool,
  dashboard: opt(isValidDashboardDraft),
  athleteOverview: opt(isAthleteOverviewSetting),
  widgets: arr(
    obj({
      id: str,
      name: str,
      category: str,
      source: str,
      summary: str,
      size: one(["small", "wide", "large"]),
    }),
  ),
  fields: arr(
    obj({
      id: parameterIdGuard,
      unit: str,
      options: opt(arr(str)),
      decimals: opt(one([0, 1, 2])),
      summary: opt(one(["avg", "sum", "count", "none"])),
    }),
  ),
  roadmap: arr(
    obj({
      source: parameterIdGuard,
      calculation: str,
      comparison: bool,
    }),
  ),
  roadmapPhases: opt(bool),
  phaseOptions: opt(arr(str)),
  roadmapActivityTargets: opt(arr(one(["steps", "cardio"]))),
  // Tolerant on purpose: normaliseTimelineSetup / normaliseTrackerLayout clean
  // malformed group data on load instead of rejecting the whole workspace.
  timeline: opt(record),
  trackerLayout: opt(record),
  peakLayout: opt(record),
  training: obj({
    options: opt(
      obj({
        setType: arr(str),
        progression: arr(str),
        tempo: arr(str),
        rest: arr(str),
      }),
    ),
    defaults: opt(
      obj({ setType: str, progression: str, tempo: str, rest: str }),
    ),
    fields: arr(one(TRAINING_FIELDS)),
    logFields: opt(arr(one(["weight", "reps", "rpe", "rir", "note"]))),
    loadUnit: opt(one(["kg", "lb"])),
    exerciseInfo: opt(
      arr(one(["equipment", "movementPattern", "position", "cues"])),
    ),
    intensity: opt(one(["off", "rir", "rpe"])),
    volume: bool,
    breakdown: str,
    presentation: str,
  }),
  questions: arr(
    obj({
      id: str,
      label: str,
      type: one([
        "Short text",
        "Long text",
        "Numeric",
        "Rating",
        "Choice",
        "Visual upload",
      ]),
      required: bool,
      options: str,
    }),
  ),
  summaries: arr(str),
  trackerHighlights: opt(arr(str)),
});
const templateGuard: Guard = (v) =>
  obj({
    id: str,
    name: str,
    description: str,
    updated: date,
    defaultVariant: str,
    variants: arr(variantGuard),
    legacyConfigurations: opt(arr(variantGuard)),
  })(v) &&
  (v as Template).variants.length > 0 &&
  (v as Template).variants.some((x) => x.id === (v as Template).defaultVariant);
const routeGuard = obj({
  section: one([
    "clients",
    "templates",
    "check-ins",
    "competitions",
    "messages",
    "notes",
  ]),
  client: opt(str),
  editor: opt(str),
  review: opt(str),
  plan: opt(str),
  tab: opt(str),
  competition: opt(str),
  week: opt(str),
  peak: opt(str),
  entry: opt(str),
});
const changeGuard = obj({
  field: one([
    "calories",
    "protein",
    "sets",
    "instructions",
    "nutritionVariant",
    "program",
    "weeks",
  ]),
  before: (v) => str(v) || num(v),
  after: (v) => str(v) || num(v),
});
const reviewGuard = obj({
  activations: opt(
    arr(
      obj({
        kind: one(["nutrition", "training"]),
        versionId: str,
        name: str,
        startDate: date,
      }),
    ),
  ),
  text: str,
  video: opt(mediaGuard),
  changes: arr(changeGuard),
});
const clientGuard = obj({
  id: str,
  name: str,
  initials: str,
  label: str,
  phase: str,
  template: str,
  email: str,
  coachingSince: str,
  priorityMessages: bool,
  archived: bool,
  internalNotes: arr(obj({ id: str, text: str, pinned: opt(bool) })),
  generalNotes: arr(obj({ id: str, text: str })),
  coachTasks: arr(
    obj({
      id: str,
      title: str,
      complete: bool,
      deadline: opt(str),
      reminderAt: opt(str),
      notes: opt(str),
      priority: opt(one(["low", "normal", "high"])),
    }),
  ),
  clientTasks: arr(
    obj({
      id: str,
      title: str,
      dueDate: str,
      status: one(["open", "complete", "overdue"]),
    }),
  ),
  onboarding: arr(obj({ question: str, answer: str })),
  retiredHabits: opt(
    arr(
      obj({
        id: str,
        name: str,
        frequency: (v) => str(v) || isHabitFrequency(v),
        goal: str,
        reason: str,
        completed: num,
      }),
    ),
  ),
  plans: opt(isClientPlans),
  schedules: arr(
    obj({ effective: date, weekdays: arr(one([0, 1, 2, 3, 4, 5, 6])) }),
  ),
  plan: obj({
    calories: num,
    protein: num,
    sets: num,
    instructions: str,
    nutritionVariant: one(["Training day", "Rest day"]),
    program: one(["Evergreen", "Week-based"]),
    weeks: num,
  }),
  entries: arr(
    obj({ date, weight: num, sleep: num, steps: num, calories: num }),
  ),
  habits: arr(
    obj({
      name: str,
      frequency: (v) => str(v) || isHabitFrequency(v),
      goal: str,
      reason: str,
      completed: num,
    }),
  ),
  habitLog: opt(dict(arr(str))),
  assignment: opt(
    obj({ templateId: str, variantId: str, snapshot: templateGuard }),
  ),
  phases: opt(arr(isClientPhase)),
  contestDate: opt(date),
  timelineEvents: opt(arr(isTimelineEvent)),
  tracking: opt(
    obj({
      entries: arr(
        obj({
          date,
          values: dict((v) => v === null || num(v)),
        }),
      ),
      text: dict(str),
    }),
  ),
  weekNotes: opt(dict(str)),
  peakSeen: opt(dict(str)),
  showDaySeen: opt(dict(str)),
});
const divisionGuard = one([
  "fit-model",
  "bikini",
  "wellness",
  "figure",
  "womens-physique",
  "womens-bodybuilding",
  "mens-physique",
  "classic-physique",
  "mens-bodybuilding",
]);
const seasonGuard = obj({
  id: str,
  name: str,
  startDate: date,
  endDate: date,
});
const competitionGuard = obj({
  id: str,
  name: str,
  federation: opt(str),
  drugTested: opt(bool),
  date,
  endDate: opt(date),
  venue: opt(str),
  city: opt(str),
  website: opt(str),
  registrationDeadline: opt(date),
  deadlines: opt(arr(obj({ id: str, label: str, date }))),
  times: opt(
    obj({
      registration: opt(localDateTime),
      weighIn: opt(localDateTime),
      athleteMeeting: opt(localDateTime),
      prejudging: opt(localDateTime),
      finals: opt(localDateTime),
    }),
  ),
  notes: opt(str),
  attendance: opt(one(["going", "maybe", "not-going", "remote"])),
  travel: opt(
    obj({
      arrive: opt(str),
      leave: opt(str),
      hotel: opt(str),
      notes: opt(str),
    }),
  ),
});
const competitionEntryGuard = obj({
  id: str,
  competitionId: str,
  clientId: str,
  divisions: arr(divisionGuard),
  classLabel: opt(str),
  status: one([
    "considering",
    "planned",
    "registered",
    "competed",
    "withdrawn",
  ]),
  result: opt(obj({ placing: opt(str), note: opt(str) })),
});
const showDayEventTimes = [
  "registration",
  "weighIn",
  "athleteMeeting",
  "prejudging",
  "finals",
] as const;
/** Show-day times are venue wall-clock strings ("HH:mm"). */
const clockTime: Guard = (v) =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const showDayItemGuard = obj({
  id: str,
  dayId: str,
  time: opt(clockTime),
  offsetMinutes: opt(num),
  linkedEventTime: opt(one(showDayEventTimes)),
  category: str,
  title: str,
  body: opt(str),
  highlight: opt(bool),
  formCheck: opt(bool),
  mealOptionId: opt(str),
  done: opt(bool),
});
const showDayPlanGuard = obj({
  id: str,
  entryId: str,
  stageTime: opt(clockTime),
  stageTimeUpdatedAt: opt(str),
  tanning: opt(obj({ company: opt(str), time: opt(clockTime) })),
  fluidGuidance: opt(str),
  days: arr(obj({ id: str, label: str, date })),
  items: arr(showDayItemGuard),
  packing: arr(obj({ id: str, text: str, done: bool })),
  gridEvery30: opt(bool),
});
const dayTypeGuard = obj({ id: str, label: str });
const prescriptionColumnGuard = obj({
  id: str,
  label: str,
  unit: opt(str),
  kind: one(["number", "text", "tick"]),
  group: one(["nutrition", "electrolytes", "training", "expenditure", "more"]),
});
const peakBuiltIns = [
  "nutrition",
  "carbs",
  "protein",
  "fat",
  "calories",
  "salt",
  "water",
  "session",
  "intensity",
  "cardio",
  "steps",
  "posing",
  "peel",
  "shave",
  "travel",
  "check-in",
  "photos",
] as const;
const peakColumnSourceGuard: Guard = (v) =>
  obj({ parameterId: parameterIdGuard })(v) ||
  obj({ prescriptionColumnId: str })(v) ||
  obj({ builtIn: one(peakBuiltIns) })(v);
const peakColumnGuard = obj({
  source: peakColumnSourceGuard,
  side: one(["prescribed", "tracked", "both"]),
  log: opt(one(["morning", "evening", "both", "not-asked"])),
  unit: opt(str),
  decimals: opt(one([0, 1, 2])),
  summary: opt(one(["avg", "sum", "count", "none"])),
  tolerancePercent: opt(num),
});
const peakDayGuard = obj({
  dayTypeId: opt(str),
  temporaryNutritionId: opt(str),
  salt: opt(num),
  water: opt(obj({ liters: opt(num), toThirst: opt(bool) })),
  training: opt(
    obj({
      sessionId: opt(str),
      rest: opt(bool),
      label: opt(str),
      intensity: opt(str),
    }),
  ),
  custom: opt(dict((v) => num(v) || str(v) || bool(v))),
  cardioMinutes: opt(num),
  steps: opt(num),
  posingMinutes: opt(num),
  peel: opt(bool),
  shave: opt(bool),
  travel: opt(str),
  athleteNote: opt(str),
  coachNote: opt(str),
  peelDone: opt(bool),
  shaveDone: opt(bool),
  updatedAt: opt(str),
});
const peakBlockGuard: Guard = (v) => {
  if (
    !obj({
      id: str,
      clientId: str,
      seasonId: opt(str),
      startDate: date,
      endDate: date,
      entryIds: arr(str),
      // Layouts are normalised on use like tracker/timeline layouts, so a
      // malformed saved layout never rejects the whole workspace.
      layout: record,
      columns: dict(peakColumnGuard),
      saltUnit: opt(one(["g-salt", "mg-sodium"])),
      days: dict(peakDayGuard),
      checkIn: opt(
        obj({
          poses: arr(str),
          video: bool,
          recurringUsePeakForm: opt(bool),
        }),
      ),
      debrief: opt(
        obj({
          worked: opt(str),
          change: opt(str),
          stageLook: opt(str),
          writtenAt: str,
        }),
      ),
    })(v)
  )
    return false;
  const block = v as PeakBlock;
  return block.endDate >= block.startDate;
};
const checkInMoveGuard = obj({
  clientId: str,
  from: date,
  to: (v) => v === null || date(v),
});
export function isCoachState(v: unknown): v is CoachState {
  return (
    obj({
      version: one([1]),
      demoSeeds: opt(
        obj({
          amaraTraining: opt(one([1, 2, 3, 4, 5])),
          clientAppDemo: opt(one([1])),
          libraryDemo: opt(one([1, 2, 3])),
          trainingLogDemo: opt(one([1, 2, 3, 4, 5, 6, 7, 8, 9])),
          exerciseLibrary: opt(one([1])),
          athleteProfileDemo: opt(one([1])),
          athleteDataDemo: opt(
            one([
              1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
              20, 21, 22, 23,
            ]),
          ),
          competitionDemo: opt(one([1])),
          peakDemo: opt(one([1])),
          showDayDemo: opt(one([1])),
        }),
      ),
      exerciseLibrary: opt(
        arr(
          obj({
            id: str,
            name: str,
            muscle: str,
            secondaryMuscles: arr(str),
            notes: str,
            equipment: opt(str),
            movementPattern: opt(str),
            position: opt(str),
            primaryTarget: opt(str),
            additionalTargets: opt(arr(str)),
          }),
        ),
      ),
      coachNotes: opt(arr(obj({ id: str, text: str }))),
      timelineViews: opt(
        arr(
          obj({
            id: str,
            name: str,
            columns: arr(str),
            builtIn: opt(bool),
            compare: opt(bool),
          }),
        ),
      ),
      timelineOrder: opt(one(["newest", "oldest"])),
      timelineCompare: opt(bool),
      timelineWeeksOut: opt(bool),
      seasons: opt(arr(seasonGuard)),
      competitions: opt(arr(competitionGuard)),
      competitionEntries: opt(arr(competitionEntryGuard)),
      dayTypes: opt(arr(dayTypeGuard)),
      prescriptionColumns: opt(arr(prescriptionColumnGuard)),
      peakBlocks: opt(arr(peakBlockGuard)),
      showDayPlans: opt(arr(showDayPlanGuard)),
      checkInMoves: opt(arr(checkInMoveGuard)),
      coachTodos: opt(
        arr(
          obj({
            id: str,
            title: str,
            complete: bool,
            deadline: opt(str),
            reminderAt: opt(str),
            notes: opt(str),
            priority: opt(one(["low", "normal", "high"])),
            clientId: opt(str),
          }),
        ),
      ),
      templates: arr(templateGuard),
      customParameters: opt(arr(parameterGuard)),
      library: opt(isPlanLibraryValue),
      clients: arr(clientGuard),
      extras: arr(
        obj({
          id: str,
          clientId: str,
          date,
          type: one(["Full", "Custom"]),
          note: str,
          form: opt(one(["peak"])),
        }),
      ),
      trainingLogs: opt(
        arr(
          obj({
            id: str,
            clientId: str,
            planId: str,
            week: num,
            occurrenceKey: str,
            sessionId: str,
            sessionName: str,
            scheduledDate: date,
            logFields: arr(one(["weight", "reps", "rpe", "rir", "note"])),
            loadUnit: one(["kg", "lb"]),
            exercises: arr(
              obj({
                exerciseId: str,
                exerciseKey: str,
                prescription: obj({
                  libraryId: opt(str),
                  secondaryMuscles: opt(arr(str)),
                  generalNotes: opt(str),
                  id: str,
                  name: str,
                  muscle: opt(str),
                  instructions: str,
                  progression: str,
                  sets: arr(
                    obj({
                      id: str,
                      reps: num,
                      repsMax: opt(num),
                      tempo: str,
                      type: str,
                      rest: str,
                      instructions: str,
                    }),
                  ),
                }),
                sets: arr(
                  obj({
                    setId: str,
                    done: bool,
                    weight: nulNum,
                    reps: nulNum,
                    rpe: nulNum,
                    rir: nulNum,
                    note: str,
                    flagged: bool,
                  }),
                ),
              }),
            ),
            status: one(["in-progress", "finished"]),
            startedAt: str,
            finishedAt: opt(str),
          }),
        ),
      ),
      trainingNotes: opt(
        arr(
          obj({
            id: str,
            clientId: str,
            sessionId: str,
            exerciseKey: str,
            setIndex: opt(num),
            field: opt(str),
            fromWeek: num,
            untilWeek: opt(num),
            text: str,
            createdAt: str,
            updatedAt: opt(str),
          }),
        ),
      ),
      submissions: arr(
        obj({
          id: str,
          clientId: str,
          date,
          eventId: str,
          type: one(["Full", "Custom"]),
          answers: arr(obj({ question: str, answer: str })),
          metrics: arr(str),
          visuals: arr(str),
          photos: opt(arr(obj({ pose: str, src: str, question: opt(str) }))),
          note: str,
          flags: arr(obj({ exercise: str, set: num, date, text: str })),
          form: opt(one(["peak"])),
          video: opt(mediaGuard),
          response: opt(
            obj({
              text: str,
              video: opt(mediaGuard),
              changes: arr(str),
              date: str,
            }),
          ),
        }),
      ),
      messages: arr(
        obj({
          id: str,
          clientId: str,
          text: str,
          from: one(["client", "coach"]),
          date: str,
          read: bool,
          priority: bool,
          attachments: arr(mediaGuard),
          link: opt(obj({ label: str, route: routeGuard })),
          links: opt(arr(obj({ label: str, route: routeGuard }))),
          local: opt(bool),
          formCheck: opt(obj({ planId: str, itemId: str, label: str })),
        }),
      ),
      drafts: dict(
        obj({
          text: str,
          attachments: arr(mediaGuard),
          link: opt(obj({ label: str, route: routeGuard })),
        }),
      ),
      reviewDrafts: dict(reviewGuard),
      editorDrafts: dict(templateGuard),
      clientSetupDrafts: opt(dict(templateGuard)),
      preferences: obj({
        mode: one(["dark", "light"]),
        accent: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
        availability: str,
        notifications: bool,
        priorityNotifications: bool,
        logo: opt(logoGuard),
        sidebarCollapsed: opt(bool),
        peakLayout: opt(record),
        peakCheckInDefaults: opt(obj({ poses: arr(str), video: bool })),
      }),
    })(v) &&
    (v as CoachState).clients.every((client) =>
      plansOwnedBy(client.plans, client.id),
    )
  );
}
