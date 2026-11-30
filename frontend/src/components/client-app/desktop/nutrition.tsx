"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { nutritionForDate } from "../../coach/athlete/timeline";
import type { CoachClient } from "../../coach/model";
import { planFoodMap } from "../../coach/plans/domain";
import { mealWindowStart } from "../../coach/plans/nutrition/meal-window";
import { splitTemporaryNutrition } from "../../coach/plans/temporary-nutrition";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { Button, IconButton } from "../../coach/ui";
import {
  calculateMealNutrients,
  calculatePortionNutrients,
  calculateVariantNutrients,
  type Meal,
  type MealPlan,
  type MealPlanVariant,
} from "../../ethereal/mealplan/model";
import { MobileMealPlan } from "../mobile/meal-plan";
import "../../coach/plans/nutrition/editor.css";

/** The coach editor keeps a food row readable at 830px; the client read-only
 *  columns use the same measured minimum so the breakpoint matches. */
const COLUMN_MIN = 830;
const COLUMN_GAP = 24;
const MAX_COLUMNS = 3;

const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

function MealCard({ meal, index }: { meal: Meal; index: number }) {
  const total = calculateMealNutrients(meal, planFoodMap);
  return (
    <article className="cn-meal cd-client-meal">
      <header>
        <span className="cn-meal-number">
          {String(index + 1).padStart(2, "0")}
        </span>
        <h4 className="cd-client-meal-title">{meal.label || "Meal"}</h4>
        {meal.time ? (
          <time className="cd-client-meal-time">{meal.time}</time>
        ) : null}
        <span className="cd-client-meal-energy">
          {integer.format(total.calories)} kcal
        </span>
      </header>
      <ul className="cn-foods cd-client-foods">
        {meal.portions.map((portion, portionIndex) => {
          const food = planFoodMap.get(portion.foodId);
          if (!food) return null;
          const nutrients = calculatePortionNutrients(food, portion.quantity);
          return (
            <li
              className="cd-client-food"
              // biome-ignore lint/suspicious/noArrayIndexKey: duplicate catalog foods are valid portions and have no persistent identifier.
              key={`${portion.foodId}-${portionIndex}`}
            >
              <span className="cd-client-food-name">{food.name}</span>
              <span className="cd-client-food-qty">
                {decimal.format(portion.quantity)} {food.unit}
              </span>
              <span className="cd-client-food-energy">
                {integer.format(nutrients.calories)} kcal
              </span>
              <span className="cd-client-food-macros">
                P {decimal.format(nutrients.protein)} g · C{" "}
                {decimal.format(nutrients.carbs)} g · F{" "}
                {decimal.format(nutrients.fat)} g
              </span>
            </li>
          );
        })}
      </ul>
      <footer>
        <span>Meal total</span>
        <strong>{integer.format(total.calories)} kcal</strong>
        <span>
          P {decimal.format(total.protein)} g · C {decimal.format(total.carbs)}{" "}
          g · F {decimal.format(total.fat)} g
        </span>
      </footer>
    </article>
  );
}

function VariantColumn({
  variant,
  active,
  showHeader = true,
}: {
  variant: MealPlanVariant;
  active: boolean;
  showHeader?: boolean;
}) {
  const nutrients = calculateVariantNutrients(variant, planFoodMap);
  return (
    <section
      className="cn-column cd-client-column"
      aria-label={`${variant.label || "Untitled"} option`}
      data-active={active ? "true" : undefined}
    >
      {showHeader && (
        <header className="cn-column-head cd-client-column-head">
          <div>
            <h3>{variant.label || "Untitled"}</h3>
            <p className="cd-client-supporting">
              {integer.format(nutrients.calories)} kcal · P{" "}
              {integer.format(nutrients.protein)} g · C{" "}
              {integer.format(nutrients.carbs)} g · F{" "}
              {integer.format(nutrients.fat)} g
            </p>
          </div>
        </header>
      )}
      <div className="cn-meal-list">
        {variant.meals.map((meal, index) => (
          <MealCard meal={meal} index={index} key={meal.id} />
        ))}
        {!variant.meals.length && (
          <p className="cn-empty">No meals in this option.</p>
        )}
      </div>
    </section>
  );
}

