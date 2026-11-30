"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Input as SharedInput, Toggle } from "../../vari8/components";
import { MultiSelect, TextArea, TimePicker } from "../../vari8/inputs";
import type { Competition, CompetitionEntry, Division, Season } from "../model";
import { formatDate, uid } from "../model";
import { useCoach } from "../store";
import { addLocalDays } from "../targets/model";
import { Button, DateField, Dialog, IconButton, Select } from "../ui";
import {
  ATTENDANCE_OPTIONS,
  ENTRY_STATUS_OPTIONS,
  EVENT_TIME_FIELDS,
  type EventTimeKey,
  timeOfDay,
} from "./display";
import { DIVISIONS, FEDERATION_GROUPS } from "./model";

type DeadlineDraft = { id: string; label: string; date: string };

type Draft = {
  name: string;
  federation: string;
  drugTested: boolean;
  date: string;
  endDate: string;
  venue: string;
  city: string;
  website: string;
  registrationDeadline: string;
  deadlines: DeadlineDraft[];
  times: Record<EventTimeKey, string>;
  notes: string;
  attendance: string;
  arrive: string;
  leave: string;
  hotel: string;
  travelNotes: string;
};

const EMPTY_TIMES: Record<EventTimeKey, string> = {
  registration: "",
  weighIn: "",
  athleteMeeting: "",
  prejudging: "",
  finals: "",
};

function draftFrom(competition: Competition | undefined): Draft {
  if (!competition)
    return {
      name: "",
      federation: "",
      drugTested: false,
      date: "",
      endDate: "",
      venue: "",
      city: "",
      website: "",
      registrationDeadline: "",
      deadlines: [],
      times: { ...EMPTY_TIMES },
      notes: "",
      attendance: "",
      arrive: "",
      leave: "",
      hotel: "",
      travelNotes: "",
    };
  return {
    name: competition.name,
    federation: competition.federation ?? "",
    drugTested: competition.drugTested ?? false,
    date: competition.date,
    endDate: competition.endDate ?? "",
    venue: competition.venue ?? "",
    city: competition.city ?? "",
    website: competition.website ?? "",
    registrationDeadline: competition.registrationDeadline ?? "",
    deadlines: (competition.deadlines ?? []).map((deadline) => ({
      ...deadline,
    })),
    times: {
      registration: timeOfDay(competition.times?.registration),
      weighIn: timeOfDay(competition.times?.weighIn),
      athleteMeeting: timeOfDay(competition.times?.athleteMeeting),
      prejudging: timeOfDay(competition.times?.prejudging),
      finals: timeOfDay(competition.times?.finals),
    },
    notes: competition.notes ?? "",
    attendance: competition.attendance ?? "",
    arrive: competition.travel?.arrive ?? "",
    leave: competition.travel?.leave ?? "",
    hotel: competition.travel?.hotel ?? "",
    travelNotes: competition.travel?.notes ?? "",
  };
}

function buildCompetition(
  draft: Draft,
  id: string,
  today: string,
): Competition {
  const times: NonNullable<Competition["times"]> = {};
  if (draft.date)
    for (const field of EVENT_TIME_FIELDS) {
      const time = draft.times[field.key];
      if (time) times[field.key] = `${draft.date}T${time}`;
    }
  const travel = {
    arrive: draft.arrive || undefined,
    leave: draft.leave || undefined,
    hotel: draft.hotel.trim() || undefined,
    notes: draft.travelNotes.trim() || undefined,
  };
  return {
    id,
    name: draft.name.trim(),
    federation: draft.federation.trim() || undefined,
    drugTested: draft.drugTested || undefined,
    date: draft.date || today,
    endDate: draft.endDate || undefined,
    venue: draft.venue.trim() || undefined,
    city: draft.city.trim() || undefined,
    website: draft.website.trim() || undefined,
    registrationDeadline: draft.registrationDeadline || undefined,
    deadlines: draft.deadlines.length
      ? draft.deadlines.map((deadline) => ({
          id: deadline.id,
          label: deadline.label.trim(),
          date: deadline.date,
        }))
      : undefined,
    times: Object.keys(times).length ? times : undefined,
    notes: draft.notes.trim() || undefined,
    attendance: (draft.attendance || undefined) as Competition["attendance"],
    travel: Object.values(travel).some(Boolean) ? travel : undefined,
  };
}

