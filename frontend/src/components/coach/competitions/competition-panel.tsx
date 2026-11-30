"use client";

import {
  ArrowUpRight,
  ListOrdered,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { Input as SharedInput } from "../../vari8/components";
import { TextArea } from "../../vari8/inputs";
import { BlockDialog } from "../athlete/peak-view/block-dialog";
import { PeakDebriefDialog } from "../athlete/peak-view/debrief-dialog";
import { blocksFor, debriefDue } from "../athlete/peak-view/peak-model";
import type { Competition, CompetitionEntry } from "../model";
import { formatDate } from "../model";
import { RunOfShowDialog } from "../show-day/run-of-show";
import { createShowDayPlan } from "../show-day/show-day-editor";
import { planForEntry, showDayRoute } from "../show-day/show-day-model";
import { useCoach } from "../store";
import { useLocalToday } from "../targets/use-local-today";
import {
  Button,
  DateField,
  Dialog,
  IconButton,
  Select,
  Status,
  Surface,
} from "../ui";
import { EntryDialog } from "./competition-dialogs";
import {
  ATTENDANCE_OPTIONS,
  competitionDateLine,
  competitionSchedule,
  competitionVenueLine,
  ENTRY_STATUS_LABELS,
  entryDivisionLine,
  timeOfDay,
} from "./display";
import { outLabel } from "./model";

const ATTENDANCE_VALUES = new Set(["going", "maybe", "not-going", "remote"]);

function toAttendance(value: string): Competition["attendance"] {
  return ATTENDANCE_VALUES.has(value)
    ? (value as NonNullable<Competition["attendance"]>)
    : undefined;
}

export function CompetitionPanel({
  competition,
  onClose,
  onEdit,
  onDelete,
  phone,
}: {
  competition: Competition;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Full-screen treatment inside a phone-sized pane. */
  phone: boolean;
}) {
  const { state, setState, navigate, toast } = useCoach();
  const today = useLocalToday();
  const [addEntry, setAddEntry] = useState(false);
  const [editEntry, setEditEntry] = useState<CompetitionEntry | null>(null);
  const [removeEntry, setRemoveEntry] = useState<CompetitionEntry | null>(null);
  const [planPeakFor, setPlanPeakFor] = useState<CompetitionEntry | null>(null);
  const [runOfShow, setRunOfShow] = useState(false);
  const [debriefFor, setDebriefFor] = useState<{
    blockId: string;
    clientId: string;
  } | null>(null);
  const entries = state.competitionEntries ?? [];
  const showEntries = entries
    .filter((entry) => entry.competitionId === competition.id)
    .sort((a, b) => {
      const left =
        state.clients.find((client) => client.id === a.clientId)?.name ?? "";
      const right =
        state.clients.find((client) => client.id === b.clientId)?.name ?? "";
      return left.localeCompare(right);
    });
  const isPast = competition.date < today;
  const schedule = competitionSchedule(competition);
  const travel = competition.travel ?? {};

  const patch = (next: Partial<Competition>) =>
    setState((s) => ({
      ...s,
      competitions: (s.competitions ?? []).map((candidate) =>
        candidate.id === competition.id ? { ...candidate, ...next } : candidate,
      ),
    }));

  const patchTravel = (next: Partial<NonNullable<Competition["travel"]>>) => {
    const merged = { ...travel, ...next };
    const empty = Object.values(merged).every((value) => !value);
    patch({ travel: empty ? undefined : merged });
  };

  const remove = () => {
    if (!removeEntry) return;
    const entry = removeEntry;
    setState((s) => ({
      ...s,
      competitionEntries: (s.competitionEntries ?? []).filter(
        (candidate) => candidate.id !== entry.id,
      ),
    }));
    setRemoveEntry(null);
    toast("Entry removed", () =>
      setState((s) => ({
        ...s,
        competitionEntries: [...(s.competitionEntries ?? []), entry],
      })),
    );
  };

  const athleteName = (clientId: string) =>
    state.clients.find((client) => client.id === clientId)?.name ??
    "Athlete not found";

  const openShowDay = (entry: CompetitionEntry) => {
    if (!planForEntry(state, entry.id)) {
      const next = createShowDayPlan(state, entry, competition);
      setState((s) => ({
        ...s,
        showDayPlans: [...(s.showDayPlans ?? []), next],
      }));
      toast("Show-day schedule created");
    }
    navigate(showDayRoute(competition.id, entry.id));
  };

  return (
    <>
      <Surface className={`comp-panel${phone ? " comp-panel-phone" : ""}`}>
        <div className="comp-panel-head">
          <div>
            <h2>{competition.name}</h2>
            <p className="comp-panel-meta">
              {competition.federation ?? "Federation not set"} ·{" "}
              {competitionDateLine(competition)}
              {competitionVenueLine(competition)
                ? ` · ${competitionVenueLine(competition)}`
                : ""}
            </p>
          </div>
          <div className="comp-panel-actions">
            <IconButton label="Edit competition" onClick={onEdit}>
              <Pencil size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label="Delete competition" onClick={onDelete}>
              <Trash2 size={16} aria-hidden="true" />
            </IconButton>
            <IconButton label="Close competition panel" onClick={onClose}>
              <X size={17} aria-hidden="true" />
            </IconButton>
          </div>
        </div>
        {competition.website && (
          <a
            className="comp-website"
            href={competition.website}
            target="_blank"
            rel="noreferrer"
          >
            {competition.website}
            <ArrowUpRight size={13} aria-hidden="true" />
          </a>
        )}
        {competition.notes && (
          <p className="comp-panel-note">{competition.notes}</p>
        )}
        {schedule.length > 0 && (
          <section className="comp-panel-section">
            <h3>Schedule</h3>
            <dl className="comp-schedule">
              {schedule.map((row) => (
                <div key={row.key}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        <section className="comp-panel-section">
          <h3>You</h3>
          <Select
            label="Attendance"
            value={competition.attendance ?? ""}
            onChange={(value) => patch({ attendance: toAttendance(value) })}
            options={[
              { value: "", label: "No plans yet" },
              ...ATTENDANCE_OPTIONS,
            ]}
          />
          <div className="comp-travel">
            <div className="comp-travel-grid">
              <DateField
                label="Arrive"
                value={travel.arrive ?? ""}
                onChange={(arrive) =>
                  patchTravel({ arrive: arrive || undefined })
                }
              />
              <DateField
                label="Leave"
                value={travel.leave ?? ""}
                onChange={(leave) => patchTravel({ leave: leave || undefined })}
              />
            </div>
            <SharedInput
              label="Hotel"
              value={travel.hotel ?? ""}
              onChange={(event) =>
                patchTravel({ hotel: event.currentTarget.value })
              }
              placeholder="Where you are staying"
            />
            <TextArea
              label="Travel notes"
              rows={2}
              value={travel.notes ?? ""}
              onChange={(event) =>
                patchTravel({ notes: event.currentTarget.value })
              }
            />
            <p className="cd-caption">
              Travel stays private. Athletes only see your attendance.
            </p>
          </div>
        </section>
        <section className="comp-panel-section">
          <div className="comp-athletes-head">
            <h3>Athletes ({String(showEntries.length)})</h3>
            <div className="comp-athletes-actions">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setRunOfShow(true)}
              >
                <ListOrdered size={14} aria-hidden="true" /> Run of show
              </Button>
              <Button size="sm" onClick={() => setAddEntry(true)}>
                <Plus size={14} aria-hidden="true" /> Add athlete
              </Button>
            </div>
          </div>
          {showEntries.length === 0 ? (
            <p className="comp-muted">
              No athletes entered yet. Add the first one to start planning
              around this show.
            </p>
          ) : (
            <ul className="comp-entries">
              {showEntries.map((entry) => {
                const placing = entry.result?.placing?.trim();
                const note = entry.result?.note?.trim();
                const peakBlock = blocksFor(state, entry.clientId)
                  .filter((block) => block.entryIds.includes(entry.id))
                  .at(-1);
                const showDayPlan = planForEntry(state, entry.id);
                return (
                  <li key={entry.id} className="comp-entry">
                    <button
                      type="button"
                      className="comp-entry-name"
                      onClick={() =>
                        navigate({ section: "clients", client: entry.clientId })
                      }
                    >
                      <strong>{athleteName(entry.clientId)}</strong>
                      <small>
                        {entryDivisionLine(entry) || "No divisions yet"}
                      </small>
                    </button>
                    <div className="comp-entry-meta">
                      <Status text={ENTRY_STATUS_LABELS[entry.status]} />
                      <span className="comp-entry-out">
                        {outLabel(competition.date, today)}
                      </span>
                      <small className="comp-entry-peak">
                        Peak: {peakBlock ? "planned" : "none"}
                      </small>
                      <small className="comp-entry-peak">
                        Show day: {showDayPlan ? "draft" : "none"}
                      </small>
                      {(placing || note) && (
                        <small className="comp-entry-result">
                          {[placing ? `Placed ${placing}` : "", note]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      )}
                    </div>
                    <div className="comp-entry-actions">
                      {peakBlock ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            navigate({
                              section: "clients",
                              client: entry.clientId,
                              tab: "Tracker",
                              peak: peakBlock.id,
                            })
                          }
                        >
                          Open peak
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPlanPeakFor(entry)}
                        >
                          Plan peak
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openShowDay(entry)}
                      >
                        {showDayPlan ? "Open schedule" : "Create schedule"}
                      </Button>
                      {peakBlock &&
                        (debriefDue(state, peakBlock, today) ||
                          peakBlock.debrief) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setDebriefFor({
                                blockId: peakBlock.id,
                                clientId: entry.clientId,
                              })
                            }
                          >
                            {peakBlock.debrief
                              ? "Peak debrief"
                              : "Write peak debrief"}
                          </Button>
                        )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditEntry(entry)}
                      >
                        {isPast ? "Result" : "Edit"}
                      </Button>
                      <IconButton
                        label={`Remove ${athleteName(entry.clientId)} from this show`}
                        onClick={() => setRemoveEntry(entry)}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </Surface>
      {addEntry && (
        <EntryDialog
          competition={competition}
          today={today}
          onClose={() => setAddEntry(false)}
        />
      )}
      {editEntry && (
        <EntryDialog
          competition={competition}
          today={today}
          entry={editEntry}
          onClose={() => setEditEntry(null)}
        />
      )}
      {planPeakFor && (
        <BlockDialog
          client={
            state.clients.find(
              (client) => client.id === planPeakFor.clientId,
            ) ?? state.clients[0]
          }
          entryId={planPeakFor.id}
          onClose={() => setPlanPeakFor(null)}
          onCreated={(id) =>
            navigate({
              section: "clients",
              client: planPeakFor.clientId,
              tab: "Tracker",
              peak: id,
            })
          }
        />
      )}
      {debriefFor &&
        (() => {
          const block = blocksFor(state, debriefFor.clientId).find(
            (candidate) => candidate.id === debriefFor.blockId,
          );
          return block ? (
            <PeakDebriefDialog
              block={block}
              onClose={() => setDebriefFor(null)}
            />
          ) : null;
        })()}
      {removeEntry && (
        <Dialog title="Remove entry" onClose={() => setRemoveEntry(null)}>
          <p>
            Remove <strong>{athleteName(removeEntry.clientId)}</strong> from{" "}
            <strong>{competition.name}</strong>? The entry is deleted; the
            athlete profile and their plan stay.
          </p>
          <div className="cd-dialog-actions">
            <Button onClick={() => setRemoveEntry(null)}>Cancel</Button>
            <Button variant="destructive" onClick={remove}>
              Remove entry
            </Button>
          </div>
        </Dialog>
      )}
      {runOfShow && (
        <RunOfShowDialog
          competition={competition}
          onClose={() => setRunOfShow(false)}
        />
      )}
    </>
  );
}

/** Small export used by the mobile card sheet for the show's first time. */
export function firstShowTime(competition: Competition) {
  const time = timeOfDay(competition.times?.registration);
  return time
    ? `${formatDate(competition.date, { weekday: "short" })}, ${time}`
    : undefined;
}
