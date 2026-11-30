// One-time show-day demo (slice 3): Amara's full Rhine Valley Classic sheet
// and Theo's short schedule at the same show, so Run of show has two athletes.
// Deterministic and idempotent through `demoSeeds.showDayDemo`; a plan that
// already exists for an entry is never replaced.

import {
  COMPETITION_DEMO_CLIENT_ID,
  COMPETITION_DEMO_PHYSIQUE_CLIENT_ID,
  COMPETITION_DEMO_SHOW_ONE_ID,
} from "../competitions/demo";
import type {
  CoachState,
  Competition,
  CompetitionEntry,
  PeakBlock,
  ShowDayItem,
  ShowDayPlan,
} from "../model";
import { addLocalDays, isLocalCalendarDate } from "../targets/model";
import { defaultPlan } from "./show-day-model";

export const SHOW_DAY_DEMO_REVISION = 1 as const;
export const SHOW_DAY_DEMO_AMARA_PLAN_ID = "demo-show-day-amara-rhine";
export const SHOW_DAY_DEMO_THEO_PLAN_ID = "demo-show-day-theo-rhine";

function blockCovering(
  state: CoachState,
  clientId: string,
  date: string,
): PeakBlock | undefined {
  return (state.peakBlocks ?? [])
    .filter((block) => block.clientId === clientId)
    .filter((block) => block.startDate <= date && date <= block.endDate)
    .at(-1);
}

function withSeen(
  state: CoachState,
  clientId: string,
  planId: string,
  seenAt: string,
): CoachState {
  return {
    ...state,
    clients: state.clients.map((client) =>
      client.id === clientId
        ? {
            ...client,
            showDaySeen: { ...(client.showDaySeen ?? {}), [planId]: seenAt },
          }
        : client,
    ),
  };
}

function amaraPlan(
  state: CoachState,
  entry: CompetitionEntry,
  competition: Competition,
  seededAt: string,
): ShowDayPlan {
  const block = blockCovering(
    state,
    entry.clientId,
    addLocalDays(competition.date, -1),
  );
  const plan = defaultPlan(entry, competition, block);
  const day =
    plan.days.find((candidate) => candidate.date === competition.date) ??
    plan.days[0];
  const id = SHOW_DAY_DEMO_AMARA_PLAN_ID;
  let counter = 0;
  const item = (patch: Omit<ShowDayItem, "id" | "dayId">): ShowDayItem => {
    counter += 1;
    return {
      id: `${id}-item-${String(counter).padStart(2, "0")}`,
      dayId: day.id,
      ...patch,
    };
  };
  return {
    ...plan,
    id,
    stageTime: "16:00",
    stageTimeUpdatedAt: seededAt,
    tanning: { company: "Pro Tan", time: "07:30" },
    fluidGuidance:
      "Sip to thirst. Until stage time about 1500 to 2000 ml, Powerade on top.",
    items: [
      ...plan.items,
      item({
        time: "05:30",
        category: "other",
        title: "Wake up",
        body: "Some fluid, morning routine. 2 rounds of posing.",
      }),
      item({
        time: "05:30",
        category: "form-check",
        title: "Live form check with Chris",
        formCheck: true,
      }),
      item({
        time: "07:00",
        category: "meal",
        title: "Meal 1",
        body: "20 g oats, 40 g Himmeltau, 10 g nut butter, 75 g chicken, 2 g salt",
      }),
      item({
        time: "07:30",
        category: "tanning",
        title: "Tanning · Base coat",
      }),
      item({
        time: "09:00",
        category: "form-check",
        title: "Form check to Chris",
        formCheck: true,
      }),
      item({
        time: "10:00",
        category: "tanning",
        title: "Tanning · Top coat",
      }),
      item({
        linkedEventTime: "registration",
        category: "registration",
        title: "Registration",
        highlight: true,
      }),
      item({
        time: "11:00",
        category: "meal",
        title: "Meal 2",
        body: "60 g Himmeltau / rice pudding, 20 g dark chocolate, 75 g chicken, 2 g salt",
      }),
      item({
        time: "11:30",
        category: "hair-makeup",
        title: "Make-up",
      }),
      item({
        time: "13:00",
        category: "form-check",
        title: "Form check to Chris",
        formCheck: true,
      }),
      item({
        offsetMinutes: -90,
        category: "meal",
        title: "About 90 min pre-stage",
        body: "4 corn cakes, 20 g rice syrup or honey, 2 dates, 1 g salt",
      }),
      item({
        offsetMinutes: -60,
        category: "fluid",
        title: "About 60 min pre-stage",
        body: "Pump booster, sip slowly, 1 g extra salt. Sip Powerade while pumping.",
      }),
      item({
        offsetMinutes: -20,
        category: "pump-up",
        title: "Pump-up · Glaze",
      }),
      item({ offsetMinutes: 0, category: "stage", title: "Stage" }),
    ],
    packing: [
      "Bikini + backup suit",
      "Posing heels",
      "Tanning touch-up",
      "Powerade",
      "Resistance bands",
      "Phone charger",
    ].map((text, index) => ({
      id: `${id}-pack-${index + 1}`,
      text,
      done: false,
    })),
  };
}

