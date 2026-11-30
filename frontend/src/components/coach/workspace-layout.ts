import type { CoachState, LibraryKind, Route, Section } from "./model";

export type PaneTab = {
  id: string;
  route: Route;
};

export type PaneState = {
  id: string;
  tabs: PaneTab[];
  activeTabId: string;
};

export type WorkspaceLayout = {
  version: 1;
  /** Left to right. One or two panes. */
  panes: PaneState[];
  focusedPaneId: string;
  /** Fraction of the workspace taken by the left pane. */
  split: number;
};

export const DEFAULT_SPLIT = 0.5;
export const MIN_SPLIT = 0.2;
export const MAX_SPLIT = 0.8;

const SECTIONS: Section[] = [
  "clients",
  "templates",
  "check-ins",
  "competitions",
  "messages",
  "notes",
];

const SECTION_LABELS: Record<Section, string> = {
  clients: "Clients",
  templates: "Templates",
  "check-ins": "Check-ins",
  competitions: "Competitions",
  messages: "Messages",
  notes: "Notes & to-dos",
};

const ROUTE_KEYS = [
  "section",
  "client",
  "editor",
  "review",
  "plan",
  "module",
  "tab",
  "competition",
  "week",
  "peak",
  "entry",
] as const;

const ROUTE_PARAM_KEYS = [
  "client",
  "editor",
  "review",
  "plan",
  "module",
  "tab",
  "competition",
  "week",
  "peak",
  "entry",
] as const;

const PLAN_LABELS: Record<string, string> = {
  nutrition: "Meal plan",
  training: "Training",
  supplements: "Supplements",
  setup: "Client setup",
  "activity-targets": "Activity targets",
  goals: "Goals",
  habits: "Habits",
};

export type WorkspaceIconName =
  | "Users"
  | "Layers3"
  | "CalendarDays"
  | "Trophy"
  | "MessageCircle"
  | "NotebookPen";

const SECTION_ICONS: Record<Section, WorkspaceIconName> = {
  clients: "Users",
  templates: "Layers3",
  "check-ins": "CalendarDays",
  competitions: "Trophy",
  messages: "MessageCircle",
  notes: "NotebookPen",
};

let idCounter = 0;

/** `crypto.randomUUID` with a counter fallback for environments without it. */
function generatedId(prefix: string) {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return `${prefix}-${uuid}`;
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

function newTabId() {
  return generatedId("tab");
}

function newPaneId() {
  return generatedId("pane");
}

function clampSplit(fraction: number) {
  if (!Number.isFinite(fraction)) return DEFAULT_SPLIT;
  return Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, fraction));
}

/** Route equality that treats a missing key and an undefined key as equal. */
export function sameRoute(a: Route, b: Route) {
  return ROUTE_KEYS.every((key) => a[key] === b[key]);
}

/**
 * Replace the active tab's route. The tab, its position and the focused pane
 * stay as they are.
 */
export function openInPlace(
  layout: WorkspaceLayout,
  paneId: string,
  route: Route,
): WorkspaceLayout {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane) return layout;
  return {
    ...layout,
    panes: layout.panes.map((candidate) =>
      candidate.id === paneId
        ? {
            ...candidate,
            tabs: candidate.tabs.map((tab) =>
              tab.id === candidate.activeTabId
                ? { ...tab, route: { ...route } }
                : tab,
            ),
          }
        : candidate,
    ),
  };
}

/**
 * Insert a tab right after the active one and activate it. A route already
 * open in the pane is activated instead of duplicated.
 */
export function openNewTab(
  layout: WorkspaceLayout,
  paneId: string,
  route: Route,
): WorkspaceLayout {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane) return layout;
  const existing = pane.tabs.find((tab) => sameRoute(tab.route, route));
  if (existing) return activateTab(layout, paneId, existing.id);
  const activeIndex = pane.tabs.findIndex((tab) => tab.id === pane.activeTabId);
  const tab: PaneTab = { id: newTabId(), route: { ...route } };
  const tabs = [...pane.tabs];
  tabs.splice(activeIndex + 1, 0, tab);
  return {
    ...layout,
    focusedPaneId: paneId,
    panes: layout.panes.map((candidate) =>
      candidate.id === paneId
        ? { ...candidate, tabs, activeTabId: tab.id }
        : candidate,
    ),
  };
}

