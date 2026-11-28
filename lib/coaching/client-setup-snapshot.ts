/**
 * W2-G12 - the `client_setup_pin.snapshot` shared normaliser and seeder
 * (audit row G12, FULL-PACKAGE-2). The snapshot is the whole-template
 * clone the client app calls `assignment.snapshot`: the frontend
 * Template shape `{id, name, description, updated, defaultVariant,
 * variants, legacyConfigurations?}` seeded from the pinned
 * `coaching_template_version.definition` plus the template row.
 *
 * `normalizeSnapshot` is the single normalisation authority every later
 * card routes through (G13 read/write routes, every per-variant write):
 * closed key sets per section, unknown keys rejected, payload.ts:275-288
 * discipline. Per-variant sections later cards own (dashboard,
 * athleteOverview, trackerHighlights, roadmapPhases, phaseOptions,
 * roadmapActivityTargets, timeline, trackerLayout and the optional
 * training sub-objects) are validated as JSON containers here - their
 * typed projections belong to those cards.
 *
 * The seed is written at exactly two sites: the assign pin create in
 * client-setup.ts and the supersede successor create in
 * client-setup-transition.ts (from the new pin's own pinned version -
 * a superseded pin's snapshot is never touched, audit rows stay
 * faithful). Status-only updates (SUPERSEDED flip, cancel) never write
 * it. The column stays nullable; rows from paths that skip seeding
 * read as NULL and services tolerate it.
 */

import { Prisma } from "@prisma/client";

import { ClientSetupError } from "./client-setup-gate";

// ── Closed key sets (frontend Template/Variant contract, card verbatim) ──

const TEMPLATE_KEYS = new Set([
  "id",
  "name",
  "description",
  "updated",
  "defaultVariant",
  "variants",
  "legacyConfigurations",
]);

const VARIANT_KEYS = new Set([
  "id",
  "name",
  "nutrition",
  "cycleTrackingEnabled",
  "trackerHighlights",
  "views",
  "habits",
  "widgets",
  "dashboard",
  "athleteOverview",
  "fields",
  "roadmap",
  "roadmapPhases",
  "phaseOptions",
  "roadmapActivityTargets",
  "timeline",
  "trackerLayout",
  "training",
  "questions",
  "summaries",
]);

const WIDGET_KEYS = new Set([
  "id",
  "name",
  "category",
  "source",
  "summary",
  "size",
]);

const FIELD_KEYS = new Set(["id", "unit", "options", "decimals", "summary"]);

const ROADMAP_KEYS = new Set(["source", "calculation", "comparison"]);

const TRAINING_KEYS = new Set([
  "options",
  "defaults",
  "fields",
  "logFields",
  "loadUnit",
  "exerciseInfo",
  "intensity",
  "volume",
  "breakdown",
  "presentation",
]);

const QUESTION_KEYS = new Set(["id", "label", "type", "required", "options"]);

const QUESTION_TYPES = new Set([
  "Short text",
  "Long text",
  "Numeric",
  "Rating",
  "Choice",
  "Visual upload",
] as const);

const CORE_VIEWS = [
  "Dashboard",
  "Tracker",
  "Timeline / Roadmap",
  "Nutrition",
  "Training Program",
  "Check-In",
];

const NUTRITION_MODES = new Set(["Meal plan", "IIFYM"] as const);
const WIDGET_SIZES = new Set(["small", "wide", "large"] as const);
const LOAD_UNITS = new Set(["kg", "lb"] as const);

// ── Public types ─────────────────────────────────────────────────────────

