"use client";

/**
 * The athlete's show-day card (slice 3). On the show day and the day before it
 * is the main Home card: next-up countdown against the device clock, the rest
 * of the day, done ticks that write the plan, Send form check on form-check
 * rows, and the coach's stage-time banner. Outside those two days the same card
 * is reachable from the countdown card details.
 */

import { Camera, Check, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { DemoRecorder } from "../../coach/media";
import {
  type CoachClient,
  type Competition,
  type CompetitionEntry,
  type Media,
  type ShowDayItem,
  type ShowDayPlan,
  uid,
} from "../../coach/model";
import {
  athleteStageBanner,
  categoryLabel,
  clockedItems,
  formCheckMessage,
  hoursOut,
  markShowDaySeen,
} from "../../coach/show-day/show-day-model";
import { useCoach } from "../../coach/store";
import { addLocalDays } from "../../coach/targets/model";
import { useLocalToday } from "../../coach/targets/use-local-today";
import { downscaleImage } from "../peak/photos";
import "./show-day.css";

export type ActiveShowDay = {
  plan: ShowDayPlan;
  entry: CompetitionEntry;
  competition: Competition;
  day: { id: string; label: string; date: string };
  /** True when the selected day is the device's today. */
  isToday: boolean;
};

function validEntry(
  entry: CompetitionEntry | undefined,
  clientId: string,
): entry is CompetitionEntry {
  return Boolean(entry && entry.clientId === clientId);
}

function dayFor(plan: ShowDayPlan, date: string) {
  return plan.days.find((day) => day.date === date);
}

/**
 * The plan day that is today or tomorrow, nearest first. Null outside those
 * days, so Home keeps its normal order.
 */
export function showDayForClient(
  state: ReturnType<typeof useCoach>["state"],
  clientId: string,
  today: string,
): ActiveShowDay | null {
  const tomorrow = addLocalDays(today, 1);
  const candidates: ActiveShowDay[] = [];
  for (const plan of state.showDayPlans ?? []) {
    const entry = (state.competitionEntries ?? []).find(
      (candidate) =>
        candidate.id === plan.entryId &&
        candidate.status !== "withdrawn" &&
        validEntry(candidate, clientId),
    );
    if (!entry) continue;
    const competition = (state.competitions ?? []).find(
      (candidate) => candidate.id === entry.competitionId,
    );
    if (!competition) continue;
    for (const date of [today, tomorrow]) {
      const day = dayFor(plan, date);
      if (day)
        candidates.push({
          plan,
          entry,
          competition,
          day,
          isToday: date === today,
        });
    }
  }
  candidates.sort(
    (a, b) =>
      a.day.date.localeCompare(b.day.date) ||
      a.plan.id.localeCompare(b.plan.id),
  );
  return candidates[0] ?? null;
}

/** A specific entry's schedule, whatever the date (countdown-card details). */
export function showDayForEntry(
  state: ReturnType<typeof useCoach>["state"],
  clientId: string,
  entryId: string,
  today: string,
): ActiveShowDay | null {
  const entry = (state.competitionEntries ?? []).find(
    (candidate) => candidate.id === entryId && candidate.status !== "withdrawn",
  );
  if (!entry || entry.clientId !== clientId) return null;
  const competition = (state.competitions ?? []).find(
    (candidate) => candidate.id === entry.competitionId,
  );
  const plan = (state.showDayPlans ?? []).find(
    (candidate) => candidate.entryId === entryId,
  );
  if (!competition || !plan) return null;
  const day =
    dayFor(plan, today) ??
    dayFor(plan, competition.date) ??
    [...plan.days].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (!day) return null;
  return { plan, entry, competition, day, isToday: day.date === today };
}

const nowMinutes = (now: Date) => now.getHours() * 60 + now.getMinutes();

const clockMinutesOf = (clock: string | null) => {
  if (!clock) return null;
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};

function countdownLabel(minutes: number): string {
  if (minutes <= 0) return "now";
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${String(rest).padStart(2, "0")} min` : ""}`;
}

function dismissalStamp(now: Date): string {
  return now.toISOString();
}

function showDayDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function ShowDayCard({
  client,
  desktop = false,
  entryId,
  force = false,
}: {
  client: CoachClient;
  desktop?: boolean;
  /** Open one entry's schedule regardless of today's date. */
  entryId?: string;
  force?: boolean;
}) {
  const { state, setState, attach } = useCoach();
  const today = useLocalToday();
  const [now, setNow] = useState(() => new Date());
  const [formCheckItem, setFormCheckItem] = useState<ShowDayItem | null>(null);
  const [attachment, setAttachment] = useState<Media | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sendError, setSendError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const context = useMemo(() => {
    if (force && entryId)
      return showDayForEntry(state, client.id, entryId, today);
    return showDayForClient(state, client.id, today);
  }, [state, client.id, today, force, entryId]);

  if (!context) return null;
  const { plan, competition, day } = context;
  const banner = athleteStageBanner(state, client.id);
  const showBanner = banner && banner.planId === plan.id ? banner : undefined;
  const rows = clockedItems(plan, competition, day.id);
  const minutesNow = nowMinutes(now);
  const next = context.isToday
    ? rows.find((row) => {
        const minutes = clockMinutesOf(row.clock);
        return !row.item.done && minutes !== null && minutes >= minutesNow;
      })
    : undefined;

  const savePlan = (nextPlan: ShowDayPlan) =>
    setState((current) => ({
      ...current,
      showDayPlans: (current.showDayPlans ?? []).map((candidate) =>
        candidate.id === nextPlan.id ? nextPlan : candidate,
      ),
    }));

  const toggleDone = (item: ShowDayItem) =>
    savePlan({
      ...plan,
      items: plan.items.map((candidate) =>
        candidate.id === item.id
          ? { ...candidate, done: !candidate.done }
          : candidate,
      ),
    });

  const togglePacking = (packId: string) =>
    savePlan({
      ...plan,
      packing: plan.packing.map((packed) =>
        packed.id === packId ? { ...packed, done: !packed.done } : packed,
      ),
    });

  const dismissBanner = () =>
    setState((current) =>
      markShowDaySeen(current, client.id, plan.id, dismissalStamp(now)),
    );

  const openFormCheck = (item: ShowDayItem) => {
    setFormCheckItem(item);
    setAttachment(null);
    setPhoto(null);
    setSendError("");
    setSent(false);
  };

  const closeFormCheck = () => {
    setFormCheckItem(null);
    setAttachment(null);
    setPhoto(null);
    setSendError("");
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setPhotoBusy(true);
    setSendError("");
    try {
      const dataUrl = await downscaleImage(file);
      const blob = await (await fetch(dataUrl)).blob();
      const media: Media = {
        id: uid("media"),
        name: `Form check · ${file.name || "photo"}`,
        type: blob.type || "image/jpeg",
        size: blob.size,
      };
      attach(media, blob);
      setPhoto(dataUrl);
      setAttachment(media);
    } catch {
      setSendError("That photo could not be read. Try another one.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const sendFormCheck = () => {
    if (!formCheckItem) return;
    if (!attachment) {
      setSendError("Add a photo or a short video first.");
      return;
    }
    const message = formCheckMessage(plan, formCheckItem, {
      clientId: client.id,
      now: new Date().toISOString(),
      clock: clockedItems(plan, competition, day.id).find(
        (row) => row.item.id === formCheckItem.id,
      )?.clock,
      attachments: [attachment],
    });
    setState((current) => ({
      ...current,
      messages: [...current.messages, message],
    }));
    closeFormCheck();
    setSent(true);
  };

  const dayTitle =
    day.date === today
      ? "Show day"
      : day.date === addLocalDays(today, 1)
        ? "Day before"
        : day.label;
  const stageLine = plan.stageTime
    ? `Stage ≈ ${plan.stageTime}`
    : "Stage time not set";
  const nextLabel = next ? categoryLabel(next.item.category) : "";
  const nextClock = next?.clock ?? null;
  const nextCountdown = nextClock
    ? countdownLabel((clockMinutesOf(nextClock) ?? 0) - minutesNow)
    : "";
  const firstUp = rows.find((row) => row.clock);

  const scheduleBody = (
    <>
      {rows.length === 0 ? (
        <p className="csd-empty">Your coach has not added rows yet.</p>
      ) : (
        <ol className="csd-list">
          {rows.map((row) => {
            const out = hoursOut(row.clock, plan.stageTime);
            const isNext = next?.item.id === row.item.id;
            return (
              <li
                key={row.item.id}
                className="csd-item"
                data-next={isNext ? "true" : undefined}
                data-done={row.item.done ? "true" : undefined}
                data-highlight={row.item.highlight ? "true" : undefined}
              >
                <button
                  type="button"
                  className="csd-tick"
                  aria-pressed={row.item.done === true}
                  aria-label={`${row.item.done ? "Un-tick" : "Tick"} ${row.item.title}`}
                  onClick={() => toggleDone(row.item)}
                >
                  <Check size={14} aria-hidden="true" />
                </button>
                <div className="csd-copy">
                  <span className="csd-time">
                    {row.clock ?? "—"}
                    <em>{out ?? ""}</em>
                  </span>
                  <strong>{row.item.title}</strong>
                  {row.item.body && <p>{row.item.body}</p>}
                  {row.item.formCheck && (
                    <button
                      type="button"
                      className="csd-formcheck"
                      onClick={() => openFormCheck(row.item)}
                    >
                      <Camera size={15} aria-hidden="true" /> Send form check
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {sent && (
        <p className="csd-sent" role="status">
          Form check sent to your coach.
        </p>
      )}

      {plan.packing.length > 0 && (
        <div className="csd-packing">
          <span className="csd-next-kicker">Packing</span>
          <ul>
            {plan.packing.map((packed) => (
              <li key={packed.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={packed.done}
                    onChange={() => togglePacking(packed.id)}
                  />
                  <span>{packed.text}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <section
      className="csd-card"
      data-desktop={desktop ? "true" : undefined}
      aria-label="Show-day schedule"
    >
      {showBanner && (
        <div className="csd-banner" role="status">
          <span>Stage time changed to {showBanner.time} by your coach</span>
          <button
            type="button"
            className="csd-banner-x"
            aria-label="Dismiss stage time change"
            onClick={dismissBanner}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      )}
      <header className="csd-head">
        <div>
          <span className="csd-kicker">
            {dayTitle} · {showDayDate(day.date)}
          </span>
          <h2>{competition.name}</h2>
          <p className="csd-stage">{stageLine} · read-only</p>
        </div>
        {plan.stageTime && (
          <span className="csd-stage-badge">{plan.stageTime}</span>
        )}
      </header>

      <div className="csd-next">
        <span className="csd-next-kicker">Next up</span>
        {next ? (
          <>
            <strong>
              {nextLabel} {nextCountdown}
            </strong>
            <small>
              {next.clock} · {next.item.title}
            </small>
          </>
        ) : context.isToday ? (
          <>
            <strong>All done for today</strong>
            <small>Your schedule is ticked off.</small>
          </>
        ) : (
          <>
            <strong>First up {firstUp?.clock ?? "—"}</strong>
            <small>{firstUp?.item.title ?? "Nothing scheduled yet"}</small>
          </>
        )}
      </div>

      {desktop ? (
        <details className="csd-more">
          <summary>
            Full schedule · {rows.length} {rows.length === 1 ? "item" : "items"}
          </summary>
          {scheduleBody}
        </details>
      ) : (
        scheduleBody
      )}

      {formCheckItem && (
        <div className="csd-sheet-wrap">
          <button
            type="button"
            className="csd-dim"
            aria-label="Close form check"
            onClick={closeFormCheck}
          />
          <div
            className="csd-sheet"
            role="dialog"
            aria-label={`Send form check · ${formCheckItem.title}`}
          >
            <div className="csd-sheet-head">
              <div>
                <strong>Send form check</strong>
                <small>
                  {formCheckItem.title}
                  {formCheckItem.time ? ` · ${formCheckItem.time}` : ""}
                </small>
              </div>
              <button
                type="button"
                className="csd-banner-x"
                aria-label="Close form check"
                onClick={closeFormCheck}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="csd-sheet-body">
              <div className="csd-photo-row">
                <label className="csd-photo-pick">
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      void pickPhoto(file);
                    }}
                  />
                  {photo ? (
                    // biome-ignore lint/performance/noImgElement: local preview of a just-taken photo
                    <img src={photo} alt="Form check preview" />
                  ) : (
                    <span>
                      <Camera size={20} aria-hidden="true" />
                      {photoBusy ? "Preparing photo…" : "Take or pick a photo"}
                    </span>
                  )}
                </label>
                <p>
                  A photo or a short video is enough. It arrives in your coach’s
                  Messages labelled with this item.
                </p>
              </div>
              <div className="csd-video">
                <DemoRecorder
                  kind="video"
                  onAttach={(media) => {
                    setAttachment(media);
                    setPhoto(null);
                    setSendError("");
                  }}
                />
              </div>
              {sendError && (
                <p className="csd-error" role="alert">
                  {sendError}
                </p>
              )}
              <button
                type="button"
                className="csd-send"
                disabled={!attachment || photoBusy}
                onClick={sendFormCheck}
              >
                Send form check
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
