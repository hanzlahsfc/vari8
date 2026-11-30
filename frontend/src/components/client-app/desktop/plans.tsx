"use client";

import { useMemo, useState } from "react";
import type { CoachClient } from "../../coach/model";
import { trainingPlanAt } from "../../coach/plans/domain";
import type { IifymPlan } from "../../coach/plans/types";
import { useLocalToday } from "../../coach/targets/use-local-today";
import type { MealPlan } from "../../ethereal/mealplan/model";
import { MobileActivity } from "../mobile/activity";
import {
  cardioWeek,
  stepsLabel,
  stepsTarget,
  supplementsToday,
  todayTargets,
  upcomingTemporary,
} from "../mobile/data";
import { MobileLogbook } from "../mobile/logbook";
import { OlderPlanScreen, OlderPlansScreen } from "../mobile/meal-plan";
import { MobileSessionOverview, MobileTraining } from "../mobile/training";
import type { ScheduledSession } from "../training-log/model";
import { DesktopNutrition } from "./nutrition";
import { DesktopSupplements } from "./supplements";

type Detail =
  | { kind: "training" }
  | { kind: "session"; item: ScheduledSession }
  | { kind: "logbook"; item: ScheduledSession }
  | { kind: "mealplan" }
  | { kind: "olderplans" }
  | {
      kind: "olderplan";
      version: {
        content: MealPlan | IifymPlan;
        activatedAt: string;
        archivedOn?: string;
      };
    }
  | { kind: "supplements" }
  | { kind: "activity" };

const LABEL: Record<Detail["kind"], string> = {
  training: "Training",
  session: "Session",
  logbook: "Session",
  mealplan: "Meal plan",
  olderplans: "Older plans",
  olderplan: "Plan",
  supplements: "Supplements",
  activity: "Activity",
};

const kcalFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

/** Rail summary: today's option and kcal, or the kcal range when the client
 *  picks the day type and hasn't logged one yet. */
function nutritionLine(targets: NonNullable<ReturnType<typeof todayTargets>>) {
  const kcals = targets.options?.map((o) => o.kcal).filter((k) => k > 0);
  if (kcals?.length) {
    const min = kcalFormat.format(Math.min(...kcals));
    const max = kcalFormat.format(Math.max(...kcals));
    return `You choose each day · ${min === max ? min : `${min}–${max}`} kcal`;
  }
  return `${targets.label ? `${targets.label} · ` : ""}${kcalFormat.format(targets.kcal)} kcal`;
}

export function DesktopPlans({
  client,
  detail,
  onDetail,
}: {
  client: CoachClient;
  detail?: string;
  onDetail: (k?: string) => void;
}) {
  const today = useLocalToday();
  const plan = client.plans
    ? trainingPlanAt(client.plans.training, today)
    : undefined;
  const targets = useMemo(() => todayTargets(client, today), [client, today]);
  const temp = useMemo(() => upcomingTemporary(client, today), [client, today]);
  const sups = useMemo(() => supplementsToday(client), [client]);
  const steps = useMemo(() => stepsTarget(client, today), [client, today]);
  const cardio = useMemo(() => cardioWeek(client, today), [client, today]);
  const [sub, setSub] = useState<Detail | null>(null);
  // The athlete desktop has no editable temporary-plan screen; a tracker
  // marker for a temporary plan opens the nutrition detail, which surfaces
  // the active temporary plan.
  const sel = detail?.startsWith("temporary:")
    ? "mealplan"
    : ((detail as Detail["kind"]) ?? "training");
  const list = [
    plan && { key: "training", title: "Training", line: plan.name },
    targets && {
      key: "mealplan",
      title: "Nutrition",
      line: `${nutritionLine(targets)}${temp ? " · Temporary active" : ""}`,
    },
    sups.length > 0 && {
      key: "supplements",
      title: "Supplements",
      line: `${sups.length} supplements`,
    },
    (steps || cardio) && {
      key: "activity",
      title: "Activity",
      line: `${steps ? `Steps ${stepsLabel(steps)}` : ""}${steps && cardio ? " · " : ""}${cardio ? `Cardio ${cardio.sessionsTarget} × ${cardio.minutes} min` : ""}`,
    },
  ].filter(Boolean) as { key: string; title: string; line: string }[];
  const top = sub ?? ({ kind: sel } as Detail);
  const backLabel = sub ? LABEL[sel] : null;
  return (
    <div className="cd-plans-grid">
      <aside className="cd-plans-side">
        {list.map((l) => (
          <button
            key={l.key}
            type="button"
            className={`cm-card cm-navcard${sel === l.key ? " cm-sel" : ""}`}
            aria-current={sel === l.key ? "true" : undefined}
            onClick={() => {
              onDetail(l.key);
              setSub(null);
            }}
          >
            <div className="cm-row" style={{ justifyContent: "space-between" }}>
              <div className="cm-navcopy">
                <div className="cm-navtitle">{l.title}</div>
                <div className="cm-mut cm-navline">{l.line}</div>
              </div>
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--cd-muted)"
                strokeWidth="1.75"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </div>
          </button>
        ))}
      </aside>
      <div className="cd-plans-detail cm-app" data-detail={top.kind}>
        {backLabel && (
          <button
            type="button"
            className="cm-back"
            onClick={() => setSub(null)}
          >
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
            >
              <path d="m15 18-6-6 6-6" />
            </svg>
            {backLabel}
          </button>
        )}
        {top.kind === "training" && (
          <MobileTraining
            client={client}
            embedded
            onOpenSession={(item) => setSub({ kind: "session", item })}
          />
        )}
        {top.kind === "session" && (
          <MobileSessionOverview
            client={client}
            item={top.item}
            onStart={() => setSub({ kind: "logbook", item: top.item })}
          />
        )}
        {top.kind === "logbook" && (
          <MobileLogbook
            client={client}
            item={top.item}
            onDone={() => setSub({ kind: "training" })}
          />
        )}
        {top.kind === "mealplan" && (
          <DesktopNutrition
            client={client}
            onOpenOlder={() => setSub({ kind: "olderplans" })}
          />
        )}
        {top.kind === "olderplans" && (
          <OlderPlansScreen
            client={client}
            onOpen={(version) => setSub({ kind: "olderplan", version })}
          />
        )}
        {top.kind === "olderplan" && <OlderPlanScreen version={top.version} />}
        {top.kind === "supplements" && <DesktopSupplements client={client} />}
        {top.kind === "activity" && <MobileActivity client={client} embedded />}
      </div>
    </div>
  );
}