export type SnapshotQuestion = {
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

export type SnapshotVariant = {
  id: string;
  name: string;
  nutrition: "Meal plan" | "IIFYM";
  cycleTrackingEnabled?: boolean;
  trackerHighlights?: string[];
  views: string[];
  habits: boolean;
  widgets: {
    id: string;
    name: string;
    category: string;
    source: string;
    summary: string;
    size: "small" | "wide" | "large";
  }[];
  /** Opaque per-variant sections - typed projections are per-variant cards. */
  dashboard?: unknown;
  athleteOverview?: unknown;
  fields: {
    id: string;
    unit: string;
    options?: string[];
    decimals?: 0 | 1 | 2;
    summary?: "avg" | "sum" | "count" | "none";
  }[];
  roadmap: { source: string; calculation: string; comparison: boolean }[];
  roadmapPhases?: boolean;
  phaseOptions?: string[];
  roadmapActivityTargets?: string[];
  timeline?: unknown;
  trackerLayout?: unknown;
  training: {
    options?: unknown;
    defaults?: Record<string, string>;
    fields: string[];
    logFields?: string[];
    loadUnit?: "kg" | "lb";
    exerciseInfo?: unknown;
    intensity?: unknown;
    volume: boolean;
    breakdown: string;
    presentation: string;
  };
  questions: SnapshotQuestion[];
  summaries: string[];
};

export type ClientSetupSnapshot = {
  id: string;
  name: string;
  description: string;
  updated: string;
  defaultVariant: string;
  variants: SnapshotVariant[];
  legacyConfigurations?: SnapshotVariant[];
};

// ── Primitive requirement helpers (payload.ts discipline) ────────────────

function invalid(): never {
  throw new ClientSetupError("invalid_input");
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function reqClosedObject(
  v: unknown,
  allowed: Set<string>,
): Record<string, unknown> {
  if (!isPlainObject(v)) invalid();
  for (const k of Object.keys(v)) {
    if (!allowed.has(k)) invalid();
  }
  return v;
}

function reqString(v: unknown): string {
  if (typeof v !== "string") invalid();
  return v;
}

function reqBool(v: unknown): boolean {
  if (typeof v !== "boolean") invalid();
  return v;
}

function optBool(v: unknown): boolean | undefined {
  if (v === undefined) return undefined;
  return reqBool(v);
}

function reqOne<T>(v: unknown, allowed: Set<T>): T {
  if (typeof v !== "string" || !allowed.has(v as T)) invalid();
  return v as T;
}

function reqStringArray(v: unknown, members?: readonly string[]): string[] {
  if (!Array.isArray(v)) invalid();
  return v.map((e) => {
    const s = reqString(e);
    if (members && !members.includes(s)) invalid();
    return s;
  });
}

function optStringArray(
  v: unknown,
  members?: readonly string[],
): string[] | undefined {
  if (v === undefined) return undefined;
  return reqStringArray(v, members);
}

/** Opaque per-variant section: must be a JSON container (object or array). */
function optContainer(v: unknown): unknown {
  if (v === undefined) return undefined;
  if (!isPlainObject(v) && !Array.isArray(v)) invalid();
  return v;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function reqDate(v: unknown): string {
  const s = reqString(v);
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(s))) invalid();
  return s;
}

// ── Section normalisers ──────────────────────────────────────────────────

function normalizeWidget(raw: unknown): SnapshotVariant["widgets"][number] {
  const o = reqClosedObject(raw, WIDGET_KEYS);
  return {
    id: reqString(o.id),
    name: reqString(o.name),
    category: reqString(o.category),
    source: reqString(o.source),
    summary: reqString(o.summary),
    size: reqOne(o.size, WIDGET_SIZES),
  };
}

function normalizeField(raw: unknown): SnapshotVariant["fields"][number] {
  const o = reqClosedObject(raw, FIELD_KEYS);
  const decimals = o.decimals;
  if (decimals !== undefined && ![0, 1, 2].includes(decimals as number))
    invalid();
  const summary = o.summary;
  if (
    summary !== undefined &&
    !["avg", "sum", "count", "none"].includes(summary as string)
  )
    invalid();
  return {
    id: reqString(o.id),
    unit: reqString(o.unit),
    ...(o.options === undefined ? {} : { options: reqStringArray(o.options) }),
    ...(decimals === undefined ? {} : { decimals: decimals as 0 | 1 | 2 }),
    ...(summary === undefined
      ? {}
      : { summary: summary as "avg" | "sum" | "count" | "none" }),
  };
}

function normalizeRoadmap(raw: unknown): SnapshotVariant["roadmap"][number] {
  const o = reqClosedObject(raw, ROADMAP_KEYS);
  return {
    source: reqString(o.source),
    calculation: reqString(o.calculation),
    comparison: reqBool(o.comparison),
  };
}

function normalizeQuestion(raw: unknown): SnapshotQuestion {
  const o = reqClosedObject(raw, QUESTION_KEYS);
  return {
    id: reqString(o.id),
    label: reqString(o.label),
    type: reqOne(o.type, QUESTION_TYPES),
    required: reqBool(o.required),
    options: reqString(o.options),
  };
}

function normalizeTraining(raw: unknown): SnapshotVariant["training"] {
  const o = reqClosedObject(raw, TRAINING_KEYS);
  const defaults = o.defaults;
  if (defaults !== undefined) {
    if (!isPlainObject(defaults)) invalid();
    for (const val of Object.values(defaults)) reqString(val);
  }
  return {
    ...(o.options === undefined ? {} : { options: optContainer(o.options) }),
    ...(o.defaults === undefined
      ? {}
      : { defaults: o.defaults as Record<string, string> }),
    fields: reqStringArray(o.fields),
    ...(o.logFields === undefined
      ? {}
      : { logFields: reqStringArray(o.logFields) }),
    ...(o.loadUnit === undefined
      ? {}
      : { loadUnit: reqOne(o.loadUnit, LOAD_UNITS) }),
    ...(o.exerciseInfo === undefined
      ? {}
      : { exerciseInfo: optContainer(o.exerciseInfo) }),
    ...(o.intensity === undefined
      ? {}
      : { intensity: optContainer(o.intensity) }),
    volume: reqBool(o.volume),
    breakdown: reqString(o.breakdown),
    presentation: reqString(o.presentation),
  };
}

function normalizeVariant(raw: unknown): SnapshotVariant {
  const o = reqClosedObject(raw, VARIANT_KEYS);
  return {
    id: reqString(o.id),
    name: reqString(o.name),
    nutrition: reqOne(o.nutrition, NUTRITION_MODES),
    ...(o.cycleTrackingEnabled === undefined
      ? {}
      : { cycleTrackingEnabled: reqBool(o.cycleTrackingEnabled) }),
    ...(o.trackerHighlights === undefined
      ? {}
      : { trackerHighlights: reqStringArray(o.trackerHighlights) }),
    views: reqStringArray(o.views, CORE_VIEWS),
    habits: reqBool(o.habits),
    widgets: (() => {
      if (!Array.isArray(o.widgets)) invalid();
      return o.widgets.map(normalizeWidget);
    })(),
    ...(o.dashboard === undefined
      ? {}
      : { dashboard: optContainer(o.dashboard) }),
    ...(o.athleteOverview === undefined
      ? {}
      : { athleteOverview: optContainer(o.athleteOverview) }),
    fields: (() => {
      if (!Array.isArray(o.fields)) invalid();
      return o.fields.map(normalizeField);
    })(),
    roadmap: (() => {
      if (!Array.isArray(o.roadmap)) invalid();
      return o.roadmap.map(normalizeRoadmap);
    })(),
    ...(o.roadmapPhases === undefined
      ? {}
      : { roadmapPhases: optBool(o.roadmapPhases) }),
    ...(o.phaseOptions === undefined
      ? {}
      : { phaseOptions: optStringArray(o.phaseOptions) }),
    ...(o.roadmapActivityTargets === undefined
      ? {}
      : { roadmapActivityTargets: optStringArray(o.roadmapActivityTargets) }),
    ...(o.timeline === undefined ? {} : { timeline: optContainer(o.timeline) }),
    ...(o.trackerLayout === undefined
      ? {}
      : { trackerLayout: optContainer(o.trackerLayout) }),
    training: normalizeTraining(o.training),
    questions: (() => {
      if (!Array.isArray(o.questions)) invalid();
      return o.questions.map(normalizeQuestion);
    })(),
    summaries: reqStringArray(o.summaries),
  };
}

/**
 * Strict closed validation + normalization of a pin snapshot. Unknown keys
 * at every level and any type violation fail closed with
 * `invalid_input`; the returned object carries only the closed key sets.
 * `variants` must be non-empty and contain `defaultVariant`.
 */
export function normalizeSnapshot(raw: unknown): ClientSetupSnapshot {
  const o = reqClosedObject(raw, TEMPLATE_KEYS);
  if (!Array.isArray(o.variants)) invalid();
  const variants = o.variants.map(normalizeVariant);
  const defaultVariant = reqString(o.defaultVariant);
  if (variants.length === 0 || !variants.some((v) => v.id === defaultVariant))
    invalid();
  return {
    id: reqString(o.id),
    name: reqString(o.name),
    description: reqString(o.description),
    updated: reqDate(o.updated),
    defaultVariant,
    variants,
    ...(o.legacyConfigurations === undefined
      ? {}
      : {
          legacyConfigurations: (() => {
            if (!Array.isArray(o.legacyConfigurations)) invalid();
            return o.legacyConfigurations.map(normalizeVariant);
          })(),
        }),
  };
}

// ── Seed construction ────────────────────────────────────────────────────

/** ParameterKind -> question type (closed map, card verbatim; no kind maps
 * to "Visual upload" - a definition-derived seed carries no photo
 * question). */
const KIND_TO_QUESTION_TYPE = {
  MEASUREMENT: "Numeric",
  TIME: "Numeric",
  DURATION: "Numeric",
  RATING: "Rating",
  LOCATION_RATING: "Rating",
  OPTION: "Choice",
  MULTI_CHOICE: "Choice",
  TEXT: "Long text",
  BLOOD_PRESSURE: "Short text",
  CONTEXT: "Short text",
} as const;

type DefinitionItem = {
  itemId: string;
  parameterId: string;
  required: boolean;
  order: number;
  sectionOrder: number;
};

type DefinitionParameter = {
  kind: string;
  label: string;
  options: { label: string }[];
};

/** Reads a frozen `coaching_template_version.definition` into the item
 * list plus parameter table the seed maps. Anything malformed fails
 * closed - a stored definition that does not parse is a data defect, not
 * a seedable input. */
function collectDefinition(raw: unknown): {
  title: string;
  items: DefinitionItem[];
  parameters: Map<string, DefinitionParameter>;
} {
  const def = reqClosedObject(
    raw,
    new Set(["title", "sections", "parameters"]),
  );
  const title = reqString(def.title);
  // A sparse synthetic definition may omit `parameters` entirely - it is
  // treated as an empty table. Items referencing a missing parameter still
  // fail closed at the question build.
  if (!Array.isArray(def.sections)) invalid();
  if (def.parameters !== undefined && !isPlainObject(def.parameters)) invalid();
  const items: DefinitionItem[] = [];
  for (const section of def.sections) {
    const sec = reqClosedObject(
      section,
      new Set(["sectionId", "label", "order", "items"]),
    );
    if (
      typeof sec.sectionId !== "string" ||
      typeof sec.order !== "number" ||
      !Number.isInteger(sec.order) ||
      !Array.isArray(sec.items)
    )
      invalid();
    for (const item of sec.items) {
      const it = reqClosedObject(
        item,
        new Set(["itemId", "parameterKey", "parameterId", "required", "order"]),
      );
      if (
        typeof it.itemId !== "string" ||
        typeof it.parameterId !== "string" ||
        typeof it.required !== "boolean" ||
        typeof it.order !== "number" ||
        !Number.isInteger(it.order)
      )
        invalid();
      items.push({
        itemId: it.itemId,
        parameterId: it.parameterId,
        required: it.required,
        order: it.order,
        sectionOrder: sec.order,
      });
    }
  }
  const parameters = new Map<string, DefinitionParameter>();
  for (const [paramId, rawParam] of Object.entries(def.parameters ?? {})) {
    if (!isPlainObject(rawParam)) invalid();
    const kind = rawParam.kind;
    if (typeof kind !== "string" || !Object.hasOwn(KIND_TO_QUESTION_TYPE, kind))
      invalid();
    const options = rawParam.options;
    if (options !== undefined && !Array.isArray(options)) invalid();
    parameters.set(paramId, {
      kind,
      label: reqString(rawParam.label),
      options: (options ?? []).map((opt) => {
        if (!isPlainObject(opt) || typeof opt.label !== "string") invalid();
        return { label: opt.label };
      }),
    });
  }
  return { title, items, parameters };
}

/**
 * Builds the seeded snapshot for a pin from its own pinned version row.
 * The returned value passes through `normalizeSnapshot` - full validation
 * on the exact value about to be persisted, same discipline as
 * `validateTransitionSummary` in the transition service.
 */
export function buildPinSnapshot(input: {
  templateId: string;
  definition: unknown;
  publishedAt: Date;
  templateDescription: string;
}): ClientSetupSnapshot {
  const { title, items, parameters } = collectDefinition(input.definition);
  const questions: SnapshotQuestion[] = items
    .slice()
    .sort((a, b) => a.sectionOrder - b.sectionOrder || a.order - b.order)
    .map((item) => {
      const param = parameters.get(item.parameterId);
      if (!param) invalid();
      const type =
        KIND_TO_QUESTION_TYPE[param.kind as keyof typeof KIND_TO_QUESTION_TYPE];
      return {
        id: item.itemId,
        label: param.label,
        type,
        required: item.required,
        options:
          param.kind === "OPTION" || param.kind === "MULTI_CHOICE"
            ? param.options.map((o) => o.label).join(", ")
            : "",
      };
    });
  const name = title;
  return normalizeSnapshot({
    id: input.templateId,
    name,
    description: input.templateDescription,
    updated: input.publishedAt.toISOString().slice(0, 10),
    defaultVariant: "default",
    variants: [
      {
        id: "default",
        name,
        nutrition: "Meal plan",
        cycleTrackingEnabled: false,
        views: [...CORE_VIEWS],
        habits: true,
        widgets: [],
        fields: [],
        roadmap: [],
        training: {
          fields: [],
          volume: false,
          breakdown: "",
          presentation: "Table",
        },
        questions,
        summaries: [],
      },
    ],
  });
}

/**
 * Fetches the pinned version row inside the caller's transaction and
 * returns the JSON value to persist on the pin create. Missing version
 * or malformed definition fails closed.
 */
export async function seedPinSnapshot(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  templateVersionId: string,
): Promise<Prisma.InputJsonValue> {
  const version = await tx.coachingTemplateVersion.findFirst({
    where: { id: templateVersionId, workspaceId },
    select: {
      templateId: true,
      definition: true,
      publishedAt: true,
      template: { select: { description: true } },
    },
  });
  if (!version) throw new ClientSetupError("invalid_input");
  return buildPinSnapshot({
    templateId: version.templateId,
    definition: version.definition,
    publishedAt: version.publishedAt,
    templateDescription: version.template.description,
  }) as unknown as Prisma.InputJsonValue;
}
