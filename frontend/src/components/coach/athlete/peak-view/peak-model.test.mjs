import assert from "node:assert/strict";
import test from "node:test";
import { displayWeek, scheduledSessions } from "../../../client-app/training-log/model";
import { todaySession } from "../../../client-app/mobile/data";
import { isCoachState, seedState } from "../../model";
import { trainingPlanAt, migrateCoachState } from "../../plans/domain";
import { emptyClientPlans } from "../../plans/types";
import { withTrackingText, withTrackingValue } from "../../tracking/data";
import { nutritionForDate } from "../timeline";
import { PEAK_DEMO_BLOCK_ID, adoptPeakDemo } from "./demo";
import {
  DEFAULT_DAY_TYPES,
  PEAK_DEFAULT_POSES,
  PEAK_SYMPTOM_MESSAGE,
  SHOW_DAY_LABEL,
  applyBlockTemplate,
  applyPeakLog,
  applySessionOverride,
  applySessionOverrides,
  blockDates,
  blockFor,
  blocksFor,
  checkInEvent,
  copyDay,
  copyPastBlock,
  copyWeek,
  createBlock,
  dayTypeFor,
  dayTypesFor,
  daysBetween,
  debriefDue,
  debriefPlacings,
  defaultDayTypes,
  defaultLayout,
  defaultPeakColumns,
  deviation,
  fillDown,
  lastBlockWithDebrief,
  layoutColumns,
  layoutForNewBlock,
  loggedSymptoms,
  logSlotsFor,
  markPeakSeen,
  missingPeakLogs,
  normalizePeakLayout,
  pasteDay,
  peakCheckInFor,
  peakColumnLabel,
  peakColumnsCatalog,
  prescriptionFor,
  removeBlock,
  resetDay,
  resizeBlock,
  resolveLayout,
  saveBlockTemplate,
  saveBlockTemplateToLibrary,
  saveDebrief,
  sessionOverrideFor,
  setCheckIn,
  setDayNutrition,
  setPeakCheckIn,
  setPeakCheckInDefaults,
  setPeakDay,
  shiftBlock,
  showDatesFor,
  symptomAlert,
  trackedValueFor,
  updatedByCoach,
  weekSummaries,
} from "./peak-model";

const TODAY = "2026-11-02";
const CLIENT = "client-007";
const BLOCK_ID = "block-peak";
const START = "2026-10-24";
const END = "2026-11-16";
const NOW = "2026-11-02T09:30:00.000Z";
const seeded = seedState(TODAY);

/** A clone without the demo block, so fixtures own their blocks. */
const cleanSeeded = () => {
  const state = structuredClone(seeded);
  delete state.peakBlocks;
  for (const client of state.clients) {
    delete client.peakSeen;
    const temporary = client.plans?.nutrition.temporary;
    if (temporary)
      client.plans.nutrition.temporary = temporary.filter(
        (candidate) => !candidate.id.startsWith("temp-nutrition-peak-"),
      );
  }
  return state;
};

const baseState = () =>
  createBlock(cleanSeeded(), {
    id: BLOCK_ID,
    clientId: CLIENT,
    startDate: START,
    endDate: END,
  });

const blockOf = (state) =>
  state.peakBlocks.find((block) => block.id === BLOCK_ID);

const writeDay = (state, date, patch) => ({
  ...state,
  peakBlocks: state.peakBlocks.map((block) =>
    block.id === BLOCK_ID
      ? {
          ...block,
          days: {
            ...block.days,
            [date]: { ...(block.days[date] ?? {}), ...patch },
          },
        }
      : block,
  ),
});

const withDayType = (state, date, dayTypeId) =>
  writeDay(state, date, { dayTypeId });

test("new keys are optional and an old workspace still loads", () => {
  const legacy = structuredClone(seeded);
  delete legacy.dayTypes;
  delete legacy.prescriptionColumns;
  delete legacy.peakBlocks;
  delete legacy.checkInMoves;
  delete legacy.preferences.peakLayout;
  assert.equal(isCoachState(legacy), true);

  const withPeak = baseState();
  assert.equal(isCoachState(withPeak), true);

  const withExtras = {
    ...withPeak,
    extras: [
      ...withPeak.extras,
      {
        id: "peak-extra",
        clientId: CLIENT,
        date: "2026-11-05",
        type: "Custom",
        note: "Peak check-in",
        form: "peak",
      },
    ],
    checkInMoves: [{ clientId: CLIENT, from: "2026-11-08", to: null }],
    dayTypes: [{ id: "custom-type", label: "Custom" }],
    prescriptionColumns: [
      {
        id: "pc-andr",
        label: "Andr.",
        unit: "mg",
        kind: "number",
        group: "training",
      },
    ],
  };
  assert.equal(isCoachState(withExtras), true);

  assert.equal(
    isCoachState({
      ...withPeak,
      extras: [{ ...withExtras.extras.at(-1), form: "nope" }],
    }),
    false,
  );
  const block = withPeak.peakBlocks[0];
  assert.equal(
    isCoachState({
      ...withPeak,
      peakBlocks: [{ ...block, endDate: "2026-10-01" }],
    }),
    false,
  );
  assert.equal(
    isCoachState({
      ...withPeak,
      peakBlocks: [{ ...block, days: "nope" }],
    }),
    false,
  );
});

test("default day types are stable and stored lists win", () => {
  const list = defaultDayTypes();
  assert.deepEqual(
    list.map((type) => type.label),
    [
      "Diet baseline",
      "Linear load",
      "Load / taper / hold",
      "Refeed",
      "Reverse",
      "Diet break",
    ],
  );
  assert.deepEqual(
    list.map((type) => type.id),
    DEFAULT_DAY_TYPES.map((type) => type.id),
  );
  const state = baseState();
  assert.equal(dayTypesFor(state)[0].label, "Diet baseline");
  const custom = { ...state, dayTypes: [{ id: "only", label: "Only" }] };
  assert.deepEqual(dayTypesFor(custom), [{ id: "only", label: "Only" }]);
});

test("blocksFor and blockFor resolve the latest overlapping block", () => {
  const state = baseState();
  const second = createBlock(state, {
    id: "block-later",
    clientId: CLIENT,
    startDate: "2026-11-10",
    endDate: "2026-11-20",
  });
  const blocks = blocksFor(second, CLIENT);
  assert.deepEqual(
    blocks.map((block) => block.id),
    [BLOCK_ID, "block-later"],
  );
  assert.equal(blockFor(second, CLIENT, "2026-11-05").id, BLOCK_ID);
  assert.equal(blockFor(second, CLIENT, "2026-11-12").id, "block-later");
  assert.equal(blockFor(second, CLIENT, "2026-11-25"), undefined);
  assert.equal(blockFor(second, "client-001", "2026-11-12"), undefined);
});

test("show day is derived from entries and cannot be replaced", () => {
  const state = withDayType(
    baseState(),
    "2026-11-14",
    DEFAULT_DAY_TYPES[0].id,
  );
  const block = blockOf(state);
  assert.ok(block.entryIds.length > 0);
  assert.deepEqual([...showDatesFor(state, block)], ["2026-11-14"]);
  const prescription = prescriptionFor(state, CLIENT, "2026-11-14");
  assert.equal(prescription.dayType.label, SHOW_DAY_LABEL);
  assert.equal(prescription.dayType.showDay, true);
  const regular = prescriptionFor(state, CLIENT, "2026-11-13");
  assert.equal(regular.dayType.label, undefined);
  assert.equal(regular.dayType.showDay, false);
});

test("prescriptionFor falls back to the normal plan per field", () => {
  const state = baseState();
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  const nutrition = nutritionForDate(client, "2026-11-03");
  const prescription = prescriptionFor(state, CLIENT, "2026-11-03");
  assert.equal(prescription.nutrition.carbs.source, "plan");
  assert.ok((prescription.nutrition.carbs.value ?? 0) > 0);
  assert.equal(prescription.nutrition.label, nutrition.label);
  assert.equal(prescription.salt.source, "none");
  assert.equal(prescription.water.source, "none");
  assert.equal(prescription.posing.source, "none");
  assert.equal(prescription.nutrition.calories.source, "plan");

  const steps = prescriptionFor(state, CLIENT, "2026-11-03").steps;
  assert.equal(steps.source, "plan");
  assert.equal(steps.value, 9000);
  const cardio = prescriptionFor(state, CLIENT, "2026-11-03").cardio;
  assert.equal(cardio.source, "plan");
  assert.equal(cardio.value, 20);

  const dates = blockDates(blockOf(state));
  const sessionDate = dates.find(
    (date) => prescriptionFor(state, CLIENT, date).session.source === "plan",
  );
  assert.ok(sessionDate);
  const session = prescriptionFor(state, CLIENT, sessionDate).session;
  assert.ok(session.value.sessionId);
  assert.ok(session.value.label);
});

