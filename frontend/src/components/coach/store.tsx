"use client";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { adoptPeakDemo } from "./athlete/peak-view/demo";
import { adoptAthleteDataDemo } from "./athlete-data-demo";
import { adoptAthleteProfileDemo } from "./athlete-profile-demo";
import { adoptClientAppDemo } from "./client-app-demo";
import { adoptCompetitionDemo } from "./competitions/demo";
import { migrateContestDates } from "./competitions/model";
import { adoptLibraryDemo } from "./library-demo";
import {
  type CoachState,
  isCoachState,
  type Media,
  type Route,
  registerCustomParameters,
  type Section,
  STORAGE_KEY,
  seedState,
} from "./model";
import { migrateCoachState } from "./plans/domain";
import { adoptAmaraTrainingExample } from "./plans/training/amara-example";
import { localToday } from "./targets/model";
import { normalizeTemplateSetups } from "./template-setup";
import { adoptTrainingLogDemo } from "./training-log-demo";
import {
  activateTab as activateLayoutTab,
  closeTab as closeLayoutTab,
  closeNeighbourRoute,
  focusPane as focusLayoutPane,
  mergePanes as mergeLayoutPanes,
  moveTab as moveLayoutTab,
  openBeside as openLayoutBeside,
  openInPlace as openLayoutInPlace,
  openNewTab as openLayoutNewTab,
  paneActiveRoute,
  sameRoute,
  sanitizeLayout,
  setSplit as setLayoutSplit,
  splitTwoTabs as splitLayoutTwoTabs,
  splitWithTab as splitLayoutWithTab,
  type WorkspaceLayout,
} from "./workspace-layout";

export type CoachStore = {
  state: CoachState;
  setState: Dispatch<SetStateAction<CoachState>>;
  hydrated: boolean;
  storageOk: boolean;
  route: Route;
  navigate: (route: Route) => void;
  guard: React.MutableRefObject<((route: Route) => boolean) | null>;
  toast: (text: string, undo?: () => void) => void;
  notice: { text: string; undo?: () => void } | null;
  dismiss: () => void;
  media: Record<string, string>;
  attach: (media: Media, blob: Blob) => void;
  /** Read-only sandbox (setup preview) — workspace chrome must not act. */
  preview?: boolean;
};
/**
 * Exported so read-only surfaces (the setup preview) can supply the same
 * `useCoach()` contract without forking the store logic.
 */
export const CoachContext = createContext<CoachStore | null>(null);
export function useCoach() {
  const value = useContext(CoachContext);
  if (!value) throw new Error("Coach provider required");
  return value;
}
export function routeUrl(route: Route) {
  const q = new URLSearchParams({ section: route.section });
  for (const key of [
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
  ] as const)
    if (route[key]) q.set(key, route[key]);
  return `/coach?${q.toString()}`;
}

// ─── Panes ──────────────────────────────────────────────────────────
// Every coach page sits inside a pane. A pane owns its route, navigation and
// leave guard; the pane element is the container-query frame that page CSS
// measures instead of the window. Today there is one full-width pane, so these
// values mirror the URL route exactly.

export type PaneContextValue = {
  paneId: string;
  rootRef: RefObject<HTMLDivElement | null>;
  focused: boolean;
};
export const PaneContext = createContext<PaneContextValue | null>(null);
export function usePane() {
  return useContext(PaneContext);
}

/** Stable DOM id scoped to the current pane (or unchanged outside a pane). */
export function usePaneDomId(id: string) {
  const pane = useContext(PaneContext);
  return pane ? `${pane.paneId}-${id}` : id;
}

/**
 * Width of the pane content box. Components without a pane (the standalone
 * client app) fall back to the window width.
 */
export function usePaneWidth() {
  const pane = useContext(PaneContext);
  const [width, setWidth] = useState(() =>
    typeof window === "undefined" ? 0 : window.innerWidth,
  );
  useLayoutEffect(() => {
    if (!pane) {
      const updateWindow = () => setWidth(window.innerWidth);
      updateWindow();
      window.addEventListener("resize", updateWindow);
      return () => window.removeEventListener("resize", updateWindow);
    }
    // A pane frame attaches its ref after its descendants' layout effects, so
    // the first read can be null. Retry on the next frame instead of falling
    // back to the window width for the life of the page.
    let frame = 0;
    let cleanup: (() => void) | null = null;
    const attach = () => {
      const element = pane.rootRef.current;
      if (!element) {
        frame = requestAnimationFrame(attach);
        return;
      }
      const update = () => setWidth(element.clientWidth);
      update();
      const observer = new ResizeObserver(update);
      observer.observe(element);
      window.addEventListener("resize", update);
      cleanup = () => {
        observer.disconnect();
        window.removeEventListener("resize", update);
      };
    };
    attach();
    return () => {
      cancelAnimationFrame(frame);
      cleanup?.();
    };
  }, [pane]);
  return width;
}

