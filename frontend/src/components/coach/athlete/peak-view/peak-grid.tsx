"use client";

/**
 * Peak grid (slice 2a). Rows are days grouped by week; the left column is
 * sticky and holds the day-type chip, day + date, check-in and note. Column
 * groups mirror the tracker's tiles and weekly summary bands. Prescribed
 * cells edit in place with Enter / Tab / Shift+Tab / Escape, fill down and
 * copy day/week. Show days use the accent chip; no cell is coloured by day
 * type.
 */

import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  StickyNote,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { displayWeek } from "../../../client-app/training-log/model";
import {
  Input as Vari8Input,
  Select as Vari8Select,
} from "../../../vari8/components";
import {
  allParameters,
  type CoachClient,
  type CoachState,
  type DayType,
  formatDate,
  type PeakBlock,
  type PeakColumn,
  type PeakDay,
} from "../../model";
import { trainingPlanAt } from "../../plans/domain";
import { effectiveSessions } from "../../plans/training/training-model";
import { useCoach } from "../../store";
import { addLocalDays, mondayOf } from "../../targets/model";
import { Button, Dialog, IconButton } from "../../ui";
import { nutritionForDate } from "../timeline";
import {
  type CopiedDay,
  checkInEvent,
  copyDay,
  copyWeek,
  dayTypesFor,
  deviation,
  fillDown,
  type Prescription,
  pasteDay,
  prescriptionFor,
  resetDay,
  setCheckIn,
  setDayNutrition,
  setPeakDay,
  shiftBlock,
  showDatesFor,
  trackedValueFor,
  weekSummaries,
} from "./peak-model";

export type ShowMode = "both" | "plan" | "tracked";

const WEEKDAYS = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  timeZone: "UTC",
});
const weekday = (date: string) =>
  WEEKDAYS.format(new Date(`${date}T12:00:00Z`));
const numberFormat = (decimals: number) =>
  new Intl.NumberFormat("en", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const PARAMETER_LABELS: Record<string, string> = {
  weight: "AM",
  "weight-pm": "PM",
  "salt-intake": "Salt",
  "sodium-intake": "Sodium",
  "cardio-duration": "Cardio",
  "posing-minutes": "Posing",
  "peak-symptoms": "Symptoms",
  look: "Look",
  "look-score": "Score",
};

const BUILT_IN_LABELS: Record<string, string> = {
  carbs: "C",
  protein: "P",
  fat: "F",
  calories: "kcal",
  salt: "Salt",
  water: "Water",
  session: "Session",
  intensity: "Intensity",
  cardio: "Cardio",
  steps: "Steps",
  posing: "Posing",
  peel: "Peel",
  shave: "Shave",
  travel: "Travel",
  photos: "Photos",
};

type PeakLayoutGroup = {
  id: string;
  label: string;
  columnIds: string[];
  collapsed?: boolean;
};

type GridColumn = { id: string; column: PeakColumn; label: string };
type GridGroup = {
  id: string;
  label: string;
  cols: GridColumn[];
};
type Week = { monday: string; days: string[] };

const LEFT_WIDTH = 306;
const stamp = () => new Date().toISOString();

function labelFor(id: string, column: PeakColumn, state: CoachState): string {
  if ("builtIn" in column.source)
    return BUILT_IN_LABELS[column.source.builtIn] ?? column.source.builtIn;
  const source = column.source;
  if ("parameterId" in source) {
    const parameter = [
      ...(state.customParameters ?? []),
      ...globalParameterCache,
    ].find((item) => item.id === source.parameterId);
    return (
      PARAMETER_LABELS[source.parameterId] ??
      parameter?.name ??
      source.parameterId
    );
  }
  const prescription = (state.prescriptionColumns ?? []).find(
    (item) => item.id === source.prescriptionColumnId,
  );
  return prescription?.label ?? id;
}

/** Filled from `allParameters()` on the first render; see PeakGrid. */
let globalParameterCache: { id: string; name: string; inputType?: string }[] =
  [];

function columnWidth(column: PeakColumn, state: CoachState): number {
  if ("builtIn" in column.source) {
    switch (column.source.builtIn) {
      case "session":
        return 190;
      case "travel":
        return 190;
      case "intensity":
        return 112;
      case "water":
        return 100;
      case "peel":
      case "shave":
        return 62;
      case "photos":
        return 68;
      default:
        return 84;
    }
  }
  const source = column.source;
  if ("parameterId" in source) {
    const parameter = globalParameterCache.find(
      (item) => item.id === source.parameterId,
    );
    if (
      parameter &&
      ["text", "choice", "multi-choice"].includes(parameter.inputType ?? "")
    )
      return 126;
    return 84;
  }
  const definition = (state.prescriptionColumns ?? []).find(
    (item) => item.id === source.prescriptionColumnId,
  );
  if (definition?.kind === "text") return 140;
  if (definition?.kind === "tick") return 64;
  return 84;
}

function formatNumber(value: number, decimals: number): string {
  return numberFormat(decimals).format(value);
}

function displayValue(column: PeakColumn, value: unknown): string {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value === "boolean") return value ? "✓" : "";
  if (typeof value === "number") {
    if ("builtIn" in column.source && column.source.builtIn === "steps")
      return `${Math.round(value / 100) / 10}k`;
    return formatNumber(value, column.decimals ?? 0);
  }
  if (typeof value === "object") {
    const water = value as { liters?: number; toThirst?: boolean };
    if (water.toThirst) return "To thirst";
    return water.liters === undefined
      ? ""
      : `${formatNumber(water.liters, column.decimals ?? 1)} ${
          column.unit ?? "L"
        }`;
  }
  return String(value);
}

/** The prescribed value for one column, in display terms. */
function prescribedValue(
  column: PeakColumn,
  prescription: Prescription,
): unknown {
  const source = column.source;
  if ("prescriptionColumnId" in source)
    return prescription.custom[source.prescriptionColumnId]?.value;
  if ("parameterId" in source) return undefined;
  switch (source.builtIn) {
    case "carbs":
      return prescription.nutrition.carbs.value;
    case "protein":
      return prescription.nutrition.protein.value;
    case "fat":
      return prescription.nutrition.fat.value;
    case "calories":
      return prescription.nutrition.calories.value;
    case "salt":
      return prescription.salt.value;
    case "water":
      return prescription.water.value;
    case "session":
      return prescription.session.value?.rest
        ? "Rest"
        : (prescription.session.value?.label ?? undefined);
    case "intensity":
      return prescription.intensity.value;
    case "cardio":
      return prescription.cardio.value;
    case "steps":
      return prescription.steps.value;
    case "posing":
      return prescription.posing.value;
    case "peel":
      return prescription.peel.value;
    case "shave":
      return prescription.shave.value;
    case "travel":
      return prescription.travel.value;
    default:
      return undefined;
  }
}

function trackedValue(
  client: CoachClient,
  viewBlock: PeakBlock,
  date: string,
  column: PeakColumn,
  columnId: string,
): unknown {
  if ("prescriptionColumnId" in column.source) return undefined;
  return trackedValueFor(client, viewBlock, date, columnId);
}

function columnDecimals(column: PeakColumn): number {
  return column.decimals ?? 0;
}

function numericOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function parseNumber(raw: string): number | undefined {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return undefined;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

function trainingPatch(
  day: PeakDay | undefined,
  patch: Partial<NonNullable<PeakDay["training"]>>,
): PeakDay["training"] | undefined {
  const current = { ...(day?.training ?? {}), ...patch };
  if (patch.sessionId !== undefined) {
    delete current.rest;
    delete current.label;
  }
  if (patch.rest) {
    delete current.sessionId;
    delete current.label;
  }
  if (patch.label !== undefined) {
    delete current.sessionId;
    delete current.rest;
  }
  const clean = Object.fromEntries(
    Object.entries(current).filter(
      ([, value]) => value !== undefined && value !== "",
    ),
  ) as NonNullable<PeakDay["training"]>;
  return Object.keys(clean).length ? clean : undefined;
}

function sessionOptions(
  client: CoachClient,
  date: string,
): { value: string; label: string }[] {
  const plan = client.plans
    ? trainingPlanAt(client.plans.training, date)
    : undefined;
  if (!plan) return [];
  const id = displayWeek(plan, date);
  const sessions = effectiveSessions(plan, Math.max(1, id));
  return sessions.map((session) => ({
    value: `session:${session.id}`,
    label: session.name,
  }));
}

function nutritionChoices(
  client: CoachClient,
  date: string,
  ownTemporaryId: string | undefined,
): { source: string; options: { value: string; label: string }[] } {
  const plans = client.plans;
  if (!plans) return { source: "mealPlan", options: [] };
  const temporary = (plans.nutrition.temporary ?? []).filter(
    (item) => item.id !== ownTemporaryId,
  );
  const resolved = nutritionForDate(
    {
      ...client,
      plans: { ...plans, nutrition: { ...plans.nutrition, temporary } },
    },
    date,
  );
  if (!resolved.plan) return { source: resolved.source, options: [] };
  if (resolved.source === "iifym") return { source: "iifym", options: [] };
  if (!("variants" in resolved.plan))
    return { source: "mealPlan", options: [] };
  return {
    source: "mealPlan",
    options: resolved.plan.variants.map((variant) => ({
      value: `variant:${variant.id}`,
      label: variant.label,
    })),
  };
}

// ─── Grid ───────────────────────────────────────────────────────────

export function PeakGrid({
  client,
  today,
  block,
  viewBlock,
  startDate,
  endDate,
  showMode,
  narrow,
}: {
  client: CoachClient;
  today: string;
  block?: PeakBlock;
  /** The block, or a synthetic layout-only block for the normal-plan view. */
  viewBlock: PeakBlock;
  startDate: string;
  endDate: string;
  showMode: ShowMode;
  narrow: boolean;
}) {
  const { state, setState, toast } = useCoach();
  const sectionRef = useRef<HTMLElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [scrollHeight, setScrollHeight] = useState<number>();
  const [frameWidth, setFrameWidth] = useState(0);
  const blurGuard = useRef(false);

  globalParameterCache = allParameters()
    .filter((parameter) => !parameter.archived)
    .map((parameter) => ({
      id: parameter.id,
      name: parameter.name,
      inputType: parameter.inputType,
    }));

  const dates = useMemo(() => {
    const list: string[] = [];
    if (startDate.length !== 10 || endDate.length !== 10 || endDate < startDate)
      return list;
    for (let date = startDate; date <= endDate; date = addLocalDays(date, 1))
      list.push(date);
    return list;
  }, [startDate, endDate]);

  const weeks = useMemo<Week[]>(() => {
    const map = new Map<string, string[]>();
    for (const date of dates) {
      const monday = mondayOf(date);
      map.set(monday, [...(map.get(monday) ?? []), date]);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monday, days]) => ({ monday, days }));
  }, [dates]);

  const groups = useMemo<GridGroup[]>(() => {
    return (viewBlock.layout.groups as PeakLayoutGroup[])
      .map((group) => {
        const cols = group.columnIds.flatMap((id) => {
          const column = viewBlock.columns[id];
          return column
            ? [{ id, column, label: labelFor(id, column, state) }]
            : [];
        });
        return { id: group.id, label: group.label, cols };
      })
      .filter((group) => group.cols.length > 0);
  }, [viewBlock, state]);

  const visibleColumns = useMemo(
    () => groups.flatMap((group) => group.cols),
    [groups],
  );

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () =>
      new Set(
        (viewBlock.layout.groups as PeakLayoutGroup[])
          .filter((group) => group.collapsed)
          .map((group) => group.id),
      ),
  );
  const [collapsedWeeks, setCollapsedWeeks] = useState<Set<string>>(
    () => new Set(),
  );
  useEffect(() => {
    setCollapsedGroups(
      new Set(
        (viewBlock.layout.groups as PeakLayoutGroup[])
          .filter((group) => group.collapsed)
          .map((group) => group.id),
      ),
    );
  }, [viewBlock.layout.groups]);
  useEffect(() => {
    if (!viewBlock.id) return;
    setCollapsedWeeks(new Set());
  }, [viewBlock.id]);

  useLayoutEffectHeight(scrollerRef, setScrollHeight, viewBlock.id);
  useEffect(() => {
    if (narrow) return;
    const el = scrollerRef.current;
    if (!el) return;
    const update = () => setFrameWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [narrow]);

  const showDates = useMemo(
    () => (block ? showDatesFor(state, block) : new Set<string>()),
    [state, block],
  );
  const types = useMemo(() => dayTypesFor(state), [state]);
  const [unlockedPast, setUnlockedPast] = useState<Set<string>>(new Set());

  const [editing, setEditing] = useState<{
    date: string;
    columnId: string;
    fill?: boolean;
    sessionLabel?: string;
    initial?: string;
  } | null>(null);
  const [selection, setSelection] = useState<{
    columnId: string;
    anchor: string;
    end: string;
  } | null>(null);
  const [rowSelection, setRowSelection] = useState<{
    anchor: string;
    end: string;
  } | null>(null);
  const [copied, setCopied] = useState<CopiedDay | undefined>();

  type Pop =
    | { kind: "row"; date: string; x: number; y: number }
    | {
        kind: "daytype";
        dates: string[];
        x: number;
        y: number;
      }
    | { kind: "week"; monday: string; x: number; y: number }
    | { kind: "note"; date: string; x: number; y: number; draft: string }
    | { kind: "show"; date: string; x: number; y: number };
  const [pop, setPop] = useState<Pop | null>(null);
  const [selectCell, setSelectCell] = useState<{
    date: string;
    columnId: string;
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    if (!selectCell) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectCell(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectCell]);
  const [dayTypesOpen, setDayTypesOpen] = useState(false);
  const [copyWeekFrom, setCopyWeekFrom] = useState<string | null>(null);
  const [copyWeekTo, setCopyWeekTo] = useState("");
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftDays, setShiftDays] = useState("7");
  const [cardDate, setCardDate] = useState(() =>
    dates.includes(today) ? today : (dates[0] ?? today),
  );
  useEffect(() => {
    if (!dates.includes(cardDate)) setCardDate(dates[0] ?? today);
  }, [dates, cardDate, today]);

  const setBlockDay = (
    base: CoachState,
    date: string,
    patch: Partial<PeakDay>,
  ) => setPeakDay(base, client.id, date, patch, stamp());

  const commit = (label: string, next: CoachState) => {
    if (next === state) return;
    const before = state;
    setState(next);
    toast(label, () => setState(before));
  };

  const rowRange = (selectionRange: { anchor: string; end: string }) =>
    [selectionRange.anchor, selectionRange.end].sort();
  const datesInRange = (selectionRange: { anchor: string; end: string }) => {
    const [start, end] = rowRange(selectionRange);
    return dates.filter((date) => date >= start && date <= end);
  };
  const selectedRows = new Set(rowSelection ? datesInRange(rowSelection) : []);
  const selectedCells = new Set(
    selection
      ? dates.filter(
          (date) =>
            date >= rowRange(selection)[0] && date <= rowRange(selection)[1],
        )
      : [],
  );

  const isEditable = (column: PeakColumn, date: string) => {
    if (!block) return false;
    if ("parameterId" in column.source) return false;
    if (column.side === "tracked") return false;
    // kcal is derived from the macros and is never typed directly.
    if ("builtIn" in column.source && column.source.builtIn === "calories")
      return false;
    if (date < today && !unlockedPast.has(date)) return false;
    return true;
  };

  /**
   * Variant and session columns open a picker instead of a keyboard input:
   * the value list is the shared Select, so the cell itself stays a value.
   */
  const needsSelect = (column: PeakColumn, date: string) => {
    if (!("builtIn" in column.source)) return false;
    if (column.source.builtIn === "session") return true;
    if (
      ["carbs", "protein", "fat", "calories", "nutrition"].includes(
        column.source.builtIn,
      )
    ) {
      const day = block?.days[date];
      return (
        nutritionChoices(client, date, day?.temporaryNutritionId).source ===
        "mealPlan"
      );
    }
    return false;
  };

  const openSelect = (
    event: React.MouseEvent<HTMLElement>,
    date: string,
    columnId: string,
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setSelectCell({
      date,
      columnId,
      x: Math.min(rect.left - 20, window.innerWidth - 300),
      y: Math.min(rect.bottom + 6, window.innerHeight - 260),
    });
  };

  const openEdit = (date: string, columnId: string, fill = false) => {
    blurGuard.current = false;
    setEditing({ date, columnId, fill });
  };

  const openPopover = (
    kind: "row" | "daytype" | "week" | "note" | "show",
    event: React.MouseEvent<HTMLElement>,
    payload: { date?: string; monday?: string; dates?: string[] },
  ) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.min(rect.left, window.innerWidth - 286);
    const y = Math.min(rect.bottom + 6, window.innerHeight - 300);
    if (kind === "row") setPop({ kind, date: payload.date ?? "", x, y });
    else if (kind === "week")
      setPop({ kind, monday: payload.monday ?? "", x, y });
    else if (kind === "show") setPop({ kind, date: payload.date ?? "", x, y });
    else if (kind === "note")
      setPop({
        kind,
        date: payload.date ?? "",
        x,
        y,
        draft: block?.days[payload.date ?? ""]?.coachNote ?? "",
      });
    else setPop({ kind, dates: payload.dates ?? [], x, y });
  };

  const commitColumn = (
    date: string,
    column: PeakColumn,
    raw: string,
    fill: boolean,
    variantValue?: string,
  ): boolean => {
    if (!block) return false;
    const source = column.source;
    const targetDates = fill && selection ? selectedCells : [date];
    const ordered = [...targetDates];
    const columnId = Object.entries(block.columns).find(
      ([, candidate]) => candidate === column,
    )?.[0];
    if (!columnId) return false;

    let next = state;
    const applyOne = (base: CoachState, target: string): CoachState => {
      if (!isEditable(column, target)) return base;
      if ("builtIn" in source) {
        switch (source.builtIn) {
          case "carbs":
          case "protein":
          case "fat":
          case "calories":
          case "nutrition": {
            const thisPrescription = prescriptionFor(base, client.id, target);
            const thisDay = block.days[target];
            const choices = nutritionChoices(
              client,
              target,
              thisDay?.temporaryNutritionId,
            );
            if (choices.source === "mealPlan") {
              if (variantValue === undefined) return base;
              const input =
                variantValue === "normal"
                  ? ({ kind: "normal" } as const)
                  : ({
                      kind: "variant",
                      optionId: variantValue.replace(/^variant:/, ""),
                    } as const);
              return setDayNutrition(base, client.id, target, input, stamp());
            }
            const amount = parseNumber(raw);
            if (amount === undefined) return base;
            const macros = {
              carbs: thisPrescription.nutrition.carbs.value ?? 0,
              protein: thisPrescription.nutrition.protein.value ?? 0,
              fat: thisPrescription.nutrition.fat.value ?? 0,
            };
            if (source.builtIn === "carbs") macros.carbs = amount;
            if (source.builtIn === "protein") macros.protein = amount;
            if (source.builtIn === "fat") macros.fat = amount;
            if (source.builtIn === "calories") return base;
            return setDayNutrition(
              base,
              client.id,
              target,
              { kind: "macros", ...macros },
              stamp(),
            );
          }
          case "salt": {
            const amount = parseNumber(raw);
            return setBlockDay(base, target, { salt: amount });
          }
          case "water": {
            if (variantValue === "to-thirst" || raw === "to-thirst")
              return setBlockDay(base, target, { water: { toThirst: true } });
            const amount = parseNumber(raw);
            return setBlockDay(base, target, {
              water: amount === undefined ? undefined : { liters: amount },
            });
          }
          case "session": {
            const day = block.days[target];
            const intensity = day?.training?.intensity;
            if (!variantValue)
              return setBlockDay(base, target, {
                training: trainingPatch(day, {
                  sessionId: undefined,
                  rest: undefined,
                  label: undefined,
                }),
              });
            if (variantValue === "rest")
              return setBlockDay(base, target, {
                training: { ...(intensity ? { intensity } : {}), rest: true },
              });
            if (variantValue.startsWith("session:"))
              return setBlockDay(base, target, {
                training: {
                  ...(intensity ? { intensity } : {}),
                  sessionId: variantValue.replace(/^session:/, ""),
                },
              });
            return setBlockDay(base, target, {
              training: trainingPatch(day, { label: raw.trim() || "Custom" }),
            });
          }
          case "intensity": {
            const day = block.days[target];
            const value = raw.trim();
            return setBlockDay(base, target, {
              training: day?.training
                ? { ...day.training, intensity: value || undefined }
                : value
                  ? { intensity: value }
                  : undefined,
            });
          }
          case "cardio":
          case "steps":
          case "posing": {
            const amount = parseNumber(raw);
            const key =
              source.builtIn === "cardio"
                ? "cardioMinutes"
                : source.builtIn === "steps"
                  ? "steps"
                  : "posingMinutes";
            return setBlockDay(base, target, { [key]: amount });
          }
          case "peel":
            return setBlockDay(base, target, { peel: raw === "true" });
          case "shave":
            return setBlockDay(base, target, { shave: raw === "true" });
          case "travel":
            return setBlockDay(base, target, {
              travel: raw.trim() || undefined,
            });
          default:
            return base;
        }
      }
      if ("prescriptionColumnId" in source) {
        const definition = (state.prescriptionColumns ?? []).find(
          (item) => item.id === source.prescriptionColumnId,
        );
        const day = block.days[target];
        const custom = { ...(day?.custom ?? {}) };
        if (!definition) return base;
        if (definition.kind === "tick") {
          if (raw === "true") custom[definition.id] = true;
          else delete custom[definition.id];
        } else if (definition.kind === "number") {
          const amount = parseNumber(raw);
          if (amount === undefined) delete custom[definition.id];
          else custom[definition.id] = amount;
        } else {
          if (raw.trim()) custom[definition.id] = raw.trim();
          else delete custom[definition.id];
        }
        return setBlockDay(base, target, {
          custom: Object.keys(custom).length ? custom : undefined,
        });
      }
      return base;
    };

    if (fill && selection) {
      for (const target of ordered) next = applyOne(next, target);
    } else {
      next = applyOne(next, date);
    }
    if (next === state) {
      if (
        "builtIn" in source &&
        ["carbs", "protein", "fat", "calories"].includes(source.builtIn) &&
        parseNumber(raw) === undefined &&
        variantValue === undefined
      )
        toast("Enter a number");
      return false;
    }
    let savedValue = raw;
    if (variantValue !== undefined) {
      if (variantValue === "normal") savedValue = "";
      else if (variantValue === "rest") savedValue = "Rest";
      else if (variantValue === "to-thirst") savedValue = "To thirst";
      else if (variantValue.startsWith("variant:")) {
        const variantChoices = nutritionChoices(
          client,
          date,
          block.days[date]?.temporaryNutritionId,
        );
        savedValue =
          variantChoices.options.find((option) => option.value === variantValue)
            ?.label ?? "";
      } else if (variantValue.startsWith("session:")) {
        savedValue =
          sessionOptions(client, date).find(
            (option) => option.value === variantValue,
          )?.label ?? "";
      }
    }
    const label = `Saved · ${labelFor("", column, state)}${
      savedValue ? ` ${savedValue}` : ""
    }`;
    commit(
      fill && selection ? `Filled ${String(ordered.length)} days` : label,
      next,
    );
    if (fill) setSelection(null);
    return true;
  };

  const moveEdit = (direction: "down" | "up" | "right" | "left") => {
    if (!editing) return;
    const index = visibleColumns.findIndex(
      (column) => column.id === editing.columnId,
    );
    if (index < 0) return;
    if (direction === "down" || direction === "up") {
      const dayIndex = dates.indexOf(editing.date);
      for (
        let i = dayIndex + (direction === "down" ? 1 : -1);
        i >= 0 && i < dates.length;
        i += direction === "down" ? 1 : -1
      ) {
        if (
          isEditable(visibleColumns[index].column, dates[i]) &&
          !needsSelect(visibleColumns[index].column, dates[i])
        ) {
          blurGuard.current = true;
          setEditing({
            date: dates[i],
            columnId: editing.columnId,
            fill: editing.fill,
          });
          return;
        }
      }
      setEditing(null);
      return;
    }
    for (
      let i = index + (direction === "right" ? 1 : -1);
      i >= 0 && i < visibleColumns.length;
      i += direction === "right" ? 1 : -1
    ) {
      if (
        isEditable(visibleColumns[i].column, editing.date) &&
        !needsSelect(visibleColumns[i].column, editing.date)
      ) {
        blurGuard.current = true;
        setEditing({
          date: editing.date,
          columnId: visibleColumns[i].id,
          fill: editing.fill,
        });
        return;
      }
    }
    setEditing(null);
  };

  const onEditorKeyDown = (
    event: React.KeyboardEvent<HTMLElement>,
    raw: string,
    column: PeakColumn,
    isSelect = false,
  ) => {
    const variant =
      editing?.sessionLabel !== undefined
        ? "custom"
        : isSelect
          ? raw
          : undefined;
    if (event.key === "Enter") {
      event.preventDefault();
      const wasFill = editing?.fill ?? false;
      const ok = commitColumn(
        editing?.date ?? "",
        column,
        raw,
        wasFill,
        variant,
      );
      if (!ok) setEditing(null);
      else if (wasFill) setEditing(null);
      else moveEdit("down");
    } else if (event.key === "Tab") {
      event.preventDefault();
      const wasFill = editing?.fill ?? false;
      const ok = commitColumn(
        editing?.date ?? "",
        column,
        raw,
        wasFill,
        variant,
      );
      if (!ok) setEditing(null);
      else if (wasFill) setEditing(null);
      else moveEdit(event.shiftKey ? "left" : "right");
    } else if (event.key === "Escape") {
      event.preventDefault();
      blurGuard.current = true;
      setEditing(null);
    }
  };

  const onEditorBlur = (raw: string, column: PeakColumn, isSelect = false) => {
    if (blurGuard.current) {
      blurGuard.current = false;
      return;
    }
    if (!editing) return;
    commitColumn(
      editing.date,
      column,
      raw,
      editing.fill ?? false,
      editing.sessionLabel !== undefined
        ? "custom"
        : isSelect
          ? raw
          : undefined,
    );
    setEditing(null);
  };

  const setDayType = (targetDates: string[], type: DayType | null) => {
    if (!block) return;
    let next = state;
    let changed = 0;
    for (const date of targetDates) {
      if (showDates.has(date)) continue;
      next = setPeakDay(
        next,
        client.id,
        date,
        { dayTypeId: type?.id },
        stamp(),
      );
      changed += 1;
    }
    if (!changed) {
      toast("Show days take their type from the show entry");
      return;
    }
    commit(
      type
        ? `${type.label} set on ${String(changed)} ${changed === 1 ? "day" : "days"}`
        : `Day type cleared on ${String(changed)} days`,
      next,
    );
  };

  const setTypeFromMenu = (type: DayType | null) => {
    if (pop?.kind !== "daytype") return;
    setDayType(pop.dates, type);
    setPop(null);
  };

  const fillFromPreviousType = (date: string) => {
    if (!block) return;
    const typeId = block.days[date]?.dayTypeId;
    if (!typeId) {
      toast("Set a day type first");
      return;
    }
    const previous = dates
      .filter((candidate) => candidate < date)
      .filter((candidate) => block.days[candidate]?.dayTypeId === typeId)
      .at(-1);
    if (!previous) {
      toast("No previous day of this type");
      return;
    }
    commit(
      "Filled from the previous day of this type",
      fillDown(state, client.id, previous, [date], stamp()),
    );
  };

  const pasteCopied = (date: string) => {
    if (!copied || !block) return;
    commit("Day pasted", pasteDay(state, client.id, date, copied, stamp()));
  };

  const toggleTick = (date: string, column: PeakColumn, next: boolean) => {
    commitColumn(date, column, next ? "true" : "false", false);
  };

  const fillSelection = () => {
    if (!selection) return;
    const column = visibleColumns.find(
      (entry) => entry.id === selection.columnId,
    )?.column;
    if (!column) return;
    const anchorDay = block?.days[selection.anchor];
    const anchorPrescription = prescriptionFor(
      state,
      client.id,
      selection.anchor,
    );
    const rawValue = prescribedValue(column, anchorPrescription);
    if (
      "builtIn" in column.source &&
      ["carbs", "protein", "fat", "calories"].includes(column.source.builtIn)
    ) {
      const choices = nutritionChoices(
        client,
        selection.anchor,
        anchorDay?.temporaryNutritionId,
      );
      if (choices.source === "mealPlan") {
        const variant = anchorDay?.temporaryNutritionId
          ? `variant:${anchorPrescription.nutrition.optionId ?? ""}`
          : "normal";
        commitColumn(selection.anchor, column, "", true, variant);
        return;
      }
    }
    if ("builtIn" in column.source && column.source.builtIn === "session") {
      const training = anchorDay?.training;
      if (training?.rest) {
        commitColumn(selection.anchor, column, "", true, "rest");
        return;
      }
      if (training?.sessionId) {
        commitColumn(
          selection.anchor,
          column,
          "",
          true,
          `session:${training.sessionId}`,
        );
        return;
      }
      if (training?.label) {
        commitColumn(selection.anchor, column, training.label, true, "custom");
        return;
      }
      commitColumn(selection.anchor, column, "", true, "");
      return;
    }
    const raw =
      typeof rawValue === "number"
        ? String(rawValue)
        : typeof rawValue === "boolean"
          ? String(rawValue)
          : typeof rawValue === "object" && rawValue
            ? (rawValue as { toThirst?: boolean }).toThirst
              ? "to-thirst"
              : String((rawValue as { liters?: number }).liters ?? "")
            : String(rawValue ?? "");
    commitColumn(selection.anchor, column, raw, true);
  };

  const moveRowSelection = (direction: -1 | 1, extend: boolean) => {
    if (!rowSelection) return;
    const currentEnd = rowSelection.end;
    const index = dates.indexOf(currentEnd);
    const next = dates[index + direction];
    if (!next) return;
    setRowSelection(
      extend ? { ...rowSelection, end: next } : { anchor: next, end: next },
    );
  };

  const onGridKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (selection) {
      if (event.key === "Escape") {
        setSelection(null);
        return;
      }
      if (
        event.shiftKey &&
        (event.key === "ArrowDown" || event.key === "ArrowUp")
      ) {
        event.preventDefault();
        const index = dates.indexOf(selection.end);
        const next = dates[index + (event.key === "ArrowDown" ? 1 : -1)];
        if (next) setSelection({ ...selection, end: next });
        return;
      }
      const target = event.target as HTMLElement;
      const printable =
        event.key.length === 1 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey;
      if (
        printable &&
        !editing &&
        target.closest(".pkv-cell") &&
        selection.columnId
      ) {
        event.preventDefault();
        blurGuard.current = false;
        setEditing({
          date: selection.anchor,
          columnId: selection.columnId,
          fill: true,
          initial: event.key,
        });
      }
      return;
    }
    if (rowSelection && event.shiftKey && event.key.startsWith("Arrow")) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        moveRowSelection(1, true);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        moveRowSelection(-1, true);
      }
    }
  };

  /**
   * Natural widths with spare frame width distributed across every column, so
   * a wide pane has no dead space and a narrow one scrolls.
   */
  const columnPixels = useMemo(() => {
    const all = groups.flatMap((group) => group.cols);
    const natural = all.map((entry) => columnWidth(entry.column, state));
    const baseTotal = natural.reduce((sum, width) => sum + width, 0);
    const extra = Math.max(
      0,
      frameWidth - 4 - LEFT_WIDTH - groups.length * 20 - baseTotal,
    );
    const map = new Map<string, number>();
    all.forEach((entry, index) => {
      const width = natural[index];
      map.set(
        entry.id,
        Math.floor(width + (baseTotal > 0 ? extra * (width / baseTotal) : 0)),
      );
    });
    return map;
  }, [groups, state, frameWidth]);
  const columnPx = (id: string, column: PeakColumn) =>
    columnPixels.get(id) ?? columnWidth(column, state);
  const groupsWidth = (group: GridGroup) =>
    group.cols.reduce(
      (total, entry) => total + columnPx(entry.id, entry.column),
      0,
    );
  const gridOf = (group: GridGroup) =>
    group.cols
      .map((entry) => `${String(columnPx(entry.id, entry.column))}px`)
      .join(" ");

  const summaryByWeek = useMemo(() => {
    const summaries = weekSummaries(
      viewBlock,
      (date, columnId) => {
        const column = viewBlock.columns[columnId];
        if (!column) return undefined;
        const value = trackedValue(client, viewBlock, date, column, columnId);
        if (typeof value === "number") return value;
        if (typeof value === "boolean") return value ? 1 : 0;
        return undefined;
      },
      dates,
    );
    return new Map(summaries.map((summary) => [summary.start, summary]));
  }, [viewBlock, client, dates]);

  const weekmenuDownload = (monday: string) => {
    setCopyWeekFrom(monday);
    const choices = weeks.filter((week) => week.monday !== monday);
    setCopyWeekTo(
      choices.find((week) => week.monday > monday)?.monday ??
        choices.at(-1)?.monday ??
        "",
    );
    setShiftOpen(false);
  };

  const renderEditor = (date: string, column: PeakColumn): ReactNode => {
    const prescription = prescriptionFor(state, client.id, date);
    const source = column.source;
    const prescriptionColumn =
      "prescriptionColumnId" in source
        ? (state.prescriptionColumns ?? []).find(
            (item) => item.id === source.prescriptionColumnId,
          )
        : undefined;
    const raw = prescribedValue(column, prescription);
    const common = {
      className: "trk-in pkv-in",
      onKeyDown: (event: React.KeyboardEvent<HTMLElement>) =>
        onEditorKeyDown(
          event,
          (event.currentTarget as HTMLInputElement | HTMLSelectElement).value,
          column,
          (event.currentTarget as HTMLElement).tagName === "SELECT",
        ),
      onBlur: (event: React.FocusEvent<HTMLElement>) =>
        onEditorBlur(
          (event.currentTarget as HTMLInputElement | HTMLSelectElement).value,
          column,
          (event.currentTarget as HTMLElement).tagName === "SELECT",
        ),
      autoFocus: true,
      "aria-label": labelFor("", column, state),
    };
    // A session's custom label is being typed.
    if (editing?.sessionLabel !== undefined) {
      return (
        <input
          {...common}
          type="text"
          defaultValue={editing.sessionLabel || editing.initial || ""}
          placeholder="Session label"
        />
      );
    }
    if ("builtIn" in column.source && column.source.builtIn === "water") {
      const water = prescription.water.value;
      return (
        <span className="pkv-wateredit">
          <input
            {...common}
            type="text"
            inputMode="decimal"
            defaultValue={
              editing?.initial ??
              (water?.liters === undefined ? "" : String(water.liters))
            }
            placeholder="L"
          />
          <button
            type="button"
            className="pkv-thirst"
            onClick={() => {
              blurGuard.current = true;
              commitColumn(date, column, "", false, "to-thirst");
              setEditing(null);
            }}
          >
            To thirst
          </button>
        </span>
      );
    }
    if ("builtIn" in column.source && column.source.builtIn === "intensity") {
      return (
        <>
          <input
            {...common}
            type="text"
            list={`pkv-intensity-${date}`}
            defaultValue={
              editing?.initial ?? (typeof raw === "string" ? raw : "")
            }
            placeholder="normal"
          />
          <datalist id={`pkv-intensity-${date}`}>
            {["normal", "intro", "full", "pump", "2-3 RIR"].map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </>
      );
    }
    if (
      prescriptionColumn?.kind === "text" ||
      ("builtIn" in column.source && column.source.builtIn === "travel")
    ) {
      return (
        <input
          {...common}
          type="text"
          defaultValue={
            editing?.initial ?? (typeof raw === "string" ? raw : "")
          }
        />
      );
    }
    if (
      prescriptionColumn?.kind === "tick" ||
      ("builtIn" in column.source &&
        ["peel", "shave"].includes(column.source.builtIn))
    ) {
      return null;
    }
    return (
      <input
        {...common}
        type="text"
        inputMode="decimal"
        defaultValue={
          editing?.initial ?? (typeof raw === "number" ? String(raw) : "")
        }
      />
    );
  };

  const cellContent = (
    date: string,
    column: PeakColumn,
  ): { primary: string; secondary?: string; dot?: boolean; done?: boolean } => {
    const prescription = prescriptionFor(state, client.id, date);
    const prescribed = prescribedValue(column, prescription);
    const tracked = trackedValue(
      client,
      viewBlock,
      date,
      column,
      Object.entries(viewBlock.columns).find(
        ([, candidate]) => candidate === column,
      )?.[0] ?? "",
    );
    const plan = displayValue(column, prescribed);
    const actual = displayValue(column, tracked);
    const done =
      "builtIn" in column.source &&
      column.source.builtIn === "session" &&
      (state.trainingLogs ?? []).some(
        (log) => log.clientId === client.id && log.scheduledDate === date,
      );
    const mode =
      column.side === "tracked"
        ? "tracked"
        : column.side === "prescribed"
          ? "plan"
          : showMode;
    if (mode === "plan") return { primary: plan || "—", done };
    if (mode === "tracked") return { primary: actual || "—", done };
    if (actual && plan && actual !== plan)
      return {
        primary: actual,
        secondary: plan,
        done,
        dot: deviation(
          numericOf(prescribed),
          numericOf(tracked),
          column.tolerancePercent ?? 10,
        )?.beyond,
      };
    return { primary: actual || plan || "—", done };
  };

  const renderCell = (date: string, column: PeakColumn) => {
    const columnId =
      Object.entries(viewBlock.columns).find(
        ([, candidate]) => candidate === column,
      )?.[0] ?? "";
    const source = column.source;
    const editable = isEditable(column, date);
    const value = cellContent(date, column);
    const tickColumn =
      ("prescriptionColumnId" in source &&
        (state.prescriptionColumns ?? []).find(
          (item) => item.id === source.prescriptionColumnId,
        )?.kind === "tick") ||
      ("builtIn" in source && ["peel", "shave"].includes(source.builtIn));
    const prescribed = prescribedValue(
      column,
      prescriptionFor(state, client.id, date),
    );
    const trackedTick = tickColumn
      ? trackedValue(client, viewBlock, date, column, columnId)
      : undefined;
    const tickShown =
      (showMode === "tracked"
        ? trackedTick === true
        : showMode === "plan"
          ? prescribed === true
          : trackedTick === true ||
            (trackedTick === undefined && prescribed === true)) && tickColumn;
    const isEditing = editing?.date === date && editing.columnId === columnId;
    const selected = selectedCells.has(date);
    const canFill = column.side !== "tracked";
    const definition =
      "prescriptionColumnId" in source
        ? (state.prescriptionColumns ?? []).find(
            (item) => item.id === source.prescriptionColumnId,
          )
        : undefined;
    const textish =
      definition?.kind === "text" ||
      ("builtIn" in source &&
        ["session", "intensity", "travel"].includes(source.builtIn));
    if (isEditing) {
      return (
        <span
          key={columnId}
          className={`trk-c pkv-cell pkv-editing-cell${
            textish ? " pkv-txt" : ""
          }`}
          data-date={date}
          data-column={columnId}
        >
          <span className="pkv-editing">{renderEditor(date, column)}</span>
        </span>
      );
    }
    return (
      <button
        key={columnId}
        type="button"
        className={`trk-c pkv-cell${textish ? " pkv-txt" : ""}`}
        data-date={date}
        data-column={columnId}
        data-editable={editable ? "" : undefined}
        data-locked={!editable ? "" : undefined}
        data-sel={selected ? "" : undefined}
        data-tick={tickColumn ? "" : undefined}
        data-plan={prescribed === undefined ? undefined : ""}
        title={
          editable
            ? "Click to edit · Shift-click to select down"
            : column.side === "tracked"
              ? "Tracked by the athlete"
              : "Past prescription locked · use the row menu"
        }
        onClick={(event) => {
          if (!editable) return;
          if (event.shiftKey && canFill) {
            setSelection((current) =>
              current && current.columnId === columnId
                ? { ...current, end: date }
                : { columnId, anchor: date, end: date },
            );
            setRowSelection(null);
            return;
          }
          if (tickColumn) {
            toggleTick(date, column, prescribed !== true);
            return;
          }
          if (needsSelect(column, date)) {
            setSelection(null);
            openSelect(event, date, columnId);
            return;
          }
          setSelection(null);
          openEdit(date, columnId);
        }}
      >
        {isEditing ? (
          <span className="pkv-editing">{renderEditor(date, column)}</span>
        ) : (
          <span
            className={`pkv-value${value.secondary ? " pkv-both" : ""}${
              value.done ? " pkv-value-inline" : ""
            }`}
            data-numeric={
              typeof prescribed === "number" ||
              typeof trackedValue(client, viewBlock, date, column, columnId) ===
                "number"
                ? ""
                : undefined
            }
          >
            <span className="pkv-primary">
              {tickColumn ? (tickShown ? "✓" : "—") : value.primary}
            </span>
            {value.secondary && (
              <span className="pkv-secondary">{value.secondary}</span>
            )}
            {value.dot && <span className="pkv-dev" aria-hidden="true" />}
            {value.done && (
              <span
                className="pkv-done"
                title="Session logged"
                aria-hidden="true"
              >
                ✓
              </span>
            )}
          </span>
        )}
      </button>
    );
  };

  const weekLabel = (week: Week) =>
    `${formatDate(week.monday, { day: "numeric", month: "short" })} – ${formatDate(
      week.days.at(-1) ?? week.monday,
      { day: "numeric", month: "short" },
    )}`;

  // ── Narrow: one card per day ─────────────────────────────────────
  if (narrow) {
    const index = Math.max(0, dates.indexOf(cardDate));
    const day = dates[index] ?? today;
    const prescription = prescriptionFor(state, client.id, day);
    const type = prescription.dayType;
    const checkIn = checkInEvent(state, client.id, day);
    return (
      <section className="trk pkv pkv-narrow" ref={sectionRef}>
        <div className="pkv-cardnav">
          <IconButton
            label="Previous day"
            size="sm"
            disabled={index === 0}
            onClick={() => setCardDate(dates[index - 1] ?? day)}
          >
            <ChevronLeft size={15} />
          </IconButton>
          <span>
            <b>
              {formatDate(day, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </b>
            {day === today && <small> · Today</small>}
          </span>
          <IconButton
            label="Next day"
            size="sm"
            disabled={index >= dates.length - 1}
            onClick={() => setCardDate(dates[index + 1] ?? day)}
          >
            <ChevronRight size={15} />
          </IconButton>
        </div>
        <div className="pkv-card">
          <div className="pkv-cardhead">
            <button
              type="button"
              className={`trk-chip pkv-chipbtn${
                type.showDay ? " pkv-chip-show" : ""
              }`}
              onClick={(event) =>
                type.showDay
                  ? openPopover("show", event, { date: day })
                  : openPopover("daytype", event, { dates: [day] })
              }
            >
              {type.label ?? "Day type"}
            </button>
            <span className="pkv-sp" />
            <button
              type="button"
              className="pkv-check"
              data-on={checkIn ? "" : undefined}
              disabled={!block}
              title={
                checkIn ? `Check-in · ${checkIn.status}` : "Schedule a check-in"
              }
              onClick={() => {
                if (!block) return;
                const before = state;
                const next = setCheckIn(state, client.id, day, !checkIn);
                if (next !== state) {
                  setState(next);
                  toast(
                    checkIn ? "Check-in removed" : "Check-in scheduled",
                    () => setState(before),
                  );
                }
              }}
            >
              <span className="pkv-checkbox" aria-hidden="true">
                <svg viewBox="0 0 18 18" aria-hidden="true" focusable="false">
                  <polyline points="4 9.5 7.5 13 14 5.5" />
                </svg>
              </span>
            </button>
            <button
              type="button"
              className="pkv-note"
              data-on={block?.days[day]?.coachNote ? "" : undefined}
              title={block?.days[day]?.coachNote || "Add note"}
              onClick={(event) => openPopover("note", event, { date: day })}
            >
              <StickyNote size={13} />
            </button>
            <IconButton
              label="Day actions"
              size="sm"
              onClick={(event) => openPopover("row", event, { date: day })}
            >
              <MoreHorizontal size={15} />
            </IconButton>
          </div>
          {groups.map((group) => (
            <section className="pkv-cardgroup" key={group.id}>
              <h4>{group.label}</h4>
              <dl>
                {group.cols.map((entry) => {
                  const value = cellContent(day, entry.column);
                  return (
                    <div key={entry.id}>
                      <dt>
                        {entry.label}
                        {entry.column.unit ? ` · ${entry.column.unit}` : ""}
                      </dt>
                      <dd>
                        {value.primary}
                        {value.secondary && <small> / {value.secondary}</small>}
                        {value.dot && <i className="pkv-dev" />}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}
        </div>
        {renderPopover()}
        {renderSelectPopover()}
      </section>
    );
  }

  function renderSelectPopover(): ReactNode {
    if (!selectCell) return null;
    const column = viewBlock.columns[selectCell.columnId];
    if (!column) return null;
    const host =
      sectionRef.current?.closest<HTMLElement>(".coach-root") ??
      (typeof document === "undefined" ? null : document.body);
    if (!host) return null;
    const date = selectCell.date;
    const day = block?.days[date];
    const session =
      "builtIn" in column.source && column.source.builtIn === "session";
    const nutrition =
      "builtIn" in column.source &&
      ["carbs", "protein", "fat", "calories", "nutrition"].includes(
        column.source.builtIn,
      );
    const prescription = prescriptionFor(state, client.id, date);
    const training = day?.training;
    const sessionValue = training?.rest
      ? "rest"
      : training?.sessionId
        ? `session:${training.sessionId}`
        : training?.label
          ? "__custom"
          : "__normal";
    const nutritionValue =
      nutrition && day?.temporaryNutritionId
        ? `variant:${prescription.nutrition.optionId ?? ""}`
        : "normal";
    const choices = nutrition
      ? nutritionChoices(client, date, day?.temporaryNutritionId)
      : {
          source: "mealPlan",
          options: [] as { value: string; label: string }[],
        };
    const close = () => setSelectCell(null);
    const choose = (next: string) => {
      if (session) {
        if (next === "__custom") {
          close();
          setEditing({
            date,
            columnId: selectCell.columnId,
            sessionLabel: "",
          });
          return;
        }
        close();
        commitColumn(date, column, "", false, next === "__normal" ? "" : next);
        return;
      }
      close();
      commitColumn(date, column, "", false, next);
    };
    return createPortal(
      <>
        <button
          type="button"
          className="trk-pop-backdrop"
          aria-label="Close picker"
          onClick={close}
        />
        <div
          className="trk-pop pkv-pop pkv-selectpop"
          style={{ left: selectCell.x, top: selectCell.y }}
          role="dialog"
          aria-label={`Choose ${labelFor("", column, state)}`}
        >
          <h4>
            {labelFor("", column, state)} ·{" "}
            {formatDate(date, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </h4>
          {session ? (
            <Vari8Select
              label="Session"
              value={sessionValue}
              onValueChange={choose}
              options={[
                { value: "__normal", label: "Normal plan" },
                { value: "rest", label: "Rest" },
                ...sessionOptions(client, date),
                { value: "__custom", label: "Custom label…" },
              ]}
            />
          ) : (
            <>
              <Vari8Select
                label="Nutrition"
                value={nutritionValue}
                onValueChange={choose}
                options={[
                  { value: "normal", label: "Normal plan" },
                  ...choices.options,
                ]}
              />
              <p className="pkv-menu-note">
                Macros stay read-only in the grid and follow the chosen variant.
              </p>
            </>
          )}
        </div>
      </>,
      host,
    );
  }

  function renderPopover(): ReactNode {
    if (!pop) return null;
    const host =
      sectionRef.current?.closest<HTMLElement>(".coach-root") ??
      (typeof document === "undefined" ? null : document.body);
    if (!host) return null;
    const close = () => setPop(null);
    const item = (label: string, run: () => void, disabled = false) => (
      <button
        key={label}
        type="button"
        className="pkv-menu-item"
        disabled={disabled}
        onClick={() => {
          close();
          run();
        }}
      >
        {label}
      </button>
    );
    let content: ReactNode = null;
    if (pop.kind === "row") {
      content = (
        <>
          <h4>
            {formatDate(pop.date, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </h4>
          {item("Copy day", () => {
            const copiedDay = copyDay(state, client.id, pop.date);
            if (copiedDay) {
              setCopied(copiedDay);
              toast("Day copied");
            }
          })}
          {item("Paste day", () => pasteCopied(pop.date), !copied)}
          {item("Fill from previous day of this type", () =>
            fillFromPreviousType(pop.date),
          )}
          {item("Reset to normal plan", () =>
            commit(
              "Day reset to the normal plan",
              resetDay(state, client.id, pop.date, stamp()),
            ),
          )}
          {item("Set day type", () =>
            setPop({
              kind: "daytype",
              dates: selectedRows.size ? [...selectedRows] : [pop.date],
              x: pop.x,
              y: pop.y,
            }),
          )}
          {item("Add note", () =>
            setPop({
              kind: "note",
              date: pop.date,
              x: pop.x,
              y: pop.y,
              draft: block?.days[pop.date]?.coachNote ?? "",
            }),
          )}
          {pop.date < today &&
            item(
              unlockedPast.has(pop.date) ? "Lock past day" : "Edit past day",
              () =>
                setUnlockedPast((current) => {
                  const next = new Set(current);
                  if (next.has(pop.date)) next.delete(pop.date);
                  else next.add(pop.date);
                  return next;
                }),
            )}
        </>
      );
    } else if (pop.kind === "daytype") {
      content = (
        <>
          <h4>
            {pop.dates.length === 1
              ? formatDate(pop.dates[0], {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })
              : `${String(pop.dates.length)} days`}
          </h4>
          {types.map((type) => {
            const daysWithType = pop.dates.filter(
              (date) => block?.days[date]?.dayTypeId === type.id,
            ).length;
            return item(
              `${type.label}${daysWithType === pop.dates.length ? "  ✓" : ""}`,
              () => setTypeFromMenu(type),
            );
          })}
          {item("Clear day type", () => setTypeFromMenu(null))}
          <span className="pkv-menu-sep" />
          {item("Edit day types…", () => setDayTypesOpen(true))}
        </>
      );
    } else if (pop.kind === "week") {
      content = (
        <>
          <h4>
            {weekLabel(
              weeks.find((week) => week.monday === pop.monday) ?? {
                monday: pop.monday,
                days: [],
              },
            )}
          </h4>
          {item("Copy week to…", () => weekmenuDownload(pop.monday), !block)}
          {item("Shift block…", () => setShiftOpen(true), !block)}
        </>
      );
    } else if (pop.kind === "show") {
      content = (
        <>
          <h4>Show day</h4>
          <p className="pkv-menu-note">
            Show days are derived from the ticked shows in this block. Edit the
            show date on the competition; the block does not move automatically.
          </p>
        </>
      );
    } else {
      content = (
        <>
          <h4>Coach note</h4>
          <textarea
            // biome-ignore lint/a11y/noAutofocus: the note popover opens for typing.
            autoFocus
            rows={3}
            value={pop.draft}
            placeholder="Note for this day"
            onChange={(event) =>
              setPop({ ...pop, draft: event.currentTarget.value })
            }
            onKeyDown={(event) => {
              if (event.key === "Escape") close();
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                const draft = pop.draft;
                close();
                commit(
                  "Note saved",
                  setBlockDay(state, pop.date, {
                    coachNote: draft.trim() || undefined,
                  }),
                );
              }
            }}
          />
          <div className="pkv-menu-actions">
            <Button size="sm" onClick={close}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                const draft = pop.draft;
                close();
                commit(
                  "Note saved",
                  setBlockDay(state, pop.date, {
                    coachNote: draft.trim() || undefined,
                  }),
                );
              }}
            >
              Save
            </Button>
          </div>
        </>
      );
    }
    return createPortal(
      <>
        <button
          type="button"
          className="trk-pop-backdrop"
          aria-label="Close menu"
          onClick={close}
        />
        <div
          className="trk-pop pkv-pop"
          style={{ left: pop.x, top: pop.y }}
          role="dialog"
          aria-label="Day menu"
        >
          {content}
        </div>
      </>,
      host,
    );
  }

  const rangeLabel = `${formatDate(startDate, { day: "numeric", month: "short" })} – ${formatDate(endDate, { day: "numeric", month: "short" })}`;

  return (
    <section
      className="trk pkv"
      ref={sectionRef}
      aria-label="Peak day grid"
      onKeyDown={onGridKeyDown}
      tabIndex={-1}
    >
      <div className="pkv-subbar">
        <span className="trk-range">{rangeLabel}</span>
        {!block && (
          <span className="pkv-previewtag">Normal plan · no block</span>
        )}
        {block && (
          <span className="trk-range pkv-muted">
            {dates.length} days · {weeks.length} weeks
          </span>
        )}
        <span className="trk-sp" />
        {selection && (
          <>
            <span className="pkv-selcount">
              {selectedCells.size} {selectedCells.size === 1 ? "day" : "days"} ·{" "}
              {labelFor(
                "",
                visibleColumns.find((entry) => entry.id === selection.columnId)
                  ?.column ?? visibleColumns[0].column,
                state,
              )}
            </span>
            <Button size="sm" variant="secondary" onClick={fillSelection}>
              Fill down
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelection(null)}
            >
              Clear
            </Button>
          </>
        )}
        {!selection && rowSelection && block && (
          <>
            <span className="pkv-selcount">
              {selectedRows.size} {selectedRows.size === 1 ? "day" : "days"}{" "}
              selected
            </span>
            <Button
              size="sm"
              variant="secondary"
              onClick={(event) =>
                openPopover("daytype", event, {
                  dates: [...selectedRows],
                })
              }
            >
              Set day type
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setRowSelection(null)}
            >
              Clear
            </Button>
          </>
        )}
      </div>
      <div
        className="trk-scroll pkv-scroll"
        ref={scrollerRef}
        style={scrollHeight ? { height: scrollHeight } : undefined}
      >
        <div className="trk-canvas">
          <div className="trk-head">
            <div className="trk-corner" style={{ width: LEFT_WIDTH + 20 }}>
              <div className="pkv-lefthead" style={{ width: LEFT_WIDTH }}>
                <span>Day type</span>
                <span>Day</span>
                <span className="pkv-center">Check-in</span>
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </div>
            </div>
            {groups.map((group) => {
              const collapsed = collapsedGroups.has(group.id);
              const width = collapsed ? 30 : groupsWidth(group);
              return (
                <div
                  key={group.id}
                  className="trk-hg"
                  style={{ width }}
                  data-collapsed={collapsed ? "" : undefined}
                >
                  {collapsed ? (
                    <button
                      type="button"
                      className="trk-hg-strip"
                      data-visible=""
                      onClick={() =>
                        setCollapsedGroups((current) => {
                          const next = new Set(current);
                          next.delete(group.id);
                          return next;
                        })
                      }
                      title={`Expand ${group.label}`}
                    >
                      {group.label}
                    </button>
                  ) : (
                    <>
                      <div className="trk-hg-title">
                        <span>{group.label}</span>
                        <span className="trk-hg-actions">
                          <button
                            type="button"
                            title="Collapse"
                            aria-label={`Collapse ${group.label}`}
                            onClick={() =>
                              setCollapsedGroups((current) => {
                                const next = new Set(current);
                                next.add(group.id);
                                return next;
                              })
                            }
                          >
                            <ChevronLeft size={12} />
                          </button>
                        </span>
                      </div>
                      <div
                        className="trk-hg-labels"
                        style={{ gridTemplateColumns: gridOf(group) }}
                      >
                        {group.cols.map((entry) => (
                          <span
                            key={entry.id}
                            className={`trk-clab${
                              entry.column.side !== "tracked"
                                ? ""
                                : " pkv-clab-tracked"
                            }`}
                          >
                            {entry.label}
                            {entry.column.unit &&
                              entry.column.unit !== entry.label && (
                                <span className="trk-subtle">
                                  {" "}
                                  {entry.column.unit}
                                </span>
                              )}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {weeks.map((week) => {
            const collapsed = collapsedWeeks.has(week.monday);
            const summary = summaryByWeek.get(week.monday);
            return (
              <div
                key={week.monday}
                className="trk-week"
                data-collapsed={collapsed ? "" : undefined}
              >
                <div
                  className="trk-mask pkv-leftmask"
                  style={{ width: LEFT_WIDTH + 20 }}
                >
                  <div
                    className="trk-tile pkv-lefttile"
                    style={{ width: LEFT_WIDTH }}
                  >
                    {collapsed ? (
                      <div
                        className="trk-collapsed-fill"
                        style={{
                          height: `calc(var(--trk-row) * ${String(week.days.length)} + 6px)`,
                        }}
                      />
                    ) : (
                      week.days.map((date) => {
                        const prescription = prescriptionFor(
                          state,
                          client.id,
                          date,
                        );
                        const type = prescription.dayType;
                        const event = checkInEvent(state, client.id, date);
                        const note = block?.days[date]?.coachNote;
                        return (
                          <div
                            key={date}
                            className="trk-row pkv-leftrow"
                            data-date={date}
                            data-today={date === today ? "" : undefined}
                            data-sel={selectedRows.has(date) ? "" : undefined}
                            data-future={date > today ? "" : undefined}
                          >
                            <span className="pkv-chipcell">
                              <button
                                type="button"
                                className={`trk-chip pkv-chipbtn${
                                  type.showDay ? " pkv-chip-show" : ""
                                }`}
                                data-chip={date}
                                title={
                                  type.showDay
                                    ? "Show day"
                                    : (type.label ?? "Set day type")
                                }
                                onClick={(click) =>
                                  type.showDay
                                    ? openPopover("show", click, { date })
                                    : openPopover("daytype", click, {
                                        dates: selectedRows.size
                                          ? [...selectedRows]
                                          : [date],
                                      })
                                }
                              >
                                {type.label ?? "Day type"}
                              </button>
                            </span>
                            <button
                              type="button"
                              className="pkv-daycell"
                              onClick={(click) => {
                                if (click.shiftKey && rowSelection)
                                  setRowSelection({
                                    ...rowSelection,
                                    end: date,
                                  });
                                else
                                  setRowSelection({ anchor: date, end: date });
                                setSelection(null);
                              }}
                              title="Select this day"
                            >
                              <span className="trk-day">{weekday(date)}</span>
                              <span className="trk-dd">
                                {formatDate(date, {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pkv-check"
                              data-on={event ? "" : undefined}
                              disabled={!block}
                              title={
                                event
                                  ? `Check-in · ${event.status}`
                                  : "Schedule a check-in"
                              }
                              aria-label={
                                event
                                  ? `Check-in ${event.status}`
                                  : "Schedule a check-in"
                              }
                              onClick={() => {
                                if (!block) return;
                                const before = state;
                                const next = setCheckIn(
                                  state,
                                  client.id,
                                  date,
                                  !event,
                                );
                                if (next !== state) {
                                  setState(next);
                                  toast(
                                    event
                                      ? "Check-in removed"
                                      : "Check-in scheduled",
                                    () => setState(before),
                                  );
                                }
                              }}
                            >
                              <span className="pkv-checkbox" aria-hidden="true">
                                <svg
                                  viewBox="0 0 18 18"
                                  aria-hidden="true"
                                  focusable="false"
                                >
                                  <polyline points="4 9.5 7.5 13 14 5.5" />
                                </svg>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="pkv-note"
                              data-on={note ? "" : undefined}
                              title={note || "Add note"}
                              aria-label={note ? `Note: ${note}` : "Add note"}
                              onClick={(click) =>
                                openPopover("note", click, { date })
                              }
                            >
                              <StickyNote size={12} />
                            </button>
                            <button
                              type="button"
                              className="pkv-rowmenu"
                              aria-label="Day actions"
                              title="Day actions"
                              onClick={(click) =>
                                openPopover("row", click, { date })
                              }
                            >
                              <MoreHorizontal size={13} />
                            </button>
                          </div>
                        );
                      })
                    )}
                    <div className="trk-band pkv-weekband">
                      <button
                        type="button"
                        className="trk-weeklabel"
                        onClick={() =>
                          setCollapsedWeeks((current) => {
                            const next = new Set(current);
                            if (next.has(week.monday)) next.delete(week.monday);
                            else next.add(week.monday);
                            return next;
                          })
                        }
                        aria-expanded={!collapsed}
                      >
                        <ChevronRight size={13} className="trk-chev" />
                        <b>Week</b>
                        <span className="trk-subtle">{weekLabel(week)}</span>
                      </button>
                      <button
                        type="button"
                        className="pkv-weekmenu"
                        aria-label="Week actions"
                        title="Week actions"
                        onClick={(click) =>
                          openPopover("week", click, { monday: week.monday })
                        }
                      >
                        <MoreHorizontal size={13} />
                      </button>
                    </div>
                  </div>
                </div>
                {groups.map((group) => {
                  const isCollapsed = collapsedGroups.has(group.id);
                  const width = isCollapsed ? 30 : groupsWidth(group);
                  return (
                    <div
                      key={group.id}
                      className="trk-tile pkv-tile"
                      style={{ width }}
                      data-collapsed={isCollapsed ? "" : undefined}
                    >
                      {collapsed || isCollapsed ? (
                        <div
                          className="trk-collapsed-fill"
                          style={{
                            height: `calc(var(--trk-row) * ${String(week.days.length)} + 6px)`,
                          }}
                        />
                      ) : (
                        <div className="trk-grouprows" style={{ width }}>
                          {week.days.map((date) => (
                            <div
                              key={date}
                              className="trk-row"
                              data-date={date}
                              data-today={date === today ? "" : undefined}
                              data-sel={selectedRows.has(date) ? "" : undefined}
                              style={{
                                gridTemplateColumns: gridOf(group),
                              }}
                            >
                              {group.cols.map((entry) =>
                                renderCell(date, entry.column),
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div
                        className="trk-band pkv-summary"
                        data-visible=""
                        style={
                          isCollapsed
                            ? undefined
                            : { gridTemplateColumns: gridOf(group) }
                        }
                      >
                        {!isCollapsed &&
                          group.cols.map((entry) => {
                            const summaryCell = summary?.columns.find(
                              (candidate) => candidate.columnId === entry.id,
                            );
                            if (!summaryCell) {
                              return (
                                <span key={entry.id} className="trk-sum" />
                              );
                            }
                            const decimals = columnDecimals(entry.column);
                            const value =
                              summaryCell.value === undefined
                                ? ""
                                : summaryCell.summary === "count"
                                  ? `${String(summaryCell.value)}`
                                  : formatNumber(
                                      summaryCell.value,
                                      summaryCell.summary === "avg"
                                        ? decimals
                                        : 0,
                                    );
                            return (
                              <span key={entry.id} className="trk-sum">
                                {value}
                                {summaryCell.change !== undefined && (
                                  <span className="trk-subtle">
                                    {" "}
                                    {summaryCell.change > 0 ? "+" : "−"}
                                    {formatNumber(
                                      Math.abs(summaryCell.change),
                                      decimals,
                                    )}
                                  </span>
                                )}
                              </span>
                            );
                          })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {renderPopover()}
      {renderSelectPopover()}
      {dayTypesOpen && (
        <DayTypesDialog types={types} onClose={() => setDayTypesOpen(false)} />
      )}
      {copyWeekFrom && (
        <Dialog title="Copy week" onClose={() => setCopyWeekFrom(null)}>
          <p className="cd-muted">
            Copy{" "}
            {weekLabel(
              weeks.find((week) => week.monday === copyWeekFrom) ?? {
                monday: copyWeekFrom,
                days: [],
              },
            )}{" "}
            onto another week in this block. Day types, overrides and one-day
            nutrition plans move with it.
          </p>
          <Vari8Select
            label="Target week"
            value={copyWeekTo}
            onValueChange={setCopyWeekTo}
            options={weeks
              .filter((week) => week.monday !== copyWeekFrom)
              .map((week) => ({
                value: week.monday,
                label: weekLabel(week),
              }))}
          />
          <div className="cd-dialog-actions">
            <Button onClick={() => setCopyWeekFrom(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={!copyWeekTo || !block}
              onClick={() => {
                if (!block) return;
                commit(
                  "Week copied",
                  copyWeek(state, client.id, copyWeekFrom, copyWeekTo, stamp()),
                );
                setCopyWeekFrom(null);
              }}
            >
              Copy week
            </Button>
          </div>
        </Dialog>
      )}
      {shiftOpen && block && (
        <Dialog title="Shift block" onClose={() => setShiftOpen(false)}>
          <p className="cd-muted">
            Move the whole block by whole days. One-day nutrition plans move
            with it; dates outside the new range are not dropped.
          </p>
          <Vari8Input
            label="Days (negative moves earlier)"
            type="number"
            value={shiftDays}
            onChange={(event) => setShiftDays(event.currentTarget.value)}
          />
          <div className="cd-dialog-actions">
            <Button onClick={() => setShiftOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const days = Number(shiftDays);
                if (!Number.isInteger(days) || days === 0) return;
                commit(
                  `Block shifted ${days > 0 ? "+" : ""}${String(days)} days`,
                  shiftBlock(state, block.id, days, stamp()),
                );
                setShiftOpen(false);
              }}
            >
              Shift block
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

// ─── Height measurement ─────────────────────────────────────────────

function useLayoutEffectHeight(
  ref: React.RefObject<HTMLDivElement | null>,
  setHeight: (height: number) => void,
  key: string,
) {
  useEffect(() => {
    void key;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const scrollHost = el.closest<HTMLElement>(".cd-pane-scroll");
      const paneScroller = scrollHost?.closest(".cd-main-split")
        ? scrollHost
        : null;
      const top = el.getBoundingClientRect().top;
      const bottom = paneScroller
        ? paneScroller.getBoundingClientRect().bottom
        : window.innerHeight;
      setHeight(Math.max(420, bottom - top - 24));
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [ref, setHeight, key]);
}

// ─── Day types dialog ───────────────────────────────────────────────

function DayTypesDialog({
  types,
  onClose,
}: {
  types: DayType[];
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const [list, setList] = useState<DayType[]>(() =>
    types.map((type) => ({ ...type })),
  );
  const used = (id: string) =>
    (state.peakBlocks ?? []).reduce(
      (count, block) =>
        count +
        Object.values(block.days).filter((day) => day.dayTypeId === id).length,
      0,
    );
  return (
    <Dialog title="Day types" onClose={onClose} wide>
      <p className="cd-muted">
        Day types are workspace labels. They never change a number. Show day is
        derived from the shows in a block and is not part of this list.
      </p>
      <ul className="pkv-daytypes">
        {list.map((type, index) => (
          <li key={type.id}>
            <Vari8Input
              label={`Day type ${String(index + 1)}`}
              hideLabel
              size="sm"
              value={type.label}
              onChange={(event) => {
                const label = event.currentTarget.value;
                setList((current) =>
                  current.map((candidate) =>
                    candidate.id === type.id
                      ? { ...candidate, label }
                      : candidate,
                  ),
                );
              }}
            />
            <span className="pkv-used">
              {used(type.id) ? `${String(used(type.id))} days` : ""}
            </span>
            <IconButton
              label={`Move ${type.label} up`}
              size="sm"
              disabled={index === 0}
              onClick={() =>
                setList((current) => {
                  const next = [...current];
                  const [entry] = next.splice(index, 1);
                  next.splice(index - 1, 0, entry);
                  return next;
                })
              }
            >
              <ChevronLeft size={13} style={{ rotate: "90deg" }} />
            </IconButton>
            <IconButton
              label={`Move ${type.label} down`}
              size="sm"
              disabled={index === list.length - 1}
              onClick={() =>
                setList((current) => {
                  const next = [...current];
                  const [entry] = next.splice(index, 1);
                  next.splice(index + 1, 0, entry);
                  return next;
                })
              }
            >
              <ChevronRight size={13} style={{ rotate: "90deg" }} />
            </IconButton>
            <Button
              size="sm"
              variant="ghost"
              disabled={used(type.id) > 0}
              title={
                used(type.id) > 0
                  ? "Used on block days; set another type first"
                  : "Remove day type"
              }
              onClick={() =>
                setList((current) =>
                  current.filter((candidate) => candidate.id !== type.id),
                )
              }
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <div className="pkv-addgroup">
        <Button
          size="sm"
          onClick={() =>
            setList((current) => [
              ...current,
              {
                id: `peak-day-type-${crypto.randomUUID()}`,
                label: "New day type",
              },
            ])
          }
        >
          Add day type
        </Button>
      </div>
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="primary"
          disabled={list.some((type) => !type.label.trim())}
          onClick={() => {
            setState((current) => ({
              ...current,
              dayTypes: list.map((type) => ({
                ...type,
                label: type.label.trim(),
              })),
            }));
            toast("Day types saved");
            onClose();
          }}
        >
          Save day types
        </Button>
      </div>
    </Dialog>
  );
}
