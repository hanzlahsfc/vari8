"use client";

/**
 * Run of show (slice 3): every athlete's show-day rows at one competition in
 * one timeline. Each line opens that athlete's schedule; each athlete's stage
 * time can be changed right here, which is the fast path when a show runs late.
 */

import { ArrowUpRight } from "lucide-react";
import { TimePicker } from "../../vari8/inputs";
import type { Competition, ShowDayPlan } from "../model";
import { formatDate } from "../model";
import { useCoach } from "../store";
import { Button, Dialog, Empty } from "../ui";
import {
  hoursOut,
  initialsFor,
  planForEntry,
  runOfShow,
  setStageTime,
  showDayRoute,
} from "./show-day-model";
import "./show-day.css";

type RosAthlete = {
  entryId: string;
  clientId: string;
  name: string;
  initials: string;
  plan: ShowDayPlan;
};

export function RunOfShowDialog({
  competition,
  onClose,
}: {
  competition: Competition;
  onClose: () => void;
}) {
  const { state, setState, navigate, toast } = useCoach();
  const lines = runOfShow(state, competition.id);
  const athletes: RosAthlete[] = [];
  for (const entry of state.competitionEntries ?? []) {
    if (entry.competitionId !== competition.id) continue;
    if (entry.status === "withdrawn") continue;
    const plan = planForEntry(state, entry.id);
    if (!plan) continue;
    const client = state.clients.find(
      (candidate) => candidate.id === entry.clientId,
    );
    if (!client) continue;
    athletes.push({
      entryId: entry.id,
      clientId: entry.clientId,
      name: client.name,
      initials: client.initials?.trim()
        ? client.initials.trim().toUpperCase()
        : initialsFor(client.name),
      plan,
    });
  }
  athletes.sort((a, b) => a.name.localeCompare(b.name));

  const savePlan = (next: ShowDayPlan) =>
    setState((current) => ({
      ...current,
      showDayPlans: (current.showDayPlans ?? []).map((plan) =>
        plan.id === next.id ? next : plan,
      ),
    }));

  const changeStageTime = (athlete: RosAthlete, time: string) => {
    if (!time || time === athlete.plan.stageTime) return;
    const previous = athlete.plan;
    savePlan(setStageTime(athlete.plan, time, new Date().toISOString()));
    toast(`${athlete.name} · stage ${time}`, () => savePlan(previous));
  };

  const openSchedule = (entryId: string) => {
    navigate(showDayRoute(competition.id, entryId));
    onClose();
  };

  return (
    <Dialog title={`Run of show · ${competition.name}`} onClose={onClose} wide>
      <p className="cd-caption sd-ros-intro">
        {formatDate(competition.date, {
          weekday: "short",
          day: "numeric",
          month: "short",
        })}{" "}
        · merged from every athlete’s schedule. Change a stage time here when
        the show runs late.
      </p>
      {athletes.length > 0 && (
        <div className="sd-ros-athletes">
          {athletes.map((athlete) => (
            <div className="sd-ros-athlete" key={athlete.entryId}>
              <span className="sd-ros-avatar" aria-hidden="true">
                {athlete.initials}
              </span>
              <span className="sd-ros-name">{athlete.name}</span>
              <span className="sd-ros-stage" aria-hidden="true">
                Stage
              </span>
              <div className="sd-ros-time">
                <TimePicker
                  hideLabel
                  label={`${athlete.name} stage time`}
                  value={athlete.plan.stageTime ?? ""}
                  onValueChange={(time) => changeStageTime(athlete, time)}
                  emptyLabel="Not set"
                  size="sm"
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {lines.length === 0 ? (
        <Empty title="No schedules yet">
          Open an athlete’s entry from the competition panel and create their
          show-day schedule.
        </Empty>
      ) : (
        <ol className="sd-ros-list" aria-label="Merged run of show">
          {lines.map((line) => (
            <li key={`${line.planId}:${line.item.id}:${line.clock}`}>
              <button
                type="button"
                className="sd-ros-line"
                onClick={() => openSchedule(line.entryId)}
                title={`Open ${line.athleteName}’s schedule`}
              >
                <span className="sd-ros-clock">{line.clock}</span>
                <span className="sd-ros-hours">
                  {hoursOut(
                    line.clock,
                    (state.showDayPlans ?? []).find(
                      (plan) => plan.id === line.planId,
                    )?.stageTime,
                  ) ?? "—"}
                </span>
                <span className="sd-ros-initials" aria-hidden="true">
                  {line.initials}
                </span>
                <span className="sd-ros-copy">
                  <strong>{line.item.title}</strong>
                  <small>{line.athleteName}</small>
                </span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Close</Button>
      </div>
    </Dialog>
  );
}
