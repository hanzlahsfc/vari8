"use client";

/**
 * Competitions page: the season view (month axis, shows and one row per entered
 * athlete), the list view, and the competition panel. Slice 1 of the competition
 * planning handoff; peak bands and the show-day run of show arrive in slice 2.
 */

import { ChevronDown, Plus, Trash2, Trophy } from "lucide-react";
import {
  type CSSProperties,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { SegmentedControl } from "../../vari8/components";
import { blocksFor } from "../athlete/peak-view/peak-model";
import {
  type CoachClient,
  type CoachState,
  type Competition,
  formatDate,
} from "../model";
import { phaseRanges } from "../plans/phase-planning";
import { ShowDayWorkspace } from "../show-day/show-day-editor";
import { useCoach, usePaneWidth } from "../store";
import { useLocalToday } from "../targets/use-local-today";
import { Button, Dialog, Empty, Select, Status, Surface } from "../ui";
import { CompetitionDialog, SeasonManagerDialog } from "./competition-dialogs";
import { CompetitionPanel } from "./competition-panel";
import {
  coachAttendanceLine,
  competitionDateLine,
  competitionVenueLine,
  ENTRY_STATUS_LABELS,
  entryDivisionLine,
} from "./display";
import {
  type entriesFor,
  nextDeadline,
  outLabel,
  seasonRange,
  xOf,
} from "./model";
import "./competitions.css";

const NARROW_PANE = 700;
const PANEL_BESIDE_PANE = 1100;
const PHONE_PANE = 640;
const NEXT_MONTHS = "__next";

const clampDate = (date: string, start: string, end: string) =>
  date < start ? start : date > end ? end : date;

const MONTH_YEAR = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "Europe/Vienna",
});

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

type MonthSpan = {
  key: string;
  label: string;
  /** Clipped to the season range, as a fraction of the axis. */
  left: number;
  width: number;
  startDate: string;
  endDate: string;
};

function monthSpans(range: {
  startDate: string;
  endDate: string;
}): MonthSpan[] {
  const spans: MonthSpan[] = [];
  const start = new Date(`${range.startDate.slice(0, 7)}-01T12:00:00Z`);
  const end = new Date(`${range.endDate.slice(0, 7)}-01T12:00:00Z`);
  for (
    let cursor = start;
    cursor <= end;
    cursor = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
    )
  ) {
    const first = cursor.toISOString().slice(0, 10);
    const last = new Date(
      Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0),
    )
      .toISOString()
      .slice(0, 10);
    const startDate = clampDate(first, range.startDate, range.endDate);
    const endDate = clampDate(last, range.startDate, range.endDate);
    if (startDate > endDate) continue;
    const left = xOf(startDate, range);
    const width = Math.max(0, xOf(endDate, range) - left);
    spans.push({
      key: first.slice(0, 7),
      label: MONTHS[cursor.getUTCMonth()],
      left,
      width,
      startDate,
      endDate,
    });
  }
  return spans;
}

const pct = (value: number) => `${(value * 100).toFixed(3)}%`;

/** A show label is at most this wide; it shrinks only on a narrower track. */
const SHOW_LABEL_WIDTH = 172;
/** Space that keeps two labels in one lane visually apart. */
const SHOW_LABEL_GAP = 8;
/** One stacked label lane: dot 22 + gap 4 + name 15 + meta 14 + slack. */
const SHOW_LANE_PX = 60;

/** Track width in px, so show labels can be packed into lanes and kept inside. */
function useTrackWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (typeof next === "number") setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

type ShowLabel = {
  competition: Competition;
  /** Left edge inside the track, px. */
  left: number;
  width: number;
  /** Dot offset from the label's left edge, px, so it stays on the date. */
  dot: number;
  lane: number;
};

/**
 * Lays show labels out in lanes: a label that would overlap the previous one
 * horizontally moves to the next lane. Labels are clamped inside the track so
 * they never clip at either end of the season.
 */