export function CompetitionDialog({
  competition,
  today,
  onClose,
  onSave,
}: {
  competition?: Competition;
  today: string;
  onClose: () => void;
  onSave: (competition: Competition) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(competition));
  const [showErrors, setShowErrors] = useState(false);
  const patch = (next: Partial<Draft>) =>
    setDraft((current) => ({ ...current, ...next }));
  const nameError = showErrors && !draft.name.trim();
  const dateError = showErrors && !draft.date;
  const deadlineError =
    showErrors &&
    draft.deadlines.some(
      (deadline) => !deadline.label.trim() || !deadline.date,
    );
  const valid =
    Boolean(draft.name.trim()) &&
    Boolean(draft.date) &&
    draft.deadlines.every(
      (deadline) => Boolean(deadline.label.trim()) && Boolean(deadline.date),
    );

  const save = () => {
    setShowErrors(true);
    if (!valid) return;
    onSave(
      buildCompetition(draft, competition?.id ?? uid("competition"), today),
    );
  };

  return (
    <Dialog
      title={competition ? "Edit competition" : "Add competition"}
      onClose={onClose}
      wide
    >
      <div className="comp-dialog">
        <section className="comp-dialog-section">
          <h3>The show</h3>
          <SharedInput
            label="Name"
            autoFocus
            value={draft.name}
            error={nameError ? "Give the competition a name." : undefined}
            onChange={(event) => patch({ name: event.currentTarget.value })}
            placeholder="Rhine Valley Classic"
          />
          <SharedInput
            label="Federation"
            value={draft.federation}
            onChange={(event) =>
              patch({ federation: event.currentTarget.value })
            }
            placeholder="PCA, WNBF, IFBB…"
            hint="Free text. Suggestions below; keep the field for anything else."
          />
          <details className="comp-feds" open>
            <summary>
              <ChevronDown size={12} aria-hidden="true" />
              Federation suggestions
            </summary>
            {FEDERATION_GROUPS.map((group) => (
              <div key={group.group} className="comp-fed-group">
                <h4>{group.group}</h4>
                <div className="comp-fed-list">
                  {group.federations.map((federation) => (
                    <button
                      key={federation}
                      type="button"
                      className="comp-fed"
                      aria-pressed={draft.federation === federation}
                      onClick={() => patch({ federation })}
                    >
                      {federation}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </details>
          <Toggle
            label="Drug-tested federation"
            description="Shows a tested pill in the list and season view."
            checked={draft.drugTested}
            onCheckedChange={(drugTested) => patch({ drugTested })}
          />
          <div className="comp-field-row">
            <DateField
              label="Show date"
              value={draft.date}
              onChange={(date) => patch({ date })}
            />
            <DateField
              label="End date"
              value={draft.endDate}
              min={draft.date || undefined}
              onChange={(endDate) => patch({ endDate })}
            />
          </div>
          {dateError && (
            <p className="comp-field-error" role="alert">
              Choose the show date.
            </p>
          )}
        </section>
        <section className="comp-dialog-section">
          <h3>Where</h3>
          <div className="comp-field-row">
            <SharedInput
              label="Venue"
              value={draft.venue}
              onChange={(event) => patch({ venue: event.currentTarget.value })}
              placeholder="Stadthalle"
            />
            <SharedInput
              label="City"
              value={draft.city}
              onChange={(event) => patch({ city: event.currentTarget.value })}
              placeholder="Koblenz"
            />
          </div>
          <SharedInput
            label="Website"
            type="url"
            value={draft.website}
            onChange={(event) => patch({ website: event.currentTarget.value })}
            placeholder="https://"
          />
        </section>
        <section className="comp-dialog-section">
          <h3>Deadlines</h3>
          <DateField
            label="Registration closes"
            value={draft.registrationDeadline}
            onChange={(registrationDeadline) => patch({ registrationDeadline })}
          />
          {draft.deadlines.map((deadline, index) => (
            <div className="comp-deadline-row" key={deadline.id}>
              <SharedInput
                label="Deadline"
                value={deadline.label}
                onChange={(event) =>
                  patch({
                    deadlines: draft.deadlines.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, label: event.currentTarget.value }
                          : candidate,
                    ),
                  })
                }
                placeholder="Posing music"
              />
              <DateField
                label="Date"
                value={deadline.date}
                onChange={(date) =>
                  patch({
                    deadlines: draft.deadlines.map(
                      (candidate, candidateIndex) =>
                        candidateIndex === index
                          ? { ...candidate, date }
                          : candidate,
                    ),
                  })
                }
              />
              <IconButton
                label={`Remove ${deadline.label || "deadline"}`}
                onClick={() =>
                  patch({
                    deadlines: draft.deadlines.filter(
                      (candidate) => candidate.id !== deadline.id,
                    ),
                  })
                }
              >
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          {deadlineError && (
            <p className="comp-field-error" role="alert">
              Every deadline needs a label and a date.
            </p>
          )}
          <Button
            size="sm"
            onClick={() =>
              patch({
                deadlines: [
                  ...draft.deadlines,
                  { id: uid("deadline"), label: "", date: draft.date },
                ],
              })
            }
          >
            <Plus size={14} aria-hidden="true" /> Add deadline
          </Button>
        </section>
        <section className="comp-dialog-section">
          <h3>Event times</h3>
          <p className="cd-caption">
            Local venue times on{" "}
            {draft.date
              ? formatDate(draft.date, { weekday: "long" })
              : "show day"}
            .
          </p>
          <div className="comp-times">
            {EVENT_TIME_FIELDS.map((field) => (
              <TimePicker
                key={field.key}
                label={field.label}
                value={draft.times[field.key]}
                onValueChange={(time) =>
                  patch({ times: { ...draft.times, [field.key]: time } })
                }
              />
            ))}
          </div>
        </section>
        <section className="comp-dialog-section">
          <h3>You</h3>
          <Select
            label="Attendance"
            value={draft.attendance}
            onChange={(attendance) => patch({ attendance })}
            options={[
              { value: "", label: "No plans yet" },
              ...ATTENDANCE_OPTIONS,
            ]}
          />
          <div className="comp-field-row">
            <DateField
              label="Travel arrive"
              value={draft.arrive}
              onChange={(arrive) => patch({ arrive })}
            />
            <DateField
              label="Travel leave"
              value={draft.leave}
              onChange={(leave) => patch({ leave })}
            />
          </div>
          <SharedInput
            label="Hotel"
            value={draft.hotel}
            onChange={(event) => patch({ hotel: event.currentTarget.value })}
          />
          <TextArea
            label="Travel notes"
            rows={2}
            value={draft.travelNotes}
            onChange={(event) =>
              patch({ travelNotes: event.currentTarget.value })
            }
          />
          <p className="cd-caption">
            Attendance is visible to athletes; travel stays private.
          </p>
        </section>
        <section className="comp-dialog-section">
          <h3>Notes</h3>
          <TextArea
            label="Competition notes"
            rows={3}
            value={draft.notes}
            onChange={(event) => patch({ notes: event.currentTarget.value })}
          />
        </section>
        <div className="cd-dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button primary onClick={save}>
            {competition ? "Save competition" : "Add competition"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function EntryDialog({
  competition,
  today,
  entry,
  onClose,
}: {
  competition: Competition;
  today: string;
  entry?: CompetitionEntry;
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const existing = (state.competitionEntries ?? []).filter(
    (candidate) =>
      candidate.competitionId === competition.id && candidate.id !== entry?.id,
  );
  const taken = new Set(existing.map((candidate) => candidate.clientId));
  const clients = state.clients
    .filter((client) => !client.archived)
    .sort((a, b) => a.name.localeCompare(b.name));
  const [clientId, setClientId] = useState(entry?.clientId ?? "");
  const [divisions, setDivisions] = useState<Division[]>(
    entry?.divisions ?? [],
  );
  const [classLabel, setClassLabel] = useState(entry?.classLabel ?? "");
  const [status, setStatus] = useState<CompetitionEntry["status"]>(
    entry?.status ?? "considering",
  );
  const [placing, setPlacing] = useState(entry?.result?.placing ?? "");
  const [note, setNote] = useState(entry?.result?.note ?? "");
  const isPast = competition.date < today;
  const valid = Boolean(clientId);

  const save = () => {
    if (!clientId) return;
    const entryId = entry?.id ?? uid("entry");
    const result =
      placing.trim() || note.trim()
        ? {
            placing: placing.trim() || undefined,
            note: note.trim() || undefined,
          }
        : undefined;
    setState((s) => {
      const exists = (s.competitionEntries ?? []).some(
        (candidate) => candidate.id === entryId,
      );
      const next: CompetitionEntry = {
        id: entryId,
        competitionId: competition.id,
        clientId,
        divisions,
        classLabel: classLabel.trim() || undefined,
        status,
        result: entry?.result || result ? result : undefined,
      };
      return {
        ...s,
        competitionEntries: exists
          ? (s.competitionEntries ?? []).map((candidate) =>
              candidate.id === entryId ? next : candidate,
            )
          : [...(s.competitionEntries ?? []), next],
      };
    });
    toast(entry ? "Entry saved" : "Athlete added");
    onClose();
  };

  return (
    <Dialog title={entry ? "Edit entry" : "Add athlete"} onClose={onClose}>
      <div className="comp-dialog comp-dialog-entry">
        <Select
          label="Athlete"
          value={clientId}
          onChange={setClientId}
          options={[
            { value: "", label: "Choose an athlete" },
            ...clients.map((client) => ({
              value: client.id,
              label: client.name,
              disabled: taken.has(client.id),
            })),
          ]}
        />
        {!entry && clients.every((client) => taken.has(client.id)) && (
          <p className="cd-caption">
            Every athlete is already entered here. Edit an existing entry
            instead.
          </p>
        )}
        <MultiSelect
          label="Divisions"
          value={divisions}
          onValueChange={(next) => setDivisions(next as Division[])}
          options={DIVISIONS.map((division) => ({
            value: division.id,
            label: division.label,
          }))}
        />
        <SharedInput
          label="Class"
          value={classLabel}
          onChange={(event) => setClassLabel(event.currentTarget.value)}
          placeholder="Open 163 cm, Masters 40+"
          hint="Federations name classes differently; free text."
        />
        <Select
          label="Status"
          value={status}
          onChange={(value) => setStatus(value as CompetitionEntry["status"])}
          options={ENTRY_STATUS_OPTIONS}
        />
        {isPast && (
          <section className="comp-dialog-section">
            <h3>Result</h3>
            <div className="comp-field-row">
              <SharedInput
                label="Placing"
                value={placing}
                onChange={(event) => setPlacing(event.currentTarget.value)}
                placeholder="2nd, 5th…"
              />
            </div>
            <TextArea
              label="Result note"
              rows={2}
              value={note}
              onChange={(event) => setNote(event.currentTarget.value)}
            />
          </section>
        )}
        <div className="cd-dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button primary disabled={!valid} onClick={save}>
            {entry ? "Save entry" : "Add athlete"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function SeasonManagerDialog({
  today,
  onClose,
}: {
  today: string;
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const [draft, setDraft] = useState<Season[]>(() =>
    structuredClone(state.seasons ?? []),
  );
  const patch = (id: string, next: Partial<Season>) =>
    setDraft((current) =>
      current.map((season) =>
        season.id === id ? { ...season, ...next } : season,
      ),
    );
  const valid = draft.every(
    (season) =>
      season.name.trim() &&
      season.startDate &&
      season.startDate <= season.endDate,
  );
  return (
    <Dialog title="Manage seasons" onClose={onClose} wide>
      <div className="comp-dialog">
        <p className="cd-caption">
          Seasons are optional named ranges. The selector filters the season and
          list views; without one, the next months show.
        </p>
        {draft.length === 0 && <p className="comp-muted">No seasons yet.</p>}
        {draft.map((season) => (
          <div className="comp-season-row" key={season.id}>
            <SharedInput
              label="Season name"
              value={season.name}
              onChange={(event) =>
                patch(season.id, { name: event.currentTarget.value })
              }
              placeholder="Spring 2027"
            />
            <DateField
              label="Starts"
              value={season.startDate}
              onChange={(startDate) => patch(season.id, { startDate })}
            />
            <DateField
              label="Ends"
              value={season.endDate}
              min={season.startDate}
              onChange={(endDate) => patch(season.id, { endDate })}
            />
            <IconButton
              label={`Remove ${season.name || "season"}`}
              onClick={() =>
                setDraft((current) =>
                  current.filter((candidate) => candidate.id !== season.id),
                )
              }
            >
              <Trash2 size={15} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        {!valid && (
          <p className="comp-field-error" role="alert">
            Every season needs a name and a start date on or before its end
            date.
          </p>
        )}
        <Button
          onClick={() =>
            setDraft((current) => [
              ...current,
              {
                id: uid("season"),
                name: "",
                startDate: today,
                endDate: addLocalDays(today, 90),
              },
            ])
          }
        >
          <Plus size={14} aria-hidden="true" /> Add season
        </Button>
        <div className="cd-dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            primary
            disabled={!valid}
            onClick={() => {
              setState((s) => ({
                ...s,
                seasons: draft.map((season) => ({
                  ...season,
                  name: season.name.trim(),
                })),
              }));
              toast("Seasons saved");
              onClose();
            }}
          >
            Save seasons
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
