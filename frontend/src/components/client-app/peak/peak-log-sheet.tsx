"use client";

// Athlete Morning / Evening log for a Peak block day. Fields come from
// `logSlotsFor` (the block's columns and their log setting); values are written
// through `applyPeakLog` into the normal tracker. Symptoms live in the evening
// log and, once saved, show the safety notice inline.

import { useState } from "react";
import {
  applyPeakLog,
  loggedSymptoms,
  logSlotsFor,
  PEAK_SYMPTOM_MESSAGE,
  type PeakLogValue,
} from "../../coach/athlete/peak-view/peak-model";
import {
  type CoachClient,
  formatDate,
  type PeakBlock,
} from "../../coach/model";
import { useCoach } from "../../coach/store";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { clientTracking } from "../../coach/tracking/data";

function choicesFrom(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed))
      return parsed.filter(
        (value): value is string => typeof value === "string",
      );
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as { choices?: unknown }).choices)
    )
      return (parsed as { choices: unknown[] }).choices.filter(
        (value): value is string => typeof value === "string",
      );
    return [raw];
  } catch {
    return raw
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
  }
}

export function PeakLogSheet({
  client,
  block,
  slot,
  onClose,
}: {
  client: CoachClient;
  block: PeakBlock;
  slot: "morning" | "evening";
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const today = useLocalToday();
  const [symptom, setSymptom] = useState(
    () => loggedSymptoms(client, today).length > 0,
  );
  const [saved, setSaved] = useState(false);
  const fields = logSlotsFor(block, state)[slot];
  const text = client.tracking?.text;
  const entry = clientTracking(client).find(
    (candidate) => candidate.date === today,
  );
  const day = block.days[today];
  const [values, setValues] = useState<Record<string, PeakLogValue>>(() => {
    const initial: Record<string, PeakLogValue> = {};
    for (const field of fields) {
      if (field.kind === "photos") continue;
      if (field.kind === "tick") {
        initial[field.id] =
          field.id === "peelDone" ? !!day?.peelDone : !!day?.shaveDone;
        continue;
      }
      if (field.kind === "number") {
        const value = entry?.values[field.id];
        initial[field.id] = typeof value === "number" ? value : undefined;
        continue;
      }
      const raw = text?.[`${today}:${field.id}`];
      initial[field.id] =
        field.kind === "multi-choice" ? choicesFrom(raw) : (raw ?? "");
    }
    return initial;
  });

  const set = (id: string, value: PeakLogValue) =>
    setValues((current) => ({ ...current, [id]: value }));

  const submit = () => {
    const next = applyPeakLog(state, client.id, today, slot, values);
    setState(next);
    const savedClient = next.clients.find(
      (candidate) => candidate.id === client.id,
    );
    setSymptom(loggedSymptoms(savedClient, today).length > 0);
    setSaved(true);
    toast(slot === "morning" ? "Morning log saved" : "Evening log saved");
  };

  return (
    <>
      <button
        type="button"
        className="cm-dim"
        onClick={onClose}
        aria-label="Close log"
      />
      <div className="cm-sheet" role="dialog" aria-label={`${slot} log`}>
        <div className="cm-grab" />
        <div className="cm-sheet-head">
          <div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>
              {slot === "morning" ? "Morning log" : "Evening log"}
            </div>
            <div className="cm-mut" style={{ fontSize: 12 }}>
              {formatDate(today, {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
              {block.days[today]?.dayTypeId ? " · Peak day" : ""}
            </div>
          </div>
          <button
            type="button"
            className="cm-x"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="cm-sheet-body">
          {fields.length === 0 && (
            <p className="cm-mut" style={{ fontSize: 13 }}>
              Nothing to log in this block yet.
            </p>
          )}
          {fields.map((field) => {
            const value = values[field.id];
            if (field.kind === "photos") {
              return (
                <p key={field.id} className="cm-mut" style={{ fontSize: 12 }}>
                  Photos are added from your check-in.
                </p>
              );
            }
            if (field.kind === "tick") {
              return (
                <div
                  key={field.id}
                  className="cm-row"
                  style={{ justifyContent: "space-between", padding: "8px 0" }}
                >
                  <span style={{ fontSize: 13.5 }}>{field.label}</span>
                  <button
                    type="button"
                    className={`cm-tick${value === true ? " on" : ""}`}
                    aria-pressed={value === true}
                    aria-label={`${field.label} done`}
                    onClick={() => set(field.id, value !== true)}
                  >
                    <svg
                      aria-hidden="true"
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  </button>
                </div>
              );
            }
            if (field.kind === "multi-choice" || field.kind === "choice") {
              const selected =
                field.kind === "multi-choice"
                  ? Array.isArray(value)
                    ? value
                    : []
                  : [String(value ?? "")];
              return (
                <div key={field.id} style={{ padding: "6px 0" }}>
                  <div
                    className="cm-mut"
                    style={{ fontSize: 12, marginBottom: 6 }}
                  >
                    {field.label}
                  </div>
                  <div className="cm-row" style={{ gap: 6, flexWrap: "wrap" }}>
                    {(field.options ?? []).map((option) => {
                      const on = selected.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          className={`cm-optchip${on ? " on" : ""}`}
                          aria-pressed={on}
                          onClick={() => {
                            if (field.kind === "choice") {
                              set(field.id, on ? "" : option);
                              return;
                            }
                            const next = new Set(selected);
                            if (next.has(option)) next.delete(option);
                            else next.add(option);
                            set(field.id, [...next]);
                          }}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }
            if (field.kind === "text") {
              return (
                <div key={field.id} style={{ padding: "6px 0" }}>
                  <div
                    className="cm-mut"
                    style={{ fontSize: 12, marginBottom: 6 }}
                  >
                    {field.label}
                  </div>
                  <textarea
                    className="cm-area"
                    rows={2}
                    value={typeof value === "string" ? value : ""}
                    aria-label={field.label}
                    placeholder="Anything worth noting…"
                    onChange={(e) => set(field.id, e.target.value)}
                  />
                </div>
              );
            }
            return (
              <div
                key={field.id}
                className="cm-row"
                style={{
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "6px 0",
                }}
              >
                <span style={{ fontSize: 13 }}>{field.label}</span>
                <div className="cm-field">
                  <input
                    className="cm-num"
                    inputMode="decimal"
                    aria-label={field.label}
                    value={
                      value === undefined || value === null ? "" : String(value)
                    }
                    onChange={(e) =>
                      set(
                        field.id,
                        e.target.value.trim() === ""
                          ? null
                          : Number(e.target.value.replace(/,/g, "")),
                      )
                    }
                  />
                  {field.unit && <span className="cm-unit">{field.unit}</span>}
                </div>
              </div>
            );
          })}
          {symptom && (
            <p className="cpk-notice" role="status">
              {PEAK_SYMPTOM_MESSAGE}
            </p>
          )}
          <button
            type="button"
            className="cm-btn cm-btnA"
            style={{ width: "100%", padding: 11, marginTop: 12 }}
            onClick={submit}
          >
            {saved
              ? "Save again"
              : slot === "morning"
                ? "Save morning log"
                : "Save evening log"}
          </button>
          <p className="cm-mut" style={{ fontSize: 11.5, marginTop: 8 }}>
            Saves to your normal tracker, so your coach sees it in the Peak row.
          </p>
        </div>
      </div>
    </>
  );
}