test("block overrides win per field and keep their sources", () => {
  const state = {
    ...writeDay(baseState(), "2026-11-05", {
      salt: 14,
      water: { liters: 6, toThirst: false },
      training: { rest: true, intensity: "pump" },
      cardioMinutes: 0,
      steps: 7000,
      posingMinutes: 25,
      peel: true,
      shave: false,
      travel: "Train to Koblenz 9:30",
      custom: { "pc-andr": 5 },
      coachNote: "Hold the plan",
      athleteNote: "Travel day",
      updatedAt: NOW,
    }),
    prescriptionColumns: [
      {
        id: "pc-andr",
        label: "Andr.",
        unit: "mg",
        kind: "number",
        group: "training",
      },
    ],
  };
  const prescription = prescriptionFor(state, CLIENT, "2026-11-05");
  assert.deepEqual(prescription.salt, { value: 14, source: "block" });
  assert.deepEqual(prescription.water.value, {
    liters: 6,
    toThirst: false,
  });
  assert.equal(prescription.water.source, "block");
  assert.equal(prescription.session.source, "block");
  assert.equal(prescription.session.value.rest, true);
  assert.equal(prescription.session.value.intensity, "pump");
  assert.deepEqual(prescription.intensity, { value: "pump", source: "block" });
  assert.deepEqual(prescription.cardio, { value: 0, source: "block" });
  assert.deepEqual(prescription.steps, { value: 7000, source: "block" });
  assert.deepEqual(prescription.posing, { value: 25, source: "block" });
  assert.deepEqual(prescription.peel, { value: true, source: "block" });
  assert.deepEqual(prescription.shave, { value: false, source: "block" });
  assert.deepEqual(prescription.travel, {
    value: "Train to Koblenz 9:30",
    source: "block",
  });
  assert.deepEqual(prescription.custom["pc-andr"], {
    value: 5,
    source: "block",
  });
  assert.equal(prescription.coachNote, "Hold the plan");
  assert.equal(prescription.athleteNote, "Travel day");
  assert.equal(prescription.updatedAt, NOW);
});

test("session overrides rest, name a session or a custom label for one date", () => {
  const state = baseState();
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  const plan = trainingPlanAt(client.plans.training, "2026-11-03");
  const week = displayWeek(plan, "2026-11-03");
  const items = scheduledSessions(plan, week);
  const target = items[0];
  assert.ok(target);

  const rest = writeDay(state, target.date, { training: { rest: true } });
  assert.equal(sessionOverrideFor(rest, CLIENT, target.date).kind, "rest");
  const rested = applySessionOverrides(
    items,
    plan,
    (date) => sessionOverrideFor(rest, CLIENT, date),
  );
  assert.equal(
    rested.some((item) => item.date === target.date),
    false,
  );
  assert.equal(
    rested.filter((item) => item.date !== target.date).length,
    items.filter((item) => item.date !== target.date).length,
  );

  const named = writeDay(state, target.date, {
    training: { sessionId: target.session.id },
  });
  const applied = applySessionOverride(
    items,
    plan,
    sessionOverrideFor(named, CLIENT, target.date),
    target.date,
  );
  const sessionItem = applied.find((item) => item.date === target.date);
  assert.equal(sessionItem.session.id, target.session.id);
  assert.equal(sessionItem.session.name, target.session.name);

  const custom = writeDay(state, target.date, {
    training: { label: "Posing practice" },
  });
  assert.deepEqual(sessionOverrideFor(custom, CLIENT, target.date), {
    kind: "custom",
    label: "Posing practice",
  });
  const customItems = applySessionOverride(
    items,
    plan,
    sessionOverrideFor(custom, CLIENT, target.date),
    target.date,
  );
  const customItem = customItems.find((item) => item.date === target.date);
  assert.equal(customItem.session.name, "Posing practice");
  assert.deepEqual(customItem.session.exercises, []);
  assert.equal(
    sessionOverrideFor(state, CLIENT, target.date).kind,
    "none",
  );
});

test("the athlete app's today session follows the block override", () => {
  const client = baseState().clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  const rested = writeDay(baseState(), TODAY, { training: { rest: true } });
  const restToday = todaySession(rested, client, TODAY);
  assert.equal(restToday.item, undefined);
  assert.equal(restToday.status, undefined);

  const custom = writeDay(baseState(), TODAY, {
    training: { label: "Posing practice" },
  });
  const customToday = todaySession(custom, client, TODAY);
  assert.equal(customToday.item.session.name, "Posing practice");
  assert.deepEqual(customToday.item.session.exercises, []);
});

test("setDayNutrition writes one-day temporary plans only when different", () => {
  const state = withDayType(
    baseState(),
    "2026-11-04",
    DEFAULT_DAY_TYPES[1].id,
  );
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  const normal = prescriptionFor(state, CLIENT, "2026-11-04").nutrition;
  const plan = nutritionForDate(client, "2026-11-04").plan;
  assert.ok(plan && "variants" in plan);
  const chosen = plan.variants.find(
    (variant) => variant.id !== normal.optionId,
  );
  assert.ok(chosen);

  const next = setDayNutrition(
    state,
    CLIENT,
    "2026-11-04",
    { kind: "variant", optionId: chosen.id },
    NOW,
  );
  const nextBlock = blockOf(next);
  const day = nextBlock.days["2026-11-04"];
  assert.ok(day.temporaryNutritionId);
  const nextClient = next.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  const temporary = nextClient.plans.nutrition.temporary.find(
    (candidate) => candidate.id === day.temporaryNutritionId,
  );
  assert.ok(temporary);
  assert.equal(temporary.kind, "custom");
  assert.equal(temporary.label, "Peak · Linear load");
  assert.equal(temporary.startDate, "2026-11-04");
  assert.equal(temporary.endDate, "2026-11-04");
  const prescription = prescriptionFor(next, CLIENT, "2026-11-04");
  assert.equal(prescription.nutrition.carbs.source, "block");
  assert.equal(prescription.nutrition.label, temporary.plan.variants[0].label);

  const backToNormal = setDayNutrition(
    next,
    CLIENT,
    "2026-11-04",
    { kind: "variant", optionId: normal.optionId },
    "2026-11-02T10:00:00.000Z",
  );
  assert.equal(blockOf(backToNormal).days["2026-11-04"].temporaryNutritionId, undefined);
  assert.equal(
    backToNormal.clients
      .find((candidate) => candidate.id === CLIENT)
      .plans.nutrition.temporary.some(
        (candidate) => candidate.id === temporary.id,
      ),
    false,
  );
  // Day type and the updated stamp survive; the nutrition override does not.
  assert.equal(
    blockOf(backToNormal).days["2026-11-04"].dayTypeId,
    DEFAULT_DAY_TYPES[1].id,
  );

  const reset = setDayNutrition(
    next,
    CLIENT,
    "2026-11-04",
    { kind: "normal" },
    NOW,
  );
  assert.equal(blockOf(reset).days["2026-11-04"].temporaryNutritionId, undefined);
});

test("IIFYM macros derive kcal and reset when equal to the plan", () => {
  const iifymClientId = "client-005";
  const plans = emptyClientPlans();
  plans.nutrition.iifym = {
    history: [],
    active: {
      id: "iifym-version",
      activatedAt: "2026-10-01T00:00:00.000Z",
      content: {
        id: "iifym-plan",
        clientId: iifymClientId,
        name: "IIFYM",
        startDate: "2026-10-01",
        options: [
          {
            id: "training-day",
            label: "Training day",
            targets: {
              style: "macros",
              protein: { kind: "fixed", value: 140 },
              carbs: { kind: "fixed", value: 200 },
              fat: { kind: "fixed", value: 50 },
            },
          },
        ],
        schedule: { mode: "manual", selectedVariantId: "training-day" },
      },
    },
  };
  const state = createBlock(
    {
      ...cleanSeeded(),
      clients: seeded.clients.map((client) =>
        client.id === iifymClientId ? { ...client, plans } : client,
      ),
    },
    {
      id: "block-iifym",
      clientId: iifymClientId,
      startDate: "2026-11-01",
      endDate: "2026-11-05",
    },
  );
  const next = setDayNutrition(
    state,
    iifymClientId,
    "2026-11-03",
    { kind: "macros", protein: 180, carbs: 300, fat: 60 },
    NOW,
  );
  const block = next.peakBlocks.find(
    (candidate) => candidate.id === "block-iifym",
  );
  const client = next.clients.find(
    (candidate) => candidate.id === iifymClientId,
  );
  const temporary = client.plans.nutrition.temporary.find(
    (candidate) => candidate.id === block.days["2026-11-03"].temporaryNutritionId,
  );
  assert.ok(temporary);
  assert.equal(temporary.source, "iifym");
  const option = temporary.plan.options[0];
  assert.equal(option.targets.calories.value, 180 * 4 + 300 * 4 + 60 * 9);
  assert.equal(option.targets.carbs.value, 300);
  const prescription = prescriptionFor(next, iifymClientId, "2026-11-03");
  assert.deepEqual(prescription.nutrition.carbs, {
    value: 300,
    source: "block",
  });
  assert.equal(prescription.nutrition.calories.value, 2460);

  const same = setDayNutrition(
    next,
    iifymClientId,
    "2026-11-03",
    { kind: "macros", protein: 140, carbs: 200, fat: 50 },
    "2026-11-02T10:00:00.000Z",
  );
  const sameBlock = same.peakBlocks.find(
    (candidate) => candidate.id === "block-iifym",
  );
  assert.equal(
    sameBlock.days["2026-11-03"]?.temporaryNutritionId,
    undefined,
  );
});

