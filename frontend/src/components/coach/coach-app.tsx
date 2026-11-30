"use client";
import {
  CalendarDays,
  Check,
  Layers3,
  MessageCircle,
  Moon,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  Sun,
  Trophy,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import {
  type CSSProperties,
  Fragment,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Input as Vari8Input } from "../vari8/components";
import { AppearanceControls } from "./appearance-controls";
import { CheckInsWorkspace } from "./check-ins";
import { ClientSetupPage } from "./client-setup-page";
import { ClientsWorkspace } from "./clients";
import { coachThemeStyle } from "./coach-theme";
import { CompetitionsWorkspace } from "./competitions/competitions-workspace";
import { TemplatesPage } from "./library-ui";
import { MessagesWorkspace } from "./messages";
import { type Route, type Section, seedState, unreadCount } from "./model";
import { NotesWorkspace } from "./notes";
import { IndividualPlanWorkspace } from "./plans/workspace";
import {
  QuickSearch,
  type QuickSearchMode,
  type QuickSearchOpenTab,
} from "./quick-search-palette";
import {
  CoachProvider,
  PaneProvider,
  PaneRegistryProvider,
  useCoach,
  useFocusedPaneNavigate,
  useWorkspaceView,
} from "./store";
import { TemplateEditor } from "./templates";
import { Button, Dialog, IconButton, Toggle, Transition } from "./ui";
import {
  clampSplitForWidth,
  type PaneState,
  paneActiveRoute,
  splitBounds,
  tabIcon,
  tabTitle,
  type WorkspaceLayout,
} from "./workspace-layout";
import {
  PaneDivider,
  PaneTabStrip,
  type TabDropTarget,
} from "./workspace-tabs";
import "./coach.css";

const NAV = [
  { id: "clients", label: "Clients", compact: "Clients", Icon: Users },
  { id: "templates", label: "Templates", compact: "Templates", Icon: Layers3 },
  {
    id: "check-ins",
    label: "Check-ins",
    compact: "Check-ins",
    Icon: CalendarDays,
  },
  { id: "competitions", label: "Competitions", compact: "Shows", Icon: Trophy },
  {
    id: "messages",
    label: "Messages",
    compact: "Messages",
    Icon: MessageCircle,
  },
  { id: "notes", label: "Notes & to-dos", compact: "Notes", Icon: NotebookPen },
] as const;

/** 480px of page content plus 24px pane gutters and a 15px scrollbar. */
const MIN_PANE_COLUMN_PX = 544;
const DIVIDER_PX = 12;
const TAB_DRAG_THRESHOLD = 4;

type TabDrag = {
  tabId: string;
  fromPaneId: string;
  title: string;
  x: number;
  y: number;
};

export function CoachApp() {
  return (
    <CoachProvider>
      <PaneRegistryProvider>
        <Workspace />
      </PaneRegistryProvider>
    </CoachProvider>
  );
}

function Workspace() {
  const {
    state,
    setState,
    hydrated,
    storageOk,
    route,
    notice,
    dismiss,
    toast,
  } = useCoach();
  const workspace = useWorkspaceView();
  const layout = workspace?.layout ?? null;
  const actions = workspace?.actions ?? null;
  const navigate = useFocusedPaneNavigate();
  const focusedRoute = layout
    ? (paneActiveRoute(layout, layout.focusedPaneId) ?? route)
    : route;
  const focusedTitle = tabTitle(focusedRoute, state);
  const [settings, setSettings] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMode, setSearchMode] = useState<QuickSearchMode>("replace");
  const [searchTabs, setSearchTabs] = useState<QuickSearchOpenTab[]>([]);
  const [isMac, setIsMac] = useState(false);
  const [isPhone, setIsPhone] = useState(false);
  const [panesWidth, setPanesWidth] = useState(0);
  const panesRef = useRef<HTMLDivElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const notifiedReminders = useRef(new Set<string>());
  const [tabDrag, setTabDrag] = useState<TabDrag | null>(null);
  const tabDragRef = useRef<TabDrag | null>(null);
  const [dropTarget, setDropTarget] = useState<TabDropTarget>(null);
  const dropTargetRef = useRef<TabDropTarget>(null);
  const dragCancelRef = useRef(false);
  const suppressTabClick = useRef(false);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad|iPod/.test(navigator.platform));
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const update = () => setIsPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const layoutReady = layout !== null;
  useLayoutEffect(() => {
    if (!layoutReady) return;
    const element = panesRef.current;
    if (!element) return;
    const update = () => setPanesWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [layoutReady]);

  useEffect(() => {
    if (!hydrated) return;
    const checkReminders = () => {
      const reminders = [
        ...(state.coachTodos ?? []).map((todo) => ({
          ...todo,
          clientId: todo.clientId ?? "workspace",
        })),
        ...state.clients.flatMap((client) =>
          client.coachTasks.map((todo) => ({
            ...todo,
            reminderAt:
              "reminderAt" in todo && typeof todo.reminderAt === "string"
                ? todo.reminderAt
                : undefined,
            clientId: client.id,
          })),
        ),
      ];
      const now = Date.now();
      const due = reminders.find((todo) => {
        const key = `${todo.clientId}:${todo.id}`;
        return (
          !todo.complete &&
          todo.reminderAt &&
          Date.parse(todo.reminderAt) <= now &&
          !notifiedReminders.current.has(key)
        );
      });
      if (!due) return;
      notifiedReminders.current.add(`${due.clientId}:${due.id}`);
      toast(`Reminder: ${due.title}`);
    };
    checkReminders();
    const interval = window.setInterval(checkReminders, 30_000);
    return () => window.clearInterval(interval);
  }, [hydrated, state.coachTodos, state.clients, toast]);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
    },
    [],
  );

  const pending = state.submissions.filter((s) => !s.response).length;
  const unread = state.preferences.notifications ? unreadCount(state) : 0;

  const focusedPane =
    layout?.panes.find((pane) => pane.id === layout.focusedPaneId) ?? null;
  const otherPane =
    layout?.panes.find((pane) => pane.id !== layout.focusedPaneId) ?? null;
  const fitsSplit = panesWidth >= MIN_PANE_COLUMN_PX * 2 + DIVIDER_PX;
  const showSplit = Boolean(
    layout && layout.panes.length === 2 && fitsSplit && !isPhone,
  );
  const renderedPanes =
    layout && !showSplit && focusedPane ? [focusedPane] : (layout?.panes ?? []);
  const showOtherPaneChip = Boolean(
    layout &&
      layout.panes.length === 2 &&
      renderedPanes.length === 1 &&
      otherPane &&
      !isPhone,
  );
  const otherPaneTitle =
    layout && otherPane
      ? tabTitle(
          paneActiveRoute(layout, otherPane.id) ?? { section: "clients" },
          state,
        )
      : "";
  const bounds = splitBounds(panesWidth, MIN_PANE_COLUMN_PX, DIVIDER_PX);
  const effectiveSplit = layout
    ? clampSplitForWidth(
        layout.split,
        panesWidth,
        MIN_PANE_COLUMN_PX,
        DIVIDER_PX,
      )
    : 0.5;
  // One template string drives both the pane columns and the matching header
  // columns, so a divider drag moves them together.
  const splitStyle = showSplit
    ? ({
        "--cd-split-template": `${String(effectiveSplit)}fr ${String(DIVIDER_PX)}px ${String(1 - effectiveSplit)}fr`,
      } as CSSProperties)
    : undefined;

  const openSearch = (
    mode: QuickSearchMode,
    openTabs: QuickSearchOpenTab[] = [],
  ) => {
    setSearchMode(mode);
    setSearchTabs(openTabs);
    setSearchOpen(true);
  };

  const openSection = (
    event: ReactMouseEvent<HTMLButtonElement>,
    section: Section,
  ) => {
    const next: Route = { section };
    if (event.metaKey || event.ctrlKey) actions?.open(next, "new-tab");
    else if (event.shiftKey) actions?.open(next, "beside");
    else navigate(next);
  };

  const setDrop = (target: TabDropTarget) => {
    dropTargetRef.current = target;
    setDropTarget(target);
  };

  const findDropTarget = (
    x: number,
    y: number,
    tabId: string,
  ): TabDropTarget => {
    const element = document.elementFromPoint(x, y);
    if (!element) return null;
    const strip = element.closest<HTMLElement>("[data-tab-strip]");
    if (strip) {
      const paneId = strip.dataset.tabStrip;
      if (!paneId) return null;
      const tabs = [
        ...strip.querySelectorAll<HTMLElement>("[data-tab-id]"),
      ].filter((node) => node.dataset.tabId !== tabId);
      let index = tabs.findIndex((node) => {
        const rect = node.getBoundingClientRect();
        return x < rect.left + rect.width / 2;
      });
      if (index === -1) index = tabs.length;
      return { kind: "strip", paneId, index } as const;
    }
    if (
      layout?.panes.length === 1 &&
      !element.closest(".cd-pane-tabs") &&
      !isPhone
    ) {
      const column = element.closest<HTMLElement>("[data-pane-column]");
      if (column) {
        const rect = column.getBoundingClientRect();
        if (x > rect.left + rect.width / 2) return { kind: "new-right" };
      }
    }
    return null;
  };

  const onTabPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    tabId: string,
    paneId: string,
  ) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest(".cd-tab-close")) return;
    dragCleanupRef.current?.();
    const startX = event.clientX;
    const startY = event.clientY;
    const pane = layout?.panes.find((candidate) => candidate.id === paneId);
    const tab = pane?.tabs.find((candidate) => candidate.id === tabId);
    let moved = false;

    const handleMove = (moveEvent: PointerEvent) => {
      if (!moved) {
        if (
          Math.abs(moveEvent.clientX - startX) < TAB_DRAG_THRESHOLD &&
          Math.abs(moveEvent.clientY - startY) < TAB_DRAG_THRESHOLD
        )
          return;
        moved = true;
        dragCancelRef.current = false;
        const next: TabDrag = {
          tabId,
          fromPaneId: paneId,
          title: tab ? tabTitle(tab.route, state) : "",
          x: moveEvent.clientX,
          y: moveEvent.clientY,
        };
        tabDragRef.current = next;
        setTabDrag(next);
        suppressTabClick.current = true;
        document.documentElement.classList.add("cd-tab-dragging");
      }
      if (dragCancelRef.current) return;
      const active = tabDragRef.current;
      if (!active) return;
      const next = {
        ...active,
        x: moveEvent.clientX,
        y: moveEvent.clientY,
      };
      tabDragRef.current = next;
      setTabDrag(next);
      setDrop(findDropTarget(moveEvent.clientX, moveEvent.clientY, tabId));
    };

    const handleKey = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape" || !tabDragRef.current) return;
      keyEvent.preventDefault();
      dragCancelRef.current = true;
      tabDragRef.current = null;
      dropTargetRef.current = null;
      setTabDrag(null);
      setDrop(null);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKey);
      document.documentElement.classList.remove("cd-tab-dragging");
      dragCleanupRef.current = null;
    };
    const handleUp = () => {
      const active = tabDragRef.current;
      const target = dropTargetRef.current;
      const wasDrag = moved || Boolean(active);
      cleanup();
      tabDragRef.current = null;
      setTabDrag(null);
      setDrop(null);
      if (wasDrag) {
        suppressTabClick.current = true;
        window.setTimeout(() => {
          suppressTabClick.current = false;
        }, 350);
      }
      if (active && !dragCancelRef.current && target) {
        if (target.kind === "new-right") {
          const source = layout?.panes.find((pane) =>
            pane.tabs.some((tab) => tab.id === active.tabId),
          );
          const activeRoute =
            layout && source ? paneActiveRoute(layout, source.id) : null;
          if (source?.tabs.length === 1 && activeRoute)
            actions?.open(activeRoute, "beside");
          else actions?.move(active.tabId, "new-right", 0);
        } else {
          actions?.move(active.tabId, target.paneId, target.index);
        }
      }
      dragCancelRef.current = false;
    };
    const handleCancel = () => {
      cleanup();
      tabDragRef.current = null;
      setTabDrag(null);
      setDrop(null);
      dragCancelRef.current = false;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKey);
    dragCleanupRef.current = cleanup;
  };

  const activateTab = (paneId: string, tabId: string) => {
    if (suppressTabClick.current) {
      suppressTabClick.current = false;
      return;
    }
    actions?.activate(paneId, tabId);
  };

  const renderPaneStrip = (pane: PaneState) => (
    <PaneTabStrip
      key={pane.id}
      pane={pane}
      paneIndex={
        layout
          ? layout.panes.findIndex((candidate) => candidate.id === pane.id)
          : 0
      }
      focused={pane.id === layout?.focusedPaneId}
      state={state}
      closable={!(layout?.panes.length === 1 && pane.tabs.length === 1)}
      draggedTabId={tabDrag?.tabId ?? null}
      dropIndex={
        dropTarget?.kind === "strip" && dropTarget.paneId === pane.id
          ? dropTarget.index
          : null
      }
      otherPane={
        showOtherPaneChip && pane.id === layout?.focusedPaneId && otherPaneTitle
          ? { title: otherPaneTitle }
          : null
      }
      onActivate={(tabId) => activateTab(pane.id, tabId)}
      onClose={(tabId) => actions?.requestClose(pane.id, tabId)}
      onTabPointerDown={(event, tabId) =>
        onTabPointerDown(event, tabId, pane.id)
      }
      onNewTab={() => {
        actions?.focus(pane.id);
        openSearch("new-tab");
      }}
      onSplit={() => {
        if (!layout) return;
        if (layout.panes.length === 2) {
          actions?.mergePanes();
          return;
        }
        if (pane.tabs.length === 2) {
          actions?.splitTwoTabs();
          return;
        }
        actions?.focus(pane.id);
        openSearch(
          "beside",
          pane.tabs
            .filter((tab) => tab.id !== pane.activeTabId)
            .map((tab) => ({
              id: tab.id,
              title: tabTitle(tab.route, state),
              icon: tabIcon(tab.route),
            })),
        );
      }}
      splitOpen={Boolean(layout && layout.panes.length === 2)}
      onFocusOther={() => {
        if (otherPane) actions?.focus(otherPane.id);
      }}
    />
  );

  const renderPane = (pane: PaneState) => (
    <WorkspacePane
      key={pane.id}
      pane={pane}
      focused={pane.id === layout?.focusedPaneId}
      layout={layout}
      hydrated={hydrated}
      showSplitDrop={Boolean(
        tabDrag &&
          dropTarget?.kind === "new-right" &&
          layout?.panes.length === 1,
      )}
      navigatePane={(next) => actions?.navigatePane(pane.id, next)}
      focusPane={() => actions?.focus(pane.id)}
    />
  );

  const utilityActions = (
    <div className="cd-utility-actions">
      <span className="cd-local-indicator">
        {storageOk ? "Local demo" : "Session only · storage unavailable"}
      </span>
      <IconButton
        label={
          state.preferences.mode === "dark"
            ? "Switch to light mode"
            : "Switch to dark mode"
        }
        onClick={() =>
          setState((s) => ({
            ...s,
            preferences: {
              ...s.preferences,
              mode: s.preferences.mode === "dark" ? "light" : "dark",
            },
          }))
        }
      >
        {state.preferences.mode === "dark" ? (
          <Sun size={17} />
        ) : (
          <Moon size={17} />
        )}
      </IconButton>
      <IconButton
        label="Workspace preferences"
        onClick={() => setSettings(true)}
      >
        <Settings2 size={17} />
      </IconButton>
    </div>
  );

  const mobileLogo = state.preferences.logo ? (
    <span className="cd-mobile-logo">
      <Image
        src={state.preferences.logo.dataUrl}
        alt="Workspace logo"
        fill
        unoptimized
        sizes="72px"
        style={{ objectFit: "contain" }}
      />
    </span>
  ) : null;

  return (
    <div
      className="coach-root v8-theme"
      data-mode={state.preferences.mode}
      data-sidebar-collapsed={Boolean(state.preferences.sidebarCollapsed)}
      style={coachThemeStyle(state.preferences)}
    >
      <a className="cd-skip" href="#coach-main">
        Skip to workspace
      </a>
      <aside className="cd-sidebar">
        <IconButton
          label={
            state.preferences.sidebarCollapsed
              ? "Expand sidebar"
              : "Collapse sidebar"
          }
          className="cd-sidebar-toggle"
          aria-expanded={!state.preferences.sidebarCollapsed}
          aria-controls="coach-navigation"
          onClick={() =>
            setState((s) => ({
              ...s,
              preferences: {
                ...s.preferences,
                sidebarCollapsed: !s.preferences.sidebarCollapsed,
              },
            }))
          }
        >
          {state.preferences.sidebarCollapsed ? (
            <PanelLeftOpen size={17} />
          ) : (
            <PanelLeftClose size={17} />
          )}
        </IconButton>
        <div className="cd-brand">
          {state.preferences.logo ? (
            <span className="cd-brand-logo">
              <Image
                src={state.preferences.logo.dataUrl}
                alt="Workspace logo"
                fill
                unoptimized
                sizes="172px"
                style={{ objectFit: "contain" }}
              />
            </span>
          ) : (
            <>
              <span className="cd-brand-symbol" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="cd-brand-wordmark">
                infinity<span className="cd-brand-period">.</span>
              </span>
            </>
          )}
        </div>
        <button
          ref={searchTriggerRef}
          type="button"
          className="cd-search-trigger"
          aria-label="Search workspace"
          aria-keyshortcuts="Meta+K Control+K"
          title="Search workspace"
          onClick={() => openSearch("replace")}
        >
          <Search size={17} aria-hidden="true" />
          <span className="cd-search-trigger-label">Search</span>
          <kbd className="cd-search-trigger-kbd">{isMac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
        <div className="cd-workspace-label v8-overline">COACH WORKSPACE</div>
        <nav id="coach-navigation" aria-label="Coach workspace">
          {NAV.map(({ id, label, compact, Icon }) => (
            <button
              key={id}
              type="button"
              aria-label={label}
              title={label}
              aria-current={focusedRoute.section === id ? "page" : undefined}
              onClick={(event) => openSection(event, id as Section)}
              onAuxClick={(event) => {
                if (event.button !== 1) return;
                event.preventDefault();
                actions?.open({ section: id as Section }, "new-tab");
              }}
              onMouseDown={(event) => {
                if (event.button === 1) event.preventDefault();
              }}
            >
              <Icon size={19} />
              <span className="cd-nav-label">
                <span className="cd-nav-label-wide">{label}</span>
                <span className="cd-nav-label-compact" aria-hidden="true">
                  {compact}
                </span>
              </span>
              {(id === "check-ins" ? pending : id === "messages" ? unread : 0) >
                0 && <b>{id === "check-ins" ? pending : unread}</b>}
            </button>
          ))}
        </nav>
        <div className="cd-sidebar-bottom">
          <button
            type="button"
            className="cd-account"
            aria-label="Workspace preferences for Liliana Mansfeld"
            title="Workspace preferences for Liliana Mansfeld"
            onClick={() => setSettings(true)}
          >
            <span className="cd-account-avatar">LM</span>
            <span className="cd-account-copy">
              <strong>Liliana Mansfeld</strong>
              <small>Coach</small>
            </span>
            <Settings2 size={17} />
          </button>
        </div>
      </aside>
      <div className="cd-workspace" style={splitStyle}>
        <header
          className="cd-utility-header"
          data-split={showSplit || undefined}
        >
          {showSplit ? (
            renderedPanes.map((pane, index) => (
              <Fragment key={pane.id}>
                {index === 1 && (
                  <div className="cd-header-divider" aria-hidden="true" />
                )}
                <div
                  className={`cd-header-pane${index === 1 ? " cd-header-pane-right" : ""}`}
                >
                  {renderPaneStrip(pane)}
                  {index === 1 && utilityActions}
                </div>
              </Fragment>
            ))
          ) : (
            <>
              <div className="cd-header-pane cd-header-pane-single">
                <div className="cd-mobile-heading">
                  {mobileLogo}
                  <span className="cd-mobile-title">{focusedTitle}</span>
                </div>
                {focusedPane && renderPaneStrip(focusedPane)}
              </div>
              {utilityActions}
            </>
          )}
        </header>
        <main
          id="coach-main"
          tabIndex={-1}
          className={`cd-main cd-main-${focusedRoute.section}${showSplit ? " cd-main-split" : ""}`}
          aria-label={NAV.find((n) => n.id === focusedRoute.section)?.label}
        >
          <div
            className={`cd-panes${showSplit ? " cd-panes-split" : ""}`}
            ref={panesRef}
            data-split={showSplit || undefined}
          >
            {!hydrated || !layout ? (
              <div className="cd-loading" role="status">
                Opening your workspace…
              </div>
            ) : (
              renderedPanes.map((pane, index) => (
                <Fragment key={pane.id}>
                  {renderPane(pane)}
                  {showSplit && index === 0 && (
                    <PaneDivider
                      split={effectiveSplit}
                      min={bounds.min}
                      max={bounds.max}
                      onChange={(fraction) => actions?.setSplit(fraction)}
                    />
                  )}
                </Fragment>
              ))
            )}
          </div>
          {tabDrag && (
            <div
              className="cd-tab-ghost"
              style={{ left: tabDrag.x + 12, top: tabDrag.y + 10 }}
              aria-hidden="true"
            >
              {tabDrag.title}
            </div>
          )}
        </main>
      </div>
      {notice && (
        <div className="cd-toast" role="status">
          <Check size={16} />
          <span>{notice.text}</span>
          {notice.undo && (
            <Button
              size="sm"
              onClick={() => {
                notice.undo?.();
                dismiss();
              }}
            >
              Undo
            </Button>
          )}
          <IconButton label="Dismiss notification" onClick={dismiss}>
            <X size={15} />
          </IconButton>
        </div>
      )}
      {settings && (
        <Dialog
          title="Workspace preferences"
          onClose={() => setSettings(false)}
        >
          <AppearanceControls
            preferences={state.preferences}
            onChange={(patch) =>
              setState((s) => ({
                ...s,
                preferences: { ...s.preferences, ...patch },
              }))
            }
          />
          <h3>Availability</h3>
          <Vari8Input
            label="Shown in your workspace"
            value={state.preferences.availability}
            onChange={(e) =>
              setState((s) => ({
                ...s,
                preferences: {
                  ...s.preferences,
                  availability: e.target.value,
                },
              }))
            }
          />
          <h3>In-app notification preferences</h3>
          <Toggle
            label="Unread message attention"
            checked={state.preferences.notifications}
            onChange={(notifications) =>
              setState((s) => ({
                ...s,
                preferences: { ...s.preferences, notifications },
              }))
            }
          />
          <Toggle
            label="Permitted priority message attention"
            checked={state.preferences.priorityNotifications}
            onChange={(priorityNotifications) =>
              setState((s) => ({
                ...s,
                preferences: {
                  ...s.preferences,
                  priorityNotifications,
                },
              }))
            }
          />
          <p className="cd-caption">
            Preferences are saved locally. System notifications are not used.
          </p>
          <details className="cd-reset">
            <summary>Reset this mockup</summary>
            <p>Resets this coach workspace only.</p>
            <Button
              onClick={() => {
                if (
                  window.confirm(
                    "Reset this coach workspace? Local templates, messages and feedback will return to their starting examples.",
                  )
                ) {
                  setState(seedState());
                  setSettings(false);
                  navigate({ section: "templates" });
                }
              }}
            >
              Reset coach workspace
            </Button>
          </details>
          <div className="cd-dialog-actions">
            <Button primary onClick={() => setSettings(false)}>
              Done
            </Button>
          </div>
        </Dialog>
      )}
      <QuickSearch
        open={searchOpen}
        mode={searchMode}
        openTabs={searchTabs}
        onPickOpenTab={(tabId) => actions?.move(tabId, "new-right", 0)}
        onOpen={() => openSearch("replace")}
        onClose={() => setSearchOpen(false)}
        triggerRef={searchTriggerRef}
      />
    </div>
  );
}

