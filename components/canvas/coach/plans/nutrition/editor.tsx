"use client";

import { Popover } from "@base-ui/react/popover";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  GripVertical,
  Plus,
  Search,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Input as SharedInput,
  Select as ThemedSelect,
} from "@/components/canvas/vari8/components";
import {
  DatePicker as SharedDatePicker,
  TimePicker as SharedTimePicker,
} from "@/components/canvas/vari8/inputs";
import foodData from "@/lib/canvas/data/food-database.json";
import {
  addMealToVariant,
  calculateMealNutrients,
  calculatePortionNutrients,
  calculateVariantNutrients,
  cloneMeal,
  createReusableMeal,
  type Food,
  type FoodPortion,
  MAX_CYCLE_DAYS,
  type Meal,
  type MealPlan,
  type MealPlanVariant,
  type MealTargets,
  type ReusableMeal,
  type TargetValue,
  type VariantSchedule,
} from "../../../ethereal/mealplan/model";
import { macroEnergyShares } from "../../../ethereal/mealplan/overview-model";
import { ClientPlanPreview } from "../../client-plan-preview";
import { IconButton, Toggle } from "../../ui";
import type { IifymOption, IifymPlan } from "../types";
import { mealWindowStart } from "./meal-window";
import {
  addFoodAlternative,
  alternativeQuantity,
  duplicateIifymOption,
  duplicateMealOption,
  moveMeal,
  removeIifymOption,
  removeMealOption,
  replacementQuantity,
  replacePortionFood,
  scaleFoodAlternatives,
} from "./model";
import "./editor.css";

const catalog = (foodData as { foods: Food[] }).foods;
const foodMap = new Map(catalog.map((food) => [food.id, food]));
const n = (value: number, digits = 1) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value);
const uid = (prefix: string) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
const objectKeys = new WeakMap<object, string>();
const objectKey = (value: object) => {
  const existing = objectKeys.get(value);
  if (existing) return existing;
  const key = uid("row");
  objectKeys.set(value, key);
  return key;
};
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
/** Meal-plan variant columns: minimum comfortable column and gutter.
 *  Measured in Chrome: a food row and meal header stay on one line with no
 *  horizontal overflow at 802px; 830 leaves ~16px slack over the rounded
 *  810px threshold. */
const COLUMN_MIN = 830;
const COLUMN_GAP = 24;
const MAX_COLUMNS = 3;