/**
 * Open a route beside the current work: one pane gains a second pane on the
 * right, or a two-pane layout opens the route in the pane that is not focused.
 * The destination pane takes focus.
 */
export function openBeside(
  layout: WorkspaceLayout,
  route: Route,
): WorkspaceLayout {
  if (layout.panes.length === 1) {
    const tab: PaneTab = { id: newTabId(), route: { ...route } };
    const pane: PaneState = {
      id: newPaneId(),
      tabs: [tab],
      activeTabId: tab.id,
    };
    return {
      ...layout,
      panes: [...layout.panes, pane],
      focusedPaneId: pane.id,
    };
  }
  const target = layout.panes.find((pane) => pane.id !== layout.focusedPaneId);
  if (!target) return layout;
  return openNewTab(layout, target.id, route);
}

/** The route of a pane's active tab, or null when the pane is unknown. */
export function paneActiveRoute(
  layout: WorkspaceLayout,
  paneId: string,
): Route | null {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane) return null;
  return pane.tabs.find((tab) => tab.id === pane.activeTabId)?.route ?? null;
}

/**
 * The route that becomes active after closing a tab: its right neighbour,
 * else its left one, else the other pane's active tab. Null when closing is
 * not possible (the only tab of the only pane).
 */
export function closeNeighbourRoute(
  layout: WorkspaceLayout,
  paneId: string,
  tabId: string,
): Route | null {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane) return null;
  const index = pane.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return null;
  if (layout.panes.length === 1 && pane.tabs.length === 1) return null;
  const remaining = pane.tabs.filter((tab) => tab.id !== tabId);
  if (remaining.length > 0)
    return (remaining[index] ?? remaining[index - 1] ?? remaining[0]).route;
  const other = layout.panes.find((candidate) => candidate.id !== paneId);
  return other ? paneActiveRoute(layout, other.id) : null;
}

/**
 * Split the single pane by moving `tabId` into a new right pane. The active
 * tab never moves, so the tab strip's two-tab rule keeps the current page on
 * the left; focus also stays in the source pane.
 */
export function splitWithTab(
  layout: WorkspaceLayout,
  tabId: string,
): WorkspaceLayout {
  if (layout.panes.length !== 1) return layout;
  const source = layout.panes[0];
  if (source.tabs.length < 2) return layout;
  if (source.activeTabId === tabId) return layout;
  const index = source.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return layout;
  const tab = source.tabs[index];
  const pane: PaneState = {
    id: newPaneId(),
    tabs: [tab],
    activeTabId: tab.id,
  };
  return {
    ...layout,
    panes: [
      {
        ...source,
        tabs: source.tabs.filter((candidate) => candidate.id !== tabId),
      },
      pane,
    ],
    focusedPaneId: source.id,
  };
}

/**
 * The split control's two-tab rule: with exactly two tabs, the active tab
 * stays on the left and the other tab opens the right pane.
 */
export function splitTwoTabs(layout: WorkspaceLayout): WorkspaceLayout {
  if (layout.panes.length !== 1) return layout;
  const pane = layout.panes[0];
  if (pane.tabs.length !== 2) return layout;
  const other = pane.tabs.find((tab) => tab.id !== pane.activeTabId);
  return other ? splitWithTab(layout, other.id) : layout;
}

/**
 * Close a split by appending the right pane's tabs after the left pane's.
 * The focused pane's active tab stays active in the merged pane.
 */
export function mergePanes(layout: WorkspaceLayout): WorkspaceLayout {
  if (layout.panes.length !== 2) return layout;
  const [left, right] = layout.panes;
  const focused =
    layout.panes.find((pane) => pane.id === layout.focusedPaneId) ?? left;
  return {
    ...layout,
    panes: [
      {
        id: left.id,
        tabs: [...left.tabs, ...right.tabs],
        activeTabId: focused.activeTabId,
      },
    ],
    focusedPaneId: left.id,
  };
}

