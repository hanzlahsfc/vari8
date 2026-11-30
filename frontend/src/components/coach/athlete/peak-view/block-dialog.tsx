"use client";

/**
 * "Plan peak" dialog: pick the range, tick the shows inside it, choose what the
 * block starts from and an optional season. Creating a block never invents
 * numbers: it lays out the range, the shows and the default columns only.
 */

import { useMemo, useState } from "react";
import { Checkbox } from "../../../vari8/components";
import { entriesFor, nextEntry } from "../../competitions/model";
import { type CoachClient, formatDate, uid } from "../../model";
import { useCoach } from "../../store";
import { addLocalDays, localToday } from "../../targets/model";
import { Button, DateField, Dialog, Select } from "../../ui";
import {
  applyBlockTemplate,
  blocksFor,
  copyPastBlock,
  createBlock,
  daysBetween,
  dayTypesFor,
  debriefPlacings,
  lastBlockWithDebrief,
  layoutForNewBlock,
  resizeBlock,
} from "./peak-model";

const rangeLabel = (start: string, end: string) =>
  `${formatDate(start, { day: "numeric", month: "short" })} – ${formatDate(end, { day: "numeric", month: "short", year: "numeric" })}`;

export function BlockDialog({
  client,
  onClose,
  onCreated,
  entryId,
  initialStart,
  initialEnd,
}: {
  client: CoachClient;
  onClose: () => void;
  onCreated?: (blockId: string) => void;
  /** Pre-tick this entry (from the Next show card or the competition panel). */
  entryId?: string;
  initialStart?: string;
  initialEnd?: string;
}) {
  const { state, setState, toast } = useCoach();
  const today = localToday();
  const shows = useMemo(
    () =>
      entriesFor(state, client.id).filter(
        ({ entry }) => entry.status !== "withdrawn",
      ),
    [state, client.id],
  );
  const preselected = shows.find(({ entry }) => entry.id === entryId);
  const next = nextEntry(state, client.id, today);
  const anchor = preselected ?? next ?? shows.at(-1);
  const [startDate, setStartDate] = useState(
    initialStart ??
      (anchor ? addLocalDays(anchor.competition.date, -14) : today),
  );
  const [endDate, setEndDate] = useState(
    initialEnd ??
      (anchor
        ? addLocalDays(anchor.competition.date, 2)
        : addLocalDays(today, 20)),
  );
  const [unticked, setUnticked] = useState<Set<string>>(() => new Set());
  const [sourceId, setSourceId] = useState("");
  const [seasonId, setSeasonId] = useState(
    (state.seasons ?? []).length === 1 ? (state.seasons ?? [])[0].id : "",
  );

  const inRange = shows.filter(
    ({ competition }) =>
      competition.date >= startDate && competition.date <= endDate,
  );
  const tickedIds = inRange
    .filter(({ entry }) => !unticked.has(entry.id))
    .map(({ entry }) => entry.id);
  const tickedShows = inRange.filter(({ entry }) =>
    tickedIds.includes(entry.id),
  );
  const pastBlocks = blocksFor(state, client.id);
  const templates = state.library?.peakBlockTemplates ?? [];
  const previous = lastBlockWithDebrief(state, client.id);
  const previousPlacings = previous ? debriefPlacings(state, previous) : [];
  const previousDayTypes = previous
    ? dayTypesFor(state)
        .map((type) => ({
          label: type.label,
          count: Object.values(previous.days).filter(
            (day) => day.dayTypeId === type.id,
          ).length,
        }))
        .filter((item) => item.count > 0)
    : [];
  const validRange =
    startDate.length === 10 && endDate.length === 10 && endDate >= startDate;

  const create = () => {
    if (!validRange) return;
    const before = state;
    const id = uid("peak-block");
    const source = pastBlocks.find((block) => block.id === sourceId);
    const template = sourceId.startsWith("template:")
      ? templates.find(
          (candidate) => candidate.id === sourceId.slice("template:".length),
        )
      : undefined;
    const targetShow = tickedShows.at(-1)?.competition.date ?? endDate;
    const baseLayout = layoutForNewBlock(state, client, source?.layout);
    let nextState = state;
    if (template) {
      const shell = applyBlockTemplate(
        template,
        startDate,
        endDate,
        tickedIds,
        {
          id,
          clientId: client.id,
          anchorDate: targetShow,
          ...(seasonId ? { seasonId } : {}),
          ...(template.saltUnit ? { saltUnit: template.saltUnit } : {}),
        },
      );
      nextState = shell
        ? { ...state, peakBlocks: [...(state.peakBlocks ?? []), shell] }
        : createBlock(state, {
            id,
            clientId: client.id,
            startDate,
            endDate,
            layout: baseLayout,
            ...(seasonId ? { seasonId } : {}),
          });
    } else if (source) {
      nextState = copyPastBlock(
        state,
        client.id,
        source.id,
        targetShow,
        new Date().toISOString(),
        { id },
      );
      nextState = resizeBlock(nextState, id, startDate, endDate);
    } else {
      nextState = createBlock(state, {
        id,
        clientId: client.id,
        startDate,
        endDate,
        layout: baseLayout,
        ...(seasonId ? { seasonId } : {}),
      });
    }
    if (!(nextState.peakBlocks ?? []).some((block) => block.id === id)) {
      // The copy helper can refuse (for example after a duplicate id); fall
      // back to a plain block so the coach never loses the action.
      nextState = createBlock(state, {
        id,
        clientId: client.id,
        startDate,
        endDate,
        layout: baseLayout,
        ...(seasonId ? { seasonId } : {}),
      });
    }
    nextState = {
      ...nextState,
      peakBlocks: (nextState.peakBlocks ?? []).map((block) => {
        if (block.id !== id) return block;
        return {
          ...block,
          entryIds: tickedIds,
          ...(seasonId ? { seasonId } : { seasonId: undefined }),
        };
      }),
    };
    setState(nextState);
    toast(
      `Peak block planned · ${String(daysBetween(startDate, endDate) + 1)} days`,
      () => setState(before),
    );
    onCreated?.(id);
    onClose();
  };

  return (
    <Dialog title="Plan peak" onClose={onClose} wide>
      <div className={`pkv-blockdlg-wrap${previous ? " has-aside" : ""}`}>
        <div className="pkv-blockdlg">
          <div className="pkv-blockdlg-range">
            <DateField
              label="Start"
              value={startDate}
              onChange={(value) => {
                setStartDate(value);
                setUnticked(new Set());
              }}
            />
            <DateField
              label="End"
              value={endDate}
              onChange={(value) => {
                setEndDate(value);
                setUnticked(new Set());
              }}
              min={startDate}
            />
            <p className="cd-caption">
              {validRange
                ? `${String(daysBetween(startDate, endDate) + 1)} days.`
                : "The end date must be on or after the start date."}
            </p>
          </div>

          <section className="pkv-blockdlg-section">
            <h3>Shows in this block</h3>
            {inRange.length ? (
              <ul className="pkv-showlist">
                {inRange.map(({ entry, competition }) => (
                  <li key={entry.id}>
                    <Checkbox
                      label={competition.name}
                      description={`${formatDate(competition.date, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}${
                        competition.federation
                          ? ` · ${competition.federation}`
                          : ""
                      }`}
                      checked={!unticked.has(entry.id)}
                      onCheckedChange={(checked) =>
                        setUnticked((current) => {
                          const nextSet = new Set(current);
                          if (checked) nextSet.delete(entry.id);
                          else nextSet.add(entry.id);
                          return nextSet;
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="cd-muted">
                No show of this athlete falls inside the range. You can still
                plan the days; show days are added when a show date is inside
                the block.
              </p>
            )}
            <p className="cd-caption">
              Show days are derived from the ticked entries. Changing a show
              date later does not move this block automatically.
            </p>
          </section>

          <div className="pkv-blockdlg-grid">
            <Select
              label="Start from"
              value={sourceId || "__normal"}
              onChange={(value) =>
                setSourceId(value === "__normal" ? "" : value)
              }
              options={[
                { value: "__normal", label: "Normal plan" },
                ...pastBlocks.map((block) => ({
                  value: block.id,
                  label: `Copy ${rangeLabel(block.startDate, block.endDate)}`,
                })),
                ...templates.map((template) => ({
                  value: `template:${template.id}`,
                  label: `Block template · ${template.name}`,
                })),
              ]}
            />
            <Select
              label="Season (optional)"
              value={seasonId || "__none"}
              onChange={(value) => setSeasonId(value === "__none" ? "" : value)}
              options={[
                { value: "__none", label: "No season" },
                ...(state.seasons ?? []).map((season) => ({
                  value: season.id,
                  label: season.name,
                })),
              ]}
            />
          </div>
          {sourceId.startsWith("template:") ? (
            <p className="cd-caption">
              The template brings its layout and day types only — no amounts.
              Day types are anchored to the last ticked show.
            </p>
          ) : sourceId ? (
            <p className="cd-caption">
              The past block keeps its day types and overrides; its show days
              are shifted to line up with the last ticked show.
            </p>
          ) : null}
        </div>
        {previous && (
          <aside className="pkv-blockdlg-aside" aria-label="Last peak block">
            <span className="pkv-blockbadge">Last block</span>
            <h3>
              {formatDate(previous.startDate, {
                day: "numeric",
                month: "short",
              })}{" "}
              –{" "}
              {formatDate(previous.endDate, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </h3>
            {previousDayTypes.length > 0 && (
              <p className="cd-caption">
                {previousDayTypes
                  .map((item) => `${item.label} ${String(item.count)}d`)
                  .join(" · ")}
              </p>
            )}
            {previousPlacings.length > 0 && (
              <p className="pkv-aside-placings">
                {previousPlacings
                  .map(
                    (placing) =>
                      `${placing.competitionName}: ${placing.placing}`,
                  )
                  .join(" · ")}
              </p>
            )}
            <dl className="pkv-aside-debrief">
              {previous.debrief?.worked && (
                <div>
                  <dt>Worked</dt>
                  <dd>{previous.debrief.worked}</dd>
                </div>
              )}
              {previous.debrief?.change && (
                <div>
                  <dt>Change</dt>
                  <dd>{previous.debrief.change}</dd>
                </div>
              )}
              {previous.debrief?.stageLook && (
                <div>
                  <dt>Stage look</dt>
                  <dd>{previous.debrief.stageLook}</dd>
                </div>
              )}
            </dl>
          </aside>
        )}
      </div>
      <div className="cd-dialog-actions">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={create} disabled={!validRange}>
          Plan peak
        </Button>
      </div>
    </Dialog>
  );
}