/** Convert a viewport point into the pane's fixed-position coordinate space. */
export function viewportPointInPane(
  node: Element | null,
  x: number,
  y: number,
) {
  const pane = node?.closest<HTMLElement>(".cd-pane");
  const bounds = pane?.getBoundingClientRect();
  return { x: x - (bounds?.left ?? 0), y: y - (bounds?.top ?? 0) };
}

const LAYOUT_KEY = "coach-workspace-layout";
const LAYOUT_SAVE_DELAY = 250;
const PENDING_CLOSE_TTL = 120_000;

export type OpenMode = "in-place" | "new-tab" | "beside";

type PendingClose = {
  paneId: string;
  tabId: string;
  route: Route;
  expiresAt: number;
};

type PaneRegistration = {
  navigate: (route: Route) => void;
  guard: React.MutableRefObject<((route: Route) => boolean) | null>;
};

export type WorkspaceActions = {
  open: (route: Route, mode?: OpenMode) => void;
  navigatePane: (paneId: string, route: Route) => void;
  activate: (paneId: string, tabId: string) => void;
  focus: (paneId: string) => void;
  requestClose: (paneId: string, tabId: string) => void;
  move: (tabId: string, toPaneId: string | "new-right", index: number) => void;
  setSplit: (fraction: number) => void;
  splitTab: (tabId: string) => void;
  splitTwoTabs: () => void;
  mergePanes: () => void;
};

type WorkspaceView = {
  layout: WorkspaceLayout | null;
  hydrated: boolean;
  actions: WorkspaceActions;
};

type PaneRegistryValue = {
  register: (
    paneId: string,
    navigate: (route: Route) => void,
    guard: React.MutableRefObject<((route: Route) => boolean) | null>,
  ) => () => void;
  navigateFocused: (route: Route) => void;
  workspace: WorkspaceView;
};
const PaneRegistryContext = createContext<PaneRegistryValue | null>(null);

/** Write a URL route into the focused pane, activating a matching tab first. */
function placeRoute(layout: WorkspaceLayout, route: Route) {
  const pane = layout.panes.find(
    (candidate) => candidate.id === layout.focusedPaneId,
  );
  if (!pane) return layout;
  const existing = pane.tabs.find((tab) => sameRoute(tab.route, route));
  return existing
    ? activateLayoutTab(layout, pane.id, existing.id)
    : openLayoutInPlace(layout, pane.id, route);
}

function currentHref() {
  if (typeof window === "undefined") return "";
  return `${window.location.pathname}${window.location.search}`;
}

/**
 * Owns the workspace layout: tabs per pane, the split, focus and the URL that
 * mirrors the focused pane. Chrome outside the panes reads this registry;
 * pages keep using the pane-scoped `useCoach()` contract.
 */
