import assert from "node:assert/strict";
import test from "node:test";
import { COMPETITION_DEMO_SHOW_ONE_ID } from "../competitions/demo.ts";
import { isCoachState, seedState } from "../model.ts";
import { sanitizeLayout, sameRoute, tabTitle } from "../workspace-layout.ts";
import {
  SHOW_DAY_DEMO_AMARA_PLAN_ID,
  SHOW_DAY_DEMO_THEO_PLAN_ID,
  adoptShowDayDemo,
} from "./demo.ts";
import {
  SHOW_DAY_CATEGORIES,
  SHOW_DAY_DAY_ID,
  athleteStageBanner,
  clashes,
  clockFromMinutes,
  clockedItems,
  defaultPlan,
  formCheckMessage,
  fromTemplate,
  gridRows,
  hoursOut,
  insertEventTimes,
  itemClock,
  markShowDaySeen,
  runOfShow,
  setStageTime,
  showDayRoute,
  sortedItems,
  toTemplate,
} from "./show-day-model.ts";

const TODAY = "2026-11-02";
const seeded = seedState(TODAY);

const COMPETITION = {
  id: "comp-1",
  name: "Rhine Valley Classic",
  date: "2026-11-14",
  times: {
    registration: "2026-11-14T10:30",
    finals: "2026-11-14T18:00",
  },
};

const ENTRY = {
  id: "entry-1",
  competitionId: "comp-1",
  clientId: "client-007",
  divisions: [],
  status: "planned",
};

const day = (id = "d1", label = "Show day", date = "2026-11-14") => ({
  id,
  label,
  date,
});

const item = (id, patch = {}) => ({
  id,
  dayId: "d1",
  category: "other",
  title: id,
  ...patch,
});

const planWith = (items, patch = {}) => ({
  id: "plan-1",
  entryId: "entry-1",
  stageTime: "16:00",
  days: [day()],
  items,
  packing: [],
  ...patch,
});

test("category list follows the handoff and resolves unknown ids", () => {
  assert.deepEqual(
    SHOW_DAY_CATEGORIES.map((category) => category.id),
    [
      "travel",
      "registration",
      "weigh-in",
      "athlete-meeting",
      "tanning",
      "hair-makeup",
      "meal",
      "fluid",
      "pump-up",
      "glaze",
      "posing",
      "form-check",
      "stage",
      "rest",
      "other",
    ],
  );
});

test("item clocks resolve fixed, relative and linked times", () => {
  const plan = planWith([]);
  assert.equal(
    itemClock(item("fixed", { time: "07:30" }), plan, COMPETITION),
    "07:30",
  );
  assert.equal(
    itemClock(item("relative", { offsetMinutes: -90 }), plan, COMPETITION),
    "14:30",
  );
  assert.equal(
    itemClock(
      item("linked", { linkedEventTime: "registration" }),
      plan,
      COMPETITION,
    ),
    "10:30",
  );
  assert.equal(
    itemClock(item("unlinked", { linkedEventTime: "weighIn" }), plan, COMPETITION),
    null,
  );
  assert.equal(
    itemClock(item("unknown", { offsetMinutes: -90 }), { ...plan, stageTime: undefined }, COMPETITION),
    null,
  );
  assert.equal(itemClock(item("bare"), plan, COMPETITION), null);

  // Fixed and linked times win over a stray offset.
  assert.equal(
    itemClock(
      item("both", { time: "12:00", offsetMinutes: -90 }),
      plan,
      COMPETITION,
    ),
    "12:00",
  );
  assert.equal(clockFromMinutes(15 * 60 + 70), "16:10");
  assert.equal(clockFromMinutes(-25), "23:35");
});

test("hours out reads as the sheet does", () => {
  assert.equal(hoursOut("05:30", "16:00"), "10:30");
  assert.equal(hoursOut("14:30", "16:00"), "01:30");
  assert.equal(hoursOut("16:00", "16:00"), "00:00");
  assert.equal(hoursOut("16:20", "16:00"), "+00:20");
  assert.equal(hoursOut("18:00", "16:00"), "+02:00");
  assert.equal(hoursOut(null, "16:00"), null);
  assert.equal(hoursOut("16:00", undefined), null);
});

