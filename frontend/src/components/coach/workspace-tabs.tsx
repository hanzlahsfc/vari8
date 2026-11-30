"use client";

import {
  CalendarDays,
  Columns2,
  Layers3,
  MessageCircle,
  NotebookPen,
  Plus,
  Trophy,
  Users,
  X,
} from "lucide-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import type { CoachState } from "./model";
import { IconButton } from "./ui";
import {
  type PaneState,
  type PaneTab,
  tabIcon,
  tabTitle,
  type WorkspaceIconName,
} from "./workspace-layout";

const TAB_ICONS: Record<WorkspaceIconName, typeof Users> = {
  Users,
  Layers3,
  CalendarDays,
  Trophy,
  MessageCircle,
  NotebookPen,
};

export function WorkspaceTabIcon({
  name,
  size = 14,
}: {
  name: WorkspaceIconName;
  size?: number;
}) {
  const Icon = TAB_ICONS[name];
  return <Icon size={size} aria-hidden="true" className="cd-tab-icon" />;
}

function tabPanelId(paneId: string) {
  return `${paneId}-panel`;
}

function tabButtonId(paneId: string, tabId: string) {
  return `${paneId}-tab-${tabId}`;
}

export type TabDropTarget =
  | { kind: "strip"; paneId: string; index: number }
  | { kind: "new-right" }
  | null;