test("default layout follows the sheet and saltUnit switches the salt column", () => {
  const layout = defaultLayout();
  assert.deepEqual(
    layout.groups.map((group) => group.label),
    [
      "Bodyweight",
      "Nutrition",
      "Electrolytes",
      "Training",
      "Expenditure",
      "More",
    ],
  );
  const columnIds = layout.groups.flatMap((group) => group.columnIds);
  assert.ok(columnIds.includes("weight"));
  assert.ok(columnIds.includes("weight-pm"));
  assert.ok(columnIds.includes("salt"));
  assert.ok(columnIds.includes("water"));
  assert.ok(columnIds.includes("symptoms"));
  for (const off of ["look", "posing", "photos", "calories", "check-in"])
    assert.equal(columnIds.includes(off), false, off);

  const grams = defaultPeakColumns();
  assert.equal(grams.salt.unit, "g");
  assert.deepEqual(grams.salt.source, { builtIn: "salt" });
  assert.equal(grams.salt.decimals, 1);
  const sodium = defaultPeakColumns("mg-sodium");
  assert.equal(sodium.salt.unit, "mg");
  assert.equal(sodium.salt.decimals, 0);
  assert.equal(grams["weight-pm"].log, "evening");
  assert.equal(grams.symptoms.log, "evening");
});

test("resolveLayout uses block, template, coach default, then the sheet", () => {
  const block = { groups: [{ id: "b", label: "Block", columnIds: ["weight"] }] };
  const template = {
    groups: [{ id: "t", label: "Template", columnIds: ["carbs"] }],
  };
  const preference = {
    groups: [{ id: "p", label: "Preference", columnIds: ["water"] }],
  };
  assert.equal(resolveLayout(block, template, preference).groups[0].id, "b");
  assert.equal(resolveLayout(undefined, template, preference).groups[0].id, "t");
  assert.equal(resolveLayout(undefined, undefined, preference).groups[0].id, "p");
  assert.equal(resolveLayout().groups[0].id, "peak-group-bodyweight");
  assert.equal(normalizePeakLayout({ groups: "nope" }), undefined);
  assert.deepEqual(
    normalizePeakLayout({
      groups: [
        { id: "ok", label: "Ok", columnIds: ["weight"], collapsed: true },
        { id: 2, label: "Bad", columnIds: [] },
      ],
    }),
    {
      groups: [
        { id: "ok", label: "Ok", columnIds: ["weight"], collapsed: true },
      ],
    },
  );
});

test("layoutForNewBlock prefers copy, snapshot, library template, preference, then default", () => {
  const state = baseState();
  const assignedClient = state.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  const assignment = assignedClient.assignment;
  assert.ok(assignment);
  const layouts = {
    copied: { groups: [{ id: "copied", label: "Copied", columnIds: ["weight"] }] },
    snapshot: { groups: [{ id: "snapshot", label: "Snapshot", columnIds: ["carbs"] }] },
    library: { groups: [{ id: "library", label: "Library", columnIds: ["water"] }] },
    preference: { groups: [{ id: "preference", label: "Preference", columnIds: ["steps"] }] },
  };
  const build = ({ snapshot, library, preference, removeTemplate }) => {
    const next = structuredClone(state);
    const client = next.clients.find((candidate) => candidate.id === CLIENT);
    const current = client.assignment;
    const snapshotVariant = current.snapshot.variants.find(
      (variant) => variant.id === current.variantId,
    );
    const libraryTemplate = next.templates.find(
      (template) => template.id === current.templateId,
    );
    const libraryVariant = libraryTemplate?.variants.find(
      (variant) => variant.id === current.variantId,
    );
    assert.ok(snapshotVariant);
    assert.ok(libraryTemplate);
    assert.ok(libraryVariant);
    if (snapshot) snapshotVariant.peakLayout = structuredClone(snapshot);
    else delete snapshotVariant.peakLayout;
    if (library) libraryVariant.peakLayout = structuredClone(library);
    else delete libraryVariant.peakLayout;
    if (preference)
      next.preferences.peakLayout = structuredClone(preference);
    else delete next.preferences.peakLayout;
    if (removeTemplate)
      next.templates = next.templates.filter(
        (template) => template.id !== current.templateId,
      );
    return {
      state: next,
      client: next.clients.find((candidate) => candidate.id === CLIENT),
    };
  };
  const first = (built, copied) =>
    layoutForNewBlock(built.state, built.client, copied).groups[0].id;

  const both = build({
    snapshot: layouts.snapshot,
    library: layouts.library,
    preference: layouts.preference,
  });
  // The athlete's own setup snapshot wins over the library template.
  assert.equal(first(both), "snapshot");
  // A copied block's layout comes before both.
  assert.equal(first(both, layouts.copied), "copied");

  const libraryOnly = build({
    library: layouts.library,
    preference: layouts.preference,
  });
  assert.equal(first(libraryOnly), "library");

  const preferenceOnly = build({ preference: layouts.preference });
  assert.equal(first(preferenceOnly), "preference");

  assert.equal(first(build({})), "peak-group-bodyweight");

  // An assigned template that no longer exists falls back safely.
  const deleted = build({
    snapshot: layouts.snapshot,
    library: layouts.library,
    preference: layouts.preference,
    removeTemplate: true,
  });
  assert.equal(first(deleted), "snapshot");
  const deletedWithoutSnapshot = build({
    library: layouts.library,
    preference: layouts.preference,
    removeTemplate: true,
  });
  assert.equal(first(deletedWithoutSnapshot), "preference");
});

test("deviation marks only values beyond the tolerance", () => {
  assert.equal(deviation(200, 221)?.beyond, true);
  assert.equal(deviation(200, 220)?.beyond, false);
  assert.equal(deviation(200, 219)?.beyond, false);
  assert.equal(deviation(200, 219)?.percent, 9.5);
  assert.equal(deviation(undefined, 10), undefined);
  assert.deepEqual(deviation(0, 0), { delta: 0, percent: 0, beyond: false });
  assert.equal(deviation(0, 2)?.beyond, true);
});

test("trackedValueFor maps Peak columns to client.tracking", () => {
  const state = baseState();
  const block = blockOf(state);
  const date = "2026-11-01";
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  assert.equal(
    typeof trackedValueFor(client, block, date, "weight"),
    "number",
  );
  assert.equal(
    typeof trackedValueFor(client, block, date, "carbs"),
    "number",
  );
  assert.equal(
    typeof trackedValueFor(client, block, date, "salt"),
    "number",
  );
  assert.equal(
    typeof trackedValueFor(client, block, date, "weight-pm"),
    "number",
  );

  const ticked = blockOf(
    writeDay(state, date, { peelDone: true, shaveDone: false }),
  );
  assert.equal(trackedValueFor(client, ticked, date, "peel"), true);
  assert.equal(trackedValueFor(client, ticked, date, "shave"), false);

  const sodium = {
    ...ticked,
    saltUnit: "mg-sodium",
    columns: defaultPeakColumns("mg-sodium"),
  };
  const withSodium = withTrackingValue(client, date, "sodium-intake", 2400);
  assert.equal(trackedValueFor(withSodium, sodium, date, "salt"), 2400);

  const custom = {
    ...sodium,
    columns: {
      ...sodium.columns,
      "pc-andr": {
        source: { prescriptionColumnId: "pc-andr" },
        side: "prescribed",
      },
    },
  };
  assert.equal(trackedValueFor(client, custom, date, "pc-andr"), undefined);
  assert.equal(trackedValueFor(client, custom, date, "missing"), undefined);
});

