"use client";

/**
 * Peak view shell (slice 2a): block choice, its editable range, the Show
 * switch, the Columns menu and the empty state for an athlete without a block.
 * The grid itself lives in `peak-grid.tsx`.
 */

import { MoreHorizontal, Plus } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  DropdownMenu,
  SegmentedControl,
  Input as Vari8Input,
  Select as Vari8Select,
} from "../../../vari8/components";
import {
  allParameters,
  type CoachClient,
  formatDate,
  type PeakBlock,
  type PeakColumn,
  type Variant,
} from "../../model";
import { useCoach, usePaneWidth } from "../../store";
import { addLocalDays, localToday } from "../../targets/model";
import { Button, DateField, Dialog, Surface } from "../../ui";
import { BlockDialog } from "./block-dialog";
import { PeakBlockSettingsDialog } from "./block-settings-dialog";
import { ColumnsDialog } from "./columns-menu";
import { PeakDebriefDialog } from "./debrief-dialog";
import { PeakGrid, type ShowMode } from "./peak-grid";
import {
  assignedTemplate,
  blockFor,
  blocksFor,
  debriefDue,
  defaultPeakColumns,
  removeBlock,
  resizeBlock,
  resolveLayout,
  saveBlockTemplateToLibrary,
} from "./peak-model";
import "./peak-view.css";

const MIN_PANE = 900;

function parameterColumn(id: string): PeakColumn | undefined {
  const parameter = allParameters().find((item) => item.id === id);
  if (!parameter) return undefined;
  return {
    source: { parameterId: id },
    side: "tracked",
    log: id === "weight-pm" ? "evening" : "morning",
    ...(parameter.units[0] ? { unit: parameter.units[0] } : {}),
    decimals: parameter.decimals ?? 1,
    summary: parameter.summary ?? "avg",
  };
}

function layoutColumns(
  layout: ReturnType<typeof resolveLayout>,
  state: ReturnType<typeof useCoach>["state"],
): Record<string, PeakColumn> {
  const columns: Record<string, PeakColumn> = defaultPeakColumns();
  for (const definition of state.prescriptionColumns ?? [])
    if (!columns[definition.id])
      columns[definition.id] = {
        source: { prescriptionColumnId: definition.id },
        side: "prescribed",
        ...(definition.unit ? { unit: definition.unit } : {}),
      };
  for (const group of layout.groups)
    for (const id of group.columnIds) {
      if (columns[id]) continue;
      const parameter = parameterColumn(id);
      if (parameter) columns[id] = parameter;
    }
  return columns;
}

