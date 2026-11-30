import assert from "node:assert/strict";
import test from "node:test";
import { isCoachState, seedState } from "../model.ts";
import { sanitizeLayout, sameRoute, tabIcon, tabTitle } from "../workspace-layout.ts";
import { adoptCompetitionDemo } from "./demo.ts";
import {
  DIVISIONS,
  FEDERATION_GROUPS,
  deadlineReminders,
  entriesFor,
  lastEntry,
  migrateContestDates,
  nextDeadline,
  nextEntry,
  outLabel,
  planBack,
  prepSubline,
  seasonRange,
  xOf,
} from "./model.ts";

const TODAY = "2026-11-02";
const seeded = seedState(TODAY);

/** Seed state with the competition demo removed, for hand-built fixtures. */
const cleanState = () => {
  const state = structuredClone(seeded);
  delete state.seasons;
  delete state.competitions;
  delete state.competitionEntries;
  return state;
};

const competition = (id, name, date, extra = {}) => ({
  id,
  name,
  date,
  ...extra,
});

const entry = (
  id,
  competitionId,
  clientId,
  status = "planned",
  extra = {},
) => ({
  id,
  competitionId,
  clientId,
  divisions: [],
  status,
  ...extra,
});

test("division and federation references follow the fixed owner lists", () => {
  assert.deepEqual(
    DIVISIONS.map((division) => division.id),
    [
      "fit-model",
      "bikini",
      "wellness",
      "figure",
      "womens-physique",
      "womens-bodybuilding",
      "mens-physique",
      "classic-physique",
      "mens-bodybuilding",
    ],
  );
  assert.equal(DIVISIONS[1].label, "Bikini");
  assert.equal(FEDERATION_GROUPS.length, 4);
  const suggestions = FEDERATION_GROUPS.flatMap(
    (group) => group.federations,
  );
  for (const name of ["PCA", "WNBF", "IFBB", "NPC", "GNBF"]) {
    assert.ok(suggestions.some((value) => value.startsWith(name)), name);
  }
});

test("weeks-out copy switches from days to weeks at fourteen days", () => {
  assert.equal(outLabel("2026-11-02", TODAY), "Show day");
  assert.equal(outLabel("2026-11-03", TODAY), "1 day out");
  assert.equal(outLabel("2026-11-15", TODAY), "13 days out");
  assert.equal(outLabel("2026-11-16", TODAY), "14 days out");
  assert.equal(outLabel("2026-11-17", TODAY), "3 weeks out");
  assert.equal(outLabel("2026-12-28", TODAY), "8 weeks out");
  assert.equal(outLabel("2026-10-26", TODAY), "1 week ago");
});

test("entry lookups follow the earliest non-withdrawn show", () => {
  const state = cleanState();
  state.competitions = [
    competition("c-late", "Late Show", "2026-12-01"),
    competition("c-soon", "Soon Show", "2026-11-20"),
    competition("c-past", "Past Show", "2026-10-01"),
  ];
  state.competitionEntries = [
    entry("e-late", "c-late", "client-007"),
    entry("e-soon", "c-soon", "client-007"),
    entry("e-past", "c-past", "client-007", "competed"),
    entry("e-other", "c-soon", "client-001"),
  ];

  assert.equal(entriesFor(state, "client-007").length, 3);
  assert.equal(nextEntry(state, "client-007", TODAY).competition.id, "c-soon");
  assert.equal(nextEntry(state, "client-007", TODAY).entry.id, "e-soon");
  assert.equal(lastEntry(state, "client-007", TODAY).competition.id, "c-past");

  state.competitionEntries.find((item) => item.id === "e-soon").status =
    "withdrawn";
  assert.equal(nextEntry(state, "client-007", TODAY).competition.id, "c-late");
  assert.equal(nextEntry(state, "client-001", TODAY).entry.id, "e-other");

  // Same-day shows break ties by name, independent of insert order.
  state.competitions.push(
    competition("c-zed", "Zed Classic", "2026-11-25"),
    competition("c-alpha", "Alpha Open", "2026-11-25"),
  );
  state.competitionEntries.push(
    entry("e-zed", "c-zed", "client-007"),
    entry("e-alpha", "c-alpha", "client-007"),
  );
  assert.equal(nextEntry(state, "client-007", TODAY).competition.name, "Alpha Open");

  assert.equal(nextEntry(state, "client-007", "2027-01-01"), undefined);
});

