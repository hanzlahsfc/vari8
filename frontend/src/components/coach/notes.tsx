"use client";

import { ArrowUpRight, Bell, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Checkbox, SegmentedControl, Tabs } from "../vari8/components";
import { TextArea } from "../vari8/inputs";
import { Section } from "../vari8/layouts";
import { missingPeakLogs, symptomAlert } from "./athlete/peak-view/peak-model";
import { deadlineReminders } from "./competitions/model";
import { type CoachState, formatDate, uid } from "./model";
import { useCoach } from "./store";
import { useLocalToday } from "./targets/use-local-today";
import {
  Button,
  DateField,
  DateTimeField,
  Dialog,
  Empty,
  IconButton,
  PageTitle,
  SearchBox,
  Select,
  Surface,
} from "./ui";
import "./notes.css";

type Item = {
  id: string;
  text: string;
  clientId?: string;
  owner: string;
  complete?: boolean;
  deadline?: string;
  reminderAt?: string;
  notes?: string;
  priority?: "low" | "normal" | "high";
};
type Editor = { kind: "note" | "todo"; item?: Item };
function parsePriority(value: string): NonNullable<Item["priority"]> {
  if (value === "low" || value === "high") return value;
  return "normal";
}

export function NotesWorkspace() {
  const { state, setState, navigate, toast } = useCoach();
  const today = useLocalToday();
  const reminders = deadlineReminders(state, today);
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState("all");
  const [status, setStatus] = useState("Open");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [text, setText] = useState("");
  const [destination, setDestination] = useState("workspace");
  const [tab, setTab] = useState<"todos" | "notes">("todos");
  const [deadline, setDeadline] = useState("");
  const [reminderAt, setReminderAt] = useState("");
  const [todoNotes, setTodoNotes] = useState("");
  const [priority, setPriority] = useState<Item["priority"]>("normal");
  const notesRef = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    const update = () => setWide(el.clientWidth >= 1500);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const clients = state.clients.filter((c) => !c.archived);
  const notes: Item[] = [
    ...(state.coachNotes ?? []).map((n) => ({ ...n, owner: "Workspace" })),
    ...clients.flatMap((c) =>
      c.internalNotes.map((n) => ({ ...n, owner: c.name, clientId: c.id })),
    ),
  ];
  const todos: Item[] = [
    ...(state.coachTodos ?? []).map((t) => ({
      ...t,
      text: t.title,
      owner: "Workspace",
      clientId: t.clientId,
    })),
    ...clients.flatMap((c) =>
      c.coachTasks.map((t) => ({
        ...t,
        text: t.title,
        owner: c.name,
        clientId: c.id,
      })),
    ),
  ];
  const matches = (item: Item) =>
    (scope === "all" || (item.clientId ?? "workspace") === scope) &&
    `${item.text} ${item.owner}`.toLowerCase().includes(search.toLowerCase());
  const peakItems = [
    ...symptomAlert(state),
    ...clients.flatMap((client) => missingPeakLogs(state, client.id, today)),
  ]
    .filter(
      (item) =>
        (scope === "all" || item.clientId === scope) &&
        `${item.title} ${item.detail} ${
          clients.find((client) => client.id === item.clientId)?.name ?? ""
        }`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const visibleNotes = notes.filter(matches);
  const visibleTodos = todos
    .filter(matches)
    .filter((t) => status === "All" || t.complete === (status === "Completed"));
  const openEditor = (kind: Editor["kind"], item?: Item) => {
    setText(item?.text ?? "");
    setDestination(item?.clientId ?? (scope !== "all" ? scope : "workspace"));
    setDeadline(item?.deadline ?? "");
    setReminderAt(item?.reminderAt ?? "");
    setTodoNotes(item?.notes ?? "");
    setPriority(item?.priority ?? "normal");
    setEditor({ kind, item });
  };
  const change = (
    s: CoachState,
    kind: Editor["kind"],
    item: Item,
    action: "save" | "delete" | "toggle",
  ): CoachState => {
    if (item.clientId)
      return {
        ...s,
        clients: s.clients.map((c) =>
          c.id !== item.clientId
            ? c
            : kind === "note"
              ? {
                  ...c,
                  internalNotes:
                    action === "delete"
                      ? c.internalNotes.filter((n) => n.id !== item.id)
                      : c.internalNotes.some((n) => n.id === item.id)
                        ? c.internalNotes.map((n) =>
                            n.id === item.id ? { ...n, text: item.text } : n,
                          )
                        : [
                            ...c.internalNotes,
                            { id: item.id, text: item.text },
                          ],
                }
              : {
                  ...c,
                  coachTasks:
                    action === "delete"
                      ? c.coachTasks.filter((t) => t.id !== item.id)
                      : c.coachTasks.some((t) => t.id === item.id)
                        ? c.coachTasks.map((t) =>
                            t.id === item.id
                              ? {
                                  ...t,
                                  title: item.text,
                                  deadline: item.deadline,
                                  reminderAt: item.reminderAt,
                                  notes: item.notes,
                                  priority: item.priority,
                                  complete:
                                    action === "toggle"
                                      ? !t.complete
                                      : (item.complete ?? t.complete),
                                }
                              : t,
                          )
                        : [
                            ...c.coachTasks,
                            {
                              id: item.id,
                              title: item.text,
                              complete: item.complete ?? false,
                              deadline: item.deadline,
                              reminderAt: item.reminderAt,
                              notes: item.notes,
                              priority: item.priority,
                            },
                          ],
                },
        ),
      };
    if (kind === "note")
      return {
        ...s,
        coachNotes:
          action === "delete"
            ? (s.coachNotes ?? []).filter((n) => n.id !== item.id)
            : (s.coachNotes ?? []).some((n) => n.id === item.id)
              ? (s.coachNotes ?? []).map((n) =>
                  n.id === item.id ? { ...n, text: item.text } : n,
                )
              : [...(s.coachNotes ?? []), { id: item.id, text: item.text }],
      };
    return {
      ...s,
      coachTodos:
        action === "delete"
          ? (s.coachTodos ?? []).filter((t) => t.id !== item.id)
          : (s.coachTodos ?? []).some((t) => t.id === item.id)
            ? (s.coachTodos ?? []).map((t) =>
                t.id === item.id
                  ? {
                      ...t,
                      title: item.text,
                      complete:
                        action === "toggle"
                          ? !t.complete
                          : (item.complete ?? t.complete),
                      deadline: item.deadline,
                      reminderAt: item.reminderAt,
                      notes: item.notes,
                      priority: item.priority,
                    }
                  : t,
              )
            : [
                ...(s.coachTodos ?? []),
                {
                  id: item.id,
                  title: item.text,
                  complete: item.complete ?? false,
                  deadline: item.deadline,
                  reminderAt: item.reminderAt,
                  notes: item.notes,
                  priority: item.priority,
                  clientId: item.clientId,
                },
              ],
    };
  };
  const remove = (kind: Editor["kind"], item: Item) => {
    setState((s) => change(s, kind, item, "delete"));
    toast(`${kind === "note" ? "Note" : "To-do"} removed.`, () =>
      setState((s) => change(s, kind, item, "save")),
    );
  };
  const owner = (item: Item) =>
    item.clientId ? (
      <button
        type="button"
        className="cd-notes-owner"
        onClick={() => navigate({ section: "clients", client: item.clientId })}
      >
        {item.owner}
        <ArrowUpRight size={13} />
      </button>
    ) : (
      <span className="cd-notes-owner">Workspace</span>
    );
  const todosPanel = (
    <Surface className="cd-notes-section">
      <Section
        title="To-dos"
        actions={
          <span>
            {todos.filter((t) => !t.complete && matches(t)).length} open
          </span>
        }
      >
        <SegmentedControl
          label="To-do status"
          value={status}
          onValueChange={setStatus}
          className="cd-notes-status"
          options={["Open", "Completed", "All"].map((value) => ({
            value,
            label: value,
          }))}
        />
        {visibleTodos.length ? (
          <ul className="cd-notes-list">
            {visibleTodos.map((t) => (
              <li
                key={`${t.clientId ?? "workspace"}-${t.id}`}
                className="cd-notes-item cd-notes-todo"
              >
                <Checkbox
                  label=""
                  ariaLabel={t.text}
                  className="cd-notes-todo-checkbox"
                  checked={Boolean(t.complete)}
                  onCheckedChange={() =>
                    setState((s) => change(s, "todo", t, "toggle"))
                  }
                />
                <div className="cd-notes-item-main">
                  <p
                    className={`cd-notes-text${t.complete ? " is-complete" : ""}`}
                  >
                    {t.text}
                  </p>
                  {t.notes && (
                    <p className="cd-notes-text cd-todo-notes">{t.notes}</p>
                  )}
                  <div className="cd-notes-item-footer">
                    {owner(t)}
                    <span
                      className={`cd-todo-priority is-${t.priority ?? "normal"}`}
                    >
                      {t.priority ?? "normal"}
                    </span>
                    {t.deadline && (
                      <time dateTime={t.deadline}>Due {t.deadline}</time>
                    )}
                    {t.reminderAt && (
                      <span title={`In-app reminder ${t.reminderAt}`}>
                        <Bell size={13} /> Reminder
                      </span>
                    )}
                  </div>
                </div>
                <div className="cd-notes-item-actions">
                  <IconButton
                    label={`Edit to-do: ${t.text}`}
                    onClick={() => openEditor("todo", t)}
                  >
                    <Pencil size={15} />
                  </IconButton>
                  <IconButton
                    label={`Remove to-do: ${t.text}`}
                    onClick={() => remove("todo", t)}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No to-dos here"
            action={
              <Button onClick={() => openEditor("todo")}>Add to-do</Button>
            }
          >
            {search
              ? "Try another search or scope."
              : status === "Completed"
                ? "Completed to-dos will appear here."
                : "Add a follow-up for yourself or an athlete."}
          </Empty>
        )}
      </Section>
    </Surface>
  );
  const notesPanel = (
    <Surface className="cd-notes-section">
      <Section
        title="Private notes"
        actions={<span>{visibleNotes.length}</span>}
      >
        {visibleNotes.length ? (
          <ul className="cd-notes-list">
            {visibleNotes.map((n) => (
              <li
                key={`${n.clientId ?? "workspace"}-${n.id}`}
                className="cd-notes-item"
              >
                <div className="cd-notes-item-main">
                  <p className="cd-notes-text">{n.text}</p>
                  <div className="cd-notes-item-footer">{owner(n)}</div>
                </div>
                <div className="cd-notes-item-actions">
                  <IconButton
                    label={`Edit note: ${n.text}`}
                    onClick={() => openEditor("note", n)}
                  >
                    <Pencil size={15} />
                  </IconButton>
                  <IconButton
                    label={`Remove note: ${n.text}`}
                    onClick={() => remove("note", n)}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="No notes here"
            action={
              <Button onClick={() => openEditor("note")}>Add note</Button>
            }
          >
            {search
              ? "Try another search or scope."
              : "Keep a workspace note or link it to an athlete."}
          </Empty>
        )}
      </Section>
    </Surface>
  );
  return (
    <>
      <div className="cd-notes-workspace" ref={notesRef}>
        <PageTitle
          title="Notes & to-dos"
          description="Your private notes and follow-ups, across the workspace."
          actions={
            <>
              <Button onClick={() => openEditor("note")}>
                <Plus size={15} />
                Add note
              </Button>
              <Button primary onClick={() => openEditor("todo")}>
                <Plus size={15} />
                Add to-do
              </Button>
            </>
          }
        />
        {reminders.length > 0 && (
          <Surface className="cd-notes-section comp-reminders">
            <Section
              title="Competition deadlines"
              actions={<span>{reminders.length} upcoming</span>}
            >
              <ul className="comp-reminder-list">
                {reminders.map((reminder) => {
                  const athlete = reminder.clientId
                    ? state.clients.find(
                        (client) => client.id === reminder.clientId,
                      )?.name
                    : undefined;
                  return (
                    <li
                      key={`${reminder.competitionId}:${reminder.kind}:${reminder.label}:${reminder.date}:${reminder.clientId ?? ""}`}
                    >
                      <button
                        type="button"
                        className="comp-reminder"
                        onClick={() =>
                          navigate({
                            section: "competitions",
                            competition: reminder.competitionId,
                          })
                        }
                      >
                        <span>
                          <b className="comp-reminder-label">
                            {reminder.kind === "show"
                              ? "Show day"
                              : reminder.label}
                          </b>
                          <small className="comp-reminder-sub">
                            {reminder.competitionName}
                            {athlete ? ` · ${athlete}` : ""}
                          </small>
                        </span>
                        <span className="comp-reminder-when">
                          {formatDate(reminder.date)}
                          <small className="comp-reminder-sub">
                            {reminder.daysLeft === 0
                              ? "today"
                              : `in ${String(reminder.daysLeft)} ${
                                  reminder.daysLeft === 1 ? "day" : "days"
                                }`}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Section>
          </Surface>
        )}
        {peakItems.length > 0 && (
          <Surface className="cd-notes-section comp-peak-items">
            <Section
              title="Competition"
              actions={<span>{peakItems.length} to review</span>}
            >
              <ul className="comp-reminder-list">
                {peakItems.map((item) => {
                  const athlete = clients.find(
                    (client) => client.id === item.clientId,
                  );
                  return (
                    <li key={`${item.kind}:${item.clientId}:${item.date}`}>
                      <button
                        type="button"
                        className="comp-reminder"
                        data-urgent={item.urgent ? "true" : undefined}
                        onClick={() =>
                          navigate({
                            section: "clients",
                            client: item.clientId,
                            tab: "Tracker",
                            peak: item.blockId,
                          })
                        }
                      >
                        <span>
                          <b className="comp-reminder-label">{item.title}</b>
                          <small className="comp-reminder-sub">
                            {athlete?.name ?? "Athlete"}
                            {item.detail ? ` · ${item.detail}` : ""}
                          </small>
                        </span>
                        <span className="comp-reminder-when">
                          {formatDate(item.date)}
                          <small className="comp-reminder-sub">
                            {item.date === today
                              ? "today"
                              : item.urgent
                                ? "urgent"
                                : "log now"}
                          </small>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Section>
          </Surface>
        )}
        <div className="cd-notes-toolbar">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Search notes, to-dos or athletes"
          />
          <Select
            label="Show notes and to-dos for"
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "Everyone & workspace" },
              { value: "workspace", label: "Workspace only" },
              ...clients.map((c) => ({ value: c.id, label: c.name })),
            ]}
          />
        </div>
        {wide ? (
          <div className="cd-notes-columns">
            {todosPanel}
            {notesPanel}
          </div>
        ) : (
          <Tabs
            label="Notes and to-dos"
            value={tab}
            onValueChange={(value) => setTab(value as "todos" | "notes")}
            className="cd-notes-tabs"
            items={[
              {
                value: "todos",
                label: `To-dos (${todos.filter((t) => !t.complete && matches(t)).length})`,
                content: todosPanel,
              },
              {
                value: "notes",
                label: `Private notes (${visibleNotes.length})`,
                content: notesPanel,
              },
            ]}
          />
        )}
      </div>
      {editor && (
        <Dialog
          title={`${editor.item ? "Edit" : "Add"} ${editor.kind === "note" ? "note" : "to-do"}`}
          onClose={() => setEditor(null)}
        >
          <form
            className="cd-notes-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              const item: Item = editor.item
                ? { ...editor.item, text: text.trim() }
                : {
                    id: uid(editor.kind),
                    text: text.trim(),
                    owner: "",
                    clientId:
                      destination === "workspace" ? undefined : destination,
                    complete: false,
                  };
              if (editor.kind === "todo") {
                item.deadline = deadline || undefined;
                item.reminderAt = reminderAt || undefined;
                item.notes = todoNotes.trim() || undefined;
                item.priority = priority;
                item.clientId =
                  destination === "workspace" ? undefined : destination;
              }
              setState((s) => change(s, editor.kind, item, "save"));
              setEditor(null);
              toast(`${editor.kind === "note" ? "Note" : "To-do"} saved.`);
            }}
          >
            <Select
              label="Keep in"
              value={destination}
              onChange={setDestination}
              disabled={Boolean(editor.item)}
              options={[
                { value: "workspace", label: "Workspace · no athlete" },
                ...clients.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <TextArea
              label={editor.kind === "note" ? "Note" : "To-do"}
              required
              autoFocus
              rows={editor.kind === "note" ? 5 : 3}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {editor.kind === "todo" && (
              <>
                <DateField
                  label="Deadline"
                  value={deadline}
                  onChange={setDeadline}
                />
                <DateTimeField
                  label="In-app reminder"
                  value={reminderAt}
                  onChange={setReminderAt}
                />
                <div className="cd-field-hint">
                  <small>
                    Shown in this workspace when its reminder time arrives.
                  </small>
                </div>
                <Select
                  label="Priority"
                  value={priority ?? "normal"}
                  onChange={(value) => setPriority(parsePriority(value))}
                  options={[
                    { value: "low", label: "Low" },
                    { value: "normal", label: "Normal" },
                    { value: "high", label: "High" },
                  ]}
                />
                <TextArea
                  label="Notes"
                  rows={3}
                  value={todoNotes}
                  onChange={(e) => setTodoNotes(e.target.value)}
                />
              </>
            )}
            <p className="cd-caption">
              Private to you. Athlete-linked items also appear in their profile.
            </p>
            <div className="cd-actions">
              <Button onClick={() => setEditor(null)}>Cancel</Button>
              <Button type="submit" primary disabled={!text.trim()}>
                Save {editor.kind === "note" ? "note" : "to-do"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