test("a stage-time change moves relative rows only", () => {
  const plan = planWith([
    item("wake", { time: "05:30" }),
    item("pre", { offsetMinutes: -90 }),
    item("stage", { offsetMinutes: 0 }),
    item("after", { offsetMinutes: 20 }),
    item("registration", { linkedEventTime: "registration" }),
  ]);
  assert.equal(itemClock(plan.items[1], plan, COMPETITION), "14:30");
  assert.equal(
    clockedItems(plan, COMPETITION, "d1").find((row) => row.item.id === "pre")
      .hoursOut,
    "01:30",
  );

  const moved = setStageTime(plan, "16:40", "2026-11-14T12:40:00.000Z");
  assert.equal(moved.stageTime, "16:40");
  assert.equal(moved.stageTimeUpdatedAt, "2026-11-14T12:40:00.000Z");
  assert.equal(itemClock(moved.items[0], moved, COMPETITION), "05:30");
  assert.equal(itemClock(moved.items[1], moved, COMPETITION), "15:10");
  assert.equal(itemClock(moved.items[2], moved, COMPETITION), "16:40");
  assert.equal(itemClock(moved.items[3], moved, COMPETITION), "17:00");
  assert.equal(itemClock(moved.items[4], moved, COMPETITION), "10:30");
  assert.equal(
    clockedItems(moved, COMPETITION, "d1").find((row) => row.item.id === "pre")
      .hoursOut,
    "01:30",
  );

  // Relative rows store no derived time, and the input plan is untouched.
  assert.equal(moved.items[1].time, undefined);
  assert.equal(plan.stageTime, "16:00");
  assert.equal(setStageTime(plan, "25:00", "now"), plan);
});

test("sorted rows put unknown clocks last and keep equal times in order", () => {
  const plan = planWith([
    item("late", { time: "16:20" }),
    item("undefined"),
    item("a", { time: "10:30" }),
    item("b", { time: "10:30" }),
    item("early", { offsetMinutes: -480 }),
  ]);
  assert.deepEqual(
    sortedItems(plan, COMPETITION, "d1").map((row) => row.id),
    ["early", "a", "b", "late", "undefined"],
  );
  assert.deepEqual(
    clockedItems(plan, COMPETITION, "d1").map((row) => row.item.id),
    ["early", "a", "b", "late", "undefined"],
  );
  assert.equal(sortedItems(plan, COMPETITION, "other-day").length, 0);
});

test("the 30-minute grid fills gaps only between the first and last item", () => {
  const items = [
    item("wake", { time: "05:30" }),
    item("meal", { time: "07:15" }),
    item("pre", { offsetMinutes: -480 }),
  ];
  const plan = planWith(items, { gridEvery30: true });
  const rows = gridRows(plan, COMPETITION, "d1");
  assert.deepEqual(
    rows.map((row) => row.clock),
    ["05:30", "06:00", "06:30", "07:00", "07:15", "07:30", "08:00"],
  );
  assert.deepEqual(
    rows.filter((row) => row.empty).map((row) => row.clock),
    ["06:00", "06:30", "07:00", "07:30"],
  );
  assert.deepEqual(
    gridRows(plan, COMPETITION, "d1", false).map((row) => row.clock),
    ["05:30", "07:15", "08:00"],
  );
  assert.deepEqual(gridRows(plan, COMPETITION, "empty-day"), []);
});