test("prep subline appends one show, two shows or the reverse countdown", () => {
  const state = cleanState();
  const amara = state.clients.find((client) => client.id === "client-007");
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15",
  );

  state.competitions = [
    competition("c-one", "Rhine Valley Classic", "2026-11-23"),
  ];
  state.competitionEntries = [entry("e-one", "c-one", "client-007")];
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15 · 3 weeks out · Rhine Valley Classic",
  );

  state.competitions.push(
    competition("c-two", "Nordic Natural Open", "2027-01-18"),
  );
  state.competitionEntries.push(entry("e-two", "c-two", "client-007"));
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15 · 3 weeks out · Rhine Valley Classic, then Nordic Natural Open 8 weeks later",
  );

  // Withdrawn shows never drive the subline.
  state.competitionEntries.find((item) => item.id === "e-two").status =
    "withdrawn";
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15 · 3 weeks out · Rhine Valley Classic",
  );

  // After the last show: weeks since, then nothing beyond twelve weeks.
  state.competitions = [
    competition("c-done", "Rhine Valley Classic", "2026-10-19"),
  ];
  state.competitionEntries = [
    entry("e-done", "c-done", "client-007", "competed"),
  ];
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15 · 2 weeks since Rhine Valley Classic",
  );

  state.competitions[0].date = "2026-07-01";
  assert.equal(
    prepSubline(state, amara, TODAY),
    "Contest prep · Week 7 of 15",
  );
});

test("plan back anchors prep before the show and appends reverse", () => {
  const phases = [
    {
      id: "phase-prep",
      name: "Contest prep",
      startDate: "2026-09-21",
      durationWeeks: 15,
    },
    {
      id: "phase-recovery",
      name: "Recovery",
      startDate: "2027-01-04",
      durationWeeks: 6,
    },
  ];
  const withReverse = planBack(phases, "2027-01-10", 16, 4);
  assert.deepEqual(
    withReverse.before.map((phase) => phase.startDate),
    ["2026-09-21", "2027-01-04"],
  );
  assert.deepEqual(
    withReverse.after.map((phase) => [
      phase.name,
      phase.startDate,
      phase.durationWeeks,
    ]),
    [
      ["Contest prep", "2026-09-20", 16],
      ["Reverse", "2027-01-10", 4],
      ["Recovery", "2027-02-07", 6],
    ],
  );

  const withoutReverse = planBack(phases, "2027-01-10", 16);
  assert.deepEqual(
    withoutReverse.after.map((phase) => [
      phase.name,
      phase.startDate,
      phase.durationWeeks,
    ]),
    [
      ["Contest prep", "2026-09-20", 16],
      ["Recovery", "2027-01-10", 6],
    ],
  );

  const fromNothing = planBack(undefined, "2027-01-10", 12);
  assert.deepEqual(fromNothing.before, []);
  assert.deepEqual(
    fromNothing.after.map((phase) => [
      phase.name,
      phase.startDate,
      phase.durationWeeks,
    ]),
    [["Prep", "2026-10-18", 12]],
  );
  // The first phase ends the day before show day.
  assert.equal(fromNothing.after[0].startDate, "2026-10-18");
});