function layoutShows(
  competitions: Competition[],
  range: { startDate: string; endDate: string },
  trackWidth: number,
): ShowLabel[] {
  const width = Math.min(SHOW_LABEL_WIDTH, Math.max(trackWidth, 0));
  const laneEnds: number[] = [];
  return competitions.map((competition) => {
    const x = xOf(competition.date, range) * trackWidth;
    const left = Math.min(
      Math.max(x - width / 2, 0),
      Math.max(trackWidth - width, 0),
    );
    let lane = laneEnds.findIndex((end) => left >= end + SHOW_LABEL_GAP);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = left + width;
    return { competition, left, width, dot: x - left, lane };
  });
}

const inRange = (date: string, range: { startDate: string; endDate: string }) =>
  date >= range.startDate && date <= range.endDate;

type EnteredAthlete = {
  client: CoachClient;
  entries: ReturnType<typeof entriesFor>;
};

type SeasonViewProps = {
  state: CoachState;
  today: string;
  range: { startDate: string; endDate: string };
  narrow: boolean;
  openCompetition: (id: string) => void;
  openTimeline: (clientId: string) => void;
  openPeak: (clientId: string, blockId: string) => void;
};

export function CompetitionsWorkspace() {
  const { state, setState, navigate, route, toast } = useCoach();
  const today = useLocalToday();
  const paneWidth = usePaneWidth();
  const [months, setMonths] = useState<6 | 12>(12);
  const [seasonId, setSeasonId] = useState(NEXT_MONTHS);
  const [manageSeasons, setManageSeasons] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const view = route.tab === "list" ? "list" : "season";
  const showDayEntry =
    route.tab === "show-day" && route.competition && route.entry
      ? route.entry
      : null;
  const competitions = state.competitions ?? [];
  const entries = state.competitionEntries ?? [];
  const seasons = [...(state.seasons ?? [])].sort((a, b) =>
    a.startDate.localeCompare(b.startDate),
  );
  const range = seasonRange(
    state,
    seasonId === NEXT_MONTHS ? undefined : seasonId,
    months,
    today,
  );
  const selected = route.competition
    ? competitions.find((competition) => competition.id === route.competition)
    : undefined;
  const narrow = paneWidth > 0 && paneWidth < NARROW_PANE;
  const phone = paneWidth > 0 && paneWidth < PHONE_PANE;
  const panelBeside = paneWidth >= PANEL_BESIDE_PANE;

  const openCompetition = (id: string) =>
    navigate({ section: "competitions", tab: view, competition: id });
  const closeCompetition = () =>
    navigate({ section: "competitions", tab: view });

  // The panel is a route, not a modal; Escape closes it unless a dialog or a
  // select popup currently owns the key.
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (addOpen || editOpen || deleteOpen || manageSeasons) return;
      if (document.querySelector("dialog[open]")) return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("[role='listbox'], [role='dialog'], .v8-select-popup")
      )
        return;
      navigate({ section: "competitions", tab: view });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, addOpen, editOpen, deleteOpen, manageSeasons, navigate, view]);
  const openTimeline = (clientId: string) =>
    navigate({ section: "clients", client: clientId, tab: "Timeline" });
  const openPeak = (clientId: string, blockId: string) =>
    navigate({
      section: "clients",
      client: clientId,
      tab: "Tracker",
      peak: blockId,
    });

  const saveCompetition = (competition: (typeof competitions)[number]) => {
    setState((s) => {
      const existing = (s.competitions ?? []).some(
        (candidate) => candidate.id === competition.id,
      );
      return {
        ...s,
        competitions: existing
          ? (s.competitions ?? []).map((candidate) =>
              candidate.id === competition.id ? competition : candidate,
            )
          : [...(s.competitions ?? []), competition],
      };
    });
  };

  const deleteCompetition = () => {
    if (!selected) return;
    const deletedEntries = entries.filter(
      (entry) => entry.competitionId === selected.id,
    );
    setState((s) => ({
      ...s,
      competitions: (s.competitions ?? []).filter(
        (competition) => competition.id !== selected.id,
      ),
      competitionEntries: (s.competitionEntries ?? []).filter(
        (entry) => entry.competitionId !== selected.id,
      ),
    }));
    setDeleteOpen(false);
    closeCompetition();
    toast("Competition deleted", () =>
      setState((s) => ({
        ...s,
        competitions: [...(s.competitions ?? []), selected],
        competitionEntries: [
          ...(s.competitionEntries ?? []),
          ...deletedEntries,
        ],
      })),
    );
  };

  const seasonControl = (
    <div className="comp-season-field">
      <Select
        label="Season"
        value={seasonId}
        onChange={(value) => {
          if (value === "__manage") {
            setManageSeasons(true);
            return;
          }
          setSeasonId(value);
        }}
        options={[
          { value: NEXT_MONTHS, label: `Next ${String(months)} months` },
          ...seasons.map((season) => ({
            value: season.id,
            label: season.name,
          })),
          { value: "__manage", label: "Manage seasons…" },
        ]}
      />
    </div>
  );

  const viewContent = (
    <>
      <header className="comp-head">
        <div className="comp-head-title">
          <h1>Competitions</h1>
          <p>Every show, every athlete, one season at a time.</p>
        </div>
        <div className="comp-head-controls">
          <SegmentedControl
            label="Competition view"
            value={view === "list" ? "List" : "Season"}
            onValueChange={(value) =>
              navigate({
                ...route,
                section: "competitions",
                tab: value === "List" ? "list" : "season",
              })
            }
            options={[
              { value: "Season", label: "Season" },
              { value: "List", label: "List" },
            ]}
          />
          {seasonControl}
          {view === "season" && (
            <SegmentedControl
              label="Season length"
              value={String(months)}
              onValueChange={(value) => setMonths(value === "6" ? 6 : 12)}
              options={[
                { value: "6", label: "6 months" },
                { value: "12", label: "12 months" },
              ]}
            />
          )}
          <Button primary onClick={() => setAddOpen(true)}>
            <Plus size={16} aria-hidden="true" />
            Add competition
          </Button>
        </div>
      </header>
      {view === "season" ? (
        <SeasonView
          state={state}
          today={today}
          range={range}
          narrow={narrow}
          openCompetition={openCompetition}
          openTimeline={openTimeline}
          openPeak={openPeak}
        />
      ) : (
        <ListView
          state={state}
          today={today}
          range={range}
          narrow={narrow}
          openCompetition={openCompetition}
        />
      )}
    </>
  );

  if (showDayEntry && route.competition)
    return (
      <ShowDayWorkspace
        competitionId={route.competition}
        entryId={showDayEntry}
      />
    );

  const panel = selected ? (
    <CompetitionPanel
      competition={selected}
      onClose={closeCompetition}
      onEdit={() => setEditOpen(true)}
      onDelete={() => setDeleteOpen(true)}
      phone={phone}
    />
  ) : null;

  return (
    <div className="comp-workspace">
      {selected && !panelBeside ? (
        <div className="comp-panel-page">
          <button
            type="button"
            className="v8-editor-header__back cd-page-back"
            onClick={closeCompetition}
          >
            Back to competitions
          </button>
          {panel}
        </div>
      ) : (
        <div
          className="comp-stage"
          data-panel={selected && panelBeside ? "true" : undefined}
        >
          <div className="comp-stage-main">{viewContent}</div>
          {selected && panelBeside && panel}
        </div>
      )}
      {addOpen && (
        <CompetitionDialog
          today={today}
          onClose={() => setAddOpen(false)}
          onSave={(competition) => {
            saveCompetition(competition);
            setAddOpen(false);
            openCompetition(competition.id);
            toast("Competition added");
          }}
        />
      )}
      {editOpen && selected && (
        <CompetitionDialog
          today={today}
          competition={selected}
          onClose={() => setEditOpen(false)}
          onSave={(competition) => {
            saveCompetition(competition);
            setEditOpen(false);
            toast("Competition saved");
          }}
        />
      )}
      {deleteOpen && selected && (
        <Dialog title="Delete competition" onClose={() => setDeleteOpen(false)}>
          <p>
            Delete <strong>{selected.name}</strong> and its{" "}
            {entries.filter((entry) => entry.competitionId === selected.id)
              .length === 1
              ? "1 athlete entry"
              : `${String(
                  entries.filter((entry) => entry.competitionId === selected.id)
                    .length,
                )} athlete entries`}
            ? The entries are removed with the show.
          </p>
          <div className="cd-dialog-actions">
            <Button onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={deleteCompetition}>
              <Trash2 size={15} aria-hidden="true" /> Delete competition
            </Button>
          </div>
        </Dialog>
      )}
      {manageSeasons && (
        <SeasonManagerDialog
          today={today}
          onClose={() => setManageSeasons(false)}
        />
      )}
    </div>
  );
}