test("setPeakDay writes fields, stamps updatedAt and removes empty days", () => {
  const state = baseState();
  const written = setPeakDay(
    state,
    CLIENT,
    "2026-11-05",
    { salt: 13, travel: "Hotel check-in" },
    NOW,
  );
  const day = blockOf(written).days["2026-11-05"];
  assert.equal(day.salt, 13);
  assert.equal(day.travel, "Hotel check-in");
  assert.equal(day.updatedAt, NOW);

  const cleared = setPeakDay(
    written,
    CLIENT,
    "2026-11-05",
    { salt: undefined, travel: undefined },
    "2026-11-02T10:00:00.000Z",
  );
  assert.equal(blockOf(cleared).days["2026-11-05"], undefined);

  assert.equal(
    setPeakDay(state, "client-001", "2026-11-05", { salt: 3 }, NOW),
    state,
  );
});

test("weekSummaries average, change and count per configured column", () => {
  const block = blockOf(baseState());
  const dates = blockDates(block);
  const weights = Object.fromEntries(
    dates.map((date, index) => [date, 70 - index * 0.1]),
  );
  const carbs = Object.fromEntries(dates.map((date) => [date, 200]));
  const summaries = weekSummaries(block, (date, columnId) => {
    if (columnId === "weight") return weights[date];
    if (columnId === "carbs") return carbs[date];
    if (columnId === "peel") return date === dates[0] ? 1 : undefined;
    return undefined;
  });
  assert.ok(summaries.length >= 3);
  const first = summaries[0];
  const second = summaries[1];
  const weight = first.columns.find((column) => column.columnId === "weight");
  assert.equal(weight.summary, "avg");
  assert.equal(weight.value, 70);
  const secondWeight = second.columns.find(
    (column) => column.columnId === "weight",
  );
  assert.equal(secondWeight.previous, 70);
  assert.ok(secondWeight.change < 0);
  const carb = second.columns.find((column) => column.columnId === "carbs");
  assert.equal(carb.value, 200);
  const peel = first.columns.find((column) => column.columnId === "peel");
  assert.equal(peel.summary, "count");
  assert.equal(peel.value, 1);
});

test("copy, paste and fillDown move whole-day prescriptions", () => {
  const state = {
    ...withDayType(baseState(), "2026-11-03", DEFAULT_DAY_TYPES[1].id),
    prescriptionColumns: [
      {
        id: "pc-andr",
        label: "Andr.",
        unit: "mg",
        kind: "number",
        group: "training",
      },
    ],
  };
  const source = writeDay(withDayType(state, "2026-11-03", DEFAULT_DAY_TYPES[1].id), "2026-11-03", {
    salt: 12,
    coachNote: "Load day",
    custom: { "pc-andr": 5 },
  });
  const client = source.clients.find((candidate) => candidate.id === CLIENT);
  const plan = nutritionForDate(client, "2026-11-03").plan;
  const normal = prescriptionFor(source, CLIENT, "2026-11-03").nutrition;
  const chosen = plan.variants.find((variant) => variant.id !== normal.optionId);
  const withNutrition = setDayNutrition(
    source,
    CLIENT,
    "2026-11-03",
    { kind: "variant", optionId: chosen.id },
    NOW,
  );
  const copied = copyDay(withNutrition, CLIENT, "2026-11-03");
  assert.ok(copied);
  const targetDates = ["2026-11-05", "2026-11-06", "2026-11-07"].filter(
    (date) =>
      prescriptionFor(source, CLIENT, date).nutrition.optionId !== chosen.id,
  );
  assert.equal(targetDates.length >= 2, true);
  const pasted = pasteDay(
    withNutrition,
    CLIENT,
    targetDates[0],
    copied,
    "2026-11-02T10:00:00.000Z",
  );
  const day = blockOf(pasted).days[targetDates[0]];
  assert.equal(day.salt, 12);
  assert.equal(day.coachNote, "Load day");
  assert.equal(day.dayTypeId, DEFAULT_DAY_TYPES[1].id);
  assert.deepEqual(day.custom, { "pc-andr": 5 });
  assert.ok(day.temporaryNutritionId);
  assert.equal(
    prescriptionFor(pasted, CLIENT, targetDates[0]).nutrition.carbs.source,
    "block",
  );

  const filled = fillDown(
    withNutrition,
    CLIENT,
    "2026-11-03",
    ["2026-11-03", ...targetDates.slice(0, 2)],
    NOW,
  );
  assert.equal(blockOf(filled).days[targetDates[0]].salt, 12);
  assert.equal(blockOf(filled).days[targetDates[1]].salt, 12);
  assert.ok(blockOf(filled).days[targetDates[1]].temporaryNutritionId);
});

test("copyWeek, shiftBlock, resizeBlock and resetDay keep plans consistent", () => {
  const state = withDayType(
    writeDay(baseState(), "2026-11-03", { salt: 11 }),
    "2026-11-03",
    DEFAULT_DAY_TYPES[1].id,
  );
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  const normal = prescriptionFor(state, CLIENT, "2026-11-03").nutrition;
  const sourcePlan = nutritionForDate(client, "2026-11-03").plan;
  const chosen = sourcePlan.variants.find(
    (variant) => variant.id !== normal.optionId,
  );
  const withNutrition = setDayNutrition(
    state,
    CLIENT,
    "2026-11-03",
    { kind: "variant", optionId: chosen.id },
    NOW,
  );
  const weekCopied = copyWeek(
    withNutrition,
    CLIENT,
    "2026-11-02",
    "2026-11-09",
    "2026-11-02T10:00:00.000Z",
  );
  assert.equal(blockOf(weekCopied).days["2026-11-10"].salt, 11);
  assert.ok(blockOf(weekCopied).days["2026-11-10"].temporaryNutritionId);

  const shifted = shiftBlock(
    withNutrition,
    BLOCK_ID,
    2,
    "2026-11-02T11:00:00.000Z",
  );
  const shiftedBlock = blockOf(shifted);
  assert.equal(shiftedBlock.startDate, "2026-10-26");
  assert.equal(shiftedBlock.endDate, "2026-11-18");
  assert.equal(shiftedBlock.days["2026-11-03"], undefined);
  const movedDay = shiftedBlock.days["2026-11-05"];
  assert.equal(movedDay.salt, 11);
  const shiftedClient = shifted.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  const movedTemporary = shiftedClient.plans.nutrition.temporary.find(
    (candidate) => candidate.id === movedDay.temporaryNutritionId,
  );
  assert.equal(movedTemporary.startDate, "2026-11-05");
  assert.equal(movedTemporary.endDate, "2026-11-05");

  const resized = resizeBlock(
    withNutrition,
    BLOCK_ID,
    START,
    "2026-11-01",
  );
  const resizedBlock = blockOf(resized);
  assert.equal(resizedBlock.endDate, "2026-11-01");
  assert.equal(resizedBlock.days["2026-11-03"], undefined);
  const resizedClient = resized.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  const droppedTempId =
    withNutrition.peakBlocks.find((block) => block.id === BLOCK_ID).days[
      "2026-11-03"
    ].temporaryNutritionId;
  assert.equal(
    resizedClient.plans.nutrition.temporary.some(
      (candidate) => candidate.id === droppedTempId,
    ),
    false,
  );

  const reset = resetDay(
    withNutrition,
    CLIENT,
    "2026-11-03",
    "2026-11-02T12:00:00.000Z",
  );
  const resetDayValue = blockOf(reset).days["2026-11-03"];
  assert.equal(resetDayValue.salt, undefined);
  assert.equal(resetDayValue.temporaryNutritionId, undefined);

  const removed = removeBlock(withNutrition, BLOCK_ID);
  assert.equal(blockOf(removed), undefined);
  assert.equal(
    removed.clients
      .find((candidate) => candidate.id === CLIENT)
      .plans.nutrition.temporary.some(
        (candidate) => candidate.id === withNutrition.peakBlocks[0].days["2026-11-03"].temporaryNutritionId,
      ),
    false,
  );
});