test("deadline reminders respect status, the two-week window and attendance", () => {
  const state = cleanState();
  state.competitions = [
    competition("c-one", "Rhine Valley Classic", "2026-11-14", {
      registrationDeadline: "2026-11-07",
      deadlines: [
        { id: "d-posing", label: "Posing music", date: "2026-11-16" },
        { id: "d-late", label: "Too far", date: "2026-11-17" },
      ],
      attendance: "going",
    }),
    competition("c-two", "Nordic Natural Open", "2026-12-20", {
      registrationDeadline: "2026-11-16",
      attendance: "remote",
    }),
    competition("c-far", "Far Show", "2027-01-20", { attendance: "going" }),
  ];
  state.competitionEntries = [
    entry("e-one", "c-one", "client-007", "registered"),
    entry("e-two", "c-two", "client-007", "planned"),
    entry("e-far", "c-far", "client-007", "planned"),
  ];

  const reminders = deadlineReminders(state, TODAY);
  assert.deepEqual(
    reminders.map((item) => [item.kind, item.label, item.date]),
    [
      ["show", "Rhine Valley Classic", "2026-11-14"],
      ["deadline", "Posing music", "2026-11-16"],
      ["deadline", "Registration", "2026-11-16"],
    ],
  );
  assert.equal(reminders[0].daysLeft, 12);
  assert.equal(reminders[2].competitionId, "c-two");
  assert.equal(reminders[2].clientId, "client-007");

  // A planned entry re-enables registration; duplicates collapse to one row.
  state.competitionEntries.find((item) => item.id === "e-one").status =
    "planned";
  state.competitionEntries.push(
    entry("e-one-other", "c-one", "client-014", "planned"),
  );
  const withRegistration = deadlineReminders(state, TODAY);
  assert.equal(
    withRegistration.filter(
      (item) =>
        item.kind === "deadline" &&
        item.competitionId === "c-one" &&
        item.label === "Registration",
    ).length,
    1,
  );
  assert.equal(withRegistration[0].date, "2026-11-07");
  assert.equal(withRegistration[0].daysLeft, 5);
  assert.ok(!withRegistration.some((item) => item.label === "Too far"));
  // The far show is outside the coach's 30-day attendance window.
  assert.ok(!withRegistration.some((item) => item.competitionId === "c-far"));
});

test("next deadline reads registration for planned entries and stays urgent under a week", () => {
  const state = cleanState();
  state.competitions = [
    competition("c-one", "Rhine Valley Classic", "2026-11-25", {
      registrationDeadline: "2026-11-25",
      deadlines: [{ id: "d-posing", label: "Posing music", date: "2026-12-01" }],
    }),
  ];
  state.competitionEntries = [entry("e-one", "c-one", "client-007", "planned")];

  const later = nextDeadline(state.competitions[0], state.competitionEntries, TODAY);
  assert.equal(later.text, "Registration in 23 days");
  assert.equal(later.label, "Registration");
  assert.equal(later.daysLeft, 23);
  assert.equal(later.urgent, false);

  state.competitions[0].registrationDeadline = "2026-11-08";
  const soon = nextDeadline(state.competitions[0], state.competitionEntries, TODAY);
  assert.equal(soon.text, "Registration in 6 days");
  assert.equal(soon.urgent, true);

  state.competitionEntries[0].status = "registered";
  const registered = nextDeadline(
    state.competitions[0],
    state.competitionEntries,
    TODAY,
  );
  assert.equal(registered.text, "Posing music in 29 days");
  assert.equal(registered.urgent, false);

  state.competitions[0].deadlines = [];
  assert.equal(
    nextDeadline(state.competitions[0], state.competitionEntries, TODAY),
    undefined,
  );
});

test("season range uses a named season or the next six or twelve months", () => {
  const state = cleanState();
  const six = seasonRange(state, undefined, 6, "2026-11-17");
  assert.equal(six.startDate, "2026-11-01");
  assert.equal(six.endDate, "2027-04-30");

  const twelve = seasonRange(state, undefined, 12, "2026-11-17");
  assert.equal(twelve.startDate, "2026-11-01");
  assert.equal(twelve.endDate, "2027-10-31");

  const named = seasonRange(
    {
      ...state,
      seasons: [
        {
          id: "s-fall",
          name: "Fall 2026",
          startDate: "2026-09-01",
          endDate: "2026-12-31",
        },
      ],
    },
    "s-fall",
    6,
    "2026-11-17",
  );
  assert.deepEqual(named, {
    startDate: "2026-09-01",
    endDate: "2026-12-31",
    seasonId: "s-fall",
    name: "Fall 2026",
  });

  assert.equal(xOf("2026-11-01", twelve), 0);
  assert.equal(xOf("2027-10-31", twelve), 1);
  assert.equal(xOf("2020-01-01", twelve), 0);
  assert.equal(xOf("2030-01-01", twelve), 1);
  const middle = xOf("2027-05-01", twelve);
  assert.ok(middle > 0.49 && middle < 0.51, String(middle));
});