function FoodPicker({ onAdd }: { onAdd: (foods: Food[]) => void }) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const results = useMemo(
    () =>
      catalog
        .filter((food) =>
          food.name.toLowerCase().includes(query.trim().toLowerCase()),
        )
        .slice(0, 30),
    [query],
  );

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          setQuery("");
          setSelectedIds(new Set());
        }
      }}
    >
      <Popover.Trigger
        ref={setAnchor}
        className="cn-text-button cn-food-picker-trigger"
        aria-label="Add food"
        type="button"
      >
        <Plus size={14} /> Add food
      </Popover.Trigger>
      <Popover.Portal container={anchor?.closest<HTMLElement>(".coach-root")}>
        <Popover.Positioner
          className="cn-popover-positioner"
          side="bottom"
          align="start"
          sideOffset={6}
        >
          <Popover.Popup
            className="cn-popover cn-food-picker"
            aria-label="Add foods to meal"
            initialFocus={searchInputRef}
          >
            <div className="cn-food-picker-head">
              <div>
                <strong>Add foods</strong>
                <span>Select several foods, then add them together.</span>
              </div>
              <Popover.Close
                className="cn-remove v8-icon-button"
                data-size="sm"
                aria-label="Close food picker"
                type="button"
              >
                <X size={15} />
              </Popover.Close>
            </div>
            <div className="cn-search cn-food-picker-search">
              <Search size={15} />
              <SharedInput
                ref={searchInputRef}
                label="Search food database"
                placeholder="Search foods…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                size="sm"
              />
            </div>
            <fieldset className="cn-food-picker-list" aria-label="Food results">
              {results.map((food) => {
                const selected = selectedIds.has(food.id);
                return (
                  <button
                    className="cn-food-picker-row"
                    key={food.id}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${selected ? "Remove" : "Select"} ${food.name}`}
                    onClick={() => {
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (selected) next.delete(food.id);
                        else next.add(food.id);
                        return next;
                      });
                      requestAnimationFrame(() => {
                        searchInputRef.current?.focus();
                        searchInputRef.current?.select();
                      });
                    }}
                  >
                    <span>
                      <strong>{food.name}</strong>
                      <small>
                        {food.calories} kcal per {food.amount} {food.unit}
                      </small>
                    </span>
                    {selected ? <Check size={15} /> : <Plus size={15} />}
                  </button>
                );
              })}
              {!results.length && (
                <p className="cn-food-picker-empty">No matching foods.</p>
              )}
            </fieldset>
            <div className="cn-food-picker-actions">
              <span className="cn-food-picker-count" aria-live="polite">
                {selectedIds.size} selected
              </span>
              <button
                className="cn-text-button"
                type="button"
                onClick={() => setOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedIds.size}
                onClick={() => {
                  onAdd(
                    Array.from(selectedIds).flatMap((id) => {
                      const food = foodMap.get(id);
                      return food ? [food] : [];
                    }),
                  );
                  setOpen(false);
                }}
              >
                Add {selectedIds.size}{" "}
                {selectedIds.size === 1 ? "food" : "foods"}
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function FoodChoicePicker({
  food,
  quantity,
  triggerLabel,
  excludedIds,
  replaceFood,
  onSelect,
}: {
  food: Food;
  quantity: number;
  triggerLabel: "Add alternative" | "Swap food";
  excludedIds: string[];
  replaceFood: boolean;
  onSelect: (choice: Food, quantity: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);
  const results = catalog
    .filter(
      (item) =>
        (!excludedIds.includes(item.id) || selectedIds.has(item.id)) &&
        item.name.toLowerCase().includes(query.trim().toLowerCase()),
    )
    .slice(0, 25);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          setQuery("");
          setSelectedIds(new Set());
        }
      }}
    >
      <Popover.Trigger
        ref={setAnchor}
        className="cn-text-button"
        aria-label={triggerLabel}
        type="button"
      >
        <span className="cn-food-choice-label" aria-hidden="true">
          {triggerLabel}
        </span>
      </Popover.Trigger>
      <Popover.Portal container={anchor?.closest<HTMLElement>(".coach-root")}>
        <Popover.Positioner
          className="cn-popover-positioner"
          side="bottom"
          align="end"
          sideOffset={6}
        >
          <Popover.Popup
            className="cn-popover cn-swap-popover"
            aria-label={`${triggerLabel} for ${food.name}`}
            initialFocus={searchInputRef}
          >
            <div className="cn-food-picker-head">
              <div>
                <strong>{triggerLabel}</strong>
                <span>
                  {replaceFood
                    ? `Replace ${food.name}`
                    : `Alternative to ${food.name}`}
                </span>
              </div>
              <Popover.Close
                className="cn-remove v8-icon-button"
                data-size="sm"
                aria-label="Close food picker"
                type="button"
              >
                <X size={15} />
              </Popover.Close>
            </div>
            <div className="cn-search cn-swap-search">
              <Search size={14} />
              <SharedInput
                ref={searchInputRef}
                label="Search approved alternatives"
                placeholder="Search foods…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                size="sm"
              />
            </div>
            <ul className="cn-results" aria-label="Food alternatives">
              {results.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-label={`${selectedIds.has(item.id) ? "Selected" : triggerLabel}: ${item.name}`}
                    aria-pressed={selectedIds.has(item.id)}
                    onClick={() => {
                      if (selectedIds.has(item.id)) return;
                      setSelectedIds(
                        replaceFood
                          ? new Set([item.id])
                          : new Set([...selectedIds, item.id]),
                      );
                      const equivalent = replaceFood
                        ? replacementQuantity(food, quantity, item)
                        : alternativeQuantity(food, quantity, item);
                      onSelect(item, equivalent);
                      if (replaceFood) {
                        setOpen(false);
                        return;
                      }
                      requestAnimationFrame(() => {
                        searchInputRef.current?.focus();
                        searchInputRef.current?.select();
                      });
                    }}
                  >
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.calories} kcal per {item.amount} {item.unit}
                      </small>
                    </span>
                    {selectedIds.has(item.id) ? (
                      <Check size={14} />
                    ) : (
                      <Plus size={14} />
                    )}
                  </button>
                </li>
              ))}
              {!results.length && (
                <li className="cn-swap-empty">No matching foods.</li>
              )}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function CoachPlanDatePicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <SharedDatePicker
      label={label}
      value={value}
      onValueChange={onChange}
      size="md"
    />
  );
}
function TimePicker({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="cn-time">
      <SharedTimePicker
        label={label}
        hideLabel
        value={value}
        onValueChange={onChange}
        size="md"
        emptyLabel="Any time"
      />
    </div>
  );
}

function Schedule({
  schedule,
  variants,
  startDate,
  activeVariantId,
  onChange,
}: {
  schedule: VariantSchedule;
  variants: MealPlanVariant[];
  startDate?: string;
  activeVariantId: string;
  onChange: (v: VariantSchedule) => void;
}) {
  const fallback = variants[0]?.id ?? "";
  const weekdayKey = (index: number) =>
    (index + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
  const validId = (id?: string) =>
    id && variants.some((variant) => variant.id === id) ? id : fallback;
  const label = (id?: string) =>
    variants.find((variant) => variant.id === id)?.label || "Not assigned";
  const everydayId =
    schedule.mode === "manual"
      ? validId(schedule.selectedVariantId)
      : schedule.mode === "cycle"
        ? validId(schedule.steps[0]?.variantId)
        : schedule.mode === "weekly"
          ? validId(schedule.days[1])
          : validId(activeVariantId);
  const weeklyDays =
    schedule.mode === "weekly"
      ? schedule.days
      : Object.fromEntries(
          weekdays.map((_, index) => [weekdayKey(index), everydayId]),
        );
  const scheduled = schedule.mode === "weekly" || schedule.mode === "cycle";
  const MODES = [
    ["weekly", "Weekly"],
    ["cycle", "Cycle"],
  ] as const;
  const enableSchedule = () =>
    onChange({
      mode: "weekly",
      days: Object.fromEntries(
        weekdays.map((_, index) => [weekdayKey(index), validId(everydayId)]),
      ),
    });
  const disableSchedule = () => onChange({ mode: "flexible" });
  const setPattern = (mode: "weekly" | "cycle") => {
    if (schedule.mode === mode) return;
    if (mode === "weekly") {
      onChange({ mode: "weekly", days: weeklyDays });
      return;
    }
    const today = new Date();
    const anchorDate =
      startDate ||
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const second =
      variants.find((variant) => variant.id !== everydayId)?.id ?? everydayId;
    onChange({
      mode: "cycle",
      anchorDate,
      steps: [
        { variantId: everydayId, days: 1 },
        { variantId: second, days: 1 },
      ],
    });
  };

  const cycleDays =
    schedule.mode === "cycle"
      ? schedule.steps.reduce((total, step) => total + step.days, 0)
      : 0;
  return (
    <section className="cn-schedule">
      <div className="cn-section-title">
        <div>
          <h3>Variant schedule</h3>
          <p>Choose how options change over time.</p>
        </div>
        {variants.length > 1 && (
          <Toggle
            label="Use a schedule"
            checked={scheduled}
            onChange={(on) => (on ? enableSchedule() : disableSchedule())}
          />
        )}
      </div>
      {!scheduled ? (
        <div className="cn-schedule-enable-choice">
          <p>
            {variants.length === 1
              ? "One option applies every day. Add another option to use a schedule."
              : `Without a schedule, your client picks one of the ${variants.length} options each day.`}
          </p>
        </div>
      ) : (
        <div
          className="cn-option-tabs cn-schedule-modes v8-tabs__list"
          role="tablist"
          aria-label="Meal plan schedule type"
        >
          {MODES.map(([mode, modeLabel]) => (
            <button
              key={mode}
              id={`nutrition-schedule-${mode}`}
              type="button"
              className="v8-tabs__tab"
              role="tab"
              aria-selected={schedule.mode === mode}
              aria-controls="nutrition-schedule-configuration"
              tabIndex={schedule.mode === mode ? 0 : -1}
              onClick={() => setPattern(mode)}
              onKeyDown={(event) => {
                const order = MODES.map(([m]) => m);
                const at = order.indexOf(
                  schedule.mode as (typeof order)[number],
                );
                const target =
                  event.key === "ArrowRight"
                    ? order[(at + 1) % order.length]
                    : event.key === "ArrowLeft"
                      ? order[(at - 1 + order.length) % order.length]
                      : event.key === "Home"
                        ? order[0]
                        : event.key === "End"
                          ? order[order.length - 1]
                          : undefined;
                if (!target) return;
                event.preventDefault();
                setPattern(target);
                event.currentTarget.parentElement
                  ?.querySelector<HTMLButtonElement>(
                    `#nutrition-schedule-${target}`,
                  )
                  ?.focus();
              }}
            >
              {modeLabel}
            </button>
          ))}
        </div>
      )}
      {schedule.mode === "weekly" ? (
        <div
          id="nutrition-schedule-configuration"
          className="cn-week cn-week-custom"
          role="tabpanel"
          aria-labelledby="nutrition-schedule-weekly"
        >
          {weekdays.map((day, index) => (
            <div key={weekdayKey(index)} className="cn-weekday-select">
              <ThemedSelect
                label={day}
                value={validId(weeklyDays[weekdayKey(index)])}
                options={variants.map((variant) => ({
                  value: variant.id,
                  label: variant.label || "Untitled",
                }))}
                onValueChange={(value) =>
                  onChange({
                    mode: "weekly",
                    days: {
                      ...weeklyDays,
                      [weekdayKey(index)]: validId(value),
                    },
                  })
                }
                className="cn-weekday-select-trigger"
              />
            </div>
          ))}
        </div>
      ) : schedule.mode === "cycle" ? (
        <div
          id="nutrition-schedule-configuration"
          className="cn-cycle"
          role="tabpanel"
          aria-labelledby="nutrition-schedule-cycle"
        >
          <div className="cn-cycle-header">
            <CoachPlanDatePicker
              label="Cycle starts"
              value={schedule.anchorDate}
              onChange={(anchorDate) => onChange({ ...schedule, anchorDate })}
            />
            <button
              type="button"
              disabled={
                schedule.steps.length >= MAX_CYCLE_DAYS ||
                cycleDays >= MAX_CYCLE_DAYS
              }
              onClick={() =>
                onChange({
                  ...schedule,
                  steps: [...schedule.steps, { variantId: fallback, days: 1 }],
                })
              }
            >
              <Plus size={14} /> Add step
            </button>
          </div>
          <div className="cn-cycle-steps">
            {schedule.steps.map((step, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Cycle steps are positional and keep their inputs mounted when a variant changes.
              <div className="cn-cycle-step" key={index}>
                <b>Step {index + 1}</b>
                <ThemedSelect
                  label={`Step ${index + 1} plan option`}
                  value={validId(step.variantId)}
                  options={variants.map((variant) => ({
                    value: variant.id,
                    label: variant.label || "Untitled",
                  }))}
                  onValueChange={(value) =>
                    onChange({
                      ...schedule,
                      steps: schedule.steps.map((current, at) =>
                        at === index
                          ? {
                              ...current,
                              variantId: validId(value),
                            }
                          : current,
                      ),
                    })
                  }
                  className="cn-cycle-option-select"
                />
                <SharedInput
                  label={`Step ${index + 1} duration in days`}
                  type="number"
                  min="1"
                  max={Math.min(
                    28,
                    MAX_CYCLE_DAYS -
                      schedule.steps.reduce(
                        (sum, current, at) =>
                          at === index ? sum : sum + current.days,
                        0,
                      ),
                  )}
                  value={step.days}
                  size="sm"
                  onChange={(event) =>
                    onChange({
                      ...schedule,
                      steps: schedule.steps.map((current, at) =>
                        at === index
                          ? {
                              ...current,
                              days: Math.max(
                                1,
                                Number(event.target.value) || 1,
                              ),
                            }
                          : current,
                      ),
                    })
                  }
                />
                <span>days</span>
                <button
                  type="button"
                  aria-label={`Remove step ${index + 1}`}
                  disabled={schedule.steps.length === 1}
                  onClick={() =>
                    onChange({
                      ...schedule,
                      steps: schedule.steps.filter((_, at) => at !== index),
                    })
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {scheduled && (
        <p className="cn-schedule-note">
          {schedule.mode === "weekly"
            ? "Each weekday has its own plan assignment."
            : schedule.mode === "cycle"
              ? `Repeats every ${cycleDays} ${cycleDays === 1 ? "day" : "days"} · ${schedule.steps.map((step) => `${label(validId(step.variantId))} for ${step.days} ${step.days === 1 ? "day" : "days"}`).join(" → ")}`
              : ""}
        </p>
      )}
    </section>
  );
}

function Overview({ variants }: { variants: MealPlanVariant[] }) {
  return (
    <section className="cn-overview">
      <div className="cn-overview-title">
        <h3>Plan overview</h3>
        <span>
          {variants.length} {variants.length === 1 ? "option" : "options"}
        </span>
      </div>
      <div className="cn-overview-head">
        <span>Option</span>
        <span>Calories</span>
        <span>Macros</span>
        <span>Macro distribution</span>
      </div>
      {variants.map((v) => {
        const t = calculateVariantNutrients(v, foodMap);
        const s = macroEnergyShares(t);
        return (
          <div className="cn-overview-row" key={v.id}>
            <span className="cn-overview-option">
              {v.label || "Untitled"}
              <small>
                {v.meals.length} {v.meals.length === 1 ? "meal" : "meals"}
              </small>
            </span>
            <b>
              {n(t.calories, 0)} <small>kcal</small>
            </b>
            <dl className="cn-overview-macros">
              <div>
                <dt>Protein</dt>
                <dd>
                  {n(t.protein)} <span>g</span>
                </dd>
              </div>
              <div>
                <dt>Carbs</dt>
                <dd>
                  {n(t.carbs)} <span>g</span>
                </dd>
              </div>
              <div>
                <dt>Fat</dt>
                <dd>
                  {n(t.fat)} <span>g</span>
                </dd>
              </div>
            </dl>
            <div className="cn-energy">
              <svg
                viewBox="0 0 56 56"
                role="img"
                aria-label={`Macro energy: protein ${n(s.protein * 100, 0)}%, carbs ${n(s.carbs * 100, 0)}%, fat ${n(s.fat * 100, 0)}%`}
              >
                <circle className="cn-ring-track" cx="28" cy="28" r="22" />
                {(
                  [
                    ["protein", s.protein],
                    ["carbs", s.carbs],
                    ["fat", s.fat],
                  ] as const
                ).reduce<React.ReactNode[]>(
                  (nodes, [key, share], index, array) => {
                    const before = array
                      .slice(0, index)
                      .reduce((sum, item) => sum + item[1], 0);
                    if (share > 0)
                      nodes.push(
                        <circle
                          key={key}
                          className={`cn-ring-${key}`}
                          cx="28"
                          cy="28"
                          r="22"
                          pathLength="100"
                          strokeDasharray={`${Math.max(0, share * 100 - 0.8)} ${100 - Math.max(0, share * 100 - 0.8)}`}
                          strokeDashoffset={-before * 100}
                          transform="rotate(-90 28 28)"
                        />,
                      );
                    return nodes;
                  },
                  [],
                )}
              </svg>
              <div className="cn-energy-key">
                <span>P {n(s.protein * 100, 0)}%</span>
                <span>C {n(s.carbs * 100, 0)}%</span>
                <span>F {n(s.fat * 100, 0)}%</span>
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function MealEditor({
  meal,
  index,
  count,
  reusable,
  onChange,
  onRemove,
  onSave,
  onDuplicate,
  onMove,
}: {
  meal: Meal;
  index: number;
  count: number;
  reusable: MealPlan["reusableMeals"];
  onChange: (m: Meal) => void;
  onRemove: () => void;
  onSave: () => void;
  onDuplicate: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const dragControls = useDragControls();
  const total = calculateMealNutrients(meal, foodMap);
  const patchPortion = (at: number, patch: Partial<FoodPortion>) =>
    onChange({
      ...meal,
      portions: meal.portions.map((p, i) =>
        i === at ? { ...p, ...patch } : p,
      ),
    });
  return (
    <Reorder.Item
      as="fieldset"
      value={meal.id}
      dragListener={false}
      dragControls={dragControls}
      className="cn-meal"
      data-meal-id={meal.id}
      aria-label={`${meal.label || "Meal"} contents`}
      whileDrag={{ scale: 1.015, zIndex: 30 }}
    >
      <header>
        <button
          className="cn-meal-drag"
          type="button"
          aria-label={`Drag ${meal.label} to reorder`}
          title="Drag to reorder meals"
          style={{ touchAction: "none" }}
          onPointerDown={(event) => dragControls.start(event)}
        >
          <GripVertical size={14} />
        </button>
        <span className="cn-meal-number">
          {String(index + 1).padStart(2, "0")}
        </span>
        <SharedInput
          label="Meal name"
          hideLabel
          value={meal.label}
          onChange={(e) => onChange({ ...meal, label: e.target.value })}
        />
        <TimePicker
          label="Time"
          aria-label={`Time for ${meal.label || "meal"}`}
          value={meal.time}
          onChange={(time) => onChange({ ...meal, time })}
        />
        <div className="cn-actions">
          <IconButton
            label={`Move ${meal.label} up`}
            title="Move meal up"
            size="sm"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp size={14} />
          </IconButton>
          <IconButton
            label={`Move ${meal.label} down`}
            title="Move meal down"
            size="sm"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown size={14} />
          </IconButton>
          <IconButton
            label={`Save ${meal.label} to saved meals`}
            title="Save meal"
            size="sm"
            onClick={onSave}
          >
            <Archive size={15} />
          </IconButton>
          <IconButton
            label={`Duplicate ${meal.label}`}
            title="Duplicate meal"
            size="sm"
            onClick={onDuplicate}
          >
            <Copy size={15} />
          </IconButton>
          <IconButton
            label={`Delete ${meal.label}`}
            title="Delete meal"
            size="sm"
            onClick={onRemove}
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
      </header>
      <div className="cn-foods">
        {meal.portions.map((portion, i) => {
          const food = foodMap.get(portion.foodId);
          if (!food) return null;
          const nutrients = calculatePortionNutrients(food, portion.quantity);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: duplicate catalog foods are valid portions and have no persistent identifier.
            <div className="cn-food" key={`${portion.foodId}-${i}`}>
              <div className="cn-food-main">
                <strong>{food.name}</strong>
              </div>
              <SharedInput
                label={`${food.name} quantity`}
                hideLabel
                type="number"
                min="0"
                step="any"
                value={portion.quantity}
                size="sm"
                onChange={(e) =>
                  patchPortion(
                    i,
                    scaleFoodAlternatives(
                      portion,
                      Number(e.target.value) || 0,
                      foodMap,
                    ),
                  )
                }
              />
              <span>{food.unit}</span>
              <span className="cn-food-metrics">
                <b>{n(nutrients.calories, 0)} kcal</b>
                <span>P {n(nutrients.protein)} g</span>
                <span>C {n(nutrients.carbs)} g</span>
                <span>F {n(nutrients.fat)} g</span>
              </span>
              <div className="cn-food-actions">
                <FoodChoicePicker
                  food={food}
                  quantity={portion.quantity}
                  triggerLabel="Add alternative"
                  replaceFood={false}
                  excludedIds={[
                    food.id,
                    ...(portion.swaps ?? []).map((swap) => swap.foodId),
                  ]}
                  onSelect={(choice, quantity) =>
                    patchPortion(
                      i,
                      addFoodAlternative(portion, choice.id, quantity),
                    )
                  }
                />
                <FoodChoicePicker
                  food={food}
                  quantity={portion.quantity}
                  triggerLabel="Swap food"
                  replaceFood
                  excludedIds={[food.id]}
                  onSelect={(choice) =>
                    patchPortion(i, replacePortionFood(portion, food, choice))
                  }
                />
              </div>
              <IconButton
                className="cn-remove"
                label={`Remove ${food.name}`}
                size="sm"
                onClick={() =>
                  onChange({
                    ...meal,
                    portions: meal.portions.filter((_, j) => i !== j),
                  })
                }
              >
                <X size={14} />
              </IconButton>
              {portion.swaps?.map((swap, j) => {
                const alt = foodMap.get(swap.foodId);
                if (!alt) return null;
                const st = calculatePortionNutrients(alt, swap.quantity);
                return (
                  // biome-ignore lint/suspicious/noArrayIndexKey: duplicate swap foods are valid and swaps have no persistent identifier.
                  <div className="cn-swap" key={`${swap.foodId}-${j}`}>
                    <span>Or&nbsp; {alt.name}</span>
                    <SharedInput
                      label={`${alt.name} equivalent portion`}
                      hideLabel
                      type="number"
                      min="0"
                      step="1"
                      value={Math.round(swap.quantity)}
                      size="sm"
                      onChange={(e) =>
                        patchPortion(i, {
                          swaps: portion.swaps?.map((s, k) =>
                            k === j
                              ? {
                                  ...s,
                                  quantity: Math.max(
                                    0,
                                    Math.round(Number(e.target.value) || 0),
                                  ),
                                }
                              : s,
                          ),
                        })
                      }
                    />
                    <span>{alt.unit}</span>
                    <small className="cn-swap-metrics">
                      <b>{n(st.calories, 0)} kcal</b>
                      <span>P {n(st.protein)} g</span>
                      <span>C {n(st.carbs)} g</span>
                      <span>F {n(st.fat)} g</span>
                    </small>
                    <IconButton
                      className="cn-remove"
                      label={`Remove ${alt.name} alternative`}
                      size="sm"
                      onClick={() =>
                        patchPortion(i, {
                          swaps: portion.swaps?.filter((_, k) => k !== j),
                        })
                      }
                    >
                      <X size={13} />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          );
        })}
        {!meal.portions.length && (
          <p className="cn-empty">
            No foods yet. Add an item to build this meal.
          </p>
        )}
      </div>
      <div className="cn-meal-footer">
        <div className="cn-meal-tools">
          <FoodPicker
            onAdd={(foods) =>
              onChange({
                ...meal,
                portions: [
                  ...meal.portions,
                  ...foods.map((food) => ({
                    foodId: food.id,
                    quantity: food.amount,
                  })),
                ],
              })
            }
          />
          {reusable.length > 0 && (
            <div className="cn-load">
              <span>Use saved meal</span>
              <ThemedSelect
                label="Saved meal"
                value=""
                options={[
                  { value: "", label: "Select…", disabled: true },
                  ...reusable.map((meal) => ({
                    value: meal.id,
                    label: meal.name,
                  })),
                ]}
                onValueChange={(value) => {
                  const saved = reusable.find((meal) => meal.id === value);
                  if (saved)
                    onChange({
                      ...meal,
                      portions: saved.meal.portions.map((p) => ({
                        ...p,
                        swaps: p.swaps?.map((s) => ({ ...s })),
                      })),
                    });
                }}
                className="cn-load-select"
              />
            </div>
          )}
        </div>
        <footer>
          <span>Meal total</span>
          <strong>{n(total.calories, 0)} kcal</strong>
          <span>
            P {n(total.protein)} g · C {n(total.carbs)} g · F {n(total.fat)} g
          </span>
        </footer>
      </div>
    </Reorder.Item>
  );
}

export function NutritionEditor({
  value,
  onChange,
  singleVariant,
}: {
  value: MealPlan;
  onChange: (value: MealPlan) => void;
  /** Temporary plans: one day plan for the whole range — hide the variant
   * tabs, variant tools and the schedule. */
  singleVariant?: boolean;
}) {
  const [libraryOpen, setLibraryOpen] = useState(false);

  const [libraryQuery, setLibraryQuery] = useState("");
  const [deletedSaved, setDeletedSaved] = useState<{
    meal: ReusableMeal;
    index: number;
  } | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const [editorWidth, setEditorWidth] = useState(0);
  /** First option index shown by the side-by-side sliding window. */
  const [windowStart, setWindowStart] = useState(0);
  const columnCapacity = Math.max(
    1,
    Math.min(
      MAX_COLUMNS,
      Math.floor((editorWidth + COLUMN_GAP) / (COLUMN_MIN + COLUMN_GAP)),
    ),
  );
  const columnCount = singleVariant
    ? 1
    : Math.max(1, Math.min(MAX_COLUMNS, value.variants.length, columnCapacity));
  const multi = !singleVariant && columnCount > 1;

  useLayoutEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const update = () => setEditorWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const active =
    value.variants.find((v) => v.id === value.activeVariantId) ??
    value.variants[0];
  const start = mealWindowStart(
    windowStart,
    value.variants.length,
    columnCount,
  );
  const maxWindowStart = Math.max(0, value.variants.length - columnCount);
  const displayed = useMemo(
    () =>
      multi
        ? value.variants
            .slice(start, start + columnCount)
            .map((variant) => variant.id)
        : [],
    [columnCount, multi, start, value.variants],
  );
  if (!active)
    return (
      <div className="cn-editor">
        <button
          type="button"
          onClick={() => {
            const v: MealPlanVariant = {
              id: uid("variant"),
              label: "Option 1",
              meals: [],
            };
            onChange({
              ...value,
              variants: [v],
              activeVariantId: v.id,
              schedule: { mode: "manual", selectedVariantId: v.id },
            });
          }}
        >
          Add first option
        </button>
      </div>
    );
  const updateVariant = (
    id: string,
    updater: (v: MealPlanVariant) => MealPlanVariant,
  ) =>
    onChange({
      ...value,
      variants: value.variants.map((v) => (v.id === id ? updater(v) : v)),
    });
  const renameOption = (id: string, label: string) =>
    onChange({
      ...value,
      variants: value.variants.map((v) => (v.id === id ? { ...v, label } : v)),
    });
  const columnCountFor = (variantCount: number) =>
    Math.max(1, Math.min(MAX_COLUMNS, variantCount, columnCapacity));
  const removeOption = (id: string) => {
    const next = removeMealOption(value, id);
    onChange(next);
    const activeIndex = next.variants.findIndex(
      (variant) => variant.id === next.activeVariantId,
    );
    setWindowStart((prev) =>
      mealWindowStart(
        prev,
        next.variants.length,
        columnCountFor(next.variants.length),
        activeIndex >= 0 ? activeIndex : undefined,
      ),
    );
  };
  const activateOption = (variantId: string, focusIndex: number) => {
    setWindowStart((prev) =>
      mealWindowStart(prev, value.variants.length, columnCount, focusIndex),
    );
    if (variantId !== active.id)
      onChange({ ...value, activeVariantId: variantId });
  };
  const moveWindow = (nextStart: number) =>
    setWindowStart(
      mealWindowStart(nextStart, value.variants.length, columnCount),
    );
  const onOptionKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let target: number | undefined;
    if (event.key === "ArrowRight")
      target = (index + 1) % value.variants.length;
    else if (event.key === "ArrowLeft")
      target = (index - 1 + value.variants.length) % value.variants.length;
    else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = value.variants.length - 1;
    if (target === undefined) return;
    event.preventDefault();
    activateOption(value.variants[target].id, target);
    const buttons =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        "[role=tab]",
      );
    buttons?.[target]?.focus();
  };
  const duplicateOption = (id = active.id) => {
    const next = duplicateMealOption(value, id);
    onChange(next);
    if (!multi) return;
    const nextColumns = columnCountFor(next.variants.length);
    setWindowStart((prev) =>
      mealWindowStart(
        prev,
        next.variants.length,
        nextColumns,
        next.variants.length - 1,
      ),
    );
  };
  const addOption = () => {
    const v: MealPlanVariant = {
      id: uid("variant"),
      label: `Option ${value.variants.length + 1}`,
      meals: [],
    };
    const next = { ...value, variants: [...value.variants, v] };
    onChange({ ...next, activeVariantId: v.id });
    if (!multi) return;
    const nextColumns = columnCountFor(next.variants.length);
    setWindowStart((prev) =>
      mealWindowStart(
        prev,
        next.variants.length,
        nextColumns,
        next.variants.length - 1,
      ),
    );
  };
  const saveMeal = (meal: Meal) => {
    onChange({
      ...value,
      reusableMeals: [...value.reusableMeals, createReusableMeal(meal)],
    });
    setLibraryOpen(true);
    setDeletedSaved(null);
  };
  const filteredSaved = value.reusableMeals.filter((saved) => {
    const query = libraryQuery.trim().toLowerCase();
    return (
      !query ||
      saved.name.toLowerCase().includes(query) ||
      saved.meal.portions.some((portion) => {
        const food = foodMap.get(portion.foodId);
        return (
          food?.name.toLowerCase().includes(query) ||
          portion.swaps?.some((swap) =>
            foodMap.get(swap.foodId)?.name.toLowerCase().includes(query),
          )
        );
      })
    );
  });
  const updateSaved = (
    id: string,
    update: (saved: ReusableMeal) => ReusableMeal,
  ) =>
    onChange({
      ...value,
      reusableMeals: value.reusableMeals.map((saved) =>
        saved.id === id ? update(saved) : saved,
      ),
    });
  const duplicateSaved = (saved: ReusableMeal) => {
    const base = `${saved.name} (copy)`;
    let name = base;
    let suffix = 2;
    while (value.reusableMeals.some((item) => item.name === name))
      name = `${base} ${suffix++}`;
    const duplicate = createReusableMeal(saved.meal, name);
    duplicate.meal.label = name;
    onChange({ ...value, reusableMeals: [...value.reusableMeals, duplicate] });
  };
  const deleteSaved = (saved: ReusableMeal) => {
    const index = value.reusableMeals.findIndex((item) => item.id === saved.id);
    setDeletedSaved({ meal: saved, index });
    onChange({
      ...value,
      reusableMeals: value.reusableMeals.filter((item) => item.id !== saved.id),
    });
  };
  const undoSavedDelete = () => {
    if (!deletedSaved) return;
    const reusableMeals = [...value.reusableMeals];
    reusableMeals.splice(
      Math.min(deletedSaved.index, reusableMeals.length),
      0,
      deletedSaved.meal,
    );
    onChange({ ...value, reusableMeals });
    setDeletedSaved(null);
  };
  return (
    <div
      className="cn-editor"
      data-cols={columnCount}
      data-columns={multi ? "" : undefined}
      ref={editorRef}
    >
      <Overview variants={value.variants} />
      {!singleVariant && (
        <Schedule
          schedule={value.schedule}
          variants={value.variants}
          startDate={value.startDate}
          activeVariantId={active.id}
          onChange={(schedule) => onChange({ ...value, schedule })}
        />
      )}
      {!multi && (
        <div className="cn-options">
          {!singleVariant && (
            <div
              className="cn-option-tabs v8-tabs__list"
              role="tablist"
              aria-label="Nutrition options"
            >
              {value.variants.map((v) => (
                <button
                  className="v8-tabs__tab"
                  role="tab"
                  tabIndex={v.id === active.id ? 0 : -1}
                  onKeyDown={(event) => {
                    const delta =
                      event.key === "ArrowRight"
                        ? 1
                        : event.key === "ArrowLeft"
                          ? -1
                          : 0;
                    const at = value.variants.findIndex(
                      (item) => item.id === v.id,
                    );
                    const target =
                      event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? value.variants.length - 1
                          : delta
                            ? (at + delta + value.variants.length) %
                              value.variants.length
                            : undefined;
                    if (target === undefined) return;
                    event.preventDefault();
                    onChange({
                      ...value,
                      activeVariantId: value.variants[target].id,
                    });
                    const buttons =
                      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
                        "[role=tab]",
                      );
                    buttons?.[target]?.focus();
                  }}
                  aria-selected={v.id === active.id}
                  key={v.id}
                  type="button"
                  onClick={() => onChange({ ...value, activeVariantId: v.id })}
                >
                  {v.label || "Untitled"}
                </button>
              ))}
              <button
                type="button"
                className="v8-button"
                data-variant="ghost"
                data-size="sm"
                onClick={addOption}
              >
                <Plus size={14} /> Add option
              </button>
            </div>
          )}
          <div className="cn-option-tools" hidden={singleVariant}>
            <SharedInput
              label="Option label"
              value={active.label}
              onChange={(e) => renameOption(active.id, e.target.value)}
            />
            <button type="button" onClick={() => duplicateOption()}>
              <Copy size={14} /> Duplicate option
            </button>
            <button
              type="button"
              disabled={value.variants.length <= 1}
              onClick={() => removeOption(active.id)}
            >
              <Trash2 size={14} /> Delete option
            </button>
          </div>
        </div>
      )}
      <section className="cn-library">
        <div className="cn-library-head">
          <button
            type="button"
            aria-expanded={libraryOpen}
            onClick={() => setLibraryOpen(!libraryOpen)}
          >
            <BookOpen size={15} /> Saved meals{" "}
            <span>{value.reusableMeals.length}</span>
          </button>
          {deletedSaved && (
            <button type="button" className="cn-undo" onClick={undoSavedDelete}>
              <Undo2 size={14} /> Undo delete
            </button>
          )}
        </div>
        {libraryOpen && (
          <div className="cn-library-body">
            <div className="cn-library-search">
              <SharedInput
                label="Search saved meals or foods"
                value={libraryQuery}
                onChange={(e) => setLibraryQuery(e.target.value)}
                placeholder="Search meals or foods…"
                size="sm"
              />
            </div>
            {!filteredSaved.length ? (
              <p>
                {value.reusableMeals.length
                  ? "No matching saved meals."
                  : "No saved meals yet. Use Save on a meal to add it here."}
              </p>
            ) : (
              filteredSaved.map((saved) => {
                const total = calculateMealNutrients(saved.meal, foodMap);
                return (
                  <article className="cn-saved-row" key={saved.id}>
                    <div className="cn-saved-title">
                      <SharedInput
                        label="Saved meal name"
                        value={saved.name}
                        size="sm"
                        onChange={(e) =>
                          updateSaved(saved.id, (current) => ({
                            ...current,
                            name: e.target.value,
                            meal: { ...current.meal, label: e.target.value },
                          }))
                        }
                      />
                      <span>
                        {saved.meal.portions.length} foods ·{" "}
                        {n(total.calories, 0)} kcal · P {n(total.protein)} g · C{" "}
                        {n(total.carbs)} g · F {n(total.fat)} g
                      </span>
                    </div>
                    <div className="cn-saved-foods">
                      {saved.meal.portions.map((portion, index) => {
                        const food = foodMap.get(portion.foodId);
                        if (!food) return null;
                        const part = calculatePortionNutrients(
                          food,
                          portion.quantity,
                        );
                        return (
                          // biome-ignore lint/suspicious/noArrayIndexKey: identical foods can be separate saved portions and have no stored IDs.
                          <span key={`${portion.foodId}-${index}`}>
                            {food.name} · {n(portion.quantity)} {food.unit} ·{" "}
                            {n(part.calories, 0)} kcal
                            {portion.swaps?.map((swap) => {
                              const alternative = foodMap.get(swap.foodId);
                              if (!alternative) return null;
                              const nutrients = calculatePortionNutrients(
                                alternative,
                                swap.quantity,
                              );
                              return (
                                <span
                                  className="cn-saved-swap"
                                  key={objectKey(swap)}
                                >
                                  Or {alternative.name} ·{" "}
                                  {n(Math.round(swap.quantity))}{" "}
                                  {alternative.unit} ·{" "}
                                  {n(nutrients.calories, 0)} kcal · P{" "}
                                  {n(nutrients.protein)} · C{" "}
                                  {n(nutrients.carbs)} · F {n(nutrients.fat)}
                                </span>
                              );
                            })}
                          </span>
                        );
                      })}
                    </div>
                    <div className="cn-saved-actions">
                      <button
                        type="button"
                        onClick={() => duplicateSaved(saved)}
                      >
                        <Copy size={13} /> Duplicate
                      </button>
                      <button type="button" onClick={() => deleteSaved(saved)}>
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}
      </section>
      {multi && (
        <div className="cn-options cn-options-window">
          <div
            className="cn-option-tabs cn-option-strip v8-tabs__list"
            role="tablist"
            aria-label="Nutrition options"
          >
            <IconButton
              label="Show previous option"
              size="sm"
              disabled={start <= 0}
              onClick={() => moveWindow(start - 1)}
            >
              <ChevronLeft size={15} />
            </IconButton>
            {value.variants.map((variant, index) => {
              const visible = index >= start && index < start + columnCount;
              return (
                <button
                  className="v8-tabs__tab"
                  role="tab"
                  tabIndex={variant.id === active.id ? 0 : -1}
                  aria-selected={variant.id === active.id}
                  data-visible={visible ? "true" : undefined}
                  key={variant.id}
                  type="button"
                  onKeyDown={(event) => onOptionKeyDown(event, index)}
                  onClick={() => activateOption(variant.id, index)}
                >
                  {variant.label || "Untitled"}
                </button>
              );
            })}
            <IconButton
              label="Show next option"
              size="sm"
              disabled={start >= maxWindowStart}
              onClick={() => moveWindow(start + 1)}
            >
              <ChevronRight size={15} />
            </IconButton>
            <button
              type="button"
              className="v8-button"
              data-variant="ghost"
              data-size="sm"
              onClick={addOption}
            >
              <Plus size={14} /> Add option
            </button>
          </div>
        </div>
      )}
      {multi ? (
        <div
          className="cn-columns"
          style={{
            gridTemplateColumns: `repeat(${String(columnCount)}, minmax(0, 1fr))`,
          }}
        >
          {displayed.map((id, index) => {
            const variant = value.variants.find((item) => item.id === id);
            if (!variant) return null;
            return (
              <section
                className="cn-column"
                key={variant.id}
                aria-label={`${variant.label || "Untitled"} option`}
                data-active={variant.id === active.id ? "true" : undefined}
                onFocusCapture={() => activateOption(variant.id, start + index)}
              >
                <header className="cn-column-head">
                  <SharedInput
                    label="Option label"
                    hideLabel
                    size="sm"
                    className="cn-column-label"
                    value={variant.label}
                    onChange={(event) =>
                      renameOption(variant.id, event.target.value)
                    }
                  />
                  <div className="cn-column-tools">
                    <IconButton
                      label={`Duplicate ${variant.label || "option"}`}
                      size="sm"
                      onClick={() => duplicateOption(variant.id)}
                    >
                      <Copy size={14} />
                    </IconButton>
                    <IconButton
                      label={`Delete ${variant.label || "option"}`}
                      size="sm"
                      disabled={value.variants.length <= 1}
                      onClick={() => removeOption(variant.id)}
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </header>
                <VariantMeals
                  variant={variant}
                  reusable={value.reusableMeals}
                  onUpdate={(updater) => updateVariant(variant.id, updater)}
                  onSaveMeal={saveMeal}
                />
              </section>
            );
          })}
        </div>
      ) : (
        <VariantMeals
          variant={active}
          reusable={value.reusableMeals}
          onUpdate={(updater) => updateVariant(active.id, updater)}
          onSaveMeal={saveMeal}
        />
      )}
    </div>
  );
}

/** One variant's reorderable meal list. Shared by the single-column editor and
 *  each side-by-side column so reorder, undo, add and save behave identically. */
function VariantMeals({
  variant,
  reusable,
  onUpdate,
  onSaveMeal,
}: {
  variant: MealPlanVariant;
  reusable: MealPlan["reusableMeals"];
  onUpdate: (updater: (variant: MealPlanVariant) => MealPlanVariant) => void;
  onSaveMeal: (meal: Meal) => void;
}) {
  return (
    <Reorder.Group
      axis="y"
      className="cn-meal-list"
      values={variant.meals.map((item) => item.id)}
      onReorder={(ids) =>
        onUpdate((current) => ({
          ...current,
          meals: ids.map(
            (id) => current.meals.find((meal) => meal.id === id) as Meal,
          ),
        }))
      }
    >
      {variant.meals.map((meal, index) => (
        <MealEditor
          key={meal.id}
          meal={meal}
          index={index}
          count={variant.meals.length}
          reusable={reusable}
          onChange={(next) =>
            onUpdate((current) => ({
              ...current,
              meals: current.meals.map((item) =>
                item.id === meal.id ? next : item,
              ),
            }))
          }
          onRemove={() =>
            onUpdate((current) => ({
              ...current,
              meals: current.meals.filter((item) => item.id !== meal.id),
            }))
          }
          onSave={() => onSaveMeal(meal)}
          onDuplicate={() =>
            onUpdate((current) => ({
              ...current,
              meals: [
                ...current.meals.slice(0, index + 1),
                cloneMeal(meal),
                ...current.meals.slice(index + 1),
              ],
            }))
          }
          onMove={(direction) =>
            onUpdate((current) => moveMeal(current, meal.id, index + direction))
          }
        />
      ))}
      <button
        className="cn-add-meal"
        type="button"
        onClick={() => onUpdate((current) => addMealToVariant(current))}
      >
        <Plus size={16} /> Add meal
      </button>
    </Reorder.Group>
  );
}

function emptyTargets(style: MealTargets["style"]): MealTargets {
  return { style };
}
function TargetField({
  name,
  value,
  onChange,
}: {
  name: string;
  value?: TargetValue;
  onChange: (value: TargetValue | undefined) => void;
}) {
  const kind = value?.kind ?? "fixed";
  return (
    <div className="cn-target-field">
      <strong>{name}</strong>
      <ThemedSelect
        label={`${name} target type`}
        value={kind}
        options={[
          { value: "fixed", label: "Fixed" },
          { value: "range", label: "Range" },
          { value: "minimum", label: "Minimum" },
        ]}
        onValueChange={(value) => {
          const k: TargetValue["kind"] =
            value === "range" || value === "minimum" ? value : "fixed";
          onChange(
            k === "range" ? { kind: k, min: 0, max: 0 } : { kind: k, value: 0 },
          );
        }}
        className="cn-target-type-select"
      />
      {kind === "range" ? (
        <>
          <SharedInput
            label={`${name} minimum`}
            type="number"
            min="0"
            value={value?.kind === "range" ? value.min : 0}
            size="sm"
            onChange={(e) =>
              onChange({
                kind: "range",
                min: Number(e.target.value) || 0,
                max: value?.kind === "range" ? value.max : 0,
              })
            }
          />
          <span>to</span>
          <SharedInput
            label={`${name} maximum`}
            type="number"
            min="0"
            value={value?.kind === "range" ? value.max : 0}
            size="sm"
            onChange={(e) =>
              onChange({
                kind: "range",
                min: value?.kind === "range" ? value.min : 0,
                max: Number(e.target.value) || 0,
              })
            }
          />
        </>
      ) : (
        <SharedInput
          label={`${name} ${kind} value`}
          type="number"
          min="0"
          value={value?.kind !== "range" ? (value?.value ?? 0) : 0}
          size="sm"
          onChange={(e) =>
            onChange({ kind, value: Number(e.target.value) || 0 })
          }
        />
      )}
    </div>
  );
}
function OptionTargets({
  option,
  onChange,
  onRemove,
  onDuplicate,
}: {
  option: IifymOption;
  onChange: (v: IifymOption) => void;
  onRemove?: () => void;
  onDuplicate?: () => void;
}) {
  const targets = option.targets;
  const keys =
    targets.style === "calories"
      ? (["calories"] as const)
      : (["protein", "carbs", "fat"] as const);
  return (
    <section className="cn-target-option">
      <header>
        <SharedInput
          label="Target option name"
          value={option.label}
          size="sm"
          onChange={(e) => onChange({ ...option, label: e.target.value })}
        />
        {onDuplicate && (
          <button type="button" title="Duplicate option" onClick={onDuplicate}>
            <Copy size={14} />
          </button>
        )}
        {onRemove && (
          <button type="button" title="Delete option" onClick={onRemove}>
            <Trash2 size={14} />
          </button>
        )}
      </header>
      <div className="cn-target-style">
        <span>Targets in</span>
        <button
          type="button"
          aria-pressed={targets.style === "calories"}
          onClick={() =>
            onChange({ ...option, targets: emptyTargets("calories") })
          }
        >
          Calories
        </button>
        <button
          type="button"
          aria-pressed={targets.style === "macros"}
          onClick={() =>
            onChange({ ...option, targets: emptyTargets("macros") })
          }
        >
          Macros
        </button>
      </div>
      {keys.map((key) => (
        <TargetField
          key={key}
          name={
            key === "calories"
              ? "Calories"
              : key[0].toUpperCase() + key.slice(1)
          }
          value={targets[key]}
          onChange={(next) =>
            onChange({ ...option, targets: { ...targets, [key]: next } })
          }
        />
      ))}
    </section>
  );
}
export function IifymEditor({
  value,
  onChange,
  singleVariant,
}: {
  value: IifymPlan;
  onChange: (value: IifymPlan) => void;
  /** Temporary plans: one option for the whole range. */
  singleVariant?: boolean;
}) {
  const updateOption = (id: string, next: IifymOption) =>
    onChange({
      ...value,
      options: value.options.map((o) => (o.id === id ? next : o)),
    });
  const add = () => {
    const option: IifymOption = {
      id: uid("target"),
      label: `Option ${value.options.length + 1}`,
      targets: emptyTargets("calories"),
    };
    let schedule = value.schedule;
    if (!value.options.length && schedule.mode === "manual")
      schedule = { mode: "manual", selectedVariantId: option.id };
    onChange({ ...value, options: [...value.options, option], schedule });
  };
  const remove = (id: string) => onChange(removeIifymOption(value, id));
  return (
    <div className="cn-editor cn-iifym">
      {!singleVariant && (
        <Schedule
          schedule={value.schedule}
          startDate={value.startDate}
          activeVariantId={
            value.schedule.mode === "manual"
              ? value.schedule.selectedVariantId
              : value.schedule.mode === "cycle"
                ? (value.schedule.steps[0]?.variantId ??
                  value.options[0]?.id ??
                  "")
                : value.schedule.mode === "weekly"
                  ? (value.schedule.days[1] ?? value.options[0]?.id ?? "")
                  : (value.options[0]?.id ?? "")
          }
          variants={value.options.map((o) => ({
            id: o.id,
            label: o.label,
            meals: [],
          }))}
          onChange={(schedule) => onChange({ ...value, schedule })}
        />
      )}
      <div className="cn-iifym-head">
        <h3>Daily target options</h3>
        {!singleVariant && (
          <button type="button" onClick={add}>
            <Plus size={14} /> Add option
          </button>
        )}
      </div>
      <p>
        Each option gives the client a distinct nutrition target for the
        assigned day.
      </p>
      <div className="cn-target-options">
        {value.options.map((option) => (
          <OptionTargets
            key={option.id}
            option={option}
            onChange={(next) => updateOption(option.id, next)}
            onDuplicate={
              singleVariant
                ? undefined
                : () => onChange(duplicateIifymOption(value, option.id))
            }
            onRemove={singleVariant ? undefined : () => remove(option.id)}
          />
        ))}
      </div>
    </div>
  );
}

function scheduleInstruction(
  schedule: VariantSchedule,
  options: Array<{ id: string; label: string }>,
) {
  const label = (id?: string) =>
    options.find((option) => option.id === id)?.label || "Not assigned";
  if (schedule.mode === "flexible")
    return "The client picks an option each day.";
  if (schedule.mode === "manual")
    return `Every day: ${label(schedule.selectedVariantId)}`;
  if (schedule.mode === "weekly")
    return weekdays
      .map(
        (day, index) =>
          `${day}: ${label(schedule.days[(index + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7])}`,
      )
      .join(" · ");
  return `Starting ${schedule.anchorDate}, repeat ${schedule.steps.map((step) => `${label(step.variantId)} for ${step.days} ${step.days === 1 ? "day" : "days"}`).join(" then ")}.`;
}

export function NutritionPlanPreview({
  value,
  variantId,
  clientName,
  allOptions = false,
}: {
  value: MealPlan;
  variantId?: string;
  clientName?: string;
  allOptions?: boolean;
}) {
  const selectedVariant =
    value.variants.find(
      (item) => item.id === (variantId ?? value.activeVariantId),
    ) ?? value.variants[0];
  if (!selectedVariant) return null;
  const variants = allOptions ? value.variants : [selectedVariant];
  return (
    <div className="cn-preview">
      {allOptions && (
        <p className="cn-preview-options">
          <strong>{variants.length} plan options</strong>
          <span>{variants.map((variant) => variant.label).join(" · ")}</span>
        </p>
      )}
      <p className="cn-preview-schedule">
        {scheduleInstruction(value.schedule, value.variants)}
      </p>
      {variants.map((variant, index) => (
        <ClientPlanPreview
          key={variant.id}
          variant={variant}
          foodMap={foodMap}
          clientName={allOptions && index > 0 ? undefined : clientName}
        />
      ))}
    </div>
  );
}

function targetText(target?: TargetValue, unit = "g") {
  if (!target) return "Not set";
  if (target.kind === "range")
    return `${n(target.min, 0)}–${n(target.max, 0)} ${unit}`;
  return `${target.kind === "minimum" ? "At least " : ""}${n(target.value, 0)} ${unit}`;
}

function targetAmount(target?: TargetValue) {
  if (!target) return 0;
  return target.kind === "range" ? (target.min + target.max) / 2 : target.value;
}

export function IifymPlanPreview({
  value,
  optionId,
  allOptions = false,
}: {
  value: IifymPlan;
  optionId?: string;
  allOptions?: boolean;
}) {
  const id =
    optionId ??
    (value.schedule.mode === "manual"
      ? value.schedule.selectedVariantId
      : value.options[0]?.id);
  const selectedOption =
    value.options.find((item) => item.id === id) ?? value.options[0];
  if (!selectedOption) return null;
  const options = allOptions ? value.options : [selectedOption];
  return (
    <div className="cn-preview cn-iifym-preview">
      {allOptions && (
        <p className="cn-preview-options">
          <strong>{options.length} plan options</strong>
          <span>{options.map((option) => option.label).join(" · ")}</span>
        </p>
      )}
      <p className="cn-preview-schedule">
        {scheduleInstruction(value.schedule, value.options)}
      </p>
      {options.map((option) => (
        <IifymOptionPreview key={option.id} option={option} />
      ))}
    </div>
  );
}

function IifymOptionPreview({ option }: { option: IifymOption }) {
  const { targets } = option;
  const protein = targetAmount(targets.protein);
  const carbs = targetAmount(targets.carbs);
  const fat = targetAmount(targets.fat);
  const macroCalories = protein * 4 + carbs * 4 + fat * 9;
  const macroShares = macroEnergyShares({
    calories: macroCalories,
    protein,
    carbs,
    fat,
  });
  return (
    <section>
      <h3>{option.label}</h3>
      {targets.style === "calories" ? (
        <p>
          <strong>{targetText(targets.calories, "kcal")}</strong>
        </p>
      ) : (
        <>
          <div className="cn-iifym-derived">
            <strong>~{n(macroCalories, 0)} kcal</strong>
            <span>derived from macro targets at 4/4/9 kcal per gram</span>
            <div className="cn-energy">
              <svg
                viewBox="0 0 56 56"
                role="img"
                aria-label={`Macro energy distribution: protein ${n(macroShares.protein * 100, 0)}%, carbs ${n(macroShares.carbs * 100, 0)}%, fat ${n(macroShares.fat * 100, 0)}%`}
              >
                <circle className="cn-ring-track" cx="28" cy="28" r="22" />
                {(
                  [
                    ["protein", macroShares.protein],
                    ["carbs", macroShares.carbs],
                    ["fat", macroShares.fat],
                  ] as const
                ).reduce<React.ReactNode[]>(
                  (nodes, [key, share], index, all) => {
                    const before = all
                      .slice(0, index)
                      .reduce((total, item) => total + item[1], 0);
                    if (share > 0)
                      nodes.push(
                        <circle
                          key={key}
                          className={`cn-ring-${key}`}
                          cx="28"
                          cy="28"
                          r="22"
                          pathLength="100"
                          strokeDasharray={`${Math.max(0, share * 100 - 0.8)} ${100 - Math.max(0, share * 100 - 0.8)}`}
                          strokeDashoffset={-before * 100}
                          transform="rotate(-90 28 28)"
                        />,
                      );
                    return nodes;
                  },
                  [],
                )}
              </svg>
              <div className="cn-energy-key">
                <span>P {n(macroShares.protein * 100, 0)}%</span>
                <span>C {n(macroShares.carbs * 100, 0)}%</span>
                <span>F {n(macroShares.fat * 100, 0)}%</span>
              </div>
            </div>
          </div>
          <dl>
            <div>
              <dt>Protein</dt>
              <dd>{targetText(targets.protein)}</dd>
            </div>
            <div>
              <dt>Carbs</dt>
              <dd>{targetText(targets.carbs)}</dd>
            </div>
            <div>
              <dt>Fat</dt>
              <dd>{targetText(targets.fat)}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}