function WorkspacePane({
  pane,
  focused,
  layout,
  hydrated,
  showSplitDrop,
  navigatePane,
  focusPane,
}: {
  pane: PaneState;
  focused: boolean;
  layout: WorkspaceLayout | null;
  hydrated: boolean;
  showSplitDrop: boolean;
  navigatePane: (route: Route) => void;
  focusPane: () => void;
}) {
  const route = (layout && paneActiveRoute(layout, pane.id)) ?? {
    section: "clients" as const,
  };
  const panelId = `${pane.id}-panel`;
  const panelLabelledBy = `${pane.id}-tab-${pane.activeTabId}`;
  return (
    <div
      className={`cd-pane-column${route.section === "messages" ? " cd-pane-column-messages" : ""}`}
      data-pane-column={pane.id}
      data-focused={focused || undefined}
      onPointerDownCapture={focusPane}
    >
      <div className="cd-pane-scroll" data-pane-scroll={pane.id}>
        {hydrated ? (
          <PaneProvider
            paneId={pane.id}
            route={route}
            navigate={navigatePane}
            focused={focused}
            panelId={panelId}
            panelLabelledBy={panelLabelledBy}
          >
            <Transition key={transitionKey(route)}>
              <RouteView route={route} />
            </Transition>
          </PaneProvider>
        ) : (
          <div className="cd-loading" role="status">
            Opening your workspace…
          </div>
        )}
      </div>
      {showSplitDrop && (
        <div className="cd-split-drop" aria-hidden="true">
          <span>Open beside</span>
        </div>
      )}
    </div>
  );
}