test("copyPastBlock aligns show days and owns copies of its temporary plans", () => {
  const state = writeDay(baseState(), "2026-11-13", {
    salt: 14,
    water: { liters: 5 },
  });
  const client = withDaysNutrition(state);
  const source = client.peakBlocks.find((block) => block.id === BLOCK_ID);
  const targetShow = "2026-12-05";
  const withTargetShow = {
    ...client,
    competitions: [
      ...client.competitions,
      { id: "show-copy", name: "Winter Showcase", date: targetShow },
    ],
    competitionEntries: [
      ...client.competitionEntries,
      {
        id: "entry-copy",
        competitionId: "show-copy",
        clientId: CLIENT,
        divisions: ["bikini"],
        status: "planned",
      },
    ],
  };
  const copied = copyPastBlock(
    withTargetShow,
    CLIENT,
    BLOCK_ID,
    targetShow,
    NOW,
  );
  const newBlock = copied.peakBlocks.find(
    (block) => block.id === "peak-block-copy-block-peak-2026-12-05",
  );
  assert.ok(newBlock);
  const offset = daysBetween("2026-11-14", targetShow);
  assert.equal(newBlock.startDate, "2026-11-14");
  assert.equal(newBlock.endDate, "2026-12-07");
  assert.equal(daysBetween(source.startDate, newBlock.startDate), offset);
  assert.deepEqual([...showDatesFor(copied, newBlock)], [targetShow]);
  const copiedDay = newBlock.days["2026-12-04"];
  assert.equal(copiedDay.salt, 14);
  assert.deepEqual(copiedDay.water, { liters: 5 });
  const sourceTempId = source.days["2026-11-13"].temporaryNutritionId;
  const copiedTempId = newBlock.days["2026-12-04"].temporaryNutritionId;
  assert.ok(sourceTempId);
  assert.ok(copiedTempId);
  assert.notEqual(copiedTempId, sourceTempId);
  const clientAfter = copied.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  assert.ok(
    clientAfter.plans.nutrition.temporary.some(
      (candidate) => candidate.id === sourceTempId,
    ),
  );
  assert.ok(
    clientAfter.plans.nutrition.temporary.some(
      (candidate) => candidate.id === copiedTempId,
    ),
  );
});

/** Add a nutrition override on 13 Nov so copyPastBlock has a temporary to copy. */
function withDaysNutrition(state) {
  const client = state.clients.find((candidate) => candidate.id === CLIENT);
  const normal = prescriptionFor(state, CLIENT, "2026-11-13").nutrition;
  const plan = nutritionForDate(client, "2026-11-13").plan;
  const chosen = plan.variants.find((variant) => variant.id !== normal.optionId);
  return setDayNutrition(
    state,
    CLIENT,
    "2026-11-13",
    { kind: "variant", optionId: chosen.id },
    NOW,
  );
}

test("setCheckIn adds an Extra, removes it, and skips recurring occurrences", () => {
  const state = baseState();
  const recurringDate = "2026-11-08"; // Amara's weekly check-in day (Sunday)
  assert.equal(
    checkInEvent(state, CLIENT, recurringDate)?.origin,
    "Recurring",
  );

  const ticked = setCheckIn(state, CLIENT, "2026-11-05", true);
  const extra = ticked.extras.find(
    (candidate) =>
      candidate.clientId === CLIENT && candidate.date === "2026-11-05",
  );
  assert.equal(extra.type, "Custom");
  assert.equal(extra.note, "Peak check-in");
  assert.equal(extra.form, "peak");
  assert.equal(checkInEvent(ticked, CLIENT, "2026-11-05").status, "Scheduled");

  const unticked = setCheckIn(ticked, CLIENT, "2026-11-05", false);
  assert.equal(
    unticked.extras.some(
      (candidate) =>
        candidate.clientId === CLIENT && candidate.date === "2026-11-05",
    ),
    false,
  );

  const skipped = setCheckIn(state, CLIENT, recurringDate, false);
  assert.deepEqual(skipped.checkInMoves, [
    { clientId: CLIENT, from: recurringDate, to: null },
  ]);
  assert.equal(checkInEvent(skipped, CLIENT, recurringDate), undefined);

  const restored = setCheckIn(skipped, CLIENT, recurringDate, true);
  assert.deepEqual(restored.checkInMoves, []);
  assert.equal(checkInEvent(restored, CLIENT, recurringDate).origin, "Recurring");

  const untouched = setCheckIn(state, CLIENT, "2026-11-06", false);
  assert.equal(untouched, state);
});

test("eventsBetween drops a recurring occurrence with a to:null move", () => {
  const state = baseState();
  const date = "2026-11-15"; // Sunday
  const before = checkInEvent(state, CLIENT, date);
  assert.equal(before.origin, "Recurring");
  const skipped = {
    ...state,
    checkInMoves: [{ clientId: CLIENT, from: date, to: null }],
  };
  assert.equal(checkInEvent(skipped, CLIENT, date), undefined);
  // Another athlete's move and a move to a date do not skip it.
  assert.equal(
    checkInEvent(
      {
        ...state,
        checkInMoves: [{ clientId: "client-001", from: date, to: null }],
      },
      CLIENT,
      date,
    ).origin,
    "Recurring",
  );
  assert.equal(
    checkInEvent(
      {
        ...state,
        checkInMoves: [{ clientId: CLIENT, from: date, to: "2026-11-16" }],
      },
      CLIENT,
      date,
    ).origin,
    "Recurring",
  );
  assert.equal(dayTypeFor(state, blockOf(state), "2026-11-14", undefined).label, SHOW_DAY_LABEL);
});

test("peak demo is relative to today, deterministic and runs once", () => {
  const state = seedState(TODAY);
  const block = state.peakBlocks.find(
    (candidate) => candidate.id === PEAK_DEMO_BLOCK_ID,
  );
  assert.ok(block);
  assert.equal(block.clientId, CLIENT);
  assert.equal(block.startDate, "2026-10-24");
  assert.equal(block.endDate, "2026-11-16");
  assert.equal(block.seasonId, "demo-season-current");
  assert.deepEqual([...showDatesFor(state, block)], ["2026-11-14"]);
  assert.equal(state.prescriptionColumns, undefined);
  assert.equal(
    state.dayTypes.some(
      (type) => type.id === DEFAULT_DAY_TYPES[0].id,
    ),
    true,
  );

  const dayType = (date) =>
    block.days[date]?.dayTypeId === undefined
      ? undefined
      : state.dayTypes.find(
          (type) => type.id === block.days[date].dayTypeId,
        )?.label;
  assert.equal(dayType("2026-10-24"), "Diet baseline");
  assert.equal(dayType("2026-10-30"), "Diet baseline");
  assert.equal(dayType("2026-10-31"), "Linear load");
  assert.equal(dayType("2026-11-03"), "Linear load");
  assert.equal(dayType("2026-11-04"), "Load / taper / hold");
  assert.equal(dayType("2026-11-13"), "Load / taper / hold");
  assert.equal(dayType("2026-11-14"), undefined);
  assert.equal(dayType("2026-11-15"), "Reverse");
  assert.equal(
    prescriptionFor(state, CLIENT, "2026-11-14").dayType.label,
    SHOW_DAY_LABEL,
  );

  // Salt and water on the last three prep days; peel/shave two days before.
  for (const date of ["2026-11-11", "2026-11-12", "2026-11-13"]) {
    assert.equal(typeof block.days[date].salt, "number", date);
    assert.equal(typeof block.days[date].water?.liters, "number", date);
  }
  assert.equal(block.days["2026-11-12"].peel, true);
  assert.equal(block.days["2026-11-12"].shave, true);
  // Pump, travel and the coach note the day before.
  assert.equal(block.days["2026-11-13"].training?.label, "Upper pump");
  assert.equal(block.days["2026-11-13"].training?.intensity, "pump");
  assert.equal(block.days["2026-11-13"].travel, "Train to Koblenz 9:30");
  assert.ok(block.days["2026-11-13"].coachNote);
  assert.equal(block.days["2026-11-14"].training?.rest, true);
  assert.equal(block.days["2026-11-12"].cardioMinutes, 0);
  assert.equal(block.days["2026-11-13"].cardioMinutes, 0);

  // Higher carbs on at least one load day; the rest keep the normal plan.
  const loadDays = ["2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03"];
  assert.ok(
    loadDays.some(
      (date) =>
        prescriptionFor(state, CLIENT, date).nutrition.carbs.source ===
        "block",
    ),
  );

  // Check-ins every three days, minus the recurring check-in day.
  const extras = state.extras.filter(
    (extra) => extra.clientId === CLIENT && extra.form === "peak",
  );
  assert.ok(extras.length >= 6);
  assert.deepEqual(state.checkInMoves ?? [], []);

  // Morning and evening bodyweight differ by a deterministic 0.6–1.0 kg.
  const client = state.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  let pairs = 0;
  for (const entry of client.tracking.entries) {
    if (entry.date < block.startDate || entry.date >= TODAY) continue;
    const morning = entry.values.weight;
    const evening = entry.values["weight-pm"];
    if (typeof morning !== "number" || typeof evening !== "number") continue;
    const diff = Math.round((evening - morning) * 10) / 10;
    assert.ok(diff >= 0.6 && diff <= 1, `${entry.date}: ${diff}`);
    pairs += 1;
  }
  assert.ok(pairs >= 5);

  // Every seeded block day is already seen: a fresh demo shows no markers.
  const seededClient = state.clients.find(
    (candidate) => candidate.id === CLIENT,
  );
  for (const date of blockDates(block)) {
    assert.equal(typeof seededClient.peakSeen?.[date], "string", date);
    assert.equal(
      updatedByCoach(block.days[date], seededClient.peakSeen?.[date]),
      false,
      date,
    );
  }

  // A coach edit after the baseline marks that day only.
  const editedDate = "2026-11-08";
  const editedAt = new Date(
    Date.parse(seededClient.peakSeen[editedDate]) + 60_000,
  ).toISOString();
  const edited = setPeakDay(
    state,
    CLIENT,
    editedDate,
    { salt: 9 },
    editedAt,
  );
  const editedBlock = edited.peakBlocks.find(
    (candidate) => candidate.id === PEAK_DEMO_BLOCK_ID,
  );
  for (const date of blockDates(block)) {
    assert.equal(
      updatedByCoach(editedBlock.days[date], seededClient.peakSeen[date]),
      date === editedDate,
      date,
    );
  }

  // Idempotent: the demo marker returns the same state object.
  assert.equal(adoptPeakDemo(state, TODAY), state);
  // A workspace without the slice-1 show is left alone.
  const noShow = structuredClone(seeded);
  noShow.competitions = [];
  noShow.competitionEntries = [];
  delete noShow.demoSeeds.peakDemo;
  assert.equal(adoptPeakDemo(noShow, TODAY), noShow);
});