export function DesktopNutrition({
  client,
  onOpenOlder,
}: {
  client: CoachClient;
  onOpenOlder?: () => void;
}) {
  const today = useLocalToday();
  const resolved = useMemo(
    () => nutritionForDate(client, today),
    [client, today],
  );
  const plan = resolved.plan;
  const olderCount =
    (resolved.source === "mealPlan"
      ? (client.plans?.nutrition.mealPlan.history.length ?? 0)
      : (client.plans?.nutrition.iifym.history.length ?? 0)) +
    splitTemporaryNutrition(client.plans?.nutrition.temporary ?? [], today).past
      .length;
  const variants: MealPlanVariant[] =
    plan && "variants" in plan ? (plan as MealPlan).variants : [];
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [editorWidth, setEditorWidth] = useState(0);
  const [windowStart, setWindowStart] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | undefined>(undefined);

  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const update = () => setEditorWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const columnCapacity = Math.max(
    1,
    Math.min(
      MAX_COLUMNS,
      Math.floor((editorWidth + COLUMN_GAP) / (COLUMN_MIN + COLUMN_GAP)),
    ),
  );
  const columnCount = Math.max(
    1,
    Math.min(MAX_COLUMNS, variants.length, columnCapacity),
  );
  const multi = columnCount > 1;
  const active =
    variants.find(
      (variant) => variant.id === (selected ?? resolved.optionId),
    ) ?? variants[0];
  const activeNutrients = active
    ? calculateVariantNutrients(active, planFoodMap)
    : undefined;
  const activeIndex = Math.max(
    0,
    variants.findIndex((variant) => variant.id === active?.id),
  );
  // Open on the option scheduled for today; a later choice owns the window.
  const start = mealWindowStart(
    windowStart ?? activeIndex,
    variants.length,
    columnCount,
  );
  const maxWindowStart = Math.max(0, variants.length - columnCount);
  const displayed = multi ? variants.slice(start, start + columnCount) : [];

  const activate = (variantId: string, focusIndex: number) => {
    setWindowStart((previous) =>
      mealWindowStart(
        previous ?? start,
        variants.length,
        columnCount,
        focusIndex,
      ),
    );
    setSelected(variantId);
  };
  const moveWindow = (nextStart: number) =>
    setWindowStart(mealWindowStart(nextStart, variants.length, columnCount));
  const onTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let target: number | undefined;
    if (event.key === "ArrowRight") target = (index + 1) % variants.length;
    else if (event.key === "ArrowLeft")
      target = (index - 1 + variants.length) % variants.length;
    else if (event.key === "Home") target = 0;
    else if (event.key === "End") target = variants.length - 1;
    if (target === undefined) return;
    event.preventDefault();
    activate(variants[target].id, target);
    const buttons =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        "[role=tab]",
      );
    buttons?.[target]?.focus();
  };

  // IIFYM plans have no day-type variants. Keep the existing read-only macro
  // preview rather than inventing a variant layout the coach does not use.
  if (plan && !("variants" in plan)) {
    return (
      <MobileMealPlan client={client} embedded onOpenOlder={onOpenOlder} />
    );
  }
  if (!variants.length) return <p className="cm-note">No meal plan.</p>;

  return (
    <div className="cn-editor cd-client-mealplan" ref={rootRef}>
      <header className="cd-client-plan-head">
        <div>
          <h2>{plan?.name ?? "Meal plan"}</h2>
          <p className="cd-client-supporting">
            {variants.length} day {variants.length === 1 ? "option" : "options"}
            {resolved.label ? ` · ${resolved.label} scheduled today` : ""}
          </p>
          {!multi && active && activeNutrients && (
            <p className="cd-client-supporting cd-client-plan-macros">
              {active.label || "Untitled"} ·{" "}
              {integer.format(activeNutrients.calories)} kcal · P{" "}
              {integer.format(activeNutrients.protein)} g · C{" "}
              {integer.format(activeNutrients.carbs)} g · F{" "}
              {integer.format(activeNutrients.fat)} g
            </p>
          )}
        </div>
      </header>
      {multi ? (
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
            {variants.map((variant, index) => {
              const visible = index >= start && index < start + columnCount;
              return (
                <button
                  className="v8-tabs__tab"
                  role="tab"
                  tabIndex={variant.id === active?.id ? 0 : -1}
                  aria-selected={variant.id === active?.id}
                  data-visible={visible ? "true" : undefined}
                  key={variant.id}
                  type="button"
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  onClick={() => activate(variant.id, index)}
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
          </div>
          <div
            className="cn-columns"
            style={{
              gridTemplateColumns: `repeat(${String(columnCount)}, minmax(0, 1fr))`,
            }}
          >
            {displayed.map((variant) => (
              <VariantColumn
                variant={variant}
                active={variant.id === active?.id}
                key={variant.id}
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          {variants.length > 1 && (
            <div
              className="cn-option-tabs v8-tabs__list"
              role="tablist"
              aria-label="Nutrition options"
            >
              {variants.map((variant, index) => (
                <button
                  className="v8-tabs__tab"
                  role="tab"
                  tabIndex={variant.id === active?.id ? 0 : -1}
                  aria-selected={variant.id === active?.id}
                  key={variant.id}
                  type="button"
                  onKeyDown={(event) => onTabKeyDown(event, index)}
                  onClick={() => setSelected(variant.id)}
                >
                  {variant.label || "Untitled"}
                </button>
              ))}
            </div>
          )}
          {active && (
            <VariantColumn variant={active} active showHeader={false} />
          )}
        </>
      )}
      {onOpenOlder && olderCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="cd-client-older-link"
          onClick={onOpenOlder}
        >
          Show older plans
        </Button>
      )}
    </div>
  );
}