function transitionKey(route: Route) {
  // The competition panel is a route, not a page: opening or closing it must
  // not remount (or re-animate) the whole competitions page. The route still
  // re-renders, so the panel and the beside/side-by-side layout update. The
  // show-day editor is a page of its own, so it keys on its entry.
  const showDay =
    route.section === "competitions" && route.tab === "show-day"
      ? `${route.competition ?? ""}-${route.entry ?? ""}-show-day`
      : "";
  return `${route.section}-${route.editor ?? ""}-${route.review ?? ""}-${route.section === "clients" || route.section === "check-ins" ? (route.client ?? "") : ""}-${route.section === "clients" && route.tab === "Setup" ? "setup" : ""}-${route.section === "templates" ? (route.tab ?? "") : ""}-${route.section === "templates" ? (route.plan ?? "") : ""}-${showDay}-${route.week ?? ""}`;
}

function RouteView({ route }: { route: Route }) {
  const { state } = useCoach();
  const selectedClient = route.client
    ? state.clients.find((client) => client.id === route.client)
    : undefined;
  if (route.section === "templates")
    return route.editor ? (
      <TemplateEditor id={route.editor} />
    ) : (
      <TemplatesPage />
    );
  if (route.section === "clients") {
    if (route.client && route.tab === "Setup" && selectedClient)
      return <ClientSetupPage client={selectedClient} />;
    if (route.plan && route.client && selectedClient)
      return <IndividualPlanWorkspace client={selectedClient} />;
    return <ClientsWorkspace />;
  }
  if (route.section === "check-ins") return <CheckInsWorkspace />;
  if (route.section === "notes") return <NotesWorkspace />;
  if (route.section === "competitions") return <CompetitionsWorkspace />;
  return <MessagesWorkspace />;
}
