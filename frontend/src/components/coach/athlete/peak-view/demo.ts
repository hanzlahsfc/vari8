// One-time peak demo (slice 2a): a 24-day block for Amara around the slice-1
// Rhine Valley Classic, its day types and a handful of day overrides. All data
// is relative to the adoption day and deterministic; `demoSeeds.peakDemo`
// makes it run once. No coach-defined prescription column is seeded — the owner
// adds her own. Tracked values stay in `client.tracking`; the block holds only
// what the coach prescribed.

import {
  COMPETITION_DEMO_SEASON_ID,
  COMPETITION_DEMO_SHOW_ONE_ID,
} from "../../competitions/demo";
import {
  type CoachClient,
  type CoachState,
  eventsBetween,
  type PeakBlock,
  type PeakDay,
} from "../../model";
import { addLocalDays, isLocalCalendarDate } from "../../targets/model";
import { withTrackingValue } from "../../tracking/data";
import { nutritionForDate } from "../timeline";
import {
  blockDates,
  createBlock,
  DEFAULT_DAY_TYPES,
  daysBetween,
  defaultDayTypes,
  prescriptionFor,
  setCheckIn,
  setDayNutrition,
} from "./peak-model";

export const PEAK_DEMO_REVISION = 1 as const;
export const PEAK_DEMO_CLIENT_ID = "client-007";
export const PEAK_DEMO_BLOCK_ID = "demo-peak-block";

const dateAt = (today: string, offset: number) => addLocalDays(today, offset);

function blockOn(state: CoachState): PeakBlock | undefined {
  return (state.peakBlocks ?? []).find(
    (block) => block.id === PEAK_DEMO_BLOCK_ID,
  );
}

function writeDay(
  state: CoachState,
  date: string,
  patch: Partial<PeakDay>,
  now: string,
): CoachState {
  return {
    ...state,
    peakBlocks: (state.peakBlocks ?? []).map((block) =>
      block.id === PEAK_DEMO_BLOCK_ID
        ? {
            ...block,
            days: {
              ...block.days,
              [date]: { ...(block.days[date] ?? {}), ...patch, updatedAt: now },
            },
          }
        : block,
    ),
  };
}

/** Highest-carb meal-plan variant, when the plan offers one. */
function highVariant(client: CoachClient, date: string) {
  const plan = nutritionForDate(client, date).plan;
  if (!plan || !("variants" in plan)) return undefined;
  return plan.variants.find((variant) => /high/i.test(variant.label));
}

/**
 * Seed Amara's peak block once. Requires the slice-1 competition demo (season
 * and show), so a workspace without it simply skips.
 */