export function PaneRegistryProvider({ children }: { children: ReactNode }) {
  const { route, navigate } = useCoach();
  const router = useRouter();
  const params = useSearchParams();
  const [layout, setLayout] = useState<WorkspaceLayout | null>(null);
  const layoutRef = useRef<WorkspaceLayout | null>(null);
  const appliedUrl = useRef<string | null>(null);
  const pendingClose = useRef<PendingClose | null>(null);
  const panes = useRef(new Map<string, PaneRegistration>());
  const routeRef = useRef(route);
  routeRef.current = route;
  const urlKey = routeUrl(route);
  const hasSectionRef = useRef(params.get("section") !== null);
  hasSectionRef.current = params.get("section") !== null;

  const commit = useCallback(
    (next: WorkspaceLayout, mode: "push" | "replace" | "none") => {
      layoutRef.current = next;
      setLayout(next);
      if (mode === "none") return;
      const active = paneActiveRoute(next, next.focusedPaneId);
      if (!active) return;
      const target = routeUrl(active);
      if (target === appliedUrl.current) return;
      appliedUrl.current = target;
      if (target === currentHref()) return;
      if (mode === "push") router.push(target, { scroll: false });
      else router.replace(target, { scroll: false });
    },
    [router],
  );

  // Restore the saved workspace once, then align a deep link with it.
  useEffect(() => {
    let next: WorkspaceLayout | null = null;
    try {
      const raw = localStorage.getItem(LAYOUT_KEY);
      if (raw) next = sanitizeLayout(JSON.parse(raw), routeRef.current);
    } catch {
      next = null;
    }
    if (!next) next = sanitizeLayout(null, routeRef.current);
    if (hasSectionRef.current) next = placeRoute(next, routeRef.current);
    layoutRef.current = next;
    const active = paneActiveRoute(next, next.focusedPaneId);
    const target = active ? routeUrl(active) : null;
    appliedUrl.current = target;
    setLayout(next);
    if (target && target !== currentHref())
      router.replace(target, { scroll: false });
  }, [router]);

  // Browser back/forward and hand-typed URLs land in the focused pane.
  useEffect(() => {
    if (!layoutRef.current) return;
    if (urlKey === appliedUrl.current) return;
    const current = layoutRef.current;
    const pane = current.panes.find(
      (candidate) => candidate.id === current.focusedPaneId,
    );
    if (!pane) return;
    appliedUrl.current = urlKey;
    const existing = pane.tabs.find((tab) =>
      sameRoute(tab.route, routeRef.current),
    );
    const next = existing
      ? activateLayoutTab(current, pane.id, existing.id)
      : openLayoutInPlace(current, pane.id, routeRef.current);
    layoutRef.current = next;
    setLayout(next);
  }, [urlKey]);

  // Persist the workspace layout after the interaction settles.
  useEffect(() => {
    if (!layout) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
      } catch {
        // The workspace still works when storage is unavailable.
      }
    }, LAYOUT_SAVE_DELAY);
    return () => window.clearTimeout(timer);
  }, [layout]);

  const open = useCallback(
    (nextRoute: Route, mode: OpenMode = "in-place") => {
      const current = layoutRef.current;
      if (!current) return;
      const focused = current.focusedPaneId;
      const next =
        mode === "beside"
          ? openLayoutBeside(current, nextRoute)
          : mode === "new-tab"
            ? openLayoutNewTab(current, focused, nextRoute)
            : openLayoutInPlace(current, focused, nextRoute);
      if (next === current) return;
      pendingClose.current = null;
      commit(next, mode === "in-place" ? "push" : "replace");
    },
    [commit],
  );

  const navigatePane = useCallback(
    (paneId: string, nextRoute: Route) => {
      const current = layoutRef.current;
      if (!current) return;
      let pending = pendingClose.current;
      if (pending && pending.expiresAt < Date.now()) {
        pendingClose.current = null;
        pending = null;
      }
      if (pending && pending.paneId === paneId) {
        if (sameRoute(pending.route, nextRoute)) {
          pendingClose.current = null;
          commit(closeLayoutTab(current, paneId, pending.tabId), "replace");
          return;
        }
        pendingClose.current = null;
      }
      if (!current.panes.some((pane) => pane.id === paneId)) return;
      const next = openLayoutInPlace(current, paneId, nextRoute);
      commit(next, paneId === current.focusedPaneId ? "push" : "none");
    },
    [commit],
  );

  const activate = useCallback(
    (paneId: string, tabId: string) => {
      const current = layoutRef.current;
      if (!current) return;
      const next = activateLayoutTab(current, paneId, tabId);
      if (next === current) return;
      pendingClose.current = null;
      commit(next, "replace");
    },
    [commit],
  );

  const focus = useCallback(
    (paneId: string) => {
      const current = layoutRef.current;
      if (!current || current.focusedPaneId === paneId) return;
      const next = focusLayoutPane(current, paneId);
      if (next === current) return;
      pendingClose.current = null;
      commit(next, "replace");
    },
    [commit],
  );

  const requestClose = useCallback(
    (paneId: string, tabId: string) => {
      const current = layoutRef.current;
      if (!current) return;
      const pane = current.panes.find((candidate) => candidate.id === paneId);
      if (!pane) return;
      if (current.panes.length === 1 && pane.tabs.length === 1) return;
      const registration = panes.current.get(paneId);
      if (pane.activeTabId === tabId && registration?.guard.current) {
        const neighbour = closeNeighbourRoute(current, paneId, tabId);
        if (neighbour && !registration.guard.current(neighbour)) {
          pendingClose.current = {
            paneId,
            tabId,
            route: neighbour,
            expiresAt: Date.now() + PENDING_CLOSE_TTL,
          };
          return;
        }
      }
      pendingClose.current = null;
      commit(closeLayoutTab(current, paneId, tabId), "replace");
    },
    [commit],
  );

  const move = useCallback(
    (tabId: string, toPaneId: string | "new-right", index: number) => {
      const current = layoutRef.current;
      if (!current) return;
      const next = moveLayoutTab(current, tabId, toPaneId, index);
      if (next === current) return;
      pendingClose.current = null;
      commit(next, "replace");
    },
    [commit],
  );

  const setSplit = useCallback(
    (fraction: number) => {
      const current = layoutRef.current;
      if (!current) return;
      commit(setLayoutSplit(current, fraction), "none");
    },
    [commit],
  );

  const splitTab = useCallback(
    (tabId: string) => {
      const current = layoutRef.current;
      if (!current) return;
      const next = splitLayoutWithTab(current, tabId);
      if (next === current) return;
      pendingClose.current = null;
      commit(next, "replace");
    },
    [commit],
  );

  const splitTwoTabs = useCallback(() => {
    const current = layoutRef.current;
    if (!current) return;
    const next = splitLayoutTwoTabs(current);
    if (next === current) return;
    pendingClose.current = null;
    commit(next, "replace");
  }, [commit]);

  const mergePanes = useCallback(() => {
    const current = layoutRef.current;
    if (!current) return;
    const next = mergeLayoutPanes(current);
    if (next === current) return;
    pendingClose.current = null;
    commit(next, "replace");
  }, [commit]);

  const register = useCallback(
    (
      paneId: string,
      paneNavigate: (route: Route) => void,
      guard: React.MutableRefObject<((route: Route) => boolean) | null>,
    ) => {
      panes.current.set(paneId, { navigate: paneNavigate, guard });
      return () => {
        const registered = panes.current.get(paneId);
        if (registered?.navigate === paneNavigate) panes.current.delete(paneId);
      };
    },
    [],
  );

  const navigateFocused = useCallback(
    (next: Route) => {
      const current = layoutRef.current;
      const paneNavigate = current
        ? panes.current.get(current.focusedPaneId)?.navigate
        : undefined;
      if (paneNavigate) paneNavigate(next);
      else navigate(next);
    },
    [navigate],
  );

  const actions = useMemo(
    () => ({
      open,
      navigatePane,
      activate,
      focus,
      requestClose,
      move,
      setSplit,
      splitTab,
      splitTwoTabs,
      mergePanes,
    }),
    [
      open,
      navigatePane,
      activate,
      focus,
      requestClose,
      move,
      setSplit,
      splitTab,
      splitTwoTabs,
      mergePanes,
    ],
  );
  const workspace = useMemo(
    () => ({ layout, hydrated: layout !== null, actions }),
    [layout, actions],
  );
  const value = useMemo(
    () => ({ register, navigateFocused, workspace }),
    [register, navigateFocused, workspace],
  );
  return (
    <PaneRegistryContext.Provider value={value}>
      {children}
    </PaneRegistryContext.Provider>
  );
}