function SeasonView({
  state,
  today,
  range,
  narrow,
  openCompetition,
  openTimeline,
  openPeak,
}: SeasonViewProps) {
  const [trackRef, trackWidth] = useTrackWidth();
  const competitions = (state.competitions ?? [])
    .filter((competition) => inRange(competition.date, range))
    .sort((a, b) => a.date.localeCompare(b.date));
  const entries = state.competitionEntries ?? [];
  const entered = new Map<string, EnteredAthlete>();
  for (const entry of entries) {
    if (entry.status === "withdrawn") continue;
    const competition = competitions.find(
      (candidate) => candidate.id === entry.competitionId,
    );
    if (!competition) continue;
    const client = state.clients.find(
      (candidate) => candidate.id === entry.clientId,
    );
    if (!client) continue;
    const row = entered.get(client.id) ?? { client, entries: [] };
    row.entries.push({
      entry,
      competition,
    });
    entered.set(client.id, row);
  }
  const rows = [...entered.values()].sort((a, b) =>
    a.client.name.localeCompare(b.client.name),
  );
  const athletesFor = (competitionId: string) =>
    entries.filter(
      (entry) =>
        entry.competitionId === competitionId && entry.status !== "withdrawn",
    ).length;

  if (narrow)
    return (
      <SeasonMonths
        state={state}
        today={today}
        range={range}
        narrow
        openCompetition={openCompetition}
        openTimeline={openTimeline}
        openPeak={openPeak}
      />
    );

  const spans = monthSpans(range);
  const showLabels = layoutShows(competitions, range, trackWidth);
  const showLanes = showLabels.reduce(
    (count, label) => Math.max(count, label.lane + 1),
    1,
  );
  return (
    <Surface className="comp-season">
      <div className="comp-season-range">
        {formatDate(range.startDate, { month: "short", year: "numeric" })} –{" "}
        {formatDate(range.endDate, { month: "short", year: "numeric" })}
      </div>
      <div className="comp-axis-scroll">
        <div
          className="comp-plot"
          style={{ "--comp-months": String(spans.length) } as CSSProperties}
        >
          <div className="comp-axis" aria-hidden="true">
            <span className="comp-axis-label" />
            <div className="comp-axis-track">
              {spans.map((span) => (
                <span
                  key={span.key}
                  className="comp-month-label"
                  style={{ left: pct(span.left), width: pct(span.width) }}
                >
                  {span.label}
                </span>
              ))}
              {inRange(today, range) && (
                <span
                  className="comp-today-label"
                  style={
                    { "--comp-today": pct(xOf(today, range)) } as CSSProperties
                  }
                >
                  Today
                </span>
              )}
            </div>
          </div>
          <div
            className="comp-shows-row"
            style={{ "--comp-lanes": String(showLanes) } as CSSProperties}
          >
            <div className="comp-row-label">
              <span className="comp-row-title">Shows</span>
            </div>
            <div className="comp-track" ref={trackRef}>
              {spans.map((span) => (
                <span
                  key={span.key}
                  className="comp-gridline"
                  style={{ left: pct(span.left) }}
                />
              ))}
              {showLabels.map(({ competition, left, width, dot, lane }) => {
                const attendance = coachAttendanceLine(competition);
                const athletes = athletesFor(competition.id);
                return (
                  <button
                    key={competition.id}
                    type="button"
                    className="comp-show"
                    data-ready={trackWidth > 0 ? "true" : "false"}
                    style={
                      {
                        left: `${left.toFixed(2)}px`,
                        top: `${String(lane * SHOW_LANE_PX + 4)}px`,
                        inlineSize: `${width.toFixed(2)}px`,
                        "--comp-dot": `${dot.toFixed(2)}px`,
                      } as CSSProperties
                    }
                    title={`${competition.name} · ${competitionDateLine(competition)}${attendance ? ` · ${attendance}` : ""}`}
                    onClick={() => openCompetition(competition.id)}
                  >
                    <span className="comp-show-dot" aria-hidden="true">
                      <Trophy size={12} />
                    </span>
                    <span className="comp-show-copy">
                      <b className="comp-show-name">{competition.name}</b>
                      <small>
                        {formatDate(competition.date)}
                        {attendance ? ` · ${attendance}` : ""}
                        {` · ${athletes === 1 ? "1 athlete" : `${String(athletes)} athletes`}`}
                      </small>
                    </span>
                  </button>
                );
              })}
              {inRange(today, range) && (
                <span
                  className="comp-today-line"
                  style={{ left: pct(xOf(today, range)) }}
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
          {rows.map(({ client, entries: showEntries }) => {
            const bars = phaseRanges(client.phases).filter(
              (phase) =>
                phase.startDate <= range.endDate &&
                phase.endDate >= range.startDate,
            );
            return (
              <div className="comp-athlete-row" key={client.id}>
                <div className="comp-row-label">
                  <button
                    type="button"
                    className="comp-athlete-button"
                    onClick={() => openTimeline(client.id)}
                    title={`Open ${client.name}'s Timeline`}
                  >
                    {client.name}
                  </button>
                </div>
                <div className="comp-track">
                  {spans.map((span) => (
                    <span
                      key={span.key}
                      className="comp-gridline"
                      style={{ left: pct(span.left) }}
                    />
                  ))}
                  {bars.map((phase) => {
                    const left = xOf(phase.startDate, range);
                    const width = xOf(phase.endDate, range) - left;
                    return (
                      <span
                        key={phase.id}
                        className="comp-phase"
                        style={{
                          left: pct(left),
                          width: pct(Math.max(width, 0.012)),
                        }}
                        title={`${phase.name} · ${formatDate(phase.startDate)} – ${formatDate(phase.endDate)}`}
                      >
                        <i>{phase.name}</i>
                        <small>{phase.durationWeeks} wk</small>
                      </span>
                    );
                  })}
                  {blocksFor(state, client.id)
                    .filter(
                      (block) =>
                        block.startDate <= range.endDate &&
                        block.endDate >= range.startDate,
                    )
                    .map((block) => {
                      const left = xOf(
                        block.startDate < range.startDate
                          ? range.startDate
                          : block.startDate,
                        range,
                      );
                      const right = xOf(
                        block.endDate > range.endDate
                          ? range.endDate
                          : block.endDate,
                        range,
                      );
                      return (
                        <button
                          key={block.id}
                          type="button"
                          className="comp-peak"
                          style={{
                            left: pct(left),
                            width: pct(Math.max(right - left, 0.012)),
                          }}
                          title={`Peak · ${formatDate(block.startDate)} – ${formatDate(block.endDate)} · open Peak view`}
                          onClick={() => openPeak(client.id, block.id)}
                        >
                          <span>Peak</span>
                        </button>
                      );
                    })}
                  {showEntries.map(({ entry, competition }) => (
                    <span
                      key={entry.id}
                      className="comp-show-marker"
                      style={{ left: pct(xOf(competition.date, range)) }}
                      title={`${competition.name} · ${competitionDateLine(competition)} · ${ENTRY_STATUS_LABELS[entry.status]}`}
                      aria-hidden="true"
                    />
                  ))}
                  {inRange(today, range) && (
                    <span
                      className="comp-today-line"
                      style={{ left: pct(xOf(today, range)) }}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {rows.length === 0 && competitions.length === 0 && (
        <Empty title="A clear season">
          No shows or seeded athletes in this range yet. Plan the first show
          with “Add competition”.
        </Empty>
      )}
    </Surface>
  );
}

/** Phone / narrow pane: months down the page instead of a horizontal axis. */
function SeasonMonths({
  state,
  today,
  range,
  openCompetition,
  openTimeline,
  openPeak,
}: SeasonViewProps) {
  const spans = monthSpans(range);
  const competitions = (state.competitions ?? []).filter((competition) =>
    inRange(competition.date, range),
  );
  const entries = state.competitionEntries ?? [];
  return (
    <div className="comp-months">
      {spans.map((span) => {
        const monthShows = competitions
          .filter((competition) => inRange(competition.date, span))
          .sort((a, b) => a.date.localeCompare(b.date));
        // Empty months are skipped; the current month always stays visible so
        // the season still says where "now" is.
        if (monthShows.length === 0 && !inRange(today, span)) return null;
        return (
          <Surface className="comp-month" key={span.key}>
            <h2>
              {MONTH_YEAR.format(new Date(`${span.startDate}T12:00:00Z`))}
              {inRange(today, span) && <em>This month</em>}
            </h2>
            {monthShows.length === 0 ? (
              <p className="comp-muted">No shows this month.</p>
            ) : (
              monthShows.map((competition) => {
                const showEntries = entries.filter(
                  (entry) =>
                    entry.competitionId === competition.id &&
                    entry.status !== "withdrawn",
                );
                return (
                  <div className="comp-month-show" key={competition.id}>
                    <button
                      type="button"
                      className="comp-month-show-head"
                      onClick={() => openCompetition(competition.id)}
                    >
                      <span>
                        <b className="comp-show-name">{competition.name}</b>
                        <small>
                          {formatDate(competition.date, { weekday: "short" })} ·{" "}
                          {competition.federation ?? "Federation not set"}
                        </small>
                      </span>
                      <ChevronDown size={15} aria-hidden="true" />
                    </button>
                    <p className="comp-month-meta">
                      {showEntries.length === 1
                        ? "1 athlete"
                        : `${String(showEntries.length)} athletes`}
                    </p>
                    {showEntries.map((entry) => {
                      const client = state.clients.find(
                        (candidate) => candidate.id === entry.clientId,
                      );
                      if (!client) return null;
                      const peak = blocksFor(state, client.id).find(
                        (block) =>
                          block.startDate <= span.endDate &&
                          block.endDate >= span.startDate,
                      );
                      return (
                        <Fragment key={entry.id}>
                          <button
                            type="button"
                            className="comp-month-athlete"
                            onClick={() => openTimeline(client.id)}
                          >
                            <span>{client.name}</span>
                            <small>
                              {entryDivisionLine(entry)} ·{" "}
                              {outLabel(competition.date, today)}
                            </small>
                          </button>
                          {peak && (
                            <button
                              type="button"
                              className="comp-month-peak"
                              onClick={() => openPeak(client.id, peak.id)}
                            >
                              Peak ·{" "}
                              {formatDate(peak.startDate, {
                                day: "numeric",
                                month: "short",
                              })}{" "}
                              –{" "}
                              {formatDate(peak.endDate, {
                                day: "numeric",
                                month: "short",
                              })}
                            </button>
                          )}
                        </Fragment>
                      );
                    })}
                  </div>
                );
              })
            )}
          </Surface>
        );
      })}
    </div>
  );
}

type ListViewProps = {
  state: CoachState;
  today: string;
  range: { startDate: string; endDate: string };
  narrow: boolean;
  openCompetition: (id: string) => void;
};

function ListView({
  state,
  today,
  range,
  narrow,
  openCompetition,
}: ListViewProps) {
  const entries = state.competitionEntries ?? [];
  const inSeason = (state.competitions ?? []).filter((competition) =>
    inRange(competition.date, range),
  );
  const upcoming = inSeason
    .filter((competition) => competition.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const past = inSeason
    .filter((competition) => competition.date < today)
    .sort((a, b) => b.date.localeCompare(a.date));

  const rowsFor = (competition: (typeof upcoming)[number]) => {
    const showEntries = entries.filter(
      (entry) => entry.competitionId === competition.id,
    );
    const athletes = showEntries.filter(
      (entry) => entry.status !== "withdrawn",
    ).length;
    return {
      competition,
      athletes,
      deadline: nextDeadline(competition, entries, today),
    };
  };
  const rows = upcoming.map(rowsFor);

  const dateCell = (competition: (typeof upcoming)[number]) =>
    formatDate(competition.date, {
      weekday: "short",
      year: "numeric",
    });

  return (
    <div className="comp-list">
      {rows.length === 0 ? (
        <Surface>
          <Empty title="No upcoming shows">
            Add a competition or widen the season.
          </Empty>
        </Surface>
      ) : narrow ? (
        <div className="comp-cards">
          {rows.map(({ competition, athletes, deadline }) => (
            <Surface className="comp-card" key={competition.id}>
              <button
                type="button"
                className="comp-card-head"
                onClick={() => openCompetition(competition.id)}
              >
                <span>
                  <b className="comp-show-name">{competition.name}</b>
                  <small>
                    {competition.federation ?? "Federation not set"}
                  </small>
                </span>
                {competition.drugTested && <Status text="Drug-tested" />}
              </button>
              <div className="comp-card-lines">
                <p>
                  <span>Date</span>
                  <strong>{competitionDateLine(competition)}</strong>
                </p>
                <p>
                  <span>Location</span>
                  <strong>{competitionVenueLine(competition) || "—"}</strong>
                </p>
                <p>
                  <span>You</span>
                  <strong>
                    {coachAttendanceLine(competition) ?? "No plans yet"}
                  </strong>
                </p>
                <p>
                  <span>Athletes</span>
                  <strong>{String(athletes)}</strong>
                </p>
                <p>
                  <span>Next deadline</span>
                  <strong
                    className={deadline?.urgent ? "comp-urgent" : undefined}
                  >
                    {deadline?.text ?? "—"}
                  </strong>
                </p>
              </div>
            </Surface>
          ))}
        </div>
      ) : (
        <Surface className="comp-table-surface">
          <div className="cd-table-scroll">
            <table className="cd-table comp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Competition</th>
                  <th>Federation</th>
                  <th>Tested</th>
                  <th>Location</th>
                  <th>You</th>
                  <th>Athletes</th>
                  <th>Next deadline</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ competition, athletes, deadline }) => (
                  <tr key={competition.id}>
                    <td className="comp-date-cell">{dateCell(competition)}</td>
                    <td>
                      <button
                        type="button"
                        className="comp-name-button"
                        onClick={() => openCompetition(competition.id)}
                      >
                        {competition.name}
                      </button>
                    </td>
                    <td>{competition.federation ?? "—"}</td>
                    <td>
                      {competition.drugTested ? (
                        <Status text="Drug-tested" />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{competitionVenueLine(competition) || "—"}</td>
                    <td>{coachAttendanceLine(competition) ?? "—"}</td>
                    <td className="comp-num">{String(athletes)}</td>
                    <td
                      className={deadline?.urgent ? "comp-urgent" : undefined}
                    >
                      {deadline?.text ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}
      {past.length > 0 && (
        <details className="comp-past">
          <summary>
            <span>Past</span>
            <small>{String(past.length)}</small>
          </summary>
          <ul className="comp-past-list">
            {past.map((competition) => {
              const results = entries.filter(
                (entry) =>
                  entry.competitionId === competition.id &&
                  entry.status !== "withdrawn",
              );
              return (
                <li key={competition.id}>
                  <button
                    type="button"
                    className="comp-name-button"
                    onClick={() => openCompetition(competition.id)}
                  >
                    {competition.name}
                  </button>
                  <span className="comp-muted">
                    {competitionDateLine(competition)}
                    {competition.federation
                      ? ` · ${competition.federation}`
                      : ""}
                  </span>
                  <span className="comp-past-results">
                    {results.length
                      ? results
                          .map((entry) => {
                            const client = state.clients.find(
                              (candidate) => candidate.id === entry.clientId,
                            );
                            const placing = entry.result?.placing;
                            return `${client?.name ?? "Athlete"}${placing ? ` · ${placing}` : ""}`;
                          })
                          .join(", ")
                      : "No results recorded"}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