const clientOf = (state) =>
  state.clients.find((candidate) => candidate.id === CLIENT);

const withColumns = (state, patch) => ({
  ...state,
  peakBlocks: state.peakBlocks.map((block) =>
    block.id === BLOCK_ID
      ? {
          ...block,
          columns: Object.fromEntries(
            Object.entries(block.columns).map(([id, column]) => [
              id,
              patch[id] ?? column,
            ]),
          ),
        }
      : block,
  ),
});

const trackingEntry = (client, date) =>
  (client.tracking?.entries ?? []).find((entry) => entry.date === date);

test("2b keys are optional and guarded", () => {
  const state = baseState();
  const withSeen = {
    ...state,
    clients: state.clients.map((client) =>
      client.id === CLIENT
        ? { ...client, peakSeen: { "2026-11-01": NOW } }
        : client,
    ),
  };
  assert.equal(isCoachState(withSeen), true);
  assert.equal(
    isCoachState({
      ...state,
      clients: state.clients.map((client) =>
        client.id === CLIENT ? { ...client, peakSeen: { date: 4 } } : client,
      ),
    }),
    false,
  );

  const withDefaults = {
    ...state,
    preferences: {
      ...state.preferences,
      peakCheckInDefaults: { poses: ["Back relaxed"], video: true },
    },
  };
  assert.equal(isCoachState(withDefaults), true);
  assert.equal(
    isCoachState({
      ...state,
      preferences: {
        ...state.preferences,
        peakCheckInDefaults: { poses: "Back", video: true },
      },
    }),
    false,
  );

  const template = saveBlockTemplate(state, blockOf(state), "Saved structure", {
    now: NOW,
  });
  const library = {
    training: [],
    nutrition: [],
    supplements: [],
    peakBlockTemplates: [template],
  };
  assert.equal(isCoachState({ ...state, library }), true);
  assert.equal(
    isCoachState({ ...state, library: { ...library, peakBlockTemplates: [{}] } }),
    false,
  );

  const templateRecord = state.templates[0];
  if (templateRecord) {
    const withVariantLayout = {
      ...state,
      templates: [
        {
          ...templateRecord,
          variants: templateRecord.variants.map((variant, index) =>
            index === 0 ? { ...variant, peakLayout: defaultLayout() } : variant,
          ),
        },
        ...state.templates.slice(1),
      ],
    };
    assert.equal(isCoachState(withVariantLayout), true);
  }
});

test("logSlotsFor puts both readings in both slots and symptoms always in the evening", () => {
  const state = withColumns(baseState(), {
    carbs: { ...blockOf(baseState()).columns.carbs, log: "both" },
    peel: { ...blockOf(baseState()).columns.peel, log: "evening" },
    shave: { ...blockOf(baseState()).columns.shave, log: "morning" },
    symptoms: { ...blockOf(baseState()).columns.symptoms, log: "morning" },
  });
  const slots = logSlotsFor(blockOf(state), state);
  assert.deepEqual(
    slots.morning.map((field) => field.id),
    ["weight", "carbs", "shaveDone"],
  );
  assert.deepEqual(
    slots.evening.map((field) => field.id),
    [
      "weight-pm",
      "carbs-pm",
      "protein",
      "fat",
      "salt-intake",
      "water",
      "cardio-duration",
      "steps",
      "peelDone",
      "peak-symptoms",
    ],
  );
  assert.equal(slots.morning.find((field) => field.id === "carbs").kind, "number");
  assert.equal(
    slots.evening.find((field) => field.id === "peak-symptoms").kind,
    "multi-choice",
  );
  assert.deepEqual(
    slots.evening.find((field) => field.id === "peak-symptoms").options,
    ["Dizziness", "Cramps", "Headache", "Nausea", "Confusion", "Other"],
  );

  const eveningWeight = withColumns(baseState(), {
    weight: { ...blockOf(baseState()).columns.weight, log: "evening" },
  });
  assert.deepEqual(
    logSlotsFor(blockOf(eveningWeight), eveningWeight).morning,
    [],
  );
  assert.equal(
    logSlotsFor(blockOf(eveningWeight), eveningWeight).evening[0].id,
    "weight-pm",
  );

  const withoutSymptoms = {
    ...baseState(),
    peakBlocks: baseState().peakBlocks.map((block) => ({
      ...block,
      layout: {
        groups: block.layout.groups.map((group) => ({
          ...group,
          columnIds: group.columnIds.filter((id) => id !== "symptoms"),
        })),
      },
    })),
  };
  assert.ok(
    logSlotsFor(blockOf(withoutSymptoms), withoutSymptoms).evening.some(
      (field) => field.id === "peak-symptoms",
    ),
  );
});

test("applyPeakLog writes tracking and peel/shave ticks in the right slot", () => {
  let state = withColumns(baseState(), {
    carbs: { ...blockOf(baseState()).columns.carbs, log: "both" },
    peel: { ...blockOf(baseState()).columns.peel, log: "evening" },
    shave: { ...blockOf(baseState()).columns.shave, log: "morning" },
  });
  const date = "2026-11-01";

  state = applyPeakLog(state, CLIENT, date, "morning", {
    weight: 71.2,
    carbs: 200,
    shaveDone: true,
  });
  let client = clientOf(state);
  const beforePm = trackingEntry(client, date)?.values["weight-pm"];
  assert.equal(trackingEntry(client, date).values.weight, 71.2);
  assert.equal(trackingEntry(client, date).values.carbs, 200);
  assert.equal(trackingEntry(client, date).values["weight-pm"], beforePm);
  assert.equal(blockOf(state).days[date].shaveDone, true);
  assert.equal(blockOf(state).days[date].peelDone, undefined);

  state = applyPeakLog(state, CLIENT, date, "evening", {
    "weight-pm": 72.1,
    "carbs-pm": 210,
    peelDone: true,
    "peak-symptoms": ["Dizziness", "Cramps"],
  });
  client = clientOf(state);
  assert.equal(trackingEntry(client, date).values.weight, 71.2);
  assert.equal(trackingEntry(client, date).values["weight-pm"], 72.1);
  assert.equal(trackingEntry(client, date).values["carbs-pm"], 210);
  assert.deepEqual(
    JSON.parse(client.tracking.text[`${date}:peak-symptoms`]),
    { choices: ["Dizziness", "Cramps"], note: "" },
  );
  assert.equal(blockOf(state).days[date].peelDone, true);
  assert.equal(blockOf(state).days[date].shaveDone, true);

  const beforeMorningSymptom = client.tracking.text[`${date}:peak-symptoms`];
  state = applyPeakLog(state, CLIENT, date, "morning", {
    "peak-symptoms": ["Nausea"],
  });
  assert.equal(
    clientOf(state).tracking.text[`${date}:peak-symptoms`],
    beforeMorningSymptom,
  );

  const withLook = {
    ...state,
    peakBlocks: state.peakBlocks.map((block) =>
      block.id === BLOCK_ID
        ? {
            ...block,
            layout: {
              groups: block.layout.groups.map((group) =>
                group.id === "peak-group-more"
                  ? { ...group, columnIds: [...group.columnIds, "look"] }
                  : group,
              ),
            },
            columns: {
              ...block.columns,
              look: {
                source: { parameterId: "look" },
                side: "tracked",
                log: "evening",
              },
            },
          }
        : block,
    ),
  };
  const looked = applyPeakLog(withLook, CLIENT, date, "evening", {
    look: "Full",
  });
  assert.equal(clientOf(looked).tracking.text[`${date}:look`], "Full");

  const outside = applyPeakLog(state, CLIENT, "2026-12-24", "morning", {
    weight: 70,
  });
  assert.equal(outside, state);
  assert.equal(
    applyPeakLog(state, "client-001", date, "morning", { weight: 70 }),
    state,
  );
});