test("clashes mark fixed and linked rows equal to or within ten minutes", () => {
  const plan = planWith([
    item("pre", { offsetMinutes: -90 }),
    item("pump", { offsetMinutes: -20 }),
    item("equal", { time: "14:30" }),
    item("ten-minutes", { time: "14:40" }),
    item("eleven-minutes", { time: "14:41" }),
    item("pump-nine", { time: "15:31" }),
    item("early", { time: "10:30" }),
    item("linked", { linkedEventTime: "registration" }),
    item("other-day", { time: "14:30", dayId: "d0" }),
  ]);
  const marked = clashes(plan, COMPETITION);
  assert.deepEqual(
    [...marked].sort(),
    ["equal", "pump-nine", "ten-minutes"],
  );

  // Without a stage time relative rows cannot clash with anything.
  assert.equal(
    clashes({ ...plan, stageTime: undefined }, COMPETITION).size,
    0,
  );
});

test("inserted event times follow the competition, not a copy", () => {
  const plan = planWith([item("wake", { time: "05:30" })]);
  const inserted = insertEventTimes(plan, COMPETITION);
  assert.equal(inserted.items.length, 3);
  const registration = inserted.items.find(
    (row) => row.linkedEventTime === "registration",
  );
  const finals = inserted.items.find((row) => row.linkedEventTime === "finals");
  assert.equal(registration.category, "registration");
  assert.equal(registration.title, "Registration");
  assert.equal(finals.category, "stage");
  assert.equal(itemClock(registration, inserted, COMPETITION), "10:30");
  assert.equal(itemClock(finals, inserted, COMPETITION), "18:00");

  // A second tap adds nothing.
  assert.equal(insertEventTimes(inserted, COMPETITION), inserted);

  // Editing the competition moves every athlete's linked row; the plan keeps
  // no copy of the time.
  const edited = {
    ...COMPETITION,
    times: {
      ...COMPETITION.times,
      registration: "2026-11-14T11:15",
      weighIn: "2026-11-14T08:00",
    },
  };
  assert.equal(itemClock(registration, inserted, edited), "11:15");
  assert.equal(registration.time, undefined);
  const more = insertEventTimes(inserted, edited);
  assert.equal(more.items.length, 4);
  assert.equal(
    itemClock(
      more.items.find((row) => row.linkedEventTime === "weighIn"),
      more,
      edited,
    ),
    "08:00",
  );
});

test("templates drop instructions unless asked, and keep relative structure", () => {
  const plan = planWith(
    [
      item("travel", {
        dayId: "d0",
        category: "travel",
        title: "Travel",
        body: "Train to Koblenz 9:30",
      }),
      item("registration", {
        linkedEventTime: "registration",
        category: "registration",
        title: "Registration",
        body: "Bring ID",
        highlight: true,
      }),
      item("pre", {
        offsetMinutes: -90,
        category: "meal",
        title: "About 90 min pre-stage",
        body: "Corn cakes",
        formCheck: true,
      }),
      item("makeup", {
        time: "11:30",
        category: "hair-makeup",
        title: "Make-up",
      }),
    ],
    {
      days: [day("d0", "Day before", "2026-11-13"), day()],
      packing: [
        { id: "pack-1", text: "Bikini + backup", done: true },
        { id: "pack-2", text: "Posing heels", done: false },
      ],
      gridEvery30: true,
    },
  );
  const stripped = toTemplate(plan, {
    id: "tpl-1",
    name: "Bikini, evening stage",
    updatedAt: "2026-11-02T09:00:00.000Z",
    showDate: "2026-11-14",
  });
  assert.equal(stripped.days[0].offsetDays, -1);
  assert.equal(stripped.days[1].offsetDays, 0);
  assert.equal(stripped.items.length, 4);
  for (const entry of stripped.items) assert.equal(entry.body, undefined);
  assert.equal(
    stripped.items.find((entry) => entry.id.endsWith("-item-2"))
      .linkedEventTime,
    "registration",
  );
  assert.equal(
    stripped.items.find((entry) => entry.id.endsWith("-item-3")).offsetMinutes,
    -90,
  );
  assert.equal(
    stripped.items.find((entry) => entry.id.endsWith("-item-4")).time,
    "11:30",
  );
  assert.deepEqual(stripped.packing, ["Bikini + backup", "Posing heels"]);
  assert.equal(stripped.gridEvery30, true);
  assert.equal(
    stripped.items.some((entry) => "done" in entry),
    false,
  );
  assert.equal(
    stripped.items.find((entry) => entry.id.endsWith("-item-2")).highlight,
    true,
  );
  assert.deepEqual(
    toTemplate(plan, { id: "tpl-auto" }).days.map((entry) => entry.offsetDays),
    [-1, 0],
  );

  const withInstructions = toTemplate(plan, {
    includeInstructions: true,
    id: "tpl-2",
    showDate: "2026-11-14",
  });
  assert.equal(withInstructions.items[1].body, "Bring ID");
  assert.equal(withInstructions.items[2].body, "Corn cakes");

  const started = fromTemplate(stripped, ENTRY, COMPETITION);
  assert.equal(started.id, "show-day-entry-1");
  assert.equal(started.entryId, "entry-1");
  assert.deepEqual(
    started.days.map((entry) => entry.date),
    ["2026-11-13", "2026-11-14"],
  );
  assert.equal(started.stageTime, undefined);
  assert.equal(started.items.length, 4);
  assert.equal(
    started.items.find((entry) => entry.title === "About 90 min pre-stage")
      .offsetMinutes,
    -90,
  );
  assert.ok(started.items.every((entry) => entry.done === undefined));
  assert.deepEqual(
    started.packing.map((entry) => [entry.text, entry.done]),
    [
      ["Bikini + backup", false],
      ["Posing heels", false],
    ],
  );
  assert.equal(started.gridEvery30, true);

  const later = fromTemplate(stripped, ENTRY, {
    ...COMPETITION,
    date: "2027-03-06",
  });
  assert.deepEqual(
    later.days.map((entry) => entry.date),
    ["2027-03-05", "2027-03-06"],
  );
});

