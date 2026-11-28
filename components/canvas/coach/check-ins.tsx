"use client";
import { Popover } from "@base-ui/react/popover";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  MessageCircle,
  Plus,
  Video,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SegmentedControl } from "../vari8/components";
import { TextArea } from "../vari8/inputs";
import { ExtraDateDialog } from "./clients";
import { DemoRecorder, MediaCard } from "./media";
import {
  addDays,
  ALL_PARAMETERS,
  allParameters,
  type CoachClient,
  DAYS,
  type Event,
  type Extra,
  eventsBetween,
  formatDate,
  monday,
  type ReviewDraft,
  type Submission,
  submitFeedback,
  TODAY,
} from "./model";
import { useCoach } from "./store";
import { templateSetup } from "./template-setup";
import {
  cancelExtra,
  type CheckinInstanceRow,
  type CheckInReviewPanelWire,
  loadCheckInReview,
  loadCheckins,
  loadTrackerContext,
  mergeCheckinLoad,
  sendFeedback,
  type TrackerContextValue,
} from "../data/checkins";
import {
  CheckInReviewPanel,
  ProgressVisual,
} from "./check-in-review-panel";
import {
  Avatar,
  Button,
  Dialog,
  Empty,
  IconButton,
  PageTitle,
  Select,
  Status,
  Surface,
} from "./ui";
export function CheckInsWorkspace() {
  const {
    state,
    route,
    navigate,
    setState,
    toast,
    workspaceId,
    clientProfileIdFor,
  } = useCoach();
  const [mode, setMode] = useState("Week");
  const [anchor, setAnchor] = useState(TODAY);
  const [client, setClient] = useState(route.client ?? "all");
  const [status, setStatus] = useState("All statuses");
  const [selected, setSelected] = useState<Event | null>(null);
  const [add, setAdd] = useState(false);
  const [extraDate, setExtraDate] = useState<string>();
  const [edit, setEdit] = useState<Extra | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return;
    const update = () => setWide(el.clientWidth >= 1500);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  // PR-W6: the board reads the calendar, the submission headers and the
  // recurring rules from /api/v1 for the visible range. The range is reloaded
  // only when it actually moves, so a state merge cannot re-trigger the read.
  const instances = useRef<Record<string, CheckinInstanceRow>>({});
  const loadedRange = useRef("");
  // Bumped after a server write (cancel/restore) so the range effect re-fetches
  // even though the range key did not move.
  const [reload, setReload] = useState(0);
  const reloadRange = () => {
    loadedRange.current = "";
    setReload((n) => n + 1);
  };
  useEffect(() => {
    if (!workspaceId) return;
    const [from, to] = calendarRange(mode, anchor);
    const key = `${workspaceId}:${from}:${to}`;
    if (loadedRange.current === key) return;
    let live = true;
    loadCheckins({
      workspaceId,
      from,
      to,
      clients: state.clients.map((c) => ({ id: c.id, name: c.name })),
      profileIdFor: clientProfileIdFor,
    })
      .then((loaded) => {
        if (!live) return;
        instances.current = loaded.instances;
        // Mark the range read only once it landed: a mount that unmounts its
        // own effect (React's double-invoked dev effects) drops the first
        // result, and the guard must not then block the retry.
        loadedRange.current = key;
        setState((s) => {
          const failedIds = s.clients
            .filter((c) => loaded.failed.includes(c.name))
            .map((c) => c.id);
          const merged = mergeCheckinLoad(
            { extras: s.extras, submissions: s.submissions },
            { extras: loaded.extras, submissions: loaded.submissions },
            failedIds,
          );
          return {
            ...s,
            extras: merged.extras,
            submissions: merged.submissions,
            clients: s.clients.map((c) =>
              loaded.schedules[c.id]
                ? { ...c, schedules: loaded.schedules[c.id] }
                : c,
            ),
          };
        });
        if (loaded.failed.length)
          toast(`Check-ins did not load for ${loaded.failed.join(", ")}`);
      })
      .catch(() => {
        loadedRange.current = "";
        toast("Check-ins could not be loaded from the server");
      });
    return () => {
      live = false;
    };
  }, [
    workspaceId,
    mode,
    anchor,
    reload,
    clientProfileIdFor,
    setState,
    toast,
    state.clients,
  ]);
  if (route.review) {
    const sub = state.submissions.find((s) => s.id === route.review);
    return sub ? (
      <ReviewWorkspace submission={sub} />
    ) : (
      <Empty
        title="Submission not found"
        action={
          <Button onClick={() => navigate({ section: "check-ins" })}>
            Back to calendar
          </Button>
        }
      />
    );
  }
  const [start, end] = calendarRange(mode, anchor);
  const events = eventsBetween(state, start, end).filter(
    (e) =>
      (client === "all" || e.clientId === client) &&
      (status === "All statuses" || e.status === status),
  );
  const pending = state.submissions.filter((s) => !s.response).length;
  const move = (dir: number) => {
    if (mode === "Month") {
      const d = new Date(`${anchor.slice(0, 7)}-01T12:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() + dir);
      setAnchor(d.toISOString().slice(0, 10));
    } else setAnchor(addDays(anchor, dir * (mode === "Agenda" ? 28 : 7)));
    setSelected(null);
  };
  const renderDetails = (e: Event, c: CoachClient) => (
    <>
      <div className="cd-subheading">
        <span>Check-in details</span>
        <IconButton label="Close details" onClick={() => setSelected(null)}>
          <X size={18} />
        </IconButton>
      </div>
      <Avatar client={c} />
      <h2>{c.name}</h2>
      <p>
        {formatDate(e.date, {
          weekday: "long",
          year: "numeric",
        })}
      </p>
      <Status text={e.status} />
      <div className="cd-stat-row">
        <span>Origin</span>
        <strong>{e.origin}</strong>
      </div>
      <div className="cd-stat-row">
        <span>Update</span>
        <strong>{e.type}</strong>
      </div>
      {e.extra?.note && <p>{e.extra.note}</p>}
      {e.submission && (
        <Button
          primary
          onClick={() =>
            navigate({
              section: "check-ins",
              review: e.submission?.id,
              client: c.id,
            })
          }
        >
          Open {e.submission.response ? "feedback" : "review"}
          <ArrowRight size={15} />
        </Button>
      )}
      <Button onClick={() => navigate({ section: "messages", client: c.id })}>
        <MessageCircle size={15} />
        Open conversation
      </Button>
      <Button onClick={() => navigate({ section: "clients", client: c.id })}>
        View athlete profile
        <ArrowUpRight size={15} />
      </Button>
      {e.extra && !e.submission && (
        <>
          <Button onClick={() => setEdit(e.extra ?? null)}>
            Reschedule additional date
          </Button>
          <Button
            onClick={async () => {
              const x = e.extra;
              const profileId = await clientProfileIdFor(c.name);
              const row = x ? instances.current[x.id] : undefined;
              if (!x || !profileId || !row || !workspaceId) {
                toast("This additional date could not be removed");
                return;
              }
              try {
                const restore = await cancelExtra({
                  workspaceId,
                  clientProfileId: profileId,
                  instance: row,
                });
                setState((s) => ({
                  ...s,
                  extras: s.extras.filter((extra) => extra.id !== x.id),
                }));
                setSelected(null);
                reloadRange();
                toast("Additional date removed", async () => {
                  await restore();
                  reloadRange();
                });
              } catch {
                toast("This additional date could not be removed");
              }
            }}
          >
            Remove additional date
          </Button>
        </>
      )}
    </>
  );
  const eventBody = (e: Event, c: CoachClient) => (
    <>
      <span className="cd-event-athlete">
        <Avatar client={c} small />
        <strong>{c.name}</strong>
      </span>
      <span className="cd-event-type">
        {e.origin} · {e.type}
      </span>
      <Status text={e.status} />
    </>
  );
  const renderEvent = (e: Event) => {
    const c = state.clients.find((c) => c.id === e.clientId);
    if (!c) return null;
    if (wide)
      return (
        <button
          key={e.id}
          type="button"
          className={`cd-calendar-event ${selected?.id === e.id ? "is-selected" : ""}`}
          data-status={e.status}
          aria-pressed={selected?.id === e.id}
          onClick={() =>
            setSelected((current) => (current?.id === e.id ? null : e))
          }
        >
          {eventBody(e, c)}
        </button>
      );
    return (
      <Popover.Root
        key={e.id}
        modal={false}
        open={selected?.id === e.id}
        onOpenChange={(open) =>
          setSelected((current) =>
            open ? e : current?.id === e.id ? null : current,
          )
        }
      >
        <Popover.Trigger
          render={
            <button
              type="button"
              className={`cd-calendar-event ${selected?.id === e.id ? "is-selected" : ""}`}
              data-status={e.status}
            />
          }
        >
          {eventBody(e, c)}
        </Popover.Trigger>
        <Popover.Portal container={stage}>
          <Popover.Positioner
            className="cd-event-positioner"
            side={isMobile ? "bottom" : "right"}
            align="start"
            sideOffset={12}
            collisionPadding={{
              top: 12,
              right: 12,
              left: 12,
              bottom: isMobile ? 85 : 12,
            }}
            collisionAvoidance={{
              side: "flip",
              align: "shift",
              fallbackAxisSide: "end",
            }}
            positionMethod="absolute"
          >
            <Popover.Popup
              className="cd-event-detail"
              aria-label="Check-in details"
              initialFocus
              finalFocus
            >
              {renderDetails(e, c)}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    );
  };
  const monthGridStart = monday(start);
  const monthDays =
    Math.ceil(
      (Number(end.slice(8)) +
        ((new Date(`${start}T12:00:00Z`).getUTCDay() + 6) % 7)) /
        7,
    ) * 7;
  const selectedEvent = selected
    ? events.find((event) => event.id === selected.id)
    : undefined;
  const selectedClient = selectedEvent
    ? state.clients.find((client) => client.id === selectedEvent.clientId)
    : undefined;
  return (
    <>
      <div className="cd-checkins-workspace" ref={workspaceRef}>
        <PageTitle
          title="Check-ins"
          description="A little context. A better conversation."
          actions={
            <Button primary onClick={() => setAdd(true)}>
              <Plus size={16} />
              Add extra date
            </Button>
          }
        />
        <div className="cd-calendar-toolbar">
          <div className="cd-actions">
            <IconButton label="Previous period" onClick={() => move(-1)}>
              <ChevronLeft size={18} />
            </IconButton>
            <IconButton label="Next period" onClick={() => move(1)}>
              <ChevronRight size={18} />
            </IconButton>
            <h2>
              {formatDate(start)} – {formatDate(end, { year: "numeric" })}
            </h2>
            <Button
              onClick={() => {
                setAnchor(TODAY);
                setSelected(null);
              }}
            >
              Today
            </Button>
          </div>
          <SegmentedControl
            label="Calendar view"
            value={mode}
            className="cd-calendar-view-control"
            onValueChange={(value) => {
              setMode(value);
              setSelected(null);
            }}
            options={["Week", "Month", "Agenda"].map((value) => ({
              value,
              label: value,
            }))}
          />
        </div>
        <div className="cd-calendar-filters">
          <Select
            label="Athlete"
            value={client}
            onChange={(v) => {
              setClient(v);
              setSelected(null);
            }}
            options={[
              { value: "all", label: "All athletes" },
              ...state.clients.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
          <Select
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setSelected(null);
            }}
            options={[
              "All statuses",
              "Scheduled",
              "Overdue",
              "Awaiting feedback",
              "Feedback sent",
            ]}
          />
          <span className="cd-pending">
            <span>{pending}</span> awaiting feedback
          </span>
          <span className="cd-caption">Europe/Vienna · Monday first</span>
        </div>
        <div
          className="cd-calendar-stage"
          ref={stage}
          data-details={wide && selectedEvent ? "true" : undefined}
        >
          <Surface className={`cd-calendar cd-calendar-${mode.toLowerCase()}`}>
            {mode === "Week" && (
              <div className="cd-week-board">
                {Array.from({ length: 7 }, (_, i) => {
                  const date = addDays(start, i);
                  const dayEvents = events.filter((e) => e.date === date);
                  return (
                    <section
                      className="cd-calendar-day"
                      key={date}
                      data-today={date === TODAY}
                    >
                      <header>
                        <span>{DAYS[i].slice(0, 3)}</span>
                        <strong>{Number(date.slice(8))}</strong>
                        {date === TODAY && <small>Today</small>}
                      </header>
                      <div>
                        {dayEvents.map(renderEvent)}
                        {dayEvents.length === 0 && (
                          <span className="cd-day-empty">No check-ins</span>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="cd-day-add v8-add-button"
                        aria-label={`Add date ${date}`}
                        onClick={() => {
                          setExtraDate(date);
                          setAdd(true);
                        }}
                      >
                        <Plus size={14} />
                      </Button>
                    </section>
                  );
                })}
              </div>
            )}
            {mode === "Month" && (
              <div className="cd-month-board">
                {DAYS.map((d) => (
                  <div className="cd-month-weekday" key={d}>
                    {d.slice(0, 3)}
                  </div>
                ))}
                {Array.from({ length: monthDays }, (_, i) => {
                  const date = addDays(monthGridStart, i);
                  return (
                    <section
                      key={date}
                      data-today={date === TODAY}
                      className={`cd-month-day ${date.slice(0, 7) !== start.slice(0, 7) ? "cd-outside-month" : ""}`}
                    >
                      <strong>{Number(date.slice(8))}</strong>
                      {events.filter((e) => e.date === date).map(renderEvent)}
                    </section>
                  );
                })}
              </div>
            )}
            {mode === "Agenda" && (
              <div className="cd-agenda">
                {[...new Set(events.map((e) => e.date))].map((date) => (
                  <section key={date}>
                    <h3>{formatDate(date, { weekday: "long" })}</h3>
                    <div>
                      {events.filter((e) => e.date === date).map(renderEvent)}
                    </div>
                  </section>
                ))}
              </div>
            )}
            {events.length === 0 && (
              <Empty
                title="A quiet period"
                action={
                  <Button
                    onClick={() => {
                      setStatus("All statuses");
                      setClient("all");
                      setSelected(null);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              >
                No check-ins match these dates and filters.
              </Empty>
            )}
          </Surface>
          {wide && selectedEvent && selectedClient && (
            <Surface className="cd-calendar-rail">
              {renderDetails(selectedEvent, selectedClient)}
            </Surface>
          )}
        </div>
      </div>
      {add && (
        <ExtraDateDialog
          initialDate={extraDate}
          clientId={client !== "all" ? client : undefined}
          onClose={() => setAdd(false)}
        />
      )}
      {edit && (
        <ExtraDateDialog
          existing={edit}
          onClose={() => {
            setEdit(null);
            setSelected(null);
          }}
        />
      )}
    </>
  );
}
function ReviewWorkspace({ submission: sub }: { submission: Submission }) {
  const { state, setState, navigate, toast, workspaceId, clientProfileIdFor } =
    useCoach();
  const [visual, setVisual] = useState<string | null>(null);
  const c = state.clients.find((c) => c.id === sub.clientId);
  const draft: ReviewDraft = state.reviewDrafts[sub.id] ?? {
    text: "",
    changes: [],
  };
  const setDraft = (patch: Partial<ReviewDraft>) =>
    setState((s) => ({
      ...s,
      reviewDrafts: {
        ...s.reviewDrafts,
        [sub.id]: {
          ...(s.reviewDrafts[sub.id] ?? { text: "", changes: [] }),
          ...patch,
        },
      },
    }));
  // PR-W6: answers, visuals and any sent body come from the audited detail
  // read; the header list is answer-free on purpose. Card 06/#171 slice: the
  // one-call review read now feeds both the Submission patch and the review
  // panel's change summary. One idempotency anchor per mounted review, so a
  // second click retries rather than double-sends.
  const requestId = useRef(crypto.randomUUID());
  const [reviewPanel, setReviewPanel] = useState<CheckInReviewPanelWire | null>(
    null,
  );
  const answersRequested = useRef(sub.answers.length > 0);
  useEffect(() => {
    if (answersRequested.current || !workspaceId || !c) return;
    answersRequested.current = true;
    let live = true;
    clientProfileIdFor(c.name)
      .then((id) =>
        id
          ? loadCheckInReview(
              {
                workspaceId,
                clientProfileId: id,
                submissionId: sub.id,
              },
              sub,
            )
          : null,
      )
      .then((loaded) => {
        if (!live || !loaded) return;
        setReviewPanel(loaded.panel);
        setState((s) => ({
          ...s,
          submissions: s.submissions.map((x) =>
            x.id === loaded.submission.id ? loaded.submission : x,
          ),
        }));
      })
      .catch(() => {
        // Let a later mount/render of this review try the read again; the
        // empty answers stay until it succeeds.
        answersRequested.current = false;
        if (live) toast("This submission’s answers could not be loaded");
      });
    return () => {
      live = false;
    };
  }, [workspaceId, c, clientProfileIdFor, setState, sub, toast]);
  // PR-W6/R1: parameter rows come from the explicit DailyEntry tracker read for
  // this check-in date. `null` is "not read yet", `[]` is "nothing real to
  // draw" (a 403 `not_available` or a failed read), and the panel then shows its
  // empty line instead of borrowed numbers.
  const [tracker, setTracker] = useState<TrackerContextValue[] | null>(null);
  useEffect(() => {
    if (!workspaceId || !c) return;
    let live = true;
    clientProfileIdFor(c.name)
      .then((id) =>
        id
          ? loadTrackerContext({
              workspaceId,
              clientProfileId: id,
              submissionId: sub.id,
              entryDate: sub.date,
            })
          : [],
      )
      .then((values) => {
        if (live) setTracker(values);
      })
      .catch(() => {
        if (live) setTracker([]);
      });
    return () => {
      live = false;
    };
  }, [workspaceId, c, clientProfileIdFor, sub.id, sub.date]);
  if (!c) return <Empty title="Athlete not found" />;
  const variant = c.assignment
    ? templateSetup(c.assignment.snapshot, c.assignment.variantId)
    : undefined;
  const unit = (id: string) =>
    variant?.fields.find((f) => f.id === id) ?? {
      id,
      unit: allParameters().find((p) => p.id === id)?.units[0] ?? "",
    };
  return (
    <>
      <PageTitle
        title={`${c.name.split(" ")[0]}’s check-in`}
        description={`${sub.type} update · ${formatDate(sub.date, { weekday: "long", year: "numeric" })}`}
        back={() => navigate({ section: "check-ins" })}
        actions={
          <>
            <Status
              text={sub.response ? "Feedback sent" : "Awaiting feedback"}
            />
            <Button
              onClick={() => navigate({ section: "messages", client: c.id })}
            >
              <MessageCircle size={15} />
              Conversation
            </Button>
          </>
        }
      />
      <div className="cd-review-layout">
        <div className="cd-review-main">
          <div className="cd-review-columns">
            <CheckInReviewPanel
              panel={reviewPanel}
              submission={sub}
              client={c}
              draftActive={
                draft.text.trim().length > 0 ||
                draft.video !== undefined ||
                draft.changes.some((x) => x.before !== x.after) ||
                (draft.activations ?? []).length > 0
              }
              onOpenVisual={setVisual}
            />
            <div className="cd-review-evidence">
              <Surface>
                <div className="cd-subheading">
                  <h2>Tracker & progress</h2>
                  <Button
                    onClick={() =>
                      navigate({ section: "clients", client: c.id })
                    }
                  >
                    Open profile
                    <ArrowUpRight size={14} />
                  </Button>
                </div>
                {tracker === null ? null : tracker.length > 0 ? (
                  tracker.map((value) => (
                    <div className="cd-stat-row" key={value.parameterKey}>
                      <span>
                        {value.label ||
                          ALL_PARAMETERS.find(
                            (p) => p.id === value.parameterKey,
                          )?.name ||
                          value.parameterKey}
                      </span>
                      <strong>
                        {value.display}
                        {value.unit ? ` ${value.unit}` : ""}
                      </strong>
                    </div>
                  ))
                ) : (
                  <p className="cd-muted">
                    No tracker values recorded for this check-in date.
                  </p>
                )}
                <div className="cd-table-scroll">
                  <table className="cd-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Bodyweight</th>
                        <th>Sleep</th>
                        <th>Activity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.entries.map((e) => (
                        <tr key={e.date}>
                          <td>{formatDate(e.date)}</td>
                          <td>
                            {unit("weight").unit === "lb"
                              ? (e.weight * 2.20462).toFixed(1)
                              : e.weight}{" "}
                            {unit("weight").unit}
                          </td>
                          <td>{e.sleep} h</td>
                          <td>{e.steps.toLocaleString()} steps</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Surface>
            </div>
          </div>
          <Surface>
            <h2>
              <Flag size={17} />
              Flagged training notes
            </h2>
            {sub.flags.length ? (
              sub.flags.map((f) => (
                <div className="cd-flag-note" key={`${f.exercise}-${f.set}`}>
                  <strong>
                    {f.exercise} · Set {f.set}
                  </strong>
                  <small>{formatDate(f.date)} · Athlete training note</small>
                  <p>{f.text}</p>
                  <Button
                    onClick={() =>
                      navigate({
                        section: "clients",
                        client: c.id,
                        plan: "training",
                        review: sub.id,
                        tab: "Plans",
                      })
                    }
                  >
                    Open training setup
                    <ArrowUpRight size={14} />
                  </Button>
                </div>
              ))
            ) : (
              <p className="cd-muted">
                No flagged set notes in this submission.
              </p>
            )}
          </Surface>
        </div>
        <Surface className="cd-feedback-panel">
          <h2>{sub.response ? "Your feedback" : "Respond with context"}</h2>
          {sub.response ? (
            <>
              <p className="cd-feedback-text">{sub.response.text}</p>
              {sub.response.video && <MediaCard item={sub.response.video} />}
              {sub.response.changes.map((change) => (
                <p className="cd-change-summary" key={change}>
                  {change}
                </p>
              ))}
              <p className="cd-caption">
                <Check size={14} />
                Sent locally {formatDate(sub.response.date)}
              </p>
              <Button
                onClick={() => navigate({ section: "messages", client: c.id })}
              >
                View in conversation
                <ArrowRight size={14} />
              </Button>
            </>
          ) : (
            <>
              <TextArea
                label="Feedback to athlete"
                rows={8}
                value={draft.text}
                onChange={(e) => setDraft({ text: e.target.value })}
                placeholder="What’s going well? What should we focus on next?"
              />
              <p className="cd-caption">
                Draft kept automatically. Opening a review does not mark it
                answered.
              </p>
              <h3>
                <Video size={15} />
                Video feedback
              </h3>
              {draft.video ? (
                <MediaCard
                  item={draft.video}
                  onRemove={() => setDraft({ video: undefined })}
                />
              ) : (
                <DemoRecorder
                  kind="video"
                  clientName={c.name}
                  onAttach={(video) => setDraft({ video })}
                />
              )}
              <h3>Adjust this athlete’s plan</h3>
              <div className="cd-actions cd-wrap">
                <Button
                  onClick={() =>
                    navigate({
                      section: "clients",
                      client: c.id,
                      plan: "nutrition",
                      review: sub.id,
                      tab: "Plans",
                    })
                  }
                >
                  Nutrition
                  <ArrowUpRight size={14} />
                </Button>
                <Button
                  onClick={() =>
                    navigate({
                      section: "clients",
                      client: c.id,
                      plan: "training",
                      review: sub.id,
                      tab: "Plans",
                    })
                  }
                >
                  Training
                  <ArrowUpRight size={14} />
                </Button>
              </div>
              {(draft.activations ?? []).map((a) => (
                <div className="cd-plan-changes" key={a.versionId}>
                  <h3>
                    {a.kind === "nutrition" ? "Nutrition" : "Training"}{" "}
                    activated
                  </h3>
                  <p>
                    {a.name} · Starts {a.startDate}
                  </p>
                  <Button
                    onClick={() =>
                      navigate({
                        section: "clients",
                        client: c.id,
                        plan: a.kind,
                        review: sub.id,
                      })
                    }
                  >
                    View activated plan
                  </Button>
                </div>
              ))}
              {draft.changes.filter((x) => x.before !== x.after).length > 0 && (
                <div className="cd-plan-changes">
                  <h3>Changes included with feedback</h3>
                  {draft.changes
                    .filter((x) => x.before !== x.after)
                    .map((x) => (
                      <p key={x.field}>
                        {x.field === "calories"
                          ? "Daily energy target"
                          : x.field === "sets"
                            ? "Working sets"
                            : x.field}
                        : {x.before} → {x.after}
                      </p>
                    ))}
                  <Button
                    onClick={() =>
                      navigate({
                        section: "clients",
                        client: c.id,
                        plan: "nutrition",
                      })
                    }
                  >
                    View affected client plan
                    <ArrowUpRight size={14} />
                  </Button>
                </div>
              )}
              <Button
                primary
                className="cd-submit-feedback"
                disabled={!draft.text.trim() && !draft.video}
                onClick={async () => {
                  if (!workspaceId || !c) return;
                  if (!draft.text.trim()) {
                    toast("Video feedback is not stored yet; add a note to send");
                    return;
                  }
                  const profileId = await clientProfileIdFor(c.name);
                  if (!profileId) {
                    toast("Feedback could not be sent");
                    return;
                  }
                  try {
                    await sendFeedback({
                      workspaceId,
                      clientProfileId: profileId,
                      submissionId: sub.id,
                      body: draft.text.trim(),
                      clientRequestId: requestId.current,
                    });
                    // Re-arm the review read before the state merge re-renders:
                    // the refetch shows the acknowledged state and the sent
                    // feedback row instead of the stale pre-send panel.
                    answersRequested.current = false;
                    setState((s) =>
                      submitFeedback(s, sub.id, new Date().toISOString()),
                    );
                    toast("Feedback sent to the athlete’s local conversation");
                  } catch {
                    toast("Feedback could not be sent");
                  }
                }}
              >
                Submit feedback
                <ArrowRight size={16} />
              </Button>
            </>
          )}
        </Surface>
      </div>
      {visual && (
        <Dialog title={visual} onClose={() => setVisual(null)}>
          <ProgressVisual />
          <p className="cd-caption">
            Illustrative local progress visual, retained with the submission.
          </p>
        </Dialog>
      )}
    </>
  );
}
/** The visible range for a board mode, `YYYY-MM-DD` inclusive (PR-W6: shared
 * by the render and the server read so the two can never disagree). */
function calendarRange(mode: string, anchor: string): [string, string] {
  const start = mode === "Month" ? `${anchor.slice(0, 7)}-01` : monday(anchor);
  const monthEnd = new Date(`${start}T12:00:00Z`);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const end =
    mode === "Month"
      ? monthEnd.toISOString().slice(0, 10)
      : addDays(start, mode === "Agenda" ? 27 : 6);
  return [start, end];
}