test("contest-date migration creates one planned entry and is idempotent", () => {
  const base = cleanState();
  base.clients = base.clients.map((client) => ({
    ...client,
    contestDate: undefined,
  }));
  const withDate = {
    ...base,
    clients: base.clients.map((client) =>
      client.id === "client-008"
        ? { ...client, contestDate: "2026-10-03" }
        : client,
    ),
  };

  const migrated = migrateContestDates(withDate);
  assert.equal(migrated.competitions.length, 1);
  assert.equal(migrated.competitions[0].name, "Show on 3 Oct");
  assert.equal(migrated.competitions[0].date, "2026-10-03");
  assert.equal(migrated.competitionEntries.length, 1);
  const [created] = migrated.competitionEntries;
  assert.equal(created.clientId, "client-008");
  assert.equal(created.competitionId, migrated.competitions[0].id);
  assert.equal(created.status, "planned");
  assert.deepEqual(created.divisions, []);
  assert.equal(created.result, undefined);
  assert.equal(isCoachState(migrated), true);
  // contestDate stays in the guard, so the athlete still loads.
  assert.equal(
    migrated.clients.find((client) => client.id === "client-008").contestDate,
    "2026-10-03",
  );

  const again = migrateContestDates(migrated);
  assert.equal(again, migrated);
  assert.equal(again.competitions.length, 1);
  assert.equal(again.competitionEntries.length, 1);

  // Existing entries win: no migration competition is invented.
  const skips = migrateContestDates({
    ...withDate,
    competitions: [competition("c-existing", "Existing Show", "2026-12-01")],
    competitionEntries: [
      entry("e-existing", "c-existing", "client-008", "registered"),
    ],
  });
  assert.equal(skips.competitions.length, 1);
  assert.equal(skips.competitionEntries.length, 1);

  // Two-digit days keep the short month name.
  const twentyThird = migrateContestDates({
    ...withDate,
    clients: withDate.clients.map((client) =>
      client.id === "client-008"
        ? { ...client, contestDate: "2026-10-23" }
        : client,
    ),
  });
  assert.equal(twentyThird.competitions[0].name, "Show on 23 Oct");
});