test("default plan pulls Travel in only when the peak block has it", () => {
  const bare = defaultPlan(ENTRY, COMPETITION);
  assert.equal(bare.id, "show-day-entry-1");
  assert.equal(bare.stageTime, undefined);
  assert.equal(bare.tanning, undefined);
  assert.equal(bare.fluidGuidance, undefined);
  assert.deepEqual(bare.days, [
    { id: SHOW_DAY_DAY_ID, label: "Show day", date: "2026-11-14" },
  ]);
  assert.equal(bare.items.length, 0);

  const block = {
    id: "block-1",
    clientId: "client-007",
    startDate: "2026-11-01",
    endDate: "2026-11-20",
    entryIds: ["entry-1"],
    layout: { groups: [] },
    columns: {},
    days: { "2026-11-13": { travel: "Train to Koblenz 9:30" } },
  };
  const withTravel = defaultPlan(ENTRY, COMPETITION, block);
  assert.equal(withTravel.days.length, 2);
  assert.deepEqual(withTravel.days[0], {
    id: "show-day-day-0",
    label: "Day before",
    date: "2026-11-13",
  });
  assert.equal(withTravel.days[1].id, SHOW_DAY_DAY_ID);
  assert.equal(withTravel.days[1].date, "2026-11-14");
  assert.equal(withTravel.items.length, 1);
  assert.equal(withTravel.items[0].category, "travel");
  assert.equal(withTravel.items[0].body, "Train to Koblenz 9:30");
  assert.equal(withTravel.items[0].dayId, "show-day-day-0");

  assert.equal(
    defaultPlan(ENTRY, COMPETITION, { ...block, days: {} }).days.length,
    1,
  );
  assert.equal(
    defaultPlan(ENTRY, COMPETITION, {
      ...block,
      clientId: "client-014",
    }).days.length,
    1,
  );
});

