"use client";

/**
 * Show-day editor (slice 3): the coach's sheet for one competition entry.
 * Header cards, the TIME / HRS OUT / INSTRUCTIONS table, item dialog, packing,
 * stage-time edit with Undo, templates and print. Pure scheduling lives in
 * show-day-model.ts; this file only reads and writes the stored plan.
 */

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { SegmentedControl, Input as SharedInput } from "../../vari8/components";
import { TextArea, TimePicker } from "../../vari8/inputs";
import { blocksFor, prescriptionFor } from "../athlete/peak-view/peak-model";
import { nutritionForDate } from "../athlete/timeline";
import { emptyPlanLibrary } from "../library";
import {
  type CoachClient,
  type CoachState,
  type Competition,
  type CompetitionEntry,
  formatDate,
  type ShowDayEventTime,
  type ShowDayItem,
  type ShowDayPlan,
  uid,
} from "../model";
import { useCoach } from "../store";
import { addLocalDays } from "../targets/model";
import {
  Button,
  Dialog,
  Empty,
  IconButton,
  Select,
  Surface,
  Toggle,
} from "../ui";
import {
  categoryLabel,
  clashes,
  clockedItems,
  defaultPlan,
  fromTemplate,
  gridRows,
  hoursOut,
  insertEventTimes,
  isClockTime,
  planForEntry,
  SHOW_DAY_CATEGORIES,
  SHOW_DAY_EVENT_TIMES,
  setStageTime,
  sortedItems,
  toTemplate,
} from "./show-day-model";
import { ShowDayPrint } from "./show-day-print";
import "./show-day.css";

const stageStamp = (stamp: string | undefined) =>
  stamp
    ? `updated ${formatDate(stamp, {
        hour: "2-digit",
        minute: "2-digit",
        day: undefined,
        month: undefined,
      })}`
    : "";

const dayLabelWithDate = (label: string, date: string) =>
  `${label} · ${formatDate(date, { weekday: "short", day: "numeric", month: "short" })}`;

function savePlanTo(state: CoachState, next: ShowDayPlan): CoachState {
  const plans = state.showDayPlans ?? [];
  return {
    ...state,
    showDayPlans: plans.some((plan) => plan.id === next.id)
      ? plans.map((plan) => (plan.id === next.id ? next : plan))
      : [...plans, next],
  };
}

/** Create a schedule for an entry, using the peak block's Travel when it has one. */
export function createShowDayPlan(
  state: CoachState,
  entry: CompetitionEntry,
  competition: Competition,
): ShowDayPlan {
  const block = blocksFor(state, entry.clientId)
    .filter((candidate) => candidate.entryIds.includes(entry.id))
    .at(-1);
  return defaultPlan(entry, competition, block);
}

/**
 * Route entry point for `competition=<id>&entry=<id>&tab=show-day`. It owns the
 * missing-plan state so a hand-typed URL still has a way in.
 */