function theoPlan(
  entry: CompetitionEntry,
  competition: Competition,
  seededAt: string,
): ShowDayPlan {
  const plan = defaultPlan(entry, competition);
  const day = plan.days[0];
  const id = SHOW_DAY_DEMO_THEO_PLAN_ID;
  let counter = 0;
  const item = (patch: Omit<ShowDayItem, "id" | "dayId">): ShowDayItem => {
    counter += 1;
    return {
      id: `${id}-item-${String(counter).padStart(2, "0")}`,
      dayId: day.id,
      ...patch,
    };
  };
  return {
    ...plan,
    id,
    stageTime: "16:45",
    stageTimeUpdatedAt: seededAt,
    items: [
      item({
        time: "09:30",
        category: "other",
        title: "Wake up",
        body: "Morning routine, 1 round of posing.",
      }),
      item({
        linkedEventTime: "registration",
        category: "registration",
        title: "Registration",
        highlight: true,
      }),
      item({
        time: "11:30",
        category: "meal",
        title: "Meal 1",
        body: "Rice, chicken, 2 g salt",
      }),
      item({
        offsetMinutes: -60,
        category: "pump-up",
        title: "Pump-up",
      }),
      item({
        offsetMinutes: -30,
        category: "glaze",
        title: "Glaze and oil",
      }),
      item({ offsetMinutes: 0, category: "stage", title: "Stage" }),
    ],
    packing: ["Trunks", "Posing oil", "Competitor number", "Water"].map(
      (text, index) => ({
        id: `${id}-pack-${index + 1}`,
        text,
        done: false,
      }),
    ),
  };
}

/**
 * Seed the demo schedules once. Requires the slice-1 show and Amara's entry;
 * Theo's short plan is added when his entry exists too. Existing plans for
 * either entry stay untouched.
 */
export function adoptShowDayDemo(state: CoachState, today: string): CoachState {
  if (state.demoSeeds?.showDayDemo === SHOW_DAY_DEMO_REVISION) return state;
  if (!isLocalCalendarDate(today)) return state;
  const show = (state.competitions ?? []).find(
    (competition) => competition.id === COMPETITION_DEMO_SHOW_ONE_ID,
  );
  const amaraEntry = (state.competitionEntries ?? []).find(
    (entry) =>
      entry.competitionId === COMPETITION_DEMO_SHOW_ONE_ID &&
      entry.clientId === COMPETITION_DEMO_CLIENT_ID,
  );
  if (!show || !amaraEntry) return state;
  const theoEntry = (state.competitionEntries ?? []).find(
    (entry) =>
      entry.competitionId === COMPETITION_DEMO_SHOW_ONE_ID &&
      entry.clientId === COMPETITION_DEMO_PHYSIQUE_CLIENT_ID,
  );

  // Deterministic stamp (the adoption day): a second seed in the same test or
  // browser session is deep-equal, and the demo athlete has already seen it.
  const seededAt = `${today}T09:00:00.000Z`;
  const existing = state.showDayPlans ?? [];
  const added: ShowDayPlan[] = [];
  if (!existing.some((plan) => plan.entryId === amaraEntry.id))
    added.push(amaraPlan(state, amaraEntry, show, seededAt));
  if (
    theoEntry &&
    !existing.some((plan) => plan.entryId === theoEntry.id) &&
    !added.some((plan) => plan.entryId === theoEntry.id)
  )
    added.push(theoPlan(theoEntry, show, seededAt));

  let next: CoachState = {
    ...state,
    ...(added.length ? { showDayPlans: [...existing, ...added] } : {}),
    demoSeeds: { ...state.demoSeeds, showDayDemo: SHOW_DAY_DEMO_REVISION },
  };
  for (const plan of added) {
    const entry = (state.competitionEntries ?? []).find(
      (candidate) => candidate.id === plan.entryId,
    );
    if (entry) next = withSeen(next, entry.clientId, plan.id, seededAt);
  }
  return next;
}