test("run of show merges two athletes by clock, name and item order", () => {
  const state = {
    ...structuredClone(seeded),
    competitions: [COMPETITION],
    competitionEntries: [
      { ...ENTRY, id: "e-amara", clientId: "client-007", status: "registered" },
      {
        ...ENTRY,
        id: "e-theo",
        clientId: "client-014",
        status: "registered",
      },
      {
        ...ENTRY,
        id: "e-withdrawn",
        clientId: "client-015",
        status: "withdrawn",
      },
    ],
    showDayPlans: [
      {
        id: "p-amara",
        entryId: "e-amara",
        stageTime: "16:00",
        days: [day("d1")],
        packing: [],
        items: [
          item("amara-reg", {
            linkedEventTime: "registration",
            category: "registration",
            title: "Registration",
          }),
          item("amara-wake", { time: "05:30", title: "Wake up" }),
          item("amara-wake-2", { time: "05:30", title: "Second wake row" }),
          item("amara-stage", { offsetMinutes: 0, category: "stage" }),
          item("amara-past", { time: "09:00", dayId: "d0" }),
        ],
      },
      {
        id: "p-theo",
        entryId: "e-theo",
        stageTime: "16:45",
        days: [day("d1")],
        packing: [],
        items: [
          item("theo-reg", {
            linkedEventTime: "registration",
            category: "registration",
            title: "Registration",
          }),
          item("theo-wake", { time: "05:30", title: "Wake up" }),
          item("theo-stage", { offsetMinutes: 0, category: "stage" }),
        ],
      },
      {
        id: "p-withdrawn",
        entryId: "e-withdrawn",
        stageTime: "17:00",
        days: [day("d1")],
        packing: [],
        items: [item("withdrawn-stage", { offsetMinutes: 0 })],
      },
    ],
  };
  const lines = runOfShow(state, COMPETITION.id);
  assert.deepEqual(
    lines.map((line) => [line.clock, line.initials, line.item.id]),
    [
      ["05:30", "AL", "amara-wake"],
      ["05:30", "AL", "amara-wake-2"],
      ["05:30", "TG", "theo-wake"],
      ["10:30", "AL", "amara-reg"],
      ["10:30", "TG", "theo-reg"],
      ["16:00", "AL", "amara-stage"],
      ["16:45", "TG", "theo-stage"],
    ],
  );
  assert.ok(lines.every((line) => line.item.id !== "amara-past"));
  assert.ok(lines.every((line) => line.planId !== "p-withdrawn"));
  assert.equal(runOfShow(state, "missing").length, 0);
});

test("form check messages carry the plan, item and label", () => {
  const plan = planWith([]);
  const row = item("form", {
    time: "09:00",
    category: "form-check",
    title: "Form check to Chris",
    formCheck: true,
  });
  const attachment = {
    id: "media-1",
    name: "check.jpg",
    type: "image/jpeg",
    size: 1200,
  };
  const message = formCheckMessage(plan, row, {
    clientId: "client-007",
    now: "2026-11-14T09:02:00.000Z",
    attachments: [attachment],
  });
  assert.equal(message.text, "Form check 09:00 · Show day");
  assert.equal(message.from, "client");
  assert.equal(message.clientId, "client-007");
  assert.equal(message.date, "2026-11-14T09:02:00.000Z");
  assert.equal(message.read, false);
  assert.deepEqual(message.attachments, [attachment]);
  assert.deepEqual(message.formCheck, {
    planId: "plan-1",
    itemId: "form",
    label: "Form check to Chris",
  });
  assert.equal(
    formCheckMessage(plan, row, {
      clientId: "client-007",
      now: "2026-11-14T09:02:00.000Z",
      clock: "14:30",
    }).text,
    "Form check 14:30 · Show day",
  );
});