test("competition demo adopts once, relative to its day, and leaves revisions alone", () => {
  const state = structuredClone(seeded);
  assert.equal(state.demoSeeds.competitionDemo, 1);
  assert.equal(state.demoSeeds.athleteDataDemo, 23);
  assert.equal(state.demoSeeds.trainingLogDemo, 9);
  assert.equal(state.demoSeeds.athleteProfileDemo, 1);
  assert.equal(state.demoSeeds.clientAppDemo, 1);
  assert.equal(isCoachState(state), true);

  assert.equal(state.seasons.length, 1);
  assert.deepEqual(state.seasons[0], {
    id: "demo-season-current",
    name: "Winter 2026/27",
    startDate: "2026-11-01",
    endDate: "2027-02-28",
  });

  const [rhine, nordic] = state.competitions;
  assert.equal(rhine.name, "Rhine Valley Classic");
  assert.equal(rhine.federation, "PCA");
  assert.equal(rhine.drugTested, undefined);
  assert.equal(rhine.date, "2026-11-14");
  assert.equal(rhine.venue, "Stadthalle");
  assert.equal(rhine.city, "Koblenz");
  assert.equal(rhine.registrationDeadline, "2026-11-07");
  assert.deepEqual(rhine.deadlines.map((item) => item.label), ["Posing music"]);
  assert.equal(rhine.deadlines[0].date, "2026-11-07");
  assert.deepEqual(rhine.times, {
    registration: "2026-11-14T10:30",
    prejudging: "2026-11-14T12:00",
    finals: "2026-11-14T18:00",
  });
  assert.equal(rhine.attendance, "going");
  assert.deepEqual(rhine.travel, {
    arrive: "2026-11-13",
    hotel: "Hotel am Rhein",
  });

  const amara = state.clients.find((client) => client.id === "client-007");
  assert.equal(nordic.name, "Nordic Natural Open");
  assert.equal(nordic.federation, "WNBF");
  assert.equal(nordic.drugTested, true);
  assert.equal(nordic.date, amara.contestDate);
  assert.equal(nordic.date, "2027-01-03");
  assert.equal(nordic.registrationDeadline, "2026-12-14");
  assert.equal(nordic.attendance, "remote");

  const byId = Object.fromEntries(
    state.competitionEntries.map((item) => [item.id, item]),
  );
  assert.equal(state.competitionEntries.length, 4);
  assert.equal(byId["demo-entry-amara-rhine"].status, "registered");
  assert.deepEqual(byId["demo-entry-amara-rhine"].divisions, ["bikini"]);
  assert.equal(byId["demo-entry-amara-rhine"].classLabel, "Open 163 cm");
  assert.equal(byId["demo-entry-amara-nordic"].status, "planned");
  assert.equal(byId["demo-entry-theo-rhine"].clientId, "client-014");
  assert.deepEqual(byId["demo-entry-theo-rhine"].divisions, ["mens-physique"]);
  assert.equal(byId["demo-entry-theo-rhine"].status, "registered");
  assert.equal(byId["demo-entry-eva-nordic"].clientId, "client-015");
  assert.equal(byId["demo-entry-eva-nordic"].status, "considering");

  // The migration runs after adoption: no duplicate "Show on" competition.
  assert.ok(!state.competitions.some((item) => item.name.startsWith("Show on")));
  assert.equal(migrateContestDates(state), state);
  assert.equal(adoptCompetitionDemo(state, "2026-11-02"), state);
});

test("competition routes survive the workspace layout", () => {
  const route = {
    section: "competitions",
    tab: "season",
    competition: "demo-competition-rhine-valley",
  };
  const value = {
    version: 1,
    panes: [{ id: "p", tabs: [{ id: "t", route }], activeTabId: "t" }],
    focusedPaneId: "p",
    split: 0.5,
  };
  assert.deepEqual(sanitizeLayout(value, route).panes[0].tabs[0].route, route);
  assert.equal(sameRoute(route, { ...route }), true);
  assert.equal(
    sameRoute(route, { section: "competitions", tab: "season" }),
    false,
  );
  assert.equal(tabTitle(route, seeded), "Rhine Valley Classic");
  assert.equal(
    tabTitle({ section: "competitions", tab: "list" }, seeded),
    "Competitions",
  );
  assert.equal(tabIcon({ section: "competitions" }), "Trophy");
});

test("a saved workspace without competition keys still loads", () => {
  const saved = structuredClone(seeded);
  delete saved.seasons;
  delete saved.competitions;
  delete saved.competitionEntries;
  delete saved.demoSeeds.competitionDemo;
  assert.equal(isCoachState(JSON.parse(JSON.stringify(saved))), true);
  assert.equal(nextEntry(saved, "client-007", TODAY), undefined);
  assert.deepEqual(entriesFor(saved, "client-007"), []);

  assert.equal(
    isCoachState({ ...saved, competitions: [{ id: "c" }] }),
    false,
  );
  assert.equal(
    isCoachState({
      ...saved,
      competitionEntries: [
        {
          id: "e",
          competitionId: "c",
          clientId: "client-007",
          divisions: ["not-a-division"],
          status: "planned",
        },
      ],
    }),
    false,
  );
  assert.equal(
    isCoachState({ ...saved, seasons: [{ id: "s", name: "Bad dates" }] }),
    false,
  );
  assert.equal(
    isCoachState({
      ...saved,
      competitions: [
        {
          id: "c",
          name: "Local Time",
          date: "2026-11-14",
          times: { finals: "18:00" },
        },
      ],
    }),
    false,
  );
});