/**
 * Allowed divider fractions for a pane area of `width` pixels. The hard model
 * range (20–80%) still applies; a pixel minimum raises the floor on narrow
 * workspaces. `minPane` is the smallest pane column including its gutters.
 */
export function splitBounds(width: number, minPane: number, dividerWidth = 12) {
  if (!Number.isFinite(width) || width <= 0 || minPane <= 0)
    return { min: MIN_SPLIT, max: MAX_SPLIT };
  const usable = width - dividerWidth;
  if (usable <= 0) return { min: MIN_SPLIT, max: MAX_SPLIT };
  const floor = Math.min(0.5, Math.max(MIN_SPLIT, minPane / usable));
  return { min: floor, max: 1 - floor };
}

/** Clamp a divider fraction to both the model range and a measured width. */
export function clampSplitForWidth(
  fraction: number,
  width: number,
  minPane: number,
  dividerWidth = 12,
) {
  const bounds = splitBounds(width, minPane, dividerWidth);
  const value = Number.isFinite(fraction) ? fraction : DEFAULT_SPLIT;
  return Math.min(bounds.max, Math.max(bounds.min, value));
}

export function activateTab(
  layout: WorkspaceLayout,
  paneId: string,
  tabId: string,
): WorkspaceLayout {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane?.tabs.some((tab) => tab.id === tabId)) return layout;
  return {
    ...layout,
    focusedPaneId: paneId,
    panes: layout.panes.map((candidate) =>
      candidate.id === paneId
        ? { ...candidate, activeTabId: tabId }
        : candidate,
    ),
  };
}

export function focusPane(
  layout: WorkspaceLayout,
  paneId: string,
): WorkspaceLayout {
  if (!layout.panes.some((pane) => pane.id === paneId)) return layout;
  return { ...layout, focusedPaneId: paneId };
}

/**
 * Close a tab, activate its right neighbour (else its left one), and drop a
 * pane that becomes empty. The only tab of the only pane cannot be closed.
 */
export function closeTab(
  layout: WorkspaceLayout,
  paneId: string,
  tabId: string,
): WorkspaceLayout {
  const pane = layout.panes.find((candidate) => candidate.id === paneId);
  if (!pane) return layout;
  const index = pane.tabs.findIndex((tab) => tab.id === tabId);
  if (index === -1) return layout;
  if (layout.panes.length === 1 && pane.tabs.length === 1) return layout;
  const tabs = pane.tabs.filter((tab) => tab.id !== tabId);
  if (tabs.length === 0) {
    const panes = layout.panes.filter((candidate) => candidate.id !== paneId);
    return { ...layout, panes, focusedPaneId: panes[0].id };
  }
  const activeTabId =
    pane.activeTabId === tabId
      ? (pane.tabs[index + 1] ?? pane.tabs[index - 1]).id
      : pane.activeTabId;
  return {
    ...layout,
    panes: layout.panes.map((candidate) =>
      candidate.id === paneId ? { ...candidate, tabs, activeTabId } : candidate,
    ),
  };
}

/**
 * Reorder within a pane, move between panes, or create the right-hand split.
 * `index` is the insertion slot after the tab has left its old position.
 * The moved tab becomes active and its destination pane takes focus.
 */
