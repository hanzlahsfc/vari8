// Presentation helpers for the athlete's Peak view. The values come from
// `prescriptionFor`; this module only formats them and keeps the coach-defined
// prescription columns in the athlete's own app.

import {
  type Prescription,
  peakColumnLabel,
} from "../../coach/athlete/peak-view/peak-model";
import type { CoachState, PeakBlock } from "../../coach/model";

export type PeakDisplayRow = {
  id: string;
  label: string;
  value: string;
  /** Nutrition rows tap through to the meal plan / macros surface. */
  kind?: "nutrition";
  /** Planned peel/shave day with the athlete's done state. */
  done?: boolean;
};

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

const grams = (value: number | undefined) =>
  value === undefined ? undefined : `${integer.format(Math.round(value))} g`;

export function nutritionLine(nutrition: Prescription["nutrition"]): string {
  const parts = [
    nutrition.carbs.value === undefined
      ? undefined
      : `C ${grams(nutrition.carbs.value)}`,
    nutrition.protein.value === undefined
      ? undefined
      : `P ${grams(nutrition.protein.value)}`,
    nutrition.fat.value === undefined
      ? undefined
      : `F ${grams(nutrition.fat.value)}`,
  ].filter((part): part is string => !!part);
  return parts.join(" · ");
}

export function waterLine(
  water: Prescription["water"]["value"],
): string | undefined {
  if (!water) return undefined;
  if (water.toThirst) return "To thirst";
  if (water.liters === undefined) return undefined;
  return `${number.format(water.liters)} L`;
}

export function saltLine(
  salt: number | undefined,
  unit: PeakBlock["saltUnit"],
): string | undefined {
  if (salt === undefined) return undefined;
  return unit === "mg-sodium"
    ? `${integer.format(Math.round(salt))} mg`
    : `${number.format(salt)} g`;
}

const customValue = (
  value: number | string | boolean | undefined,
): string | undefined => {
  if (value === undefined || value === "") return undefined;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return number.format(value);
  return String(value);
};

/**
 * The Today card rows in the handoff's order: nutrition with its plan label,
 * salt, water, session and intensity, the coach-defined columns, cardio, steps,
 * posing, the peel/shave days, travel. Empty fields are omitted entirely.
 */
export function prescriptionRows(
  state: CoachState,
  block: PeakBlock,
  prescription: Prescription,
): PeakDisplayRow[] {
  const rows: PeakDisplayRow[] = [];
  const nutrition = nutritionLine(prescription.nutrition);
  if (nutrition)
    rows.push({
      id: "nutrition",
      label: prescription.nutrition.label
        ? `Nutrition · ${prescription.nutrition.label}`
        : "Nutrition",
      value: nutrition,
      kind: "nutrition",
    });
  const salt = saltLine(prescription.salt.value, block.saltUnit);
  if (salt) rows.push({ id: "salt", label: "Salt", value: salt });
  const water = waterLine(prescription.water.value);
  if (water) rows.push({ id: "water", label: "Water", value: water });
  const session = prescription.session.value;
  if (session) {
    const intensity =
      prescription.intensity.value ?? session.intensity ?? undefined;
    rows.push({
      id: "session",
      label: "Training",
      value: [session.label ?? "Session", intensity]
        .filter(Boolean)
        .join(" · "),
    });
  } else if (prescription.intensity.value) {
    rows.push({
      id: "session",
      label: "Intensity",
      value: prescription.intensity.value,
    });
  }
  for (const definition of state.prescriptionColumns ?? []) {
    const column = block.columns[definition.id];
    if (!column) continue;
    const value = customValue(prescription.custom[definition.id]?.value);
    if (value === undefined) continue;
    rows.push({
      id: definition.id,
      label: peakColumnLabel(state, definition.id, column),
      value: definition.unit ? `${value} ${definition.unit}` : value,
    });
  }
  if (prescription.cardio.value !== undefined)
    rows.push({
      id: "cardio",
      label: "Cardio",
      value: `${integer.format(prescription.cardio.value)} min`,
    });
  if (prescription.steps.value !== undefined)
    rows.push({
      id: "steps",
      label: "Steps",
      value: integer.format(prescription.steps.value),
    });
  if (prescription.posing.value !== undefined)
    rows.push({
      id: "posing",
      label: "Posing",
      value: `${integer.format(prescription.posing.value)} min`,
    });
  const day = block.days[prescription.date];
  if (prescription.peel.value)
    rows.push({
      id: "peel",
      label: "Peel day",
      value: day?.peelDone ? "Done" : "Planned",
      done: !!day?.peelDone,
    });
  if (prescription.shave.value)
    rows.push({
      id: "shave",
      label: "Shave day",
      value: day?.shaveDone ? "Done" : "Planned",
      done: !!day?.shaveDone,
    });
  if (prescription.travel.value)
    rows.push({
      id: "travel",
      label: "Travel",
      value: prescription.travel.value,
    });
  return rows;
}

/** "14:20" for an ISO moment, or undefined when it cannot be parsed. */
export function updatedTime(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const moment = new Date(iso);
  if (Number.isNaN(moment.getTime())) return undefined;
  return `${String(moment.getHours()).padStart(2, "0")}:${String(
    moment.getMinutes(),
  ).padStart(2, "0")}`;
}
