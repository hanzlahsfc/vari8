"use client";

import { Search } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  buildSearchItems,
  QUICK_SEARCH_RECENT_KEY,
  type QuickSearchRange,
  type QuickSearchResult,
  searchItems,
} from "./quick-search-model";
import "./quick-search.css";
import { useCoach, useFocusedPaneNavigate, useWorkspaceOpen } from "./store";
import type { WorkspaceIconName } from "./workspace-layout";
import { WorkspaceTabIcon } from "./workspace-tabs";

export type QuickSearchMode = "replace" | "new-tab" | "beside";

export type QuickSearchOpenTab = {
  id: string;
  title: string;
  icon: WorkspaceIconName;
};

type PaletteItem = {
  id: string;
  label: string;
  meta?: string;
  kind?: string;
  ranges: QuickSearchRange[];
  tabId?: string;
  icon?: WorkspaceIconName;
  route?: QuickSearchResult["route"];
};

type PaletteGroup = { id: string; title: string; items: PaletteItem[] };

function Highlighted({
  text,
  ranges,
}: {
  text: string;
  ranges: QuickSearchRange[];
}) {
  if (!ranges.length) return <>{text}</>;
  const nodes = [];
  let cursor = 0;
  ranges.forEach((item) => {
    if (item.start > cursor) nodes.push(text.slice(cursor, item.start));
    nodes.push(
      <mark className="qs-mark" key={`${item.start}-${item.end}`}>
        {text.slice(item.start, item.end)}
      </mark>,
    );
    cursor = item.end;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}

function storedRecentIds() {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(QUICK_SEARCH_RECENT_KEY) ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

export function QuickSearch({
  open,
  mode,
  openTabs = [],
  onPickOpenTab,
  onOpen,
  onClose,
  triggerRef,
}: {
  open: boolean;
  mode: QuickSearchMode;
  openTabs?: QuickSearchOpenTab[];
  onPickOpenTab?: (tabId: string) => void;
  onOpen: () => void;
  onClose: () => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const { state } = useCoach();
  const navigate = useFocusedPaneNavigate();
  const openInWorkspace = useWorkspaceOpen();
  const resultsId = useId();
  const optionId = (index: number) => `${resultsId}-option-${index}`;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const items = useMemo(() => buildSearchItems(state), [state]);
  const results = useMemo(
    () => searchItems(items, query, recentIds),
    [items, query, recentIds],
  );
  // The split control's "Open tabs" group lists this pane's other tabs first,
  // so picking one can move it into the new right pane.
  const openTabResults = useMemo(() => {
    if (mode !== "beside" || !openTabs.length) return [];
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return openTabs
      .filter((tab) =>
        tokens.every((token) => tab.title.toLowerCase().includes(token)),
      )
      .map(
        (tab): PaletteItem => ({
          id: `open-tab:${tab.id}`,
          label: tab.title,
          ranges: [],
          tabId: tab.id,
          icon: tab.icon,
        }),
      );
  }, [mode, openTabs, query]);
  const groups = useMemo<PaletteGroup[]>(
    () =>
      openTabResults.length
        ? [
            { id: "open-tabs", title: "Open tabs", items: openTabResults },
            ...results,
          ]
        : results,
    [openTabResults, results],
  );
  const flat = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const active = activeIndex >= 0 ? flat[activeIndex] : undefined;

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k")
        return;
      event.preventDefault();
      if (open) onClose();
      else onOpen();
    };
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, [open, onClose, onOpen]);

  // Native dialog focus trapping; focus returns to the sidebar trigger on close.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      previousFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      dialog.showModal();
      inputRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      (triggerRef.current ?? previousFocus.current)?.focus({
        preventScroll: true,
      });
    }
  }, [open, triggerRef]);

  useEffect(
    () => () => {
      const dialog = dialogRef.current;
      if (dialog?.open) dialog.close();
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setRecentIds(storedRecentIds());
    setActiveIndex(-1);
  }, [open]);

  useEffect(() => {
    if (!open || !active) return;
    dialogRef.current
      ?.querySelector<HTMLElement>(
        `#${CSS.escape(`${resultsId}-option-${activeIndex}`)}`,
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [active, activeIndex, open, resultsId]);

  const activate = (
    item: PaletteItem,
    target: "replace" | "new-tab" | "beside",
  ) => {
    if (item.tabId) {
      onClose();
      onPickOpenTab?.(item.tabId);
      return;
    }
    if (!item.route) return;
    const next = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(
      0,
      5,
    );
    setRecentIds(next);
    try {
      localStorage.setItem(QUICK_SEARCH_RECENT_KEY, JSON.stringify(next));
    } catch {
      // The palette still works when storage is unavailable.
    }
    onClose();
    if (target === "replace") navigate(item.route);
    else openInWorkspace(item.route, target);
  };

  const targetFor = (event: {
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
  }): "replace" | "new-tab" | "beside" => {
    if (event.metaKey || event.ctrlKey) return "new-tab";
    if (event.shiftKey) return "beside";
    if (mode === "beside") return "beside";
    if (mode === "new-tab") return "new-tab";
    return "replace";
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!flat.length) return;
      setActiveIndex((current) => (current + 1) % flat.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!flat.length) return;
      setActiveIndex((current) =>
        current <= 0 ? flat.length - 1 : current - 1,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = active ?? flat[0];
      if (!item) return;
      activate(item, targetFor(event));
    }
    // Home and End keep their native input behaviour.
  };

  let optionIndex = 0;
  return (
    <dialog
      ref={dialogRef}
      className="qs-dialog"
      aria-label="Search workspace"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const outside =
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom;
        if (outside) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="qs-top">
        <div className="qs-field">
          <Search size={18} aria-hidden="true" className="qs-field-icon" />
          <input
            ref={inputRef}
            className="qs-input"
            type="text"
            role="combobox"
            aria-label="Search workspace"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={resultsId}
            aria-activedescendant={active ? optionId(activeIndex) : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder="Search clients, templates and pages"
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setActiveIndex(-1);
            }}
            onKeyDown={handleKeyDown}
          />
          <kbd className="qs-kbd">Esc</kbd>
        </div>
      </div>
      <div
        className="qs-results"
        id={resultsId}
        role="listbox"
        aria-label="Search results"
      >
        {flat.length === 0 ? (
          <p className="qs-empty" role="status">
            No matches for “{query.trim()}”
          </p>
        ) : (
          groups.map((group) => {
            const headingId = `${resultsId}-group-${group.id}`;
            return (
              // biome-ignore lint/a11y/useSemanticElements: ARIA listbox groups are not form fieldsets.
              <div
                className="qs-group"
                role="group"
                aria-labelledby={headingId}
                key={group.id}
              >
                <div id={headingId} className="qs-group-title v8-overline">
                  {group.title}
                </div>
                {group.items.map((item) => {
                  const index = optionIndex;
                  optionIndex += 1;
                  return (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: Keyboard activation is owned by the combobox input.
                    // biome-ignore lint/a11y/useFocusableInteractive: Options are reached with aria-activedescendant, not focus.
                    <div
                      id={optionId(index)}
                      className="qs-option"
                      role="option"
                      aria-selected={index === activeIndex}
                      key={item.id}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={(event) => activate(item, targetFor(event))}
                    >
                      <span className="qs-option-main">
                        {item.icon && (
                          <span className="qs-option-icon">
                            <WorkspaceTabIcon name={item.icon} size={15} />
                          </span>
                        )}
                        <span className="qs-option-label">
                          <Highlighted text={item.label} ranges={item.ranges} />
                        </span>
                        {item.meta && (
                          <span className="qs-option-meta">· {item.meta}</span>
                        )}
                      </span>
                      {item.kind && (
                        <span className="qs-pill v8-status">{item.kind}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })
        )}
      </div>
      <footer className="qs-footer">
        <span>
          <kbd className="qs-kbd">↑↓</kbd> move
        </span>
        {mode === "beside" ? (
          <>
            <span>
              <kbd className="qs-kbd">↵</kbd> open beside
            </span>
            <span>
              <kbd className="qs-kbd">⌘↵</kbd> new tab
            </span>
            <span>
              <kbd className="qs-kbd">Esc</kbd> cancel
            </span>
          </>
        ) : mode === "new-tab" ? (
          <>
            <span>
              <kbd className="qs-kbd">↵</kbd> new tab
            </span>
            <span>
              <kbd className="qs-kbd">⇧↵</kbd> open beside
            </span>
            <span>
              <kbd className="qs-kbd">Esc</kbd> close
            </span>
          </>
        ) : (
          <>
            <span>
              <kbd className="qs-kbd">↵</kbd> open here
            </span>
            <span>
              <kbd className="qs-kbd">⌘↵</kbd> new tab
            </span>
            <span>
              <kbd className="qs-kbd">⇧↵</kbd> open beside
            </span>
            <span>
              <kbd className="qs-kbd">Esc</kbd> close
            </span>
          </>
        )}
      </footer>
    </dialog>
  );
}