export function moveTab(
  layout: WorkspaceLayout,
  tabId: string,
  toPaneId: string | "new-right",
  index: number,
): WorkspaceLayout {
  const source = layout.panes.find((pane) =>
    pane.tabs.some((tab) => tab.id === tabId),
  );
  if (!source) return layout;
  const tab = source.tabs.find((candidate) => candidate.id === tabId);
  if (!tab) return layout;
  const targetIndex = Number.isFinite(index)
    ? Math.max(0, Math.trunc(index))
    : 0;
  let targetId = toPaneId;
  let createRight = false;
  if (toPaneId === "new-right") {
    if (layout.panes.length === 1) {
      createRight = true;
    } else {
      const other = layout.panes.find((pane) => pane.id !== source.id);
      if (!other) return layout;
      targetId = other.id;
    }
  }
  if (!createRight && !layout.panes.some((pane) => pane.id === targetId))
    return layout;

  const sourceIndex = source.tabs.findIndex(
    (candidate) => candidate.id === tabId,
  );
  const sourceTabs = source.tabs.filter((candidate) => candidate.id !== tabId);
  const sourceActiveTabId =
    source.activeTabId === tabId
      ? (sourceTabs[sourceIndex] ?? sourceTabs.at(-1))?.id
      : source.activeTabId;

  if (createRight) {
    const pane: PaneState = {
      id: newPaneId(),
      tabs: [tab],
      activeTabId: tab.id,
    };
    const panes = layout.panes.flatMap((candidate) => {
      if (candidate.id !== source.id) return [candidate];
      if (sourceTabs.length === 0) return [];
      return [
        {
          ...candidate,
          tabs: sourceTabs,
          activeTabId: sourceActiveTabId ?? sourceTabs[0].id,
        },
      ];
    });
    return {
      ...layout,
      panes: [...panes, pane],
      focusedPaneId: pane.id,
    };
  }

  if (targetId === source.id) {
    const tabs = [...sourceTabs];
    tabs.splice(Math.min(targetIndex, tabs.length), 0, tab);
    return {
      ...layout,
      focusedPaneId: source.id,
      panes: layout.panes.map((candidate) =>
        candidate.id === source.id
          ? { ...candidate, tabs, activeTabId: tab.id }
          : candidate,
      ),
    };
  }

  const target = layout.panes.find((pane) => pane.id === targetId);
  if (!target) return layout;
  const targetTabs = [...target.tabs];
  targetTabs.splice(Math.min(targetIndex, targetTabs.length), 0, tab);
  return {
    ...layout,
    focusedPaneId: target.id,
    panes: layout.panes.flatMap((candidate) => {
      if (candidate.id === source.id) {
        if (sourceTabs.length === 0) return [];
        return [
          {
            ...candidate,
            tabs: sourceTabs,
            activeTabId: sourceActiveTabId ?? sourceTabs[0].id,
          },
        ];
      }
      if (candidate.id === target.id)
        return [{ ...candidate, tabs: targetTabs, activeTabId: tab.id }];
      return [candidate];
    }),
  };
}

