"use client";

// Peak check-in settings for one block: the poses the athlete photographs, the
// optional video, and whether kept recurring check-ins use the same minimal
// form. "Save as my default" stores poses + video for the next new block.

import { useMemo } from "react";
import { Checkbox, Input as Vari8Input } from "../../../vari8/components";
import { clientPoses } from "../../check-ins/photos";
import type { CoachClient, PeakBlock } from "../../model";
import { useCoach } from "../../store";
import { Button, Dialog, Toggle } from "../../ui";
import {
  PEAK_DEFAULT_POSES,
  setPeakCheckIn,
  setPeakCheckInDefaults,
} from "./peak-model";

export function PeakBlockSettingsDialog({
  block,
  client,
  onClose,
}: {
  block: PeakBlock;
  client: CoachClient;
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const live =
    (state.peakBlocks ?? []).find((candidate) => candidate.id === block.id) ??
    block;
  const poses = useMemo(
    () =>
      [
        ...new Set([
          ...clientPoses(client),
          ...PEAK_DEFAULT_POSES,
          ...(live.checkIn?.poses ?? []),
        ]),
      ].filter(Boolean),
    [client, live.checkIn?.poses],
  );
  const selected = live.checkIn?.poses?.length
    ? live.checkIn.poses
    : [...PEAK_DEFAULT_POSES];
  const video = live.checkIn?.video ?? false;
  const recurring = live.checkIn?.recurringUsePeakForm !== false;
  const update = (input: {
    poses?: string[];
    video?: boolean;
    recurringUsePeakForm?: boolean;
  }) => setState((current) => setPeakCheckIn(current, live.id, input));
  return (
    <Dialog title="Peak check-in settings" onClose={onClose}>
      <div className="pkv-settings">
        <p className="cd-muted">
          Check-ins on this block&apos;s days use these photos and a quick note.
          Weight, intake and the rest come from the tracker row.
        </p>
        <section>
          <h3>Poses</h3>
          <p className="cd-caption">
            Poses come from this athlete&apos;s check-in photo questions.
          </p>
          <div className="pkv-poses">
            {poses.map((pose) => (
              <Checkbox
                key={pose}
                label={pose}
                checked={selected.includes(pose)}
                onCheckedChange={(checked) =>
                  update({
                    poses: checked
                      ? [...selected, pose]
                      : selected.filter((value) => value !== pose),
                  })
                }
              />
            ))}
          </div>
          <Vari8Input
            label="Add a pose for this block"
            placeholder="For example Side chest"
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              const value = event.currentTarget.value.trim();
              if (!value) return;
              if (!selected.includes(value))
                update({ poses: [...selected, value] });
              event.currentTarget.value = "";
            }}
          />
        </section>
        <section>
          <Toggle
            label="Video"
            detail="Optional clip with the check-in, for example a posing round."
            checked={video}
            onChange={(value) => update({ video: value })}
          />
          <Toggle
            label="Use this form for recurring check-ins"
            detail="Kept weekly check-ins inside the block switch to photos, video and a note."
            checked={recurring}
            onChange={(value) => update({ recurringUsePeakForm: value })}
          />
        </section>
      </div>
      <div className="cd-dialog-actions">
        <Button
          onClick={() => {
            setState((current) =>
              setPeakCheckInDefaults(current, { poses: selected, video }),
            );
            toast("Peak check-in defaults saved");
          }}
        >
          Save as my default
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
