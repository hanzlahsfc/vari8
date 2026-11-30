"use client";

/**
 * The printable show-day sheet. Hidden on screen; the editor's `@media print`
 * rules reveal it and hide the app chrome, so Print / PDF matches the paper
 * sheet: logo, header cards, TIME / HRS OUT / INSTRUCTIONS and packing.
 */

import Image from "next/image";
import type {
  CoachClient,
  Competition,
  ShowDayItem,
  ShowDayPlan,
} from "../model";
import { formatDate } from "../model";
import { useCoach } from "../store";
import { categoryLabel, hoursOut, itemClock } from "./show-day-model";

export function ShowDayPrint({
  plan,
  competition,
  client,
  day,
  rows,
}: {
  plan: ShowDayPlan;
  competition: Competition;
  client: CoachClient;
  day: { id: string; label: string; date: string } | undefined;
  rows: ShowDayItem[];
}) {
  const dateLine = formatDate(competition.date, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const { state } = useCoach();
  const logo = state.preferences.logo;
  return (
    <article className="sd-print" aria-hidden="true">
      <header className="sd-print-head">
        <div className="sd-print-brand">
          {logo ? (
            <span className="sd-print-logo">
              <Image
                src={logo.dataUrl}
                alt=""
                fill
                unoptimized
                sizes="160px"
                style={{ objectFit: "contain" }}
              />
            </span>
          ) : (
            <span className="sd-print-word">PRGRSS.</span>
          )}
        </div>
        <div className="sd-print-title">
          <h1>{client.name}</h1>
          <p>
            {competition.name} · {dateLine}
            {day && day.date !== competition.date ? ` · ${day.label}` : ""}
          </p>
        </div>
      </header>

      <table className="sd-print-cards">
        <tbody>
          <tr>
            <th>Estimated stage time</th>
            <td>
              {plan.stageTime ? `≈ ${plan.stageTime}` : "Not set"}
              {plan.stageTimeUpdatedAt
                ? ` · updated ${formatDate(plan.stageTimeUpdatedAt, {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: undefined,
                    month: undefined,
                  })}`
                : ""}
            </td>
            <th>Tanning</th>
            <td>
              {[plan.tanning?.company, plan.tanning?.time]
                .filter(Boolean)
                .join(", ") || "Not set"}
            </td>
          </tr>
          <tr>
            <th>Fluid</th>
            <td colSpan={3}>{plan.fluidGuidance || "Not set"}</td>
          </tr>
        </tbody>
      </table>

      <table className="sd-print-table">
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Hrs out</th>
            <th scope="col">Instructions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => {
            const clock = itemClock(item, plan, competition);
            return (
              <tr key={item.id}>
                <td className="sd-print-time">{clock ?? "—"}</td>
                <td className="sd-print-out">
                  {hoursOut(clock, plan.stageTime) ?? "—"}
                </td>
                <td>
                  <strong>{item.title}</strong>
                  <small> · {categoryLabel(item.category)}</small>
                  {item.highlight && (
                    <span className="sd-print-flag"> · Must not miss</span>
                  )}
                  {item.formCheck && (
                    <span className="sd-print-flag"> · Form check</span>
                  )}
                  {item.body && <p>{item.body}</p>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {plan.packing.length > 0 && (
        <section className="sd-print-packing">
          <h2>Packing</h2>
          <ul>
            {plan.packing.map((packed) => (
              <li key={packed.id}>
                <span className="sd-print-box" aria-hidden="true">
                  {packed.done ? "✓" : ""}
                </span>
                {packed.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="sd-print-foot">
        {plan.gridEvery30 ? "Half-hour grid on" : ""}
      </footer>
    </article>
  );
}