export function PeakView({
  client,
  viewSwitch,
  initialBlockId,
}: {
  client: CoachClient;
  viewSwitch?: ReactNode;
  initialBlockId?: string;
}) {
  const { state, setState, toast, route } = useCoach();
  const today = localToday();
  const paneWidth = usePaneWidth();
  const narrow = paneWidth > 0 && paneWidth < MIN_PANE;
  const blocks = useMemo(() => blocksFor(state, client.id), [state, client.id]);
  const routePeak = route.peak;
  const [activeId, setActiveId] = useState(() => {
    if (initialBlockId && blocks.some((block) => block.id === initialBlockId))
      return initialBlockId;
    if (routePeak && blocks.some((block) => block.id === routePeak))
      return routePeak;
    return blockFor(state, client.id, today)?.id ?? blocks.at(-1)?.id ?? "";
  });
  useEffect(() => {
    if (routePeak && blocks.some((block) => block.id === routePeak))
      setActiveId(routePeak);
  }, [routePeak, blocks]);
  const activeBlock =
    blocks.find((block) => block.id === activeId) ??
    blockFor(state, client.id, today) ??
    blocks.at(-1);
  const [previewStart, setPreviewStart] = useState(addLocalDays(today, -7));
  const [previewEnd, setPreviewEnd] = useState(addLocalDays(today, 14));
  const [showMode, setShowMode] = useState<ShowMode>("both");
  const [dialog, setDialog] = useState<{
    entryId?: string;
    start?: string;
    end?: string;
  } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [debriefOpen, setDebriefOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState("");

  const layout = useMemo(
    () => resolveLayout(activeBlock?.layout, state.preferences.peakLayout),
    [activeBlock?.layout, state.preferences.peakLayout],
  );
  const previewBlock = useMemo<PeakBlock>(
    () => ({
      id: "peak-preview",
      clientId: client.id,
      startDate: previewStart,
      endDate: previewEnd,
      entryIds: [],
      layout,
      columns: layoutColumns(layout, state),
      days: {},
    }),
    [client.id, previewStart, previewEnd, layout, state],
  );
  const viewBlock = activeBlock ?? previewBlock;
  const startDate = activeBlock?.startDate ?? previewStart;
  const endDate = activeBlock?.endDate ?? previewEnd;
  const season = (state.seasons ?? []).find(
    (candidate) => candidate.id === activeBlock?.seasonId,
  );
  const shows = (state.competitionEntries ?? [])
    .filter((entry) => activeBlock?.entryIds.includes(entry.id))
    .flatMap((entry) => {
      const competition = (state.competitions ?? []).find(
        (candidate) => candidate.id === entry.competitionId,
      );
      return competition ? [{ entry, competition }] : [];
    })
    .sort((a, b) => a.competition.date.localeCompare(b.competition.date));

  const updateRange = (start: string, end: string) => {
    if (!activeBlock) return;
    if (start.length !== 10 || end.length !== 10 || end < start) return;
    const before = state;
    const next = resizeBlock(state, activeBlock.id, start, end);
    if (next === state) return;
    setState(next);
    toast("Block dates updated", () => setState(before));
  };

  const openTemplatePrompt = () => {
    if (!activeBlock) return;
    setTemplateName(
      `Peak ${formatDate(activeBlock.startDate, {
        day: "numeric",
        month: "short",
      })} – ${formatDate(activeBlock.endDate, {
        day: "numeric",
        month: "short",
      })}`,
    );
    setTemplateOpen(true);
  };

  /** Write this block's layout to the library template variant it starts from. */
  const saveLayoutToTemplate = () => {
    if (!activeBlock) return;
    const assigned = assignedTemplate(state, client);
    if (!assigned) {
      toast("This athlete has no assigned template to save to.");
      return;
    }
    const before = state;
    const layout = structuredClone(activeBlock.layout);
    const apply = (variantId: string) => (variants: Variant[]) =>
      variants.map((variant) =>
        variant.id === variantId ? { ...variant, peakLayout: layout } : variant,
      );
    setState((s) => ({
      ...s,
      templates: s.templates.map((candidate) => {
        if (candidate.id !== assigned.template.id) return candidate;
        return {
          ...candidate,
          variants: apply(assigned.variant.id)(candidate.variants),
          ...(candidate.legacyConfigurations
            ? {
                legacyConfigurations: apply(assigned.variant.id)(
                  candidate.legacyConfigurations,
                ),
              }
            : {}),
        };
      }),
    }));
    toast(
      `Peak layout saved to ${assigned.template.name} · ${assigned.variant.name}`,
      () => setState(before),
    );
  };

  const blockOptions = blocks.map((block) => ({
    value: block.id,
    label: `${formatDate(block.startDate, {
      day: "numeric",
      month: "short",
    })} – ${formatDate(block.endDate, {
      day: "numeric",
      month: "short",
    })}${
      block.startDate <= today && today <= block.endDate ? " · current" : ""
    }`,
  }));

  return (
    <section className="pkv">
      <div className="pkv-toolbar">
        {viewSwitch}
        {blocks.length > 0 && (
          <div className="pkv-blockselect">
            <Vari8Select
              label="Peak block"
              hideLabel
              size="sm"
              value={activeBlock?.id ?? ""}
              onValueChange={(value) => setActiveId(value)}
              options={blockOptions}
            />
          </div>
        )}
        <span className="pkv-sp" />
        <SegmentedControl
          label="Show"
          value={showMode}
          onValueChange={(value) => setShowMode(value as ShowMode)}
          options={[
            { value: "both", label: "Both" },
            { value: "plan", label: "Plan" },
            { value: "tracked", label: "Tracked" },
          ]}
        />
        <Button
          size="sm"
          variant="secondary"
          disabled={!activeBlock}
          title={
            activeBlock
              ? "Choose the columns for this block"
              : "Plan a block to customize columns"
          }
          onClick={() => setColumnsOpen(true)}
        >
          Columns
        </Button>
        <Button size="sm" variant="primary" onClick={() => setDialog({})}>
          <Plus size={14} /> Plan peak
        </Button>
      </div>

      {activeBlock ? (
        <>
          <div className="pkv-blockhead">
            <span className="pkv-blockbadge">Peak block</span>
            <DateField
              label="Start"
              value={activeBlock.startDate}
              onChange={(value) => updateRange(value, activeBlock.endDate)}
            />
            <span className="pkv-dash">to</span>
            <DateField
              label="End"
              value={activeBlock.endDate}
              min={activeBlock.startDate}
              onChange={(value) => updateRange(activeBlock.startDate, value)}
            />
            <span className="pkv-blockmeta">
              {season ? `${season.name} · ` : ""}
              {shows.length
                ? shows.map((show) => show.competition.name).join(", ")
                : "No show inside this range"}
            </span>
            <span className="pkv-sp" />
            {debriefDue(state, activeBlock, today) ? (
              <span className="pkv-debrief-prompt">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setDebriefOpen(true)}
                >
                  Write peak debrief
                </Button>
              </span>
            ) : activeBlock.debrief ? (
              <button
                type="button"
                className="pkv-debrief-saved"
                onClick={() => setDebriefOpen(true)}
              >
                Peak debrief ·{" "}
                {formatDate(activeBlock.debrief.writtenAt.slice(0, 10), {
                  day: "numeric",
                  month: "short",
                })}
              </button>
            ) : null}
            <DropdownMenu
              label="Block actions"
              triggerIcon={<MoreHorizontal size={16} />}
              triggerLabel="Block actions"
              align="end"
              items={[
                {
                  id: "new",
                  label: "Plan another block",
                  onSelect: () => setDialog({}),
                },
                {
                  id: "settings",
                  label: "Check-in settings",
                  onSelect: () => setSettingsOpen(true),
                },
                {
                  id: "block-template",
                  label: "Save as block template",
                  onSelect: openTemplatePrompt,
                },
                {
                  id: "save-template-layout",
                  label: "Save layout to template",
                  onSelect: saveLayoutToTemplate,
                },
                {
                  id: "delete",
                  label: "Delete block",
                  onSelect: () => setDeleteOpen(true),
                },
              ]}
            />
          </div>
          <p className="pkv-hint">
            Changing a show date does not move this block automatically. Shift
            the block from a week menu when the show moves.
          </p>
        </>
      ) : (
        <Surface className="pkv-empty">
          <div>
            <h3>No peak block yet</h3>
            <p>
              A peak block turns this athlete's normal plan into a day-by-day
              prescription. Plan one around an upcoming show, or look at the
              normal plan below.
            </p>
          </div>
          <Button variant="primary" onClick={() => setDialog({})}>
            <Plus size={14} /> Plan peak
          </Button>
          <div className="pkv-previewrange">
            <DateField
              label="From"
              value={previewStart}
              onChange={setPreviewStart}
            />
            <DateField
              label="To"
              value={previewEnd}
              min={previewStart}
              onChange={setPreviewEnd}
            />
          </div>
        </Surface>
      )}

      <PeakGrid
        client={client}
        today={today}
        block={activeBlock}
        viewBlock={viewBlock}
        startDate={startDate}
        endDate={endDate}
        showMode={showMode}
        narrow={narrow}
      />

      {dialog && (
        <BlockDialog
          client={client}
          entryId={dialog.entryId}
          initialStart={dialog.start}
          initialEnd={dialog.end}
          onClose={() => setDialog(null)}
          onCreated={(id) => setActiveId(id)}
        />
      )}
      {columnsOpen && activeBlock && (
        <ColumnsDialog
          block={activeBlock}
          onClose={() => setColumnsOpen(false)}
        />
      )}
      {settingsOpen && activeBlock && (
        <PeakBlockSettingsDialog
          block={activeBlock}
          client={client}
          onClose={() => setSettingsOpen(false)}
        />
      )}
      {debriefOpen && activeBlock && (
        <PeakDebriefDialog
          block={activeBlock}
          onClose={() => setDebriefOpen(false)}
        />
      )}
      {templateOpen && activeBlock && (
        <Dialog
          title="Save as block template"
          onClose={() => setTemplateOpen(false)}
        >
          <p>
            Saves this block&apos;s layout, column settings and day types
            relative to its last show. Prescribed amounts are never saved.
          </p>
          <Vari8Input
            label="Template name"
            value={templateName}
            onChange={(event) => setTemplateName(event.currentTarget.value)}
          />
          <div className="cd-dialog-actions">
            <Button onClick={() => setTemplateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                const before = state;
                setState(
                  saveBlockTemplateToLibrary(
                    state,
                    activeBlock.id,
                    templateName,
                  ),
                );
                setTemplateOpen(false);
                toast("Block template saved", () => setState(before));
              }}
            >
              Save template
            </Button>
          </div>
        </Dialog>
      )}
      {deleteOpen && activeBlock && (
        <Dialog title="Delete peak block" onClose={() => setDeleteOpen(false)}>
          <p>
            Delete the peak block from{" "}
            <strong>
              {formatDate(activeBlock.startDate, {
                day: "numeric",
                month: "short",
              })}{" "}
              to{" "}
              {formatDate(activeBlock.endDate, {
                day: "numeric",
                month: "short",
              })}
            </strong>
            ? Its one-day nutrition plans are removed with it. The athlete's
            tracked values stay in the normal tracker.
          </p>
          <div className="cd-dialog-actions">
            <Button onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                const before = state;
                const next = removeBlock(state, activeBlock.id);
                setState(next);
                setDeleteOpen(false);
                setActiveId("");
                toast("Peak block deleted", () => setState(before));
              }}
            >
              Delete block
            </Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