export function useFocusedPaneNavigate() {
  const registry = useContext(PaneRegistryContext);
  const { navigate, preview } = useCoach();
  if (preview) return navigate;
  return registry?.navigateFocused ?? navigate;
}

/** The layout + workspace actions, for chrome that lives outside the panes. */
export function useWorkspaceView() {
  return useContext(PaneRegistryContext)?.workspace ?? null;
}

/** Open a route in the focused pane, a new tab, or beside it. */
export function useWorkspaceOpen() {
  const registry = useContext(PaneRegistryContext);
  const { navigate, preview } = useCoach();
  if (preview) return navigate;
  return registry?.workspace.actions.open ?? navigate;
}

/**
 * A pane frame without a store re-provider. Used where coach pages are
 * embedded: the client app desktop area and the setup preview dialog.
 */
export function PaneScope({
  paneId,
  focused = true,
  className = "cd-pane",
  panelId,
  panelLabelledBy,
  children,
}: {
  paneId: string;
  focused?: boolean;
  className?: string;
  panelId?: string;
  panelLabelledBy?: string;
  children: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const value = useMemo(
    () => ({ paneId, rootRef, focused }),
    [paneId, focused],
  );
  return (
    <PaneContext.Provider value={value}>
      {panelId ? (
        <div
          className={className}
          ref={rootRef}
          id={panelId}
          role="tabpanel"
          aria-labelledby={panelLabelledBy}
        >
          {children}
        </div>
      ) : (
        <div className={className} ref={rootRef}>
          {children}
        </div>
      )}
    </PaneContext.Provider>
  );
}

/**
 * Pane host for the coach workspace: re-provides the store with the pane's own
 * route, navigation and guard so existing `useCoach()` callers are pane-scoped.
 */
export function PaneProvider({
  paneId,
  route,
  navigate,
  focused = true,
  panelId,
  panelLabelledBy,
  children,
}: {
  paneId: string;
  route: Route;
  navigate: (route: Route) => void;
  focused?: boolean;
  panelId?: string;
  panelLabelledBy?: string;
  children: ReactNode;
}) {
  const host = useCoach();
  const registry = useContext(PaneRegistryContext);
  const guard = useRef<((route: Route) => boolean) | null>(null);
  const paneNavigate = useCallback(
    (next: Route) => {
      if (guard.current && !guard.current(next)) return;
      navigate(next);
    },
    [navigate],
  );
  useLayoutEffect(() => {
    if (!registry) return;
    return registry.register(paneId, paneNavigate, guard);
  }, [registry, paneId, paneNavigate]);
  const value: CoachStore = {
    ...host,
    route,
    navigate: paneNavigate,
    guard,
  };
  return (
    <PaneScope
      paneId={paneId}
      focused={focused}
      panelId={panelId}
      panelLabelledBy={panelLabelledBy}
    >
      <CoachContext.Provider value={value}>{children}</CoachContext.Provider>
    </PaneScope>
  );
}
export function CoachProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<CoachState>(() =>
    normalizeTemplateSetups(migrateCoachState(seedState()) as CoachState),
  );
  const [hydrated, setHydrated] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [notice, setNotice] = useState<CoachStore["notice"]>(null);
  const [media, setMedia] = useState<Record<string, string>>({});
  const preserveRaw = useRef(false);
  const urls = useRef(new Set<string>());
  const guard = useRef<((route: Route) => boolean) | null>(null);
  const section = params.get("section");
  const routeSection: Section =
    section === "clients" ||
    section === "check-ins" ||
    section === "competitions" ||
    section === "messages" ||
    section === "notes"
      ? section
      : "templates";
  const tab = params.get("tab") ?? undefined;
  const route: Route = {
    section: routeSection,
    client: params.get("client") ?? undefined,
    editor: params.get("editor") ?? undefined,
    review: params.get("review") ?? undefined,
    plan: params.get("plan") ?? undefined,
    module: params.get("module") ?? undefined,
    // The Competitions page has two views plus the show-day editor; season is
    // the default.
    tab:
      routeSection === "competitions"
        ? tab === "list" || tab === "show-day"
          ? tab
          : "season"
        : tab,
    competition: params.get("competition") ?? undefined,
    week: params.get("week") ?? undefined,
    peak: params.get("peak") ?? undefined,
    entry: params.get("entry") ?? undefined,
  };
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = migrateCoachState(JSON.parse(raw));
        if (isCoachState(parsed))
          setState(
            migrateContestDates(
              adoptPeakDemo(
                adoptCompetitionDemo(
                  adoptLibraryDemo(
                    normalizeTemplateSetups(
                      adoptTrainingLogDemo(
                        adoptAthleteDataDemo(
                          adoptAthleteProfileDemo(
                            adoptClientAppDemo(
                              adoptAmaraTrainingExample(parsed),
                              localToday(),
                            ),
                            localToday(),
                          ),
                          localToday(),
                        ),
                        localToday(),
                      ),
                    ),
                  ),
                  localToday(),
                ),
                localToday(),
              ),
            ),
          );
        else {
          preserveRaw.current = true;
          setStorageOk(false);
          setNotice({
            text: "Saved workspace could not be read. Its original data is preserved. You can continue in this session.",
          });
        }
      }
    } catch {
      preserveRaw.current = true;
      setStorageOk(false);
      setNotice({
        text: "Saved workspace is unavailable. Original data is preserved; edits are session-only.",
      });
    }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated || preserveRaw.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageOk(true);
    } catch {
      setStorageOk(false);
    }
  }, [state, hydrated]);
  useEffect(() => {
    const all = urls.current;
    return () => {
      for (const url of all) URL.revokeObjectURL(url);
    };
  }, []);
  const navigate = useCallback(
    (next: Route) => {
      if (guard.current && !guard.current(next)) return;
      router.push(routeUrl(next), { scroll: false });
    },
    [router],
  );
  const toast = useCallback(
    (text: string, undo?: () => void) => setNotice({ text, undo }),
    [],
  );
  const attach = useCallback((item: Media, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    setMedia((old) => {
      if (old[item.id]) {
        URL.revokeObjectURL(old[item.id]);
        urls.current.delete(old[item.id]);
      }
      return { ...old, [item.id]: url };
    });
  }, []);
  // Keep the workspace-scoped parameter registry aligned with saved state
  // before children render, so newly created fields resolve in the same pass.
  registerCustomParameters(state.customParameters);
  return (
    <CoachContext.Provider
      value={{
        state,
        setState,
        hydrated,
        storageOk,
        route,
        navigate,
        guard,
        toast,
        notice,
        dismiss: () => setNotice(null),
        media,
        attach,
      }}
    >
      {children}
    </CoachContext.Provider>
  );
}
