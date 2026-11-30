import type {
  CoachState,
  Competition,
  CompetitionEntry,
  Season,
} from "../model";
import { addLocalDays, isLocalCalendarDate } from "../targets/model";

export const COMPETITION_DEMO_REVISION = 1 as const;
export const COMPETITION_DEMO_CLIENT_ID = "client-007";
/** Men's Physique entry at the first show. */
export const COMPETITION_DEMO_PHYSIQUE_CLIENT_ID = "client-014";
/** Considering entry at the second show. */
export const COMPETITION_DEMO_CONSIDERING_CLIENT_ID = "client-015";

export const COMPETITION_DEMO_SEASON_ID = "demo-season-current";
export const COMPETITION_DEMO_SHOW_ONE_ID = "demo-competition-rhine-valley";
export const COMPETITION_DEMO_SHOW_TWO_ID = "demo-competition-nordic-natural";

/** Season label for a 1-based month number (northern hemisphere). */
function seasonLabel(month: number): string {
  if (month === 12 || month <= 2) return "Winter";
  if (month <= 5) return "Spring";
  if (month <= 8) return "Summer";
  return "Fall";
}

function lastDayOfMonth(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/**
 * One-time demo for competition planning: a season derived from today, two
 * fictional shows and four entries. Relative to the adoption day and
 * idempotent through `demoSeeds.competitionDemo`.
 */
export function adoptCompetitionDemo(
  state: CoachState,
  today: string,
): CoachState {
  if (state.demoSeeds?.competitionDemo === COMPETITION_DEMO_REVISION)
    return state;
  const amara = state.clients.find(
    (client) => client.id === COMPETITION_DEMO_CLIENT_ID,
  );
  if (!amara) return state;

  // Season: first of this month through the end of the month three later.
  const [year, month] = today.split("-").map(Number);
  const startDate = `${today.slice(0, 7)}-01`;
  const endMonthIndex = month - 1 + 3;
  const endDate = lastDayOfMonth(year, endMonthIndex + 1);
  const [endYear, endMonth] = endDate.split("-").map(Number);
  const name =
    endYear === year
      ? `${seasonLabel(endMonth)} ${year}`
      : `${seasonLabel(endMonth)} ${year}/${String(endYear).slice(2)}`;
  const season: Season = {
    id: COMPETITION_DEMO_SEASON_ID,
    name,
    startDate,
    endDate,
  };

  const showOneDate = addLocalDays(today, 12);
  const contestDate = amara.contestDate;
  const showTwoDate =
    contestDate &&
    isLocalCalendarDate(contestDate) &&
    contestDate >= addLocalDays(today, 30)
      ? contestDate
      : addLocalDays(today, 56);

  const showOne: Competition = {
    id: COMPETITION_DEMO_SHOW_ONE_ID,
    name: "Rhine Valley Classic",
    federation: "PCA",
    date: showOneDate,
    venue: "Stadthalle",
    city: "Koblenz",
    registrationDeadline: addLocalDays(today, 5),
    deadlines: [
      {
        id: "demo-deadline-rhine-posing",
        label: "Posing music",
        date: addLocalDays(today, 5),
      },
    ],
    times: {
      registration: `${showOneDate}T10:30`,
      prejudging: `${showOneDate}T12:00`,
      finals: `${showOneDate}T18:00`,
    },
    attendance: "going",
    travel: {
      arrive: addLocalDays(showOneDate, -1),
      hotel: "Hotel am Rhein",
    },
  };

  const showTwo: Competition = {
    id: COMPETITION_DEMO_SHOW_TWO_ID,
    name: "Nordic Natural Open",
    federation: "WNBF",
    drugTested: true,
    date: showTwoDate,
    registrationDeadline: addLocalDays(showTwoDate, -20),
    attendance: "remote",
  };

  const entries: CompetitionEntry[] = [
    {
      id: "demo-entry-amara-rhine",
      competitionId: showOne.id,
      clientId: COMPETITION_DEMO_CLIENT_ID,
      divisions: ["bikini"],
      classLabel: "Open 163 cm",
      status: "registered",
    },
    {
      id: "demo-entry-amara-nordic",
      competitionId: showTwo.id,
      clientId: COMPETITION_DEMO_CLIENT_ID,
      divisions: ["bikini"],
      classLabel: "Open 163 cm",
      status: "planned",
    },
    {
      id: "demo-entry-theo-rhine",
      competitionId: showOne.id,
      clientId: COMPETITION_DEMO_PHYSIQUE_CLIENT_ID,
      divisions: ["mens-physique"],
      classLabel: "Novice",
      status: "registered",
    },
    {
      id: "demo-entry-eva-nordic",
      competitionId: showTwo.id,
      clientId: COMPETITION_DEMO_CONSIDERING_CLIENT_ID,
      divisions: ["figure"],
      classLabel: "Open",
      status: "considering",
    },
  ];

  return {
    ...state,
    seasons: [...(state.seasons ?? []), season],
    competitions: [...(state.competitions ?? []), showOne, showTwo],
    competitionEntries: [...(state.competitionEntries ?? []), ...entries],
    demoSeeds: {
      ...state.demoSeeds,
      competitionDemo: COMPETITION_DEMO_REVISION,
    },
  };
}