test("symptomAlert fires once per date with the athlete safety copy", () => {
  assert.deepEqual(symptomAlert(baseState()), []);
  const date = "2026-11-01";
  const state = applyPeakLog(baseState(), CLIENT, date, "evening", {
    "peak-symptoms": ["Dizziness"],
  });
  const alerts = symptomAlert(state);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].kind, "peak-symptom");
  assert.equal(alerts[0].urgent, true);
  assert.equal(alerts[0].title, "Peak symptoms logged");
  assert.equal(alerts[0].detail, "Dizziness");
  assert.equal(alerts[0].clientId, CLIENT);
  assert.equal(alerts[0].date, date);
  assert.deepEqual(alerts[0].symptoms, ["Dizziness"]);
  assert.equal(
    PEAK_SYMPTOM_MESSAGE,
    "Your coach has been notified. If you feel unwell, stop and seek medical help.",
  );
});

test("missingPeakLogs lists past block days with nothing tracked", () => {
  const state = baseState();
  const date = "2026-11-02";
  const client = clientOf(state);
  const cleaned = {
    ...state,
    clients: state.clients.map((candidate) =>
      candidate.id === CLIENT
        ? {
            ...candidate,
            tracking: {
              entries: (candidate.tracking?.entries ?? []).filter(
                (entry) => entry.date !== date,
              ),
              text: Object.fromEntries(
                Object.entries(candidate.tracking?.text ?? {}).filter(
                  ([key]) => !key.startsWith(`${date}:`),
                ),
              ),
            },
          }
        : candidate,
    ),
  };
  const missing = missingPeakLogs(cleaned, CLIENT, "2026-11-03");
  assert.ok(missing.some((item) => item.date === date));
  assert.ok(missing.every((item) => item.date < "2026-11-03"));
  assert.equal(
    missingPeakLogs(cleaned, CLIENT, date).some((item) => item.date === date),
    false,
  );
  assert.equal(missingPeakLogs(cleaned, "client-001", "2026-11-03").length, 0);
  assert.ok(client);
});

test("peakCheckInFor selects the peak form for extras and kept recurring days", () => {
  const state = baseState();
  const recurringDate = "2026-11-08";
  const recurring = peakCheckInFor(state, CLIENT, recurringDate);
  assert.equal(recurring.mode, "peak");
  assert.equal(recurring.recurring, true);
  assert.deepEqual(recurring.poses, PEAK_DEFAULT_POSES);
  assert.equal(recurring.video, false);

  const configured = setPeakCheckIn(state, BLOCK_ID, {
    poses: ["Back relaxed", " Back relaxed ", "Side"],
    video: true,
  });
  assert.deepEqual(blockOf(configured).checkIn, {
    poses: ["Back relaxed", "Side"],
    video: true,
  });
  const configuredForm = peakCheckInFor(configured, CLIENT, recurringDate);
  assert.deepEqual(configuredForm.poses, ["Back relaxed", "Side"]);
  assert.equal(configuredForm.video, true);

  const off = setPeakCheckIn(configured, BLOCK_ID, {
    recurringUsePeakForm: false,
  });
  assert.equal(peakCheckInFor(off, CLIENT, recurringDate), undefined);

  const skipped = setCheckIn(state, CLIENT, recurringDate, false);
  assert.equal(peakCheckInFor(skipped, CLIENT, recurringDate), undefined);

  const extraState = setCheckIn(state, CLIENT, "2026-11-05", true);
  const extra = peakCheckInFor(extraState, CLIENT, "2026-11-05");
  assert.equal(extra.recurring, false);
  assert.equal(extra.extraId, "peak-checkin-client-007-2026-11-05");

  const full = {
    ...state,
    extras: [
      ...state.extras,
      {
        id: "full-extra",
        clientId: CLIENT,
        date: "2026-11-06",
        type: "Full",
        note: "Full check-in",
      },
    ],
  };
  assert.equal(peakCheckInFor(full, CLIENT, "2026-11-06"), undefined);
  assert.equal(peakCheckInFor(state, CLIENT, "2026-12-24"), undefined);
});

test("peak check-in defaults apply to new blocks", () => {
  const defaults = setPeakCheckInDefaults(baseState(), {
    poses: ["Front relaxed", "Back relaxed", "Front relaxed"],
    video: true,
  });
  assert.equal(isCoachState(defaults), true);
  assert.deepEqual(defaults.preferences.peakCheckInDefaults, {
    poses: ["Front relaxed", "Back relaxed"],
    video: true,
  });
  const created = createBlock(defaults, {
    id: "block-defaults",
    clientId: CLIENT,
    startDate: "2026-12-01",
    endDate: "2026-12-10",
  });
  assert.deepEqual(
    created.peakBlocks.find((block) => block.id === "block-defaults").checkIn,
    { poses: ["Front relaxed", "Back relaxed"], video: true },
  );
});

test("createBlock resolves a variant peak layout and fills missing columns", () => {
  const variantLayout = {
    groups: [{ id: "variant", label: "Variant", columnIds: ["weight", "look"] }],
  };
  const state = baseState();
  const created = createBlock(state, {
    id: "block-variant",
    clientId: CLIENT,
    startDate: "2026-12-01",
    endDate: "2026-12-10",
    layout: resolveLayout(variantLayout, state.preferences.peakLayout),
  });
  const block = created.peakBlocks.find(
    (candidate) => candidate.id === "block-variant",
  );
  assert.equal(block.layout.groups[0].id, "variant");
  assert.equal(block.columns.look.source.parameterId, "look");
  assert.equal(block.columns.look.log, "evening");
  assert.equal(block.columns.weight.source.parameterId, "weight");

  const columns = layoutColumns(state, variantLayout, {});
  assert.deepEqual(Object.keys(columns).sort(), ["look", "weight"]);
});

test("saveBlockTemplate strips every prescription value and keeps structure", () => {
  let state = writeDay(baseState(), "2026-11-13", {
    dayTypeId: DEFAULT_DAY_TYPES[1].id,
    salt: 12,
    water: { liters: 5 },
    training: { rest: true, intensity: "pump" },
    custom: { "pc-andr": 40 },
    cardioMinutes: 0,
    steps: 9000,
    posingMinutes: 20,
    peel: true,
    shave: true,
    travel: "Train to Koblenz",
    athleteNote: "Athlete note",
    coachNote: "Coach note",
    peelDone: true,
    shaveDone: true,
    updatedAt: NOW,
  });
  state = writeDay(state, "2026-11-15", {
    dayTypeId: DEFAULT_DAY_TYPES[2].id,
  });
  state = saveDebrief(
    setPeakCheckIn(state, BLOCK_ID, { poses: ["Back"], video: true }),
    BLOCK_ID,
    { worked: "Pacing" },
    NOW,
  );
  const template = saveBlockTemplate(state, blockOf(state), " Fall structure ", {
    now: NOW,
  });
  assert.equal(template.name, "Fall structure");
  assert.equal(template.updatedAt, NOW);
  assert.equal("days" in template, false);
  assert.equal("checkIn" in template, false);
  assert.equal("debrief" in template, false);
  assert.equal(JSON.stringify(template).includes("temporaryNutritionId"), false);
  assert.deepEqual(template.dayTypes, [
    { offset: -1, dayTypeId: DEFAULT_DAY_TYPES[1].id },
    { offset: 1, dayTypeId: DEFAULT_DAY_TYPES[2].id },
  ]);

  const { columns: templateColumns, ...structure } = template;
  const keys = new Set();
  const walk = (value) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      keys.add(key);
      walk(child);
    }
  };
  walk(structure);
  for (const key of [
    "salt",
    "water",
    "training",
    "custom",
    "cardioMinutes",
    "steps",
    "posingMinutes",
    "peel",
    "shave",
    "travel",
    "athleteNote",
    "coachNote",
    "peelDone",
    "shaveDone",
    "temporaryNutritionId",
  ])
    assert.equal(keys.has(key), false, key);
  // Column definitions are settings only: no day value can hide in them.
  for (const column of Object.values(templateColumns))
    for (const key of Object.keys(column))
      assert.ok(
        ["source", "side", "log", "unit", "decimals", "summary", "tolerancePercent"].includes(key),
        key,
      );

  const saved = saveBlockTemplateToLibrary(
    state,
    BLOCK_ID,
    "Fall structure",
    NOW,
  );
  assert.equal(saved.library.peakBlockTemplates.length, 1);
  assert.equal(isCoachState(saved), true);
  const migrated = migrateCoachState(saved);
  assert.equal(migrated.library.peakBlockTemplates.length, 1);
  assert.equal(
    migrated.library.peakBlockTemplates[0].name,
    "Fall structure",
  );
  const replaced = saveBlockTemplateToLibrary(
    saved,
    BLOCK_ID,
    "Fall structure v2",
    NOW,
  );
  assert.equal(replaced.library.peakBlockTemplates.length, 1);
  assert.equal(replaced.library.peakBlockTemplates[0].name, "Fall structure v2");
});