export function PaneTabStrip({
  pane,
  paneIndex,
  focused,
  state,
  closable,
  draggedTabId,
  dropIndex,
  otherPane,
  onActivate,
  onClose,
  onTabPointerDown,
  onNewTab,
  onSplit,
  splitOpen,
  onFocusOther,
}: {
  pane: PaneState;
  paneIndex: number;
  focused: boolean;
  state: CoachState;
  closable: boolean;
  draggedTabId: string | null;
  dropIndex: number | null;
  otherPane: { title: string } | null;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onTabPointerDown: (
    event: PointerEvent<HTMLButtonElement>,
    tabId: string,
  ) => void;
  onNewTab: () => void;
  onSplit: () => void;
  splitOpen: boolean;
  onFocusOther: () => void;
}) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const listRef = useRef<HTMLDivElement>(null);
  const visible = draggedTabId
    ? pane.tabs.filter((tab) => tab.id !== draggedTabId)
    : pane.tabs;
  const markerIndex =
    dropIndex === null ? -1 : Math.min(dropIndex, visible.length);
  const label = paneIndex === 1 ? "Right pane tabs" : "Left pane tabs";

  // Keep the active tab visible when a new tab opens beyond the strip edge.
  useEffect(() => {
    const scrollActive = () => {
      const list = listRef.current;
      const active = refs.current.get(pane.activeTabId);
      if (!list || !active) return;
      const listRect = list.getBoundingClientRect();
      const tabRect = active.getBoundingClientRect();
      if (tabRect.left < listRect.left)
        list.scrollLeft -= listRect.left - tabRect.left + 8;
      else if (tabRect.right > listRect.right)
        list.scrollLeft += tabRect.right - listRect.right + 8;
    };
    scrollActive();
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(scrollActive);
    observer.observe(list);
    return () => observer.disconnect();
  }, [pane.activeTabId]);

  const focusTab = (index: number) => {
    const list = visible;
    if (!list.length) return;
    const target = list[(index + list.length) % list.length];
    refs.current.get(target.id)?.focus();
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    tab: PaneTab,
    index: number,
  ) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusTab(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusTab(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusTab(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusTab(visible.length - 1);
    } else if (event.key === "Delete") {
      event.preventDefault();
      if (closable) onClose(tab.id);
    } else if (
      event.key === "Enter" ||
      event.key === " " ||
      event.key === "Spacebar"
    ) {
      event.preventDefault();
      onActivate(tab.id);
    }
  };

  return (
    <div className="cd-pane-tabs" data-focused={focused || undefined}>
      <div
        className="cd-tab-list"
        ref={listRef}
        role="tablist"
        aria-label={label}
        data-tab-strip={pane.id}
        data-pane-id={pane.id}
      >
        {visible.map((tab, index) => {
          const title = tabTitle(tab.route, state);
          const active = tab.id === pane.activeTabId;
          return (
            <span className="cd-tab-slot" role="presentation" key={tab.id}>
              {index === markerIndex && (
                <span className="cd-tab-drop" aria-hidden="true" />
              )}
              <button
                ref={(node) => {
                  if (node) refs.current.set(tab.id, node);
                  else refs.current.delete(tab.id);
                }}
                type="button"
                role="tab"
                className="cd-tab"
                data-tab-id={tab.id}
                data-active={active || undefined}
                id={tabButtonId(pane.id, tab.id)}
                aria-selected={active}
                aria-controls={tabPanelId(pane.id)}
                tabIndex={active ? 0 : -1}
                title={title}
                onClick={() => onActivate(tab.id)}
                onPointerDown={(event) => onTabPointerDown(event, tab.id)}
                onAuxClick={(event) => {
                  if (event.button !== 1) return;
                  event.preventDefault();
                  if (closable) onClose(tab.id);
                }}
                onMouseDown={(event) => {
                  if (event.button === 1) event.preventDefault();
                }}
                onKeyDown={(event) => handleKeyDown(event, tab, index)}
              >
                <WorkspaceTabIcon name={tabIcon(tab.route)} />
                <span className="cd-tab-label">{title}</span>
              </button>
              {closable && (
                <button
                  type="button"
                  className="cd-tab-close"
                  aria-label={`Close ${title}`}
                  title={`Close ${title}`}
                  tabIndex={active ? 0 : -1}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose(tab.id);
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </span>
          );
        })}
        {markerIndex === visible.length && (
          <span className="cd-tab-drop" aria-hidden="true" />
        )}
      </div>
      <div className="cd-tab-actions">
        <IconButton
          label="New tab"
          size="sm"
          className="cd-tab-action"
          onClick={onNewTab}
        >
          <Plus size={16} aria-hidden="true" />
        </IconButton>
        <IconButton
          label={splitOpen ? "Close split" : "Split view"}
          size="sm"
          className="cd-tab-action"
          aria-pressed={splitOpen}
          onClick={onSplit}
        >
          <Columns2 size={16} aria-hidden="true" />
        </IconButton>
        {otherPane && (
          <button
            type="button"
            className="cd-tab-other"
            aria-label={`Show other pane: ${otherPane.title}`}
            title={`Show other pane: ${otherPane.title}`}
            onClick={onFocusOther}
          >
            <Columns2 size={14} aria-hidden="true" />
            <span>Other pane</span>
          </button>
        )}
      </div>
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function PaneDivider({
  split,
  min,
  max,
  onChange,
}: {
  split: number;
  min: number;
  max: number;
  onChange: (fraction: number) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const value = clamp(split, min, max);

  useEffect(() => {
    if (!dragging) return;
    document.documentElement.classList.add("cd-resizing");
    return () => document.documentElement.classList.remove("cd-resizing");
  }, [dragging]);

  const fractionAt = (clientX: number, element: HTMLElement) => {
    const bounds = element.parentElement?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return value;
    return clamp((clientX - bounds.left) / bounds.width, min, max);
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: The divider is an interactive splitter; a plain <hr> cannot host the drag handle semantics and pointer capture contract used here.
    <div
      className="cd-split-divider"
      data-dragging={dragging || undefined}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panes"
      aria-valuenow={Math.round(value * 100)}
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round(max * 100)}
      aria-valuetext={`${String(Math.round(value * 100))}% left pane`}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (!dragging) return;
        onChange(fractionAt(event.clientX, event.currentTarget));
      }}
      onPointerUp={(event) => {
        if (!dragging) return;
        event.currentTarget.releasePointerCapture(event.pointerId);
        setDragging(false);
      }}
      onPointerCancel={() => setDragging(false)}
      onDoubleClick={() => onChange(clamp(0.5, min, max))}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const step = event.shiftKey ? 0.1 : 0.02;
          onChange(
            clamp(
              value + (event.key === "ArrowRight" ? step : -step),
              min,
              max,
            ),
          );
        } else if (event.key === "Home") {
          event.preventDefault();
          onChange(min);
        } else if (event.key === "End") {
          event.preventDefault();
          onChange(max);
        }
      }}
    />
  );
}
