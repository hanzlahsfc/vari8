"use client";
import {
  ArrowUpRight,
  CalendarDays,
  ClipboardCheck,
  MessageCircle,
  Pin,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Checkbox,
  SegmentedControl,
  Input as SharedInput,
  Tabs,
} from "../vari8/components";
import { TextArea } from "../vari8/inputs";
import { FormGrid, Toolbar } from "../vari8/layouts";
import { assignStaffClientTask, fetchStaffClientTasks } from "../data/clients";
import { createExtra } from "../data/checkins";
import {
  createCoachTask,
  deleteCoachTask,
  fetchCoachTasks,
  setCoachTaskCompleted,
} from "../data/notes";
import { AthleteOverview, AthleteProfileHeader } from "./athlete/overview";
import { AthleteTimelineTab } from "./athlete/timeline-tab";
import { AthleteTrackerTab } from "./athlete/tracker-tab";
import { clientSetupCustomized } from "./client-setup";
import {
  addDays,
  assignTemplate,
  type CoachClient,
  eventsBetween,
  formatDate,
  TODAY,
  uid,
  unreadCount,
} from "./model";
import { ClientTrainingLogs } from "./client-training-logs";
import { ClientMediaPanel } from "./media";
import { ClientPlansSummary } from "./plans/setup-ui";
import { useCoach } from "./store";
import { templateSetup } from "./template-setup";
import "./workspace-polish.css";
import {
  Avatar,
  Button,
  DateField,
  Dialog,
  Empty,
  IconButton,
  PageTitle,
  SearchBox,
  Select,
  Status,
  Surface,
  Toggle,
} from "./ui";
export function nextEvent(
  state: ReturnType<typeof useCoach>["state"],
  id: string,
) {
  return eventsBetween(state, TODAY, addDays(TODAY, 35)).find(
    (e) => e.clientId === id && !e.submission,
  );
}
export function ClientsWorkspace() {
  const { state, navigate, route } = useCoach();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All athletes");
  const [sort, setSort] = useState("Name");
  const [view, setView] = useState("Table");
  const attention = useCallback(
    (c: CoachClient) =>
      state.submissions.filter((s) => s.clientId === c.id && !s.response)
        .length +
      unreadCount(state, c.id) +
      c.clientTasks.filter((t) => t.status === "overdue").length,
    [state],
  );
  const list = useMemo(
    () =>
      state.clients
        .filter(
          (c) =>
            !c.archived &&
            `${c.name} ${c.label} ${c.phase} ${c.assignment?.snapshot.name}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .filter(
          (c) =>
            filter === "All athletes" ||
            (filter === "Needs attention"
              ? attention(c) > 0
              : unreadCount(state, c.id) > 0),
        )
        .sort((a, b) =>
          sort === "Name"
            ? a.name.localeCompare(b.name)
            : sort === "Attention"
              ? attention(b) - attention(a)
              : (nextEvent(state, a.id)?.date ?? "9999").localeCompare(
                  nextEvent(state, b.id)?.date ?? "9999",
                ),
        ),
    [state, search, filter, sort, attention],
  );
  if (route.client) {
    const c = state.clients.find((c) => c.id === route.client);
    return c ? (
      <ClientProfileSurface client={c} />
    ) : (
      <Empty
        title="Athlete not found"
        action={
          <Button onClick={() => navigate({ section: "clients" })}>
            Back to athletes
          </Button>
        }
      />
    );
  }
  return (
    <>
      <PageTitle
        title="Clients"
        description="The people behind the progress."
      />
      <Toolbar className="cd-roster-toolbar">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search athletes, labels or phases"
        />
        <Select
          label="Filter athletes"
          value={filter}
          options={["All athletes", "Needs attention", "Unread messages"]}
          onChange={setFilter}
        />
        <Select
          label="Sort athletes"
          value={sort}
          options={["Name", "Attention", "Next check-in"]}
          onChange={setSort}
        />
        <SegmentedControl
          label="Athlete display"
          value={view}
          onValueChange={setView}
          className="cd-roster-view-control"
          options={[
            { value: "Table", label: "Table" },
            { value: "Cards", label: "Cards" },
          ]}
        />
      </Toolbar>
      {list.length === 0 ? (
        <Surface>
          <Empty
            title="No athletes match"
            action={
              <Button
                onClick={() => {
                  setSearch("");
                  setFilter("All athletes");
                }}
              >
                Clear filters
              </Button>
            }
          />
        </Surface>
      ) : view === "Table" ? (
        <Surface>
          <div className="cd-table-scroll">
            <table className="cd-table cd-roster-table">
              <thead>
                <tr>
                  <th>Athlete</th>
                  <th>Coaching</th>
                  <th>Assigned template</th>
                  <th>Next check-in</th>
                  <th>Attention</th>
                  <th>
                    <span className="cd-sr">Open profile</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <button
                        type="button"
                        className="cd-person-button"
                        onClick={() =>
                          navigate({ section: "clients", client: c.id })
                        }
                      >
                        <Avatar client={c} />
                        <span>
                          <strong>{c.name}</strong>
                          <small>{c.label}</small>
                        </span>
                      </button>
                    </td>
                    <td>
                      {c.phase}
                      <small>Week {c.week}</small>
                    </td>
                    <td>
                      {c.assignment?.snapshot.name ?? "Not assigned"}
                      {c.assignment && (
                        <small>
                          {templateSetup(c.assignment.snapshot).views.length}{" "}
                          tabs
                        </small>
                      )}
                    </td>
                    <td>
                      {nextEvent(state, c.id)
                        ? formatDate(nextEvent(state, c.id)?.date ?? TODAY)
                        : "No scheduled dates"}
                    </td>
                    <td>
                      <div className="cd-roster-signals">
                        {state.submissions.some(
                          (s) => s.clientId === c.id && !s.response,
                        ) && (
                          <span>
                            <ClipboardCheck size={14} />
                            Awaiting feedback
                          </span>
                        )}
                        {unreadCount(state, c.id) > 0 && (
                          <span>
                            <MessageCircle size={14} />
                            {unreadCount(state, c.id)} unread
                          </span>
                        )}
                        {c.clientTasks.some((t) => t.status === "overdue") && (
                          <span>Overdue task</span>
                        )}
                        {attention(c) === 0 && (
                          <span className="cd-muted">Up to date</span>
                        )}
                      </div>
                    </td>
                    <td>
                      <IconButton
                        label={`Open ${c.name}`}
                        onClick={() =>
                          navigate({ section: "clients", client: c.id })
                        }
                      >
                        <ArrowUpRight size={17} />
                      </IconButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      ) : (
        <div className="cd-roster-cards">
          {list.map((c) => (
            <Surface key={c.id} className="cd-roster-card-surface">
              <button
                type="button"
                className="cd-roster-card"
                onClick={() => navigate({ section: "clients", client: c.id })}
              >
                <Avatar client={c} />
                <h2>{c.name}</h2>
                <p>
                  {c.label} · {c.phase}
                </p>
                <small>Coaching since {formatDate(c.coachingSince)}</small>
                <div className="cd-stat-row">
                  <span>Next check-in</span>
                  <strong>
                    {nextEvent(state, c.id)
                      ? formatDate(nextEvent(state, c.id)?.date ?? TODAY)
                      : "Not scheduled"}
                  </strong>
                </div>
                <span>
                  {attention(c)
                    ? `${attention(c)} items need attention`
                    : "Up to date"}
                </span>
              </button>
            </Surface>
          ))}
        </div>
      )}
    </>
  );
}
export function ClientProfileSurface({
  client: c,
  initialTab,
}: {
  client: CoachClient;
  /** Preview mode: keep tab selection local instead of changing the route. */
  initialTab?: string;
}) {
  const {
    state,
    setState,
    navigate,
    route,
    toast,
    hydrated,
    workspaceId,
    clientProfileIdFor,
  } = useCoach();
  const [localTab, setLocalTab] = useState(initialTab ?? "Overview");
  const tab = initialTab === undefined ? (route.tab ?? "Overview") : localTab;
  const [assign, setAssign] = useState(false);
  const [templateId, setTemplate] = useState(state.templates[0]?.id ?? "");
  const [noteText, setNoteText] = useState("");
  const [notePinned, setNotePinned] = useState(false);
  const [todoText, setTodoText] = useState("");
  const [todoDue, setTodoDue] = useState("");
  const [taskText, setTaskText] = useState("");
  const [taskDue, setTaskDue] = useState(addDays(TODAY, 7));
  const [extra, setExtra] = useState(false);
  // W2-A4: both cards on the Notes and tasks tab read remote. One pass per
  // opened profile resolves the backend profile id, then hydrates the client
  // task list and the per-client coach to-dos.
  const tasksSynced = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated || !workspaceId || tasksSynced.current === c.id) return;
    tasksSynced.current = c.id;
    void (async () => {
      try {
        const clientProfileId = await clientProfileIdFor(c.name);
        if (!clientProfileId) {
          tasksSynced.current = null;
          return;
        }
        const [tasks, todos] = await Promise.all([
          fetchStaffClientTasks(workspaceId, clientProfileId),
          fetchCoachTasks(workspaceId, clientProfileId),
        ]);
        setState((s) => ({
          ...s,
          clients: s.clients.map((client) =>
            client.id !== c.id
              ? client
              : {
                  ...client,
                  clientTasks: tasks
                    .filter((t) => t.status !== "cancelled")
                    .map((t) => ({
                      id: t.id,
                      title: t.title,
                      dueDate: t.dueDate,
                      status:
                        t.status === "open"
                          ? ("open" as const)
                          : ("complete" as const),
                    })),
                  coachTasks: todos.map((t) => ({
                    id: t.id,
                    title: t.title,
                    complete: t.complete,
                  })),
                },
          ),
        }));
      } catch {
        tasksSynced.current = null;
      }
    })();
  }, [hydrated, workspaceId, c.id, c.name, clientProfileIdFor, setState]);
  const update = (fn: (c: CoachClient) => CoachClient) =>
    setState((s) => ({
      ...s,
      clients: s.clients.map((client) =>
        client.id === c.id ? fn(client) : client,
      ),
    }));
  const history = state.submissions
    .filter((s) => s.clientId === c.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const profilePanel = (
    <div
      className={`cd-profile-content${tab === "Timeline" || tab === "Tracker" ? " cd-profile-content-wide" : ""}`}
    >
      {tab === "Overview" && <AthleteOverview client={c} />}
      {tab === "Timeline" && <AthleteTimelineTab client={c} />}
      {tab === "Tracker" && <AthleteTrackerTab client={c} />}
      {tab === "Plans" && (
        <>
          <ClientPlansSummary
            client={c}
            expanded
            onAssign={() => setAssign(true)}
          />
          <ClientTrainingLogs client={c} />
        </>
      )}
      {tab === "Check-ins" && (
        <Surface>
          <h2>Submission history</h2>
          {history.length ? (
            history.map((s) => (
              <div className="cd-history-row" key={s.id}>
                <div>
                  <strong>{formatDate(s.date, { year: "numeric" })}</strong>
                  <small>
                    {s.type} check-in · {s.note || s.answers[0]?.answer}
                  </small>
                </div>
                <Status
                  text={s.response ? "Feedback sent" : "Awaiting feedback"}
                />
                <Button
                  onClick={() =>
                    navigate({
                      section: "check-ins",
                      review: s.id,
                      client: c.id,
                    })
                  }
                >
                  Open review
                  <ArrowUpRight size={14} />
                </Button>
              </div>
            ))
          ) : (
            <Empty title="No submissions yet">
              Scheduled dates will appear in the shared calendar.
            </Empty>
          )}
          <div className="cd-card-actions">
            <Button
              onClick={() => navigate({ section: "check-ins", client: c.id })}
            >
              <CalendarDays size={14} />
              Open calendar
            </Button>
          </div>
        </Surface>
      )}
      {tab === "Notes & tasks" && (
        <div className="cd-nt-grid">
          <Surface>
            <h2>Private note</h2>
            <p className="cd-muted">Visible only in your workspace.</p>
            <TextArea
              label="Note"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
            />
            <Toggle
              label="Pin to overview"
              checked={notePinned}
              onChange={setNotePinned}
            />
            <div className="cd-card-actions">
              <Button
                primary
                disabled={!noteText.trim()}
                onClick={() => {
                  update((c) => ({
                    ...c,
                    internalNotes: [
                      ...c.internalNotes,
                      {
                        id: uid("note"),
                        text: noteText.trim(),
                        ...(notePinned ? { pinned: true } : {}),
                      },
                    ],
                  }));
                  setNoteText("");
                  setNotePinned(false);
                }}
              >
                Add note
              </Button>
            </div>
            <div className="cd-nt-list">
              {[...c.internalNotes]
                .sort(
                  (a, b) =>
                    Number(b.pinned ?? false) - Number(a.pinned ?? false),
                )
                .map((n) => (
                  <div className="cd-nt-row" key={n.id}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={n.pinned ? "cd-nt-pin is-pinned" : "cd-nt-pin"}
                      onClick={() =>
                        update((c) => ({
                          ...c,
                          internalNotes: c.internalNotes.map((x) =>
                            x.id === n.id ? { ...x, pinned: !x.pinned } : x,
                          ),
                        }))
                      }
                    >
                      <Pin
                        size={13}
                        aria-hidden="true"
                        fill={n.pinned ? "currentColor" : "none"}
                      />
                      {n.pinned ? "Unpin" : "Pin"}
                    </Button>
                    <p data-pinned={n.pinned || undefined}>{n.text}</p>
                    <IconButton
                      label="Remove note"
                      onClick={() =>
                        update((c) => ({
                          ...c,
                          internalNotes: c.internalNotes.filter(
                            (x) => x.id !== n.id,
                          ),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                ))}
            </div>
            {c.generalNotes.length > 0 && (
              <details className="cd-nt-general">
                <summary>General coaching notes</summary>
                {c.generalNotes.map((n) => (
                  <p className="cd-note-text" key={n.id}>
                    {n.text}
                  </p>
                ))}
              </details>
            )}
          </Surface>
          <Surface>
            <h2>Coach to-do</h2>
            <p className="cd-muted">Your own reminders.</p>
            <SharedInput
              label="To-do"
              value={todoText}
              onChange={(e) => setTodoText(e.target.value)}
            />
            <DateField
              label="Due (optional)"
              value={todoDue}
              onChange={setTodoDue}
            />
            <div className="cd-card-actions">
              <Button
                primary
                disabled={!todoText.trim() || !workspaceId}
                onClick={() => {
                  if (!workspaceId) return;
                  const title = todoText.trim();
                  const localId = uid("task");
                  update((client) => ({
                    ...client,
                    coachTasks: [
                      ...client.coachTasks,
                      {
                        id: localId,
                        title,
                        complete: false,
                        ...(todoDue ? { deadline: todoDue } : {}),
                      },
                    ],
                  }));
                  setTodoText("");
                  setTodoDue("");
                  void (async () => {
                    try {
                      const clientProfileId = await clientProfileIdFor(c.name);
                      if (!clientProfileId) return;
                      const todo = await createCoachTask(
                        workspaceId,
                        title,
                        clientProfileId,
                      );
                      update((client) => ({
                        ...client,
                        coachTasks: client.coachTasks.map((t) =>
                          t.id === localId ? { ...t, id: todo.id } : t,
                        ),
                      }));
                    } catch {
                      toast("To-do could not be saved.");
                    }
                  })();
                }}
              >
                Add to-do
              </Button>
            </div>
            <div className="cd-nt-list">
              {c.coachTasks.map((t) => (
                <div className="cd-nt-row" key={t.id}>
                  <Checkbox
                    className="cd-task"
                    label={t.title}
                    checked={t.complete}
                    onCheckedChange={(checked) => {
                      update((client) => ({
                        ...client,
                        coachTasks: client.coachTasks.map((x) =>
                          x.id === t.id ? { ...x, complete: checked } : x,
                        ),
                      }));
                      if (!workspaceId) return;
                      setCoachTaskCompleted(workspaceId, t.id, checked).catch(
                        () => toast("To-do could not be saved."),
                      );
                    }}
                  />
                  {t.deadline && <small>Due {formatDate(t.deadline)}</small>}
                  <IconButton
                    label={`Remove to-do: ${t.title}`}
                    onClick={() => {
                      update((client) => ({
                        ...client,
                        coachTasks: client.coachTasks.filter(
                          (x) => x.id !== t.id,
                        ),
                      }));
                      if (!workspaceId) return;
                      deleteCoachTask(workspaceId, t.id).catch(() =>
                        toast("To-do could not be removed."),
                      );
                    }}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              ))}
            </div>
          </Surface>
          <Surface>
            <h2>Client task</h2>
            <p className="cd-muted">Assigned to the client app.</p>
            <SharedInput
              label="Task"
              value={taskText}
              onChange={(e) => setTaskText(e.target.value)}
            />
            <DateField label="Deadline" value={taskDue} onChange={setTaskDue} />
            <div className="cd-card-actions">
              <Button
                primary
                disabled={!taskText.trim() || !taskDue || !workspaceId}
                onClick={() => {
                  if (!workspaceId) return;
                  const title = taskText.trim();
                  const dueDate = taskDue;
                  void (async () => {
                    try {
                      const clientProfileId = await clientProfileIdFor(c.name);
                      if (!clientProfileId) return;
                      const created = await assignStaffClientTask(
                        workspaceId,
                        clientProfileId,
                        { title, dueDate },
                      );
                      update((client) => ({
                        ...client,
                        clientTasks: [
                          ...client.clientTasks,
                          { id: created.id, title, dueDate, status: "open" },
                        ],
                      }));
                      setTaskText("");
                    } catch {
                      toast("Task could not be assigned.");
                    }
                  })();
                }}
              >
                Assign task
              </Button>
            </div>
            <div className="cd-nt-list">
              {c.clientTasks.map((t) => {
                const status =
                  t.status === "complete"
                    ? "Done"
                    : t.dueDate < TODAY
                      ? "Overdue"
                      : "Open";
                return (
                  <div className="cd-nt-row" key={t.id}>
                    <span className="cd-nt-task-title">
                      {t.title}
                      <small>Due {formatDate(t.dueDate)}</small>
                    </span>
                    <Status text={status} />
                  </div>
                );
              })}
            </div>
          </Surface>
        </div>
      )}
      {tab === "Media" && <ClientMediaPanel client={c} />}
    </div>
  );
  return (
    <>
      <AthleteProfileHeader
        client={c}
        onBack={() => navigate({ section: "clients" })}
        onAssign={() => setAssign(true)}
        onAddDate={() => setExtra(true)}
      />
      <Tabs
        label="Client profile"
        value={tab}
        onValueChange={(value) => {
          if (initialTab !== undefined) {
            setLocalTab(value);
            return;
          }
          navigate({
            ...route,
            section: "clients",
            client: c.id,
            tab: value === "Overview" ? undefined : value,
          });
        }}
        className="cd-profile-tabs"
        items={[
          "Overview",
          "Timeline",
          "Tracker",
          "Plans",
          "Check-ins",
          "Notes & tasks",
          "Media",
        ].map((value) => ({
          value,
          label: value,
          content: value === tab ? profilePanel : null,
        }))}
      />
      {assign && (
        <Dialog
          title={`Assign a setup to ${c.name}`}
          onClose={() => setAssign(false)}
        >
          {state.templates.length === 0 ? (
            <div className="cd-assignment-empty">
              <p>No saved templates yet.</p>
              <Button
                primary
                onClick={() => {
                  setAssign(false);
                  navigate({
                    ...route,
                    section: "templates",
                    editor: uid("template"),
                    client: c.id,
                  });
                }}
              >
                Create a template
              </Button>
              <Button onClick={() => setAssign(false)}>Cancel</Button>
            </div>
          ) : (
            <>
              <p className="cd-muted">
                Choose a saved setup. The client’s plans and history stay with
                their profile.
              </p>
              <Select
                label="Template"
                value={templateId}
                options={state.templates.map((t) => ({
                  value: t.id,
                  label: t.name,
                }))}
                onChange={setTemplate}
              />

              {state.templates.find((t) => t.id === templateId) && (
                <AssignmentInline
                  client={c}
                  templateId={templateId}
                  onClose={() => setAssign(false)}
                />
              )}
            </>
          )}
        </Dialog>
      )}
      {extra && (
        <ExtraDateDialog clientId={c.id} onClose={() => setExtra(false)} />
      )}
    </>
  );
}
function AssignmentInline({
  client,
  templateId,
  onClose,
}: {
  client: CoachClient;
  templateId: string;
  onClose: () => void;
}) {
  const { state, setState, toast, navigate, route } = useCoach();
  const [confirmReplace, setConfirmReplace] = useState(false);
  const t = state.templates.find((t) => t.id === templateId);
  if (!t) return null;
  const configuration = templateSetup(t, t.defaultVariant);
  const customized = clientSetupCustomized(client, state.templates);
  const assign = () => {
    setState((s) => assignTemplate(s, client.id, t, t.defaultVariant));
    toast("Template assigned; client plans and history retained");
    onClose();
    navigate({
      ...route,
      section: "clients",
      client: client.id,
      plan: "setup",
      tab: "Plans",
    });
  };
  return (
    <div className="cd-assignment-review">
      <h3>{t.name}</h3>
      <p className="cd-assignment-description">
        {t.description || "No description"}
      </p>
      <div className="cd-assignment-views">
        <strong>Included views</strong>
        <span>{configuration.views.join(" · ") || "No views configured"}</span>
      </div>
      <div className="cd-assignment-views">
        <strong>Nutrition</strong>
        <span>
          {configuration.views.some(
            (view) => view === "Nutrition" || view === "Mealplan",
          )
            ? configuration.nutrition
            : "Not configured"}
        </span>
      </div>
      <div className="cd-assignment-views">
        <strong>Training</strong>
        <span>
          {configuration.views.includes("Training Program")
            ? "Training program included"
            : "Not configured"}
        </span>
      </div>
      <div className="cd-assignment-views">
        <strong>Habits</strong>
        <span>{configuration.habits ? "Enabled" : "Not enabled"}</span>
      </div>
      {customized && (
        <p className="cd-assignment-warning" role="alert">
          This replaces {client.name}’s customized setup. Plans and history
          stay.
        </p>
      )}
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        {customized && !confirmReplace ? (
          <Button primary onClick={() => setConfirmReplace(true)}>
            Continue
          </Button>
        ) : (
          <Button primary onClick={assign}>
            {customized ? "Replace & assign" : "Assign & personalize"}
          </Button>
        )}
      </div>
    </div>
  );
}
export function ExtraDateDialog({
  clientId,
  onClose,
  existing,
  initialDate,
}: {
  clientId?: string;
  onClose: () => void;
  existing?: import("./model").Extra;
  initialDate?: string;
}) {
  const { state, setState, toast, workspaceId, clientProfileIdFor } =
    useCoach();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [client, setClient] = useState(
    existing?.clientId ?? clientId ?? state.clients[0]?.id ?? "",
  );
  const [date, setDate] = useState(
    existing?.date ?? initialDate ?? addDays(TODAY, 1),
  );
  const [type, setType] = useState(existing?.type ?? "Full");
  const [fieldOpts, setFieldOpts] = useState<{ fieldId: string; label: string; required: boolean }[]>([]);
  const [fieldVersionId, setFieldVersionId] = useState("");
  const [fieldIds, setFieldIds] = useState<string[]>([]);
  const [note, setNote] = useState(existing?.note ?? "");
  // Custom: load the regular form's published fields once the athlete and
  // workspace are known — the schedule-versions options carry them.
  useEffect(() => {
    if (type !== "Custom" || !client || !workspaceId) return;
    let on = true;
    const clientName = state.clients.find((c) => c.id === client)?.name;
    if (!clientName) return;
    void clientProfileIdFor(clientName).then(async (profileId) => {
      if (!profileId) return;
      const { apiFetch } = await import("../data/http");
      // The checklist must come from the same form createExtra pins — the
      // client's ACTIVE schedule-rule formId, not the alphabetically first
      // option (two published forms would otherwise swap the field set).
      const rules = await apiFetch<{
        items: { status: string; formId: string }[];
      }>(
        `/workspaces/${workspaceId}/checkins/schedule-rules?clientProfileId=${encodeURIComponent(profileId)}`,
      );
      const activeFormIds = [
        ...new Set(
          rules.items.filter((r) => r.status === "ACTIVE").map((r) => r.formId),
        ),
      ];
      const v = await apiFetch<{
        options: {
          formId: string;
          formVersionId: string;
          fields?: { fieldId: string; label: string; required: boolean }[];
        }[];
      }>(
        `/workspaces/${workspaceId}/checkins/schedule-versions?clientProfileId=${encodeURIComponent(profileId)}`,
      );
      const scoped = v.options.find((o) => o.formId === activeFormIds[0]);
      if (on && scoped?.fields) {
        setFieldOpts(scoped.fields);
        setFieldVersionId(scoped.formVersionId);
      }
    });
    return () => {
      on = false;
    };
  }, [type, client, workspaceId, state.clients, clientProfileIdFor]);
  const duplicate = state.extras.some(
    (e) => e.clientId === client && e.date === date && e.id !== existing?.id,
  );
  return (
    <Dialog
      title={
        existing
          ? "Reschedule additional check-in"
          : "Add an extra check-in date"
      }
      onClose={onClose}
    >
      <FormGrid columns={2} className="cd-extra-date-grid">
        <Select
          label="Athlete"
          value={client}
          options={state.clients.map((c) => ({ value: c.id, label: c.name }))}
          onChange={setClient}
        />
        <DateField
          label="Date · Europe/Vienna"
          min={TODAY}
          value={date}
          onChange={setDate}
        />
        <Select
          label="Requested update"
          value={type}
          options={["Full", "Custom"]}
          onChange={(v) => setType(v as "Full" | "Custom")}
        />
        {type === "Custom" ? (
          <fieldset className="cd-extra-fields">
            <legend>Fields the athlete fills</legend>
            {fieldOpts.length === 0 ? (
              <p className="app-lede cd-extra-type-note">
                Loading the regular form&apos;s fields…
              </p>
            ) : (
              fieldOpts.map((f) => (
                <label key={f.fieldId} className="cd-field-check">
                  <input
                    type="checkbox"
                    checked={fieldIds.includes(f.fieldId)}
                    onChange={(e) =>
                      setFieldIds((prev) =>
                        e.target.checked
                          ? [...prev, f.fieldId]
                          : prev.filter((id) => id !== f.fieldId),
                      )
                    }
                  />
                  {f.label}
                  {f.required ? <span className="cd-req">*</span> : null}
                </label>
              ))
            )}
          </fieldset>
        ) : null}
        <p className="app-lede cd-extra-type-note">
          {type === "Custom"
            ? "The athlete answers only the selected fields of the regular weekly form."
            : "An additional date uses the client's regular weekly form."}
        </p>
        <TextArea
          label="Note to athlete"
          className="cd-dialog-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What would you like to follow up on?"
        />
      </FormGrid>
      {duplicate && (
        <p role="alert" className="cd-error">
          This athlete already has an additional request on this date.
        </p>
      )}
      {saveError && (
        <p role="alert" className="cd-error">
          {saveError}
        </p>
      )}
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          primary
          disabled={
            saving || !client || !date || date < TODAY || duplicate || (type === "Custom" && fieldIds.length === 0)
          }
          onClick={async () => {
            setSaving(true);
            setSaveError("");
            try {
              const x = {
                id: existing?.id ?? uid("extra"),
                clientId: client,
                date,
                type,
                note,
              };
              const clientName = state.clients.find(
                (c) => c.id === client,
              )?.name;
              const profileId =
                workspaceId && clientName
                  ? await clientProfileIdFor(clientName)
                  : undefined;
              if (workspaceId && profileId && !existing) {
                const created = await createExtra({
                  workspaceId,
                  clientProfileId: profileId,
                  date,
                  type,
                  note,
                  fieldIds: type === "Custom" ? fieldIds : undefined,
                  formVersionId: type === "Custom" ? fieldVersionId : undefined,
                });
                x.id = created.instanceId;
              } else if (workspaceId && !profileId) {
                throw new Error(
                  "This athlete could not be resolved on the server",
                );
              }
              setState((s) => ({
                ...s,
                extras: existing
                  ? s.extras.map((e) => (e.id === existing.id ? x : e))
                  : [...s.extras, x],
              }));
              toast(
                existing
                  ? "Additional date updated"
                  : "Additional check-in scheduled",
              );
              onClose();
            } catch (err) {
              setSaveError(
                err instanceof Error
                  ? err.message
                  : "The check-in could not be scheduled",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save date"}
        </Button>
      </div>
    </Dialog>
  );
}