test("stage-time banner is dismissed per plan, like peakSeen", () => {
  const state = structuredClone(seeded);
  state.showDayPlans = [
    {
      id: "plan-banner",
      entryId: "demo-entry-amara-rhine",
      stageTime: "16:40",
      stageTimeUpdatedAt: "2026-11-14T12:40:00.000Z",
      days: [day("d1", "Show day", "2026-11-14")],
      items: [],
      packing: [],
    },
  ];
  state.clients = state.clients.map((client) =>
    client.id === "client-007"
      ? {
          ...client,
          showDaySeen: { "plan-banner": "2026-11-14T12:00:00.000Z" },
        }
      : client,
  );
  const banner = athleteStageBanner(state, "client-007");
  assert.equal(banner.time, "16:40");
  assert.equal(banner.planId, "plan-banner");
  assert.equal(banner.updatedAt, "2026-11-14T12:40:00.000Z");

  const dismissed = markShowDaySeen(
    state,
    "client-007",
    "plan-banner",
    "2026-11-14T12:45:00.000Z",
  );
  assert.equal(athleteStageBanner(dismissed, "client-007"), undefined);
  assert.equal(
    dismissed.clients.find((client) => client.id === "client-007").showDaySeen[
      "plan-banner"
    ],
    "2026-11-14T12:45:00.000Z",
  );
  assert.equal(athleteStageBanner(state, "client-014"), undefined);

  // Without a change stamp there is nothing to announce.
  state.showDayPlans[0].stageTimeUpdatedAt = undefined;
  assert.equal(athleteStageBanner(state, "client-007"), undefined);
});

test("a saved workspace without any new key still loads", () => {
  const legacy = structuredClone(seeded);
  delete legacy.showDayPlans;
  delete legacy.demoSeeds.showDayDemo;
  for (const client of legacy.clients) delete client.showDaySeen;
  if (legacy.library) delete legacy.library.showDayTemplates;
  assert.equal(isCoachState(JSON.parse(JSON.stringify(legacy))), true);

  const valid = structuredClone(seeded);
  assert.equal(isCoachState(valid), true);
  assert.equal(valid.showDayPlans.length, 2);
  assert.equal(valid.demoSeeds.showDayDemo, 1);

  const template = toTemplate(valid.showDayPlans[0], {
    id: "tpl-library",
    name: "Show day",
    updatedAt: "2026-11-02T09:00:00.000Z",
    showDate: "2026-11-14",
  });
  const withTemplate = {
    ...valid,
    library: {
      ...valid.library,
      showDayTemplates: [template],
    },
  };
  assert.equal(isCoachState(JSON.parse(JSON.stringify(withTemplate))), true);

  const badPlan = {
    ...valid,
    showDayPlans: [
      {
        id: "plan",
        entryId: "entry",
        stageTime: "25:00",
        days: [],
        items: [],
        packing: [],
      },
    ],
  };
  assert.equal(isCoachState(badPlan), false);
  const badItem = structuredClone(valid);
  badItem.showDayPlans[0].items[0] = { id: "x", dayId: "d1", category: "meal" };
  assert.equal(isCoachState(badItem), false);
  const badSeen = structuredClone(valid);
  badSeen.clients[0].showDaySeen = { plan: 4 };
  assert.equal(isCoachState(badSeen), false);
  const badMessage = structuredClone(valid);
  badMessage.messages[0].formCheck = { planId: 1, itemId: "x", label: "x" };
  assert.equal(isCoachState(badMessage), false);
  const badTemplate = structuredClone(valid);
  badTemplate.library.showDayTemplates = [{ id: "only-id" }];
  assert.equal(isCoachState(badTemplate), false);
  const badOffset = structuredClone(withTemplate);
  badOffset.library.showDayTemplates = [
    {
      ...template,
      items: [{ ...template.items[0], offsetMinutes: "soon" }],
    },
  ];
  assert.equal(isCoachState(badOffset), false);
});