export function ShowDayWorkspace({
  competitionId,
  entryId,
}: {
  competitionId: string;
  entryId: string;
}) {
  const { state, navigate, toast, setState } = useCoach();
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const competition = (state.competitions ?? []).find(
    (candidate) => candidate.id === competitionId,
  );
  const entry = (state.competitionEntries ?? []).find(
    (candidate) => candidate.id === entryId,
  );
  const client = entry
    ? state.clients.find((candidate) => candidate.id === entry.clientId)
    : undefined;
  const plan = planForEntry(state, entryId);
  const back = () =>
    navigate({ section: "competitions", competition: competitionId });

  if (!competition || !entry || !client)
    return (
      <div className="sd-page">
        <button
          type="button"
          className="v8-editor-header__back cd-page-back"
          onClick={() => navigate({ section: "competitions" })}
        >
          Back to competitions
        </button>
        <Surface>
          <Empty title="Schedule not found">
            This entry no longer exists in the workspace.
          </Empty>
        </Surface>
      </div>
    );

  if (!plan)
    return (
      <div className="sd-page">
        <button
          type="button"
          className="v8-editor-header__back cd-page-back"
          onClick={back}
        >
          Back to competition
        </button>
        <Surface>
          <Empty
            title="No show-day schedule yet"
            action={
              <div className="sd-empty-actions">
                <Button
                  primary
                  onClick={() => {
                    const next = createShowDayPlan(state, entry, competition);
                    setState((current) => savePlanTo(current, next));
                    toast("Show-day schedule created");
                  }}
                >
                  <Plus size={16} aria-hidden="true" /> Create schedule
                </Button>
                <Button onClick={() => setTemplatesOpen(true)}>
                  Start from template
                </Button>
              </div>
            }
          >
            {client.name} · {competition.name}. Add the day’s rows, times and
            packing once; print it for backstage.
          </Empty>
        </Surface>
        {templatesOpen && (
          <StartFromTemplateDialog
            entry={entry}
            competition={competition}
            onClose={() => setTemplatesOpen(false)}
            onStart={(next) => {
              setState((current) => savePlanTo(current, next));
              setTemplatesOpen(false);
              toast("Schedule started from template");
            }}
          />
        )}
      </div>
    );

  return (
    <ShowDayEditor
      plan={plan}
      competition={competition}
      entry={entry}
      client={client}
      onBack={back}
    />
  );
}