test("applyBlockTemplate builds a value-free shell and round trips structure", () => {
  const state = writeDay(baseState(), "2026-11-13", {
    dayTypeId: DEFAULT_DAY_TYPES[1].id,
    salt: 12,
  });
  const template = saveBlockTemplate(state, blockOf(state), "Structure", {
    now: NOW,
  });
  const applied = applyBlockTemplate(
    template,
    "2026-12-01",
    "2026-12-20",
    ["entry-a", "entry-a", "entry-b"],
    {
      id: "applied-block",
      clientId: CLIENT,
      anchorDate: "2026-12-10",
    },
  );
  assert.ok(applied);
  assert.equal(applied.id, "applied-block");
  assert.equal(applied.clientId, CLIENT);
  assert.deepEqual(applied.entryIds, ["entry-a", "entry-b"]);
  assert.deepEqual(applied.days["2026-12-09"], {
    dayTypeId: DEFAULT_DAY_TYPES[1].id,
  });
  assert.deepEqual(Object.keys(applied.days["2026-12-09"]), ["dayTypeId"]);
  assert.deepEqual(applied.layout, template.layout);
  assert.deepEqual(applied.columns, template.columns);
  assert.equal(
    applyBlockTemplate(template, "2026-12-20", "2026-12-01", []),
    undefined,
  );

  const second = saveBlockTemplate(
    { ...state, peakBlocks: [applied] },
    applied,
    "Structure",
    { now: NOW },
  );
  assert.deepEqual(second.layout, template.layout);
  assert.deepEqual(second.columns, template.columns);
});

test("debrief save, due state, placings and the last debriefed block", () => {
  const state = baseState();
  const block = blockOf(state);
  assert.equal(debriefDue(state, block, "2026-11-14"), false);
  assert.equal(debriefDue(state, block, "2026-11-15"), true);
  assert.equal(lastBlockWithDebrief(state, CLIENT), undefined);

  const saved = saveDebrief(
    state,
    BLOCK_ID,
    { worked: "  Pacing  ", change: "", stageLook: " Full " },
    NOW,
  );
  const savedBlock = blockOf(saved);
  assert.deepEqual(savedBlock.debrief, {
    worked: "Pacing",
    stageLook: "Full",
    writtenAt: NOW,
  });
  assert.equal(debriefDue(saved, savedBlock, "2026-11-20"), false);
  assert.equal(lastBlockWithDebrief(saved, CLIENT).id, BLOCK_ID);

  const later = createBlock(saved, {
    id: "block-later",
    clientId: CLIENT,
    startDate: "2026-12-01",
    endDate: "2026-12-20",
  });
  const latest = saveDebrief(
    later,
    "block-later",
    { worked: "Better" },
    "2026-12-21T00:00:00.000Z",
  );
  assert.equal(lastBlockWithDebrief(latest, CLIENT).id, "block-later");

  const entry = state.competitionEntries.find((candidate) =>
    block.entryIds.includes(candidate.id),
  );
  const withPlacing = {
    ...state,
    competitionEntries: state.competitionEntries.map((candidate) =>
      candidate.id === entry.id
        ? { ...candidate, result: { placing: " 2nd ", note: "Masters" } }
        : candidate,
    ),
  };
  const placings = debriefPlacings(withPlacing, block);
  assert.equal(placings.length, 1);
  assert.equal(placings[0].placing, "2nd");
  assert.equal(placings[0].note, "Masters");
  assert.ok(placings[0].competitionName);
});

test("peakSeen marks days and updatedByCoach compares the moments", () => {
  const date = "2026-11-01";
  const state = writeDay(baseState(), date, { updatedAt: NOW });
  const day = blockOf(state).days[date];
  assert.equal(updatedByCoach(day, undefined), true);
  assert.equal(updatedByCoach(day, "2026-11-02T09:29:00.000Z"), true);
  assert.equal(updatedByCoach(day, "2026-11-02T09:31:00.000Z"), false);
  assert.equal(updatedByCoach(undefined, NOW), false);
  assert.equal(updatedByCoach({}, NOW), false);

  const seen = markPeakSeen(
    state,
    CLIENT,
    "2026-11-03",
    "2026-11-03T10:00:00.000Z",
  );
  const peakSeen = clientOf(seen).peakSeen;
  assert.equal(peakSeen["2026-11-01"], "2026-11-03T10:00:00.000Z");
  assert.equal(peakSeen["2026-11-03"], "2026-11-03T10:00:00.000Z");
  assert.equal(peakSeen["2026-11-04"], undefined);
  assert.equal(
    updatedByCoach(day, peakSeen[date]),
    false,
  );
  assert.equal(
    updatedByCoach(
      blockOf(writeDay(state, date, { updatedAt: "2026-11-03T10:01:00.000Z" }))
        .days[date],
      peakSeen[date],
    ),
    true,
  );
  assert.equal(
    markPeakSeen(seen, CLIENT, "2026-11-03", "2026-11-03T09:00:00.000Z"),
    seen,
  );
  assert.equal(markPeakSeen(state, "client-001", "2026-11-03"), state);
  assert.equal(markPeakSeen(state, CLIENT, "not-a-date"), state);
});

test("peak column catalog and labels cover built-ins, parameters and prescription columns", () => {
  const state = baseState();
  const prescriptionColumn = {
    id: "pc-andr",
    label: "Andr.",
    unit: "mg",
    kind: "number",
    group: "training",
  };
  const customParameter = {
    id: "custom-sleep-quality",
    name: "Sleep quality",
    group: "Sleep",
    units: ["1–10"],
    sample: 7,
    calculations: [],
    custom: true,
    kind: "number",
    decimals: 1,
    summary: "avg",
  };
  const withDefs = {
    ...state,
    prescriptionColumns: [prescriptionColumn],
    customParameters: [...(state.customParameters ?? []), customParameter],
  };
  const catalog = peakColumnsCatalog(withDefs);
  assert.equal(catalog.carbs.side, "both");
  assert.equal(catalog["weight-pm"].side, "tracked");
  assert.equal(catalog["pc-andr"].side, "prescribed");
  assert.equal(catalog["custom-sleep-quality"].unit, "1–10");
  assert.equal(peakColumnLabel(withDefs, "carbs"), "Carbs");
  assert.equal(
    peakColumnLabel(withDefs, "pc-andr", catalog["pc-andr"]),
    "Andr.",
  );
  assert.equal(
    peakColumnLabel(withDefs, "custom-sleep-quality"),
    "Sleep quality",
  );
  assert.equal(peakColumnsCatalog(baseState())["pc-andr"], undefined);
});

test("loggedSymptoms reads the choices the evening log writes", () => {
  const state = baseState();
  const client = withTrackingText(
    clientOf(state),
    "2026-11-02",
    "peak-symptoms",
    JSON.stringify({ choices: ["Cramps", "Nausea"], note: "" }),
  );
  assert.deepEqual(loggedSymptoms(client, "2026-11-02"), [
    "Cramps",
    "Nausea",
  ]);
  assert.deepEqual(loggedSymptoms(client, "2026-11-03"), []);
  assert.deepEqual(loggedSymptoms(undefined, "2026-11-02"), []);
});