test("show-day demo adopts two athletes once and never clobbers edits", () => {
  const state = structuredClone(seeded);
  assert.equal(state.demoSeeds.showDayDemo, 1);
  assert.equal(state.showDayPlans.length, 2);
  const show = state.competitions.find(
    (competition) => competition.id === COMPETITION_DEMO_SHOW_ONE_ID,
  );
  const amara = state.showDayPlans.find(
    (plan) => plan.id === SHOW_DAY_DEMO_AMARA_PLAN_ID,
  );
  const theo = state.showDayPlans.find(
    (plan) => plan.id === SHOW_DAY_DEMO_THEO_PLAN_ID,
  );
  assert.equal(amara.stageTime, "16:00");
  assert.deepEqual(amara.tanning, { company: "Pro Tan", time: "07:30" });
  assert.match(amara.fluidGuidance, /Sip to thirst/);
  assert.equal(amara.days.at(-1).date, show.date);
  assert.equal(amara.days[0].date, "2026-11-13");
  assert.equal(amara.items.find((entry) => entry.category === "travel").body,
    "Train to Koblenz 9:30");
  const registration = amara.items.find(
    (entry) => entry.linkedEventTime === "registration",
  );
  assert.equal(registration.highlight, true);
  assert.equal(itemClock(registration, amara, show), "10:30");
  assert.equal(amara.items.filter((entry) => entry.formCheck).length, 3);
  assert.equal(amara.packing.length, 6);
  assert.equal(theo.stageTime, "16:45");
  assert.ok(theo.items.length < amara.items.length);

  // Baseline seen stamps mean a fresh demo shows no stage-time banner.
  assert.equal(athleteStageBanner(state, "client-007"), undefined);
  assert.equal(athleteStageBanner(state, "client-014"), undefined);

  const lines = runOfShow(state, show.id);
  assert.ok(lines.some((line) => line.initials === "AL"));
  assert.ok(lines.some((line) => line.initials === "TG"));
  assert.ok(lines.some((line) => line.clock === "16:00"));
  assert.ok(lines.some((line) => line.clock === "16:45"));

  // Idempotent: the revision marker returns the same object.
  assert.equal(adoptShowDayDemo(state, TODAY), state);

  // A missing slice-1 show leaves a fresh workspace alone.
  const noShow = structuredClone(seeded);
  delete noShow.demoSeeds.showDayDemo;
  noShow.competitions = [];
  noShow.competitionEntries = [];
  assert.equal(adoptShowDayDemo(noShow, TODAY), noShow);

  // An existing plan keeps coach edits; only the missing one is restored.
  const edited = structuredClone(seeded);
  delete edited.demoSeeds.showDayDemo;
  edited.showDayPlans = edited.showDayPlans.filter(
    (plan) => plan.id !== SHOW_DAY_DEMO_THEO_PLAN_ID,
  );
  edited.showDayPlans.find(
    (plan) => plan.id === SHOW_DAY_DEMO_AMARA_PLAN_ID,
  ).items[0].title = "Coach edited";
  const adopted = adoptShowDayDemo(edited, TODAY);
  assert.equal(
    adopted.showDayPlans.find((plan) => plan.id === SHOW_DAY_DEMO_AMARA_PLAN_ID)
      .items[0].title,
    "Coach edited",
  );
  assert.ok(
    adopted.showDayPlans.some(
      (plan) => plan.id === SHOW_DAY_DEMO_THEO_PLAN_ID,
    ),
  );
  assert.equal(adopted.demoSeeds.showDayDemo, 1);
});

test("the show-day entry route survives the workspace layout", () => {
  const route = showDayRoute(
    "demo-competition-rhine-valley",
    "demo-entry-amara-rhine",
  );
  assert.deepEqual(route, {
    section: "competitions",
    competition: "demo-competition-rhine-valley",
    entry: "demo-entry-amara-rhine",
    tab: "show-day",
  });
  const value = {
    version: 1,
    panes: [{ id: "p", tabs: [{ id: "t", route }], activeTabId: "t" }],
    focusedPaneId: "p",
    split: 0.5,
  };
  assert.deepEqual(sanitizeLayout(value, route).panes[0].tabs[0].route, route);
  assert.equal(sameRoute(route, { ...route }), true);
  assert.equal(sameRoute(route, { ...route, entry: "other" }), false);
  // The editor tab names the athlete so it reads apart from the competition
  // panel tab that opened it.
  assert.equal(tabTitle(route, seeded), "Show day · Amara Lewis");
});