function ShowDayEditor({
  plan,
  competition,
  entry,
  client,
  onBack,
}: {
  plan: ShowDayPlan;
  competition: Competition;
  entry: CompetitionEntry;
  client: CoachClient;
  onBack: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const showDay =
    plan.days.find((day) => day.date === competition.date) ?? plan.days[0];
  const [activeDayId, setActiveDayId] = useState(showDay?.id ?? "");
  const day =
    plan.days.find((candidate) => candidate.id === activeDayId) ?? showDay;
  const [editing, setEditing] = useState<
    { item: ShowDayItem } | { item: null; dayId: string } | null
  >(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [packingDraft, setPackingDraft] = useState("");

  // Print styling is scoped to this page, so another page never prints as a
  // sheet even if the browser print dialog is opened from the workspace.
  useEffect(() => {
    document.body.classList.add("sd-print-active");
    return () => document.body.classList.remove("sd-print-active");
  }, []);

  const savePlan = (next: ShowDayPlan) =>
    setState((current) => savePlanTo(current, next));

  const patchPlan = (patch: Partial<ShowDayPlan>) =>
    savePlan({ ...plan, ...patch });

  const changeStageTime = (time: string) => {
    if (!isClockTime(time) || time === plan.stageTime) return;
    const previous = plan;
    savePlan(setStageTime(plan, time, new Date().toISOString()));
    toast(`Stage time ${time}`, () => savePlan(previous));
  };

  const days = [...plan.days].sort((a, b) => a.date.localeCompare(b.date));
  const addDay = (side: "before" | "after") => {
    const first = days[0];
    const last = days.at(-1);
    if (!first || !last) return;
    const date = addLocalDays(
      side === "before" ? first.date : last.date,
      side === "before" ? -1 : 1,
    );
    if (plan.days.some((candidate) => candidate.date === date)) return;
    const baseLabel =
      side === "before"
        ? plan.days.some((candidate) => candidate.label === "Day before")
          ? "Earlier day"
          : "Day before"
        : plan.days.some((candidate) => candidate.label === "Day after")
          ? "Later day"
          : "Day after";
    const id = `${plan.id}-day-${date}`;
    savePlan({
      ...plan,
      days: [...plan.days, { id, label: baseLabel, date }].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    });
    setActiveDayId(id);
    toast(`${baseLabel} added`);
  };

  const saveItem = (item: ShowDayItem) => {
    const exists = plan.items.some((candidate) => candidate.id === item.id);
    savePlan({
      ...plan,
      items: exists
        ? plan.items.map((candidate) =>
            candidate.id === item.id ? item : candidate,
          )
        : [...plan.items, item],
    });
    setEditing(null);
    toast(exists ? "Item saved" : "Item added");
  };

  const removeItem = (item: ShowDayItem) => {
    const previous = plan;
    savePlan({
      ...plan,
      items: plan.items.filter((candidate) => candidate.id !== item.id),
    });
    toast("Item removed", () => savePlan(previous));
  };

  const marked = clashes(plan, competition);
  const rows = day
    ? gridRows(plan, competition, day.id, plan.gridEvery30 === true)
    : [];

  const tanningSuggestions = [
    ...new Set(
      (state.showDayPlans ?? [])
        .map((candidate) => candidate.tanning?.company?.trim())
        .filter((company): company is string => Boolean(company)),
    ),
  ];

  const nutrition = nutritionForDate(client, competition.date);
  const showDayMeal = prescriptionFor(state, client.id, competition.date);
  const mealOptions = nutrition.plan
    ? "variants" in nutrition.plan
      ? nutrition.plan.variants.map((variant) => ({
          value: variant.id,
          label: variant.label,
        }))
      : nutrition.plan.options.map((option) => ({
          value: option.id,
          label: option.label,
        }))
    : [];

  const insertTimes = () => {
    const next = insertEventTimes(plan, competition);
    if (next === plan) {
      toast(
        competition.times
          ? "Event times are already in the schedule"
          : "Set event times on the competition first",
      );
      return;
    }
    const added = next.items.length - plan.items.length;
    savePlan(next);
    toast(
      added === 1
        ? "1 event time inserted"
        : `${String(added)} event times inserted`,
    );
  };

  const addPacking = () => {
    const text = packingDraft.trim();
    if (!text) return;
    savePlan({
      ...plan,
      packing: [...plan.packing, { id: uid("sd-pack"), text, done: false }],
    });
    setPackingDraft("");
  };

  const movePacking = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= plan.packing.length) return;
    const next = [...plan.packing];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    savePlan({ ...plan, packing: next });
  };

  return (
    <div className="sd-page">
      <header className="sd-page-head sd-no-print">
        <div>
          <button
            type="button"
            className="v8-editor-header__back cd-page-back"
            onClick={onBack}
          >
            Back to competition
          </button>
          <h1>Show day</h1>
          <p>
            {client.name} · {competition.name} ·{" "}
            {formatDate(competition.date, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </p>
        </div>
        <div className="sd-page-actions">
          <Button size="sm" onClick={insertTimes}>
            Insert event times
          </Button>
          <Button size="sm" onClick={() => setSaveTemplateOpen(true)}>
            Save as template
          </Button>
          <Button size="sm" onClick={() => setTemplatesOpen(true)}>
            Start from template
          </Button>
          <Button size="sm" primary onClick={() => window.print()}>
            <Printer size={15} aria-hidden="true" /> Print / PDF
          </Button>
        </div>
      </header>

      <div className="sd-screen">
        <div className="sd-head-grid">
          <div className="sd-head-cell">
            <Surface>
              <div className="sd-card sd-identity">
                {state.preferences.logo ? (
                  <span className="sd-logo">
                    <Image
                      src={state.preferences.logo.dataUrl}
                      alt="Workspace logo"
                      fill
                      unoptimized
                      sizes="120px"
                      style={{ objectFit: "contain" }}
                    />
                  </span>
                ) : (
                  <span className="sd-logo sd-logo-empty" aria-hidden="true">
                    <span>PRGRSS.</span>
                  </span>
                )}
                <div className="sd-identity-copy">
                  <strong>{client.name}</strong>
                  <span>
                    {competition.name} ·{" "}
                    {formatDate(competition.date, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    })}
                  </span>
                  <div className="sd-stage-field">
                    <div className="sd-stage-time">
                      <TimePicker
                        label="Estimated stage time"
                        value={plan.stageTime ?? ""}
                        onValueChange={changeStageTime}
                        emptyLabel="Not set"
                        size="sm"
                      />
                    </div>
                    {plan.stageTimeUpdatedAt && (
                      <span className="sd-updated">
                        ({stageStamp(plan.stageTimeUpdatedAt)})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Surface>
          </div>
          <div className="sd-head-cell">
            <Surface>
              <div className="sd-card">
                <h2>Tanning</h2>
                <div className="sd-tanning-grid">
                  <SharedInput
                    label="Company"
                    value={plan.tanning?.company ?? ""}
                    onChange={(event) =>
                      patchPlan({
                        tanning: {
                          ...plan.tanning,
                          company: event.currentTarget.value,
                        },
                      })
                    }
                    list="sd-tanning-companies"
                    placeholder="Pro Tan"
                  />
                  <TimePicker
                    label="Tanning time"
                    value={plan.tanning?.time ?? ""}
                    onValueChange={(time) =>
                      patchPlan({
                        tanning: { ...plan.tanning, time: time || undefined },
                      })
                    }
                    emptyLabel="Not set"
                    size="sm"
                  />
                </div>
                <datalist id="sd-tanning-companies">
                  {tanningSuggestions.map((company) => (
                    <option key={company} value={company} />
                  ))}
                </datalist>
                <p className="sd-caption">
                  Suggestions come from your past show days.
                </p>
              </div>
            </Surface>
          </div>
          <div className="sd-head-cell">
            <Surface>
              <div className="sd-card sd-fluid">
                <TextArea
                  label="Fluid guidance"
                  rows={3}
                  value={plan.fluidGuidance ?? ""}
                  onChange={(event) =>
                    patchPlan({ fluidGuidance: event.currentTarget.value })
                  }
                  placeholder="Sip to thirst…"
                />
              </div>
            </Surface>
          </div>
        </div>

        <div className="sd-day-bar">
          {days.length > 1 ? (
            <SegmentedControl
              label="Schedule day"
              value={day?.id ?? ""}
              onValueChange={setActiveDayId}
              options={days.map((candidate) => ({
                value: candidate.id,
                label: candidate.label,
              }))}
            />
          ) : (
            <span className="sd-day-label">
              {day ? dayLabelWithDate(day.label, day.date) : "Show day"}
            </span>
          )}
          <div className="sd-day-actions">
            <Button size="sm" variant="ghost" onClick={() => addDay("before")}>
              <Plus size={14} aria-hidden="true" /> Day before
            </Button>
            <Button size="sm" variant="ghost" onClick={() => addDay("after")}>
              <Plus size={14} aria-hidden="true" /> Day after
            </Button>
          </div>
        </div>

        <Surface>
          <div className="sd-schedule">
            <div className="sd-schedule-head">
              <div>
                <h2>Schedule</h2>
                {day && (
                  <p className="sd-caption">
                    {dayLabelWithDate(day.label, day.date)}
                  </p>
                )}
              </div>
              <div className="sd-schedule-actions">
                <Toggle
                  label="Show every 30 minutes"
                  detail="Empty half-hour rows"
                  checked={plan.gridEvery30 === true}
                  onChange={(value) =>
                    patchPlan({ gridEvery30: value ? true : undefined })
                  }
                />
                <Button
                  size="sm"
                  primary
                  onClick={() =>
                    setEditing({
                      item: null,
                      dayId: day?.id ?? showDay?.id ?? "",
                    })
                  }
                >
                  <Plus size={15} aria-hidden="true" /> Add item
                </Button>
              </div>
            </div>
            {rows.length === 0 ? (
              <Empty
                title="The day is open"
                action={
                  <Button
                    onClick={() =>
                      setEditing({
                        item: null,
                        dayId: day?.id ?? showDay?.id ?? "",
                      })
                    }
                  >
                    Add the first item
                  </Button>
                }
              >
                Add rows, or insert the competition’s event times.
              </Empty>
            ) : (
              <div className="sd-table-scroll">
                <table className="sd-table">
                  <thead>
                    <tr>
                      <th scope="col">Time</th>
                      <th scope="col">Hrs out</th>
                      <th scope="col">Instructions</th>
                      <th scope="col">
                        <span className="sd-visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      if (row.empty)
                        return (
                          <tr className="sd-grid-empty" key={row.clock}>
                            <td className="sd-cell-time">{row.clock}</td>
                            <td className="sd-cell-hrs">—</td>
                            <td className="sd-cell-instructions" />
                            <td className="sd-cell-actions" />
                          </tr>
                        );
                      return row.items.map((item) => {
                        const clock = clockedItems(
                          plan,
                          competition,
                          item.dayId,
                        ).find(
                          (candidate) => candidate.item.id === item.id,
                        )?.clock;
                        const out = hoursOut(clock, plan.stageTime);
                        const clash = marked.has(item.id);
                        return (
                          <tr
                            key={item.id}
                            className="sd-row"
                            data-highlight={item.highlight ? "true" : undefined}
                            data-clash={clash ? "true" : undefined}
                          >
                            <td className="sd-cell-time">{clock ?? "—"}</td>
                            <td className="sd-cell-hrs">
                              <span className="sd-narrow-label">Hrs out</span>
                              {out ?? "—"}
                            </td>
                            <td className="sd-cell-instructions">
                              <div className="sd-item-meta">
                                <span className="sd-cat">
                                  {categoryLabel(item.category)}
                                </span>
                                {item.highlight && (
                                  <span className="sd-flag">Must not miss</span>
                                )}
                                {item.formCheck && (
                                  <span className="sd-flag">Form check</span>
                                )}
                                {clash && (
                                  <span className="sd-clash">
                                    <AlertTriangle
                                      size={13}
                                      aria-hidden="true"
                                    />
                                    Clash
                                  </span>
                                )}
                                {item.linkedEventTime && (
                                  <span
                                    className="sd-flag sd-flag-quiet"
                                    title="Follows the competition’s event time"
                                  >
                                    Linked
                                  </span>
                                )}
                                {item.mealOptionId && (
                                  <span className="sd-flag sd-flag-quiet">
                                    Meal link
                                  </span>
                                )}
                              </div>
                              <strong className="sd-item-title">
                                {item.title}
                              </strong>
                              {item.body && (
                                <p className="sd-item-body">{item.body}</p>
                              )}
                            </td>
                            <td className="sd-cell-actions">
                              <div className="sd-actions">
                                <span
                                  className="sd-done"
                                  data-done={item.done ? "true" : undefined}
                                  role="img"
                                  title={
                                    item.done
                                      ? "Ticked by the athlete"
                                      : "Not ticked yet"
                                  }
                                  aria-label={
                                    item.done
                                      ? `${item.title} ticked by the athlete`
                                      : `${item.title} not ticked yet`
                                  }
                                >
                                  <Check size={13} aria-hidden="true" />
                                </span>
                                <IconButton
                                  label={`Edit ${item.title}`}
                                  size="sm"
                                  onClick={() => setEditing({ item })}
                                >
                                  <Pencil size={14} aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                  label={`Remove ${item.title}`}
                                  size="sm"
                                  onClick={() => removeItem(item)}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </IconButton>
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Surface>

        <Surface>
          <div className="sd-packing">
            <h2>Packing list</h2>
            <ul className="sd-packing-list">
              {plan.packing.map((packed, index) => (
                <li key={packed.id}>
                  <label className="sd-pack-check">
                    <input
                      type="checkbox"
                      checked={packed.done}
                      onChange={() =>
                        savePlan({
                          ...plan,
                          packing: plan.packing.map((candidate) =>
                            candidate.id === packed.id
                              ? { ...candidate, done: !candidate.done }
                              : candidate,
                          ),
                        })
                      }
                    />
                    <span>{packed.text}</span>
                  </label>
                  <span className="sd-pack-actions">
                    <IconButton
                      label={`Move ${packed.text} up`}
                      size="sm"
                      disabled={index === 0}
                      onClick={() => movePacking(index, -1)}
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Move ${packed.text} down`}
                      size="sm"
                      disabled={index === plan.packing.length - 1}
                      onClick={() => movePacking(index, 1)}
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Remove ${packed.text}`}
                      size="sm"
                      onClick={() =>
                        savePlan({
                          ...plan,
                          packing: plan.packing.filter(
                            (candidate) => candidate.id !== packed.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ul>
            <div className="sd-pack-add">
              <div className="sd-pack-add-field">
                <SharedInput
                  label="Add packing item"
                  value={packingDraft}
                  onChange={(event) =>
                    setPackingDraft(event.currentTarget.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addPacking();
                    }
                  }}
                  placeholder="Posing heels"
                />
              </div>
              <Button onClick={addPacking} disabled={!packingDraft.trim()}>
                <Plus size={15} aria-hidden="true" /> Add
              </Button>
            </div>
          </div>
        </Surface>
      </div>

      <ShowDayPrint
        plan={plan}
        competition={competition}
        client={client}
        day={day}
        rows={day ? sortedItems(plan, competition, day.id) : []}
      />

      {editing && (
        <ShowDayItemDialog
          plan={plan}
          competition={competition}
          dayId={"dayId" in editing ? editing.dayId : (day?.id ?? "")}
          item={"item" in editing ? editing.item : null}
          mealOptions={mealOptions}
          mealLabel={showDayMeal.nutrition.label}
          onClose={() => setEditing(null)}
          onSave={saveItem}
        />
      )}
      {saveTemplateOpen && (
        <SaveTemplateDialog
          plan={plan}
          showDate={competition.date}
          onClose={() => setSaveTemplateOpen(false)}
          onSave={(template) => {
            setState((current) => ({
              ...current,
              library: {
                ...(current.library ?? emptyPlanLibrary()),
                showDayTemplates: [
                  ...(current.library?.showDayTemplates ?? []),
                  template,
                ],
              },
            }));
            setSaveTemplateOpen(false);
            toast("Schedule saved as a template");
          }}
        />
      )}
      {templatesOpen && (
        <StartFromTemplateDialog
          entry={entry}
          competition={competition}
          onClose={() => setTemplatesOpen(false)}
          onStart={(next) => {
            const previous = plan;
            savePlan(next);
            setTemplatesOpen(false);
            toast("Schedule started from template", () => savePlan(previous));
          }}
        />
      )}
    </div>
  );
}

// ─── Item dialog ────────────────────────────────────────────────────

type TimeMode = "fixed" | "relative" | "linked";

function itemDraft(item: ShowDayItem | null, fallbackDayId: string) {
  if (!item)
    return {
      dayId: fallbackDayId,
      mode: "fixed" as TimeMode,
      time: "10:00",
      direction: "before" as "before" | "after",
      minutes: "60",
      linked: "" as ShowDayEventTime | "",
      category: "other",
      title: "",
      body: "",
      highlight: false,
      formCheck: false,
      mealOptionId: "",
    };
  const mode: TimeMode = item.linkedEventTime
    ? "linked"
    : item.time
      ? "fixed"
      : "relative";
  const offset = item.offsetMinutes ?? -60;
  return {
    dayId: item.dayId,
    mode,
    time: item.time ?? "10:00",
    direction: (offset < 0 ? "before" : "after") as "before" | "after",
    minutes: String(Math.abs(offset)),
    linked: item.linkedEventTime ?? ("" as ShowDayEventTime | ""),
    category: item.category,
    title: item.title,
    body: item.body ?? "",
    highlight: item.highlight === true,
    formCheck: item.formCheck === true,
    mealOptionId: item.mealOptionId ?? "",
  };
}

function nextItemId(plan: ShowDayPlan): string {
  let index = plan.items.length + 1;
  while (plan.items.some((item) => item.id === `${plan.id}-item-${index}`))
    index += 1;
  return `${plan.id}-item-${index}`;
}

function ShowDayItemDialog({
  plan,
  competition,
  dayId,
  item,
  mealOptions,
  mealLabel,
  onClose,
  onSave,
}: {
  plan: ShowDayPlan;
  competition: Competition;
  dayId: string;
  item: ShowDayItem | null;
  mealOptions: { value: string; label: string }[];
  mealLabel?: string;
  onClose: () => void;
  onSave: (item: ShowDayItem) => void;
}) {
  const [draft, setDraft] = useState(() => itemDraft(item, dayId));
  const [attempted, setAttempted] = useState(false);
  const patch = (next: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...next }));
  const minutes = Number(draft.minutes);
  const widthValid =
    draft.mode === "fixed"
      ? isClockTime(draft.time)
      : draft.mode === "linked"
        ? Boolean(draft.linked)
        : Number.isFinite(minutes) && minutes >= 0;
  const valid = draft.title.trim().length > 0 && widthValid;
  const missing = attempted && !valid;

  const submit = () => {
    setAttempted(true);
    if (!valid) return;
    const offset =
      draft.mode === "relative"
        ? minutes === 0
          ? 0
          : draft.direction === "before"
            ? -minutes
            : minutes
        : undefined;
    onSave({
      id: item?.id ?? nextItemId(plan),
      dayId: item?.dayId ?? draft.dayId,
      ...(draft.mode === "fixed" ? { time: draft.time } : {}),
      ...(draft.mode === "relative" ? { offsetMinutes: offset } : {}),
      ...(draft.mode === "linked" && draft.linked
        ? { linkedEventTime: draft.linked }
        : {}),
      category: draft.category,
      title: draft.title.trim(),
      ...(draft.body.trim() ? { body: draft.body.trim() } : {}),
      ...(draft.highlight ? { highlight: true } : {}),
      ...(draft.formCheck ? { formCheck: true } : {}),
      ...(draft.mealOptionId ? { mealOptionId: draft.mealOptionId } : {}),
      ...(item?.done ? { done: true } : {}),
    });
  };

  const competitionHas = (key: ShowDayEventTime) =>
    Boolean(competition.times?.[key]);

  return (
    <Dialog title={item ? "Edit item" : "Add item"} onClose={onClose} wide>
      <div className="sd-dialog-grid">
        <Select
          label="Time"
          value={draft.mode}
          onChange={(value) => patch({ mode: value as TimeMode })}
          options={[
            { value: "fixed", label: "Fixed time" },
            { value: "relative", label: "Relative to stage" },
            { value: "linked", label: "Linked event" },
          ]}
        />
        {draft.mode === "fixed" && (
          <TimePicker
            label="Clock time"
            value={draft.time}
            onValueChange={(time) => patch({ time })}
            error={
              missing && !isClockTime(draft.time) ? "Set a time" : undefined
            }
          />
        )}
        {draft.mode === "relative" && (
          <div className="sd-inline-fields">
            <Select
              label="Direction"
              value={draft.direction}
              onChange={(value) =>
                patch({ direction: value as "before" | "after" })
              }
              options={[
                { value: "before", label: "Before stage" },
                { value: "after", label: "After stage" },
              ]}
            />
            <SharedInput
              label="Minutes"
              type="number"
              min={0}
              max={720}
              value={draft.minutes}
              onChange={(event) =>
                patch({ minutes: event.currentTarget.value })
              }
              error={
                missing && !(Number.isFinite(minutes) && minutes >= 0)
                  ? "Use minutes"
                  : undefined
              }
            />
          </div>
        )}
        {draft.mode === "linked" && (
          <Select
            label="Competition event"
            value={draft.linked}
            onChange={(value) =>
              patch({ linked: value as ShowDayEventTime | "" })
            }
            options={[
              { value: "", label: "Choose an event" },
              ...SHOW_DAY_EVENT_TIMES.map((event) => ({
                value: event.key,
                label: competitionHas(event.key)
                  ? event.title
                  : `${event.title} (not set)`,
              })),
            ]}
          />
        )}
        <Select
          label="Category"
          value={draft.category}
          onChange={(value) => patch({ category: value })}
          options={SHOW_DAY_CATEGORIES.map((category) => ({
            value: category.id,
            label: category.label,
          }))}
        />
        <SharedInput
          label="Title"
          value={draft.title}
          onChange={(event) => patch({ title: event.currentTarget.value })}
          error={missing && !draft.title.trim() ? "Add a title" : undefined}
          placeholder="Meal 1"
        />
        <TextArea
          label="Instructions"
          rows={3}
          value={draft.body}
          onChange={(event) => patch({ body: event.currentTarget.value })}
          hint="Line breaks stay. The title is the bold line."
          placeholder="20 g oats, 40 g Himmeltau…"
        />
        <Select
          label="Meal link · optional"
          value={draft.mealOptionId}
          onChange={(value) => patch({ mealOptionId: value })}
          options={[{ value: "", label: "No meal link" }, ...mealOptions]}
          disabled={mealOptions.length === 0}
        />
        <p className="cd-caption">
          {mealOptions.length
            ? `From the show-day nutrition${mealLabel ? ` · ${mealLabel}` : ""}.`
            : "No show-day nutrition option is set for this athlete."}
        </p>
        <div className="sd-dialog-toggles">
          <Toggle
            label="Highlight"
            detail="Must not miss"
            checked={draft.highlight}
            onChange={(highlight) => patch({ highlight })}
          />
          <Toggle
            label="Form check"
            detail="Athlete sends a photo or video"
            checked={draft.formCheck}
            onChange={(formCheck) => patch({ formCheck })}
          />
        </div>
      </div>
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button primary onClick={submit}>
          {item ? "Save item" : "Add item"}
        </Button>
      </div>
    </Dialog>
  );
}

// ─── Template dialogs ───────────────────────────────────────────────

function SaveTemplateDialog({
  plan,
  showDate,
  onClose,
  onSave,
}: {
  plan: ShowDayPlan;
  showDate: string;
  onClose: () => void;
  onSave: (template: ReturnType<typeof toTemplate>) => void;
}) {
  const [name, setName] = useState("");
  const [includeInstructions, setIncludeInstructions] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const submit = () => {
    setAttempted(true);
    if (!name.trim()) return;
    onSave(
      toTemplate(plan, {
        name: name.trim(),
        includeInstructions,
        showDate,
        id: uid("show-day-template"),
        updatedAt: new Date().toISOString(),
      }),
    );
  };
  return (
    <Dialog title="Save as template" onClose={onClose}>
      <div className="sd-dialog-grid">
        <SharedInput
          label="Template name"
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          placeholder="Bikini, evening stage"
          error={attempted && !name.trim() ? "Add a name" : undefined}
        />
        <Toggle
          label="Include instructions"
          detail="Off by default: amounts stay in this schedule"
          checked={includeInstructions}
          onChange={setIncludeInstructions}
        />
        <p className="cd-caption">
          Relative times, categories and packing travel. Tick the athlete’s
          amounts only when you want them reused.
        </p>
      </div>
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button primary onClick={submit}>
          Save template
        </Button>
      </div>
    </Dialog>
  );
}

function StartFromTemplateDialog({
  entry,
  competition,
  onClose,
  onStart,
}: {
  entry: CompetitionEntry;
  competition: Competition;
  onClose: () => void;
  onStart: (plan: ShowDayPlan) => void;
}) {
  const { state } = useCoach();
  const templates = state.library?.showDayTemplates ?? [];
  return (
    <Dialog title="Start from template" onClose={onClose} wide>
      {templates.length === 0 ? (
        <Empty title="No show-day templates yet">
          Save a schedule as a template first; it will appear here for this
          athlete and the next.
        </Empty>
      ) : (
        <ul className="sd-template-list">
          {templates.map((template) => (
            <li key={template.id}>
              <div>
                <strong>{template.name}</strong>
                <small>
                  {template.days.length === 1
                    ? "1 day"
                    : `${String(template.days.length)} days`}{" "}
                  · {template.items.length} items · {template.packing.length}{" "}
                  packing
                  {template.updatedAt
                    ? ` · saved ${formatDate(template.updatedAt)}`
                    : ""}
                </small>
                {template.description && <p>{template.description}</p>}
              </div>
              <Button
                size="sm"
                onClick={() =>
                  onStart(fromTemplate(template, entry, competition))
                }
              >
                Use template
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Dialog>
  );
}