export function setSplit(
  layout: WorkspaceLayout,
  fraction: number,
): WorkspaceLayout {
  return { ...layout, split: clampSplit(fraction) };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isSection(value: unknown): value is Section {
  return typeof value === "string" && SECTIONS.includes(value as Section);
}

function isLibraryKind(value: string | undefined): value is LibraryKind {
  return (
    value === "training" || value === "nutrition" || value === "supplements"
  );
}

/** Unknown or malformed routes fall back to the clients section. */
function normalizeRoute(value: unknown): Route {
  if (!isRecord(value) || !isSection(value.section))
    return { section: "clients" };
  const route: Route = { section: value.section };
  for (const key of ROUTE_PARAM_KEYS) {
    const field = value[key];
    if (typeof field === "string" && field.length > 0) route[key] = field;
  }
  return route;
}

function fallbackLayout(fallbackRoute: Route): WorkspaceLayout {
  const tabId = newTabId();
  const paneId = newPaneId();
  return {
    version: 1,
    panes: [
      {
        id: paneId,
        tabs: [{ id: tabId, route: normalizeRoute(fallbackRoute) }],
        activeTabId: tabId,
      },
    ],
    focusedPaneId: paneId,
    split: DEFAULT_SPLIT,
  };
}

/**
 * Validate persisted layout JSON. Structural problems replace the whole
 * layout with a single pane; individually bad values are repaired.
 */
export function sanitizeLayout(
  value: unknown,
  fallbackRoute: Route,
): WorkspaceLayout {
  const fallback = fallbackLayout(fallbackRoute);
  if (!isRecord(value) || value.version !== 1) return fallback;
  const rawPanes = value.panes;
  if (!Array.isArray(rawPanes) || rawPanes.length < 1 || rawPanes.length > 2)
    return fallback;
  const panes: PaneState[] = [];
  const paneIds = new Set<string>();
  const tabIds = new Set<string>();
  for (const rawPane of rawPanes) {
    if (!isRecord(rawPane)) return fallback;
    const id = rawPane.id;
    if (typeof id !== "string" || !id || paneIds.has(id)) return fallback;
    paneIds.add(id);
    const rawTabs = rawPane.tabs;
    if (!Array.isArray(rawTabs) || rawTabs.length === 0) return fallback;
    const tabs: PaneTab[] = [];
    for (const rawTab of rawTabs) {
      if (!isRecord(rawTab)) return fallback;
      const tabId = rawTab.id;
      if (typeof tabId !== "string" || !tabId || tabIds.has(tabId))
        return fallback;
      tabIds.add(tabId);
      tabs.push({ id: tabId, route: normalizeRoute(rawTab.route) });
    }
    const activeTabId =
      typeof rawPane.activeTabId === "string" &&
      tabs.some((tab) => tab.id === rawPane.activeTabId)
        ? rawPane.activeTabId
        : tabs[0].id;
    panes.push({ id, tabs, activeTabId });
  }
  const focusedPaneId =
    typeof value.focusedPaneId === "string" &&
    panes.some((pane) => pane.id === value.focusedPaneId)
      ? value.focusedPaneId
      : panes[0].id;
  const split =
    typeof value.split === "number" && Number.isFinite(value.split)
      ? clampSplit(value.split)
      : DEFAULT_SPLIT;
  return { version: 1, panes, focusedPaneId, split };
}

/**
 * The tab label: entity name plus page where that reads better, otherwise the
 * navigation label. Missing entities fall back to the section label.
 */
export function tabTitle(route: Route, state: CoachState): string {
  const sectionLabel = SECTION_LABELS[route.section] ?? "Clients";
  if (route.section === "clients") {
    const client = route.client
      ? state.clients.find((candidate) => candidate.id === route.client)
      : undefined;
    if (!client) return sectionLabel;
    if (route.plan)
      return `${client.name} · ${PLAN_LABELS[route.plan] ?? "Plans"}`;
    if (route.tab && route.tab !== "Overview")
      return `${client.name} · ${route.tab}`;
    return client.name;
  }
  if (route.section === "messages") {
    const client = route.client
      ? state.clients.find((candidate) => candidate.id === route.client)
      : undefined;
    return client ? `Messages · ${client.name}` : sectionLabel;
  }
  if (route.section === "templates") {
    if (route.editor) {
      const template = state.templates.find(
        (candidate) => candidate.id === route.editor,
      );
      return template?.name ?? sectionLabel;
    }
    if (route.plan && isLibraryKind(route.tab)) {
      const entry = state.library?.[route.tab]?.find(
        (candidate) => candidate.id === route.plan,
      );
      return entry?.name ?? sectionLabel;
    }
    return sectionLabel;
  }
  if (route.section === "competitions" && route.competition) {
    const competition = state.competitions?.find(
      (candidate) => candidate.id === route.competition,
    );
    if (route.tab === "show-day" && route.entry) {
      const entry = state.competitionEntries?.find(
        (candidate) => candidate.id === route.entry,
      );
      const client = entry
        ? state.clients.find((candidate) => candidate.id === entry.clientId)
        : undefined;
      return client
        ? `Show day · ${client.name}`
        : competition?.name
          ? `Show day · ${competition.name}`
          : sectionLabel;
    }
    return competition?.name ?? sectionLabel;
  }
  return sectionLabel;
}

/** Icon name used by the matching sidebar navigation item. */
export function tabIcon(route: Route): WorkspaceIconName {
  return SECTION_ICONS[route.section];
}
