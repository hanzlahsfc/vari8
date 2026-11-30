"use client";

// Post-show peak debrief: what worked, what to change, the look on stage and the
// placings from the block's entries (prefilled, editable). Placings stay on the
// entry result, so the competition panel and this dialog always agree.

import { useState } from "react";
import { Input as SharedInput } from "../../../vari8/components";
import { TextArea } from "../../../vari8/inputs";
import { divisionLabel } from "../../competitions/model";
import type { CoachState, PeakBlock } from "../../model";
import { formatDate } from "../../model";
import { useCoach } from "../../store";
import { Button, Dialog } from "../../ui";
import { debriefPlacings, saveDebrief } from "./peak-model";

function writePlacings(
  state: CoachState,
  block: PeakBlock,
  values: Record<string, string>,
): CoachState {
  const ids = new Set(block.entryIds);
  return {
    ...state,
    competitionEntries: (state.competitionEntries ?? []).map((entry) => {
      if (!ids.has(entry.id) || entry.clientId !== block.clientId) return entry;
      const placing = values[entry.id]?.trim();
      const note = entry.result?.note;
      return {
        ...entry,
        result:
          placing || note
            ? { ...(placing ? { placing } : {}), ...(note ? { note } : {}) }
            : undefined,
      };
    }),
  };
}

export function PeakDebriefDialog({
  block,
  onClose,
}: {
  block: PeakBlock;
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const live =
    (state.peakBlocks ?? []).find((candidate) => candidate.id === block.id) ??
    block;
  const placings = debriefPlacings(state, live);
  const [worked, setWorked] = useState(live.debrief?.worked ?? "");
  const [change, setChange] = useState(live.debrief?.change ?? "");
  const [stageLook, setStageLook] = useState(live.debrief?.stageLook ?? "");
  const [placing, setPlacing] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const entry of state.competitionEntries ?? []) {
      if (!live.entryIds.includes(entry.id)) continue;
      initial[entry.id] = entry.result?.placing ?? "";
    }
    return initial;
  });
  const save = () => {
    const before = state;
    let next = saveDebrief(state, live.id, { worked, change, stageLook });
    next = writePlacings(next, live, placing);
    setState(next);
    toast("Peak debrief saved", () => setState(before));
    onClose();
  };
  return (
    <Dialog title="Peak debrief" onClose={onClose} wide>
      <div className="pkv-debrief">
        <p className="cd-muted">
          {formatDate(live.startDate, { day: "numeric", month: "short" })} –{" "}
          {formatDate(live.endDate, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}{" "}
          · what this peak taught you, kept with the block for the next one.
        </p>
        <TextArea
          label="What worked"
          rows={3}
          value={worked}
          onChange={(event) => setWorked(event.target.value)}
        />
        <TextArea
          label="What to change"
          rows={3}
          value={change}
          onChange={(event) => setChange(event.target.value)}
        />
        <TextArea
          label="Stage look"
          rows={2}
          value={stageLook}
          onChange={(event) => setStageLook(event.target.value)}
        />
        <div className="pkv-debrief-placings">
          <h3>Placings</h3>
          {placings.length === 0 && (
            <p className="cd-muted">
              Add an entry result to fill a placing, or type one below.
            </p>
          )}
          {(state.competitionEntries ?? [])
            .filter((entry) => live.entryIds.includes(entry.id))
            .map((entry) => {
              const competition = (state.competitions ?? []).find(
                (candidate) => candidate.id === entry.competitionId,
              );
              return (
                <div className="pkv-debrief-placing" key={entry.id}>
                  <span>
                    <b>{competition?.name ?? "Show"}</b>
                    <small className="pkv-debrief-sub">
                      {entry.divisions.map(divisionLabel).join(", ") ||
                        "No divisions"}
                    </small>
                  </span>
                  <SharedInput
                    label={`Placing for ${competition?.name ?? "this show"}`}
                    hideLabel
                    value={placing[entry.id] ?? ""}
                    onChange={(event) =>
                      setPlacing((current) => ({
                        ...current,
                        [entry.id]: event.currentTarget.value,
                      }))
                    }
                    placeholder="1st"
                  />
                </div>
              );
            })}
        </div>
      </div>
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={save}>
          Save debrief
        </Button>
      </div>
    </Dialog>
  );
}