export function adoptPeakDemo(state: CoachState, today: string): CoachState {
  if (state.demoSeeds?.peakDemo === PEAK_DEMO_REVISION) return state;
  if (!isLocalCalendarDate(today)) return state;
  const amara = state.clients.find(
    (client) => client.id === PEAK_DEMO_CLIENT_ID,
  );
  const show = (state.competitions ?? []).find(
    (competition) => competition.id === COMPETITION_DEMO_SHOW_ONE_ID,
  );
  const entry = (state.competitionEntries ?? []).find(
    (candidate) =>
      candidate.competitionId === COMPETITION_DEMO_SHOW_ONE_ID &&
      candidate.clientId === PEAK_DEMO_CLIENT_ID,
  );
  if (!amara || !show || !entry || !isLocalCalendarDate(show.date))
    return state;

  const seeded: CoachState = {
    ...state,
    demoSeeds: { ...state.demoSeeds, peakDemo: PEAK_DEMO_REVISION },
  };
  if (blockOn(seeded)) return seeded;

  const startDate = dateAt(today, -9);
  const endDate = addLocalDays(show.date, 2);
  const showDate = show.date;
  // One moment for the whole seed: it stamps every day and is also the
  // athlete's "seen" baseline, so a fresh demo shows no update markers.
  const seededAt = new Date().toISOString();
  const stamp = () => seededAt;

  // Workspace list: keep the coach's own types, add the starting set if absent.
  const dayTypes = [...(state.dayTypes ?? [])];
  for (const type of defaultDayTypes())
    if (!dayTypes.some((candidate) => candidate.id === type.id))
      dayTypes.push(type);

  let next = createBlock(
    { ...seeded, dayTypes },
    {
      id: PEAK_DEMO_BLOCK_ID,
      clientId: PEAK_DEMO_CLIENT_ID,
      startDate,
      endDate,
      seasonId: COMPETITION_DEMO_SEASON_ID,
    },
  );

  const assign = (offset: number, type: DayTypeIndex) => {
    const date = dateAt(today, offset);
    if (date < startDate || date > endDate) return;
    next = writeDay(
      next,
      date,
      { dayTypeId: DEFAULT_DAY_TYPES[type].id },
      stamp(),
    );
  };

  // Diet baseline for the first week, Linear load for 4 days, Load / taper /
  // hold through the day before the show, Reverse after. Show day is derived.
  const showOffset = daysBetween(today, showDate);
  for (let offset = -9; offset <= -3; offset += 1) assign(offset, 0);
  for (let offset = -2; offset <= 1; offset += 1) assign(offset, 1);
  for (let offset = 2; offset <= showOffset - 1; offset += 1) assign(offset, 2);
  assign(showOffset + 1, 4);
  assign(showOffset + 2, 4);

  // Nutrition: higher carbs on the four load days, only where the normal plan
  // already differs (setDayNutrition writes nothing when it matches).
  for (let offset = -2; offset <= 1; offset += 1) {
    const date = dateAt(today, offset);
    if (date < startDate || date > endDate) continue;
    const client = next.clients.find(
      (candidate) => candidate.id === PEAK_DEMO_CLIENT_ID,
    );
    if (!client) break;
    const high = highVariant(client, date);
    const normal = prescriptionFor(next, PEAK_DEMO_CLIENT_ID, date).nutrition;
    if (high && high.id !== normal.optionId)
      next = setDayNutrition(
        next,
        PEAK_DEMO_CLIENT_ID,
        date,
        { kind: "variant", optionId: high.id },
        stamp(),
      );
  }

  const relative = (offset: number) => dateAt(today, offset);
  const showRelative = (offset: number) => addLocalDays(showDate, offset);
  // Last three prep days: salt and water.
  const lastThree: [number, number, number][] = [
    [-3, 16, 6.5],
    [-2, 14, 6],
    [-1, 12, 5.5],
  ];
  for (const [offset, salt, liters] of lastThree) {
    const date = showRelative(offset);
    if (date < startDate || date > endDate) continue;
    next = writeDay(next, date, { salt, water: { liters } }, stamp());
  }
  // Peel and shave two days before.
  next = writeDay(next, showRelative(-2), { peel: true, shave: true }, stamp());
  // Pump, travel and the coach note the day before the show.
  next = writeDay(
    next,
    showRelative(-1),
    {
      training: { label: "Upper pump", intensity: "pump" },
      travel: "Train to Koblenz 9:30",
      coachNote: "Tan at 7:00, pump at 10:30. Stay off your feet.",
    },
    stamp(),
  );
  // Show day is a rest day; the show-day schedule lives on the entry.
  next = writeDay(next, showDate, { training: { rest: true } }, stamp());
  // Cardio zero on the last two days.
  for (const offset of [-2, -1])
    next = writeDay(next, showRelative(offset), { cardioMinutes: 0 }, stamp());

  // Check-in every three days, except where a recurring check-in already sits.
  for (let offset = -7; offset <= showOffset + 2; offset += 3) {
    const date = relative(offset);
    if (date < startDate || date > endDate || date === showDate) continue;
    const hasRecurring = eventsBetween(next, date, date).some(
      (event) =>
        event.clientId === PEAK_DEMO_CLIENT_ID && event.origin === "Recurring",
    );
    if (!hasRecurring) next = setCheckIn(next, PEAK_DEMO_CLIENT_ID, date, true);
  }

  // Evening bodyweight for the past block days: AM + 0.6–1.0 kg, deterministic.
  const trackedClient = next.clients.find(
    (candidate) => candidate.id === PEAK_DEMO_CLIENT_ID,
  );
  if (trackedClient) {
    let updated = trackedClient;
    const block = blockOn(next);
    const dates = block
      ? Object.keys(block.days)
          .filter((date) => date >= startDate && date < today)
          .sort()
      : [];
    dates.forEach((date, index) => {
      const trackingEntry = updated.tracking?.entries.find(
        (candidate) => candidate.date === date,
      );
      const morning = trackingEntry?.values.weight;
      if (typeof morning !== "number") return;
      if (typeof trackingEntry?.values["weight-pm"] === "number") return;
      const offset = 0.6 + 0.1 * (index % 5);
      updated = withTrackingValue(
        updated,
        date,
        "weight-pm",
        Math.round((morning + offset) * 10) / 10,
      );
    });
    next = {
      ...next,
      clients: next.clients.map((candidate) =>
        candidate.id === PEAK_DEMO_CLIENT_ID ? updated : candidate,
      ),
    };
  }

  // The demo athlete has already seen what was seeded: baseline every block
  // day at the seeding moment, so only a later coach edit shows as updated.
  const seededBlock = blockOn(next);
  if (seededBlock) {
    const peakSeen: Record<string, string> = {};
    for (const date of blockDates(seededBlock)) peakSeen[date] = seededAt;
    next = {
      ...next,
      clients: next.clients.map((candidate) =>
        candidate.id === PEAK_DEMO_CLIENT_ID
          ? {
              ...candidate,
              peakSeen: { ...(candidate.peakSeen ?? {}), ...peakSeen },
            }
          : candidate,
      ),
    };
  }

  return next;
}

type DayTypeIndex = 0 | 1 | 2 | 4;
